// An alert fires when its condition becomes true, then re-arms once the
// condition is false again, so a price sitting past its target fires only once.
function conditionMet(alert, coin) {
  if (alert.type === 'move') {
    return typeof coin.change24h === 'number' ? Math.abs(coin.change24h) >= alert.value : null;
  }
  if (typeof coin.price !== 'number') return null;
  return alert.type === 'above' ? coin.price >= alert.value : coin.price <= alert.value;
}

// Price targets only mean something in the currency they were set in.
function isActive(alert, currency) {
  return alert.type === 'move' || alert.currency === currency;
}

function evaluateAlerts(alerts, coins, currency) {
  const byId = new Map(coins.map((coin) => [coin.id, coin]));
  const fired = [];
  let changed = false;

  const next = alerts.map((alert) => {
    const coin = byId.get(alert.coinId);
    if (!coin || !isActive(alert, currency)) return alert;
    const met = conditionMet(alert, coin);
    if (met === null) return alert;

    // First check after creation: start from the current state without firing.
    let armed = alert.armed === null ? !met : alert.armed;
    if (armed && met) {
      fired.push({ alert, coin });
      armed = false;
    } else if (!armed && !met) {
      armed = true;
    }
    if (armed === alert.armed) return alert;
    changed = true;
    return { ...alert, armed };
  });

  return { alerts: next, fired, changed };
}

function describeAlert({ alert, coin }, currency, formatPrice) {
  const now = `Now ${formatPrice(coin.price, currency)}`;
  if (alert.type === 'move') {
    const direction = coin.change24h >= 0 ? 'up' : 'down';
    const size = Math.abs(coin.change24h).toFixed(2);
    return { title: `${coin.symbol} is ${direction} ${size}% in 24h`, body: now };
  }
  const word = alert.type === 'above' ? 'above' : 'below';
  return { title: `${coin.symbol} is ${word} ${formatPrice(alert.value, currency)}`, body: now };
}

module.exports = { describeAlert, evaluateAlerts };
