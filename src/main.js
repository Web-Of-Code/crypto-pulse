const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, screen } = require('electron');
const { describeAlert, evaluateAlerts } = require('./alerts');
const { retryDelayMs, fetchCoins, searchCoins } = require('./coingecko');
const {
  CURRENCIES,
  MAX_ALERTS,
  MAX_COINS,
  POLL_SECONDS,
  displayLabel,
  loadSettings,
  pickDisplay,
  sanitize,
  saveSettings,
} = require('./settings');

const MIN_REFRESH_GAP_MS = 5_000;
const COIN_CHANGE_DELAY_MS = 1_000;
const APPBAR_NOTIFY_DELAY_MS = 200;
// Windows needs a real file for notification icons, so the installed app keeps
// its assets outside the app archive.
const ICON_PATH = path.join(__dirname, '..', 'assets', 'icon.ico').replace('app.asar', 'app.asar.unpacked');
const LOGIN_ITEM_NAME = 'Crypto Pulse';
const WM_APPBAR_NOTIFY = 0x0400 + 0x101;
const ABN_POSCHANGED = 1;
const ABN_FULLSCREENAPP = 2;

let win = null;
let settingsWin = null;
let tray = null;
let quitting = false;
let settings = null;
let settingsPath = null;
let pollTimer = null;
let polling = false;
let pollAgain = false;
let failures = 0;
let lastRequestAt = 0;
let state = { coins: [], currency: 'usd', status: 'loading' };

let formatPrice = null;
const openNotifications = new Set();

let appbar = null;
let appbarRegistered = false;
let appbarKey = null;
let appbarBounds = null;
let appbarNotifyTimer = null;

function publish(changes) {
  state = { ...state, ...changes };
  if (win && !win.isDestroyed()) win.webContents.send('prices:update', state);
}

function notify({ title, body }) {
  const notification = new Notification({ title, body, icon: ICON_PATH });
  // Holding a reference keeps it from being garbage collected while on screen.
  openNotifications.add(notification);
  const forget = () => openNotifications.delete(notification);
  notification.on('close', forget);
  notification.on('click', forget);
  notification.on('failed', (_event, error) => {
    forget();
    console.error(`Notification failed: ${error}`);
    if (settingsWin) settingsWin.webContents.send('alerts:blocked');
    if (tray) tray.displayBalloon({ title, content: body, icon: ICON_PATH });
  });
  notification.show();
}

function checkAlerts(coins, currency) {
  const { alerts, fired, changed } = evaluateAlerts(settings.alerts, coins, currency);
  if (changed) applySettings({ alerts });
  fired.forEach((hit) => notify(describeAlert(hit, currency, formatPrice)));
}

async function poll() {
  if (polling) {
    pollAgain = true;
    return;
  }
  polling = true;
  clearTimeout(pollTimer);
  lastRequestAt = Date.now();
  publish({ status: 'loading' });

  const { coinIds, currency } = settings;
  let delay = settings.pollSeconds * 1000;
  try {
    const coins = await fetchCoins(coinIds, currency);
    failures = 0;
    publish({ coins, currency, status: 'ok' });
    checkAlerts(coins, currency);
  } catch (error) {
    // Keep showing the last good prices and try again later.
    delay = retryDelayMs(failures, error.retryAfterMs);
    failures += 1;
    console.error(`Price update failed: ${error.message}`);
    publish({ status: 'retrying' });
  } finally {
    polling = false;
    pollTimer = setTimeout(poll, pollAgain ? 0 : delay);
    pollAgain = false;
  }
}

function refresh() {
  if (Date.now() - lastRequestAt >= MIN_REFRESH_GAP_MS) poll();
}

function hwndOf(window) {
  return window.getNativeWindowHandle().readBigUInt64LE();
}

function loadAppbar() {
  if (appbar || process.platform !== 'win32') return appbar;
  try {
    appbar = require('./appbar');
  } catch (error) {
    console.error(`Reserving screen space is unavailable: ${error.message}`);
  }
  return appbar;
}

function releaseSpace() {
  if (!appbarRegistered) return;
  appbar.unregister(hwndOf(win));
  appbarRegistered = false;
  appbarKey = null;
  appbarBounds = null;
}

