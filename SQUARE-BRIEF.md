# Brief: build one square

This is the source of truth for a square. Don't edit it in a square's pull request.

## What to build

Everything inside the square's bounds that can be seen from a public street: buildings, ground, streets, sidewalks, crossings, street trees and street furniture, in summer, in midday light.

- Keep a building whole when it crosses the edge. It belongs to the square that contains its center.
- Model at least two local landmarks individually when licensed references exist.
- Give every other building a generated front that suits its type and street.
- Leave out moving traffic, people, interiors and sound. These are planned as separate layers. See [ROADMAP.md](ROADMAP.md).
- Keep what those layers will need in `layers-ready.json`: city building IDs; lane and sidewalk center lines with their direction; signal positions; and door positions where the data or a photograph shows them. Include only what you know, and list what is missing. This file is helpful but not yet a check.

## Coordinates

Use meters, with x east, y up and z south. All DC squares share one origin: longitude -77.0434, latitude 38.9097, with y = 0 at the ground there, 27.73 m above sea level. Follow `contracts/CONTRACTS.md` and `contracts/STREAMING.md` for file names, materials and budgets.

## Data

Save raw responses and never edit them. Query only the square.

| Need | Source |
| --- | --- |
| Building outlines | DC `Facility_and_Structure/MapServer/1`, which supports GeoJSON |
| Building solids and heights | DC `Facility_and_Structure/MapServer/2`. It holds 3D solids, so request `f=json`. GeoJSON fails on this layer. |
| Street trees | DC `Urban_Tree_Canopy/MapServer/23` |
| Curbs, sidewalks, roads | DC `Planimetrics_2023/MapServer`, layers 3, 11 and 10 |
| Paths, crossings, building details | OpenStreetMap through the Overpass API |
| Ground height | USGS 3DEP |

City layers start with `https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/`. They return at most 1,000 records at a time, so page through the results.

## Say how you know

Give every building a `basis` in the square's data: `measured`, `estimated` or `invented`, for its position, height and front separately. Never label a guess as measured.

## Bronze checks

| ID | Check | Limit |
| --- | --- | --- |
| B1 | City structures present, once each | 100%, apart from canopies and duplicates listed by ID |
| B2 | Outline position | Within 0.5 m |
| B3 | Height, where the city has one | 95% within 1 m; none over 3 m without an approved exception |
| B4 | Recorded street trees within 1 m | 98% |
| B5 | Automated walk over every sidewalk and crossing | No falls, no places where "get unstuck" fails |
| B6 | Edges shared with finished neighbors | No ground step over 0.25 m; streets and curbs line up within 0.25 m |
| B7 | Compressed size | 50 MB or less for the square |
| B8 | Speed on the standard route, on the maintainers' test computer | Average 59 frames per second or more on a 60 Hz cap; slowest 1% at 45 or more |
| B9 | Browser memory added by the square, above an empty browser | 1.6 GB or less, and released after leaving |
| B10 | Errors; sources missing from CREDITS.md; `basis` labels missing | 0; 0; 0 |

B7 to B9 are starting values. They may change after the first outside squares are tested.

## Silver: visual review

Fix 12 camera positions before building the fronts: two per landmark, and the rest at street level and from the air. Two reviewers who built nothing score each view against licensed photographs, and the lower score counts.

- 5: a local would recognize the exact spot, with no visible fault
- 4: clearly this place, with minor faults
- 3: right shapes and materials, but generic
- 2: wrong style or scale
- 1: broken

Silver needs an average of 3.8 or more, with no view below 3. Maintainers use new reviewers and mix in views with known scores, to make sure that reviewers are neither too kind nor too strict.

## Order of work

1. Fetch and check the data. List landmarks and usable photographs.
2. Write the checks and watch them fail. Commit.
3. Build the whole square plainly. Pass B1 to B6.
4. Finish one block to full quality and review it.
5. Finish the rest in parallel, one small job per agent.
6. Review and repair, for at most three rounds.
7. Work on speed and memory, test from a clean clone, and write the report.

Never loosen, skip or hard-code a check.

## What to hand in

In the pull request, under `squares/<ID>/`: `area.config.json`, `manifest.json` with a SHA-256 checksum for every model file, `layers-ready.json`, `CREDITS.md`, `REPORT.md` with every measured value and known fault, and `review/` with the 12 screenshots. Put the model files in the linked zip.
