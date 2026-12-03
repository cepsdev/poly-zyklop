import { IS_TOUCH } from '../engine/game';
import { wait } from '../engine/tween';
import { PIER } from '../world/pier';
import { audio } from '../audio';
import type { Stage } from './stage';

const BLUE = '#4da3ff';
const RED = '#ff5a4a';
const YELLOW = '#ffd34d';
const GREEN = '#56d364';

/** Poly walks along the pier to plank v and turns to the camera. */
async function walk(st: Stage, v: number, speed = 3.2): Promise<void> {
  const p = st.game.player;
  if (Math.abs(p.pos.x - v) > 0.02 || Math.abs(p.pos.z - PIER.z) > 0.05) await p.walkPath([{ x: v, z: PIER.z }], speed);
  p.faceAngle(0);
}

/** Colours the planks from `from` to `to` one after another. */
async function markRun(st: Stage, from: number, to: number, color: string): Promise<void> {
  const pier = st.game.world.pier;
  const dir = Math.sign(to - from) || 1;
  for (let v = from; v !== to + dir; v += dir) {
    pier.mark(v, color);
    audio.click();
    await wait(0.06);
  }
}

/** Shows a sum on the pier: start plank, arc, Poly walks, the result flashes. */
async function demo(st: Stage, from: number, to: number): Promise<void> {
  const pier = st.game.world.pier;
  await pier.showArc(from, to, 1.2);
  await walk(st, to, 2.4);
  audio.correct();
  void pier.flash(to, GREEN, 3);
}

async function start(st: Stage, v: number): Promise<void> {
  st.game.world.pier.setStart(v);
  await walk(st, v, 4.5);
}

