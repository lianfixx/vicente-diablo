/*
 * Vicente Diablo · lo común de las páginas públicas (idioma, moneda, estado), la propina y las gracias. Sin librerías.
 * El HTML ya trae el español; aquí se traduce, se consulta /api/estado y se abre el pago.
 * Las demás piezas de la portada (cielo, música, viaje, contratar) usan lo que se publica en window.VD.
 */
(function () {
  "use strict";
  const T = window.VD_TEXTOS, D = window.VD_DATOS;
  if (!T || !D) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const guardar = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sin almacenamiento */ } };
  const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const LOCAL = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };
  /** Cada quien ve primero su moneda. */
  const MONEDA = { es: "mxn", en: "usd", nl: "eur", fr: "eur" };
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const raiz = document.documentElement, pintores = [];
  const consulta = new URLSearchParams(location.search);

  /* ---------- Idioma y moneda ---------- */
  // La portada en cada idioma tiene su dirección (/es/, /en/, /nl/, /fr/); en «/» se elige por la persona.
  const esPortada = Boolean($("#propina")), enRuta = location.pathname.match(/^\/(es|en|nl|fr)\/$/)?.[1];
  const delEnlace = [consulta.get("idioma"), enRuta].find((l) => LOCAL[l]);
  const pedido = delEnlace || [leer("vd-idioma")].find((l) => LOCAL[l]);
  let idioma = pedido || (navigator.languages || [navigator.language || "es"]).map((l) => l.slice(0, 2)).find((l) => LOCAL[l]) || "en";
  // Un enlace en otro idioma trae su moneda: la elegida a mano era para el idioma anterior.
  if (delEnlace && idioma !== leer("vd-idioma")) guardar("vd-moneda", "");
  let moneda = [consulta.get("moneda"), leer("vd-moneda")].find((m) => ["mxn", "usd", "eur"].includes(m)) || MONEDA[idioma];

  /** Lo que traía la dirección ya se leyó: si se queda, al recargar o volver con «Atrás» pisa lo que la persona eligió después. */
  let ruta = enRuta ? `/${idioma}/` : "/";
  const limpiarDireccion = () => { if (esPortada && (location.search || location.pathname !== ruta)) history.replaceState(history.state, "", ruta + location.hash); };
  limpiarDireccion();

  /** Texto en el idioma actual; "" si la clave no existe. */
  function t(clave, valores) {
    let s = T[idioma][clave] ?? T.es[clave] ?? "";
    for (const k in valores) s = s.replaceAll(`{${k}}`, valores[k]);
    return idioma === "fr" ? s.replace(/ (?=[?!:;»%])/g, "\u00a0") : s;
  }
  const numero = (centavos) => new Intl.NumberFormat(LOCAL[idioma], { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centavos / 100);
  /** Símbolo como se escribe en cada idioma. El corto va junto al selector de moneda, que ya dice cuál es. */
  function simbolo(m, corto) {
    if (m === "eur") return "€";
    if (m === "usd") return idioma === "fr" ? "$US" : idioma === "en" && corto ? "$" : "US$";
    return idioma === "es" ? "$" : idioma === "fr" ? "$MX" : "MX$";
  }
  function dinero(centavos, m, corto) {
    const n = numero(centavos), s = simbolo(m, corto);
    if (idioma === "fr") return `${n}\u00a0${s}`;
    if (idioma === "nl") return `${s}\u00a0${n}`;
    return `${s}${n}${m === "mxn" && idioma === "es" && !corto ? "\u00a0MXN" : ""}`;
  }
  /** Fecha en palabras. En francés el día primero se escribe «1er». */
  const enPalabras = (fecha, opciones) => {
    const s = new Intl.DateTimeFormat(LOCAL[idioma], { timeZone: "UTC", ...opciones }).format(new Date(`${fecha}T12:00:00Z`));
    return idioma === "fr" ? s.replace(/\b1 (?=\p{L})/u, "1er ") : s;
  };

  const caja = $(".idiomas"), gota = document.createElement("i");
  gota.className = "gota";
  function moverGota() {
    const b = caja && $("[aria-pressed='true']", caja);
    if (!b) return;
    gota.style.width = `${b.offsetWidth}px`; gota.style.transform = `translateX(${b.offsetLeft}px)`;
    if (!gota.isConnected) caja.append(gota); // al cargar aparece en su lugar; solo se desliza al cambiar de idioma
  }
  function traducir() {
    raiz.lang = LOCAL[idioma];
    const poner = (atributo, hacer) => $$(`[${atributo}]`).forEach((e) => { const s = t(e.getAttribute(atributo)); if (s && !s.includes("{")) hacer(e, s); });
    poner("data-t", (e, s) => { e.textContent = s; });
    $("[data-t='legal.idioma']")?.setAttribute("lang", LOCAL[idioma]); // el resto de la página legal está en español
    poner("data-t-aria", (e, s) => e.setAttribute("aria-label", s));
    poner("data-t-alt", (e, s) => e.setAttribute("alt", s));
    // Las legales se quedan en español: solo existen en ese idioma.
    const titulo = $("#propina") ? t("titulo.portada") : $("[data-gracias]") ? `${t("gracias.titulo")} · Vicente Diablo`
      : $("#propuesta") ? t("neg.pestana")
      : $("#duda") ? `${t("pie.dudas")} · Vicente Diablo`
      : $("[data-t='nf.t']") ? `${t("nf.t").replace(/\.$/, "")} · Vicente Diablo` : "";
    if (titulo) document.title = titulo;
    $$("[data-idioma]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.idioma === idioma)));
    moverGota(); pintar();
  }
  const pintar = () => pintores.forEach((p) => p());
  function ponerMoneda(m, aMano, aqui) {
    if (m === moneda) return;
    const antes = moneda; moneda = m;
    if (aMano) guardar("vd-moneda", m);
    VD.alCambiarMoneda.forEach((f) => f(antes, aqui));
    pintar();
  }
  function ponerIdioma(nuevo) {
    if (nuevo === idioma || !LOCAL[nuevo]) return;
    if (esPortada) { ruta = `/${nuevo}/`; limpiarDireccion(); } // lo que se copie o se comparta abre en ese idioma
    const cambiar = () => { idioma = nuevo; raiz.lang = LOCAL[nuevo]; guardar("vd-idioma", nuevo); guardar("vd-moneda", ""); ponerMoneda(MONEDA[nuevo]); traducir(); };
    if (document.startViewTransition && !quieto.matches) document.startViewTransition(cambiar); else cambiar();
  }
  $$(".menu a").forEach((a) => { if (a.pathname === location.pathname && !a.hash) a.setAttribute("aria-current", "page"); });
  $$("[data-idioma]").forEach((b) => b.addEventListener("click", () => ponerIdioma(b.dataset.idioma)));
  if (delEnlace) guardar("vd-idioma", idioma);
  if (caja) new ResizeObserver(moverGota).observe(caja);
  $$("[data-moneda]").forEach((s) => s.addEventListener("change", () => ponerMoneda(s.value, true, Boolean(s.closest("#propina")))));
  pintores.push(() => $$("[data-moneda]").forEach((s) => {
    [...s.options].forEach((o) => { if ("largo" in s.dataset) o.textContent = t(`moneda.${o.value}`); });
    s.value = moneda;
  }));

  /* ---------- Estado del sitio ---------- */
  const SUGERIDOS = { sugeridos: [500, 1000, 2000, 5000], minimo: 300, maximo: 50000 };
  const estado = {
    abierto: null, // sin respuesta todavía: se intenta el pago; solo «false» cambia el pago por «Avísame cuando se pueda»
    propina: { mxn: { sugeridos: [10000, 20000, 50000, 100000], minimo: 6000, maximo: 1000000 }, usd: SUGERIDOS, eur: SUGERIDOS },
    conciertos: [], ocupadas: [], comprometidas: [], temporada: [], correo: "", telefono: "", domicilio: "", reserva: null, leido: false,
  };
  /** Corta una petición que tarda. (AbortSignal.timeout no existe en iPhone con iOS 15.) */
  const limite = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  async function leerEstado() {
    try {
      const r = await fetch("/api/estado", { signal: limite(6000) });
      if (r.ok) { const d = await r.json(); Object.assign(estado, d, { propina: { ...estado.propina, ...d.propina }, leido: true }); }
    } catch { /* Sin respuesta se sigue ofreciendo el pago; si está cerrado, /api/propina lo dice. */ }
  }
  async function consultar(intento = 0) {
    await leerEstado();
    // Mientras no haya dato no hay enlace: uno vacío se anuncia y no lleva a ningún lado.
    const enlazar = (e, texto, href) => { const a = e.matches("a") ? e : document.createElement("a"); a.textContent = texto; a.href = href; if (a !== e) e.replaceChildren(a); e.hidden = false; };
    const correo = $("#pie-correo");
    // El teléfono de trabajo se pone en el panel. Mientras no esté, no se menciona ninguno.
    if (estado.telefono) {
      $$("#pie-telefono, [data-telefono]").forEach((e) => enlazar(e, estado.telefono, `tel:${estado.telefono.replace(/[^+\d]/g, "")}`));
      $$("[data-con-telefono]").forEach((e) => { e.hidden = false; });
    }
    if (correo && estado.correo) enlazar(correo, estado.correo, `mailto:${estado.correo}`);
    if (estado.domicilio) { $$("[data-domicilio]").forEach((e) => { e.textContent = estado.domicilio; }); $$("[data-sin-domicilio]").forEach((e) => { e.hidden = true; }); }
    // Sin precios no hay reserva en línea: un tropiezo de la red se vuelve a intentar.
    if (!estado.leido) { if (intento < 2) setTimeout(() => consultar(intento + 1), 3000); else estado.leido = true; }
    pintar();
  }
  const enviar = async (ruta, datos) => {
    const r = await fetch(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos), signal: limite(20000) });
    const leido = await r.json().catch(() => null), cuerpo = leido || {}; // la página de entrada de un wifi público responde 200 sin ser el sitio: eso no es una confirmación
    if (!r.ok || !leido) throw Object.assign(new Error(cuerpo.error || "red"), { codigo: cuerpo.error, cuerpo });
    return cuerpo;
  };

  /* ---------- El sol tapa la pantalla mientras se abre el pago ---------- */
  let telon = null;
  function cubrir(boton) {
    if (telon) return;
    const r = boton.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    telon = document.createElement("div"); telon.className = "telon"; telon.setAttribute("role", "status");
    telon.style.setProperty("--x", `${x}px`); telon.style.setProperty("--y", `${y}px`);
    telon.innerHTML = '<svg viewBox="0 0 107 126.5" aria-hidden="true"><use href="/assets/img/papel.svg#cara"/></svg>';
    telon.append(Object.assign(document.createElement("span"), { textContent: t("donar.abriendo") }));
    document.body.append(telon);
    void telon.offsetWidth;
    // Si la persona detiene la carga o la red se cae, la página no se queda tapada.
    const este = telon;
    setTimeout(() => { if (telon === este) dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); }, 25000);
    telon.style.setProperty("--r", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40}px`);
  }
  function descubrir() {
    if (!telon) return;
    const v = telon; telon = null;
    v.style.setProperty("--r", "0px"); setTimeout(() => v.remove(), quieto.matches ? 0 : 650);
  }

  /** La ciudad de un concierto en el idioma de la página, la haya guardado el panel en el que sea. Las que no están en la lista (`ciudad.*` en textos.js) salen como vienen. */
  const llana = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const ciudad = (nombre) => { const k = Object.keys(T.es).find((c) => c.startsWith("ciudad.") && Object.values(T).some((l) => llana(l[c]) === llana(nombre))); return k ? t(k) : nombre; };

  const VD = window.VD = { consulta,
    $, $$, t, dinero, simbolo, enPalabras, ciudad, estado, leerEstado, enviar, pintores, quieto, cubrir, descubrir, alCambiarMoneda: [], colaDelDiablo,
    get idioma() { return idioma; }, get local() { return LOCAL[idioma]; }, get moneda() { return moneda; },
  };

  /* ---------- Donar ---------- */
  const forma = $("#propina");
  if (forma) {
    const campo = $("#monto"), eco = $("#eco"), signo = $("#signo"), cajaMonto = $("#monto-caja"), puas = $$(".pua");
    const falla = $("#donar-falla"), dar = $("#dar"), dock = $("#dock"), dockDar = $("#dock-dar"), remate = $("#remate");
    const espera = $("#donar-espera"), correoD = $("#donar-correo"), nota = $("#donar-nota"); // con los cobros apagados se deja el correo para recibir el enlace
    let enviando = false, apuntado = false, claveD = "", nivel = 2, tocado = false, escrito = false;
    const reglas = () => estado.propina[moneda];
    const cola = colaDelDiablo($("#cola"));

    /** Centavos escritos; null si está vacío o no es un número. Acepta «7,50», «1.000», «1,000», «$80» y «80 pesos». */
    function importe() {
      const s = campo.value.replace(/[\s$€\p{L}]/gu, "").replace(/[.,]$/, "").replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", ".");
      return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
    }
    const valido = (c) => c !== null && c >= reglas().minimo && c <= reglas().maximo;
    const poner = (centavos) => { campo.value = numero(centavos); };

    function pintarMonto() {
      const c = importe(), { sugeridos } = reglas();
      eco.textContent = campo.value || "0";
      cajaMonto.style.setProperty("--k", Math.min(1, 4.3 / Math.max(1, eco.textContent.length + (simbolo(moneda, true).length - 1) * .7)).toFixed(3));
      cajaMonto.classList.toggle("con-cuernos", /0$/.test(campo.value.trim()));
      cajaMonto.classList.toggle("al-final", idioma === "fr");
      signo.textContent = simbolo(moneda, true);
      puas.forEach((p, i) => { p.dataset.importe = sugeridos[i]; p.textContent = dinero(sugeridos[i], moneda, true).replace(/MX|US/, ""); p.setAttribute("aria-pressed", String(sugeridos[i] === c)); });
      const monto = c ? dinero(c, moneda, true) : "", cerrado = estado.abierto === false;
      espera.hidden = !cerrado || apuntado; dar.hidden = cerrado && apuntado; // el aviso de «Listo» ocupa el lugar del botón
      dar.textContent = enviando ? t(cerrado ? "contratar.mandando" : "donar.abriendo") : c ? t(cerrado ? "donar.espera" : "donar.boton", { monto }) : t("donar.boton.vacio");
      dockDar.textContent = c ? t("donar.boton.corto", { monto }) : t("nav.donar");
      [dar, dockDar].forEach((b) => b.setAttribute("aria-busy", String(enviando)));
      nota.textContent = t(!cerrado ? "donar.nota" : apuntado ? "donar.espera.listo" : "donar.nota.espera");
      const frase = t(tocado ? `donar.nivel.${nivel}` : "donar.remate");
      if (remate.textContent !== frase) remate.textContent = frase;
    }
    /** El cielo, la playa y la frase cambian con lo que se da. */
    function sentir(fuerza) {
      const c = importe() ?? 0, n = reglas().sugeridos.filter((s) => c >= s).length, cambio = n !== nivel || !tocado;
      nivel = n; tocado = true; raiz.dataset.nivel = n;
      cola.mover(fuerza); VD.cielo?.pulso();
      pintarMonto();
      if (cambio) { remate.classList.remove("salta"); void remate.offsetWidth; remate.classList.add("salta"); }
    }
    function avisar(clave) {
      const { minimo, maximo } = reglas();
      falla.textContent = clave ? t(clave, { min: dinero(minimo, moneda), max: dinero(maximo, moneda) }) : "";
      if (clave === "donar.error") {
        falla.append(" ", Object.assign(document.createElement("a"), { href: "/contacto/", textContent: t("pie.dudas") }));
      }
      falla.hidden = !clave; falla.dataset.clave = clave;
      campo.setAttribute("aria-invalid", String(clave === "donar.limite"));
      correoD.setAttribute("aria-invalid", String(clave === "contratar.falta.correo"));
    }
    /** Con los cobros apagados no se pierde la propina: se guarda cuánto y a qué correo mandar el enlace. */
    async function apuntar(c, desdeBarra) {
      const correo = correoD.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) { if (correo || !desdeBarra) avisar("contratar.falta.correo"); correoD.focus({ preventScroll: desdeBarra }); return; }
      enviando = true; claveD = claveD || Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""); pintarMonto();
      try {
        await enviar("/api/propuesta", { para: "propina", correo, datos: { presupuesto: dinero(c, moneda) }, idioma, sitio: "", clave: claveD });
        enviando = false; apuntado = true; pintarMonto(); nota.tabIndex = -1; nota.focus({ preventScroll: true });
      } catch (error) {
        enviando = false; pintarMonto();
        avisar({ ritmo: "contratar.error.ritmo", lleno: "contratar.error.buzon", datos: "contratar.falta.correo" }[error.codigo] || "donar.espera.error");
      }
    }
    correoD.addEventListener("input", () => { if (falla.dataset.clave === "contratar.falta.correo") avisar(""); });

    puas.forEach((p, i) => p.addEventListener("click", (e) => {
      poner(Number(p.dataset.importe)); escrito = false; avisar(""); cajaMonto.classList.remove("nuevo");
      sentir(0.7 + i * 0.25);
      if (e.detail) puntear(i); // con el teclado, en silencio
    }));
    campo.addEventListener("focus", () => {
      cajaMonto.classList.remove("nuevo");
      // Sin separador de miles mientras se corrige: «1,000» con un cero más o menos dejaba de ser un número.
      const c = importe(); if (c) { campo.value = String(c / 100); pintarMonto(); }
      campo.select();
    });
    campo.addEventListener("input", () => { escrito = true; avisar(""); sentir(0.6); });
    [campo, ...puas].forEach((e) => e.addEventListener(e === campo ? "input" : "click", () => { if (apuntado) { apuntado = false; claveD = ""; pintarMonto(); } })); // otra cantidad es otro aviso
    campo.addEventListener("blur", () => {
      if (!campo.value.trim()) return; // vacío se queda vacío: rellenarlo aquí cobraba $200 a quien tocaba «Escribe cuánto»
      if (!valido(importe())) avisar("donar.limite");
      else { poner(importe()); pintarMonto(); }
    });
    cajaMonto.addEventListener("click", (e) => { if (!e.target.closest("select, label")) campo.focus(); });
    // Quien escribió su cantidad y elige ahí mismo la moneda conserva su número. Con una sugerencia, o si la moneda
    // cambia desde el idioma o desde Contratar, se pasa a la sugerencia parecida: 500 pesos no se vuelven 500 euros sin que se vea.
    VD.alCambiarMoneda.push((antes, aqui) => {
      if (escrito && aqui) { avisar(importe() === null || valido(importe()) ? "" : "donar.limite"); sentir(0.4); return; }
      escrito = false;
      const c = importe(), previos = estado.propina[antes].sugeridos, igual = previos.indexOf(c);
      poner(reglas().sugeridos[igual >= 0 ? igual : c ? Math.max(0, previos.filter((s) => c >= s).length - 1) : 1]);
      avisar(""); if (tocado) sentir(0.4);
    });

    forma.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (enviando) return;
      const c = importe(), boton = e.submitter || dar;
      if (!valido(c)) { avisar("donar.limite"); cajaMonto.scrollIntoView({ block: "center" }); campo.focus({ preventScroll: true }); return; }
      avisar("");
      if (estado.abierto === false) {
        // Desde la barra se vuelve arriba: al correo que falta, o a la nota si ya se apuntó.
        if (boton === dockDar) (apuntado ? nota : espera).scrollIntoView({ block: "center" });
        if (apuntado) nota.focus({ preventScroll: true }); else await apuntar(c, boton === dockDar);
        return;
      }
      enviando = true; pintarMonto(); cubrir(boton);
      try {
        const { url } = await enviar("/api/propina", { importe: c, moneda, idioma });
        history.replaceState(null, "", `${ruta}?importe=${c}&moneda=${moneda}`); // para que «Atrás» conserve lo elegido aunque la página se vuelva a cargar
        location.assign(url);
      } catch (error) {
        enviando = false; descubrir();
        // Los cobros están cerrados y la portada aún no lo sabía: se pide el correo.
        if (error.codigo === "cerrado") { estado.abierto = false; pintarMonto(); espera.scrollIntoView({ block: "center" }); correoD.focus({ preventScroll: true }); return; }
        pintarMonto();
        avisar(error.codigo === "importe" ? "donar.limite" : "donar.error");
        falla.scrollIntoView({ block: "center" });
      }
    });
    // Volver con «Atrás» desde Stripe devuelve la página tal como se quedó: se reactiva el botón.
    addEventListener("pageshow", (e) => { if (e.persisted) { limpiarDireccion(); enviando = false; descubrir(); pintarMonto(); } });

    // Al volver de Stripe sin pagar, se conserva lo elegido.
    const previo = Number(consulta.get("importe"));
    if (previo >= reglas().minimo && previo <= reglas().maximo) { poner(previo); tocado = true; nivel = reglas().sugeridos.filter((s) => previo >= s).length; raiz.dataset.nivel = nivel; } else { poner(reglas().sugeridos[1]); cajaMonto.classList.add("nuevo"); }
    let idiomaPintado = idioma;
    pintores.push(() => {
      // Un cambio de idioma vuelve a escribir la cantidad con su puntuación.
      if (idiomaPintado !== idioma) { const c = importe(); idiomaPintado = idioma; if (c) poner(c); }
      // Si el panel cambió las sugerencias y nadie ha tocado nada, manda la segunda.
      if (!tocado && document.activeElement !== campo) poner(reglas().sugeridos[1]);
      pintarMonto();
      if (!falla.hidden) avisar(falla.dataset.clave);
    });

    // La barra aparece cuando la propina queda atrás y se quita en Contratar y en el pie.
    if ("IntersectionObserver" in window) {
      const visto = { propina: true, contratar: false, pie: false };
      const ver = (clave) => (es) => {
        const x = es[es.length - 1];
        visto[clave] = clave === "propina" ? x.isIntersecting || x.boundingClientRect.top > 0 : x.isIntersecting;
        dock.hidden = visto.propina || visto.contratar || visto.pie;
      };
      new IntersectionObserver(ver("propina")).observe(forma);
      new IntersectionObserver(ver("contratar"), { rootMargin: "0px 0px -35%" }).observe($("#contratar"));
      new IntersectionObserver(ver("pie")).observe($(".pie"));
      const enlaces = $$(".menu a").filter((l) => l.hash && $(l.hash)), seccion = new IntersectionObserver((es) => es.forEach((x) => {
        const a = enlaces.find((l) => l.hash === `#${x.target.id}`);
        if (x.isIntersecting) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      }), { rootMargin: "-45% 0px -50%" });
      enlaces.forEach((l) => seccion.observe($(l.hash)));
    }
    if (!quieto.matches) setTimeout(() => cola.mover(1), 900);
  }

  /** La cola de su logo: subraya el monto y se mueve cuando algo le gusta. La raíz queda fija y la punta es la que más viaja. */
  function colaDelDiablo(svg) {
    const trazo = $("path", svg), N = 40;
    let ancho = 1, alto = 1, cuadro = 0, inicio = 0, fuerza = 0;
    const altura = (x, s) => {
      const base = Math.sin(x * Math.PI * 2.1 + 0.4) * 0.17 - x * x * 0.12;
      const golpe = fuerza * Math.exp(-s * 1.9) * Math.pow(x, 1.4) * Math.sin(x * 5.2 - s * 15) * 0.42;
      return alto * (0.52 + base + golpe);
    };
    function dibujar(s) {
      const P = [];
      for (let i = 0; i <= N; i++) { const x = i / N; P.push([x * (ancho - 20), altura(x, s)]); }
      const normal = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      const orilla = (lado) => P.map((p, i) => { const n = normal(i), g = (4.6 - 3 * i / N) * (i < 2 ? 0.55 + i * 0.22 : 1); return `${(p[0] + n[0] * g * lado).toFixed(1)} ${(p[1] + n[1] * g * lado).toFixed(1)}`; });
      const f = P[N], [nx, ny] = normal(N), tx = ny, ty = -nx;
      const punta = [[f[0] - tx * 5 + nx * 10, f[1] - ty * 5 + ny * 10], [f[0] + tx * 20, f[1] + ty * 20], [f[0] - tx * 5 - nx * 10, f[1] - ty * 5 - ny * 10], [f[0], f[1]]];
      trazo.setAttribute("d", `M${orilla(1).join("L")}L${orilla(-1).reverse().join("L")}ZM${punta.map((q) => q.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`);
    }
    function medir() {
      const r = svg.getBoundingClientRect(); ancho = Math.max(60, r.width); alto = Math.max(10, r.height);
      svg.setAttribute("viewBox", `0 0 ${ancho} ${alto}`); if (!cuadro) dibujar(9);
    }
    new ResizeObserver(medir).observe(svg); medir();
    const paso = (ahora) => {
      const s = (ahora - inicio) / 1000;
      if (s > 2.6) { cuadro = 0; dibujar(9); return; }
      dibujar(s); cuadro = requestAnimationFrame(paso);
    };
    return { mover(f = 1) { if (quieto.matches) return; fuerza = Math.min(1.6, f); inicio = performance.now(); if (!cuadro) cuadro = requestAnimationFrame(paso); } };
  }

  /** Cada púa puntea su cuerda: la nota se genera al momento con el método de Karplus y Strong. Solo al tocarla. */
  let audio;
  function puntear(i) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const hz = audio.sampleRate, largo = Math.floor(hz * 1.6), n = Math.round(hz / [196, 246.94, 293.66, 392][i]);
      const buffer = audio.createBuffer(1, largo, hz), d = buffer.getChannelData(0);
      let previo = 0;
      for (let k = 0; k < n; k++) { previo = previo * 0.55 + (Math.random() * 2 - 1) * 0.45; d[k] = previo; }
      for (let k = n; k < largo; k++) d[k] = 0.4975 * (d[k - n] + d[k - n + 1]);
      const fuente = audio.createBufferSource(), volumen = audio.createGain(), ahora = audio.currentTime;
      fuente.buffer = buffer;
      volumen.gain.setValueAtTime(0.26, ahora);
      volumen.gain.exponentialRampToValueAtTime(0.0001, ahora + 1.5);
      fuente.connect(volumen).connect(audio.destination);
      fuente.start();
    } catch { /* Sin audio, la púa solo se mueve. */ }
  }

  /* ---------- Gracias ---------- */
  const gracias = $("[data-gracias]");
  if (gracias) {
    const sesion = consulta.get("sesion") || "";
    const g = { caso: sesion ? "comprobando" : "neutro", datos: null, mandado: false };
    const nota = $("#m-nota"), forma2 = $("#mensaje"), falla = $("#m-falla");
    const avisar = (clave) => { falla.textContent = clave ? t(clave) : ""; falla.dataset.clave = clave; falla.hidden = !clave; };
    const pintarGracias = () => {
      const monto = g.datos ? dinero(g.datos.importe, g.datos.moneda) : "";
      $("#g-titulo").textContent = t(`gracias.${g.caso}.t`, { monto });
      $("#g-texto").textContent = t(`gracias.${g.caso}.p`, { monto });
      forma2.hidden = g.caso !== "propina" || g.mandado;
      $("#g-escribir").hidden = g.caso !== "conflicto";
      const c = $("#g-cotizacion"); c.hidden = !g.datos?.cotizacion;
      if (g.datos?.cotizacion) { const id = encodeURIComponent(g.datos.cotizacion); c.href = `/cotizacion/?c=${id}`; $("#g-escribir").href = `/contacto/?motivo=2&c=${id}`; }
      if (!falla.hidden) avisar(falla.dataset.clave);
      if (!nota.hidden) nota.textContent = t("gracias.mensaje.listo");
    };
    pintores.push(pintarGracias);
    if (sesion) (async () => {
      // El banco puede tardar unos segundos en confirmar: se pregunta hasta cuatro veces.
      for (let i = 0; i < 4; i++) {
        if (i) await new Promise((r) => setTimeout(r, 1500 * i));
        try {
          const r = await fetch(`/api/gracias?sesion=${encodeURIComponent(sesion)}`, { signal: limite(8000) });
          if (r.status === 404 || r.status === 400) { g.caso = "neutro"; break; }
          if (!r.ok) continue;
          const d = await r.json();
          if (!d.pagado) { g.caso = "pendiente"; continue; }
          g.datos = d; g.mandado = Boolean(d.mensaje);
          if (d.tipo === "propina") { g.caso = "propina"; break; }
          // Que el anticipo esté pagado no basta: la fecha es suya solo si quedó apartada.
          if (d.estado === "apartada" || d.estado === "liquidada") { g.caso = d.saldo === 0 ? "completo" : "anticipo"; break; }
          if (d.estado === "conflicto" || d.estado === "cancelada") { g.caso = "conflicto"; break; }
          g.caso = "apartando";
        } catch { /* se reintenta */ }
      }
      if (g.caso === "comprobando") g.caso = "neutro";
      // Ya pagó: que la portada no le enseñe su propia fecha como un día ocupado.
      if (["anticipo", "completo"].includes(g.caso)) try { sessionStorage.removeItem("vd-reserva"); } catch { /* sin almacenamiento */ }
      pintarGracias();
      if (["propina", "anticipo", "completo"].includes(g.caso)) confeti();
    })();
    $("#m-texto").addEventListener("input", () => { if ($("#m-texto").value.trim()) avisar(""); });
    forma2.addEventListener("submit", async (e) => {
      e.preventDefault();
      const boton = $("button", forma2), mensaje = $("#m-texto").value.trim();
      if (!mensaje) { avisar("gracias.mensaje.falta"); $("#m-texto").focus(); return; }
      avisar(""); boton.disabled = true; boton.setAttribute("aria-busy", "true");
      try {
        await enviar("/api/mensaje", { sesion, nombre: $("#m-nombre").value.trim(), mensaje });
        g.mandado = true; pintarGracias();
        nota.textContent = t("gracias.mensaje.listo"); nota.hidden = false; nota.focus();
      } catch (error) {
        // Se guardó a la primera, aunque la respuesta no llegó: ya está dicho.
        if (error.codigo === "ya_enviado") { g.mandado = true; pintarGracias(); nota.textContent = t("gracias.mensaje.listo"); nota.hidden = false; nota.focus(); } else avisar("gracias.mensaje.error");
      }
      boton.disabled = false; boton.setAttribute("aria-busy", "false");
    });
  }
  /** Lluvia corta de papelitos con sus figuras: cara, estrella y hongo. */
  function confeti() {
    if (quieto.matches) return;
    const colores = ["#F9D45F", "#FFF6E0", "#1F0B12", "#21A99C"], figuras = ["cara", "estrella", "hongo", "estrella"];
    for (let i = 0; i < 34; i++) {
      const caja2 = document.createElement("div"), talla = 14 + Math.random() * 22, x = Math.random() * 100;
      caja2.className = "confeti"; caja2.setAttribute("aria-hidden", "true");
      caja2.style.cssText = `left:${x}vw;width:${talla}px;color:${colores[i % 4]}`;
      caja2.innerHTML = `<svg viewBox="0 0 ${{ cara: "107 126.5", estrella: "40 40", hongo: "202 222" }[figuras[i % 4]]}"><use href="/assets/img/papel.svg#${figuras[i % 4]}"/></svg>`;
      $("main").prepend(caja2);
      caja2.animate([{ transform: "translate(0, 0) rotate(0)" }, { transform: `translate(${(Math.random() - .5) * 30}vw, ${innerHeight + 90}px) rotate(${(Math.random() - .5) * 900}deg)` }],
        { duration: 2600 + Math.random() * 2600, delay: Math.random() * 900, easing: "cubic-bezier(.3,.1,.6,1)", fill: "backwards" }).onfinish = () => caja2.remove();
    }
  }

  /* ---------- Cabecera ---------- */
  // Al bajar se va el logo y, en celular, el idioma se encoge a su botón; al subir o tocarlo se abre otra vez.
  if (document.body.matches(".portada, .roja, .escenario")) {
    let antes = scrollY;
    const deslizar = () => {
      const y = Math.max(0, scrollY), paso = y - antes;
      document.body.classList.toggle("abajo", y > 24);
      if (Math.abs(paso) > 8 || y < 120) { document.body.classList.toggle("bajando", paso > 0 && y >= 120); antes = y; }
    };
    addEventListener("scroll", deslizar, { passive: true }); deslizar();
    caja?.addEventListener("click", () => { document.body.classList.remove("bajando"); antes = scrollY; });
  }

  // Refracción del vidrio: solo Chromium dibuja un filtro SVG detrás de un elemento; los demás ven el desenfoque.
  if (navigator.userAgentData?.brands?.some((b) => b.brand === "Chromium")) {
    document.body.insertAdjacentHTML("beforeend", '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="lente" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".009 .022" numOctaves="1" seed="7"/><feGaussianBlur stdDeviation="3"/><feDisplacementMap in="SourceGraphic" scale="46" xChannelSelector="R" yChannelSelector="G"/></filter></svg>');
    raiz.classList.add("refracta");
  }

  addEventListener("DOMContentLoaded", () => { traducir(); if (forma || $("#pie-correo")) consultar(); });
})();
