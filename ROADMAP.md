# Roadmap

City Commons was inspired by [The Manhattan Project](https://the-manhattan-project-grok.com), which has traffic, sound, a visible character and building interiors. We don't have those yet. This page says what exists, what we plan to add, and how each part can be added without rebuilding finished squares.

There are no dates. The order depends on who volunteers and what the early tests teach us.

## What exists today

Dupont Circle only: one 500 by 500 meter square that you can walk through in first person or fly over. It has buildings, streets, trees, parked cars, two lighting settings, a map and a place menu. Nothing in the streets moves, there is no sound, you can't see a character, and you can't go inside buildings.

## What's planned

| Layer | What it adds | Starts when | Done for a square when |
| --- | --- | --- | --- |
| 1. Many squares together | Walk from one square into the next without a loading screen | In progress | No visible join, and memory stays within its limit |
| 2. A more realistic scene | Varied trees, worn roads and paving, better cars, richer light and weather | Can start now, as shared improvements | Visual review scores rise and speed limits still pass |
| 3. A character you can see | A walking figure with a third-person view, then a choice of characters | Can start now, in the viewer | It walks, turns, climbs steps and never blocks the view |
| 4. Moving cars | Traffic that stays in its lanes, obeys signals and stops for people | After layer 1, because cars cross between squares | An hour of simulated traffic without collisions, jams or cars vanishing in view |
| 5. Sound | Cars that you hear coming, plus parks, fountains, streets and indoor sounds | City sounds can start now; car sounds need layer 4 | Sounds match what is nearby, and there is a clear mute control |
| 6. Interiors | Rooms and spaces that you can enter, starting with a few public landmarks and growing to many | After one interior proves the method | You can walk in and out without a loading screen, and the square still meets its limits |
| 7. People and city life | Pedestrians, cyclists, and trains or buses | After layers 3 and 4 | They behave believably and speed limits still pass |

## How layers stay separate

These rules protect finished squares:

1. **The base stands alone.** Buildings, ground and streets never depend on a layer. Every square must still work with all layers off.
2. **Layers are optional files.** They live in `squares/<ID>/layers/<name>/`, each with its own version, credits and report. If one is missing or broken, the viewer skips it.
3. **Base squares keep what layers will need.** That means stable building IDs, lane and sidewalk lines with directions, signal positions, real door positions where known, and a material name for every surface. Materials tell the viewer how footsteps and echoes should sound.
4. **Each layer has its own budget** for download size, memory and speed, set before work begins. A layer that doesn't fit stays off by default.
5. **Visitors can turn layers off.** Sound starts only after they ask for it, and "reduce motion" is respected.
6. **Program code is reviewed separately.** Squares contain data only. Traffic, character and sound code belongs in the shared viewer.

The exact file format for each layer will be written and tested on Dupont Circle before anyone is asked to build it elsewhere. Until then, please discuss layer work in an issue first.

## Interiors: extra care

- Start with places that are open to the public, such as stations, libraries, museums and lobbies.
- Use published plans, openly licensed photographs, or the owner's written permission.
- Don't model private homes, staff-only areas, security features, or the inside of protected government buildings.
- Label every invented room as invented.

## Later

More cities, then towns, campuses, parks and trails. We also hope to add verified accessibility information, such as curb ramps, steps and slopes. Nobody should rely on City Commons to plan an accessible route today.
