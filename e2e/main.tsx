import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { buildLibrary, type Book, type Entry, type ProgressMap } from "../src/library";
import { copy, type Lang } from "../src/i18n";
import { AppMenu, BookScreen, Frame, Shelf } from "../src/views";
import "../src/app.css";

/** Wider than a phone, so a rendered Drive cover would blow the card out of the paper. */
const wideCover =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1040"><rect width="780" height="1040" fill="#c45c26"/></svg>`,
  );

function chapter(id: string, index: number) {
  return { id, index, title: `Chapter ${index + 1}`, file: { name: `${id}.mp3` }, url: "" };
}

function book(id: string, title: string): Book {
  const chapters = [0, 1, 2, 3].map((index) => chapter(`${id}-${index}`, index));
  return {
    id,
    seriesFolder: "上學不容易-Middle-School",
    seriesZh: "上學不容易",
    seriesEn: "Middle School",
    folder: title,
    title,
    chapters,
    coverFile: { name: "cover.jpg", driveId: "drive-cover" },
    coverUrl: wideCover,
    ebookName: null,
  };
}

const longTitle = "Middle School 01 The Worst Years of My Life";
const packedTitle = "TheWorstYearsOfMyLifeWithoutAnySpacesAtAllExtra";
const books = [book("ms-01", longTitle), book("ms-02", packedTitle)];

const progress: ProgressMap = {
  "ms-01": {
    chapterId: "ms-01-0",
    positionSeconds: 12,
    chapterDurationSeconds: 80,
    updatedAt: "2026-11-02T00:00:00.000Z",
    chapters: {
      "ms-01-0": {
        positionSeconds: 12,
        chapterDurationSeconds: 80,
        updatedAt: "2026-11-02T00:00:00.000Z",
      },
    },
  },
};

const params = new URLSearchParams(location.search);
const langParam = params.get("lang");
const lang: Lang = langParam === "en" ? "en" : "zh-TW";

function fixtureEntry(path: string): Entry {
  const name = path.split("/").pop() || path;
  return { path, file: { name, size: 1200 } };
}

const groupedBooks = buildLibrary([
  fixtureEntry("Library/Immune/listen/Immune Part01/01.mp3"),
  fixtureEntry("Library/Immune/listen/Immune Part02/02.mp3"),
  fixtureEntry("Library/上學不容易-Middle-School/listen/Middle School 01 - First Day/01.mp3"),
  fixtureEntry("Library/上學不容易-Middle-School/listen/Middle School 02 - Get Me Out/01.mp3"),
]);

const whatIfBooks = buildLibrary([
  fixtureEntry("Library/What If?/listen/What If/01.mp3"),
  fixtureEntry("Library/門羅-WhatIf/listen/What If/01.mp3"),
  fixtureEntry("Library/手斧男孩-Hatchet/listen/Hatchet/01.mp3"),
  fixtureEntry("Library/上學不容易-Middle-School/listen/Middle School 01 - First Day/01.mp3"),
  fixtureEntry("Library/Immune/listen/Immune Part01/01.mp3"),
]);

const whatIf2Books = buildLibrary([
  fixtureEntry("Library/What If 2/listen/What If 2/01.mp3"),
  fixtureEntry("Library/What If?/listen/What If/01.mp3"),
  fixtureEntry("Library/手斧男孩-Hatchet/listen/Hatchet/01.mp3"),
  fixtureEntry("Library/上學不容易-Middle-School/listen/Middle School 01 - First Day/01.mp3"),
  fixtureEntry("Library/Immune/listen/Immune Part01/01.mp3"),
]);

/** Far more books than a home library, for scrolling. */
const manyBooks = buildLibrary(
  Array.from({ length: 200 }, (_, n) => fixtureEntry(`Library/Series ${String(n).padStart(3, "0")}/listen/A Book With Number ${n}/01.mp3`)),
);
const manyProgress: ProgressMap = Object.fromEntries(
  manyBooks.filter((_, n) => n % 3).map((book, n) => [
    book.id,
    { chapterId: "01.mp3", positionSeconds: 100 * ((n % 10) / 10), chapterDurationSeconds: 100, updatedAt: "2026-11-02T00:00:00.000Z", chapters: {} },
  ]),
);

const fixture = params.get("fixture");
const shelfBooks =
  fixture === "many" ? manyBooks :  fixture === "grouped" ? groupedBooks : fixture === "whatif" ? whatIfBooks : fixture === "whatif2" ? whatIf2Books : books;

function Harness() {
  const text = copy(lang);
  const menu = <AppMenu text={text} lang={lang} setLang={() => undefined} onSignOut={() => undefined} />;
  if (params.get("fixture") === "immune") {
    const built = buildLibrary([
      fixtureEntry("Library/Immune/listen/Immune Part01/01.mp3"),
      fixtureEntry("Library/Immune/listen/Immune Part02/02.mp3"),
    ])[0];
    if (!built) return null;
    const current = { ...built, coverUrl: wideCover, coverFile: { name: "cover.jpg", driveId: "drive-cover" } };
    return (
      <>
        <Frame>
          <BookScreen
            book={current}
            text={text}
            lang={lang}
            progress={{}}
            activeChapterId=""
            clock=""
            paused
            onBack={() => undefined}
            onPlay={() => undefined}
            onChapter={() => undefined}
            menu={menu}
          />
        </Frame>
      </>
    );
  }
  if (params.get("fixture") === "book") {
    const current = books[0];
    if (!current) return null;
    return (
      <>
        <Frame>
          <BookScreen
            book={current}
            text={text}
            lang={lang}
            progress={progress}
            activeChapterId="ms-01-0"
            clock="0:12"
            paused
            onBack={() => undefined}
            onPlay={() => undefined}
            onChapter={() => undefined}
            menu={menu}
          />
        </Frame>
      </>
    );
  }
  return (
    <>
      <Frame>
        <Shelf
          text={text}
          lang={lang}
          books={shelfBooks}
          progress={fixture === "many" ? manyProgress : progress}
          mode="drive"
          query={params.get("query") ?? ""}
          setQuery={() => undefined}
          status="idle"
          error=""
          folders={[]}
          onSignIn={() => undefined}
          onPickFolder={() => undefined}
          onOpen={() => undefined}
          onContinue={() => undefined}
          menu={menu}
        />
      </Frame>
    </>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
