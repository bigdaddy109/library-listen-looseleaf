import { useEffect, useRef, useState } from "react";
import { AHEAD_START_MS, SWAP_BEFORE_MS, holdAhead, localUrl, planAhead } from "./ahead";
import { ensureMediaWorker, fetchDrivePart, getAccessToken } from "./drive";
import {
  applyProgress,
  formatClock,
  planChapterChoice,
  planPausedOpen,
  planStepChapter,
  planTrackEnded,
  readPlaybackMode,
  savePlaybackMode,
  saveProgressMap,
  type Book,
  type Chapter,
  type PlaybackMode,
  type ProgressMap,
} from "./library";
import { playbackSession, publishPlaybackSession } from "./media-session";
import { tokenLeftMs } from "./session";

export type Cue = {
  bookId: string;
  chapterIndex: number;
  seek: number;
  /** Changes on purpose so a second open of the same chapter still re-cues. */
  token: number;
  /** Move to the copy on this device even though the stream still plays. */
  local?: boolean;
};

const TICK_MS = 10_000;
/** How long the file may take to say how long it is before it is loaded again. */
const LENGTH_WAIT_MS = 1500;

const streams = (chapter: Chapter) => chapter.url.includes("/drive-media/");
/** The copy on this device when there is one. It plays without Google. */
const sourceOf = (chapter: Chapter) => localUrl(chapter.file.driveId) ?? chapter.url;

function holds(audio: HTMLAudioElement, chapter: Chapter) {
  if (!audio.src || audio.error) return false;
  return audio.src === new URL(chapter.url, location.href).href || audio.src === localUrl(chapter.file.driveId);
}

/** Nothing can play until there is a new token. */
const needsToken = (chapter: Chapter) => streams(chapter) && !localUrl(chapter.file.driveId) && !getAccessToken();

/**
 * Cues audio at the saved spot.
 * Opening a book leaves it paused. Play, and tapping a chapter, start playback.
 *
 * `onNeedToken` runs when playback is wanted and the sign-in has run out. It returns true when it
 * takes over, and then the spot is already saved.
 */
