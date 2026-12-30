// The day list moves forward daily. Commit only for real changes, so the site is not redeployed for nothing.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1e9 }); let save = false;
for (const { id } of JSON.parse(fs.readFileSync('cities/index.json'))) {
  const f = `cities/${id}/network.json`, now = JSON.parse(fs.readFileSync(f)), was = JSON.parse(git('show', 'HEAD:' + f)), { days: a, from: x, to: b, ...rest } = now, { days: c, from: y, to: d, ...old } = was;
  if (b !== d || JSON.stringify(rest) !== JSON.stringify(old) || Object.keys(a).some(k => k in c && a[k] !== c[k]) || git('diff', '--stat', '--', `cities/${id}/timetable.json`).trim()) save = true;
}
if (!save) { console.log('No timetable changes'); process.exit(); }
git('config', 'user.name', 'github-actions[bot]'); git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
git('add', 'cities'); git('commit', '-m', 'Update timetables'); git('pull', '--rebase', 'origin', 'main'); git('push', 'origin', 'HEAD:main'); console.log('Saved');
