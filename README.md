# Poly, der Zyklop – Abenteuer auf den Zahleninseln

*Ein 3D-Mathe-Abenteuer im Stil klassischer Piraten-Adventures für die 5./6. Jahrgangsstufe am bayerischen Gymnasium.*

Poly, a friendly one-eyed cyclops, lives on a small Caribbean island and wants to sail from island to island. Every journey needs puzzles to be solved – and every puzzle is maths. His know-it-all parrot **Pi** explains things along the way.


<img width="1916" height="988" alt="image" src="https://github.com/user-attachments/assets/f51624e0-ee50-405a-97a1-4bc324f828b2" />

Three chapters are playable:

- **Chapter 1 – Null-Insel (Zero Island):** number line, ordering integers, adding and subtracting
- **Chapter 2 – Riff-Insel (Reef Island):** subtracting by adding the opposite, brackets, number walls, clever sums, counterexamples
- **Chapter 3 – Piratenhafen (Pirate Harbour):** credit and debt, the structure of terms, equations by trying and by inverse tasks, working backwards

**Play online: <https://cepsdev.github.io/poly-zyklop/>** – or go straight to chapter 2 (<https://cepsdev.github.io/poly-zyklop/?kapitel=2>) or chapter 3 (<https://cepsdev.github.io/poly-zyklop/?kapitel=3>)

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
| Turn the camera around Poly | drag with the mouse button held / swipe with one finger | , and . |
| Zoom | mouse wheel / pinch with two fingers | |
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

## Chapter 3: the story and the maths

The *Plus Two* sails into Pirate Harbour, where Captain Minusbeard is already waiting. With him is Ip, his new parrot: "Pi backwards", and he thinks backwards too. Minusbeard hands Poly a bill for the sail, the hat, the cannonballs, the sea chart and the ship. Penny Pelican, landlady of the harbour pub and keeper of the harbour's book of debts, chains the ship to the quay. The Pirate Code says that debtors do not sail, and that a quarrel over a ship is settled by *maths fencing*.

Poly checks the bill, and it turns out to add up to −100 gold, so Minusbeard owes *him*. Then Poly:

1. wins the sabre that Minusbeard pawned, at darts in Penny's pub;
2. earns a fencing licence from Maestro Espadon, a swordfish;
3. chases Ip, who snatched his hat, from perch to perch around the harbour;
4. drives Minusbeard off the end of the plank.

The *Plus Two* is Poly's for good, and the harbour celebrates with Egon's fireworks at dusk. Minusbeard can't resist bragging about his treasure: it lies on the island where everything multiplies, even debts.

| Puzzle | What the player does | LehrplanPLUS (Gymnasium, M5) |
| --- | --- | --- |
| **Penny's Book of Debts** – at the pub counter (5 rounds) → the bill is settled | gold coins (+1) and debt notes (−1), where a coin and a note make a zero pair worth 0; find the value of a purse; take debt notes away from a purse that has none by laying down zero pairs first: 2 − (−3) = 5; keep a running balance (paying + x, putting on the slate + (−x), a debt cancelled − (−x), a payout − x); fill in blotted entries like (−4) + x = 3 with the inverse task x = 3 − (−4); find the poorest guest by ordering the balances (absolute value = size of the debt) | 1.2 adding and subtracting shown with credit and debt, the equation a + x = b via the inverse task; 1.1 ordering, absolute value |
| **Darts for the Sabre** – in Penny's pub (4 rounds) → sabre | the board carries −10 … 10 with opposite numbers exactly opposite each other and the bull's-eye as 0, like a number line folded around zero (with only one eye, Poly never has to close one); add up three darts, opposites first; pick three fields that hit a target total; count down to exactly 0, where a negative dart raises the rest: 9 − (−4) = 13; final against Minusbeard: whoever ends closer to 0 (smaller absolute value) wins | 1.2 sums of several integers, clever order, subtracting negative numbers; 1.1 absolute value |
| **Espadon's Fencing School** – at the swordfish's pontoon (4 lessons and a practice bout) → fencing licence | a blow is a term, the parry its value; decide whether a term is a sum or a difference: the operation calculated *last* names it, wherever the minus signs are; take a bracket term apart in a calculation tree; turn words into terms and terms into words with the technical terms (addend, minuend, subtrahend; "subtract A from B" means B − A); in the practice bout Espadon attacks with words, and Poly parries with the right comeback | 1.2 structuring terms with brackets using the technical terms, sign vs. operation sign |
| **Ip's Backwards Riddles** – a hat chase around the harbour, one riddle per perch (5 perches) → Poly's hat | "I think of a number and add 9. I get 3."; solve x + a = b by systematic trying in a table (too big / too small); solve x − a = b and a − x = b with the inverse task and check by substituting – for a − x = b the inverse task is x = a − b, not x = b + a; work two-step riddles backwards by undoing each step; one perch is on the old fort's flagpole, only visible through the telescope on the west shore | 1.2 the equations a + x = b, x − a = b, a − x = b by trying or the inverse task; 3.2 working backwards |
| **Duel on the Plank** – maths fencing against Captain Minusbeard (finale) | Minusbeard attacks with boasts that hide a maths mistake ("−14 is bigger than 4 – as sure as my beard is a minus!"); Poly parries with the comeback card that has the right maths, or completes a comeback by typing the missing number; mixed review of chapters 1–3 (ordering, subtracting negative numbers, terms, equations, words, sums, debts, brackets); the boards are numbered −3 … 4 like a number line: every right answer drives Minusbeard one board back, a wrong one pushes Poly back, and there is no game over | review of 1.1 and 1.2 |

