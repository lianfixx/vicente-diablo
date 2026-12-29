/*
 * Vicente Diablo · el telón entre la portada y /contrataciones/: dos hojas de papel se cierran, cambia la página y se abren.
 * Va en el <head> sin `defer` para que la página nueva aparezca ya con el telón cerrado. Los estilos están en sitio.css («Telón»).
 * Con movimiento reducido, sin JavaScript o al abrir en otra pestaña, es un enlace como cualquiera.
 */
(function () {
  "use strict";
  const raiz = document.documentElement, LLAVE = "vd-telon", CIERRA = 440, ABRE = 900;
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  /** 1 la portada en cualquier idioma, 2 la página de contrataciones, 0 lo demás. */
  const lado = (ruta) => (ruta === "/contrataciones/" ? 2 : /^\/((es|en|nl|fr)\/)?$/.test(ruta) ? 1 : 0);
  const poner = (clase) => { raiz.classList.remove("telon-cierra", "telon-cerrado", "telon-abre"); if (clase) raiz.classList.add(clase); };
  let yendo = 0;

  /* ---------- Llegar ---------- */
  let viene = false;
  try { viene = Math.abs(Date.now() - Number(sessionStorage.getItem(LLAVE))) < 10000; sessionStorage.removeItem(LLAVE); } catch { /* sin almacenamiento */ }
  if (viene && !quieto.matches) {
    poner("telon-cerrado");
    let abierto = false;
    const abrir = () => {
      if (abierto) return;
      abierto = true;
      requestAnimationFrame(() => requestAnimationFrame(() => { poner("telon-abre"); setTimeout(() => { if (!yendo) poner(""); }, ABRE); }));
    };
    // Se abre cuando la foto de arriba ya se puede ver, y nunca espera más de un segundo.
    addEventListener("DOMContentLoaded", () => {
      const foto = document.querySelector("[fetchpriority='high']");
      (foto?.decode ? foto.decode().catch(() => {}) : Promise.resolve()).then(abrir);
    });
    setTimeout(abrir, 1000);
  }

  /* ---------- Salir ---------- */
  const destino = (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin) return null;
    const [aqui, alla] = [lado(location.pathname), lado(a.pathname)];
    return alla && aqui !== alla && (aqui === 2 || alla === 2) ? a : null;
  };
  // Acercarse al enlace ya pide la página: cuando el telón termina de cerrarse, está lista.
  const pedidas = new Set();
  const pedir = (e) => {
    const a = destino(e), ruta = a && a.pathname;
    if (!ruta || pedidas.has(ruta)) return;
    pedidas.add(ruta);
    document.head.append(Object.assign(document.createElement("link"), { rel: "prefetch", href: ruta }));
  };
  ["pointerover", "touchstart", "focusin"].forEach((x) => document.addEventListener(x, pedir, { passive: true }));

  document.addEventListener("click", (e) => {
    const a = destino(e);
    if (!a || yendo || quieto.matches || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    poner("telon-cierra");
    yendo = setTimeout(() => {
      try { sessionStorage.setItem(LLAVE, String(Date.now())); } catch { /* sin almacenamiento llega sin telón */ }
      location.assign(a.href);
      yendo = setTimeout(() => { yendo = 0; poner(""); }, 8000); // si la red se cae, la página no se queda tapada
    }, CIERRA);
  });
  // Volver con «Atrás» devuelve la página como se quedó: con el telón cerrado.
  addEventListener("pageshow", (e) => { if (e.persisted) { clearTimeout(yendo); yendo = 0; poner(""); } });
})();
