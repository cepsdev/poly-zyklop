import * as THREE from 'three';
import { loc, type Loc } from '../loc';
import { state } from '../state';
import { audio } from '../audio';
import { fmt } from '../math/integers';
import type { Rng } from '../math/rng';
import { wait } from '../engine/tween';
import { goldToast } from '../puzzles/common';
import { SPOTS } from '../world/world';
import type { Stage } from './stage';

/** Small optional scenes around Null-Insel: jokes, a temperature quiz and the telescope view. */

export async function cave(st: Stage): Promise<void> {
  await st.say('poly', 'Meine Höhle. Gemütlich – aber da drin ist es stockdunkel.', 'My cave. Cosy – but it’s pitch-dark in there.');
  await st.say('pi', 'So dunkel, dass man die Hand nicht vor *Augen* sieht?', 'So dark you can’t see your hand in front of your *eyes*?');
  await st.say('poly', 'Vor *Auge*, Pi. Einzahl.', 'In front of my *eye*, Pi. Singular.');
}

interface Quiz {
  q: Loc;
  answer: number;
  choices: number[];
  why: Loc;
}

function makeQuiz(rng: Rng): Quiz {
  const options = (answer: number, wrong: number[]) => {
    const set = [answer, ...wrong.filter((w, i) => w !== answer && wrong.indexOf(w) === i)].slice(0, 4);
    return rng.shuffle(set);
  };
  const kind = rng.int(0, 2);
  if (kind === 0) {
    const a = -rng.int(4, 12);
    const d = rng.int(-a + 1, -a + 8);
    const r = a + d;
    return {
      q: loc(
        `Am Nordpol hatte es morgens *${fmt(a)} °C*. Bis mittags wurde es *${d} Grad wärmer*. Wie warm war es mittags?`,
        `At the North Pole it was *${fmt(a)} °C* in the morning. By noon it got *${d} degrees warmer*. How warm was it at noon?`,
      ),
      answer: r,
      choices: options(r, [-r, a - d, -a + d]),
      why: loc(
        `Wärmer heißt: auf dem Thermometer nach oben – wie auf dem Zahlenstrahl nach rechts. ${fmt(a)} + ${d} = ${fmt(r)}.`,
        `Warmer means: up on the thermometer – like going right on the number line. ${fmt(a)} + ${d} = ${fmt(r)}.`,
      ),
    };
  }
  if (kind === 1) {
    const a = rng.int(2, 8);
    const d = rng.int(a + 2, a + 9);
    const r = a - d;
    return {
      q: loc(
        `Abends hatte es *${a} °C*. In der Nacht wurde es *${d} Grad kälter*. Wie kalt war es nachts?`,
        `In the evening it was *${a} °C*. During the night it got *${d} degrees colder*. How cold was it at night?`,
      ),
      answer: r,
      choices: options(r, [-r, a + d, -(a + d)]),
      why: loc(
        `Kälter heißt: nach unten – wie auf dem Zahlenstrahl nach links, über die Null hinweg. ${a} − ${d} = ${fmt(r)}.`,
        `Colder means: down – like going left on the number line, right past zero. ${a} − ${d} = ${fmt(r)}.`,
      ),
    };
  }
  const x = -rng.int(6, 15);
  const y = -rng.int(1, -x - 2);
  const colder = rng.bool();
  return {
    q: colder
      ? loc(`Was ist *kälter*: ${fmt(x)} °C oder ${fmt(y)} °C?`, `Which is *colder*: ${fmt(x)} °C or ${fmt(y)} °C?`)
      : loc(`Was ist *wärmer*: ${fmt(x)} °C oder ${fmt(y)} °C?`, `Which is *warmer*: ${fmt(x)} °C or ${fmt(y)} °C?`),
    answer: colder ? x : y,
    choices: rng.shuffle([x, y]),
    why: colder
      ? loc(
          `${fmt(x)} liegt weiter unter null als ${fmt(y)} – auf dem Zahlenstrahl weiter links. Also ist ${fmt(x)} < ${fmt(y)}: kälter!`,
          `${fmt(x)} is further below zero than ${fmt(y)} – further left on the number line. So ${fmt(x)} < ${fmt(y)}: colder!`,
        )
      : loc(
          `${fmt(y)} liegt näher an der Null – auf dem Zahlenstrahl weiter rechts. Also ist ${fmt(y)} > ${fmt(x)}: wärmer!`,
          `${fmt(y)} is closer to zero – further right on the number line. So ${fmt(y)} > ${fmt(x)}: warmer!`,
        ),
  };
}