// Returns the bar's bounds, or null if the space couldn't be reserved. Reserving
// changes the monitor's work area, which fires a display event and lands back
// here, so the work is skipped when nothing relevant has changed.
function reserveSpace(display, force = false) {
  const key = JSON.stringify([display.id, display.bounds, display.scaleFactor, settings.barHeight]);
  if (!force && key === appbarKey && appbarBounds) return appbarBounds;
  if (!loadAppbar()) return null;

  const hwnd = hwndOf(win);
  if (!appbarRegistered) {
    appbarRegistered = appbar.register(hwnd, WM_APPBAR_NOTIFY);
    if (!appbarRegistered) return null;
  }
  const physical = screen.dipToScreenRect(null, display.bounds);
  const reserved = appbar.reserveTop(
    hwnd,
    {
      left: physical.x,
      top: physical.y,
      right: physical.x + physical.width,
      bottom: physical.y + physical.height,
    },
    Math.round(settings.barHeight * display.scaleFactor),
  );
  const dip = screen.screenToDipRect(null, {
    x: reserved.left,
    y: reserved.top,
    width: reserved.right - reserved.left,
    height: reserved.bottom - reserved.top,
  });
  appbarKey = key;
  appbarBounds = { x: dip.x, y: dip.y, width: dip.width, height: settings.barHeight };
  return appbarBounds;
}

function placeBar(force = false) {
  const display = pickDisplay(
    screen.getAllDisplays(),
    settings.displayId,
    screen.getPrimaryDisplay(),
  );
  let bounds = null;
  if (settings.reserveSpace && settings.visible) bounds = reserveSpace(display, force);
  if (!bounds) {
    releaseSpace();
    const { x, y, width } = display.workArea;
    bounds = { x, y, width, height: settings.barHeight };
  }
  // Moving between monitors with different scaling can land at the wrong size
  // on the first attempt, so apply the bounds twice.
  win.setBounds(bounds);
  win.setBounds(bounds);
}

// Only the installed app registers, so running from source can't leave Windows
// launching a development copy at startup.
function syncLoginItem() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: settings.startWithWindows, name: LOGIN_ITEM_NAME });
}

function barState() {
  return {
    pinned: settings.pinned,
    ghost: settings.ghost,
    opacity: settings.opacity,
    barHeight: settings.barHeight,
  };
}

function setIgnoreMouse(ignore) {
  // Forwarding keeps mouse-move events coming so the bar can tell when the
  // cursor reaches its buttons.
  win.setIgnoreMouseEvents(ignore, { forward: ignore });
}

function settingsView() {
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  return {
    settings,
    coins: state.coins,
    currencies: CURRENCIES,
    pollSeconds: POLL_SECONDS,
    maxCoins: MAX_COINS,
    maxAlerts: MAX_ALERTS,
    currentDisplayId: pickDisplay(displays, settings.displayId, primary).id,
    displays: displays.map((display, index) => ({
      id: display.id,
      label: displayLabel(display, index, primary.id),
    })),
  };
}

function notifySettingsWindow() {
  if (settingsWin) settingsWin.webContents.send('settings:changed', settingsView());
}

// The one place settings change, whether from the tray, the bar or the panel.
function applySettings(requested) {
  const before = settings;
  settings = { ...settings, ...sanitize(requested) };
  saveSettings(settingsPath, settings);
  const changed = (key) => JSON.stringify(before[key]) !== JSON.stringify(settings[key]);

  if (changed('startWithWindows')) syncLoginItem();
  if (changed('pinned')) win.setAlwaysOnTop(settings.pinned, 'floating');
  if (changed('ghost')) setIgnoreMouse(settings.ghost);
  if (changed('reserveSpace') || changed('displayId') || changed('visible') || changed('barHeight')) {
    placeBar();
  }
  if (changed('visible')) {
    if (settings.visible) win.showInactive();
    else win.hide();
  }
  if (changed('coinIds') || changed('currency')) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, COIN_CHANGE_DELAY_MS);
  } else if (changed('pollSeconds') && !polling) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, settings.pollSeconds * 1000);
  }

  win.webContents.send('bar:state', barState());
  buildTrayMenu();
  notifySettingsWindow();
}

function openSettings() {
  if (settingsWin) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 440,
    height: 680,
    minWidth: 380,
    minHeight: 480,
    show: false,
    title: 'Crypto Pulse settings',
    backgroundColor: '#17171b',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    maximizable: false,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWin.removeMenu();
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => { settingsWin = null; });
}

function buildTrayMenu() {
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const currentId = pickDisplay(displays, settings.displayId, primary).id;

  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: settings.visible ? 'Hide bar' : 'Show bar',
      click: () => applySettings({ visible: !settings.visible }),
    },
    {
      label: 'Monitor',
      submenu: displays.map((display, index) => ({
        label: displayLabel(display, index, primary.id),
        type: 'radio',
        checked: display.id === currentId,
        click: () => applySettings({ displayId: display.id }),
      })),
    },
    { type: 'separator' },
    {
      label: 'Keep windows out from under the bar',
      type: 'checkbox',
      checked: settings.reserveSpace,
      click: (item) => applySettings({ reserveSpace: item.checked }),
    },
    {
      label: 'Always on top',
      type: 'checkbox',
      checked: settings.pinned,
      click: (item) => applySettings({ pinned: item.checked }),
    },
    {
      label: 'Ghost mode (click-through)',
      type: 'checkbox',
      checked: settings.ghost,
      click: (item) => applySettings({ ghost: item.checked }),
    },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: settings.startWithWindows,
      click: (item) => applySettings({ startWithWindows: item.checked }),
    },
    { label: 'Refresh now', click: refresh },
    { label: 'Settings…', click: openSettings },
    { type: 'separator' },
    { label: 'Quit Crypto Pulse', click: () => app.quit() },
  ]));
}

