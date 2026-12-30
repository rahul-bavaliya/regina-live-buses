// One adapter per kind of live feed. A city in cities/index.json names the adapter it uses, so adding a city
// with a known feed type needs no new code. Every adapter returns the same shapes.
const cities = require('../cities/index.json');

const get = async (url, tries = 2) => {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'regina-live-buses (+https://github.com/rahul-bavaliya/regina-live-buses)' } });
      if (!r.ok) throw new Error('upstream ' + r.status);
      return await r.json();
    } catch (e) { if (i >= tries) throw e; await new Promise(ok => setTimeout(ok, 300)); }
  }
};

const adapters = {
  transitlive: {
    async buses({ base }) {
      const list = await get(`${base}/json/buses.js?t=${Date.now()}`); if (!Array.isArray(list)) throw new Error('unexpected answer');
      return list.map(({ properties: p, geometry: g }) => ({
        b: +p.b, dir: +p.dir || 0, r: String(p.r), line: String(p.line || ''), offset: +p.offset || 0, speed: Math.max(0, +p.speed || 0), lng: +g.coordinates[0], lat: +g.coordinates[1]
      })).filter(b => Number.isFinite(b.b) && b.lat && b.lng);
    },
    async arrivals({ base }, stop) {
      const list = await get(`${base}/ajax/livemap.php?action=stop_times&stop=${stop}&routes=all&lim=20&skip=0&ws=1`); if (!Array.isArray(list)) throw new Error('unexpected answer');
      return list.filter(a => /^\d{1,2}:\d{2}/.test(a.pred_time)).map(a => ({ time: a.pred_time, bus: a.bus_id, r: String(a.route_id), line: String(a.line_name || '') }));
    }
  }
};

exports.city = id => {
  const c = cities.find(x => x.id === (id || cities[0].id)); if (!c) return null;
  const feed = { ...c.feed, base: process.env.TRANSIT_BASE || c.feed.base };
  return { ...c, buses: () => adapters[feed.type].buses(feed), arrivals: stop => adapters[feed.type].arrivals(feed, stop) };
};
exports.send = (res, code, body, cache) => { res.setHeader('Cache-Control', cache || 'no-store'); res.status(code).json(body); };
