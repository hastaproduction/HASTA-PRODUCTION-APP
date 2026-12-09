importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyAuciV82FMNcS8eaTmKoRhW6MaZhbuSeCQ",
  authDomain: "hasta-production-fe12d.firebaseapp.com",
  projectId: "hasta-production-fe12d",
  storageBucket: "hasta-production-fe12d.firebasestorage.app",
  messagingSenderId: "157338257092",
  appId: "1:157338257092:web:ea5f605428fa74a5b1ab91"
});

const firebaseMessaging = firebase.messaging();
firebaseMessaging.onBackgroundMessage(payload => {
  const title = payload.notification?.title || "HASTA PRODUCTION";
  const options = {
    body: payload.notification?.body || "Une mise à jour de votre commande est disponible.",
    icon: "https://hastaproduction.github.io/Hasta-pro/images/logo.png",
    badge: "https://hastaproduction.github.io/Hasta-pro/images/logo.png",
    data: { url: "./#espace-client" }
  };
  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "./#espace-client", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) return client.focus();
    }
    return self.clients.openWindow(target);
  }));
});

const CACHE_NAME = "hasta-production-app-v5";
const APP_SHELL = ["./", "./index.html", "./confidentialite.html", "./manifest.webmanifest"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Always try the network first for the page and its code/styles.
  // This prevents installed copies from keeping an old design.
  const isAppFile =
    event.request.mode === "navigate" ||
    [".html", ".css", ".js", ".webmanifest"].some(ext => url.pathname.endsWith(ext));

  if (isAppFile) {
    event.respondWith(
      fetch(event.request, { cache: "no-store" })
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request).then(cached =>
          cached || caches.match("./index.html")
        ))
    );
    return;
  }

  // Other same-origin files use the cache first, then refresh it.
  event.respondWith(
    caches.match(event.request).then(cached => {
      const fresh = fetch(event.request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
