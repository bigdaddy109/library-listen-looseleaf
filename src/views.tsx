import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Popover } from "radix-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DriveItem } from "./drive";
import { chapterCount, folderCaption, type Copy, type Lang } from "./i18n";
import hatchetIcon from "./assets/series-icons/hatchet.png";
import immuneIcon from "./assets/series-icons/immune.png";
import schoolIcon from "./assets/series-icons/middle-school.png";
import whatIfIcon from "./assets/series-icons/what-if.png";
import whatIf2Icon from "./assets/series-icons/what-if-2.png";
import { bookFraction, coverKind, coverText, formatClock, planPausedOpen, seriesIconName, type Book, type PlaybackMode, type ProgressMap } from "./library";

export function seriesLine(book: Book) {
  if (book.seriesZh === book.seriesEn) return book.seriesZh;
  return `${book.seriesZh} · ${book.seriesEn}`;
}

function seriesIcon(book: Book) {
  const name = seriesIconName(book);
  if (name === "hatchet") return { src: hatchetIcon, name };
  if (name === "immune") return { src: immuneIcon, name };
  if (name === "middle-school") return { src: schoolIcon, name };
  if (name === "what-if") return { src: whatIfIcon, name };
  if (name === "what-if-2") return { src: whatIf2Icon, name };
  return null;
}