Once solved, every puzzle can be played again for practice: Penny's book and the darts, Espadon's lessons, Ip's riddles and a rematch on the plank. Around the harbour there are extra scenes, such as the Pirate Code sign with its four articles, Egon on the deck of the *Plus Two* (Minusbeard still owes him twelve years' wages) and the plank waiting over the water.

## Teaching approach

- Short mini-lessons from Pi and the island's mentors (Grandpa Tortuga, Egon, Madame Oktavia, Penny Pelican, Maestro Espadon) introduce each new idea.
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
               sailing, diving bell, number walls, magic square, prophecies, book of debts,
               darts, fencing school, backwards riddles, plank duel with comeback cards)
  story/       chapter director, story scripts for Null-Insel, Riff-Insel and Piratenhafen,
               optional scenes, mini-lessons, voyages, pub darts, fencing bout, hat chase
  engine/      game loop, camera, player, navigation, hotspots, input, assets
  world/       procedural islands and harbour town, ocean, sky, pier, stepping stones,
               reef gate, dartboard, props
    life/      sea and sky life: leaping fish, gulls, crabs, lagoon fish, a ray, dolphins
  characters/  procedural Poly, Pi, Ip, Grandpa Tortuga, Egon, Madame Oktavia,
               Captain Minusbeard, Penny Pelican and Maestro Espadon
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
- Pirate Harbour: `story.dbg('hafen')` starts chapter 3 from its beginning, and e.g. `story.dbg('ledgerDone', 'darts3')` opens the final of the darts. Flags in order: `hafenIntro`, `ledgerDone`, `dartsDone`, `fenceDone`, `licence`, `hatStolen`, `hatBack`, `duelWon`, `hafenDone`. Puzzles take the round to start at: `'ledger0'`–`'ledger4'`, `'darts0'`–`'darts3'`, `'fence0'`–`'fence4'` (4 = the practice bout) and `'riddles0'`–`'riddles4'`. Scenes: `'challenge'`, `'duel'`, `'ending'` (the flags the riddles, the duel and the ending need are set automatically). Hotspots: `'penny'`, `'darts'`, `'espadon'`, `'minusbart'`, `'kodex'`, `'ship'`, `'plank'`, `'lookoutScope'` and, during the hat chase, `'ip'`.
- `&maxdt=0.25` raises the per-frame time-step cap (default 0.05 s), so slow, software-rendered browsers still run in real time.

Independent of `?debug`, `?seed=123` sets the random seed of a game started with "New game", so the same play-through gets the same tasks.

## Roadmap (planned)

- **Chapter 4 – the island where everything multiplies:** multiplying and dividing integers (even debts – and what is minus times minus?).
- Later chapters: rational numbers and the decimal system.

## Credits and licences

Everything in this repository except the third-party parts listed below is © 2026 Tomas Prerovsky and released under the [MIT License](LICENSE). That covers the code, the story and dialogue texts, and everything generated in code: Poly, Pi, Ip, Grandpa Tortuga, Egon, Madame Oktavia, Captain Minusbeard, Penny Pelican, Maestro Espadon, the islands, the harbour town, the animals, water, music and sound effects.

Third-party parts keep their own licences:

- 3D models (ships, cannons, palms, chest, barrels …): [Pirate Kit by Kenney](https://kenney.nl), CC0 – see `public/assets/kenney/License.txt`.
- Fonts: Nunito and Pirata One (SIL Open Font License) via Fontsource.
- Built with [three.js](https://threejs.org) (MIT), TypeScript and Vite.