function createTray() {
  tray = new Tray(ICON_PATH);
  tray.setToolTip('Crypto Pulse');
  tray.on('click', () => applySettings({ visible: !settings.visible }));
  buildTrayMenu();
}

function handleAppbarNotice(wParam, lParam) {
  const notice = wParam.readUInt32LE();
  if (notice === ABN_POSCHANGED) {
    // Another bar or the taskbar moved, so ask Windows for a fresh position.
    clearTimeout(appbarNotifyTimer);
    appbarNotifyTimer = setTimeout(() => {
      if (appbarRegistered) placeBar(true);
    }, APPBAR_NOTIFY_DELAY_MS);
  } else if (notice === ABN_FULLSCREENAPP) {
    // Step aside for fullscreen games and video, as the taskbar does.
    const fullscreenOpened = lParam.readUInt32LE() !== 0;
    win.setAlwaysOnTop(settings.pinned && !fullscreenOpened, 'floating');
  }
}

function createWindow() {
  win = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.pinned,
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.platform === 'win32') {
    win.hookWindowMessage(WM_APPBAR_NOTIFY, handleAppbarNotice);
  }
  placeBar();
  win.setAlwaysOnTop(settings.pinned, 'floating');
  setIgnoreMouse(settings.ghost);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (settings.visible) win.showInactive();
  });
  win.webContents.on('did-finish-load', () => {
    publish({});
    win.webContents.send('bar:state', barState());
  });
  // Alt+F4 and similar send the bar to the tray. Only the tray's Quit exits.
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    applySettings({ visible: false });
  });
}

function onDisplaysChanged() {
  placeBar();
  buildTrayMenu();
  notifySettingsWindow();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Opening the app again while it runs brings the bar back.
  app.on('second-instance', () => applySettings({ visible: true }));
  app.on('before-quit', () => {
    quitting = true;
    if (win && !win.isDestroyed()) releaseSpace();
  });
  // Once loaded, the AppBar add-on stalls the process during native shutdown, so
  // end it directly. Settings are saved and the windows and reserved space are
  // gone by now. Remove the tray icon first or it would linger until hovered.
  app.on('will-quit', () => {
    if (!appbar) return;
    if (tray) tray.destroy();
    process.kill(process.pid);
  });

  ipcMain.on('prices:refresh', refresh);
  ipcMain.on('bar:toggle-pin', () => applySettings({ pinned: !settings.pinned }));
  ipcMain.on('bar:toggle-ghost', () => applySettings({ ghost: !settings.ghost }));
  ipcMain.on('bar:hide', () => applySettings({ visible: false }));
  ipcMain.on('bar:open-settings', openSettings);
  ipcMain.on('settings:update', (_event, changes) => applySettings(changes));
  ipcMain.handle('settings:get', () => settingsView());
  ipcMain.on('alerts:add', (_event, { coinId, type, value }) => {
    const alert = {
      id: randomUUID(),
      coinId,
      type,
      value,
      currency: type === 'move' ? null : settings.currency,
      armed: null,
    };
    applySettings({ alerts: [...settings.alerts, alert] });
  });
  ipcMain.on('alerts:remove', (_event, id) => {
    applySettings({ alerts: settings.alerts.filter((alert) => alert.id !== id) });
  });
  ipcMain.on('alerts:test', () => {
    notify({ title: 'Crypto Pulse test alert', body: 'Alerts will appear like this.' });
  });
  ipcMain.handle('coins:search', async (_event, query) => {
    if (typeof query !== 'string' || !query.trim()) return { results: [] };
    try {
      return { results: await searchCoins(query.trim().slice(0, 60)) };
    } catch (error) {
      console.error(`Coin search failed: ${error.message}`);
      return { error: true };
    }
  });
  // In ghost mode the buttons take clicks and everything else passes through.
  ipcMain.on('ghost:over-controls', (_event, over) => {
    if (settings.ghost) setIgnoreMouse(!over);
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.cryptopulse.app');
    ({ formatPrice } = await import('./renderer/format.mjs'));
    settingsPath = path.join(app.getPath('userData'), 'settings.json');
    settings = loadSettings(settingsPath);
    state.currency = settings.currency;
    syncLoginItem();

    createWindow();
    createTray();
    screen.on('display-metrics-changed', onDisplaysChanged);
    screen.on('display-added', onDisplaysChanged);
    screen.on('display-removed', onDisplaysChanged);
    poll();
  });
}
