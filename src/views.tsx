import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Popover, Slider, ToggleGroup } from "radix-ui";
import { PlayerSky, RoofPicture, Window } from "./art";
import type { DriveItem } from "./drive";
import { chapterCount, chapterOf, folderCaption, type Copy, type Lang } from "./i18n";
import { bookFinished, bookFraction, coverText, formatClock, planPausedOpen, type Book, type PlaybackMode, type ProgressMap } from "./library";
import { dawn, drawnScene, shelfScenes, type SceneName } from "./scenes";

export function seriesLine(book: Book) {
  if (book.seriesZh === book.seriesEn) return book.seriesZh;
  return `${book.seriesZh} · ${book.seriesEn}`;
}

/** The wall of the building, behind every page but the player. */
export function Frame({ mini = false, children }: { mini?: boolean; children: ReactNode }) {
  return (
    <main className="ll-wall">
      {children}
      {mini ? <div aria-hidden="true" className="ll-mini-spacer" /> : null}
    </main>
  );
}

/** Things that are rarely needed: the language, and signing out. */
export function AppMenu({
  text,
  lang,
  setLang,
  onSignOut,
}: {
  text: Copy;
  lang: Lang;
  setLang: (lang: Lang) => void;
  onSignOut?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="ll-icon" aria-label={text.menu}>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M3 8h26M3 16h26M3 24h17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} collisionPadding={12} className="ll-menu" aria-label={text.menu} data-app-menu="">
          <p id="ll-language">{text.language}</p>
          <ToggleGroup.Root
            type="single"
            value={lang}
            aria-labelledby="ll-language"
            className="ll-pair"
            onValueChange={(value) => {
              if (value === "zh-TW" || value === "en") setLang(value);
            }}
          >
            <ToggleGroup.Item value="zh-TW">中文</ToggleGroup.Item>
            <ToggleGroup.Item value="en">EN</ToggleGroup.Item>
          </ToggleGroup.Root>
          {onSignOut ? (
            <button
              type="button"
              className="ll-plain"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
            >
              {text.signOut}
            </button>
          ) : null}
          <p data-app-name="" className="ll-app-name">
            {text.appName}
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Notice({ title, children, role }: { title?: string; children: ReactNode; role?: "status" | "alert" }) {
  return (
    <section className="ll-notice" role={role}>
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
}

export function Shelf({
  text,
  lang,
  books,
  progress,
  mode,
  query,
  setQuery,
  status,
  error,
  folders,
  onSignIn,
  onPickFolder,
  onOpen,
  playingId = "",
  onContinue,
  menu,
}: {
  text: Copy;
  lang: Lang;
  books: Book[];
  progress: ProgressMap;
  mode: "demo" | "drive";
  query: string;
  setQuery: (value: string) => void;
  status: "idle" | "signingIn" | "reconnecting" | "scanning";
  error: string;
  folders: DriveItem[];
  onSignIn: () => void;
  onPickFolder: (folder: DriveItem) => void;
  onOpen: (id: string) => void;
  playingId?: string;
  onContinue: (id: string) => void;
  menu: ReactNode;
}) {
  const q = query.trim().toLowerCase();
  /* The page redraws while a book plays. The windows only do when something about them changed. */
  const visible = useMemo(
    () =>
      books.filter((book) => {
        if (!q) return true;
        const blob = [book.title, book.seriesZh, book.seriesEn, book.folder, ...book.chapters.map((chapter) => chapter.title)]
          .join("\n")
          .toLowerCase();
        return blob.includes(q);
      }),
    [books, q],
  );
  const scenes = useMemo(() => shelfScenes(books), [books]);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const open = useCallback((id: string) => openRef.current(id), []);
  const continued = [...books]
    .filter((book) => progress[book.id]?.chapterId && book.chapters.some((chapter) => chapter.id === progress[book.id].chapterId))
    .sort((a, b) => (progress[b.id]?.updatedAt || "").localeCompare(progress[a.id]?.updatedAt || ""))[0];
  const loading = status === "scanning" || status === "reconnecting";

  return (
    <div data-screen="shelf">
      <div className="ll-roof">
        <header className="ll-roof-header">
          <h1>{text.shelf}</h1>
          <p>{mode === "drive" ? text.yourLibrary : text.demoShelf}</p>
          {menu}
        </header>
        <div className="ll-roof-art">
          <RoofPicture lit={!!continued} />
          {continued ? (
            <ReadingRoom
              book={continued}
              text={text}
              progress={progress}
              playing={playingId === continued.id}
              onOpen={() => onOpen(continued.id)}
              onContinue={() => onContinue(continued.id)}
            />
          ) : (
            <p className="ll-room ll-room-title">{loading ? (status === "scanning" ? text.scanning : text.reconnecting) : text.pickOne}</p>
          )}
        </div>
      </div>

      <div className="ll-page">
        <label className="ll-search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <span className="sr-only">{text.searchLabel}</span>
          <input id="shelf-search" type="search" value={query} placeholder={text.search} onChange={(event) => setQuery(event.target.value)} />
        </label>

        {error ? (
          <Notice title={text.retry} role="alert">
            <p>{error}</p>
            <button type="button" className="ll-lit" onClick={onSignIn}>
              {text.signIn}
            </button>
          </Notice>
        ) : null}

        {mode === "demo" ? (
          <Notice title={text.demoShelf}>
            <p>{text.demoBanner}</p>
            <p>{text.signedOut}</p>
            <button type="button" className="ll-lit" onClick={onSignIn} disabled={status !== "idle"}>
              {status === "signingIn" ? text.signingIn : status === "scanning" ? text.scanning : text.signIn}
            </button>
          </Notice>
        ) : null}

        {folders.length > 1 ? (
          <Notice title="Library">
            <p>{text.pickFolder}</p>
            {folders.map((folder) => {
              const owner = folder.owners?.[0]?.displayName || folder.owners?.[0]?.emailAddress || "";
              return (
                <button key={folder.id} type="button" className="ll-plain" onClick={() => onPickFolder(folder)}>
                  {folder.name} · {folderCaption(lang, folder.ownedByMe, owner)}
                </button>
              );
            })}
          </Notice>
        ) : null}

        {loading && books.length > 0 ? (
          <p className="ll-loading" role="status">
            {status === "scanning" ? text.scanning : text.reconnecting}
          </p>
        ) : null}

        {visible.length > 0 ? (
          <ul className="ll-windows">
            {visible.map((book) => (
              <BookWindow
                key={book.id}
                book={book}
                scene={scenes.get(book.id) ?? "den"}
                text={text}
                lang={lang}
                heard={bookFraction(book, progress)}
                finished={bookFinished(book, progress)}
                onOpen={open}
              />
            ))}
          </ul>
        ) : loading ? null : (
          <div className="ll-empty" role="status">
            <Window name="den" heard={null} />
            <h2>{books.length === 0 ? text.emptyLibrary : text.noMatchTitle}</h2>
            {books.length === 0 ? null : <p>{text.noMatch}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** The lit room on the roof: the last book, and one press to go on with it. */
function ReadingRoom({
  book,
  text,
  progress,
  playing,
  onOpen,
  onContinue,
}: {
  book: Book;
  text: Copy;
  progress: ProgressMap;
  playing: boolean;
  onOpen: () => void;
  onContinue: () => void;
}) {
  const plan = planPausedOpen(book, progress);
  const { title } = coverText(book);
  return (
    <div data-continue="">
      <button type="button" className="ll-room" aria-label={`${book.title}, ${plan.chapterTitle}`} onClick={onOpen}>
        <span className="ll-room-label">{text.continue}</span>
        <span className="ll-room-title" data-long={title.length > 22 ? "2" : title.length > 9 ? "1" : "0"}>
          {title}
        </span>
        <span className="ll-room-spot">
          {plan.chapterTitle} · {formatClock(plan.seekSeconds)}
        </span>
        <Strip value={bookFraction(book, progress) ?? 0} />
      </button>
      <button type="button" className="ll-orb" aria-label={`${playing ? text.pause : text.continue} ${book.title}`} onClick={onContinue}>
        {playing ? <PauseMark /> : <PlayMark />}
      </button>
    </div>
  );
}

/** Progress, in the one cold light. */
function Strip({ value }: { value: number }) {
  return (
    <span className="ll-strip" aria-hidden="true">
      <span style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} />
    </span>
  );
}

const BookWindow = memo(function BookWindow({
  book,
  scene,
  text,
  lang,
  heard,
  finished,
  onOpen,
}: {
  book: Book;
  scene: SceneName;
  text: Copy;
  lang: Lang;
  heard: number | null;
  finished: boolean;
  onOpen: (id: string) => void;
}) {
  const { volume, title } = coverText(book);
  const started = heard != null || finished;
  return (
    <li>
      <button type="button" data-book-tile="" aria-label={book.title} onClick={() => onOpen(book.id)}>
        <Window name={scene} heard={heard} finished={finished} />
        {started ? <Strip value={finished ? 1 : (heard ?? 0)} /> : <span className="ll-strip" aria-hidden="true" />}
        <span className="ll-caption">
          {volume ? (
            <span className="ll-volume" data-cover-volume="">
              {volume}
            </span>
          ) : null}
          <span className="ll-title" data-cover-title="">
            {title}
          </span>
          <span className="ll-under">
            <span className="ll-series">{book.seriesZh}</span>
            <span data-heard={finished ? "finished" : ""}>
              {finished ? text.finished : started ? chapterCount(lang, book.chapters.length) : text.notStarted}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
});

export function BookScreen({
  book,
  scene,
  text,
  lang,
  progress,
  activeChapterId,
  clock,
  paused,
  onBack,
  onPlay,
  onChapter,
  menu,
}: {
  book: Book;
  scene?: SceneName;
  text: Copy;
  lang: Lang;
  progress: ProgressMap;
  activeChapterId: string;
  clock: string;
  paused: boolean;
  onBack: () => void;
  onPlay: () => void;
  onChapter: (index: number) => void;
  menu: ReactNode;
}) {
  const plan = planPausedOpen(book, progress);
  const fraction = bookFraction(book, progress);
  const finished = bookFinished(book, progress);
  const resumed = plan.seekSeconds > 0 || plan.chapterIndex > 0;
  const { volume, title } = coverText(book);
  return (
    <div className="ll-page ll-book" data-screen="book">
      <nav className="ll-top">
        <button type="button" className="ll-back" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {text.backShelf}
        </button>
        {menu}
      </nav>
      <header className="ll-book-head">
        <div className="ll-book-window">
          <Window name={scene ?? drawnScene(book) ?? "den"} heard={fraction} finished={finished} />
          <Strip value={finished ? 1 : (fraction ?? 0)} />
        </div>
        <div className="ll-book-words">
          <p className="ll-book-series">
            {seriesLine(book)}
            {volume ? `\u00a0${volume}` : ""}
          </p>
          <h1>{title}</h1>
          <p className="ll-book-facts">
            {chapterCount(lang, book.chapters.length)}
            {finished ? ` · ${text.finished}` : fraction == null ? ` · ${text.notStarted}` : ""}
            {book.ebookName ? <span>{text.ebook}</span> : null}
          </p>
        </div>
        <button type="button" className="ll-lit ll-book-play" onClick={onPlay}>
          {paused ? <PlayMark /> : <PauseMark />}
          <span>
            <strong>{paused ? (resumed ? text.continue : text.startBook) : text.pause}</strong>
            {resumed || !paused ? (
              <small>
                {plan.chapterTitle} · {clock || formatClock(plan.seekSeconds)}
              </small>
            ) : null}
          </span>
        </button>
      </header>
      <section className="ll-chapters">
        <h2>{text.chapters}</h2>
        <ol>
          {book.chapters.map((chapter) => {
            const saved = progress[book.id]?.chapters?.[chapter.id];
            const active = chapter.id === activeChapterId;
            return (
              <li key={chapter.id}>
                <button type="button" aria-current={active ? "true" : undefined} data-playing={active && !paused ? "" : undefined} onClick={() => onChapter(chapter.index)}>
                  <span>
                    {chapter.index + 1}. {chapter.title}
                  </span>
                  <span>{clock && active ? clock : saved ? formatClock(saved.positionSeconds) : ""}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function PlayMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.5 5v14l12-7z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function PauseMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 5h3.8v14H6.5zM13.7 5h3.8v14h-3.8z" fill="currentColor" stroke="currentColor" strokeLinejoin="round" />
    </svg>
  );
}

/** One chapter back or on. */
function StepMark({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={flip ? "ll-flip" : undefined}>
      <path d="M19.5 4v16L7.5 12z" fill="currentColor" />
      <path d="M5 4v16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** Thirty seconds back or on. */
function SkipMark({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <g className={flip ? "ll-flip" : undefined} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8.5 9.5A14 14 0 1 1 4 20" />
        <path d="M8 2.5v8h8" />
      </g>
      <text x="18" y="24" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="currentColor">
        30
      </text>
    </svg>
  );
}

export function PlayerScreen({
  book,
  text,
  lang,
  chapterTitle,
  chapterIndex,
  paused,
  clock,
  seconds,
  duration,
  onBack,
  backLabel,
  onToggle,
  onPrev,
  onNext,
  onSkip,
  onSeek,
  playbackMode = "continue",
  onPlaybackMode,
}: {
  book: Book;
  text: Copy;
  lang: Lang;
  chapterTitle: string;
  chapterIndex: number;
  paused: boolean;
  clock: string;
  seconds: number;
  duration: number;
  onBack: () => void;
  backLabel: string;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSkip: (delta: number) => void;
  onSeek: (seconds: number) => void;
  playbackMode?: PlaybackMode;
  onPlaybackMode?: (mode: PlaybackMode) => void;
}) {
  const known = duration > 0;
  const max = known ? duration : Math.max(seconds, 1);
  const count = Math.max(1, book.chapters.length);
  const heard = (chapterIndex + (known ? Math.min(1, seconds / duration) : 0)) / count;
  const left = known ? `−${formatClock(Math.max(0, duration - seconds))}` : "";
  return (
    <div className="ll-player" data-screen="player" data-paused={paused ? "true" : "false"}>
      <PlayerSky morning={dawn(heard)} />
      <button type="button" className="ll-icon ll-player-close" aria-label={backLabel} onClick={onBack}>
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M6 12l10 10 10-10" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="ll-controls">
        <h1>{coverText(book).title}</h1>
        <p className="ll-now">
          <span>{chapterTitle}</span>
          <span>{chapterOf(lang, chapterIndex, count)}</span>
        </p>
        <Slider.Root
          className="ll-slider"
          data-slot="slider"
          min={0}
          max={max}
          step={1}
          value={[Math.min(seconds, max)]}
          onValueChange={(value) => onSeek(value[0] ?? 0)}
        >
          <Slider.Track>
            <Slider.Range />
          </Slider.Track>
          <Slider.Thumb aria-label={text.seek} aria-valuetext={clock} />
        </Slider.Root>
        <p className="ll-times">
          <span data-testid="playhead">{clock}</span>
          <span>{left}</span>
        </p>
        <div className="ll-transport" data-transport="">
          <button type="button" aria-label={text.prev} onClick={onPrev}>
            <StepMark />
          </button>
          <button type="button" aria-label={text.back30} onClick={() => onSkip(-30)}>
            <SkipMark />
          </button>
          <button type="button" className="ll-orb-big" aria-label={paused ? text.play : text.pause} onClick={onToggle}>
            {paused ? <PlayMark /> : <PauseMark />}
          </button>
          <button type="button" aria-label={text.fwd30} onClick={() => onSkip(30)}>
            <SkipMark flip />
          </button>
          <button type="button" aria-label={text.next} onClick={onNext}>
            <StepMark flip />
          </button>
        </div>
        <ToggleGroup.Root
          type="single"
          value={playbackMode}
          data-playback-mode={playbackMode}
          aria-label={text.playbackMode}
          className="ll-mode"
          onValueChange={(value) => {
            if (value === "continue" || value === "repeat") onPlaybackMode?.(value);
          }}
        >
          <ToggleGroup.Item value="continue">{text.continuePlay}</ToggleGroup.Item>
          <ToggleGroup.Item value="repeat" aria-label={text.repeatTrack}>
            {text.repeatShort}
          </ToggleGroup.Item>
        </ToggleGroup.Root>
      </div>
    </div>
  );
}

function Marquee({ text }: { text: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const box = outer.current;
    const line = inner.current;
    if (!box || !line) return;
    const measure = () => setOverflow(line.scrollWidth > box.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [text, overflow]);
  return (
    <div ref={outer} className="ll-line">
      {overflow ? (
        <span className="ll-marquee">
          <span>{text}</span>
          <span aria-hidden="true">
            {text}
          </span>
        </span>
      ) : (
        <span ref={inner}>
          {text}
        </span>
      )}
    </div>
  );
}

export function MiniPlayer({
  book,
  scene,
  chapter,
  text,
  paused,
  seconds,
  duration,
  onToggle,
  onExpand,
}: {
  book: Book;
  scene?: SceneName;
  chapter: string;
  text: Copy;
  paused: boolean;
  seconds: number;
  duration: number;
  onToggle: () => void;
  onExpand: () => void;
}) {
  const heard = duration > 0 ? seconds / duration : 0;
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty("--ll-mini-offset", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--ll-mini-offset");
    };
  }, []);
  return (
    <div ref={rootRef} className="ll-mini" data-mini-player="" data-paused={paused ? "true" : "false"}>
      <Strip value={heard} />
      <button type="button" data-mini-expand="" className="ll-mini-expand" aria-label={text.expand} onClick={onExpand} />
      <div className="ll-mini-row">
        <span className="ll-mini-window">
          <Window name={scene ?? drawnScene(book) ?? "den"} heard={0.5} />
        </span>
        <div className="ll-mini-words">
          <Marquee text={coverText(book).title} />
          <Marquee text={chapter} />
        </div>
        <button type="button" className="ll-mini-play" aria-label={paused ? text.play : text.pause} onClick={onToggle}>
          {paused ? <PlayMark /> : <PauseMark />}
        </button>
      </div>
    </div>
  );
}

export function PlayerSheet({ onClose, children }: { onClose: () => void; children: (close: () => void) => ReactNode }) {
  const [y, setY] = useState(() => (typeof window === "undefined" ? 800 : window.innerHeight));
  const [ease, setEase] = useState(true);
  const drag = useRef<{ y: number; active: boolean } | null>(null);
  const closing = useRef(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setY(0));
    return () => cancelAnimationFrame(id);
  }, []);

  function close() {
    if (closing.current) return;
    closing.current = true;
    setEase(true);
    setY(window.innerHeight);
    window.setTimeout(onClose, 280);
  }

  return (
    <div
      data-player-sheet=""
      className="fixed inset-0 z-40"
      style={{ transform: `translateY(${y}px)`, transition: ease ? "transform 280ms ease" : "none" }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest("button, a, input, textarea, [data-slot='slider']")) return;
        drag.current = { y: event.clientY, active: true };
        setEase(false);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!drag.current?.active) return;
        setY(Math.max(0, event.clientY - drag.current.y));
      }}
      onPointerUp={(event) => {
        if (!drag.current?.active) return;
        const dy = Math.max(0, event.clientY - drag.current.y);
        drag.current = null;
        if (dy > 72) close();
        else {
          setEase(true);
          setY(0);
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
        setEase(true);
        setY(0);
      }}
    >
      {children(close)}
    </div>
  );
}