export function usePlayer(
  books: Book[],
  progress: ProgressMap,
  onProgress: (next: ProgressMap) => void,
  onNeedToken: (bookId: string) => boolean = () => false,
) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [cue, setCue] = useState<Cue | null>(null);
  const [paused, setPaused] = useState(true);
  const [started, setStarted] = useState(false);
  const [playbackMode, setPlaybackModeState] = useState<PlaybackMode>(() => readPlaybackMode());
  const playbackModeRef = useRef(playbackMode);
  playbackModeRef.current = playbackMode;
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(0);
  const armed = useRef(false);
  const wantPlayRef = useRef(false);
  const lastSaved = useRef(-1);
  const booksRef = useRef(books);
  const progressRef = useRef(progress);
  booksRef.current = books;
  progressRef.current = progress;
  const onNeedTokenRef = useRef(onNeedToken);
  onNeedTokenRef.current = onNeedToken;
  const lastTick = useRef(0);

  const book = books.find((item) => item.id === cue?.bookId) ?? null;
  const chapter = book?.chapters[cue?.chapterIndex ?? -1] ?? null;

  function showNowPlaying(currentBook: Book | null = book, currentChapter: Chapter | null = chapter) {
    if (!currentBook || !currentChapter) return;
    publishPlaybackSession(playbackSession(currentBook, currentChapter, location.href, import.meta.env.BASE_URL));
  }

  function remember(bookId: string, chapterId: string, position: number, reported: number | null) {
    const next = applyProgress(progressRef.current, bookId, chapterId, position, reported);
    saveProgressMap(next);
    progressRef.current = next;
    onProgress(next);
    lastSaved.current = position;
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !cue || !chapter) return;
    showNowPlaying(book, chapter);
    let cancelled = false;
    armed.current = false;
    setSeconds(cue.seek);
    const savedDur = progressRef.current[cue.bookId]?.chapters?.[chapter.id]?.chapterDurationSeconds ?? 0;
    if (savedDur > 0) setDuration(savedDur);
    if (!wantPlayRef.current) {
      setPaused(true);
      audio.pause();
    }

    let waiting = 0;
    let reloaded = false;
    const stopWaiting = () => {
      window.clearTimeout(waiting);
      waiting = 0;
      audio.removeEventListener("durationchange", apply);
    };
    /**
     * Safari can announce a file before it knows the length. A jump to the saved spot then lands on 0,
     * and playing on from there would save 0 over the real spot. So stay unarmed, which saves nothing,
     * until the length covers the spot. If it never does, load the file once more, then take what is there.
     */
    const tooShortYet = () => {
      if (!(cue.seek > 0) || !Number.isFinite(audio.duration) || audio.duration >= cue.seek) return false;
      if (waiting) return true;
      if (reloaded) return false;
      audio.addEventListener("durationchange", apply);
      waiting = window.setTimeout(() => {
        stopWaiting();
        if (cancelled) return;
        reloaded = true;
        audio.addEventListener("loadedmetadata", apply, { once: true });
        audio.load();
      }, LENGTH_WAIT_MS);
      return true;
    };

    const apply = () => {
      if (cancelled || tooShortYet()) return;
      stopWaiting();
      const reported = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      if (reported > 0) setDuration(reported);
      const limit = reported > 0 ? reported : cue.seek;
      const target = Math.min(cue.seek, Math.max(0, limit > 0 ? limit : cue.seek));
      try {
        if (reported > 0) audio.currentTime = Math.min(cue.seek, Math.max(0, reported - 0.05));
        else audio.currentTime = target;
      } catch {
        /* metadata not ready yet */
      }
      armed.current = true;
      setSeconds(cue.seek);
      if (wantPlayRef.current) {
        setPaused(false);
        void audio.play().then(() => {
          if (!cancelled && wantPlayRef.current) setPaused(false);
        }).catch(() => {
          if (!cancelled && audio.paused) setPaused(true);
        });
      } else {
        audio.pause();
        setPaused(true);
      }
    };

    let onMeta: (() => void) | null = null;
    const cueMedia = async () => {
      if (streams(chapter) && !localUrl(chapter.file.driveId)) {
        const token = getAccessToken();
        if (token) await ensureMediaWorker(token);
      }
      if (cancelled) return;
      if (!wantPlayRef.current) audio.pause();
      onMeta = () => apply();
      if (!holds(audio, chapter) || (cue.local && audio.src !== sourceOf(chapter))) audio.src = sourceOf(chapter);
      if (audio.readyState >= 1) apply();
      else audio.addEventListener("loadedmetadata", onMeta, { once: true });
    };
    void cueMedia();

    const beforeTokenEnds = () => {
      const now = Date.now();
      if (!book || !streams(chapter) || now - lastTick.current < TICK_MS) return;
      lastTick.current = now;
      const left = tokenLeftMs(now);
      if (left > AHEAD_START_MS) return;
      if (left > 0) {
        const plan = planAhead({
          files: book.chapters.map(({ file }) => (file.driveId ? { id: file.driveId, size: file.size ?? 0, name: file.name } : null)),
          index: cue.chapterIndex,
          position: audio.currentTime,
          duration: Number.isFinite(audio.duration) ? audio.duration : 0,
          repeat: playbackModeRef.current === "repeat",
        });
        void holdAhead(plan, fetchDrivePart);
      }
      /* Change over while the sound is on. A locked phone may refuse to start again after a failure. */
      const local = localUrl(chapter.file.driveId);
      if (left < SWAP_BEFORE_MS && local && audio.src !== local) arm(cue.bookId, cue.chapterIndex, audio.currentTime, true, true);
    };
    const onTime = () => {
      if (!armed.current || audio.paused) return;
      beforeTokenEnds();
      setSeconds(audio.currentTime);
      setPaused(false);
      if (Math.abs(audio.currentTime - lastSaved.current) < 1) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
      remember(cue.bookId, chapter.id, audio.currentTime, dur);
    };
    const onPause = () => {
      setPaused(true);
      if (!armed.current) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
      if (audio.currentTime > 0) remember(cue.bookId, chapter.id, audio.currentTime, dur);
    };
    const onPlay = () => {
      /* The lock screen starts the element directly. */
      wantPlayRef.current = true;
      setStarted(true);
      setPaused(false);
      showNowPlaying(book, chapter);
    };
    const onEnded = () => {
      const count = booksRef.current.find((item) => item.id === cue.bookId)?.chapters.length ?? 0;
      const plan = planTrackEnded(playbackModeRef.current, count, cue.chapterIndex);
      if (plan.action === "repeat") {
        wantPlayRef.current = true;
        const el = audioRef.current;
        if (el) {
          try {
            el.currentTime = 0;
          } catch {
            /* ignore */
          }
          void el.play().then(() => setPaused(false)).catch(() => setPaused(true));
        }
        setSeconds(0);
        return;
      }
      if (plan.action === "advance") {
        playPlanned(cue.bookId, plan.chapterIndex, 0);
        return;
      }
      wantPlayRef.current = false;
      setPaused(true);
    };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("play", onPlay);
    const onError = () => {
      if (!audio.error || !streams(chapter)) return;
      const spot = Math.max(0, lastSaved.current);
      const local = localUrl(chapter.file.driveId);
      if (local && audio.src !== local) {
        arm(cue.bookId, cue.chapterIndex, spot, wantPlayRef.current);
        return;
      }
      if (wantPlayRef.current && needsToken(chapter)) leaveForToken(cue.bookId, chapter, spot);
      setPaused(true);
    };
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    return () => {
      cancelled = true;
      stopWaiting();
      audio.removeEventListener("loadedmetadata", apply);
      if (onMeta) audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
    // chapter.url identity is the cue. Re-running on progress would jump backward.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.token, chapter?.url]);

  function arm(bookId: string, chapterIndex: number, seek: number, play = false, local = false) {
    wantPlayRef.current = play;
    lastSaved.current = seek;
    setCue({ bookId, chapterIndex, seek, token: Date.now(), local });
    setSeconds(seek);
    setPaused(!play);
    if (!play) audioRef.current?.pause();
  }

  /** Save the spot, then let the page fetch a new token. False when it cannot. */
  function leaveForToken(bookId: string, target: Chapter, seekTo: number) {
    remember(bookId, target.id, seekTo, null);
    if (!onNeedTokenRef.current(bookId)) return false;
    wantPlayRef.current = false;
    audioRef.current?.pause();
    setPaused(true);
    return true;
  }

  function primePlayback(target: Chapter, currentBook: Book | null = book, currentChapter: Chapter | null = chapter) {
    const audio = audioRef.current;
    if (!audio || !target.url) return;
    showNowPlaying(currentBook, currentChapter);
    wantPlayRef.current = true;
    setPaused(false);
    const start = () => {
      const el = audioRef.current;
      if (!el || !wantPlayRef.current) return;
      if (!holds(el, target)) {
        armed.current = false;
        el.src = sourceOf(target);
      }
      void el.play().then(() => {
        if (wantPlayRef.current) setPaused(false);
      }).catch(() => {
        /* The cue effect seeks, then calls play() again once the file is ready. */
      });
    };
    if (streams(target) && !localUrl(target.file.driveId)) {
      const token = getAccessToken();
      if (token) {
        void ensureMediaWorker(token).then(start);
        return;
      }
    }
    start();
  }

  function chooseChapter(book: Book, index: number) {
    const audio = audioRef.current;
    const live =
      cue && cue.bookId === book.id
        ? {
            chapterIndex: cue.chapterIndex,
            seconds: audio && armed.current && Number.isFinite(audio.currentTime) ? audio.currentTime : seconds,
          }
        : null;
    const plan = planChapterChoice(book, progressRef.current, index, live);
    if (!plan.chapterId) return;
    if (plan.resume) {
      void play();
      return;
    }
    const next = book.chapters[plan.chapterIndex];
    if (next && needsToken(next) && leaveForToken(book.id, next, plan.seekSeconds)) return;
    arm(book.id, plan.chapterIndex, plan.seekSeconds, true);
    if (next?.url) primePlayback(next, book, next);
  }

  /** Back from Google: go on from the saved spot. The browser may still want a press of Play. */
  function resumeBook(next: Book) {
    const plan = planPausedOpen(next, progressRef.current);
    arm(next.id, plan.chapterIndex, plan.seekSeconds, true);
  }

  /** One press on 繼續聽: play the book from its saved spot, or pause it when it is already on. */
  function continueBook(next: Book) {
    if (cue?.bookId === next.id) {
      void toggle();
      return;
    }
    const plan = planPausedOpen(next, progressRef.current);
    playPlanned(next.id, plan.chapterIndex, plan.seekSeconds);
  }

  function armBook(next: Book, map: ProgressMap = progressRef.current) {
    const plan = planPausedOpen(next, map);
    arm(next.id, plan.chapterIndex, plan.seekSeconds);
    return plan;
  }

  async function play() {
    const audio = audioRef.current;
    if (!audio || !book || !cue || !chapter?.url) return;
    if (needsToken(chapter) && leaveForToken(book.id, chapter, seconds)) return;
    if (audio.error) {
      playPlanned(book.id, cue.chapterIndex, seconds);
      return;
    }
    showNowPlaying(book, chapter);
    wantPlayRef.current = true;
    setPaused(false);
    if (streams(chapter) && !localUrl(chapter.file.driveId)) {
      const token = getAccessToken();
      if (token) await ensureMediaWorker(token);
      if (!wantPlayRef.current) return;
    }
    if (!holds(audio, chapter)) {
      armed.current = false;
      audio.src = sourceOf(chapter);
    }
    try {
      await audio.play();
      if (wantPlayRef.current) setPaused(false);
    } catch {
      if (wantPlayRef.current && audio.paused) setPaused(true);
    }
  }

  function pause() {
    wantPlayRef.current = false;
    audioRef.current?.pause();
    setPaused(true);
  }

  async function toggle() {
    if (!audioRef.current || audioRef.current.paused) await play();
    else pause();
  }

  function seek(nextSeconds: number) {
    const audio = audioRef.current;
    const limit = duration > 0 ? duration : nextSeconds;
    const target = Math.min(Math.max(0, nextSeconds), limit || nextSeconds);
    setSeconds(target);
    if (audio && chapter) {
      const wasPlaying = !audio.paused;
      try {
        audio.currentTime = Math.min(target, Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : target);
      } catch {
        /* ignore */
      }
      if (!wasPlaying) audio.pause();
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration || null;
      remember(cue!.bookId, chapter.id, target, dur);
    }
    setPaused(audio ? audio.paused : true);
  }

  function skip(delta: number) {
    seek(seconds + delta);
  }

  function playPlanned(bookId: string, chapterIndex: number, seekTo: number) {
    const target = booksRef.current.find((item) => item.id === bookId);
    const next = target?.chapters[chapterIndex];
    if (next && needsToken(next) && leaveForToken(bookId, next, seekTo)) return;
    arm(bookId, chapterIndex, seekTo, true);
    if (next?.url && target) primePlayback(next, target, next);
  }

  function changeChapter(delta: number) {
    if (!book || !cue) return;
    const plan = planStepChapter(book, progressRef.current, cue.chapterIndex, delta);
    if (!plan.moved || !plan.autoplay) return;
    playPlanned(book.id, plan.chapterIndex, plan.seekSeconds);
  }

  function setPlaybackMode(next: PlaybackMode) {
    playbackModeRef.current = next;
    setPlaybackModeState(next);
    savePlaybackMode(next);
  }

  return {
    audioRef,
    cue,
    book,
    chapter,
    paused,
    started,
    playbackMode,
    setPlaybackMode,
    seconds,
    duration,
    clock: formatClock(seconds),
    durationClock: formatClock(duration),
    armBook,
    arm,
    chooseChapter,
    resumeBook,
    continueBook,
    play,
    pause,
    toggle,
    seek,
    skip,
    changeChapter,
  };
}