/** Pi's North Pole stories with a temperature question (one doubloon for a right answer). */
export async function campfire(st: Stage, rng: Rng): Promise<void> {
  st.sideShot(SPOTS.campfire, { dist: 4.5, height: 1.8, lookY: 0.5 });
  try {
    if (!state.flag('campfireStory')) {
      await st.say('pi', 'Ah, ein Lagerfeuer! Hab ich dir schon erzählt, wie ich mit Käpt’n Minusbart am *Nordpol* war?', 'Ah, a campfire! Have I told you about the time I went to the *North Pole* with Captain Minusbeard?');
      await st.say('poly', 'Ja. Schon *314*-mal.', 'Yes. *314* times already.');
      await st.say(
        'pi',
        'Dann eben zum 315. Mal! Da war es so kalt, dass sogar die Zahlen gefroren sind. Pass auf, ein Rätsel:',
        'Then this is the 315th! It was so cold there that even the numbers froze. Listen, a riddle:',
      );
      state.setFlag('campfireStory');
    } else {
      const c = await st.ask('pi', 'Noch eine Nordpol-Geschichte?', 'Another North Pole story?', [loc('Ja, erzähl!', 'Yes, go on!'), loc('Lieber nicht', 'Rather not')]);
      if (c !== 0) {
        await st.say('pi', 'Pff. Dann eben nicht.', 'Pff. Suit yourself.');
        return;
      }
    }
    const quiz = makeQuiz(rng);
    const i = await st.ui.dialog.say('pi', quiz.q, { choices: quiz.choices.map((v) => loc(`${fmt(v)} °C`, `${fmt(v)} °C`)) });
    if (quiz.choices[i] === quiz.answer) {
      audio.correct();
      state.addGold(1);
      goldToast(st.ui, 1);
      await st.ui.dialog.say('pi', loc(`Richtig! ${quiz.why.de}`, `Correct! ${quiz.why.en}`));
    } else {
      audio.wrong();
      const a = fmt(quiz.answer);
      await st.ui.dialog.say('pi', loc(`Nicht ganz – richtig ist ${a} °C. ${quiz.why.de}`, `Not quite – it’s ${a} °C. ${quiz.why.en}`));
    }
  } finally {
    st.follow();
  }
}

const EYE = new THREE.Vector3(-14, 6.9, -12.9);
const RIFF = new THREE.Vector3(130, 3, -150);
const HAFEN = new THREE.Vector3(-160, 8, -192);

/** Looking through Poly's telescope: Reef Island and the far-away Pirate Harbour. */
export async function telescope(st: Stage, spyglass: HTMLElement): Promise<void> {
  const { game, ui } = st;
  const cam = game.cam.camera;
  await st.say('poly', 'Mein Fernrohr! Mal sehen, was es da draußen gibt …', 'My telescope! Let’s see what’s out there …');
  ui.hud.setVisible(false);
  await st.cut(() => {
    game.poly.root.visible = false;
    game.pi.root.visible = false;
    cam.fov = 9;
    cam.updateProjectionMatrix();
    game.cam.setShot({ pos: EYE, look: RIFF }, true);
    spyglass.classList.remove('hidden');
  });
  try {
    await st.say('poly', 'Da, im Nordosten: die *Riff-Insel*! Palmen, Felsen … und ringsherum lauter Riffe.', 'There, to the north-east: *Reef Island*! Palms, rocks … and reefs all around it.');
    game.cam.setShot({ pos: EYE, look: HAFEN }, false, 1.1);
    await wait(1.2);
    await st.say(
      'poly',
      'Und ganz weit weg im Nordwesten: der *Piratenhafen*! Da will ich eines Tages hin.',
      'And far, far away to the north-west: the *Pirate Harbour*! I want to go there one day.',
    );
    if (state.flag('raftBuilt')) await st.say('pi', 'Eines Tages, Käpt’n. Die Riff-Insel ist der erste Schritt!', 'One day, Captain. Reef Island is the first step!');
    else await st.say('pi', 'Eines Tages, Kumpel. Aber erst mal brauchst du ein Floß.', 'One day, mate. But first you need a raft.');
  } finally {
    await st.cut(() => {
      spyglass.classList.add('hidden');
      cam.fov = 50;
      cam.updateProjectionMatrix();
      game.poly.root.visible = true;
      game.pi.root.visible = true;
      st.follow(true);
    });
    ui.hud.setVisible(true);
  }
}

