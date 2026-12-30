// Live traffic colours from TomTom. Off until TOMTOM_KEY is set in the Vercel project; the key never reaches the browser.
//   /api/traffic?status          { enabled: true | false }
//   /api/traffic?city=regina&z=&x=&y=
const { city, send } = require('./_feeds.js');
const lng = (x, z) => x / 2 ** z * 360 - 180, lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;

module.exports = async (req, res) => {
  const key = process.env.TOMTOM_KEY; if ('status' in req.query) return send(res, 200, { enabled: !!key }, 'public, max-age=0, s-maxage=60');
  const c = city(req.query.city), [z, x, y] = ['z', 'x', 'y'].map(k => /^\d{1,7}$/.test(req.query[k]) ? +req.query[k] : NaN); if (!key || !c) return send(res, 404, { error: 'Not available' });
  const [[w, s], [e, n]] = c.bounds;                  // only this city's tiles, so nobody can spend the quota elsewhere
  if (!(z >= 8 && z <= 18) || lng(x + 1, z) < w || lng(x, z) > e || lat(y, z) < s || lat(y + 1, z) > n) return send(res, 400, { error: 'Outside the map' });
  try {
    const r = await fetch(`${process.env.TOMTOM_BASE || 'https://api.tomtom.com'}/traffic/map/4/tile/flow/relative0-dark/${z}/${x}/${y}.png?tileSize=512&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error('upstream ' + r.status);
    const png = Buffer.from(await r.arrayBuffer()); res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120'); res.statusCode = 200; res.end(png);
  } catch (err) { console.error('traffic', err.message); send(res, 502, { error: 'Traffic did not answer' }); }
};
