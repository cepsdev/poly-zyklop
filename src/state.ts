import { loc, type Loc } from './loc';
import { randomSeed } from './math/rng';

const SAVE_KEY = 'poly-zyklop-save-v1';

export type ItemId = 'bottle' | 'rope' | 'logs' | 'sail' | 'hat' | 'cannonballs' | 'chart' | 'bill' | 'sabre' | 'licence';
export type IslandId = 'null' | 'riff' | 'hafen';

export const ITEMS: Record<ItemId, { icon: string; name: Loc; desc: Loc }> = {
  bottle: {
    icon: '🍾',
    name: loc('Flaschenpost', 'Message in a bottle'),
    desc: loc('Eine Nachricht von Käpt’n Minusbart.', 'A message from Captain Minusbeard.'),
  },
  rope: { icon: '🪢', name: loc('Seil', 'Rope'), desc: loc('Ein starkes Schiffstau von Opa Tortuga.', 'A strong ship’s rope from Grandpa Tortuga.') },
  logs: { icon: '🪵', name: loc('Holz', 'Logs'), desc: loc('Dicke Palmenstämme für ein Floß.', 'Thick palm logs for a raft.') },
  sail: { icon: '⛵', name: loc('Segel', 'Sail'), desc: loc('Ein altes, geflicktes Segel.', 'An old, patched sail.') },
  hat: { icon: '🎩', name: loc('Piratenhut', 'Pirate hat'), desc: loc('Ein echter Dreispitz!', 'A real tricorn hat!') },
  cannonballs: {
    icon: '💣',
    name: loc('Kanonenkugeln', 'Cannonballs'),
    desc: loc('Schwere Eisenkugeln aus Käpt’n Minusbarts Pulverkammer.', 'Heavy iron balls from Captain Minusbeard’s powder room.'),
  },
  chart: {
    icon: '🗺️',
    name: loc('Seekarte', 'Sea chart'),
    desc: loc('Käpt’n Minusbarts Karte – der Weg zum Piratenhafen.', 'Captain Minusbeard’s chart – the way to Pirate Harbour.'),
  },
  bill: {
    icon: '🧾',
    name: loc('Rechnung', 'Bill'),
    desc: loc('Käpt’n Minusbarts Rechnung – voller Vorzeichenfehler.', 'Captain Minusbeard’s bill – full of sign mistakes.'),
  },
  sabre: { icon: '🗡️', name: loc('Säbel', 'Sabre'), desc: loc('Minusbarts Säbel, beim Dartspiel gewonnen.', 'Minusbeard’s sabre, won at darts.') },
  licence: {
    icon: '📜',
    name: loc('Fechtlizenz', 'Fencing licence'),
    desc: loc('Von Maestro Espadon unterschrieben: Poly darf rechenfechten.', 'Signed by Maestro Espadon: Poly may fight a maths duel.'),
  },
};

export interface Stats {
  /** Tasks finished. */
  tasks: number;
  /** Tasks solved at the first attempt. */
  firstTry: number;
  hints: number;
  solutionsShown: number;
}

export interface SaveData {
  /** 1 = Part 1 only (finished saves stayed on Null-Insel), 2 = with chapters. */
  v: 2;
  seed: number;
  /** Island = chapter the player is in. */
  island: IslandId;
  flags: Record<string, boolean>;
  items: ItemId[];
  gold: number;
  pos: [number, number] | null;
  /** Round to resume a puzzle at after leaving it early. */
  progress: Record<string, number>;
  stats: Stats;
}

function fresh(seed = randomSeed()): SaveData {
  return {
    v: 2,
    seed,
    island: 'null',
    flags: {},
    items: [],
    gold: 0,
    pos: null,
    progress: {},
    stats: { tasks: 0, firstTry: 0, hints: 0, solutionsShown: 0 },
  };
}

class GameState {
  data: SaveData = fresh();
  private listeners = new Set<() => void>();

  hasSave(): boolean {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }

  /** Fresh save; `preset` may fill in earlier chapters (to start a later chapter directly). */
  newGame(seed?: number, preset?: (d: SaveData) => void): void {
    this.data = fresh(seed);
    preset?.(this.data);
    this.save();
    this.emit();
  }

  /** The stored save (migrated), without loading it. */
  peek(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Omit<SaveData, 'v'> & { v: number };
      if (parsed.v !== 1 && parsed.v !== 2) return null;
      const d: SaveData = { ...fresh(parsed.seed), ...parsed, v: 2, stats: { ...fresh().stats, ...parsed.stats } };
      // Part 1 ended on Null-Insel; with chapter 2 those players continue on Reef Island.
      if (parsed.v === 1 && d.flags.sailed && d.island === 'null') {
        d.island = 'riff';
        d.pos = null;
      }
      // Chapter 2 ended at sea; with chapter 3 those players continue in Pirate Harbour.
      if (d.flags.sailed2 && d.island === 'riff') {
        d.island = 'hafen';
        d.pos = null;
      }
      return d;
    } catch {
      return null;
    }
  }

  load(): boolean {
    const d = this.peek();
    if (!d) return false;
    this.data = d;
    this.emit();
    return true;
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage full or disabled – the game still works without saving */
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  }

  flag(name: string): boolean {
    return !!this.data.flags[name];
  }

  setFlag(name: string, value = true): void {
    this.data.flags[name] = value;
    this.save();
    this.emit();
  }

  hasItem(id: ItemId): boolean {
    return this.data.items.includes(id);
  }

  addItem(id: ItemId): void {
    if (!this.hasItem(id)) this.data.items.push(id);
    this.save();
    this.emit();
  }

  removeItem(id: ItemId): void {
    this.data.items = this.data.items.filter((i) => i !== id);
    this.save();
    this.emit();
  }

  addGold(n: number): void {
    this.data.gold += n;
    this.save();
    this.emit();
  }

  recordTask(r: { attempts: number; hints: number; solutionShown: boolean }): void {
    const s = this.data.stats;
    s.tasks++;
    if (r.attempts === 1 && !r.solutionShown) s.firstTry++;
    s.hints += r.hints;
    if (r.solutionShown) s.solutionsShown++;
    this.save();
  }

  progress(key: string): number {
    return this.data.progress[key] ?? 0;
  }

  setProgress(key: string, round: number): void {
    this.data.progress[key] = round;
    this.save();
  }

  setPos(x: number, z: number): void {
    this.data.pos = [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    this.listeners.forEach((f) => f());
  }
}

export const state = new GameState();
