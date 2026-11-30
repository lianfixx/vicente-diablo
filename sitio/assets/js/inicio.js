/*
 * Vicente Diablo · portada
 * 1) Película de apertura y 2) historia en tres capítulos: animaciones ligadas al desplazamiento,
 *    solo en pantallas grandes (mismas reglas y fórmulas que el sitio publicado).
 * 3) Reproductor: lista de canciones desde config.js; Spotify se carga solo cuando la persona
 *    pulsa reproducir (o si ya lo aceptó antes), a través de /spotify-player/.
 */
(() => {
  "use strict";
  const { t } = window.VD;
  const Z = (x) => Math.max(0, Math.min(1, x));
  const movimientoReducido = matchMedia("(prefers-reduced-motion: reduce)");

  /* ¿Pantalla para la versión quieta? Igual que el sitio publicado. */
  function quieta() {
    if (movimientoReducido.matches) return true;
    const estilo = getComputedStyle(document.documentElement);
    const cabecera = parseFloat(estilo.getPropertyValue("--header")) || 0;
    return innerWidth <= 1100 || innerHeight - cabecera < 740 || parseFloat(estilo.fontSize) > 21;
  }

  /* Avance 0→1 de una sección fijada: del borde superior al final de la sección. */
  function avance(seccion) {
    const r = seccion.getBoundingClientRect();
    const recorrido = seccion.offsetHeight - innerHeight;
    return recorrido > 0 ? Z(-r.top / recorrido) : 0;
  }

  const pelicula = document.querySelector(".film-hero");
  const historia = document.querySelector(".story-film");
  const piezas = pelicula && {
    costa: pelicula.querySelector(".film-coast"),
    titulo: pelicula.querySelector(".film-title"),
    retrato: pelicula.querySelector(".film-portrait"),
    mascota: pelicula.querySelector(".film-mascot"),
    lema: pelicula.querySelector(".film-slogan"),
  };
  const escenas = historia ? [...historia.querySelectorAll(".story-scene")] : [];
  const controles = historia && historia.querySelector(".story-controls");
  let modoQuieto = true;
  let pendiente = false;

  function pintarPelicula() {
    const i = avance(pelicula);
    const a = 1 - Z(i / 0.29);
    Object.assign(piezas.costa.style, { opacity: Z(i / 0.34), transform: `scale(${1.15 - i * 0.12})` });
    Object.assign(piezas.titulo.style, { opacity: a, transform: `translateY(${-i * 140}px)` });
    Object.assign(piezas.retrato.style, {
      opacity: 1 - Z((i - 0.18) / 0.23),
      transform: `translateX(${-Z(i / 0.65) * 80}%) scale(${1 + i * 0.45}) rotateY(${-i * 36}deg)`,
    });
    Object.assign(piezas.mascota.style, { opacity: a, transform: `translateY(${-i * 140}px) rotate(${-8 + i * 16}deg)` });
    Object.assign(piezas.lema.style, {
      opacity: Z((i - 0.27) / 0.18) * (1 - Z((i - 0.83) / 0.17)),
      transform: `translateY(${70 - Z((i - 0.27) / 0.32) * 70}px)`,
    });
  }

  function pintarHistoria() {
    const a = 0.06 + avance(historia) * 0.86;
    const activa = Math.min(2, Math.floor(a * 3));
    escenas.forEach((escena, indice) => {
      const s = a * 3 - indice;
      const opacidad = Z((s + 0.18) / 0.18) * (indice === 2 ? 1 : 1 - Z((s - 0.92) / 0.18));
      const x = (1 - Z(s / 0.3)) * 14 - Z((s - 0.72) / 0.28) * 18;
      const giro = 12 * (1 - Z(s / 0.3)) - Z((s - 0.72) / 0.28) * 16;
      Object.assign(escena.style, { opacity: opacidad, transform: `translateX(${x}%) rotateY(${giro}deg)` });
      escena.querySelector("figure").style.transform = `scale(${1.1 - Z(s) * 0.1})`;
      const visible = indice === activa;
      escena.inert = !visible;
      escena.setAttribute("aria-hidden", String(!visible));
    });
    if (controles) controles.querySelectorAll("button").forEach((b, n) => b.setAttribute("aria-pressed", String(n === activa)));
  }

  function pintar() {
    pendiente = false;
    if (modoQuieto) return;
    if (pelicula) pintarPelicula();
    if (historia) pintarHistoria();
  }

  function limpiar() {
    const elementos = [];
    if (piezas) elementos.push(...Object.values(piezas));
    escenas.forEach((e) => { elementos.push(e, e.querySelector("figure")); e.inert = false; e.setAttribute("aria-hidden", "false"); });
    elementos.forEach((el) => el && el.removeAttribute("style"));
  }

  function evaluarModo() {
    const nuevo = quieta();
    if (nuevo === modoQuieto) return pintar();
    modoQuieto = nuevo;
    [pelicula, historia].forEach((s) => s && s.classList.toggle("quiet-motion", modoQuieto));
    if (controles) controles.hidden = modoQuieto;
    if (modoQuieto) limpiar(); else pintar();
  }

  if (controles) {
    controles.querySelectorAll("button").forEach((boton, n) => boton.addEventListener("click", () => {
      const r = historia.getBoundingClientRect();
      const destino = scrollY + r.top + (historia.offsetHeight - innerHeight) * ((n / 3 + 0.15 - 0.06) / 0.86);
      scrollTo({ top: destino, behavior: movimientoReducido.matches ? "instant" : "smooth" });
    }));
  }
  addEventListener("scroll", () => { if (!pendiente) { pendiente = true; requestAnimationFrame(pintar); } }, { passive: true });
  addEventListener("resize", evaluarModo);
  movimientoReducido.addEventListener("change", evaluarModo);
  new MutationObserver(evaluarModo).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  evaluarModo();

  /* ---------- Reproductor ---------- */
  const sala = document.querySelector("[data-reproductor]");
  if (!sala) return;
  const musica = (window.VD.config.musica) || { recientes: [], propias: [] };
  const portada = sala.querySelector(".record-art");
  const portadaImg = portada.querySelector("img");
  const pie = sala.querySelector(".record-caption");
  const lista = sala.querySelector(".release-list");
  const filtros = [...sala.querySelectorAll(".music-filters button")];
  const superficie = sala.querySelector(".spotify-surface");
  const estado = superficie.querySelector(".spotify-surface-footer [role=status]");
  const abrir = superficie.querySelector(".spotify-surface-footer a");
  const reposo = superficie.querySelector(".player-idle");
  const CONSENTIMIENTO = "vd-spotify-consent";

  let filtro = "recientes";
  let actual = (musica.recientes[0] || musica.propias[0]);
  let conectado = false;
  let fase = "idle"; /* idle · loading · ready · error */
  let sonando = false;
  let cargando = false;
  let listo = false;
  let enCola = null;
  let marco = null;
  let montaje = null;
  let espera = 0;
  const uri = (c) => "spotify:" + c.spotify.replace("/", ":");

  function pintarPortada() {
    const quietud = movimientoReducido.matches;
    portada.style.transform = quietud ? "none" : filtro === "propias" ? "rotate(-3deg) rotateY(-7deg)" : "rotate(2deg) rotateY(5deg)";
    portadaImg.src = actual.imagen;
    portadaImg.alt = `${t("Portada de")} ${actual.titulo}`;
    pie.querySelector("strong").textContent = actual.titulo;
    pie.querySelector("span").textContent = `${actual.anio} / VICENTE DIABLO`;
  }

  function pintarLista() {
    const canciones = musica[filtro] || [];
    lista.replaceChildren(...canciones.map((c) => {
      const elegida = c.spotify === actual.spotify;
      const b = document.createElement("button");
      b.setAttribute("aria-pressed", String(elegida));
      b.setAttribute("aria-label", `${elegida && sonando ? t("Pausar") : t("Reproducir")} ${c.titulo} · Vicente Diablo`);
      b.innerHTML = '<img class="track-thumbnail" alt="" width="40" height="40" loading="lazy"><span><strong></strong><small></small></span><span class="track-play" aria-hidden="true"></span>';
      b.querySelector("img").src = c.imagen;
      b.querySelector("strong").textContent = c.titulo;
      b.querySelector("small").textContent = `Vicente Diablo · ${c.anio}`;
      b.querySelector(".track-play").textContent = elegida && sonando ? "Ⅱ" : "▶";
      b.addEventListener("click", () => tocar(c));
      return b;
    }));
    filtros.forEach((f) => f.setAttribute("aria-pressed", String(f.dataset.filtro === filtro)));
  }

  function pintarEstado() {
    reposo.hidden = conectado;
    abrir.href = "https://open.spotify.com/" + actual.spotify;
    estado.textContent = !conectado ? t("Canciones originales de Vicente")
      : cargando ? t("Cargando audio…")
      : sonando ? t("Sonando ahora")
      : fase === "ready" ? t("Pulsa ▶ en Spotify para escuchar") : "Spotify";
    superficie.querySelector(".player-loading").hidden = !(conectado && fase === "loading");
    superficie.querySelector(".spotify-error").hidden = !(conectado && fase === "error");
    superficie.querySelector(".spotify-disconnect").hidden = !conectado;
  }

  function pintarTodo() { pintarPortada(); pintarLista(); pintarEstado(); }

  function conectar(reproducir) {
    conectado = true;
    listo = false;
    fase = "loading";
    clearTimeout(espera);
    espera = setTimeout(() => { fase = "error"; pintarEstado(); }, 15000);
    montaje = document.createElement("div");
    montaje.className = "spotify-mount";
    marco = document.createElement("iframe");
    marco.src = "/spotify-player/?uri=" + encodeURIComponent(uri(actual)) + (reproducir ? "&play=1" : "");
    marco.title = "Spotify · Vicente Diablo";
    marco.width = "100%";
    marco.height = "152";
    marco.loading = "eager";
    marco.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    marco.referrerPolicy = "strict-origin-when-cross-origin";
    montaje.append(marco);
    superficie.querySelector(".spotify-surface-footer").before(montaje);
    pintarEstado();
  }

  function desconectar() {
    clearTimeout(espera);
    if (montaje) montaje.remove();
    marco = montaje = enCola = null;
    conectado = sonando = cargando = listo = false;
    fase = "idle";
    try { localStorage.removeItem(CONSENTIMIENTO); } catch { /* sin almacenamiento */ }
    pintarTodo();
  }

  function enviar(mensaje) { marco.contentWindow.postMessage({ source: "vd-site", ...mensaje }, location.origin); }

  function tocar(cancion) {
    const misma = cancion.spotify === actual.spotify;
    actual = cancion;
    if (conectado && marco) {
      if (!misma) { sonando = false; cargando = true; }
      const orden = { type: misma ? "toggle" : "load", uri: uri(cancion) };
      if (listo) enviar(orden); else enCola = orden;
    } else {
      window.VD.guardar(CONSENTIMIENTO, "yes");
      conectar(true);
    }
    pintarTodo();
  }

  addEventListener("message", (e) => {
    if (!marco || e.source !== marco.contentWindow || e.origin !== location.origin || !e.data || e.data.source !== "vd-spotify") return;
    const d = e.data;
    if (d.type === "ready") { listo = true; if (enCola) { enviar(enCola); enCola = null; } }
    if (["ready", "playing", "update"].includes(d.type)) { clearTimeout(espera); fase = "ready"; }
    if (d.type === "error") fase = "error";
    if (d.type === "playing") { sonando = true; cargando = false; }
    if (d.type === "update") { sonando = d.paused === false; cargando = d.buffering === true; }
    pintarLista();
    pintarEstado();
  });

  filtros.forEach((f) => f.addEventListener("click", () => { filtro = f.dataset.filtro; pintarPortada(); pintarLista(); }));
  reposo.querySelector("button").addEventListener("click", () => tocar(actual));
  superficie.querySelector(".spotify-disconnect").addEventListener("click", desconectar);
  superficie.querySelector(".spotify-error button").addEventListener("click", () => {
    if (montaje) montaje.remove();
    conectar(true);
  });
  document.addEventListener("vd:idioma", pintarTodo);

  if (window.VD.leer(CONSENTIMIENTO) === "yes" && "IntersectionObserver" in window) {
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) { observador.disconnect(); if (!conectado) conectar(false); }
    }, { rootMargin: "800px" });
    observador.observe(sala);
  }
  pintarTodo();
})();
