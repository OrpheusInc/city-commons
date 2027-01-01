# Brief: explorable 3D Dupont Circle

Build a browser-based, real-scale 3D Dupont Circle that a person can walk and fly through. It is the first piece of a possible larger Washington, DC model, so the pipeline must be reusable for other areas by changing one configuration file.

This weekend answers one question: can agents turn public data into a city area that looks right and runs fast, without a person steering?

## Area

A 500 m x 500 m square, split into four 250 m tiles. See `reference/region-map.jpg`.

- Bounds (longitude, latitude): west -77.0463, south 38.90745, east -77.0405, north 38.91195
- Local origin: -77.0434, 38.9097. Units are meters; x is east, y is up, z is south.
- Buildings crossing the edge are kept whole. Beyond the edge, show simple untextured building shapes for another 250 m so the view does not end in a void.

City data checked on December 31, 2026: 372 structures in the query, 365 with a height value, median maximum height about 14 m, tallest about 45 m. There were 482 street trees.

## In scope

- Walk (WASD and mouse, with collision) and fly
- All buildings, with generated facades in at least six types: brick rowhouse, stone rowhouse, mansion, pre-war apartment, mid-century office, modern office
- Five individually modeled landmarks:
  1. Dupont Circle fountain
  2. Patterson Mansion, 15 Dupont Circle
  3. Dupont Circle Building, 1350 Connecticut Avenue
  4. Whittemore House, 1526 New Hampshire Avenue
  5. Q Street Metro entrance, with generic signage and no Metro logo
- Streets, curbs, sidewalks, crosswalks, the circle's park and paths, and the Connecticut Avenue underpass openings. The underpass interior is closed off.
- Trees at their recorded positions, street lamps, benches, parked cars
- Midday and golden-hour lighting
- Small map, place menu with the five landmarks, controls help, credits, "get unstuck" button

## Out of scope

Moving traffic, pedestrians, interiors, Metro rides, sound, address search, phones, accounts, hosting. Do not add these, even if time remains. Spend spare time on visual quality and speed.

## Data

Query only the area. Do not download the citywide files. Save raw responses to `data/raw/` and never edit them.

| Need | Source |
| --- | --- |
| Building outlines and heights | `https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Facility_and_Structure/MapServer/2/query` |
| Street trees | `https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Urban_Tree_Canopy/MapServer/23/query` |
| Roads, paths, crossings, building details | OpenStreetMap through the Overpass API |
| Ground height | DC Open Data or USGS elevation data for the area |
| Textures | CC0 libraries such as Poly Haven and ambientCG, or generated in code |
| Landmark references | Wikimedia Commons and the Library of Congress, license recorded for each |

For both city queries use `geometry=<west,south,east,north>`, `geometryType=esriGeometryEnvelope`, `inSR=4326`, `outSR=4326`, `outFields=*`, `f=geojson`. Page through results if the service limits them.

- Height fields include `MAX_Z` and `MEDIAN_Z`. Confirm they mean height above ground before using them. Rooftop equipment can inflate the maximum.
- Estimate a missing height from its neighbors and list it in DECISIONS.md.
- City data is CC BY 4.0 and OpenStreetMap is ODbL. Show both credits in the app.
- If a source is down, retry for 30 minutes, then use OpenStreetMap as the fallback and log it.

## Technology

TypeScript, Vite and a pinned stable Three.js release. Use the WebGPU renderer with its WebGL 2 fallback. Ship glTF or GLB with compressed geometry and textures. No backend. Test with Playwright in headed Chrome so the real graphics chip is used.

## Order of work

1. **Set up.** Commit this folder unchanged as the first commit. Check tools, graphics access and every data source.
2. **Contracts.** One lead agent fixes coordinates, tile format, material list, facade interface and camera positions. Write `npm run verify` with all twelve checks; it should fail. Commit before any parallel work.
3. **One finished block.** Build the northwest tile's Q Street frontage to final quality, including a review. Do not scale up until V8 passes here.
4. **Scale out.** Use parallel agents with one small job each: a tile, a facade type, a landmark, trees, streets, interface.
5. **Review and repair.** Separate agents that did not build the work score it. Failed items go back with specific notes.
6. **Speed.** At least two agents work only on load time, memory and frame rate.
7. **Finish.** Run everything from a clean clone, write REPORT.md, tag the result.

Agents working at the same time use separate git worktrees or separate files. The lead merges.

## Checks run by `npm run verify`

Print one line per check: ID, measured value, limit, PASS or FAIL. Exit with an error if any fail. Record the computer and browser used.

| ID | Check | Limit |
| --- | --- | --- |
| V1 | Source structures inside the area that appear in the scene | 100%, apart from canopies and duplicates listed by ID |
| V2 | Footprint position error for every building | 0.5 m or less |
| V3 | Building height error against the chosen height field, where a height exists | 1 m or less for 95% of buildings; 3 m maximum |
| V4 | Recorded street trees present within 1 m, unless the point falls inside a building | 98% or more |
| V5 | Automated walker covers every sidewalk and crossing | 0 falls through the ground; 0 places where "get unstuck" fails |
| V6 | First playable view, empty cache, 50 Mbps simulated connection | 12 seconds or less |
| V7 | Compressed download to first playable view; whole area | 40 MB; 120 MB |
| V8 | Visual review, described below | Average 4.0 or more out of 5; no view below 3 |
| V9 | 90-second walk and fly route at 1440 x 900, High setting, on this Mac | Average 60 fps or more on a 60 Hz cap; slowest 1% at 45 fps or more |
| V10 | Same route with Chrome's processor slowdown at 4x, Lite setting | Average 30 fps or more |
| V11 | Browser memory after the full route | 1.5 GB or less |
| V12 | Console errors on the route; assets missing from CREDITS.md | 0; 0 |

### Visual review (V8)

Take 20 fixed screenshots: two of each landmark, one street-level view on each of six streets, two at the circle, and two from the air. Camera positions are fixed in step 2 and cannot move later.

Two review agents score each view separately. They did not build anything and see only the screenshot, licensed reference images of the same place, and this scale. Use the lower of the two scores.

- **5:** a local would recognize the exact spot, with no visible fault
- **4:** clearly this place, minor faults only
- **3:** right shapes and materials but generic
- **2:** wrong style, scale or obvious faults
- **1:** broken

Save scores and reasons in `review/scores.json`, along with the commit they apply to. Scores expire when the scene changes, so the final review must cover the final commit's scene.

## If time runs short, cut in this order

1. Golden-hour lighting
2. Parked cars and benches
3. The simple surroundings beyond the edge
4. Whittemore House, which then uses its generated facade

List every cut in REPORT.md. Cut items are removed from the relevant check by name. Never cut a check itself.

## Files to leave behind

`README.md`, `REPORT.md`, `DECISIONS.md`, `CREDITS.md`, `PROGRESS.md`, `review/` with the 20 final screenshots and scores, and a start command that works from a clean clone.
