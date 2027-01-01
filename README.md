# City Commons

A free, open 3D model of Washington, DC, built by volunteers one 500 by 500 meter square at a time. After DC, we hope to help other cities do the same.

**[See the map and pick a square](https://opencitycommons.org)** · [Walk Dupont Circle](https://opencitycommons.org/explore/) · [How to contribute](CONTRIBUTING.md)

Inspired by [The Manhattan Project](https://the-manhattan-project-grok.com), an explorable 3D New York. This is a separate project that uses none of its code or models.

**Status: early testing.** Dupont Circle is the first finished square. It passed ten of its twelve checks, and [REPORT.md](REPORT.md) explains the two it missed. Code is Apache 2.0, and [model and map data are ODbL](LICENSE-DATA.md).

There are no moving cars, sounds, visible characters or interiors yet. They are on the [roadmap](ROADMAP.md).

The rest of this page describes the Dupont Circle build.

---

# Dupont Circle in 3D

A model of Dupont Circle, Washington, DC, that you can walk and fly through in a browser. It covers 500 by 500 metres around the fountain, in summer, at midday or in evening light. Everything runs on your own computer.

## Start it

You need macOS, Node 23.6 or newer and Google Chrome.

```bash
npm ci --ignore-scripts
```

```bash
npm run build
```

```bash
npm start
```

Then open http://localhost:4173. The build makes the whole scene from the files in `data/` and takes about two minutes. It downloads nothing. To use another port: `npm start -- 4180`.

## Controls

| Key | What it does |
|---|---|
| Click the picture | Look around with the mouse (Esc frees it) |
| W A S D or arrows | Move |
| Shift | Move faster |
| F | Switch between walking and flying |
| E or Space, Q or C | Up and down while flying |
| M, P, H | Map, places, help |

"Get unstuck" puts you back on the nearest open ground.

Add `?q=lite` to the address for slower computers, or `?light=golden` for evening light.

## Check it

```bash
npm run verify
```

This measures every check V1 to V12 in BRIEF.md and prints the value, the limit and PASS or FAIL. It opens Chrome windows for about five minutes; leave the computer alone while it runs. `HEADED=0 npm run verify` does the same without windows.

## Another area

The area is set in `area.config.json`: its bounds, origin and source files. The pipeline reads everything else from those files. The five landmarks and the buildings drawn from photographs are specific to Dupont Circle.

## Where things are

- `pipeline/` builds the scene, `src/` is the viewer, `verify/` holds the checks.
- `data/raw/` holds the city and OpenStreetMap data.
- [REPORT.md](REPORT.md): results and known faults. [DECISIONS.md](DECISIONS.md): choices made.
- [CREDITS.md](CREDITS.md): every source and licence. City data is CC BY 4.0; OpenStreetMap data is ODbL.
