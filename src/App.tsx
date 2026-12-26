import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { InkProvider } from "@/lib/ink/react";
import { clearAhead, openAhead } from "./ahead";
import { demoBooks, ensureDemoProgress } from "./demo";
import {
  DriveError,
  answerWorker,
  fetchAccount,
  findLibraryFolders,
  driveListAll,
  ensureMediaWorker,
  forgetFolder,
  getAccessToken,
  pickLibraryFolder,
  publishTokenToWorker,
  registerMediaWorker,
  rememberedFolder,
  rememberFolder,
  requestDriveToken,
  signInSilently,
  takeRedirect,
  walkLibrary,
  type DriveItem,
} from "./drive";
import { LANG_KEY, copy, type Lang } from "./i18n";
import { buildLibrary, miniPlayerVisible, resolveBookMedia, type Book, type ProgressMap } from "./library";
import {
  RENEW_WHEN_IDLE_MS,
  forgetAccount,
  maySignInSilently,
  rememberAccount,
  rememberedAccount,
  setToken,
  tokenLeftMs,
  type Return,
} from "./session";
import { usePlayer } from "./use-player";
import { BookScreen, Frame, MiniPlayer, PlayerScreen, PlayerSheet, Shelf } from "./views";

type Route = { name: "shelf" } | { name: "book"; id: string } | { name: "player"; id: string };
type Status = "idle" | "signingIn" | "reconnecting" | "scanning";
/** Where to be once the shelf is loaded. */
type Back = Omit<Return, "silent">;

/** This load is a return from Google, or can go there and back without a click. */
function startsSignedIn() {
  return /[#&]access_token=/.test(location.hash) || (!/[#&]error=/.test(location.hash) && maySignInSilently());
}

function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "zh-TW";
  } catch {
    return "zh-TW";
  }
}

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#/, "").split("/").filter(Boolean);
  if ((parts[0] === "book" || parts[0] === "player") && parts[1]) {
    return { name: parts[0], id: safeDecode(parts[1]) };
  }
  return { name: "shelf" };
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function routeHash(route: Route) {
  if (route.name === "shelf") return "#/";
  return `#/${route.name}/${encodeURIComponent(route.id)}`;
}