/** A notebook in the series color, with the series drawing pasted on as its label. */
export function Cover({ book, shape = "poster" }: { book: Book; shape?: "poster" | "square" }) {
  const icon = seriesIcon(book);
  const square = shape === "square";
  const { volume, title } = coverText(book);
  return (
    <Paper
      stock="card"
      rules="none"
      tilt={false}
      tape={false}
      shadow="card"
      seed={book.id}
      data-cover="designed"
      data-tone={book.tone ?? "kraft"}
      style={{ "--ll-stock": `var(--cover-${book.tone ?? "kraft"})` } as CSSProperties}
      className={
        square
          ? "flex aspect-square w-full items-center justify-center p-[9%] text-ink"
          : "@container flex aspect-[4/5] w-full flex-col items-center text-ink"
      }
    >
      {square ? null : <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[7%] border-r border-ink/20 bg-ink/10" />}
      <span className={square ? "cover-label block w-full" : "cover-label mt-[11%] ml-[7%] block w-[56%] -rotate-2"}>
        {icon ? (
          <img data-cover-mark="" data-series-icon={icon.name} src={icon.src} alt="" className="block aspect-square w-full object-contain" />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center overflow-hidden">
            <CoverMark kind={coverKind(book)} />
          </span>
        )}
      </span>
      {square ? null : (
        <>
          {volume ? (
            <span data-cover-volume="" className="absolute top-[5%] right-[7%] font-script text-[17cqw] leading-none">
              {volume}
            </span>
          ) : null}
          <span className="flex min-h-0 w-full flex-1 items-center pt-[3%] pr-[6%] pb-[4%] pl-[13%]">
            <span
              data-cover-title=""
              className={`line-clamp-3 w-full text-center font-script leading-[1.12] font-semibold [overflow-wrap:anywhere] ${
                title.length > 24 ? "text-[10cqw]" : "text-[12.5cqw]"
              }`}
            >
              {title}
            </span>
          </span>
        </>
      )}
    </Paper>
  );
}

function CoverMark({ kind }: { kind: "woods" | "school" | "book" }) {
  if (kind === "woods") {
    return (
      <svg data-cover-mark="" viewBox="0 0 64 36" aria-hidden="true" className="h-auto w-[78%]">
        <path d="M6 32 18 12 30 32M26 32 40 8 56 32" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M32 32v-6" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  if (kind === "school") {
    return (
      <svg data-cover-mark="" viewBox="0 0 64 36" aria-hidden="true" className="h-auto w-[78%]">
        <path d="M8 30 V16 L32 8 56 16 V30" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M28 30 v-8 h8 v8" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg data-cover-mark="" viewBox="0 0 64 64" aria-hidden="true" className="h-auto w-[78%]">
      <path
        d="M32 18C26 13 17 12 9 14v35c8-2 17-1 23 4 6-5 15-6 23-4V14c-8-2-17-1-23 4zM32 18v35M16 23c4-.6 7 0 10 1.4M16 32c4-.6 7 0 10 1.4M38 24.4c3-1.4 6-2 10-1.4M38 33.4c3-1.4 6-2 10-1.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Frame({
  text,
  lang,
  setLang,
  mode,
  heading,
  onSignOut,
  mini = false,
  children,
}: {
  text: Copy;
  lang: Lang;
  setLang: (lang: Lang) => void;
  mode: "demo" | "drive";
  heading: string;
  onSignOut: () => void;
  mini?: boolean;
  children: ReactNode;
}) {
  return (
    <Paper as="main" stock="paper" rules="ruled" tape="top" tilt={false} className="mx-auto mt-8 mb-10 w-full min-w-0 min-h-[calc(100dvh-4.5rem)] max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p data-app-name="" className="font-hand text-sm hyphens-none break-keep text-wrap">
            {text.appName.split(" ").map((word, index) => (
              <span key={`${word}-${index}`}>
                {index > 0 ? " " : null}
                <span className="whitespace-nowrap">{word}</span>
              </span>
            ))}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-script text-4xl leading-none break-words sm:text-5xl">{heading}</h1>
            <Badge variant="outline">{mode === "drive" ? text.yourLibrary : text.demoShelf}</Badge>
          </div>
        </div>
        <AppMenu text={text} lang={lang} setLang={setLang} onSignOut={mode === "drive" ? onSignOut : undefined} />
      </header>
      {children}
      {mini ? <div aria-hidden="true" className="ll-mini-spacer" /> : null}
    </Paper>
  );
}

/** Things that are rarely needed: the language, and signing out. */
function AppMenu({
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
        <Button variant="outline" size="icon" className="size-11" aria-label={text.menu}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
            <path d="M5 7.3 19 6.8M5.2 12.2 18.8 12M5 17l14 .3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="z-50 outline-none" aria-label={text.menu}>
          <Paper stock="slip" tilt={false} tape={false} shadow="card" className="flex w-60 flex-col gap-4 p-4 outline outline-ink/30" data-app-menu="">
            <div className="flex flex-col gap-2">
              <p className="font-hand text-sm">{text.language}</p>
              <ToggleGroup
                type="single"
                value={lang}
                spacing={0}
                variant="outline"
                aria-label={text.language}
                className="grid w-full grid-cols-2"
                onValueChange={(value) => {
                  if (value === "zh-TW" || value === "en") setLang(value);
                }}
              >
                <ToggleGroupItem value="zh-TW" className="h-11 w-full">
                  中文
                </ToggleGroupItem>
                <ToggleGroupItem value="en" className="h-11 w-full">
                  EN
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            {onSignOut ? (
              <Button
                variant="outline"
                className="h-11 w-full"
                onClick={() => {
                  setOpen(false);
                  onSignOut();
                }}
              >
                {text.signOut}
              </Button>
            ) : null}
          </Paper>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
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
}) {
  const q = query.trim().toLowerCase();
  const visible = books.filter((book) => {
    if (!q) return true;
    const blob = [book.title, book.seriesZh, book.seriesEn, book.folder, ...book.chapters.map((chapter) => chapter.title)]
      .join("\n")
      .toLowerCase();
    return blob.includes(q);
  });
  const continued = [...books]
    .filter((book) => progress[book.id]?.chapterId && book.chapters.some((chapter) => chapter.id === progress[book.id].chapterId))
    .sort((a, b) => (progress[b.id]?.updatedAt || "").localeCompare(progress[a.id]?.updatedAt || ""))[0];

  return (
    <div className="flex w-full min-w-0 flex-col gap-5" data-screen="shelf">
      {mode === "demo" ? (
        <Card tilt={false} stock="slip" className="w-full min-w-0 max-w-full">
          <CardHeader>
            <CardTitle>{text.demoShelf}</CardTitle>
            <CardDescription>{text.demoBanner}</CardDescription>
          </CardHeader>
          <CardContent>
            <p>{text.signedOut}</p>
          </CardContent>
          <CardFooter className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <Button size="lg" onClick={onSignIn} disabled={status !== "idle"}>
              {status === "signingIn" ? text.signingIn : status === "scanning" ? text.scanning : text.signIn}
            </Button>
          </CardFooter>
        </Card>
      ) : null}

      {error ? (
        <Card tilt={false} className="w-full min-w-0 max-w-full">
          <CardHeader>
            <CardTitle>{text.retry}</CardTitle>
            <CardDescription>{error}</CardDescription>
          </CardHeader>
          <CardFooter>
            <Button onClick={onSignIn}>{text.signIn}</Button>
          </CardFooter>
        </Card>
      ) : null}

      {folders.length > 1 ? (
        <Card tilt={false} className="w-full min-w-0 max-w-full">
          <CardHeader>
            <CardTitle>Library</CardTitle>
            <CardDescription>{text.pickFolder}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {folders.map((folder) => {
              const owner = folder.owners?.[0]?.displayName || folder.owners?.[0]?.emailAddress || "";
              return (
                <Button key={folder.id} variant="outline" className="h-auto justify-start py-3" onClick={() => onPickFolder(folder)}>
                  {folder.name} · {folderCaption(lang, folder.ownedByMe, owner)}
                </Button>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {status === "scanning" ? <p className="font-hand">{text.scanning}</p> : null}
      {status === "reconnecting" ? <p className="font-hand">{text.reconnecting}</p> : null}

      {continued ? (
        <ContinueCard
          book={continued}
          text={text}
          progress={progress}
          playing={playingId === continued.id}
          onOpen={() => onOpen(continued.id)}
          onContinue={() => onContinue(continued.id)}
        />
      ) : null}

      <div className="flex flex-col gap-2">
        <label className="sr-only" htmlFor="shelf-search">
          {text.searchLabel}
        </label>
        <Input
          id="shelf-search"
          type="search"
          value={query}
          placeholder={text.search}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {books.length === 0 && (status === "scanning" || status === "reconnecting") ? null : visible.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{books.length === 0 ? text.emptyLibrary : text.noMatchTitle}</EmptyTitle>
            <EmptyDescription>{books.length === 0 ? text.emptyLibrary : text.noMatch}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <CoverWall lang={lang} books={visible} progress={progress} onOpen={onOpen} />
      )}
    </div>
  );
}

function ContinueCard({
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
  return (
    <Card tilt={false} stock="sticky-yellow" rules="none" className="w-full min-w-0 max-w-full gap-3 py-3" data-continue="">
      <CardContent className="flex min-w-0 items-center gap-3 px-3">
        <button type="button" className="shelf-press flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`${book.title}, ${plan.chapterTitle}`} onClick={onOpen}>
          <span className="block w-16 shrink-0">
            <Cover book={book} shape="square" />
          </span>
          <span className="block min-w-0 flex-1">
            <CardDescription>{text.continue}</CardDescription>
            <CardTitle className="mt-0.5 line-clamp-2 text-xl leading-tight [overflow-wrap:anywhere]">{book.title}</CardTitle>
            <span className="mt-0.5 block truncate font-hand text-sm">
              {plan.chapterTitle} · {formatClock(plan.seekSeconds)}
            </span>
          </span>
        </button>
        <Button className="size-14 shrink-0 px-0" aria-label={`${playing ? text.pause : text.continue} ${book.title}`} onClick={onContinue}>
          {playing ? <PauseMark className="size-8" /> : <PlayMark className="size-9" />}
        </Button>
      </CardContent>
      <CardContent className="px-3">
        <Progress size="sm" value={(bookFraction(book, progress) ?? 0) * 100} />
      </CardContent>
    </Card>
  );
}

function CoverWall({
  books,
  lang,
  progress,
  onOpen,
}: {
  books: Book[];
  lang: Lang;
  progress: ProgressMap;
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="grid w-full min-w-0 grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4" data-cover-wall="">
      {books.map((book) => {
        const fraction = bookFraction(book, progress);
        return (
          <li key={book.id} className="min-w-0">
            <button
              type="button"
              data-book-tile=""
              aria-label={book.title}
              className="shelf-press flex w-full min-w-0 flex-col gap-2 text-left"
              onClick={() => onOpen(book.id)}
            >
              <Cover book={book} />
              <span className="block w-full min-w-0">
                <span className="block truncate text-sm">{book.seriesZh}</span>
                <span className="block truncate font-hand text-sm text-muted-foreground">{chapterCount(lang, book.chapters.length)}</span>
              </span>
              {fraction != null ? <Progress size="sm" value={fraction * 100} /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function BookScreen({
  book,
  text,
  lang,
  progress,
  activeChapterId,
  clock,
  paused,
  dock = true,
  onBack,
  onOpenPlayer,
  onChapter,
}: {
  book: Book;
  text: Copy;
  lang: Lang;
  progress: ProgressMap;
  activeChapterId: string;
  clock: string;
  paused: boolean;
  dock?: boolean;
  onBack: () => void;
  onOpenPlayer: () => void;
  onChapter: (index: number) => void;
}) {
  const plan = planPausedOpen(book, progress);
  const resumed = plan.seekSeconds > 0;
  return (
    <div className="flex flex-col gap-5" data-screen="book">
      <Button variant="ghost" className="w-fit" onClick={onBack}>
        {text.backShelf}
      </Button>
      <div className="grid items-start gap-5 md:grid-cols-[11rem_1fr]">
        <div className="w-28 md:w-full">
          <Cover book={book} />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <p className="font-hand text-sm">{seriesLine(book)}</p>
          <h2 className="font-script text-4xl leading-none">{book.title}</h2>
          <p>{resumed ? `${text.lastHeard}：${plan.chapterTitle} · ${formatClock(plan.seekSeconds)}` : text.startHere}</p>
          {paused ? <p className="text-sm text-muted-foreground">{text.waiting}</p> : null}
          {book.ebookName ? <Badge variant="secondary">{text.ebook}</Badge> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="lg" onClick={onOpenPlayer}>
              {text.openPlayer}
            </Button>
          </div>
        </div>
      </div>
      <Separator>{text.chapters}</Separator>
      <ul className="flex flex-col gap-2">
        {book.chapters.map((chapter) => {
          const saved = progress[book.id]?.chapters?.[chapter.id];
          const active = chapter.id === activeChapterId;
          return (
            <li key={chapter.id}>
              <Button
                variant={active ? "default" : "outline"}
                className="h-auto w-full justify-between gap-3 py-3 text-left whitespace-normal"
                onClick={() => onChapter(chapter.index)}
              >
                <span>
                  {chapter.index + 1}. {chapter.title}
                </span>
                <span className="font-hand text-sm">{saved ? formatClock(saved.positionSeconds) : clock && active ? clock : ""}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">
        {chapterCount(lang, book.chapters.length)}
        {paused && resumed ? ` · ${text.paused} ${clock}` : ""}
      </p>
      {dock ? (
        <Dock
          text={text}
          title={book.title}
          chapter={book.chapters.find((chapter) => chapter.id === activeChapterId)?.title || plan.chapterTitle}
          clock={clock || formatClock(plan.seekSeconds)}
          paused={paused}
          onOpen={onOpenPlayer}
        />
      ) : null}
    </div>
  );
}

function PlayMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M8.2 5.1 18.7 12.1 7.7 18.7Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function PauseMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M8 5.3v13.3M16.1 5.1v13.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function SkipMark({ dir }: { dir: "back" | "forward" }) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${dir === "forward" ? "flex-row-reverse" : ""}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
        <path
          d={dir === "back" ? "M16.8 16.2c.6-6.4-6.6-9.6-10.4-5.4" : "M7.2 16.2c-.6-6.4 6.6-9.6 10.4-5.4"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d={dir === "back" ? "M6.2 9.2 6.4 13.4 10.4 12.6" : "M17.8 9.2 17.6 13.4 13.6 12.6"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-hand text-sm leading-none">30</span>
    </span>
  );
}

export function PlayerScreen({
  book,
  text,
  chapterTitle,
  paused,
  clock,
  durationClock,
  seconds,
  duration,
  onBack,
  backLabel,
  onToggle,
  onPrev,
  onNext,
  onSkip,
  onSeek,
  sheet = false,
  playbackMode = "continue",
  onPlaybackMode,
}: {
  book: Book;
  text: Copy;
  chapterTitle: string;
  paused: boolean;
  clock: string;
  durationClock: string;
  seconds: number;
  duration: number;
  onBack: () => void;
  backLabel: string;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSkip: (delta: number) => void;
  onSeek: (seconds: number) => void;
  sheet?: boolean;
  playbackMode?: PlaybackMode;
  onPlaybackMode?: (mode: PlaybackMode) => void;
}) {
  const max = duration > 0 ? duration : Math.max(seconds, 1);
  const remainingClock = formatClock(Math.max(0, (duration > 0 ? duration : 0) - seconds));
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5" data-screen="player" data-paused={paused ? "true" : "false"}>
      {sheet ? null : (
        <Button variant="ghost" className="w-fit" onClick={onBack}>
          {backLabel}
        </Button>
      )}
      <Card tilt={false} stock="card" className="gap-4">
        <CardContent className="grid items-center gap-4 sm:grid-cols-[8rem_1fr]">
          {sheet ? (
            <div className="mx-auto w-36 max-w-full">
              <Cover book={book} shape="square" />
            </div>
          ) : (
            <div className="w-32">
              <Cover book={book} />
            </div>
          )}
          <div className="min-w-0">
            <CardDescription className="break-words">{seriesLine(book)}</CardDescription>
            <CardTitle className="mt-1 break-words">{book.title}</CardTitle>
            <p className="mt-2 font-hand break-words">{chapterTitle}</p>
          </div>
        </CardContent>
        <CardContent className="flex flex-col gap-3">
          <PlaybackModeToggle mode={playbackMode} text={text} onMode={onPlaybackMode} />
          {paused ? <p className="text-sm">{text.waiting}</p> : null}
          <p className="max-w-full font-script text-4xl leading-none break-words" data-testid="playhead">
            {clock}
            <span className="px-2 font-hand text-lg text-muted-foreground">/ {sheet ? remainingClock : durationClock}</span>
          </p>
          <Slider
            aria-label={text.seek}
            min={0}
            max={max}
            step={1}
            value={[Math.min(seconds, max)]}
            onValueChange={(value) => onSeek(value[0] ?? 0)}
          />
          <div className="grid min-w-0 grid-cols-3 gap-2" data-transport="">
            <Button variant="outline" className="h-12 w-full min-w-0 px-1" aria-label={text.back30} onClick={() => onSkip(-30)}>
              <SkipMark dir="back" />
            </Button>
            <Button size="lg" className="h-12 w-full min-w-0 px-1" aria-label={paused ? text.play : text.pause} onClick={onToggle}>
              {paused ? <PlayMark /> : <PauseMark />}
            </Button>
            <Button variant="outline" className="h-12 w-full min-w-0 px-1" aria-label={text.fwd30} onClick={() => onSkip(30)}>
              <SkipMark dir="forward" />
            </Button>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <Button variant="ghost" className="h-auto min-h-10 w-full min-w-0 whitespace-normal px-2 py-2 text-center leading-tight" onClick={onPrev}>
              {text.prev}
            </Button>
            <Button variant="ghost" className="h-auto min-h-10 w-full min-w-0 whitespace-normal px-2 py-2 text-center leading-tight" onClick={onNext}>
              {text.next}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function Dock({
  text,
  title,
  chapter,
  clock,
  paused,
  onOpen,
}: {
  text: Copy;
  title: string;
  chapter: string;
  clock: string;
  paused: boolean;
  onOpen: () => void;
}) {
  return (
    <div className="ll-dock mt-6">
      <Paper tilt={false} tape={false} shadow="card" stock="slip" className="mx-auto flex max-w-5xl flex-col gap-2 p-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="truncate font-script text-xl leading-none">{title}</p>
          <p className="truncate text-sm">
            {paused ? text.paused : text.pause} · {chapter} · {clock}
          </p>
        </div>
        <Button className="w-full sm:w-auto" onClick={onOpen}>
          {text.openPlayer}
        </Button>
      </Paper>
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
    <div ref={outer} className="max-w-full overflow-hidden whitespace-nowrap">
      {overflow ? (
        <span className="ll-marquee">
          <span className="pr-8">{text}</span>
          <span className="pr-8" aria-hidden="true">
            {text}
          </span>
        </span>
      ) : (
        <span ref={inner} className="inline-block">
          {text}
        </span>
      )}
    </div>
  );
}

function PlaybackModeToggle({
  mode,
  text,
  onMode,
}: {
  mode: PlaybackMode;
  text: Copy;
  onMode?: (mode: PlaybackMode) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      value={mode}
      spacing={0}
      variant="outline"
      size="sm"
      data-playback-mode={mode}
      aria-label={text.playbackMode}
      className="grid w-full grid-cols-2"
      onValueChange={(value) => {
        if (value === "continue" || value === "repeat") onMode?.(value);
      }}
    >
      <ToggleGroupItem value="continue" className="h-auto min-h-8 w-full min-w-0 whitespace-normal px-2 py-1 text-center text-sm leading-tight">
        {text.continuePlay}
      </ToggleGroupItem>
      <ToggleGroupItem value="repeat" className="h-auto min-h-8 w-full min-w-0 whitespace-normal px-2 py-1 text-center text-sm leading-tight">
        {text.repeatTrack}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export function MiniPlayer({
  book,
  chapter,
  text,
  paused,
  seconds,
  duration,
  onToggle,
  onExpand,
}: {
  book: Book;
  chapter: string;
  text: Copy;
  paused: boolean;
  seconds: number;
  duration: number;
  onToggle: () => void;
  onExpand: () => void;
}) {
  const pct = duration > 0 ? Math.min(100, Math.max(0, (seconds / duration) * 100)) : 0;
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
    <div
      ref={rootRef}
      data-mini-player=""
      data-paused={paused ? "true" : "false"}
      className="fixed inset-x-0 bottom-0 z-30"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <Paper tilt={false} tape={false} shadow="card" stock="slip" className="relative w-full rounded-none px-3 pt-2 pb-2">
        <div className="ll-mini-track relative flex items-center gap-3">
          <button
            type="button"
            data-mini-expand=""
            className="absolute inset-0 z-0 cursor-pointer border-0 bg-transparent p-0"
            aria-label={text.expand}
            onClick={onExpand}
          />
          <div className="relative z-10 flex w-full items-center gap-3 pointer-events-none">
            <div className="w-11 shrink-0">
              <Cover book={book} shape="square" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm leading-tight font-bold">
                <Marquee text={book.title} />
              </div>
              <div className="text-xs leading-tight text-muted-foreground">
                <Marquee text={chapter} />
              </div>
            </div>
            <Button
              type="button"
              size="lg"
              className="pointer-events-auto shrink-0"
              aria-label={paused ? text.play : text.pause}
              onClick={onToggle}
            >
              {paused ? text.play : text.pause}
            </Button>
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 z-10 h-0.5 bg-ink/15" aria-hidden="true">
          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      </Paper>
    </div>
  );
}

export function PlayerSheet({ onClose, collapseLabel, children }: { onClose: () => void; collapseLabel: string; children: ReactNode }) {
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
        if (target.closest("button, a, input, textarea, [data-slot='slider'], [data-slot='slider-thumb']")) return;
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
      <Paper
        as="div"
        stock="paper"
        rules="ruled"
        tape="top"
        tilt={false}
        className="flex h-full flex-col overflow-y-auto px-4 py-4"
      >
        <Button variant="ghost" size="icon" className="w-fit" aria-label={collapseLabel} onClick={close}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Button>
        {children}
      </Paper>
    </div>
  );
}
