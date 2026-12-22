/*
 * Vicente Diablo · portada, gracias y páginas públicas. Sin librerías.
 * El HTML ya trae el español; aquí se traduce, se consulta /api/estado y se abre el pago.
 */
(function () {
  "use strict";
  const T = window.VD_TEXTOS, D = window.VD_DATOS;
  if (!T || !D) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
  const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const LOCAL = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };

  /* ---------- Idioma ---------- */
  const elegido = leer("vd-idioma");
  let idioma = LOCAL[elegido] ? elegido : (navigator.languages || [navigator.language || "es"]).map((l) => l.slice(0, 2)).find((l) => LOCAL[l]) || "en";

  /** Texto en el idioma actual; "" si la clave no existe. */
  function t(clave, valores) {
    let s = T[idioma][clave] ?? T.es[clave] ?? "";
    for (const k in valores) s = s.replaceAll(`{${k}}`, valores[k]);
    return s;
  }
  /** Importe en centavos → «US$10», «$200 MXN». En dólares siempre se dice cuáles. */
  function dinero(centavos, moneda) {
    const n = new Intl.NumberFormat(LOCAL[idioma], { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centavos / 100);
    return moneda === "usd" ? `US$${n}` : moneda === "eur" ? `€${n}` : `$${n} MXN`;
  }
  const corto = (centavos, moneda) => dinero(centavos, moneda).replace(" MXN", "");
  const wa = (mensaje) => `https://wa.me/${D.whatsapp}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ""}`;

  function traducir() {
    document.documentElement.lang = LOCAL[idioma];
    const poner = (atributo, hacer) => $$(`[${atributo}]`).forEach((e) => { const s = t(e.getAttribute(atributo)); if (s) hacer(e, s); });
    poner("data-t", (e, s) => { e.textContent = s; });
    poner("data-t-aria", (e, s) => e.setAttribute("aria-label", s));
    poner("data-t-alt", (e, s) => e.setAttribute("alt", s));
    if ($("#propina")) document.title = t("titulo.portada");
    const sel = $("#idioma");
    if (sel) sel.value = idioma;
    pintores.forEach((p) => p());
  }
  const pintores = [];
  $("#idioma")?.addEventListener("change", (e) => { idioma = e.target.value; guardar("vd-idioma", idioma); traducir(); });

  /* ---------- Estado del sitio ---------- */
  const estado = {
    abierto: false,
    propina: {
      usd: { sugeridos: [500, 1000, 2000], minimo: 300, maximo: 50000 },
      mxn: { sugeridos: [10000, 20000, 40000], minimo: 6000, maximo: 1000000 },
    },
    conciertos: [], ocupadas: [], correo: "",
  };
  async function consultar() {
    try {
      const r = await fetch("/api/estado", { signal: AbortSignal.timeout(6000) });
      if (r.ok) Object.assign(estado, await r.json());
    } catch { /* Sin respuesta: la propina se acuerda por WhatsApp. */ }
    const correo = $("#pie-correo");
    if (correo && estado.correo) { correo.textContent = estado.correo; correo.href = `mailto:${estado.correo}`; correo.hidden = false; }
    pintores.forEach((p) => p());
  }
  const enviar = async (ruta, datos) => {
    const r = await fetch(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos), signal: AbortSignal.timeout(20000) });
    const cuerpo = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(cuerpo.error || "red"), { codigo: cuerpo.error });
    return cuerpo;
  };

  /* ---------- Donar ---------- */
  const forma = $("#propina");
  if (forma) {
    const radios = $$("input[name=importe]", forma), otra = $("#otra"), caja = $("#otra-caja"), abrir = $("#otra-abrir");
    const falla = $("#donar-falla"), dar = $("#dar"), barra = $("#barra"), botonBarra = $("#barra-dar");
    let moneda = "usd", posicion = 1, enviando = false;
    const cuerdas = window.VD_CUERDAS ? window.VD_CUERDAS(forma) : [];

    // Al volver de Stripe sin pagar, se conserva lo elegido.
    const q = new URLSearchParams(location.search);
    if (["usd", "mxn"].includes(q.get("moneda"))) moneda = q.get("moneda");
    const previo = Number(q.get("importe"));

    /** Centavos elegidos; null si «Otra cantidad» está vacía o no es un número. */
    function importe() {
      if (caja.hidden) return estado.propina[moneda].sugeridos[posicion];
      const s = otra.value.trim().replace(/\s/g, "").replace(/,(\d{1,2})$/, ".$1").replace(/,/g, "");
      return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
    }
    const valido = (c) => c !== null && c >= estado.propina[moneda].minimo && c <= estado.propina[moneda].maximo;

    function pintar() {
      const { sugeridos } = estado.propina[moneda];
      radios.forEach((r, i) => {
        r.value = sugeridos[i];
        r.checked = caja.hidden && i === posicion;
        r.nextElementSibling.textContent = corto(sugeridos[i], moneda);
        r.setAttribute("aria-label", dinero(sugeridos[i], moneda));
      });
      $("#otra-moneda").textContent = moneda === "usd" ? "US$" : "$";
      const c = importe();
      const texto = enviando ? t("donar.abriendo") : c ? t(estado.abierto ? "donar.boton" : "donar.whatsapp", { monto: dinero(c, moneda) }) : t("donar.boton.vacio");
      dar.textContent = texto;
      botonBarra.textContent = enviando || !c ? texto : t("donar.boton", { monto: dinero(c, moneda) });
      [dar, botonBarra].forEach((b) => b.setAttribute("aria-busy", String(enviando)));
      $("#donar-nota").textContent = t(estado.abierto ? "donar.nota" : "donar.nota.whatsapp");
      $("#moneda").textContent = t(moneda === "usd" ? "donar.pesos" : "donar.dolares");
    }
    function avisar(clave) {
      const { minimo, maximo } = estado.propina[moneda];
      falla.textContent = clave ? t(clave, { min: dinero(minimo, moneda), max: dinero(maximo, moneda) }) : "";
      falla.hidden = !clave;
      otra.setAttribute("aria-invalid", String(clave === "donar.limite"));
    }
    function mostrarOtra(si) {
      caja.hidden = !si; abrir.hidden = si;
      abrir.setAttribute("aria-expanded", String(si));
      avisar(""); pintar();
    }

    radios.forEach((r, i) => r.addEventListener("change", () => {
      // Con el teclado también vibra (sin sonido); con el dedo ya vibró al tocarla.
      if (r.matches(":focus-visible")) cuerdas[i]?.pulsar(0.7, 0.9);
      posicion = i; mostrarOtra(false);
    }));
    abrir.addEventListener("click", () => { mostrarOtra(true); otra.focus(); });
    otra.addEventListener("input", () => { avisar(""); pintar(); });
    // Si la deja vacía, vuelve la cantidad que estaba.
    otra.addEventListener("blur", () => { if (!otra.value.trim()) mostrarOtra(false); else if (!valido(importe())) avisar("donar.limite"); });
    $("#moneda").addEventListener("click", () => { moneda = moneda === "usd" ? "mxn" : "usd"; otra.value = ""; mostrarOtra(false); });

    forma.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (enviando) return;
      const c = importe();
      if (!valido(c)) {
        avisar("donar.limite");
        if (caja.hidden) mostrarOtra(true);
        forma.scrollIntoView({ block: "center" }); otra.focus();
        return;
      }
      avisar("");
      if (!estado.abierto) { window.open(wa(t("donar.mensaje", { monto: dinero(c, moneda) })), "_blank", "noopener"); return; }
      enviando = true; pintar();
      try {
        const { url } = await enviar("/api/propina", { importe: c, moneda, idioma });
        location.assign(url);
      } catch (error) {
        enviando = false; pintar();
        avisar(error.codigo === "importe" ? "donar.limite" : "donar.error");
        falla.scrollIntoView({ block: "center" });
      }
    });
    // Volver con «Atrás» desde Stripe devuelve la página tal como se quedó: se reactiva el botón.
    addEventListener("pageshow", (e) => { if (e.persisted) { enviando = false; pintar(); } });

    let retomado = false;
    pintores.push(() => {
      if (!retomado && previo) {
        const i = estado.propina[moneda].sugeridos.indexOf(previo);
        if (i >= 0) { posicion = i; caja.hidden = true; } else if (previo >= estado.propina[moneda].minimo) { otra.value = String(previo / 100); caja.hidden = false; abrir.hidden = true; }
        retomado = true;
      }
      pintar();
    });

    // La barra aparece cuando el botón principal queda atrás y se quita en Contratar y en el pie.
    if ("IntersectionObserver" in window) {
      const visto = { boton: true, contratar: false, pie: false };
      const ver = (clave) => (es) => {
        const x = es[es.length - 1];
        visto[clave] = clave === "boton" ? x.isIntersecting || x.boundingClientRect.top > 0 : x.isIntersecting;
        barra.hidden = visto.boton || visto.contratar || visto.pie;
      };
      new IntersectionObserver(ver("boton")).observe(dar);
      new IntersectionObserver(ver("contratar"), { rootMargin: "0px 0px -35%" }).observe($("#contratar"));
      new IntersectionObserver(ver("pie")).observe($(".pie"));
    }
  }

  /* ---------- Música ---------- */
  const lista = $("#canciones");
  if (lista) {
    const disco = $("#disco"), NS = "http://www.w3.org/2000/svg";
    const icono = () => {
      const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
      s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", "M7 4v16l13-8z"); s.append(p); return s;
    };
    const filas = D.canciones.map((c, i) => {
      const li = document.createElement("li"), b = document.createElement("button");
      const nombre = document.createElement("span"), anio = document.createElement("span");
      b.type = "button"; b.setAttribute("aria-pressed", "false");
      nombre.className = "nombre"; nombre.textContent = c.titulo; anio.className = "anio"; anio.textContent = c.anio;
      b.append(icono(), nombre, anio); li.append(b); lista.append(li);
      b.addEventListener("click", () => tocar(i));
      return b;
    });
    /** La portada gira y al otro lado está el reproductor. */
    function tocar(i) {
      const c = D.canciones[i], marco = document.createElement("iframe");
      marco.src = `https://open.spotify.com/embed/${c.spotify}?utm_source=generator`;
      marco.title = t("musica.escuchar", { titulo: c.titulo });
      marco.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      disco.replaceChildren(marco);
      disco.classList.remove("gira"); void disco.offsetWidth; disco.classList.add("gira");
      filas.forEach((f, k) => f.setAttribute("aria-pressed", String(k === i)));
      if (disco.getBoundingClientRect().top < 0) disco.scrollIntoView({ block: "center" });
    }
    pintores.push(() => {
      filas.forEach((f, i) => f.setAttribute("aria-label", `${t("musica.escuchar", { titulo: D.canciones[i].titulo })}, ${D.canciones[i].anio}`));
      const img = $("#disco-portada"); if (img) img.alt = t("musica.portada", { titulo: D.canciones[0].titulo });
    });
  }

  /* ---------- Próximas fechas ---------- */
  const enPalabras = (fecha, opciones) => new Intl.DateTimeFormat(LOCAL[idioma], { timeZone: "UTC", ...opciones }).format(new Date(`${fecha}T12:00:00Z`));
  if ($("#fechas")) pintores.push(() => {
    $("#fechas").hidden = !estado.conciertos.length;
    $("#fechas-lista").replaceChildren(...estado.conciertos.map((c) => {
      const li = document.createElement("li"), f = document.createElement("time"), l = document.createElement("span");
      f.dateTime = c.fecha; f.textContent = enPalabras(c.fecha, { weekday: "short", day: "numeric", month: "long" }) + (c.hora ? `, ${c.hora}` : "");
      l.textContent = `${c.lugar}, ${c.ciudad}`;
      li.append(f, l);
      if (/^https:\/\//.test(c.enlace || "")) {
        const a = document.createElement("a"); a.href = c.enlace; a.target = "_blank"; a.rel = "noopener"; a.textContent = t("fechas.enlace"); li.append(a);
      }
      return li;
    }));
  });

  /* ---------- Contratar ---------- */
  const pedir = $("#pedir");
  if (pedir) {
    const fecha = $("#p-fecha"), lugar = $("#p-lugar"), evento = $("#p-evento"), aviso = $("#p-aviso");
    fecha.min = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
    let falta = false;
    const pintarAviso = () => {
      const ocupada = fecha.value && estado.ocupadas.includes(fecha.value);
      aviso.textContent = falta ? t("contratar.falta") : ocupada ? t("contratar.ocupada") : "";
      aviso.hidden = !aviso.textContent;
      fecha.setAttribute("aria-invalid", String(falta && !fecha.value));
      lugar.setAttribute("aria-invalid", String(falta && !lugar.value.trim()));
    };
    [fecha, lugar].forEach((c) => c.addEventListener("input", () => { if (fecha.value && lugar.value.trim()) falta = false; pintarAviso(); }));
    pedir.addEventListener("submit", (e) => {
      e.preventDefault();
      falta = !fecha.value || !lugar.value.trim();
      pintarAviso();
      if (falta) { (fecha.value ? lugar : fecha).focus(); return; }
      window.open(wa(t("contratar.mensaje", {
        fecha: enPalabras(fecha.value, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
        lugar: lugar.value.trim(), evento: evento.selectedOptions[0].textContent,
      })), "_blank", "noopener");
    });
    pintores.push(pintarAviso);
  }

  /* ---------- Gracias ---------- */
  const gracias = $("[data-gracias]");
  if (gracias) {
    const sesion = new URLSearchParams(location.search).get("sesion") || "";
    const g = { caso: sesion ? "comprobando" : "neutro", datos: null, mandado: false };
    const nota = $("#m-nota"), forma2 = $("#mensaje");
    const pintarGracias = () => {
      const monto = g.datos ? dinero(g.datos.importe, g.datos.moneda) : "";
      $("#g-titulo").textContent = t(`gracias.${g.caso}.t`, { monto });
      $("#g-texto").textContent = t(`gracias.${g.caso}.p`, { monto });
      forma2.hidden = g.caso !== "propina" || g.mandado;
      const c = $("#g-cotizacion"); c.hidden = !g.datos?.cotizacion;
      if (g.datos?.cotizacion) c.href = `/cotizacion/?c=${encodeURIComponent(g.datos.cotizacion)}`;
    };
    pintores.push(pintarGracias);
    if (sesion) (async () => {
      // El banco puede tardar unos segundos en confirmar: se pregunta hasta cuatro veces.
      for (let i = 0; i < 4; i++) {
        if (i) await new Promise((r) => setTimeout(r, 1500 * i));
        try {
          const r = await fetch(`/api/gracias?sesion=${encodeURIComponent(sesion)}`, { signal: AbortSignal.timeout(8000) });
          if (r.status === 404 || r.status === 400) { g.caso = "neutro"; break; }
          if (!r.ok) continue;
          const d = await r.json();
          if (d.pagado) { g.datos = d; g.caso = d.tipo === "propina" ? "propina" : "anticipo"; g.mandado = Boolean(d.mensaje); break; }
          g.caso = "pendiente";
        } catch { /* se reintenta */ }
      }
      if (g.caso === "comprobando") g.caso = "neutro";
      pintarGracias();
    })();
    forma2.addEventListener("submit", async (e) => {
      e.preventDefault();
      const boton = $("button", forma2), mensaje = $("#m-texto").value.trim(), falla = $("#m-falla");
      const avisar = (clave) => { falla.textContent = clave ? t(clave) : ""; falla.hidden = !clave; };
      if (!mensaje) { avisar("gracias.mensaje.falta"); $("#m-texto").focus(); return; }
      avisar(""); boton.disabled = true; boton.setAttribute("aria-busy", "true");
      try {
        await enviar("/api/mensaje", { sesion, nombre: $("#m-nombre").value.trim(), mensaje });
        g.mandado = true; pintarGracias();
        nota.textContent = t("gracias.mensaje.listo"); nota.hidden = false; nota.focus();
      } catch { avisar("gracias.mensaje.error"); }
      boton.disabled = false; boton.setAttribute("aria-busy", "false");
    });
  }

  traducir();
  if (forma || $("#pie-correo")) consultar();
})();
