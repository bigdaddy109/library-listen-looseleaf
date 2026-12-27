import { coverText, seriesIconName, type Book, type SeriesIconName } from "./library";

/** Every window of the library that has been drawn. `den` is the room for a book without its own scene. */
export const SCENES = [
  "classroom",
  "corridor",
  "bus",
  "cafeteria",
  "forest",
  "cells",
  "floating",
  "moon",
  "train",
  "lighthouse",
  "den",
] as const;
export type SceneName = (typeof SCENES)[number];

const SCHOOL: SceneName[] = ["classroom", "corridor", "bus", "cafeteria"];
const BY_SERIES: Record<Exclude<SeriesIconName, "middle-school">, SceneName> = {
  hatchet: "forest",
  immune: "cells",
  "what-if": "floating",
  "what-if-2": "moon",
};

type Named = Pick<Book, "id" | "title" | "seriesEn" | "seriesZh">;

/** The scene drawn for this book, or null when there is none. */
export function drawnScene(book: Named): SceneName | null {
  const series = seriesIconName(book);
  if (series === "middle-school") {
    const { volume } = coverText(book);
    return SCHOOL[volume ? Number(volume) - 1 : 0] ?? null;
  }
  if (series) return BY_SERIES[series];
  const name = `${book.title} ${book.seriesZh} ${book.seriesEn}`;
  if (/列車|火車|\bnight train\b|\brailway\b/i.test(name)) return "train";
  if (/燈塔|\blighthouses?\b/i.test(name)) return "lighthouse";
  return null;
}

/** One scene per book. A second book that would get the same one waits in the general room. */
export function shelfScenes(books: Named[]): Map<string, SceneName> {
  const taken = new Set<SceneName>();
  const scenes = new Map<string, SceneName>();
  for (const book of books) {
    const drawn = drawnScene(book);
    const free = drawn && !taken.has(drawn) ? drawn : "den";
    taken.add(free);
    scenes.set(book.id, free);
  }
  return scenes;
}

/** How far the player's sky has turned from night to morning. */
export function dawn(fraction: number) {
  const t = Math.min(1, Math.max(0, (fraction - 0.25) / 0.7));
  return t * t * (3 - 2 * t);
}
