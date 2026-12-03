import { loc, type Loc } from './loc';
import { randomSeed } from './math/rng';

const SAVE_KEY = 'poly-zyklop-save-v1';

export type ItemId = 'bottle' | 'rope' | 'logs' | 'sail' | 'hat';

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
  v: 1;
  seed: number;
  island: 'null' | 'riff' | 'hafen';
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
    v: 1,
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

  newGame(seed?: number): void {
    this.data = fresh(seed);
    this.save();
    this.emit();
  }

  load(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as SaveData;
      if (parsed.v !== 1) return false;
      this.data = { ...fresh(parsed.seed), ...parsed, stats: { ...fresh().stats, ...parsed.stats } };
      this.emit();
      return true;
    } catch {
      return false;
    }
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
