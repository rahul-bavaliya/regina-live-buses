// Live bus positions: /api/buses?city=regina
const { city, send } = require('./_feeds.js');
const last = {};                                      // the latest good answer, used for short gaps in the feed

module.exports = async (req, res) => {
  const c = city(req.query.city); if (!c) return send(res, 404, { error: 'Unknown city' });
  try {
    last[c.id] = { at: Date.now(), buses: await c.buses() };
    send(res, 200, { ...last[c.id], age: 0 }, 'public, max-age=0, s-maxage=3, stale-while-revalidate=5');
  } catch (e) {
    console.error('buses', c.id, e.message);
    const old = last[c.id], age = old ? Math.round((Date.now() - old.at) / 1000) : Infinity;
    if (age <= 60) send(res, 200, { ...old, age }); else send(res, 502, { error: 'The live feed did not answer' });
  }
};
