/*
 * Vicente Diablo · /contrataciones/. Cada púa cambia el título, el cielo, la foto, el video y lo que pide la carta.
 * Lo que se manda se guarda en el panel (POST /api/propuesta). Las opciones viajan en español porque quien las lee es Vicente.
 */
(function () {
  "use strict";
  const VD = window.VD, forma = document.getElementById("propuesta-forma");
  if (!VD || !forma) return;
  const { $, $$, t, estado, enPalabras, pintores, quieto } = VD, raiz = document.documentElement;
  const anchas = matchMedia("(min-width: 60rem)"), conRaton = matchMedia("(hover: hover) and (pointer: fine)");

  const MEDLEY = "jdfA8uPL8L0", MEXICO = "G_RwJUJnFCU", TITULO = { [MEDLEY]: "Medley, Diablo con Manteca", [MEXICO]: "México Canta, 2022" };
  const dos = (n, grande) => ({ src: `/images/${n}.webp`, srcset: `/images/${n}-800.webp 800w, /images/${n}.webp ${grande}w` });
  const QUIEN = {
    festival: { cielo: 5, video: MEDLEY, alt: "foto.solo" },
    casino: { cielo: 6, video: MEXICO, alt: "foto.traje", foto: dos("vicente-traje", 1333) },
    bar: { cielo: 7, video: MEDLEY, alt: "foto.bajo", foto: dos("vicente-bajo", 1280) },
    marca: { cielo: 5, video: MEDLEY, alt: "foto.mallorca", foto: { src: "/images/parada-mallorca-salsa.webp" } },
    gobierno: { cielo: 5, video: MEXICO, alt: "foto.mexico", foto: dos("vicente-mexico-canta", 1600) },
    disquera: { cielo: 8, alt: "foto.retrato", foto: dos("vicente-retrato", 1200) }, // en lugar del video, su música
  };
  const elecciones = $$("input[name=para]"), quien = $("#p-quien");
  const para = () => elecciones.find((x) => x.checked).value;
  const elegir = (valor) => { const r = elecciones.find((x) => x.value === valor); if (r) r.checked = true; return Boolean(r); };
  /** Algunos textos cambian solo para las disqueras: lo que se pide ahí es una propuesta, no una cotización. */
  const segun = (clave) => t(para() === "disquera" ? `${clave}.disquera` : clave);

  /* ---------- La primera pantalla ---------- */
  const portada = $("#portada"), titulo = $("#frase"), palabra = $("#palabra"), marco = $("#sol"), ver = $("#ver"), oir = $("#oir"), cola = VD.colaDelDiablo($("#cola"));
  const fotos = { festival: $("img", marco) };
  function traerFoto(p) {
    if (fotos[p]) return fotos[p];
    const img = new Image(), { src, srcset } = QUIEN[p].foto;
    if (srcset) { img.sizes = "(min-width: 60rem) 42vw, 70vw"; img.srcset = srcset; }
    img.src = src; img.alt = ""; img.dataset.de = p; img.decoding = "async";
    marco.insertBefore(img, ver);
    return (fotos[p] = img);
  }
  /** El título ocupa todo el ancho en computadora: se mide la frase más larga del idioma, y así no cambia de tamaño al elegir. */
  function medir() {
    const m = document.createElement("span");
    m.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap"; m.setAttribute("aria-hidden", "true"); titulo.append(m);
    const em = parseFloat(getComputedStyle(m).fontSize), ancho = (s) => { m.textContent = s; return m.getBoundingClientRect().width / em + .04; };
    const largo = (antes) => Math.max(...Object.keys(QUIEN).map((p) => ancho(antes + t(`frase.${p}`)))).toFixed(2);
    const enUno = largo(`${t("frase.fija")} `), enDos = largo(""); // las dos antes de ponerlas: cambian el tamaño con el que se mide
    portada.style.setProperty("--k", enUno); portada.style.setProperty("--k1", enDos);
    m.remove();
  }
  let vista = "", idioma = "";
  function pintarPortada() {
    const p = para(), q = QUIEN[p], cambio = vista && vista !== p, texto = t(`frase.${p}`), nueva = document.createElement("span");
    if (idioma !== VD.idioma) { idioma = VD.idioma; medir(); }
    nueva.textContent = texto;
    // La frase anterior sale hacia arriba y la nueva cae en su lugar.
    if (cambio && !quieto.matches) {
      const vieja = palabra.lastElementChild;
      $$(".sale", palabra).forEach((e) => e.remove());
      vieja.style.color = getComputedStyle(palabra).color; vieja.className = "sale"; vieja.setAttribute("aria-hidden", "true"); vieja.addEventListener("animationend", () => vieja.remove());
      nueva.className = "entra"; palabra.append(nueva);
    } else palabra.replaceChildren(nueva);
    raiz.dataset.nivel = q.cielo; quien.value = p;
    const img = traerFoto(p), mostrar = () => {
      if (para() !== p) return;
      marco.dataset.foto = p;
      Object.entries(fotos).forEach(([k, i]) => { i.classList.toggle("se-ve", k === p); i.alt = k === p ? t(q.alt) : ""; });
    };
    if (img.complete || !cambio) mostrar(); else { img.addEventListener("load", mostrar, { once: true }); img.addEventListener("error", mostrar, { once: true }); }
    ver.hidden = !q.video; oir.hidden = Boolean(q.video);
    if (q.video) { ver.dataset.video = q.video; ver.href = `https://www.youtube.com/watch?v=${q.video}`; ver.setAttribute("aria-label", `${t("neg.videos")}. ${TITULO[q.video]}`); }
    $("#proponer").textContent = segun("frase.boton"); $("#nota").textContent = segun("frase.nota");
    if (cambio) { cola.mover(1); VD.cielo?.pulso(); }
    vista = p;
  }

  /* ---------- La carta ---------- */
  const campo = (n) => document.getElementById(`p-${n}`);
  const boton = $("#p-enviar"), falla = $("#p-falla"), listo = $("#p-listo"), encabezado = $("#carta-pie");
  const DATOS = ["formato", "duracion", "aforo", "sonido", "espacio", "hospedaje", "trato", "interes", "cancion", "uso", "presupuesto"];
  let enviando = false, clave = "";
  const sirve = (n) => { const c = campo(n).closest("[data-para]"); return !c || c.dataset.para.split(" ").includes(para()); };
  const valor = (n) => (sirve(n) ? campo(n).value.trim() : "");
  const sinElegir = () => $$("select", forma).forEach((s) => s.classList.toggle("vacio", !s.value));
  function pintarCarta() {
    const p = para();
    $$("main [data-para]").forEach((e) => { e.hidden = !e.dataset.para.split(" ").includes(p); });
    const frase = (n, quienPide = p) => { $(`#p-${n}-d`).textContent = t(`carta.${n}.${quienPide}`); $(`#p-${n}-q`).textContent = t(`carta.${n}.que.${quienPide}`); };
    frase("empresa"); frase("cuando"); frase("uso", p === "disquera" ? p : "marca");
    campo("cuando").setAttribute("aria-required", String(p !== "disquera"));
    // En dos columnas, lo último ocupa el lugar que quede.
    campo("mas").parentElement.classList.toggle("entero", $$(".mas .hueco:not([hidden])").length % 2 === 1);
    boton.textContent = enviando ? t("carta.enviando") : segun("frase.boton"); boton.setAttribute("aria-busy", String(enviando));
    sinElegir();
  }

  /** Un correo largo se aprieta para que se lea completo: la letra del sitio tiene anchos más angostos. */
  function ajustar(e) {
    e.style.fontStretch = "";
    for (const ancho of ["85%", "72%", "62%"]) { if (e.scrollWidth <= e.clientWidth) break; e.style.fontStretch = ancho; }
  }
  const renglones = $$("input:not([type=checkbox])", forma);
  renglones.forEach((e) => e.addEventListener("input", () => ajustar(e)));
  addEventListener("resize", () => renglones.forEach(ajustar));

  /* ---------- Lo que falta ---------- */
  const corto = (n) => () => valor(n).length < 2;
  const mal = {
    interes: () => !valor("interes"), empresa: corto("empresa"), ciudad: corto("ciudad"), cuando: corto("cuando"), nombre: corto("nombre"),
    correo: () => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor("correo")),
    telefono: () => { const v = valor("telefono"), n = v.replace(/\D/g, "").length; return Boolean(v) && (n < 8 || n > 15); },
  };
  const revisar = () => (para() === "disquera" ? ["interes", "empresa", "nombre", "correo", "telefono"] : ["empresa", "ciudad", "cuando", "nombre", "correo", "telefono"]);
  function marcar(n, esta) {
    const p = $(`#p-${n}-f`);
    campo(n).setAttribute("aria-invalid", String(esta)); p.hidden = !esta; p.textContent = esta ? t(`carta.falta.${n}`) : "";
  }
  function ir(n) { const cajon = campo(n).closest("details"); if (cajon) cajon.open = true; campo(n).focus(); }
  function decir(texto) { falla.dataset.clave = texto; falla.hidden = !texto; falla.textContent = texto ? t(texto) : ""; }
  Object.keys(mal).forEach((n) => campo(n).addEventListener("input", () => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, mal[n]()); }));
  forma.addEventListener("change", sinElegir);

  /* ---------- Elegir ---------- */
  // Lo que se elige queda en la dirección: al recargar, al volver o al copiarla abre igual, y no como venía en el enlace.
  const direccion = () => history.replaceState(history.state, "", `${location.pathname}?para=${para()}${location.hash}`);
  const cambiar = () => { direccion(); if (!listo.hidden) otra(); Object.keys(mal).forEach((n) => marcar(n, false)); decir(""); pintarPortada(); pintarCarta(); };
  elecciones.forEach((r) => {
    r.addEventListener("change", cambiar);
    // Enter sobre una púa lleva a la carta; sin esto, el navegador intentaría mandarla vacía.
    r.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); alaCarta(true); } });
    // La foto se pide en cuanto alguien se acerca a la púa: al tocarla ya está.
    r.parentElement.addEventListener("pointerenter", () => traerFoto(r.value), { once: true });
  });
  quien.addEventListener("change", () => { if (elegir(quien.value)) cambiar(); });
  addEventListener("load", () => setTimeout(() => Object.keys(QUIEN).forEach(traerFoto), 1200));

  /** Lleva a la carta. En computadora deja el cursor en el primer renglón que se escribe; en el teléfono no, para que no salte el teclado. */
  function alaCarta(conTeclado = false) {
    if (!listo.hidden) otra();
    $("#propuesta").scrollIntoView({ block: "start" });
    if (conTeclado || (anchas.matches && conRaton.matches)) campo("empresa").focus({ preventScroll: true });
  }
  $("#proponer").addEventListener("click", (e) => { e.preventDefault(); alaCarta(e.detail === 0); });

  /* ---------- Mandar ---------- */
  /** Una clave por propuesta: si la respuesta no llega y se manda otra vez, no se guarda dos veces. */
  const nuevaClave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  forma.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (enviando) return;
    decir("");
    const faltan = revisar().filter((n) => mal[n]());
    revisar().forEach((n) => marcar(n, faltan.includes(n)));
    if (faltan.length) { ir(faltan[0]); return; }
    enviando = true; clave = clave || nuevaClave(); pintarCarta();
    try {
      await VD.enviar("/api/propuesta", {
        para: para(), empresa: valor("empresa"), ciudad: valor("ciudad"), cuando: valor("cuando"), nombre: valor("nombre"), correo: valor("correo"), telefono: valor("telefono"),
        datos: { ...Object.fromEntries(DATOS.map((n) => [n, valor(n)]).filter(([, v]) => v)), factura: sirve("factura") && campo("factura").checked, mas: valor("mas") },
        idioma: VD.idioma, sitio: $("#p-sitio").value, clave,
      });
      enviando = false; clave = ""; pintarCarta();
      forma.hidden = encabezado.hidden = true; listo.hidden = false; $("#propuesta").scrollIntoView({ block: "start" }); $("h2", listo).focus({ preventScroll: true });
    } catch (error) {
      enviando = false; pintarCarta();
      const campos = (error.cuerpo?.campos || []).filter((n) => mal[n]);
      if (error.codigo === "datos" && campos.length) { campos.forEach((n) => marcar(n, true)); ir(campos[0]); return; }
      decir(error.codigo === "ritmo" ? "carta.error.ritmo" : "carta.error"); falla.scrollIntoView({ block: "center" });
    }
  });
  function otra() {
    listo.hidden = true; forma.hidden = encabezado.hidden = false;
    // Quien escribe es la misma persona: se quedan su nombre y sus datos de contacto.
    ["empresa", "ciudad", "cuando", "mas", ...DATOS].forEach((n) => { if (campo(n).options) campo(n).selectedIndex = 0; else campo(n).value = ""; });
    campo("factura").checked = false; pintarCarta(); renglones.forEach(ajustar);
  }
  $("#p-otra").addEventListener("click", () => { otra(); $("#propuesta").scrollIntoView({ block: "start" }); campo("empresa").focus({ preventScroll: true }); });

  /* ---------- Dónde lo han programado ---------- */
  // Las fechas del panel se suman sin repetir las que ya están. «Boletos» se quita cuando la fecha pasó.
  const lista = $("#donde-lista"), hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Mexico_City" });
  const escritas = $$("[data-fecha]", lista).map((e) => { if (e.dataset.fecha < hoy) $("u", e)?.remove(); return e.dataset.fecha; });
  const crear = (etiqueta, texto) => Object.assign(document.createElement(etiqueta), { textContent: texto || "" });
  function pintarFechas() {
    $$(".del-panel", lista).forEach((e) => e.remove());
    lista.prepend(...estado.conciertos.filter((c) => !escritas.includes(c.fecha)).map((c) => {
      const li = crear("li"), conEnlace = /^https:\/\//.test(c.enlace || ""), a = crear(conEnlace ? "a" : "div"), datos = crear("span");
      li.className = "del-panel"; datos.append(crear("span", enPalabras(c.fecha, { day: "numeric", month: "long", year: "numeric" })));
      if (conEnlace) { a.href = c.enlace; a.target = "_blank"; a.rel = "noopener"; if (c.fecha >= hoy) datos.append(crear("u", t("fechas.enlace"))); }
      a.append(crear("b", `${c.lugar}, ${c.ciudad}`), datos); li.append(a); return li;
    }));
  }

  elegir(VD.consulta.get("para"));
  if (location.search) direccion();
  document.fonts?.ready.then(medir);
  pintores.push(() => {
    pintarPortada(); pintarCarta(); pintarFechas();
    if (!falla.hidden) decir(falla.dataset.clave);
    Object.keys(mal).forEach((n) => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, true); });
  });
})();
