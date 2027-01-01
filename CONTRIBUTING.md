# Contribute to City Commons

City Commons is a free, open 3D model of Washington, DC, built by volunteers in squares of 500 by 500 meters. It was inspired by [The Manhattan Project](https://the-manhattan-project-grok.com). DC comes first. Other cities follow.

## Early testing: what works today

The project was built for Dupont Circle and is being opened up now. Please know this before you start:

- You can build and view one square at a time by changing `area.config.json`. The shared viewer can't load several squares yet, so an accepted square may wait before it appears on the map.
- Some code still assumes Dupont Circle. The instructions on the map tell Claude Code to fix that in your copy. Send useful fixes as a separate pull request.
- The Bronze checks don't have a ready-made command yet. Claude Code writes it as part of your build.
- It has been tested only on a Mac with an M3 Max chip, Node 23.6 or newer, and Google Chrome.
- Check your plan's usage settings first. Turn paid extra usage off, or set a limit you're happy with.

Unfinished squares and honest problem reports are welcome. They're what we need most right now.

## Start

```bash
git clone https://github.com/OrpheusInc/city-commons.git
cd city-commons
npm ci --ignore-scripts
npm run build
npm start
```

Open http://localhost:4173. When you can walk around Dupont Circle, you're ready to build.

## Build a square

1. **Claim it.** Choose an open square on [the map](https://opencitycommons.org/#map) and open a "Claim a square" issue. A claim lasts seven days. Comment on the issue if you need longer. Without an update, the square opens again.
2. **Build it.** Copy the instructions from the map into Claude Code. They tell it to follow [SQUARE-BRIEF.md](SQUARE-BRIEF.md).
3. **Look at it.** Walk around and correct what feels wrong before you send it in.
4. **Package it.** Zip the finished model files and attach the zip to a release on your own fork.
5. **Open a pull request.** It contains only your `squares/<ID>/` folder, without the model files, and a link to the zip.

Maintainers run every check again. Your own results help us, but they don't decide the outcome.

You may use any AI tool or model. Use your own account, and never share a login or API key with the project.

## Smaller ways to help

These can start now. For traffic, sound, characters or interiors, read [ROADMAP.md](ROADMAP.md) and open an issue first.

- Correct a building front that looks wrong.
- Take your own photos of a block and release them under CC0 or CC BY.
- Review a square you know in real life.
- Improve shared trees, lamps, cars or materials. Discuss these in an issue first, because they affect every square.

## What a square may contain

Model files and data only: `.glb`, `.bin`, `.json`, `.webp`, `.png` and `.md`. Squares that contain scripts, programs or links to outside files are declined. Changes to the viewer, pipeline or checks go in a separate pull request that a maintainer reviews line by line.

## Sources and rights

- Use open data, your own work and openly licensed material. Use no Google, Apple or Bing imagery, and nothing taken from other 3D city projects.
- Anything that ends up in the model must be CC0, public domain, CC BY, or original. Photos under share-alike licenses may be used as references, but not as textures.
- Give every source a row in the square's `CREDITS.md`, with its link and license.
- Use invented shop names and plain walls in place of logos and murals, unless a license clearly allows the real thing.
- Sculptures can be under copyright even when they stand in public. Ask in your claim issue before modeling a modern one.

## Privacy and safety

- Model only what anyone can see from a public street.
- Include no real people, license plates or interiors. Interiors are planned as a later layer with their own rules, in [ROADMAP.md](ROADMAP.md).
- At protected government sites, use public sources and building exteriors only. Don't add security features, and don't collect new photos or scans.
- The city removed some data near protected sites on purpose. Estimate those heights from published sources, and mark them as estimated.

## Levels

| Level | Needed |
| --- | --- |
| Bronze | All Bronze checks pass when a maintainer runs them |
| Silver | Bronze, plus the visual review |
| Gold | Silver, plus sign-off from someone who knows the area and didn't build it |

Bronze squares go live. Anyone may improve a square later, and everyone who helped keeps their credit.

## Licenses

Code is under [Apache 2.0](LICENSE). The model and map data are under the [Open Database License](LICENSE-DATA.md). By opening a pull request, you agree that your contribution is shared under these licenses, and you confirm that you have the right to share it.
