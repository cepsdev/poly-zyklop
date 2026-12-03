export type Lang = 'de' | 'en';

/** A bilingual text. Every player-facing string exists in both languages. */
export interface Loc {
  de: string;
  en: string;
}

export const loc = (de: string, en: string): Loc => ({ de, en });

/** Joins several Locs language-wise. */
export function joinLoc(parts: Loc[], sep = ' '): Loc {
  return { de: parts.map((p) => p.de).join(sep), en: parts.map((p) => p.en).join(sep) };
}
