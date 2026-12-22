/*
 * Vicente Diablo · comportamiento del sitio (sin dependencias).
 * Idioma, reserva con calendario y pago (Stripe Checkout vía /api/reservar), música con Spotify
 * bajo consentimiento, propinas (/api/propina) y datos de contacto.
 */
(() => {
  "use strict";
  const TEXTOS = window.VD_TEXTOS || {};
  const DATOS = window.VD_DATOS || {};
  const IDIOMAS = ["es", "en", "nl", "fr"];
  const LOCALES = { es: "es-MX", en: "en-GB", nl: "nl-NL", fr: "fr-FR" };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

  const inicial = () => {
    const guardado = leer("vd-idioma");
    if (IDIOMAS.includes(guardado)) return guardado;
    const nav = (navigator.language || "es").slice(0, 2);
    return IDIOMAS.includes(nav) ? nav : "es";
  };
  let idioma = inicial();
  const t = (clave, vars = {}) => {
    const texto = (TEXTOS[idioma] && TEXTOS[idioma][clave]) ?? TEXTOS.es?.[clave] ?? clave;
    return texto.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
  };
  const dinero = (centavos, moneda) => new Intl.NumberFormat(LOCALES[idioma], {
    style: "currency", currency: moneda.toUpperCase(), currencyDisplay: "narrowSymbol", minimumFractionDigits: centavos % 100 ? 2 : 0,
  }).format(centavos / 100) + (moneda === "mxn" ? " MXN" : "");
  const fechaLarga = (iso) => new Intl.DateTimeFormat(LOCALES[idioma], { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00`));

  function traducir() {
    document.documentElement.lang = idioma === "es" ? "es-MX" : idioma;
    $$("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
    $$("[data-t-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.tAria)));
    $$("[data-t-alt]").forEach((el) => el.setAttribute("alt", t(el.dataset.tAlt)));
    $$("[data-t-ph]").forEach((el) => el.setAttribute("placeholder", t(el.dataset.tPh)));
    const selector = $("#idioma");
    if (selector) selector.value = idioma;
  }

  /* ---------- Datos de contacto ---------- */
  function contacto() {
    const r = DATOS.responsable || {};
    $$("[data-responsable]").forEach((el) => {
      const v = r[el.dataset.responsable];
      if (!v) { el.hidden = true; return; }
      if (el.dataset.responsable === "correo") { el.innerHTML = ""; const a = document.createElement("a"); a.className = "enlace"; a.href = `mailto:${v}`; a.textContent = v; el.append(a); }
      else el.textContent = v;
    });
    if (DATOS.whatsapp) $$("[data-whatsapp]").forEach((a) => {
      const texto = a.dataset.whatsappTexto;
      a.href = `https://wa.me/${DATOS.whatsapp}${texto ? `?text=${encodeURIComponent(t(texto))}` : ""}`;
    });
    const anio = $("[data-anio]"); if (anio) anio.textContent = new Date().getFullYear();
  }

  /* ---------- Reserva ---------- */
  const reserva = { catalogo: null, region: null, paquete: null, fecha: "", mes: null, enviando: false, listo: false };
  const PREFERIDA = { es: "costa", en: "costa", nl: "europa", fr: "europa" };

  async function cargarCatalogo() {
    try {
      const r = await fetch("/api/catalogo", { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error();
      reserva.catalogo = await r.json();
    } catch {
      reserva.catalogo = null;
    }
    reserva.listo = true;
    abrirSecciones();
    if (!reserva.catalogo?.reservas) { pintarIntro(); return; }
    const c = reserva.catalogo;
    reserva.region = c.regiones.find((r) => r.id === PREFERIDA[idioma]) || c.regiones[0];
    reserva.mes = c.desde.slice(0, 7);
    $("#aviso-prueba").hidden = !c.prueba;
    pintarReserva();
  }

  /* Muestra la reserva y las propinas solo si el servidor las tiene abiertas; si no, WhatsApp. */
  function abrirSecciones() {
    const reservas = Boolean(reserva.catalogo?.reservas);
    const propinas = Boolean(reserva.catalogo?.propinas);
    $("#cotizar").hidden = reservas;
    $("#reserva").hidden = $("#otro").hidden = !reservas;
    $$("[data-solo-reservas]").forEach((el) => { el.hidden = !reservas; });
    $("#donar-cerrado").hidden = propinas;
    $("#propina").hidden = $("#donar-nota").hidden = $("#donar-intro").hidden = !propinas;
  }

  function pintarIntro() {
    const intro = $("#contratar-intro");
    if (!intro || !reserva.listo) return;
    const c = reserva.catalogo?.reservas ? reserva.catalogo : null;
    if (!c) { intro.textContent = t("cotizar.intro"); return; }
    intro.textContent = t("contratar.intro", { anticipo: `${c.anticipo / 100} %`, dias: c.saldoDiasAntes });
    const desde = $("#desde");
    if (desde) {
      const region = c.regiones.find((r) => r.id === PREFERIDA[idioma]) || c.regiones[0];
      const minimo = Math.min(...region.paquetes.map((p) => p.precio));
      desde.textContent = t("hero.desde", { precio: dinero(minimo, region.moneda) });
      desde.hidden = false;
    }
  }

  function pintarReserva() {
    const c = reserva.catalogo;
    pintarIntro();
    if (!c) return;
    const regiones = $("#regiones");
    regiones.replaceChildren(...c.regiones.map((r) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(r.id === reserva.region.id));
      b.textContent = t(`region.${r.id}`);
      b.addEventListener("click", () => { reserva.region = r; reserva.paquete = null; pintarReserva(); });
      return b;
    }));
    const paquetes = $("#paquetes");
    paquetes.setAttribute("aria-label", t(`region.${reserva.region.id}`));
    paquetes.replaceChildren(...reserva.region.paquetes.map((p) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "paquete"; b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(reserva.paquete?.id === p.id));
      const musicos = p.musicos === 1 ? t("musicos.1") : t("musicos.n", { n: p.musicos });
      b.innerHTML = '<span class="marca-radio" aria-hidden="true"></span><span><strong></strong><small></small></span><span class="precio"></span>';
      b.querySelector("strong").textContent = t(`formato.${p.formato}`);
      b.querySelector("small").textContent = t("paquete.detalle", { horas: p.horas, musicos });
      b.querySelector(".precio").textContent = dinero(p.precio, reserva.region.moneda);
      b.addEventListener("click", () => { reserva.paquete = p; pintarReserva(); });
      return b;
    }));
    pintarCalendario();
    pintarResumen();
  }

  function pintarCalendario() {
    const c = reserva.catalogo;
    if (!c) return;
    const [a, m] = reserva.mes.split("-").map(Number);
    const primero = new Date(a, m - 1, 1, 12);
    const total = new Date(a, m, 0).getDate();
    const vacios = (primero.getDay() + 6) % 7;
    $("#cal-mes").textContent = new Intl.DateTimeFormat(LOCALES[idioma], { month: "long", year: "numeric" }).format(primero);
    $("#cal-ant").disabled = reserva.mes <= c.desde.slice(0, 7);
    $("#cal-sig").disabled = reserva.mes >= c.hasta.slice(0, 7);
    $("#cal-semana").replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const s = document.createElement("span");
      s.textContent = new Intl.DateTimeFormat(LOCALES[idioma], { weekday: "short" }).format(new Date(2024, 0, 1 + i));
      return s;
    }));
    const ocupadas = new Set(c.ocupadas);
    const celdas = Array.from({ length: vacios }, () => document.createElement("span"));
    for (let d = 1; d <= total; d++) {
      const iso = `${reserva.mes}-${String(d).padStart(2, "0")}`;
      const libre = c.agenda && iso >= c.desde && iso <= c.hasta && !ocupadas.has(iso);
      const b = document.createElement("button");
      b.type = "button"; b.textContent = String(d); b.disabled = !libre;
      b.setAttribute("aria-pressed", String(reserva.fecha === iso));
      b.setAttribute("aria-label", `${fechaLarga(iso)}. ${libre ? t("cal.libre") : t("cal.ocupado")}`);
      b.addEventListener("click", () => { reserva.fecha = iso; pintarCalendario(); pintarResumen(); });
      celdas.push(b);
    }
    $("#cal-dias").replaceChildren(...celdas);
    $("#cal-estado").textContent = !c.agenda ? t("cal.sinagenda") : reserva.fecha ? t("cal.elegida", { fecha: fechaLarga(reserva.fecha) }) : "";
  }

  function moverMes(delta) {
    const [a, m] = reserva.mes.split("-").map(Number);
    const d = new Date(a, m - 1 + delta, 1);
    reserva.mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    pintarCalendario();
  }

  function pintarResumen() {
    const c = reserva.catalogo;
    const listo = c && reserva.paquete && reserva.fecha;
    $("#resumen-vacio").hidden = Boolean(listo);
    $("#resumen-lista").hidden = !listo;
    const boton = $("#pagar");
    if (!listo) { boton.disabled = true; boton.textContent = t("boton.pagar", { monto: "" }).replace(/\s+$/, ""); return; }
    const p = reserva.paquete; const mon = reserva.region.moneda;
    const anticipo = Math.round((p.precio * c.anticipo) / 10000);
    $("#resumen-concepto").textContent = `${t(`formato.${p.formato}`)} · ${t(`region.${reserva.region.id}`)}`;
    $("#resumen-fecha").textContent = fechaLarga(reserva.fecha);
    $("#resumen-total").textContent = dinero(p.precio, mon);
    $("#resumen-hoy").textContent = dinero(anticipo, mon);
    $("#resumen-saldo").textContent = dinero(p.precio - anticipo, mon);
    if (!reserva.enviando) { boton.disabled = false; boton.textContent = t("boton.pagar", { monto: dinero(anticipo, mon) }); }
  }

  function error(id, texto) { const e = $(id); e.textContent = texto || ""; e.hidden = !texto; }

  async function enviarReserva(ev) {
    ev.preventDefault();
    if (reserva.enviando) return;
    const f = ev.target;
    error("#reserva-error", "");
    $$("[aria-invalid]", f).forEach((el) => el.removeAttribute("aria-invalid"));
    const invalidos = ["nombre", "correo", "lugar", "hora"].filter((n) => !f.elements[n].checkValidity());
    if (!f.elements.acepto.checked) invalidos.push("acepto");
    if (invalidos.length) {
      invalidos.forEach((n) => f.elements[n].setAttribute("aria-invalid", "true"));
      f.elements[invalidos[0]].focus();
      return error("#reserva-error", t("error.campos"));
    }
    reserva.enviando = true;
    const boton = $("#pagar");
    boton.disabled = true; boton.setAttribute("aria-busy", "true"); boton.textContent = t("boton.abriendo");
    try {
      const datos = Object.fromEntries(new FormData(f));
      const r = await fetch("/api/reservar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...datos, acepto: true, paquete: reserva.paquete.id, fecha: reserva.fecha, idioma, clave: crypto.randomUUID() }),
      });
      const res = await r.json().catch(() => ({}));
      if (r.ok && res.url) { location.assign(res.url); return; }
      if (res.error === "fecha_ocupada") { reserva.catalogo.ocupadas.push(reserva.fecha); reserva.fecha = ""; pintarCalendario(); throw new Error(t("error.ocupada")); }
      if (res.error === "fecha_fuera") throw new Error(t("error.fuera"));
      if (res.error === "datos") { (res.campos || []).forEach((n) => f.elements[n]?.setAttribute("aria-invalid", "true")); throw new Error(t("error.campos")); }
      throw new Error(t("error.pago"));
    } catch (e) {
      error("#reserva-error", e.message || t("error.pago"));
      reserva.enviando = false; boton.removeAttribute("aria-busy"); pintarResumen();
    }
  }

  /* ---------- Música ---------- */
  let sonando = null;
  function pintarMusica() {
    const lista = $("#canciones");
    if (!lista) return;
    lista.replaceChildren(...(DATOS.canciones || []).map((c) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button"; b.className = "cancion";
      b.setAttribute("aria-pressed", String(sonando === c.spotify));
      b.setAttribute("aria-label", t("musica.escuchar", { titulo: c.titulo }));
      b.innerHTML = '<img alt="" width="52" height="52" loading="lazy"><span><strong></strong><small></small></span><svg class="i" aria-hidden="true"><use href="#i-play"/></svg>';
      b.querySelector("img").src = c.imagen;
      b.querySelector("strong").textContent = c.titulo;
      b.querySelector("small").textContent = `Vicente Diablo · ${c.anio}`;
      b.addEventListener("click", () => reproducir(c));
      li.append(b);
      return li;
    }));
    const enlaces = (id, items) => {
      const ul = $(id);
      ul.replaceChildren(...items.map((x) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.innerHTML = '<span></span><small></small><svg class="i" aria-hidden="true"><use href="#i-externo"/></svg>';
        a.querySelector("span").textContent = x.nombre;
        a.querySelector("small").textContent = x.usuario || "";
        li.append(a); return li;
      }));
    };
    enlaces("#plataformas", DATOS.plataformas || []);
    enlaces("#redes", DATOS.redes || []);
  }

  function reproducir(c) {
    sonando = c.spotify;
    const caja = $("#reproductor");
    const marco = document.createElement("iframe");
    marco.src = `https://open.spotify.com/embed/${c.spotify}?utm_source=generator&theme=0`;
    marco.title = `Spotify · ${c.titulo}`;
    marco.loading = "lazy";
    marco.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    caja.replaceChildren(marco);
    caja.hidden = false;
    pintarMusica();
  }

  /* ---------- Propina ---------- */
  const propina = { importe: 150, enviando: false };
  function pintarPropina() {
    const c = reserva.catalogo?.propina || { moneda: "mxn", minimo: 2000, maximo: 1000000, sugeridos: [7500, 15000, 30000] };
    const caja = $("#importes");
    if (!caja) return;
    caja.setAttribute("aria-label", t("donar.titulo"));
    caja.replaceChildren(...c.sugeridos.map((cent) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "radio");
      const pesos = cent / 100;
      b.setAttribute("aria-checked", String(propina.importe === pesos && !$("#propina").elements.otro.value));
      b.textContent = `$${pesos}`;
      b.addEventListener("click", () => { propina.importe = pesos; $("#propina").elements.otro.value = ""; pintarPropina(); });
      return b;
    }));
    const otro = Number($("#propina").elements.otro.value) || 0;
    const monto = otro || propina.importe;
    const boton = $("#dar");
    if (!propina.enviando) boton.textContent = t("donar.boton", { monto: dinero(monto * 100, c.moneda) });
  }

  async function enviarPropina(ev) {
    ev.preventDefault();
    if (propina.enviando) return;
    const c = reserva.catalogo?.propina || { moneda: "mxn", minimo: 2000, maximo: 1000000 };
    const otro = Number(ev.target.elements.otro.value) || 0;
    const monto = otro || propina.importe;
    error("#propina-error", "");
    if (monto * 100 < c.minimo || monto * 100 > c.maximo) {
      return error("#propina-error", t("donar.error", { min: dinero(c.minimo, c.moneda), max: dinero(c.maximo, c.moneda) }));
    }
    propina.enviando = true;
    const boton = $("#dar");
    boton.disabled = true; boton.setAttribute("aria-busy", "true"); boton.textContent = t("donar.abriendo");
    try {
      const r = await fetch("/api/propina", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ importe: monto, idioma }) });
      const res = await r.json().catch(() => ({}));
      if (r.ok && res.url) { location.assign(res.url); return; }
      throw new Error();
    } catch {
      error("#propina-error", t("error.pago"));
      propina.enviando = false; boton.disabled = false; boton.removeAttribute("aria-busy"); pintarPropina();
    }
  }

  /* ---------- Página de agradecimiento ---------- */
  function gracias() {
    const caja = $("[data-gracias]");
    if (!caja) return;
    const tipo = new URLSearchParams(location.search).get("tipo") === "reserva" ? "reserva" : "propina";
    caja.querySelector("h1").dataset.t = `gracias.${tipo}.t`;
    caja.querySelector("h1 + p").dataset.t = `gracias.${tipo}.p`;
  }

  function todo() { traducir(); contacto(); pintarIntro(); if (reserva.catalogo?.reservas) pintarReserva(); pintarMusica(); pintarPropina(); }

  gracias();
  const selector = $("#idioma");
  if (selector) selector.addEventListener("change", () => { idioma = selector.value; guardar("vd-idioma", idioma); todo(); });
  if ($("#reserva")) {
    $("#reserva").addEventListener("submit", enviarReserva);
    $("#cal-ant").addEventListener("click", () => moverMes(-1));
    $("#cal-sig").addEventListener("click", () => moverMes(1));
    $("#propina").addEventListener("submit", enviarPropina);
    $("#propina").elements.otro.addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); pintarPropina(); });
    cargarCatalogo().then(() => {
      pintarPropina();
      // El alto de la página cambió: conserva el destino de enlaces como /#donar.
      if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    });
  }
  todo();
})();