const LESSONS: ((st: Stage) => Promise<void>)[] = [
  // 0 – the number line
  async (st) => {
    await walk(st, 0);
    await st.say(
      'tortuga',
      'Willkommen auf meinem *Zahlensteg*, Poly! Jede Planke trägt eine Zahl. Du stehst genau in der Mitte – auf der *Null*.',
      'Welcome to my *number pier*, Poly! Every plank carries a number. You are standing right in the middle – on *zero*.',
    );
    await markRun(st, 1, 10, BLUE);
    await st.say(
      'tortuga',
      'Nach *rechts* werden die Zahlen größer: 1, 2, 3 … bis 10. Das sind die *positiven* Zahlen.',
      'To the *right* the numbers get bigger: 1, 2, 3 … up to 10. These are the *positive* numbers.',
    );
    await markRun(st, -1, -10, RED);
    await st.say(
      'tortuga',
      'Nach *links* geht es unter null weiter: −1, −2, −3 … Das sind die *negativen* Zahlen. Das Minus davor heißt *Vorzeichen*.',
      'To the *left* it carries on below zero: −1, −2, −3 … These are the *negative* numbers. The minus in front is called the *sign*.',
    );
    await st.say('poly', 'Unter null? Wo gibt es denn so was?', 'Below zero? Where do you find something like that?');
    await st.say(
      'tortuga',
      'Überall! Das Riff da draußen liegt 4 Meter *unter* dem Meeresspiegel, also bei −4 m. Und wer 5 Dublonen Schulden hat, besitzt −5 Dublonen.',
      'Everywhere! The reef out there lies 4 metres *below* sea level, so at −4 m. And if you owe 5 doubloons, you have −5 doubloons.',
    );
    await st.say('pi', 'Mein alter Käpt’n war *immer* im Minus. Arrr!', 'My old captain was *always* in the minus. Arrr!');
    if (IS_TOUCH)
      await st.say(
        'tortuga',
        'So läufst du: mit ◀ ▶ oder indem du auf eine Planke tippst. Bist du angekommen, tippe auf *Hier!*',
        'Here’s how you walk: with ◀ ▶ or by tapping a plank. Once you’ve arrived, tap *Here!*',
      );
    else
      await st.say(
        'tortuga',
        'So läufst du: mit ◀ ▶, mit A und D, mit den Pfeiltasten – oder klick einfach auf eine Planke. Bist du angekommen, drück *Hier!* oder die Leertaste.',
        'Here’s how you walk: with ◀ ▶, with A and D, with the arrow keys – or just click a plank. Once you’ve arrived, press *Here!* or the space bar.',
      );
  },

  // 1 – opposite numbers
  async (st) => {
    const pier = st.game.world.pier;
    await st.say('tortuga', 'Jetzt zeige ich dir die *Gegenzahl*. Schau mal: 4 und −4.', 'Now let me show you the *opposite number*. Look: 4 and −4.');
    await pier.showArc(0, 4, 0.8);
    pier.mark(4, YELLOW);
    await wait(0.4);
    await pier.showArc(0, -4, 0.8);
    pier.mark(-4, YELLOW);
    await st.say(
      'tortuga',
      'Beide sind gleich weit von der Null entfernt, nur auf verschiedenen Seiten – wie Spiegelbilder. −4 ist die Gegenzahl von 4, und 4 ist die Gegenzahl von −4.',
      'Both are the same distance from zero, just on different sides – like mirror images. −4 is the opposite of 4, and 4 is the opposite of −4.',
    );
    await st.say('pi', 'Und die Null? Die ist ihre *eigene* Gegenzahl. Ganz schön eitel, die Null!', 'And zero? It’s its *own* opposite. Rather vain, that zero!');
  },

  // 2 – absolute value
  async (st) => {
    const pier = st.game.world.pier;
    const p = st.game.player;
    await walk(st, 0, 4.5);
    await st.say('tortuga', 'Wie weit ist −6 von der Null entfernt? Lauf hin und zähl deine Schritte, Poly!', 'How far is −6 from zero? Walk there and count your steps, Poly!');
    for (let v = -1; v >= -6; v--) {
      await p.walkPath([{ x: v, z: PIER.z }], 2.6);
      pier.mark(v, YELLOW);
    }
    p.faceAngle(0);
    await st.say('poly', 'Eins, zwei, drei, vier, fünf, sechs. *Sechs* Schritte!', 'One, two, three, four, five, six. *Six* steps!');
    pier.mark(6, YELLOW);
    await st.say(
      'tortuga',
      'Genau. Den Abstand einer Zahl zur Null nennt man ihren *Betrag*. Man schreibt |−6| = 6. Die 6 ist genauso weit weg, also ist auch |6| = 6.',
      'Exactly. The distance of a number from zero is called its *absolute value*. You write |−6| = 6. 6 is just as far away, so |6| = 6 as well.',
    );
    await st.say(
      'pi',
      'Ein Betrag ist *nie* negativ. Abstände kann man nicht rückwärts messen – nicht mal mein alter Käpt’n Minusbart!',
      'An absolute value is *never* negative. You can’t measure distances backwards – not even my old Captain Minusbeard!',
    );
  },

  // 3 – walking = adding and subtracting
  async (st) => {
    await st.say(
      'tortuga',
      'Jetzt wird gerechnet! Auf dem Steg heißt *plus*: nach *rechts* gehen. *Minus* heißt: nach *links* gehen.',
      'Now we calculate! On the pier, *plus* means: walk to the *right*. *Minus* means: walk to the *left*.',
    );
    await start(st, 2);
    await st.say('tortuga', 'Zum Beispiel 2 − 5: Du startest bei 2 und gehst 5 Schritte nach links.', 'For example 2 − 5: you start at 2 and walk 5 steps to the left.');
    await demo(st, 2, -3);
    await st.say('tortuga', 'Du landest bei −3. Also ist 2 − 5 = −3.', 'You end up at −3. So 2 − 5 = −3.');
    await st.say('pi', 'Profi-Tipp: Zähl die *Schritte*, nicht die Planke, auf der du stehst!', 'Pro tip: count the *steps*, not the plank you’re standing on!');
  },

  // 4 – sign and operation: (−3) + 5
  async (st) => {
    await st.say(
      'tortuga',
      'Jetzt kommen richtige Rechnungen, zum Beispiel (−3) + 5. Da stehen zwei Zeichen – pass gut auf!',
      'Now for real sums, for example (−3) + 5. There are two signs in it – watch closely!',
    );
    await start(st, -3);
    await st.say(
      'tortuga',
      'Das *Vorzeichen* gehört zur Zahl: −3 sagt dir, wo du *startest*. Die Klammer hält es schön fest.',
      'The *sign* belongs to the number: −3 tells you where to *start*. The brackets hold it tight.',
    );
    await st.say(
      'tortuga',
      'Das *Rechenzeichen* dazwischen sagt dir, wohin du *gehst*: + 5 heißt 5 Schritte nach rechts.',
      'The *operator* in between tells you where to *go*: + 5 means 5 steps to the right.',
    );
    await demo(st, -3, 2);
    await st.say('tortuga', 'Also: (−3) + 5 = 2.', 'So: (−3) + 5 = 2.');
  },

  // 5 – subtracting below zero: 2 − 6
  async (st) => {
    await st.say(
      'tortuga',
      'Und wenn man mehr wegnimmt, als da ist? Sagen wir, du hast 2 Dublonen und musst 6 bezahlen: 2 − 6.',
      'And what if you take away more than there is? Say you have 2 doubloons and have to pay 6: 2 − 6.',
    );
    await start(st, 2);
    await demo(st, 2, -4);
    await st.say(
      'tortuga',
      'Von 2 gehst du 6 Schritte nach links – über die Null hinweg – bis −4. Also 2 − 6 = −4: Du hast 4 Dublonen Schulden.',
      'From 2 you walk 6 steps to the left – right past zero – to −4. So 2 − 6 = −4: you owe 4 doubloons.',
    );
    await st.say(
      'pi',
      'Schulden sind wie Löcher im Boot: Je mehr du hast, desto tiefer sinkst du – immer weiter nach links!',
      'Debts are like holes in a boat: the more you have, the deeper you sink – further and further to the left!',
    );
  },

  // 6 – adding a negative number: 3 + (−5)
  async (st) => {
    await st.say(
      'tortuga',
      'Zum Schluss das Kniffligste: 3 + (−5). Hier *addiert* man eine *negative* Zahl.',
      'Finally the trickiest one: 3 + (−5). Here you *add* a *negative* number.',
    );
    await st.say('poly', 'Plus und Minus gleichzeitig? Wohin soll ich denn da gehen?', 'Plus and minus at the same time? Which way am I supposed to go?');
    await st.say(
      'tortuga',
      'Eine negative Zahl addieren ist dasselbe, wie ihre Gegenzahl *abzuziehen*: 3 + (−5) = 3 − 5.',
      'Adding a negative number is the same as *subtracting* its opposite: 3 + (−5) = 3 − 5.',
    );
    await start(st, 3);
    await demo(st, 3, -2);
    await st.say('tortuga', 'Also 5 Schritte nach links, und du landest bei −2.', 'So 5 steps to the left, and you end up at −2.');
    await st.say(
      'pi',
      'Und die Klammer? Zwei Zeichen direkt nebeneinander sind zu eng – wie zwei Papageien auf *einer* Stange!',
      'And the brackets? Two signs right next to each other are too cramped – like two parrots on *one* perch!',
    );
  },
];

/** Opa Tortuga's mini lesson before pier round `round` (the pier camera is active). */
export async function pierLesson(st: Stage, round: number, welcomeBack: boolean): Promise<void> {
  const lesson = LESSONS[round];
  if (!lesson) return;
  if (welcomeBack)
    await st.say('tortuga', 'Da bist du ja wieder, Poly! Wir machen genau da weiter, wo wir aufgehört haben.', 'There you are again, Poly! We’ll carry on exactly where we left off.');
  await lesson(st);
  const pier = st.game.world.pier;
  pier.clearMarks();
  pier.hideArc();
  pier.setStart(null);
}
