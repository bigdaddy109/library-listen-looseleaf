/**
 * Serves the production build next to a stand-in for Google sign-in and Drive.
 * Only the two Google addresses in the built files are changed.
 */
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 4175;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const BASE = "/library-listen-looseleaf/";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".webmanifest": "application/manifest+json",
};

/** The demo file is 90 seconds at 8 kbps. Its tag and first frame carry that length, so start after them. */
async function chapterAudio(seconds) {
  const raw = await readFile(path.join(root, "public/demo/silence.mp3"));
  const tag = raw.toString("latin1", 0, 3) === "ID3" ? 10 + ((raw[6] << 21) | (raw[7] << 14) | (raw[8] << 7) | raw[9]) : 0;
  const isFrame = (at) => raw[at] === 0xff && (raw[at + 1] & 0xe0) === 0xe0;
  const next = (at) => [26, 27].map((size) => at + size).find(isFrame);
  let start = tag + 200;
  while (!(isFrame(start) && next(start) && next(next(start)))) start += 1;
  return raw.subarray(start, start + seconds * 1000);
}

const audio = await chapterAudio(25);
const folder = (id, name) => ({ id, name, mimeType: "application/vnd.google-apps.folder" });
const mp3 = (id, name) => ({ id, name, mimeType: "audio/mpeg", size: String(audio.length) });
const TREE = { library: [] };
const SHELF = [
  ["上學不容易-Middle-School", ["Middle School 01 - First Day", "Middle School 02 - Get Me Out"], ["01 - First Bell.mp3", "02 - The Cafeteria.mp3", "03 - Detention.mp3"]],
  ["手斧男孩-Hatchet", ["Hatchet", "The River"], ["01 - The Lake.mp3", "02 - The Crash.mp3", "03 - The Shelter.mp3", "04 - Fire.mp3", "05 - The Moose.mp3"]],
  ["Immune", ["Immune-Part01", "Immune-Part02"], ["Part01.mp3"]],
  ["門羅-What-If", ["What If", "How To"], ["01 - Global Windstorm.mp3", "02 - Relativistic Baseball.mp3"]],
];
SHELF.forEach(([series, books, chapters], a) => {
  TREE.library.push(folder(`s${a}`, series));
  TREE[`s${a}`] = [folder(`l${a}`, "listen")];
  TREE[`l${a}`] = books.map((name, b) => folder(`b${a}-${b}`, name));
  books.forEach((_, b) => (TREE[`b${a}-${b}`] = chapters.map((name, c) => mp3(`f${a}-${b}-${c}`, name))));
});

let google;
function reset() {
  google = { signedIn: false, expiresIn: 3600, tokens: new Set(), count: 0, asked: [], media: [] };
}
reset();

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-store", ...headers });
  res.end(body);
}
const json = (res, status, body) => send(res, status, JSON.stringify(body), { "Content-Type": "application/json" });

function auth(url, res) {
  const prompt = url.searchParams.get("prompt");
  google.asked.push({ prompt, hint: url.searchParams.get("login_hint") });
  if (prompt !== "none") google.signedIn = true;
  const answer = new URLSearchParams({ state: url.searchParams.get("state") || "" });
  if (google.signedIn) {
    const token = `secret-${++google.count}`;
    google.tokens.add(token);
    answer.set("access_token", token);
    answer.set("token_type", "Bearer");
    answer.set("expires_in", String(google.expiresIn));
  } else answer.set("error", "interaction_required");
  send(res, 302, "", { Location: `${url.searchParams.get("redirect_uri")}#${answer}` });
}

function drive(url, req, res) {
  const token = String(req.headers.authorization || "").replace("Bearer ", "");
  const media = url.searchParams.get("alt") === "media";
  const ok = google.tokens.has(token);
  if (media) google.media.push({ id: url.pathname.split("/").pop(), ok });
  if (!ok) return json(res, 401, { error: { code: 401, status: "UNAUTHENTICATED" } });
  if (url.pathname.endsWith("/about")) return json(res, 200, { user: { emailAddress: "reader@example.com" } });
  if (media) {
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
    if (!range) return send(res, 200, audio, { "Content-Type": "audio/mpeg", "Content-Length": audio.length });
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : audio.length - 1, audio.length - 1);
    return send(res, 206, audio.subarray(start, end + 1), {
      "Content-Type": "audio/mpeg",
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${audio.length}`,
    });
  }
  const parent = /'([^']+)' in parents/.exec(url.searchParams.get("q") || "")?.[1];
  return json(res, 200, { files: parent ? (TREE[parent] ?? []) : [{ ...folder("library", "Library"), ownedByMe: true }] });
}

async function control(req, res) {
  let body = "";
  for await (const chunk of req) body += chunk;
  const want = body ? JSON.parse(body) : {};
  if (want.reset) reset();
  if ("signedIn" in want) google.signedIn = want.signedIn;
  if ("expiresIn" in want) google.expiresIn = want.expiresIn;
  if (want.endTokens) google.tokens.clear();
  json(res, 200, { asked: google.asked, media: google.media });
}

async function site(url, res) {
  const name = url.pathname.slice(BASE.length) || "index.html";
  const file = path.join(dist, path.normalize(name));
  if (!file.startsWith(dist)) return send(res, 404, "");
  try {
    let body = await readFile(file);
    if (file.endsWith(".js")) {
      body = body
        .toString("utf8")
        .replaceAll("https://www.googleapis.com/drive/v3", `${ORIGIN}/fake/drive`)
        .replaceAll("https://accounts.google.com/o/oauth2/v2/auth", `${ORIGIN}/fake/auth`);
    }
    send(res, 200, body, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  } catch {
    send(res, 404, "");
  }
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, ORIGIN);
    if (url.pathname === "/fake/control") return void control(req, res);
    if (url.pathname === "/fake/auth") return auth(url, res);
    if (url.pathname.startsWith("/fake/drive/")) return drive(url, req, res);
    if (url.pathname.startsWith(BASE)) return void site(url, res);
    return send(res, 404, "");
  })
  .listen(PORT, "127.0.0.1");
