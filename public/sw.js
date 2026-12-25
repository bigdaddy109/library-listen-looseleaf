/* Proxies Drive file bytes so <audio> and <img> can play without an Authorization header. */
let token = "";

const ASK = "librarylisten-token-please";
const DENIED = "librarylisten-token-denied";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "librarylisten-token") token = String(event.data.token || "");
});

const MIME = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  m4b: "audio/mp4",
  aac: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const marker = "/drive-media/";
  const at = url.pathname.indexOf(marker);
  if (at < 0) return;
  event.respondWith(proxy(url, event.request, event.clientId));
});

/** The browser may stop this worker at any time, and the token goes with it. The page still has it. */
async function askPage(clientId) {
  const asking = clientId ? await self.clients.get(clientId) : null;
  const pages = asking ? [asking] : await self.clients.matchAll({ type: "window" });
  for (const page of pages) {
    const answer = await new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(""), 3000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        resolve(String(event.data || ""));
      };
      page.postMessage({ type: ASK }, [channel.port2]);
    });
    if (answer) return answer;
  }
  return "";
}

async function tellPages(message) {
  for (const page of await self.clients.matchAll({ type: "window" })) page.postMessage(message);
}

async function proxy(url, request, clientId) {
  if (!token) token = await askPage(clientId);
  if (!token) return new Response("signed out", { status: 401 });
  const marker = "/drive-media/";
  const at = url.pathname.indexOf(marker);
  const raw = url.pathname.slice(at + marker.length).split("/")[0];
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {
    id = raw;
  }
  const name = url.searchParams.get("name") || "";
  const range = request.headers.get("Range");
  const load = (using) => {
    const headers = new Headers();
    headers.set("Authorization", `Bearer ${using}`);
    if (range) headers.set("Range", range);
    return fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`,
      { headers, mode: "cors", credentials: "omit", cache: "no-store", redirect: "follow" },
    );
  };
  let used = token;
  let upstream = await load(used);
  if (upstream.status === 401) {
    if (token === used) token = "";
    await tellPages({ type: DENIED, token: used });
    const newer = token || (await askPage(clientId));
    if (newer && newer !== used) {
      token = newer;
      used = newer;
      upstream = await load(used);
    }
  }
  if (upstream.type === "opaque" || !upstream.status) {
    return new Response("Drive media response was opaque", {
      status: 502,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
    });
  }
  const out = new Headers();
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(key);
    if (value) out.set(key, value);
  }
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (MIME[ext]) out.set("content-type", MIME[ext]);
  const total = Number(url.searchParams.get("size")) || 0;
  if (upstream.status === 206 && total && !out.has("content-range")) {
    const match = /bytes=(\d+)-(\d*)/i.exec(request.headers.get("Range") || "");
    const start = match ? Number(match[1]) : 0;
    const length = Number(out.get("content-length")) || 0;
    const end = match && match[2] ? Number(match[2]) : start + Math.max(length, 1) - 1;
    out.set("content-range", `bytes ${start}-${end}/${total}`);
  }
  out.set("accept-ranges", "bytes");
  out.set("cache-control", "no-store");
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}
