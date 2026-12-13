# Moonlit Reel 🎣

[![make.fun](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/xiatian-fun/moonlit-reel/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/xiatian-fun/moonlit-reel/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)

A tiny fishing day that rolls into night, built for the
[make.fun fishing game bounty](https://make.fun/bounty/best-fishing-game-20261213-1200).
Static files only — open `game/index.html` in a desktop browser and play offline,
or run `node serve.ts` and visit http://localhost:8080.

## How to play (30 seconds to learn)

1. **Hold** SPACE or the mouse to charge your cast, **release** to throw.
   Far casts reach deeper water and bigger fish.
2. Wait for the bobber… when the **!** appears, press fast to hook.
3. **Reel minigame:** hold to lift the green zone, release to let it fall.
   Keep the fish inside it to fill the catch bar — stray too long and the
   tension bar snaps your line.
4. Every catch is weighed and sold. Spend coins in the **tackle shop** (B)
   on a better rod, lure and line, and fill the **fish log** (L).

## What's in the lake

- 12 original species from Puddle Minnow to the legendary Pale Leviathan,
  each with its own art, weight range, fight and price
- A living day/night cycle (dawn, day, dusk, night) plus clear / rain / fog
  weather — trout bite in rain, moonfish only after dark
- Fish log with counts and personal bests, daily tally, persistent save
- Synthesized sound effects (WebAudio, no audio files), zero network requests

MIT licensed. `main.ts` hands the game in with the vendored make.fun library.
