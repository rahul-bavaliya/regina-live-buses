# Regina live buses

A live 3D map of Regina's buses that installs like an app. Live at https://regina-live-buses.vercel.app

Plain HTML and JavaScript with four small Vercel functions. No keys needed, no build step, no packages to install.

    node dev.mjs                      # run it at http://localhost:3000 (Node 22)
    node --test "test/*.test.mjs"     # run the tests

## What is where
| Path | Purpose |
|---|---|
| `index.html`, `app.js` | The page |
| `core.js` | Times, distances and predictions, shared with the tests |
| `api/_feeds.js` | One adapter per kind of live feed |
| `api/buses.js`, `api/arrivals.js` | Live positions and arrivals, briefly cached for all riders |
| `bus3d.js` | The lifelike 3D bus, its interior, stop signs, daylight and shadows, drawn with three.js (MIT) |
| `api/traffic.js` | Live traffic colours, off until a key is set |
| `api/health.js` | For an uptime monitor: 200 when healthy, 503 when the feed is down or the timetable has three days or less left |
| `cities/index.json` | Every city and its settings |
| `cities/<id>/` | Stops, routes, timetable and streets for one city |
| `sw.js` | Offline support. Raise the number in `CACHE` when you rename or remove a file |

## Satellite and live traffic
Satellite pictures come from Esri World Imagery and are not live. Esri asks sites that use it to hold an ArcGIS account; check its terms before launch.
Live traffic needs a TomTom key: create one at developer.tomtom.com, add it in Vercel under Settings, Environment Variables as `TOMTOM_KEY`, and redeploy. The traffic button then appears by itself.

## Timetables update themselves
Every Vercel deployment fetches the newest timetable first (`buildCommand` in `vercel.json`) and keeps the stored one if that fails. A nightly GitHub job does the same between deployments:
`.github/workflows/timetable.yml` downloads the city's official GTFS file every night, rebuilds the timetable, checks it, and commits only if something changed. Vercel then redeploys. A broken or much smaller file is refused and the run fails, so GitHub emails you. GitHub pauses scheduled jobs after 60 days without activity in the repo; press **Enable** in the Actions tab if that happens.

Around holidays, compare the city's announcement with the file. If they differ, add the date under `corrections` in `cities/index.json`.

## Adding a city
1. Add an entry to `cities/index.json`: name, time zone, GTFS address, map centre and bounds, and the live feed.
2. If its live feed is a new kind, add an adapter in `api/_feeds.js` that returns the same shapes. Today there is one: `transitlive`. Most larger Canadian cities publish GTFS-Realtime, which would be one adapter shared by all of them.
3. Run `node scripts/build-city.mjs <id>`, add a `streets.json` (it may be `{"major":[],"minor":[]}`), and add the city to the timetable workflow and to `ends` in `api/health.js`.
4. Check the city's data licence and put its required credit in `licence`.

Very large cities need their timetable split by route before this scales to them; the page loads the whole file today.

## Before promoting it widely
TransitLive publishes no terms for its feed and its robots.txt turns crawlers away. Ask Regina Transit for permission.

## Credits
Contains information licensed under the Open Government Licence – City of Regina. The first copy was prepared by the TransitRegina project. Streets © OpenStreetMap contributors (ODbL); `streets.json` is a derived database under the ODbL. MapLibre GL JS (BSD) is in `vendor/`. Anybody and Instrument Sans (OFL) are in `fonts/`.

## Traffic

Without a key, busy roads are estimated from the buses' own speeds over the last 10 minutes, leaving out buses serving a stop or waiting at the end of a route. With `TOMTOM_KEY` set in Vercel, the map shows TomTom's live traffic instead.
