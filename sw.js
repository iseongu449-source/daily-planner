// 인터넷이 없어도 열리게 앱 파일을 담아 둔다. 인터넷이 있으면 항상 새 파일을 쓴다. build-web.js 가 만든다.
const NAME = "planner-36ba8b1e6ec1", FILES = ["./","index.html","manifest.webmanifest","style.css","check.svg","icon-192.png","icon-512.png","lib.js","planner.js","extra.js","study.js","fx.js","app.js","ypt.js","drive-api.js","web.js","sync.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("planner-") && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).catch(() => caches.match(e.request, { ignoreSearch: true })).then(r => r || Response.error()));
});
