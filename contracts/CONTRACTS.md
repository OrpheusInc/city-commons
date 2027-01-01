# Contracts

Fixed by the lead. Builders own only the files named in their job. Anything in `contracts/`, `verify/`, `pipeline/lib/`, `area.config.json`, `package.json` or `BRIEF.md` is changed by the lead only.

## Coordinates
Metres. x east, y up, z south. Origin is the config origin; y = 0 is the ground there (27.73 m above sea level). Tiles: `r0c0` northwest, `r0c1` northeast, `r1c0` southwest, `r1c1` southeast.

## Data
`node pipeline/build.ts normalize` writes `data/derived/area.json`: `buildings` (372, with `rings`, `solid`, `ground`, `height`, `tags`, `tile`, `landmark`), `roads`, `sidewalks`, `stairs`, `tunnels` (surveyed polygons with `kind` and `rings`), `curbs`, `walls`, `lights`, `ramps`, `signals`, `trees`, `parkTrees`, `paths`, `areas`, `poi`, `surround`. Query it with small node scripts; it is too large to print. `data/raw` is never edited.

## Assets
Stages write to `public/assets` and add manifest entries. Rebuild one: `node --disable-warning=ExperimentalWarning pipeline/build.ts buildings -- r0c0` (tile or building ids after `--`), `... landmarks -- patterson`, `... ground`, `... trees props collision`. A filtered run overwrites that tile's file with only the filtered buildings, so finish with an unfiltered run. GLBs hold no textures, only material names.

## Materials
`contracts/materials.ts` is the full list. Textures map in world metres from position and normal, so geometry needs no UVs (except `sign` and `leaves`). `mb.tint` multiplies the material colour (linear, 0 to 2), which is how brick, paint and stone vary per building. Textures are `public/assets/tex/<name>_c.webp` and `_n.webp`.

## Geometry
`pipeline/lib/mesh.ts`: `tri quad box flat lathe moulding frame withTint shell place`. Front faces are counter-clockwise. `mb.place(module, point, ux, scale, tint)` instances a module; always use it for repeated parts (windows, sills, brackets), never for walls. `pipeline/lib/walls.ts`: `wallFace` (wall with real holes, reveals and glass), `wallPoint`, `wallCap`, `roofOf`.

## Shell rule (V1 to V3)
Outside walls and roofs are drawn inside `mb.shell(building.id, ...)` and stay on the source outline and height. The top of the shell is the top of the source solid. Everything that sticks out or up (cornices, bays added for looks, stoops, chimneys, dormers, balustrades) is drawn outside `shell`. Landmarks follow the same rule with their source id.

## Facades
`pipeline/facades/<type>.ts` exports `modules`, `build(ctx)` and optional `finish(b, rand, override)` returning `{ wall, roof, tint, roofTint }` for caps, step walls and roofs. See `contracts/types.ts`. Options per building come from `data/overrides.json` through `ctx.override`. All choices use `ctx.rand`; never Math.random.

Budgets per building: about 1,500 static triangles for a rowhouse, 6,000 for a large building. Modules: 300 triangles for a window, at most two materials each, at most 14 modules per facade type.

## Ground
`ctx.surfaceY(x, z)` is the walking surface. Curb height 0.15 m. The ground stage writes `data/derived/surface.*`, and everything standing on the ground reads it.

## Runtime
`src/main.ts` `App` is `window.__dc`. URL options are in `src/settings.ts`. `App.view(camera)`, `App.runRoute()`, `App.playableAt`, `App.completeAt`, `App.player`, `App.loaded`, `App.renderer` are used by the checks and keep their meaning.

## Cameras
`contracts/cameras.json` (20 views) and `contracts/route.json` (90 second route) are frozen from the contracts commit on.

## Looking at work
`npx vite build && node --disable-warning=ExperimentalWarning scripts/shots.ts <outdir> <camera ids>` photographs the built scene in Chrome. Extra views: `CAM='[{"id":"x","pos":[0,2,0],"look":[10,3,0],"fov":60}]'`. Write images to your own scratch folder, never to `review/`.

## Credits
Every downloaded file gets a `CREDITS.md` row with its source link and license before use. CC0 or public domain for anything shipped. Generated files are listed by the lead.
