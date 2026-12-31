/*
 * Vicente Diablo · /contrataciones/. Cada púa cambia el título, el cielo, la foto, el video y lo que pide la solicitud.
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
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Mexico_City" });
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
      vieja.style.color = getComputedStyle(vieja).color; vieja.className = "sale"; vieja.setAttribute("aria-hidden", "true"); vieja.addEventListener("animationend", () => vieja.remove());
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

  /* ---------- La solicitud ---------- */
  const campo = (n) => document.getElementById(`p-${n}`);
  const boton = $("#p-enviar"), falla = $("#p-falla"), listo = $("#p-listo"), encabezado = $("#sol-pie"), resumen = $("#p-resumen");
  const DATOS = ["formato", "duracion", "hora", "aforo", "entrada", "espacio", "sonido", "hospedaje", "imagen", "trato", "porciento", "interes", "cancion", "uso", "presupuesto", "puesto", "razon", "rfc", "regimen", "cp"];
  let enviando = false, clave = "";
  const elegido = (n) => $(`input[name=${n}]:checked`, forma)?.value || "";
  const dias = () => $$("input[name=dia]:checked", forma).map((x) => x.value);
  /** Se ve, así que cuenta. Lo que no se pide a quien contrata no se manda. (Ya mandada, el formulario completo se esconde y lo suyo sigue contando.) */
  const sirve = (n) => { const tapa = campo(n).closest("[hidden]"); return !tapa || tapa === forma; };
  const valor = (n) => (!sirve(n) ? "" : n === "formato" ? elegido("formato") : campo(n).value.trim());
  const cantidad = () => { const v = valor("presupuesto").replace(/[\s$€]/g, "").replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", "."); return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN; };
  const diaMas = (f, n) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const manana = () => diaMas(hoy, 1), tope = `${Number(hoy.slice(0, 4)) + 3}${hoy.slice(4)}`; // más adelante, el año está mal escrito; el servidor usa el mismo
  const larga = (f, l, conAnio = true) => { const d = new Date(`${f}T12:00:00Z`); return isNaN(d) ? f : new Intl.DateTimeFormat(l, { timeZone: "UTC", day: "numeric", month: "long", ...(conAnio && { year: "numeric" }) }).format(d); };
  const lista = (partes, l) => { try { return new Intl.ListFormat(l).format(partes); } catch { return partes.join(", "); } };

  /** El 4 de enero de 2027 fue lunes: de ahí salen los nombres de los días en cada idioma. */
  const unDiaDe = (i) => `2027-01-${String(4 + i).padStart(2, "0")}`;

  /** Lo que se ve depende de quién contrata, de cuántos días son y de cómo se paga. */
  function acomodar() {
    const p = para(), conFechas = p !== "disquera", modo = conFechas ? elegido("modo") : "sin", trato = campo("trato");
    const ver = (n, si) => { const e = campo(n); (e.matches("fieldset, div") ? e : e.closest(".campo")).hidden = !si; };
    $$("main [data-para]").forEach((e) => { e.hidden = !e.dataset.para.split(" ").includes(p); });
    // Una disquera no pide un día: su «para cuándo» va con la propuesta y el grupo de fechas no hace falta.
    const plazo = campo("cuando").closest(".campo");
    if (conFechas) campo("hora").closest(".campo").before(plazo); else campo("uso").closest(".campo").after(plazo);
    campo("modo").closest(".grupo").hidden = !conFechas;
    ver("desde", modo !== "sin"); ver("hasta", /varios|semana/.test(modo)); ver("dias", modo === "semana"); ver("cuando", modo === "sin");
    ver("porciento", /orcentaje/.test(trato.value) && sirve("trato"));
    ver("fiscal", campo("factura").checked);
    // Los campos van en filas parejas: con tres, tres columnas; si sobra uno, ocupa la fila.
    $$(".datos", forma).forEach((g) => {
      const suyos = [...g.children].filter((e) => e.matches(".campo:not(.campo-ancho)") && !e.hidden);
      g.dataset.n = suyos.length; suyos.forEach((e, i) => e.classList.toggle("ultimo", suyos.length % 2 === 1 && i === suyos.length - 1));
    });
    ocupado();
  }
  function pintarSolicitud() {
    const p = para(), modo = p === "disquera" ? "sin" : elegido("modo");
    acomodar();
    const texto = (n, claveTexto) => { $(`#p-${n}-d`).textContent = t(claveTexto); };
    texto("empresa", `sol.empresa.${p}`); texto("desde", modo === "uno" ? "sol.desde.uno" : "sol.desde"); texto("cuando", p === "disquera" ? "sol.cuando.disquera" : "sol.cuando");
    const pide = (n, falta) => { campo(n).setAttribute("aria-required", String(falta)); $(".opcional", campo(n).closest(".campo")).hidden = falta; };
    pide("hasta", modo === "varios"); pide("cuando", p !== "disquera");
    $("#sol-t").textContent = segun("sol.titulo"); $("#g-evento").textContent = segun("sol.evento");
    $$("input[name=dia]", forma).forEach((x, i) => { const f = unDiaDe(i), nombre = x.nextElementSibling; nombre.textContent = enPalabras(f, { weekday: "short" }).replace(".", ""); x.setAttribute("aria-label", enPalabras(f, { weekday: "long" })); });
    ["desde", "hasta"].forEach((n) => { campo(n).max = tope; });
    const de = campo("desde").value; campo("desde").min = manana(); campo("hasta").min = de.length === 10 && de >= manana() && de < tope ? diaMas(de, 1) : manana();
    $("#p-listo-p").textContent = t("sol.listo.p", { correo: valor("correo") }); $("#p-listo-r").textContent = enUnRenglon(); // la confirmación también cambia de idioma
    boton.textContent = enviando ? t("sol.enviando") : segun("frase.boton"); boton.setAttribute("aria-busy", String(enviando));
    resumir();
  }
  /** Los días ya vendidos o cerrados salen de la agenda. Se avisa; la solicitud se puede mandar igual. */
  function ocupado() {
    const suyo = sirve("desde") && elegido("modo") === "uno" && estado.ocupadas.includes(campo("desde").value);
    $("#p-ocupado").hidden = !suyo;
  }

  /** Cuándo es, en palabras. Con `l` en español va a Vicente; en el idioma de la página, al resumen. */
  function cuando(l, frase) {
    if (para() === "disquera" || elegido("modo") === "sin") return valor("cuando");
    // El año se dice una vez si es el mismo.
    const inicio = valor("desde"), fin = valor("hasta"), de = inicio && larga(inicio, l, inicio.slice(0, 4) !== fin.slice(0, 4)), a = fin && larga(fin, l);
    if (!de || elegido("modo") === "uno") return de;
    const tramo = a ? frase("sol.del", { a: de, b: a }) : frase("sol.desdeel", { a: de });
    if (elegido("modo") !== "semana") return tramo;
    const nombres = $$("input[name=dia]", forma).map((x, i) => x.checked && new Intl.DateTimeFormat(l, { timeZone: "UTC", weekday: "long" }).format(new Date(`${unDiaDe(i)}T12:00:00Z`))).filter(Boolean);
    return [lista(nombres, l), tramo].filter(Boolean).join(", ");
  }
  const enEspanol = (claveTexto, v) => Object.entries(v).reduce((s, [k, x]) => s.replace(`{${k}}`, x), window.VD_TEXTOS_MAS.es[claveTexto]);
  const visto = (n) => { if (!sirve(n) || !valor(n)) return ""; const e = campo(n); return n === "formato" ? $("input[name=formato]:checked", forma).nextElementSibling.textContent : e.options ? e.selectedOptions[0].textContent : e.value.trim(); };
  /** Lo pedido en un renglón, para revisarlo antes de mandarlo. Aparece cuando ya hay algo que revisar. */
  function enUnRenglon() {
    const dinero = cantidad(), partes = [[visto("empresa"), visto("ciudad")].filter(Boolean).join(", "), visto("interes"), visto("cancion"), cuando(VD.local, t), visto("hora"), valor("formato") !== "Que él proponga" && visto("formato"), visto("duracion"), visto("aforo") && `${$("#p-aforo-d").textContent}, ${visto("aforo").toLowerCase()}`, [visto("trato"), valor("porciento") && `${valor("porciento")} %`].filter(Boolean).join(", "), dinero > 0 && VD.dinero(Math.round(dinero * 100), campo("moneda").value.toLowerCase())];
    return partes.filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1)).join(". ").replace(/\.?$/, ".");
  }
  function resumir() {
    resumen.hidden = !(valor("empresa") && (valor("ciudad") || valor("interes")) && (cuando(VD.local, t) || para() === "disquera"));
    if (!resumen.hidden) $("p", resumen).textContent = enUnRenglon();
  }

  /* ---------- Lo que falta ---------- */
  const corto = (n) => () => sirve(n) && valor(n).length < 2, fechaMala = (n) => sirve(n) && (campo(n).validity.badInput || !valor(n)), fuera = (n) => valor(n).length > 10 || valor(n) > tope;
  const mal = {
    empresa: corto("empresa"), interes: () => sirve("interes") && !valor("interes"), ciudad: corto("ciudad"),
    dias: () => sirve("dias") && !dias().length,
    desde: () => fechaMala("desde") || (sirve("desde") && (valor("desde") < manana() || fuera("desde"))),
    hasta: () => sirve("hasta") && (elegido("modo") === "varios" || campo("hasta").value || campo("hasta").validity.badInput ? fechaMala("hasta") || valor("hasta") <= valor("desde") || fuera("hasta") : false),
    cuando: () => para() !== "disquera" && corto("cuando")(), hora: () => sirve("hora") && campo("hora").validity.badInput,
    porciento: () => sirve("porciento") && !(/^\d{1,3}$/.test(valor("porciento")) && Number(valor("porciento")) >= 1 && Number(valor("porciento")) <= 100),
    presupuesto: () => Boolean(valor("presupuesto")) && !(cantidad() > 0), nombre: corto("nombre"),
    correo: () => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor("correo")),
    telefono: () => { const v = valor("telefono"), n = v.replace(/\D/g, "").length; return Boolean(v) && (n < 8 || n > 15); },
  };
  const REVISA = Object.keys(mal);
  function marcar(n, esta) {
    const p = $(`#p-${n}-f`), e = campo(n);
    (n === "dias" ? $$("input", e) : [e]).forEach((x) => x.setAttribute("aria-invalid", String(esta)));
    p.hidden = !esta; p.textContent = esta ? t(`sol.falta.${n}`) : "";
  }
  const enFalta = (n) => !$(`#p-${n}-f`).hidden;
  const ir = (n) => (n === "dias" ? $("input", campo(n)) : campo(n)).focus();
  function decir(texto) { falla.dataset.clave = texto; falla.hidden = !texto; falla.textContent = texto ? t(texto) : ""; }
  forma.addEventListener("input", (e) => {
    if (e.target.name === "para" || e.target === quien) return;
    REVISA.forEach((n) => { if (enFalta(n)) marcar(n, mal[n]()); });
    resumir(); guardar();
  });
  forma.addEventListener("change", (e) => {
    if (["modo", "trato", "factura", "desde"].includes(e.target.name)) { pintarSolicitud(); REVISA.forEach((n) => { if (enFalta(n) && !mal[n]()) marcar(n, false); }); }
    guardar();
  });

  /* ---------- Elegir ---------- */
  // Lo que se elige queda en la dirección: al recargar, al volver o al copiarla abre igual, y no como venía en el enlace.
  const direccion = () => history.replaceState(history.state, "", `${location.pathname}?para=${para()}${location.hash}`);
  const cambiar = () => { direccion(); if (!listo.hidden) otra(); REVISA.forEach((n) => marcar(n, false)); decir(""); pintarPortada(); pintarSolicitud(); };
  elecciones.forEach((r) => {
    r.addEventListener("change", cambiar);
    // Enter sobre una púa lleva a la solicitud; sin esto, el navegador intentaría mandarla vacía.
    r.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); alaSolicitud(true); } });
    // La foto se pide en cuanto alguien se acerca a la púa: al tocarla ya está.
    r.parentElement.addEventListener("pointerenter", () => traerFoto(r.value), { once: true });
  });
  quien.addEventListener("change", () => { if (elegir(quien.value)) cambiar(); });
  addEventListener("load", () => setTimeout(() => Object.keys(QUIEN).forEach(traerFoto), 1200));

  /** Lleva a la solicitud. En computadora deja el cursor en lo primero que se escribe; en el teléfono no, para que no salte el teclado. */
  function alaSolicitud(conTeclado = false) {
    if (!listo.hidden) otra();
    $("#propuesta").scrollIntoView({ block: "start" });
    if (conTeclado || (anchas.matches && conRaton.matches)) campo("empresa").focus({ preventScroll: true });
  }
  $("#proponer").addEventListener("click", (e) => { e.preventDefault(); alaSolicitud(e.detail === 0); });

  /* ---------- Lo escrito no se pierde ---------- */
  // Vive en esta pestaña y se borra al mandarla o al cerrarla.
  const LLAVE = "vd-solicitud", escribibles = () => $$("input, select, textarea", forma).filter((e) => e.name && e.name !== "para" && e.name !== "sitio" || e.id === "p-moneda");
  const nombreDe = (e) => (/radio|checkbox/.test(e.type) ? `${e.name}=${e.value}` : e.id);
  function guardar() { try { sessionStorage.setItem(LLAVE, JSON.stringify(Object.fromEntries(escribibles().map((e) => [nombreDe(e), /radio|checkbox/.test(e.type) ? e.checked : e.value])))); } catch { /* sin almacenamiento */ } }
  const olvidar = () => { try { sessionStorage.removeItem(LLAVE); } catch { /* sin almacenamiento */ } };
  let monedaTocada = false;
  try {
    const g = JSON.parse(sessionStorage.getItem(LLAVE) || "null");
    if (g) { escribibles().forEach((e) => { const v = g[nombreDe(e)]; if (v === undefined) return; if (/radio|checkbox/.test(e.type)) e.checked = v === true; else e.value = v; }); monedaTocada = true; }
  } catch { /* nada guardado */ }
  // Con una cantidad ya escrita, cambiar de idioma no la convierte en otra moneda.
  ["moneda", "presupuesto"].forEach((n) => campo(n).addEventListener("input", () => { monedaTocada = true; }));

  /* ---------- Mandar ---------- */
  /** Una clave por solicitud: si la respuesta no llega y se manda otra vez, no se guarda dos veces. */
  const nuevaClave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  forma.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (enviando) return;
    decir("");
    const faltan = REVISA.filter((n) => mal[n]());
    REVISA.forEach((n) => marcar(n, faltan.includes(n)));
    if (faltan.length) { ir(faltan[0]); return; }
    enviando = true; clave = clave || nuevaClave(); pintarSolicitud();
    const unDia = sirve("desde") && elegido("modo") === "uno", datos = Object.fromEntries(DATOS.map((n) => [n, valor(n)]).filter(([, v]) => v));
    if (datos.presupuesto) datos.presupuesto = `${cantidad().toLocaleString("es-MX", { minimumFractionDigits: cantidad() % 1 ? 2 : 0 })} ${campo("moneda").value}`;
    if (datos.porciento) datos.porciento += " %";
    if (sirve("desde") && !unDia) Object.assign(datos, { desde: valor("desde"), ...(valor("hasta") && { hasta: valor("hasta") }) });
    try {
      await VD.enviar("/api/propuesta", {
        para: para(), empresa: valor("empresa"), ciudad: valor("ciudad"), nombre: valor("nombre"), correo: valor("correo"), telefono: valor("telefono"),
        cuando: unDia ? valor("desde") : cuando("es-MX", enEspanol).replace(/^./, (x) => x.toUpperCase()),
        datos: { ...datos, factura: campo("factura").checked, mas: valor("mas") },
        idioma: VD.idioma, sitio: $("#p-sitio").value, clave,
      });
      enviando = false; clave = ""; olvidar();
      pintarSolicitud();
      forma.hidden = encabezado.hidden = true; listo.hidden = false; $("#propuesta").scrollIntoView({ block: "start" }); $("h2", listo).focus({ preventScroll: true });
    } catch (error) {
      enviando = false; pintarSolicitud();
      const campos = (error.cuerpo?.campos || []).filter((n) => mal[n] && sirve(n));
      if (error.codigo === "datos" && campos.length) { campos.forEach((n) => marcar(n, true)); ir(campos[0]); return; }
      decir(error.codigo === "ritmo" ? "sol.error.ritmo" : "sol.error"); falla.scrollIntoView({ block: "center" });
    }
  });
  function otra() {
    listo.hidden = true; forma.hidden = encabezado.hidden = false;
    // Quien escribe es la misma persona: se quedan su nombre, sus datos de contacto y los de su factura.
    const suyos = ["nombre", "puesto", "correo", "telefono", "razon", "rfc", "regimen", "cp", "moneda"].map((n) => campo(n));
    escribibles().forEach((e) => { if (suyos.includes(e)) return; if (e.options) e.selectedIndex = 0; else if (e.type === "checkbox") e.checked = false; else if (e.type === "radio") e.checked = /^(uno|Que él proponga)$/.test(e.value); else e.value = ""; });
    pintarSolicitud();
  }
  $("#p-otra").addEventListener("click", () => { otra(); $("#propuesta").scrollIntoView({ block: "start" }); campo("empresa").focus({ preventScroll: true }); });

  /* ---------- Dónde lo han programado ---------- */
  // Las fechas del panel se suman sin repetir las que ya están. «Boletos» se quita cuando la fecha pasó.
  const lugares = $("#donde-lista");
  const escritas = $$("[data-fecha]", lugares).map((e) => { if (e.dataset.fecha < hoy) $("u", e)?.remove(); return e.dataset.fecha; });
  const crear = (etiqueta, texto) => Object.assign(document.createElement(etiqueta), { textContent: texto || "" });
  function pintarFechas() {
    $$(".del-panel", lugares).forEach((e) => e.remove());
    lugares.prepend(...estado.conciertos.filter((c) => !escritas.includes(c.fecha)).map((c) => {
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
    if (!monedaTocada) campo("moneda").value = VD.moneda.toUpperCase();
    pintarPortada(); pintarSolicitud(); pintarFechas();
    if (!falla.hidden) decir(falla.dataset.clave);
    REVISA.forEach((n) => { if (enFalta(n)) marcar(n, true); });
  });
})();
