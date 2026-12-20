# FIREBREAK — Scoop. Drop. Save the Pines.

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200) [![rank](https://make.fun/badge/best-flight-game-20261220-1200/CleoGloria/flight-game-02/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200) [![reward](https://make.fun/badge/best-flight-game-20261220-1200/CleoGloria/flight-game-02/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

A water-bomber flight game for the make.fun bounty
best-flight-game-20261220-1200 ("Make the best flight game", $100):
https://make.fun/bounty/best-flight-game-20261220-1200

Repository: CleoGloria/flight-game-02
https://github.com/CleoGloria/flight-game-02

Wildfire is eating the pine valley and creeping toward the village. You fly
the big red water bomber: skim the turquoise lake to scoop a full tank
(heavy, slow, spray everywhere), climb through the smoke thermals, and lay
a water curtain over the fire fronts. Repeat until every front is out,
then bring her home to the runway — gently, if you can.

## Play

Open `game/index.html` in desktop Chrome. Fully offline, no build step,
no network, no external assets — every pixel and sound is generated.

## Controls

- W / S or mouse wheel: throttle
- A / D or Left / Right: bank (banking turns, and costs lift)
- Up / Down arrows: pitch (climb / descend)
- Drag with the mouse: steer
- SPACE: drop the water tank
- P: pause, H: help, M: mute, R: retry after a crash

## Missions

1. Pine Ridge — three calm fire fronts. Learn the scoop.
2. Crosswind Canyon — a west wind pushes flames east, faster, with gusts.
3. Ember Dusk — embers spot new fires ahead of the front; fuel is tight.

## Rules of the sky

- Scoop only low over the lake, inside the speed window. A full tank makes
  the plane heavy: slower climb, lazier turns, higher stall speed.
- Water falls forward with your speed — lead the fire, drop from low.
- Smoke thermals lift you, but buffet the hull. Scraping trees, terrain or
  hitting the lake hard damages the plane. Too slow = stall.
- Fuel burns the whole flight. When the fires are out, land on the runway
  (or ditch softly on the lake) for a grade from S to D.

Seeded runs: add `?seed=1234` to the URL for a repeatable valley.
Best scores are kept in localStorage.

## Build

`node main.ts` copies `game/` and `screenshots/` to `$MAKEFUN_OUTPUT_DIR`
(or `/output`) and writes `dossier.json` via `vendor/makefun-game.ts`.

## License

MIT — see LICENSE.
