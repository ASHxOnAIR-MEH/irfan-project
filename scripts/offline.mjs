import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.cwd(), "out");

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else {
      const rel = "/" + path.relative(outDir, full).replace(/\\/g, "/");
      if (rel !== "/sw.js" && !rel.endsWith(".map")) {
        results.push(rel);
      }
    }
  }
  return results;
}

if (!fs.existsSync(outDir)) {
  throw new Error(`Expected static export folder at ${outDir}`);
}

const assets = Array.from(new Set(["/", ...walk(outDir)])).sort();
const cacheName = `ambient-pendant-offline-v${Date.now()}`;

const swSource = `const CACHE_NAME = ${JSON.stringify(cacheName)};
const ASSETS = ${JSON.stringify(assets, null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      caches.match("/index.html").then((cached) =>
        cached || fetch(req).catch(() => caches.match("/"))
      )
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      if (url.pathname === "/favicon.ico") {
        return caches.match("/icon-192.png");
      }
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
`;

fs.writeFileSync(path.join(outDir, "sw.js"), swSource, "utf8");
console.log(`Prepared offline service worker (sw.js) with ${assets.length} precached assets.`);
