// Naina — Version 14. Sirf app ko "install" layak banane ke liye; data hamesha live aata hai.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
