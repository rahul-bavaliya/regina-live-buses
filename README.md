# Regina live buses

A 3D live map of Regina's buses. Plain HTML and JavaScript, with two small Vercel functions that read the TransitLive feed. No keys and no build step.

## Run it
    node dev.mjs          # http://localhost:3000 (Node 20.11 or newer)

## Put it online
Push this folder to a GitHub repo and import it in Vercel with the default settings ("Other" framework, no build command).

## How it works
- `api/buses.js`: bus positions, cached 3 seconds. The page asks every 5 seconds.
- `api/arrivals.js`: predicted arrivals for one stop, cached 10 seconds.
- `data/`: routes, stops, timetable and streets. `snapshot.csv` is a recording, played only with `?replay` in the address or in a Claude preview.
- When online, water, parks, 3D buildings and street names come from OpenFreeMap.
- A bus's upcoming stop times are the timetable plus how late or early the bus is running. They are estimates.

## Install as an app
The site is an installable web app. Android and Windows (Chrome or Edge) get an **Install app** button. On iPhone and iPad the button shows the Share, Add to Home Screen steps. `sw.js` stores the app and timetable so it opens offline; bus positions always come from the network.

## Keep in mind
- The timetable in `data/` ends January 9, 2027. After that, download the new GTFS from openregina.ca, prepare it with `scripts/build-transit-data.mjs` from github.com/dev048patel/TransitRegina, then run `python3 scripts/build-data.py <that folder>`.
- TransitLive's feed has no published terms or guarantee, and the site's robots.txt disallows crawlers. Ask Regina Transit before promoting this widely.

## Credits
Contains information licensed under the Open Government Licence - City of Regina, prepared by the TransitRegina project. Streets © OpenStreetMap contributors (ODbL). `data/streets.json` is a derived database under the ODbL.
MapLibre GL JS is included in `vendor/` under its BSD licence.
