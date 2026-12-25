/**
 * Holds the next few hours of the open book on the device while someone is listening,
 * because a playing page cannot visit Google for a new token without stopping the sound.
 *
 * Audio sits in IndexedDB in pieces, so a long book is never in memory at once.
 * Signing out deletes it, and so does a day without use.
 */

/** Start this long before the token runs out. A short listen never downloads anything extra. */
export const AHEAD_START_MS = 40 * 60_000;
/** Move the playing chapter to its local copy this long before the token runs out. */
export const SWAP_BEFORE_MS = 2 * 60_000;
export const AHEAD_SECONDS = 4 * 60 * 60;
export const AHEAD_BYTES = 500 * 1024 * 1024;
export const PART_BYTES = 8 * 1024 * 1024;
const KEEP_MS = 24 * 60 * 60_000;
/** 64 kbps, until the playing chapter says otherwise. */
const GUESS_BYTES_PER_SECOND = 8000;

const TYPES: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", m4b: "audio/mp4", aac: "audio/mp4" };

export type AheadFile = { id: string; size: number; name: string };

/** Which files to hold, in the order to fetch them. The playing chapter comes first. */
export function planAhead({
  files,
  index,
  position,
  duration,
  repeat,
  maxSeconds = AHEAD_SECONDS,
  maxBytes = AHEAD_BYTES,
}: {
  files: (AheadFile | null)[];
  index: number;
  position: number;
  duration: number;
  repeat: boolean;
  maxSeconds?: number;
  maxBytes?: number;
}): AheadFile[] {
  const current = files[index];
  if (!current || current.size <= 0 || current.size > maxBytes) return [];
  const rate = duration > 0 ? current.size / duration : GUESS_BYTES_PER_SECOND;
  const plan = [current];
  if (repeat) return plan;
  let bytes = current.size;
  let seconds = Math.max(0, current.size / rate - position);
  for (const next of files.slice(index + 1)) {
    if (seconds >= maxSeconds) break;
    if (!next || next.size <= 0) break;
    if (bytes + next.size > maxBytes) break;
    if (plan.some((file) => file.id === next.id)) continue;
    plan.push(next);
    bytes += next.size;
    seconds += next.size / rate;
  }
  return plan;
}

export function partRanges(size: number, part = PART_BYTES) {
  const ranges: { start: number; end: number }[] = [];
  for (let start = 0; start < size; start += part) ranges.push({ start, end: Math.min(size, start + part) - 1 });
  return ranges;
}

type FileRow = { id: string; size: number; name: string; at: number; done: boolean };

const urls = new Map<string, string>();
let database: Promise<IDBDatabase> | null = null;

function open() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("librarylisten-ahead", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("files", { keyPath: "id" });
      request.result.createObjectStore("parts");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.catch(() => {
    database = null;
  });
  return database;
}

function wait<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saved(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

const partsOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);

async function publish(db: IDBDatabase, row: FileRow) {
  const parts = await wait<(Blob | ArrayBuffer)[]>(db.transaction("parts").objectStore("parts").getAll(partsOf(row.id)));
  const type = TYPES[row.name.split(".").pop()?.toLowerCase() || ""] || "audio/mpeg";
  const blob = new Blob(parts, { type });
  if (blob.size !== row.size) return false;
  if (!urls.has(row.id)) urls.set(row.id, URL.createObjectURL(blob));
  return true;
}

let blobProbe: Promise<boolean> | null = null;

/**
 * A private window in Safari does not keep a Blob, and may not say so. Try a tiny one, in a database
 * of its own. A Blob is better when it works, because it stays on disk instead of in memory.
 */
function keepsBlobs() {
  blobProbe ??= new Promise<boolean>((resolve) => {
    const name = "librarylisten-probe";
    setTimeout(() => resolve(false), 2000);
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("probe");
    request.onerror = () => resolve(false);
    request.onsuccess = async () => {
      const db = request.result;
      try {
        const tx = db.transaction("probe", "readwrite");
        tx.objectStore("probe").put(new Blob(["ok"]), 1);
        await saved(tx);
        const back = await wait<unknown>(db.transaction("probe").objectStore("probe").get(1));
        resolve(back instanceof Blob && (await back.text()) === "ok");
      } catch {
        resolve(false);
      }
      db.close();
      indexedDB.deleteDatabase(name);
    };
  });
  return blobProbe;
}

async function savePart(db: IDBDatabase, row: FileRow, n: number, blob: Blob) {
  const body = (await keepsBlobs()) ? blob : await blob.arrayBuffer();
  const tx = db.transaction(["files", "parts"], "readwrite");
  tx.objectStore("files").put(row);
  tx.objectStore("parts").put(body, [row.id, n]);
  await saved(tx);
}

async function remove(db: IDBDatabase, id: string) {
  const tx = db.transaction(["files", "parts"], "readwrite");
  tx.objectStore("files").delete(id);
  tx.objectStore("parts").delete(partsOf(id));
  await saved(tx);
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}

/** A `blob:` address once the whole file is on the device. */
export function localUrl(id: string | undefined) {
  return id ? urls.get(id) : undefined;
}

/** Page load: pick up what is still held, and delete what nobody used for a day. */
export async function openAhead(now = Date.now()) {
  try {
    const db = await open();
    const rows = await wait<FileRow[]>(db.transaction("files").objectStore("files").getAll());
    for (const row of rows) {
      if (now - row.at > KEEP_MS || (row.done && !(await publish(db, row)))) await remove(db, row.id);
    }
  } catch {
    /* Without storage the site still streams. */
  }
}

let epoch = 0;

export async function clearAhead() {
  epoch += 1;
  try {
    const db = await open();
    const tx = db.transaction(["files", "parts"], "readwrite");
    tx.objectStore("files").clear();
    tx.objectStore("parts").clear();
    await saved(tx);
  } catch {
    /* nothing was stored */
  }
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
}

let running = false;

/**
 * Fetch the planned files and drop the rest. Stops quietly when the token, the network, or the
 * disk gives out. A later call carries on from the pieces already saved.
 */
export async function holdAhead(plan: AheadFile[], fetchPart: (id: string, start: number, end: number) => Promise<Blob>) {
  if (running || !plan.length) return;
  running = true;
  const started = epoch;
  try {
    const db = await open();
    const rows = await wait<FileRow[]>(db.transaction("files").objectStore("files").getAll());
    for (const row of rows) {
      if (!plan.some((file) => file.id === row.id && file.size === row.size)) await remove(db, row.id);
    }
    for (const file of plan) {
      if (urls.has(file.id)) continue;
      const row: FileRow = { id: file.id, size: file.size, name: file.name, at: Date.now(), done: false };
      const have = new Set(
        (await wait<IDBValidKey[]>(db.transaction("parts").objectStore("parts").getAllKeys(partsOf(file.id)))).map(
          (key) => (key as [string, number])[1],
        ),
      );
      for (const [n, range] of partRanges(file.size).entries()) {
        if (have.has(n)) continue;
        const blob = await fetchPart(file.id, range.start, range.end);
        if (epoch !== started) return;
        if (blob.size !== range.end - range.start + 1) throw new Error("short part");
        await savePart(db, row, n, blob);
      }
      if (epoch !== started) return;
      if (!(await publish(db, row))) {
        await remove(db, file.id);
        continue;
      }
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put({ ...row, done: true, at: Date.now() });
      await saved(tx);
    }
  } catch (err) {
    /* Tried again while playback goes on. */
    console.warn("Could not store the next chapters.", err);
  } finally {
    running = false;
  }
}
