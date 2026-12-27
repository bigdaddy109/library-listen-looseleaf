import { describe, expect, it } from "vitest";
import { applyProgress, bookFinished, buildLibrary, type Entry } from "./library";
import { dawn, drawnScene, shelfScenes } from "./scenes";

const entry = (path: string): Entry => ({ path, file: { name: path.split("/").pop() ?? path, size: 1000 } });
const shelf = (...folders: string[]) => buildLibrary(folders.map((folder) => entry(`Library/${folder}/01.mp3`)));

describe("scenes", () => {
  it("gives each drawn book its own window", () => {
    const books = shelf(
      "上學不容易-Middle-School/listen/Middle School 01 - First Day",
      "上學不容易-Middle-School/listen/Middle School 02 - Get Me Out",
      "上學不容易-Middle-School/listen/Middle School 03 - Trip",
      "上學不容易-Middle-School/listen/Middle School 04 - Lunch",
      "手斧男孩-Hatchet/listen/Hatchet",
      "Immune/listen/Immune",
      "What If?/listen/What If",
      "What If 2/listen/What If 2",
      "夜行列車/listen/夜行列車",
      "海邊的燈塔-The-Lighthouse/listen/Storm Season",
    );
    const scenes = [...shelfScenes(books).values()];
    expect(new Set(scenes).size).toBe(10);
    expect(scenes).not.toContain("den");
  });

  it("puts a book without a drawing, or a second book for the same scene, in the general room", () => {
    const books = shelf(
      "手斧男孩-Hatchet/listen/Hatchet",
      "手斧男孩-Hatchet/listen/The River",
      "上學不容易-Middle-School/listen/Middle School 09 - Later",
      "紅樓夢/listen/紅樓夢",
      "Train Your Brain/listen/Train Your Brain",
    );
    const scenes = shelfScenes(books);
    const of = (title: string) => scenes.get(books.find((book) => book.title === title)?.id ?? "");
    expect(of("Hatchet")).toBe("forest");
    expect(of("The River")).toBe("den");
    expect(of("Middle School 09 Later")).toBe("den");
    expect(of("紅樓夢")).toBe("den");
    expect(drawnScene({ id: "", title: "Train Your Brain", seriesEn: "Train Your Brain", seriesZh: "Train Your Brain" })).toBeNull();
  });

  it("turns the sky from night to morning, and never back within a book", () => {
    expect(dawn(0)).toBe(0);
    expect(dawn(0.25)).toBe(0);
    expect(dawn(1)).toBe(1);
    expect(dawn(0.5)).toBeLessThan(dawn(0.7));
  });

  it("knows a finished book from one that only reached its last chapter", () => {
    const [book] = buildLibrary([entry("Library/A/listen/B/01.mp3"), entry("Library/A/listen/B/02.mp3")]);
    if (!book) throw new Error("no book");
    expect(bookFinished(book, {})).toBe(false);
    expect(bookFinished(book, applyProgress({}, book.id, "01.mp3", 100, 100))).toBe(false);
    expect(bookFinished(book, applyProgress({}, book.id, "02.mp3", 60, 100))).toBe(false);
    expect(bookFinished(book, applyProgress({}, book.id, "02.mp3", 99, 100))).toBe(true);
    expect(bookFinished(book, applyProgress({}, book.id, "02.mp3", 99, null))).toBe(false);
  });
});
