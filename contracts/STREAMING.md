# Loading and unloading by position

Purpose: memory and drawing cost must depend on where the visitor is, not on how large the area is. The same scheme has to work unchanged when the area grows.

- **Cells.** Squares of 125 m, counted from the area's own origin: cell `(i, j)` covers x from `125 i` to `125 (i + 1)` and z from `125 j` to `125 (j + 1)`. Its name is `c<i>_<j>`, negative numbers included (`c-2_0`). A building belongs whole to the cell of its centre.
- **Two versions of every cell.** *Near* holds today's full detail, unchanged. *Far* is one simplified file per cell, for everything in it that can be seen from a distance: buildings, landmarks, ground, props and garden masses. Together the far files of the whole area stay under 600,000 triangles and 6 MB as sent.
- **File names.** Near: `tiles/buildings-<cell>.glb`, `tiles/ground-<cell>.glb`, `props/props-<cell>.glb`, `props/gardens-<cell>.glb`, and `landmarks/<id>.glb` as now. Far: `far/<cell>.glb`. The manifest entry has `role` (`tile`, `ground`, `props`, `landmark`, `far`), `cell`, and `box: [x0, y0, z0, x1, y1, z1]`.
- **Shells.** Only near files carry `_BID`, so V1, V2 and V3 keep measuring the full-detail buildings. Far files never do.
- **Running.** All far files stay loaded. The near files of a cell load when the camera comes within `near.load` metres of the cell's box and are released when it is farther than `near.drop`, both in `src/settings.ts` per quality. A cell shows its near version only when every near file of it is ready, and hides its far version in the same picture. No holes, no double drawing. Loading never stops the picture (V9's slowest 1% stays at 45 fps or better).
- **Releasing.** Geometry, instance lists, file bytes and materials' own buffers are freed on the graphics chip and in the page. Shared textures stay.
- **Ready.** `__dc.completeAt` is set when all far files and the near files due at the start position are loaded. `__dc.settled()` returns true when nothing is loading or waiting; screenshots wait for it.
- **Collision, trees and the map** stay whole for now.
