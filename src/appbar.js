// Reserves a strip of the screen through the Windows AppBar API, the same
// mechanism the taskbar uses, so other windows stay out of it.
const koffi = require('koffi');

const ABM_NEW = 0;
const ABM_REMOVE = 1;
const ABM_QUERYPOS = 2;
const ABM_SETPOS = 3;
const ABE_TOP = 1;

const RECT = koffi.struct('RECT', {
  left: 'int32', top: 'int32', right: 'int32', bottom: 'int32',
});
const APPBARDATA = koffi.struct('APPBARDATA', {
  cbSize: 'uint32',
  hWnd: 'uint64',
  uCallbackMessage: 'uint32',
  uEdge: 'uint32',
  rc: RECT,
  lParam: 'int64',
});
const SHAppBarMessage = koffi.load('shell32.dll').func(
  'uint64 __stdcall SHAppBarMessage(uint32 dwMessage, _Inout_ APPBARDATA *pData)',
);

function message(id, hwnd, callbackMessage = 0, rc = { left: 0, top: 0, right: 0, bottom: 0 }) {
  const data = {
    cbSize: koffi.sizeof(APPBARDATA),
    hWnd: hwnd,
    uCallbackMessage: callbackMessage,
    uEdge: ABE_TOP,
    rc,
    lParam: 0,
  };
  const result = SHAppBarMessage(id, data);
  return { result, rc: data.rc };
}

function register(hwnd, callbackMessage) {
  return Boolean(message(ABM_NEW, hwnd, callbackMessage).result);
}

function unregister(hwnd) {
  message(ABM_REMOVE, hwnd);
}

// `rect` is in physical pixels. Windows may adjust it, for example to sit below
// a taskbar at the top, so callers must use the rect this returns.
function reserveTop(hwnd, rect, height) {
  const query = message(ABM_QUERYPOS, hwnd, 0, {
    ...rect,
    bottom: rect.top + height,
  }).rc;
  return message(ABM_SETPOS, hwnd, 0, { ...query, bottom: query.top + height }).rc;
}

module.exports = { register, reserveTop, unregister };
