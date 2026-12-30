// For an uptime monitor: 200 when the feed answers and the timetable has more than three days left, otherwise 503.
const { city, send } = require('./_feeds.js');
const ends = { regina: require('../cities/regina/network.json').to };

module.exports = async (req, res) => {
  const c = city(req.query.city); if (!c) return send(res, 404, { error: 'Unknown city' });
  const daysLeft = Math.floor((Date.parse(ends[c.id] + 'T23:59Z') - Date.now()) / 864e5); let buses = null;
  try { buses = (await c.buses()).length; } catch {}
  const ok = buses !== null && daysLeft > 3;
  send(res, ok ? 200 : 503, { ok, city: c.id, feed: buses === null ? 'down' : 'up', buses, timetableDaysLeft: daysLeft }, 'public, max-age=0, s-maxage=30');
};