/** The wreck of the "Minus One" – Pi pretends not to know it until the message in the bottle is read. */
export async function wreck(st: Stage, known: boolean): Promise<void> {
  st.sideShot(SPOTS.wreck, { dist: 5, height: 2.4, lookY: 1.2 });
  try {
    if (!known) {
      await st.say('poly', 'Ein altes Schiffswrack! Am Heck steht in verblassten Buchstaben: *Minus Eins*.', 'An old shipwreck! On the stern, in faded letters: *Minus One*.');
      await st.say('pi', 'Äh … nie gesehen. Kenn ich nicht. Gehen wir weiter?', 'Uh … never seen it. Don’t know it. Shall we move on?');
      await st.say('poly', 'Pi, deine Federn sträuben sich.', 'Pi, your feathers are standing on end.');
      return;
    }
    await st.say('pi', 'Die gute alte *Minus Eins*. Käpt’n Minusbart hat Plus und Minus *immer* verwechselt.', 'Good old *Minus One*. Captain Minusbeard *always* mixed up plus and minus.');
    await st.say(
      'pi',
      'Er wollte 5 Seemeilen *vorwärts* segeln – und ist 5 Seemeilen *rückwärts* gefahren. Direkt auf den Strand!',
      'He meant to sail 5 sea miles *forwards* – and went 5 sea miles *backwards*. Straight onto the beach!',
    );
    await st.say('poly', 'Mich legt kein Vorzeichen rein!', 'No sign is going to trick me!');
  } finally {
    st.follow();
  }
}

export async function rowboat(st: Stage): Promise<void> {
  st.sideShot(SPOTS.rowboat, { dist: 4.6, height: 2.3 });
  try {
    await st.say('poly', 'Opa Tortugas altes Ruderboot. Da ist ein großes Loch im Boden.', 'Grandpa Tortuga’s old rowing boat. There’s a big hole in the bottom.');
    await st.say('pi', 'Damit kommst du genau bis −2 m – also 2 Meter *unter* den Meeresspiegel.', 'In that you’d get exactly as far as −2 m – that’s 2 metres *below* sea level.');
    await st.say('poly', 'Dann ist es kein Ruderboot. Dann ist es ein *U-Boot*.', 'Then it’s not a rowing boat. It’s a *submarine*.');
  } finally {
    st.follow();
  }
}

export async function sign(st: Stage): Promise<void> {
  st.sideShot(SPOTS.sign, { dist: 4.6, height: 1.9, lookY: 1.1 });
  try {
    await st.ui.dialog.say('note', loc('*ZAHLENSTEG*\nBitte nicht zwischen die Zahlen treten!', '*NUMBER PIER*\nPlease do not step between the numbers!'));
    await st.say('poly', 'Zwischen die Zahlen? Gibt es da denn etwas?', 'Between the numbers? Is there anything there?');
    await st.say('pi', 'Oh ja: Brüche und Kommazahlen! Aber das ist eine andere Insel …', 'Oh yes: fractions and decimals! But that’s another island …');
  } finally {
    st.follow();
  }
}

export async function crab(st: Stage): Promise<void> {
  const { game } = st;
  const c = game.world.crab.root.position;
  game.world.crab.frozen = true;
  st.sideShot({ x: c.x, z: c.z }, { dist: 3.2, height: 1.2, lookY: 0.8 });
  try {
    void game.poly.scared();
    await st.say('poly', 'Iiih! Eine Krabbe!', 'Eek! A crab!');
    await st.say('pi', 'Poly, du bist ein *Riese*! Die Krabbe ist so groß wie dein Zeh.', 'Poly, you’re a *giant*! That crab is the size of your toe.');
    await st.say('poly', 'Aber sie hat *acht* Beine, *zwei* Scheren und *zwei* Augen. Ich habe nur *ein* Auge!', 'But it has *eight* legs, *two* claws and *two* eyes. I only have *one* eye!');
    await st.say('poly', '… Aber meins ist größer.', '… But mine is bigger.');
  } finally {
    game.world.crab.frozen = false;
    st.follow();
  }
}
