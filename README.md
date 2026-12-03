# Poly, der Zyklop – Abenteuer auf den Zahleninseln

*Ein 3D-Mathe-Abenteuer im Stil klassischer Piraten-Adventures für die 5./6. Jahrgangsstufe am bayerischen Gymnasium.*

Poly, a friendly one-eyed cyclops, lives on a small Caribbean island and wants to sail from island to island. Every journey needs puzzles to be solved – and every puzzle is maths. His know-it-all parrot **Pi** explains things along the way.


<img width="1916" height="988" alt="image" src="https://github.com/user-attachments/assets/f51624e0-ee50-405a-97a1-4bc324f828b2" />

**Part 1 – Null-Insel (Zero Island): adding and subtracting integers** is playable. Islands 2 and 3 will follow.

**Play online: <https://cepsdev.github.io/poly-zyklop/>**

- Runs in the browser on desktop, laptop and iPad (mouse, keyboard or touch)
- German and English: the browser language is used at first start, and the DE/EN button switches at any time
- No game over: escalating hints, a worked solution after three wrong tries, then a fresh variant of the task
- Progress is saved automatically in the browser (`localStorage`)

## Quick start

Requires Node.js 20+.

```bash
npm install
npm run dev        # development server, open the printed URL
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
npm test           # unit tests for the maths core
```

`dist/` is a static site with relative paths, so it can be copied to any web server or sub-folder (for example a school server). It must be served over HTTP; opening `index.html` directly from the file system does not work.

### Publishing on GitHub Pages

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). The `build` job installs the dependencies, runs the unit tests and builds the game, then the `deploy` job publishes `dist/` to GitHub Pages. If anything fails, the live version stays unchanged. Progress is shown in the repository's **Actions** tab. If only `deploy` fails (GitHub sometimes reports the freshly uploaded build as missing), open the run and click **Re-run failed jobs**.

One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Walk | click/tap the ground | W A S D / arrow keys |
| Use, talk | click/tap things and characters | E, Space or Enter when close |
| Next dialogue line | click/tap | Space |
| Ask Pi for help | parrot button | H |
| Menu | ☰ button | Esc |

## Part 1: the story and the maths

Poly needs a raft to reach Reef Island: **a rope, wood and a sail**. Grandpa Tortuga gives him the rope for mastering the number pier. The wood lies on a small island in the east, reachable only over sunken stepping stones. The sail is in Captain Minusbeard's chest, announced by a message in a bottle.

| Puzzle | What the player does | LehrplanPLUS (Gymnasium, M5) |
| --- | --- | --- |
| **Grandpa Tortuga's Number Pier** – walk on a pier whose planks form a number line (7 rounds) → rope | find numbers, opposite numbers and numbers with a given absolute value; walk *n* steps left/right; calculate terms like (−3) + 5 or 2 − 6 by walking | 1.1 number line, opposite number, absolute value; 1.2 adding and subtracting |
| **The Tablet of Order** – raises the sunken stepping stones (4 rounds) → wood | sort integers; put < or > between pairs that trigger typical misconceptions (−7 vs −3, 0 vs −5 …); sort by absolute value; judge statements and find counterexamples | 1.1 ordering, absolute value, true/false statements with counterexamples |
| **Captain Minusbeard's Chest** – two combination locks with three wheels each → sail | set each wheel to the result: (−6) + 12, 4 − 5, the opposite of 9, (−3) − 4, 5 + (−8), \|−4\| + (−7) … | 1.2 sums and differences, sign vs. operation sign, brackets |
| **Course for Reef Island** – plan the raft's route (3 legs) | choose wind (+) and current (−) cards so the sum reaches the island without stopping on a reef | 1.2 sums of several integers, intermediate results, order of summands |

There are also optional scenes around the island, such as Pi's campfire stories with a temperature quiz ("Which is warmer: −14 °C or −6 °C?"), a telescope view of the next islands, a shipwreck and a crab.

Teaching approach:
- Short mini-lessons from Grandpa Tortuga and Pi introduce each new idea.
- Hints escalate: the first wrong try gives an idea, the second a concrete hint, the third a worked solution. Pi can also be asked for a hint at any time.
- Wrong answers get feedback that names the typical mistake (wrong side of zero, wrong direction, miscounted).
- Negative numbers are shown in red and positive numbers in blue.
- Solved tasks earn doubloons: 3 at the first try without hints, 2 otherwise, 1 after a worked solution.
- The end card shows stars, tasks solved, first-try answers, hints used and doubloons.

## Project structure

```
src/
  math/        pure task generators, checks, hints and worked solutions (+ unit tests)
  puzzles/     puzzle UIs: pier (3D), panel puzzles (ordering, lock, sailing)
  story/       story script for Null-Insel, optional scenes, mini-lessons, voyage
  engine/      game loop, camera, player, navigation, hotspots, input, assets
  world/       procedural island, ocean, sky, pier, stepping stones, props
  characters/  procedural Poly, Pi and Grandpa Tortuga
  ui/          HUD, dialogues, panels, title and menu screens
  state.ts     save game: story flags, inventory, doubloons, statistics
  audio.ts     procedurally generated music and sound effects
  i18n.ts      UI texts (DE/EN); story texts live next to the scenes
public/assets/kenney/   Kenney "Pirate Kit" models
```

### Debugging

Open the game with `?debug` to expose `game`, `ui`, `story` and `state` on `window`. Then:
- `story.dbg('pierDone', 'order')` starts a new game with all story flags up to and including the first argument set. It then uses a hotspot (e.g. `'chest'`, `'campfire'`) or plays a scene (`'pier'`, `'order'`, `'lock'`, `'sail'`, `'scout'`, `'arrival'`). Flags in order: `intro`, `metTortuga`, `pierDone`, `tabletSeen`, `orderDone`, `logsTaken`, `bottleRead`, `chestOpen`, `raftBuilt`, `sailed`.
- `&maxdt=0.25` raises the per-frame time-step cap (default 0.05 s), so slow, software-rendered browsers still run in real time.

Independent of `?debug`, `?seed=123` sets the random seed of a game started with "New game", so the same play-through gets the same tasks.

## Roadmap (planned)

- **Island 2 – Reef Island:** subtracting negative numbers with a diving bell (floats +, weights −; removing a weight means −(−a)), number walls, magic squares.
- **Island 3 – Pirate Harbour:** a ledger of gold and debts, missing-number equations, and an arithmetic sword-fighting duel as the finale.
- Later chapters: rational numbers and the decimal system.

## Credits and licences

Everything in this repository except the third-party parts listed below is © 2026 Tomas Prerovsky and released under the [MIT License](LICENSE). That covers the code, the story and dialogue texts, and everything generated in code: Poly, Pi, Grandpa Tortuga, the island, water, music and sound effects.

Third-party parts keep their own licences:

- 3D models (ships, palms, chest, barrels …): [Pirate Kit by Kenney](https://kenney.nl), CC0 – see `public/assets/kenney/License.txt`.
- Fonts: Nunito and Pirata One (SIL Open Font License) via Fontsource.
- Built with [three.js](https://threejs.org) (MIT), TypeScript and Vite.
