import { describe, expect, it } from "vitest";
import { partRanges, planAhead } from "./ahead";

const MB = 1024 * 1024;
const file = (id: string, size: number) => ({ id, size, name: `${id}.mp3` });
/** One hour each at 64 kbps. */
const hour = 8000 * 3600;
const book = ["a", "b", "c", "d", "e", "f", "g"].map((id) => file(id, hour));

describe("planAhead", () => {
  it("holds the playing chapter first, then enough chapters for four hours", () => {
    const plan = planAhead({ files: book, index: 1, position: 1800, duration: 3600, repeat: false });
    expect(plan.map((item) => item.id)).toEqual(["b", "c", "d", "e", "f"]);
  });

  it("holds one chapter when it repeats", () => {
    const plan = planAhead({ files: book, index: 2, position: 0, duration: 3600, repeat: true });
    expect(plan.map((item) => item.id)).toEqual(["c"]);
  });

  it("stays inside the space limit", () => {
    const plan = planAhead({ files: book, index: 0, position: 0, duration: 3600, repeat: false, maxBytes: 60 * MB });
    expect(plan.map((item) => item.id)).toEqual(["a", "b"]);
    expect(planAhead({ files: [file("big", 900 * MB)], index: 0, position: 0, duration: 0, repeat: false })).toEqual([]);
  });

  it("does nothing for a file it cannot measure", () => {
    expect(planAhead({ files: [null, file("b", 10)], index: 0, position: 0, duration: 0, repeat: false })).toEqual([]);
  });
});

describe("partRanges", () => {
  it("covers the file exactly", () => {
    expect(partRanges(25, 10)).toEqual([
      { start: 0, end: 9 },
      { start: 10, end: 19 },
      { start: 20, end: 24 },
    ]);
    expect(partRanges(20, 10)).toHaveLength(2);
  });
});
