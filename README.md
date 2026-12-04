# Poly, der Zyklop – Abenteuer auf den Zahleninseln

*Ein 3D-Mathe-Abenteuer im Stil klassischer Piraten-Adventures für die 5./6. Jahrgangsstufe am bayerischen Gymnasium.*

Poly, a friendly one-eyed cyclops, lives on a small Caribbean island and wants to sail from island to island. Every journey needs puzzles to be solved – and every puzzle is maths. His know-it-all parrot **Pi** explains things along the way.


<img width="1916" height="988" alt="image" src="https://github.com/user-attachments/assets/f51624e0-ee50-405a-97a1-4bc324f828b2" />

Two chapters are playable:

- **Chapter 1 – Null-Insel (Zero Island):** number line, ordering integers, adding and subtracting
- **Chapter 2 – Riff-Insel (Reef Island):** subtracting by adding the opposite, brackets, number walls, clever sums, counterexamples

Island 3, Pirate Harbour, will follow.

**Play online: <https://cepsdev.github.io/poly-zyklop/>** – or go straight to chapter 2: <https://cepsdev.github.io/poly-zyklop/?kapitel=2>

- Runs in the browser on desktop, laptop and iPad (mouse, keyboard or touch)
- The title screen names the chapter you are in and its topics. **Choose chapter** starts any chapter, for example for a lesson on its topic. A save that already got that far is kept; otherwise a fresh game starts at that chapter (after asking, if there is a save). A link with `?kapitel=N` puts a *Play chapter N* button on the title screen.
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

## Chapter 1: the story and the maths

Poly needs a raft to reach Reef Island: **a rope, wood and a sail**. Grandpa Tortuga gives him the rope for mastering the number pier. The wood lies on a small island in the east, reachable only over sunken stepping stones. The sail is in Captain Minusbeard's chest, announced by a message in a bottle.

| Puzzle | What the player does | LehrplanPLUS (Gymnasium, M5) |
| --- | --- | --- |
| **Grandpa Tortuga's Number Pier** – walk on a pier whose planks form a number line (7 rounds) → rope | find numbers, opposite numbers and numbers with a given absolute value; walk *n* steps left/right; calculate terms like (−3) + 5 or 2 − 6 by walking | 1.1 number line, opposite number, absolute value; 1.2 adding and subtracting |
| **The Tablet of Order** – raises the sunken stepping stones (4 rounds) → wood | sort integers; put < or > between pairs that trigger typical misconceptions (−7 vs −3, 0 vs −5 …); sort by absolute value; judge statements and find counterexamples | 1.1 ordering, absolute value, true/false statements with counterexamples |
| **Captain Minusbeard's Chest** – two combination locks with three wheels each → sail | set each wheel to the result: (−6) + 12, 4 − 5, the opposite of 9, (−3) − 4, 5 + (−8), \|−4\| + (−7) … | 1.2 sums and differences, sign vs. operation sign, brackets |
| **Course for Reef Island** – plan the raft's route (3 legs) | choose wind (+) and current (−) cards so the sum reaches the island without stopping on a reef | 1.2 sums of several integers, intermediate results, order of summands |

There are also optional scenes around the island, such as Pi's campfire stories with a temperature quiz ("Which is warmer: −14 °C or −6 °C?"), a telescope view of the next islands, a shipwreck and a crab.

## Chapter 2: the story and the maths

Poly's raft *Plus One* wrecks on a coral off Reef Island, and his hat sinks into the Blue Hole. The diving station on the jetty belongs to Egon, a grumpy hermit crab who lives in Captain Minusbeard's old diving helmet. To get away again Poly needs **a ship, cannonballs, an open reef gate and a sea chart**. He raises Minusbeard's sunken *Minus Two* and renames her the *Plus Two* – her opposite number. He cracks the number lock of Minusbeard's powder room, blasts the boulder out of the reef gate, and wins the sea chart from Madame Oktavia, an octopus fortune-teller who was stuck outside the reef.

| Puzzle | What the player does | LehrplanPLUS (Gymnasium, M5) |
| --- | --- | --- |
| **Egon's Diving Bell** – a diving lesson at the end of the jetty (5 rounds) → Poly's hat | floats (+) and weights (−) set the bell's depth; predict the depth after attaching or taking away one of them – taking away a weight lifts the bell: (−7) − (−3) = (−7) + 3; name minuend, subtrahend and difference; reach the same depth in two ways | 1.2 subtracting as adding the opposite number, sign vs. operation sign, technical terms |
| **Raising the *Minus Two*** (2 stages: −12 m → −6 m → 0 m) → ship | choose lifting bags to attach and ballast to throw out; every solution needs both, because throwing out ballast of −4 lifts the ship by −(−4) = +4 | 1.2 sums and differences of several integers |
| **Minusbeard's Powder Room** – number walls on the door's number lock (4 walls) → cannonballs | complete number walls: going up, each brick is the sum of the two below it; going down, a brick is the one above minus its neighbour; some bricks are bracket terms like 7 − (3 − 5), where ignoring the brackets is the classic mistake | 1.2 the equations a + x = b and a − x = b via the inverse task; terms with brackets |
| **Cannon Practice** (4 rounds) and **the Boulder in the Reef Gate** → open gate | complete a flight table (new height = old height + change, and the change drops by 2 every tick); choose rise and powder to hit targets at deck height, below it and behind a rock; finally hit the boulder's weak spot – no ball can fly over it | 1.2 sums of several integers with intermediate results; 1.1 number line (heights above and below deck) |
| **Madame Oktavia's Magic Square** (3 rounds) | find the missing stones of a magic square with the numbers −4 … 4, where every line adds up to 0; after a spell adds +k to every stone, find the new magic sum and the missing stones; add mixed numbers cleverly by merging opposite numbers and round sums first | 1.2 clever calculation with the commutative and associative laws |
| **Oktavia's Prophecies** (3 per visit) → sea chart | judge claims about all numbers ("subtracting always makes things smaller", "you can simply leave out brackets" …): disprove a false one with a counterexample on the number wheels, or confirm a true one | 1.1 checking statements, counterexamples; 1.2 brackets, every difference as a sum |
| **Course for Pirate Harbour** – sailing 2.0 (3 legs, two cannon shots at sea in between) | Minusbeard's cards already lie on the chart; playing a card from the hand adds its value, taking one of his cards away subtracts it: removing a current of −3 moves the ship by −(−3) = +3 | 1.2 adding and subtracting several integers, every difference as a sum |

