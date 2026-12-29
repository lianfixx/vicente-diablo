/* Vicente Diablo · avisos del panel. Muestra los que manda el sitio y, al tocarlos, abre el panel donde toca. No guarda nada ni interviene la navegación. */
"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let aviso = {};
  try { aviso = e.data.json(); } catch { /* llegó vacío: aun así hay que mostrar algo, o el navegador quita el permiso */ }
  const ruta = /^#[\w/-]*$/.test(aviso.ruta) ? aviso.ruta : "#hoy";
  e.waitUntil(self.registration.showNotification(aviso.titulo || "Vicente Diablo", { body: aviso.texto || "Hay algo nuevo en el panel.", icon: "/panel/icono-192.png", badge: "/panel/insignia.png", lang: "es-MX", data: { ruta } }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { ruta } = e.notification.data;
  e.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const panel = abiertas.find((c) => new URL(c.url).pathname.startsWith("/panel/"));
    if (!panel) return self.clients.openWindow(`/panel/${ruta}`);
    await panel.focus();
    panel.postMessage({ ruta });
  })());
});

/* El navegador cambió la dirección a la que se mandan los avisos: se registra la nueva para que no dejen de llegar. */
self.addEventListener("pushsubscriptionchange", (e) => e.waitUntil((async () => {
  const nueva = e.newSubscription || (e.oldSubscription && await self.registration.pushManager.subscribe(e.oldSubscription.options));
  if (!nueva) return;
  const { endpoint, keys } = nueva.toJSON();
  await fetch("/api/panel/avisos", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth }) });
})()));