export function App() {
  const [lang, setLangState] = useState<Lang>(readLang);
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  const [returning] = useState(startsSignedIn);
  const [books, setBooks] = useState<Book[]>(() => (returning ? [] : demoBooks(import.meta.env.BASE_URL)));
  const [mode, setMode] = useState<"demo" | "drive">(returning ? "drive" : "demo");
  const [progress, setProgress] = useState<ProgressMap>(() => ensureDemoProgress());
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>(returning ? "reconnecting" : "idle");
  const [error, setError] = useState("");
  const [folders, setFolders] = useState<DriveItem[]>([]);
  const [playerOpen, setPlayerOpen] = useState(false);
  /** Kept while Google wants a click, so that sign-in still ends up in the same place. */
  const backRef = useRef<Back>({ route: "", play: false });
  const waitingToPlayRef = useRef("");
  const autoplayRef = useRef(false);
  const player = usePlayer(books, progress, setProgress, renewToPlay);
  const text = copy(lang);

  useEffect(() => {
    document.documentElement.lang = lang === "zh-TW" ? "zh-Hant" : "en";
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  useEffect(() => {
    const current = route.name === "shelf" ? null : books.find((book) => book.id === route.id);
    const title =
      player.started && player.chapter
        ? player.chapter.title
        : route.name === "book"
          ? current?.title || text.shelf
          : route.name === "player"
            ? player.chapter?.title || current?.title || text.shelf
            : text.shelf;
    document.title = `${title} · ${text.appName}`;
  }, [route, books, text, player.started, player.chapter]);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  /* A book opens at its top. Going back finds the wall where it was. */
  const shelfTop = useRef(0);
  const place = route.name === "shelf" ? "" : `${route.name}/${route.id}`;
  useLayoutEffect(() => {
    window.scrollTo(0, place ? 0 : shelfTop.current);
    if (place) return;
    const keep = () => {
      shelfTop.current = window.scrollY;
    };
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, [place]);

  useEffect(() => {
    void registerMediaWorker();
    void openAhead();
    const stopAnswering = answerWorker();
    const here = location.hash;
    const answer = takeRedirect();
    if (answer) {
      backRef.current = { route: answer.back.route, play: answer.back.play };
      if ("error" in answer) showDemo(answer.error);
      else void loadFolder(answer.token);
    } else if (tokenLeftMs() <= 0 && rememberedAccount() !== null) {
      if (!signInSilently({ route: here, play: false }) && returning) showDemo(null);
    }
    return stopAnswering;
    // Google's answer is only present on the first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onShownRef = useRef(() => {});
  onShownRef.current = () => {
    if (document.hidden || mode !== "drive" || status !== "idle") return;
    const audio = player.audioRef.current;
    if (audio && !audio.paused) return;
    const playing = waitingToPlayRef.current;
    if (playing) renewToPlay(playing);
    else if (tokenLeftMs() < RENEW_WHEN_IDLE_MS) signInSilently({ route: routeHash(route), play: false });
  };
  useEffect(() => {
    const onShown = () => onShownRef.current();
    document.addEventListener("visibilitychange", onShown);
    window.addEventListener("pageshow", onShown);
    window.addEventListener("online", onShown);
    return () => {
      document.removeEventListener("visibilitychange", onShown);
      window.removeEventListener("pageshow", onShown);
      window.removeEventListener("online", onShown);
    };
  }, []);

  useEffect(() => {
    if (route.name === "shelf") return;
    const next = books.find((book) => book.id === route.id);
    if (!next) return;
    if (autoplayRef.current) {
      autoplayRef.current = false;
      player.resumeBook(next);
      return;
    }
    if (player.cue?.bookId === next.id) return;
    player.armBook(next);
    // armBook identity changes every render; cue.bookId is the guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, books]);

  function go(next: Route) {
    const hash = routeHash(next);
    if (location.hash !== hash) location.hash = hash;
    setRoute(next);
  }

  function setLang(next: Lang) {
    setLangState(next);
  }

  /** Playback needs a new token. Go to Google and back to the player, now or once the page is in view. */
  function renewToPlay(bookId: string) {
    const back = { route: routeHash({ name: "player", id: bookId }), play: true };
    backRef.current = back;
    waitingToPlayRef.current = bookId;
    return document.hidden || signInSilently(back);
  }

  function showDemo(err: unknown) {
    setMode("demo");
    setBooks(demoBooks(import.meta.env.BASE_URL));
    setStatus("idle");
    setError(err ? messageFor(err) : "");
    go({ name: "shelf" });
  }

  function messageFor(err: unknown, which: Lang = lang) {
    const labels = copy(which);
    if (err instanceof DriveError) {
      if (err.kind === "no-library") return labels.errorNoLibrary;
      if (err.kind === "denied") return labels.errorDenied;
      if (err.kind === "cancelled") return labels.cancelled;
      if (err.kind === "again") return labels.errorAgain;
      if (err.kind === "config") return labels.errorConfig;
    }
    return labels.errorGeneric;
  }

  async function loadFolder(token: string, chosen?: DriveItem) {
    setStatus("scanning");
    setError("");
    try {
      let folder = chosen;
      if (!folder) {
        const found = await findLibraryFolders(token);
        const saved = rememberedFolder();
        const match = found.find((item) => item.id === saved);
        if (match) folder = match;
        else if (found.length === 1) folder = found[0];
        else {
          const filled = new Map<string, boolean>();
          for (const item of found) {
            try {
              const kids = await driveListAll(
                token,
                `'${item.id.replaceAll("'", "\\'")}' in parents and trashed=false`,
                fetch,
                { corpora: "allDrives" },
              );
              filled.set(
                item.id,
                kids.some((child) => child?.name && !child.name.startsWith("_") && !child.name.startsWith(".")),
              );
            } catch {
              filled.set(item.id, false);
            }
          }
          const picked = pickLibraryFolder(found, filled);
          if (picked) folder = picked;
          else {
            const choices = found.filter((item) => filled.get(item.id) !== false);
            if (books.length === 0) showDemo(null);
            setFolders(choices.length ? choices : found);
            setStatus("idle");
            return;
          }
        }
      }
      await ensureMediaWorker(token);
      rememberFolder(folder.id);
      void fetchAccount(token).then((email) => {
        if (tokenLeftMs() > 0) rememberAccount(email || rememberedAccount() || "");
      });
      const entries = await walkLibrary(
        folder.id,
        (id) => driveListAll(token, `'${id.replaceAll("'", "\\'")}' in parents and trashed=false`, fetch, { corpora: "allDrives" }),
        folder.name || "Library",
      );
      const next = buildLibrary(entries).map((book) => resolveBookMedia(book, import.meta.env.BASE_URL));
      setBooks(next);
      setMode("drive");
      setFolders([]);
      setStatus("idle");
      const back = backRef.current;
      backRef.current = { route: "", play: false };
      const target = parseRoute(back.route);
      const known = target.name !== "shelf" && next.some((book) => book.id === target.id);
      autoplayRef.current = known && back.play;
      go(known ? target : { name: "shelf" });
    } catch (err) {
      if (books.length === 0) showDemo(err);
      else {
        setStatus("idle");
        setError(messageFor(err));
      }
    }
  }

  async function signIn() {
    setStatus("signingIn");
    setError("");
    try {
      const token = await requestDriveToken(backRef.current);
      if (!token) return;
      await loadFolder(token);
    } catch (err) {
      setStatus("idle");
      setError(messageFor(err));
    }
  }

  function signOut() {
    player.pause();
    setToken(null);
    publishTokenToWorker("");
    forgetAccount();
    void clearAhead();
    backRef.current = { route: "", play: false };
    waitingToPlayRef.current = "";
    forgetFolder();
    setMode("demo");
    setBooks(demoBooks(import.meta.env.BASE_URL));
    setFolders([]);
    setError("");
    setStatus("idle");
    go({ name: "shelf" });
  }

  function openBook(id: string) {
    const next = books.find((book) => book.id === id);
    if (!next) return;
    player.armBook(next);
    go({ name: "book", id });
  }

  const current = books.find((book) => book.id === (route.name === "shelf" ? "" : route.id)) ?? null;
  const showMini = miniPlayerVisible({
    hasTrack: !!player.book && !!player.chapter,
    route: route.name,
    sheetOpen: playerOpen,
    started: player.started,
  });
  const heading =
    route.name === "player" && current ? current.title : route.name === "book" && current ? current.title : text.shelf;

  return (
    <InkProvider>
      <Frame
        text={text}
        lang={lang}
        setLang={setLang}
        mode={mode}
        heading={heading}
        onSignOut={signOut}
        mini={showMini}
      >
        {route.name === "shelf" ? (
          <Shelf
            text={text}
            lang={lang}
            books={books}
            progress={progress}
            mode={mode}
            query={query}
            setQuery={setQuery}
            status={status}
            error={error}
            folders={folders}
            onSignIn={() => void signIn()}
            onPickFolder={(folder) => {
              const token = getAccessToken();
              if (token) void loadFolder(token, folder);
            }}
            onOpen={openBook}
            playingId={player.paused ? "" : (player.book?.id ?? "")}
            onContinue={(id) => {
              const next = books.find((book) => book.id === id);
              if (next) player.continueBook(next);
            }}
          />
        ) : null}

        {route.name !== "shelf" && !current && status !== "idle" ? <p className="font-hand">{text.reconnecting}</p> : null}

        {route.name !== "shelf" && !current && status === "idle" ? (
          <EmptyMissing text={text} onBack={() => go({ name: "shelf" })} />
        ) : null}

        {route.name === "book" && current ? (
          <BookScreen
            book={current}
            text={text}
            lang={lang}
            progress={progress}
            activeChapterId={player.book?.id === current.id ? (player.chapter?.id ?? "") : ""}
            clock={player.book?.id === current.id ? player.clock : ""}
            paused={player.book?.id === current.id ? player.paused : true}
            dock={player.book?.id !== current.id}
            onBack={() => go({ name: "shelf" })}
            onOpenPlayer={() => go({ name: "player", id: current.id })}
            onChapter={(index) => player.chooseChapter(current, index)}
          />
        ) : null}

        {route.name === "player" && current ? (
          <PlayerScreen
            book={current}
            text={text}
            chapterTitle={player.chapter?.title || ""}
            paused={player.paused}
            clock={player.clock}
            durationClock={player.durationClock}
            seconds={player.seconds}
            duration={player.duration}
            onBack={() => go({ name: "book", id: current.id })}
            backLabel={text.backBook}
            onToggle={() => void player.toggle()}
            onPrev={() => player.changeChapter(-1)}
            onNext={() => player.changeChapter(1)}
            onSkip={(delta) => player.skip(delta)}
            onSeek={(seconds) => player.seek(seconds)}
            playbackMode={player.playbackMode}
            onPlaybackMode={player.setPlaybackMode}
          />
        ) : null}
      </Frame>
      {showMini && player.book && player.chapter ? (
        <MiniPlayer
          book={player.book}
          chapter={player.chapter.title}
          text={text}
          paused={player.paused}
          seconds={player.seconds}
          duration={player.duration}
          onToggle={() => void player.toggle()}
          onExpand={() => setPlayerOpen(true)}
        />
      ) : null}
      {playerOpen && player.book ? (
        <PlayerSheet collapseLabel={text.collapse} onClose={() => setPlayerOpen(false)}>
          <PlayerScreen
            sheet
            book={player.book}
            text={text}
            chapterTitle={player.chapter?.title || ""}
            paused={player.paused}
            clock={player.clock}
            durationClock={player.durationClock}
            seconds={player.seconds}
            duration={player.duration}
            onBack={() => setPlayerOpen(false)}
            backLabel={text.collapse}
            onToggle={() => void player.toggle()}
            onPrev={() => player.changeChapter(-1)}
            onNext={() => player.changeChapter(1)}
            onSkip={(delta) => player.skip(delta)}
            onSeek={(seconds) => player.seek(seconds)}
            playbackMode={player.playbackMode}
            onPlaybackMode={player.setPlaybackMode}
          />
        </PlayerSheet>
      ) : null}
      <audio ref={player.audioRef} preload="metadata" playsInline style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
    </InkProvider>
  );
}

function EmptyMissing({ text, onBack }: { text: ReturnType<typeof copy>; onBack: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p>{text.emptyLibrary}</p>
      <Button variant="outline" onClick={onBack}>
        {text.backShelf}
      </Button>
    </div>
  );
}
