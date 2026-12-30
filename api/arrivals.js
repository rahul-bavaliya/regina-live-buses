// Predicted arrivals at one stop from TransitLive.
const BASE = process.env.TRANSIT_BASE || 'https://transitlive.com';

module.exports = async (req, res) => {
  const stop = String(req.query.stop || '');
  if (!/^\d{4}$/.test(stop)) return res.status(400).json({ error: 'A stop number has four digits' });
  try {
    const r = await fetch(`${BASE}/ajax/livemap.php?action=stop_times&stop=${stop}&routes=all&lim=20&skip=0&ws=1`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('upstream ' + r.status);
    const arrivals = (await r.json()).map(a => ({ time: String(a.pred_time), bus: a.bus_id, r: String(a.route_id), line: String(a.line_name) }));
    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=20');
    res.status(200).json({ arrivals });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'TransitLive did not answer' });
  }
};
