// Live bus positions from TransitLive, trimmed for the map. Cached for 3 seconds so many riders share one upstream request.
const BASE = process.env.TRANSIT_BASE || 'https://transitlive.com';

module.exports = async (req, res) => {
  try {
    const r = await fetch(`${BASE}/json/buses.js?t=${Date.now()}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('upstream ' + r.status);
    const buses = (await r.json()).map(({ properties: p, geometry: g }) => ({
      b: +p.b, dir: +p.dir, r: String(p.r), line: String(p.line), offset: +p.offset, speed: +p.speed,
      lng: +g.coordinates[0], lat: +g.coordinates[1]
    })).filter(b => Number.isFinite(b.lat) && Number.isFinite(b.lng));
    res.setHeader('Cache-Control', 'public, s-maxage=3, stale-while-revalidate=10');
    res.status(200).json({ at: Date.now(), buses });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'TransitLive did not answer' });
  }
};