Around the island there are small extra scenes, such as the sign of Egon's diving station, the coral that sank the raft and a look at the boulder in the reef gate.

## Teaching approach

- Short mini-lessons from Pi and the island's mentors (Grandpa Tortuga, Egon, Madame Oktavia) introduce each new idea.
- Hints escalate: the first wrong try gives an idea, the second a concrete hint, the third a worked solution. Pi can also be asked for a hint at any time.
- Wrong answers get feedback that names the typical mistake (wrong side of zero, wrong direction, miscounted).
- Negative numbers are shown in red and positive numbers in blue.
- Solved tasks earn doubloons: 3 at the first try without hints, 2 otherwise, 1 after a worked solution.
- The end card shows stars, tasks solved, first-try answers, hints used and doubloons.

## Project structure

```
src/
  math/        pure task generators, checks, hints and worked solutions (+ unit tests)
  puzzles/     puzzle UIs: pier and cannon range (3D), panel puzzles (ordering, lock,
               sailing, diving bell, number walls, magic square, prophecies)
  story/       chapter director, story scripts for Null-Insel and Riff-Insel,
               optional scenes, mini-lessons, voyages
  engine/      game loop, camera, player, navigation, hotspots, input, assets
  world/       procedural islands, ocean, sky, pier, stepping stones, reef gate, props
  characters/  procedural Poly, Pi, Grandpa Tortuga, Egon and Madame Oktavia
  ui/          HUD, dialogues, panels, title and menu screens
  state.ts     save game: story flags, inventory, doubloons, statistics
  audio.ts     procedurally generated music and sound effects
  i18n.ts      UI texts (DE/EN); story texts live next to the scenes
public/assets/kenney/   Kenney "Pirate Kit" models
```

### Debugging

Open the game with `?debug` to expose `game`, `ui`, `story` and `state` on `window`. Then:
- `story.dbg('pierDone', 'order')` starts a new game with all story flags up to and including the first argument set. It then uses a hotspot (e.g. `'chest'`, `'campfire'`) or plays a scene (`'pier'`, `'order'`, `'lock'`, `'sail'`, `'scout'`, `'arrival'`). Flags in order: `intro`, `metTortuga`, `pierDone`, `tabletSeen`, `orderDone`, `logsTaken`, `bottleRead`, `chestOpen`, `raftBuilt`, `sailed`.
- The same works for Reef Island, e.g. `story.dbg('bellDone', 'raise')`, and `story.dbg('riff')` starts that chapter from its beginning. Flags in order: `riffIntro`, `metEgon`, `bellDone`, `shipRaised`, `wallDone`, `practiceDone`, `gateOpen`, `magicDone`, `chartFound`, `sailed2`. Scenes: `'dive'`, `'raise'`, `'wall'`, `'cannon'`, `'rock'`, `'okt'`, `'magic'`, `'prophecy'`, `'voyage'`, `'arrival'`; hotspots include `'egon'`, `'powder'`, `'ship'`, `'oktavia'`, `'diveSign'` and `'gateRock'`.
- `&maxdt=0.25` raises the per-frame time-step cap (default 0.05 s), so slow, software-rendered browsers still run in real time.

Independent of `?debug`, `?seed=123` sets the random seed of a game started with "New game", so the same play-through gets the same tasks.

## Roadmap (planned)

- **Island 3 – Pirate Harbour:** a ledger of gold and debts, missing-number equations, and an arithmetic sword-fighting duel as the finale.
- Later chapters: rational numbers and the decimal system.

## Credits and licences

Everything in this repository except the third-party parts listed below is © 2026 Tomas Prerovsky and released under the [MIT License](LICENSE). That covers the code, the story and dialogue texts, and everything generated in code: Poly, Pi, Grandpa Tortuga, Egon, Madame Oktavia, the islands, water, music and sound effects.

Third-party parts keep their own licences:

- 3D models (ships, cannons, palms, chest, barrels …): [Pirate Kit by Kenney](https://kenney.nl), CC0 – see `public/assets/kenney/License.txt`.
- Fonts: Nunito and Pirata One (SIL Open Font License) via Fontsource.
- Built with [three.js](https://threejs.org) (MIT), TypeScript and Vite.
