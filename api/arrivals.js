// Predicted arrivals at one stop: /api/arrivals?city=regina&stop=0251
const { city, send } = require('./_feeds.js');

module.exports = async (req, res) => {
  const c = city(req.query.city), stop = String(req.query.stop || ''); if (!c) return send(res, 404, { error: 'Unknown city' });
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(stop)) return send(res, 400, { error: 'That is not a stop number' });
  try { send(res, 200, { arrivals: await c.arrivals(stop) }, 'public, max-age=0, s-maxage=10, stale-while-revalidate=20'); }
  catch (e) { console.error('arrivals', c.id, stop, e.message); send(res, 502, { error: 'The live feed did not answer' }); }
};
