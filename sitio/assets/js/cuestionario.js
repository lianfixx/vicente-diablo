/*
 * Vicente Diablo · cuestionario (/cuestionario/#token). Una pregunta por pantalla; las preguntas están en preguntas.js.
 * Guarda solo después de cada cambio y manda nada más las preguntas que cambiaron aquí, con lo que sabía que había antes:
 * si otra ventana cambió la misma, se juntan las dos respuestas y nada se pierde. Si se va la conexión, lo escrito se queda en este teléfono hasta que se pueda guardar.
 * El token se queda en la dirección a propósito: con el mismo enlace se vuelve y se sigue.
 */
(() => {
  "use strict";
  const $ = (s, en = document) => en.querySelector(s);
  const { aplica, guardada, aMedias, camposDe, leFalta, dudas, tabla, porMandar, variosDias, filaEn, dias, cantidad, dinero, unir, marcaDe, CONFIANZA, DIAS_PERSONAL, PUBLICA, PRIVADA, EUROPA } = VD_REGLAS;
  const contenido = $("#contenido"), sigue = $("#sigue"), atras = $("#atras"), falla = $("#falla");
  const PENDIENTE = "vd-cuestionario-cambios";
  const token = location.hash.slice(1);
  let R = {}, terminado = false; // respuestas y si ya las envió
  let borra = "";                // hasta qué día se queda lo personal que ya envió
  let servidor = {};             // lo último que se sabe que tiene el servidor
  let pendientes = {};           // pregunta → { valor (null si se borró), antes: [lo que tenía o pudo quedar en el servidor] }
  let paso = "inicio";           // "inicio", el id de una pregunta, "revision" o "fin"
  let iba = "";                  // la última que contestaba de corrido, para volver a ella desde «Lo que llevas»
  let regreso = [];              // a dónde volver al corregir: [["revision", pregunta], ["tabla", pregunta]]

  /* Que el «%» nunca caiga solo en el renglón de abajo. */
  const pegado = (x) => x.replace(/(\d) %/g, "$1\u00a0%");
  function h(tag, atributos = {}, ...hijos) {
    const n = document.createElement(tag);
    let valor;
    for (const [k, v] of Object.entries(atributos)) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "value") valor = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...hijos.flat(Infinity).filter((x) => x != null && x !== false && x !== "").map((x) => (typeof x === "string" ? pegado(x) : x)));
    if (valor !== undefined) n.value = valor;
    return n;
  }
  /* Respaldo en este teléfono. Otra ventana puede tener ahí lo suyo, así que cada quien toca solo sus preguntas. */
  const local = {
    leer() { try { return JSON.parse(localStorage.getItem(PENDIENTE)) || {}; } catch { return {}; } },
    cabe: true, // si este teléfono no deja guardar nada, lo escrito solo vive mientras la página siga abierta
    poner(v) { try { if (Object.keys(v).length) localStorage.setItem(PENDIENTE, JSON.stringify(v)); else localStorage.removeItem(PENDIENTE); this.cabe = true; } catch { this.cabe = false; } },
    respaldar() { this.poner({ ...this.leer(), ...pendientes }); },
    quitar(ids) { const v = this.leer(); for (const id of ids) delete v[id]; this.poner(v); },
  };
  /* Compara respuestas sin importar el orden de sus campos. */
  const enOrden = (v) => (Array.isArray(v) ? v.map(enOrden) : v && typeof v === "object" ? Object.keys(v).sort().map((k) => [k, enOrden(v[k])]) : v ?? null);
  const igual = (a, b) => JSON.stringify(enOrden(a)) === JSON.stringify(enOrden(b));
  /* Un comentario acompaña a la respuesta, no la sustituye. */
  const sinComentario = (v) => (v && typeof v === "object" ? { ...v, comentario: "" } : v);
  const contestada = (p) => (guardada(p, R) ? !aMedias(p, R) : !!VD_ENPALABRAS(p, sinComentario(R[p.id]), R));
  /* Para el avance solo cuenta lo que ya quedó completo, así que llega a 100 % cuando de verdad no falta nada. Las que se pueden saltar cuentan si las contestó. */
  const completa = (p) => contestada(p) && !leFalta(p, R), llevan = (l) => l.filter((p) => p.obligatoria || contestada(p));
  /* Solo cuenta lo que le toca contestar; cambia con sus respuestas. */
  const lasSuyas = () => VD_PREGUNTAS.filter((p) => aplica(p, R));
  const faltantes = () => lasSuyas().filter((p) => leFalta(p, R));

  /* ---------- Guardado ---------- */
  let enCurso = null, espera, reintento;
  let dudoso = false; // falló un envío: antes del siguiente se vuelve a leer lo que tiene el servidor
  const hayPendientes = () => Object.keys(pendientes).length > 0;
  const estado = (texto, mal) => { const g = $("#guardado"); if (g.textContent !== texto) g.textContent = texto; g.classList.toggle("mal", !!mal); };
  const sinRed = () => (local.cabe ? "Sin conexión. Lo que escribes se queda en este teléfono y se guarda solo cuando vuelva." : "Sin conexión. No cierres esta página hasta que vuelva, para no perder lo que escribiste.");
  const avisa = (texto) => { if (falla.textContent !== texto) falla.textContent = texto; falla.hidden = !texto; };
  const sinAcceso = (r) => r.status === 401 || r.status === 404;
  /* Trae lo guardado; devuelve null si el enlace ya no sirve. */
  async function traer() {
    const r = await fetch("/api/cuestionario", { headers: { Authorization: `Bearer ${token}` } });
    if (sinAcceso(r)) return null;
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  function recibir({ respuestas, terminado: ya, borra: hasta }) {
    servidor = respuestas && typeof respuestas === "object" && !Array.isArray(respuestas) ? respuestas : {};
    terminado ||= !!ya; borra = hasta || borra;
  }
  async function leerServidor() { const d = await traer(); if (d) recibir(d); return !!d; }
  /* Lo que se marcó o se quitó aquí, encima de lo que hay allá. Sirve para opciones y para fechas. */
  function juntarLista(base, aqui, alla) {
    const esta = (l, x) => l.some((y) => igual(x, y));
    return [...alla.filter((x) => esta(aqui, x) || !esta(base, x)), ...aqui.filter((x) => !esta(alla, x) && !esta(base, x))];
  }
  /* La misma pregunta cambió en dos ventanas: campo por campo vale el cambio de cada una, y si es el mismo campo, lo que se acaba de escribir aquí. */
  function juntar(id, base, aqui, alla) {
    if (alla == null || igual(aqui, alla)) return aqui ?? null;
    if (aqui == null) return alla; // la quitó aquí y la cambiaron allá: se queda lo escrito
    const p = VD_PREGUNTAS.find((x) => x.id === id), esLista = Array.isArray;
    if (esLista(aqui) && esLista(alla)) return juntarLista(esLista(base) ? base : [], aqui, alla);
    if (typeof aqui === "string" && typeof alla === "string") return id[0] === "_" || aqui.includes(alla) ? aqui : alla.includes(aqui) ? alla : `${alla}\n${aqui}`;
    if (typeof aqui !== "object" || typeof alla !== "object" || ["confirma", "tabla"].includes(p?.tipo)) return aqui;
    const antes = base && typeof base === "object" ? base : {}, todo = {};
    for (const k of new Set([...Object.keys(alla), ...Object.keys(aqui)])) {
      const [a, b, c] = [antes[k], aqui[k], alla[k]];
      if (igual(b, a)) todo[k] = c; else if (igual(c, a)) todo[k] = b;
      else if (esLista(b) && esLista(c)) { const sola = k === "ops" ? p?.sola : p?.campos?.find((x) => x.id === k)?.sola, l = juntarLista(esLista(a) ? a : [], b, c); todo[k] = l.length > 1 && l.some((x) => sola?.includes(x)) ? b : l; }
      else todo[k] = b ?? c;
      if (nada(todo[k])) delete todo[k];
    }
    return todo;
  }
  /* Pone lo del servidor y encima lo que aquí falta guardar. Devuelve si cambió lo que está a la vista. */
  function conciliar(lista) {
    const veia = R[paso];
    R = { ...servidor }; pendientes = {};
    for (const [id, p] of Object.entries(lista)) {
      const cambiada = !p.antes?.some((v) => igual(servidor[id], v)), oculta = !!servidor._guardadas?.includes(id);
      if (oculta && cambiada && !p.fallo) { local.quitar([id]); continue; } // el servidor no enseña lo suyo: vale la que está allá, salvo lo que aquí no se alcanzó a guardar
      const valor = cambiada && !oculta ? juntar(id, p.antes?.[0], p.valor, servidor[id]) : p.valor;
      if (igual(servidor[id], valor)) { local.quitar([id]); continue; }
      pendientes[id] = cambiada && !oculta ? { ...p, valor, antes: [servidor[id] ?? null] } : p;
      if (valor == null) delete R[id]; else R[id] = valor;
    }
    local.respaldar();
    return !igual(veia, R[paso]);
  }
  /* Lo personal se junta con lo que ya haya: lo que borró o desmarcó se manda en null, salvo donde no está viendo lo que tenía. */
  function completo(id, valor) {
    const p = VD_PREGUNTAS.find((x) => x.id === id);
    return !p?.borra || !valor || typeof valor !== "object" || R._guardadas?.includes(id) ? valor : { ...(p.tipo === "varias" && { ops: null }), ...Object.fromEntries((p.campos || []).map((c) => [c.id, null])), comentario: null, ...valor };
  }
  /* Lo que borró donde no ve lo que ya había no se manda, para no quitar toda su respuesta. */
  const vacia = (id, p) => p.valor == null && !!R._guardadas?.includes(id);
  function enviar(lista, { fin, ...mas } = {}) {
    const cambios = {}, vio = {};
    for (const [id, p] of Object.entries(lista)) {
      if (!vacia(id, p)) cambios[id] = completo(id, p.valor);
      if (id[0] !== "_" && cambios[id] !== undefined && !p.encima) vio[id] = p.antes.slice();
      p.antes = [p.antes[0], ...p.antes.slice(1).slice(-2), p.valor]; // aunque no llegue la respuesta, pudo guardarse
    }
    return fetch("/api/cuestionario", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ cambios, vio, ...(fin && { terminado: true }) }), ...mas });
  }
  function cambio(id) {
    if (!pendientes[id] && igual(R[id] ?? null, servidor[id] ?? null)) return; // eligió otra vez lo mismo
    // Lo que contesta otra vez encima de algo que aquí no se ve cuenta como sin guardar hasta que el servidor diga que sí.
    pendientes[id] = { valor: R[id] ?? null, antes: pendientes[id]?.antes || [servidor[id] ?? null], ...((pendientes[id]?.fallo || R._guardadas?.includes(id)) && { fallo: true }), ...((pendientes[id] ? pendientes[id].encima : R._guardadas?.includes(id)) && { encima: true }) };
    local.respaldar(); // aunque el teléfono cierre la página de golpe
    clearTimeout(espera); espera = setTimeout(guardar, 900);
  }
  /* Lo personal que no ha terminado se sigue abriendo en este teléfono aunque ya lo haya enviado. */
  function quedaAMedias(p, si) {
    if (!p.borra || aMedias(p, R) === si) return;
    R._medias = [...(R._medias || []).filter((x) => x !== p.id), ...(si ? [p.id] : [])]; cambio("_medias");
  }
  /* Devuelve true si todo lo escrito quedó en el servidor. Con «fin» además avisa que ya terminó. */
  async function guardar({ fin } = {}) {
    clearTimeout(espera); clearTimeout(reintento);
    while (enCurso) await enCurso;
    if (!hayPendientes() && !fin) return true;
    enCurso = mandar(fin);
    const bien = await enCurso;
    enCurso = null;
    // Si algo había cambiado en otra ventana, ya están juntas y se mandan otra vez; hasta entonces no queda como enviado.
    return bien === "juntas" ? guardar({ fin }) : bien && hayPendientes() ? guardar() : bien;
  }
  const fallaron = () => { for (const p of Object.values(pendientes)) p.fallo = true; local.respaldar(); };
  async function mandar(fin) {
    const noSirvio = () => { fallaron(); estado("Falta guardar", true); avisa(`Este enlace ya no sirve. Pide otro a quien te lo pasó. ${local.cabe ? "Lo que escribiste sigue en este teléfono." : "No cierres esta página, para no perder lo que escribiste."}`); return false; };
    let lista, r;
    try {
      if (dudoso) { if (!await leerServidor()) return noSirvio(); if (conciliar(pendientes)) repintar(); }
      lista = { ...pendientes };
      r = await enviar(lista, { fin });
      if (sinAcceso(r)) return noSirvio();
      if (r.status === 413) { fallaron(); estado("Falta guardar", true); avisa("Escribiste más de lo que cabe. Acorta la última respuesta."); return false; }
      if (!r.ok) throw new Error(String(r.status));
    } catch {
      dudoso = true; fallaron();
      estado("Falta guardar", true); avisa(sinRed());
      reintento = setTimeout(guardar, 8000);
      return false;
    }
    dudoso = false;
    const { no_quitadas = [], cambiadas = {} } = await r.json().catch(() => ({})), quedan = [...no_quitadas, ...Object.keys(lista).filter((id) => vacia(id, lista[id]))];
    let juntas = false;
    for (const [id, p] of Object.entries(lista)) {
      if (id in cambiadas) { // otra ventana la cambió y el servidor no la pisó
        const alla = cambiadas[id], aqui = R[id] ?? null, valor = juntar(id, p.antes[0], aqui, alla);
        servidor[id] = alla; if (valor == null) delete R[id]; else R[id] = valor;
        if (igual(valor, alla)) delete pendientes[id]; else pendientes[id] = { valor, antes: [alla] };
        juntas = true;
        if (id === paso && !igual(valor, aqui)) { repintar(); cruzada = true; }
        continue;
      }
      if (!vacia(id, p) && !no_quitadas.includes(id)) servidor[id] = p.valor;
      // Si se siguió escribiendo mientras se guardaba, esa pregunta queda pendiente.
      if (pendientes[id] === p) delete pendientes[id]; else pendientes[id].antes = [p.valor];
    }
    local.quitar(Object.keys(lista)); if (hayPendientes()) local.respaldar();
    if (juntas) return "juntas";
    estado("Guardado"); avisa(quedan.length ? (quedan.includes(paso) ? "Aquí no se puede borrar. Escribe encima." : "Lo que borraste sigue guardado.") : cruzada ? "También la contestaste en otra ventana. Juntamos las dos, revísala." : "");
    cruzada = false;
    return true;
  }
  let cruzada = false; // la que está a la vista cambió en otra ventana
  /* Al volver a esta ventana se trae lo que se haya contestado en otra. */
  let leyendo = false;
  async function ponerAlDia() {
    if (!listo || leyendo || enCurso) return;
    if (hayPendientes()) return void guardar();
    leyendo = true;
    try {
      const d = await traer();
      // Si mientras tanto escribió algo, al guardarlo se junta.
      if (d && !enCurso && !hayPendientes()) { const tenia = { ...R }; recibir(d); conciliar({}); if (!igual({ ...tenia, _paso: "" }, { ...R, _paso: "" })) repintar(); }
    } catch { /* sin conexión: se queda como estaba */ }
    leyendo = false;
  }
  addEventListener("online", () => guardar());
  /* Al esconderse la página puede cerrarse: se manda sin esperar respuesta y se respalda. */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return void ponerAlDia();
    if (!hayPendientes()) return;
    if (!dudoso) enviar(pendientes, { keepalive: true }).catch(() => {});
    fallaron();
  });
  addEventListener("focus", ponerAlDia);
  addEventListener("pageshow", (e) => { if (e.persisted) ponerAlDia(); });

  /* ---------- Controles ---------- */
  const LARGO = 1000; // con todo lleno, las respuestas siguen cabiendo en los 200 KB del servidor
  const limpio = (v) => (typeof v === "string" ? v.trim() : "");
  const nada = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);
  /* Lo que ya viene escrito vale como respuesta cuando toca «Siguiente», no antes. */
  const suya = (p) => R[p.id] ?? p.puesto ?? {};
  function poner(p, valor) {
    if (nada(valor)) delete R[p.id]; else R[p.id] = valor;
    quedaAMedias(p, !nada(valor) || (!!R._guardadas?.includes(p.id) && servidor[p.id] != null)); cambio(p.id); rotular();
  }
  function parte(p, clave, valor) {
    const v = { ...suya(p) };
    if (nada(valor)) delete v[clave]; else v[clave] = valor;
    poner(p, Object.keys(v).length || p.puesto ? v : null); // si borró lo que ya venía, no regresa
  }
  let condicionales = [];    // [nodo, si se ve] de la pregunta a la vista
  let cuentas = [];          // [nodo, qué dice ahora]: las cuentas que cambian mientras contesta
  let contar = () => {};
  let abrirFila = () => {};  // abre la fecha que tiene una duda

  function escrito({ id, etiqueta, oculta, ayuda, tipo, signo, autocompletar, maximo, valor, alCambiar, descrito, cuenta }) {
    const largo = tipo === "largo", moneda = { pesos: "$", euros: "€" }[tipo], cifra = moneda || tipo === "numero" || tipo === "horas";
    // Con comas se nota un cero de más.
    const bonito = (v) => (moneda && cantidad(v) ? dinero(cantidad(v)).slice(1) : v || "");
    const datos = { id, value: bonito(valor), "aria-describedby": [ayuda && `${id}-ayuda`, cuenta?.id, descrito].filter(Boolean).join(" ") || null, autocomplete: autocompletar || "off", maxlength: maximo || (largo ? LARGO : cifra ? 20 : 120), oninput: (e) => alCambiar(e.currentTarget.value) };
    const c = largo ? h("textarea", { rows: 4, ...datos })
      : h("input", { type: tipo === "correo" ? "email" : tipo === "telefono" ? "tel" : "text", inputmode: cifra ? "decimal" : null, autocapitalize: tipo === "correo" ? "off" : null, onblur: moneda && ((e) => { e.currentTarget.value = bonito(e.currentTarget.value); }), ...datos });
    const caja = moneda || signo ? h("div", { class: `con-signo${signo ? " despues" : ""}` }, h("span", { "aria-hidden": "true" }, moneda || signo), c) : c;
    return h("div", { class: moneda || signo || tipo === "numero" ? "campo cifra" : "campo", "data-campo": id }, h("label", { for: id, class: oculta ? "oculto" : null }, etiqueta), ayuda && h("p", { class: "ayuda", id: `${id}-ayuda` }, ayuda), cuenta, caja);
  }
  /* Opciones cortas en renglón. «columnas» son las que caben en celular; en pantalla ancha van todas juntas. */
  function toques({ id, etiqueta, ayuda, opciones, columnas, varias, sola, valor, alCambiar, cuenta }) {
    const caja = h("div", { class: columnas === 1 ? "toques lista" : "toques", style: columnas ? `--b: ${Math.ceil(100 / (columnas + 1)) + 1}%` : null });
    caja.append(...opciones.map((o) => {
      const [v, corta] = [].concat(o), seVe = corta || v;
      return h("label", { class: "toque" }, h("input", { type: varias ? "checkbox" : "radio", class: "oculto", name: id, value: v, checked: varias ? valor?.includes(v) : valor === v, onchange: (e) => alCambiar(varias ? marcadas(caja, e.currentTarget, sola) : v) }),
        h("span", { "aria-hidden": seVe !== v ? "true" : null }, seVe), seVe !== v && h("span", { class: "oculto" }, v));
    }));
    return h("fieldset", { class: "campo", "data-campo": id, "aria-describedby": ayuda ? `${id}-ayuda` : null }, h("legend", {}, etiqueta), ayuda && h("p", { class: "ayuda", id: `${id}-ayuda` }, ayuda), caja, cuenta);
  }
  /* Lo marcado después de tocar una casilla: las de «sola» («Ninguna») quitan a las demás, y al revés. */
  function marcadas(caja, tocada, sola = []) {
    const todas = [...caja.querySelectorAll("input")];
    if (tocada.checked) for (const c of todas) if (c !== tocada && (sola.includes(c.value) || sola.includes(tocada.value))) c.checked = false;
    return todas.filter((c) => c.checked).map((c) => c.value);
  }
  function campos(p) {
    return (p.campos || []).map((c) => {
      const comun = { ...c, ...(c.sin && { opciones: c.opciones.filter((o) => !c.sin(R, [].concat(o)[0])) }), id: `r-${c.id}`, valor: suya(p)[c.id], alCambiar: (v) => parte(p, c.id, v), etiqueta: c.rotulo?.(R, c) || c.etiqueta };
      const cuenta = c.vivo && h("p", { class: "ayuda cuenta", id: `r-${c.id}-cuenta` });
      if (cuenta) cuentas.push([cuenta, () => c.vivo(R, suya(p), c)]);
      const nodo = c.opciones ? toques({ ...comun, cuenta, varias: c.tipo === "varias" }) : escrito({ ...comun, cuenta });
      if (c.si) condicionales.push([nodo, () => camposDe(p, R, suya(p)).includes(c)]);
      return nodo;
    });
  }
  /* Lo que vio, tal cual, y cuándo contestó. Repetir el mismo sí no cambia la fecha del primero. */
  function acepta(p, dato, boton) {
    const v = R[p.id];
    if (v?.ok !== true || !igual(v.dato, dato)) poner(p, { ...conComentario(p), ok: true, pregunta: p.pregunta, dato, boton, cuando: new Date().toISOString() });
    avanzar();
  }

  /* En las largas, la respuesta está abajo. Mientras no se vea, el botón de la barra baja hasta ella en vez de saltarse la pregunta. */
  let porLeer = false, mira = null;
  function alFinal(nodo) {
    if (!("IntersectionObserver" in window)) return nodo;
    mira = new IntersectionObserver(([x]) => { const falta = !x.isIntersecting && x.boundingClientRect.top > 0; if (nodo.isConnected && falta !== porLeer) { porLeer = falta; rotular(); } }, { rootMargin: `0px 0px -${$("#pasos").offsetHeight || 80}px` });
    mira.observe(nodo);
    return nodo;
  }
  const bajar = () => scrollBy({ top: innerHeight * 0.7, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  const conComentario = (p) => limpio(R[p.id]?.comentario) && { comentario: R[p.id].comentario };
  /* Plegado y sin obligación. Donde ya se escribe libre no hace falta otra caja. */
  function comentario(p) {
    if (p.tipo === "texto") return null;
    const v = R[p.id]?.comentario, publica = (typeof p.publica === "function" ? p.publica(R) : p.publica);
    const caja = escrito({ id: "r-comentario", etiqueta: "Tu comentario", ayuda: publica && "Esto no se publica.", tipo: "largo", maximo: 400, valor: v, alCambiar: (x) => parte(p, "comentario", x) });
    const abre = h("button", { type: "button", class: "enlace", onclick: () => { abre.hidden = true; caja.hidden = false; $("textarea", caja).focus({ preventScroll: true }); caja.scrollIntoView({ block: "center", behavior: "instant" }); } }, "Agregar un comentario");
    $("textarea", caja).rows = 2; caja.hidden = !v; abre.hidden = !!v;
    return h("div", { class: "comentario" }, abre, caja);
  }
  const dibujar = {
    texto: (p) => escrito({ id: "r", etiqueta: p.pregunta, oculta: true, tipo: "largo", descrito: p.ayuda && "ayuda", valor: R[p.id], alCambiar: (v) => poner(p, v) }),
    confirma: (p) => {
      const [bien, mal] = p.botones || ["Sí, está bien", "Corregir"], dato = p.muestra ? p.muestra(R) : p.dato;
      const hueco = h("div", {}), si = h("button", { type: "button", class: "boton" }, bien), no = h("button", { type: "button", class: "boton-claro" }, mal);
      const pinta = (foco) => {
        const v = R[p.id], ok = v?.ok;
        si.setAttribute("aria-pressed", String(ok === true && igual(v.dato, dato))); no.setAttribute("aria-pressed", String(ok === false));
        hueco.hidden = ok !== false;
        hueco.replaceChildren(ok === false ? escrito({ id: "r", etiqueta: p.corregir, tipo: "largo", valor: v.texto, alCambiar: (x) => parte(p, "texto", x) }) : "");
        if (foco && ok === false) $("textarea", hueco).focus();
      };
      si.addEventListener("click", () => acepta(p, dato, bien));
      no.addEventListener("click", () => { poner(p, { ...conComentario(p), ...(limpio(R[p.id]?.texto) && { texto: R[p.id].texto }), ok: false, pregunta: p.pregunta, dato, boton: mal, cuando: new Date().toISOString() }); pinta(true); });
      pinta();
      return [cambioDespues(p), h("ul", { class: "conocido" }, dato.map((x) => h("li", {}, x))), p.enlace && h("p", {}, h("a", { class: "suelto", href: p.enlace[0], target: "_blank", rel: "noopener" }, p.enlace[1])),
        comentario(p), alFinal(h("div", { class: "par-botones", role: "group", "aria-label": "Tu respuesta" }, si, no)), hueco];
    },
    /* Sus precios ya calculados. Cada grupo lleva a la pregunta de donde sale y al contestarla se vuelve aquí. */
    tabla: (p) => {
      const botonDe = (g) => { const dice = g.filas.flat().includes("Falta contestar") ? "Contestar" : "Corregir"; return h("button", { type: "button", class: "enlace", "data-ir": g.ir, "aria-label": `${dice}, ${g.titulo}`, onclick: () => ir(g.ir, [...regreso, ["tabla", g.ir]]) }, dice); };
      const dato = p.muestra(R), [bien] = p.botones, listo = R[p.id]?.ok === true && igual(R[p.id].dato, dato);
      return [cambioDespues(p), h("div", { class: "tabla" }, tabla(R).map((g) => h("section", {},
        h("div", { class: "tabla-titulo" }, h("h2", {}, g.titulo), g.ir && botonDe(g)),
        g.filas.filter((x) => !Array.isArray(x)).map((x) => h("p", { class: x === "Falta contestar" ? "falla" : null }, x)),
        g.filas.some(Array.isArray) && h("dl", {}, g.filas.filter(Array.isArray).map(([que, vale]) => h("div", {}, h("dt", {}, que), h("dd", { class: { "Falta contestar": "falla", "No lo ofreces": "sin" }[vale] }, vale)))),
        g.nota && h("p", { class: "nota" }, g.nota)))),
        comentario(p), alFinal(h("button", { type: "button", class: "boton", "aria-pressed": String(listo), onclick: () => acepta(p, dato, bien) }, bien))];
    },
    una: (p) => h("div", { class: "opciones", role: "radiogroup", "aria-labelledby": "titulo" }, p.opciones.map((o) => { const mas = p.detalle?.(R, o); return h("label", {}, h("input", { type: "radio", name: "r", value: o, checked: R[p.id]?.op === o, onchange: () => parte(p, "op", o) }), h("span", {}, o, mas && h("small", {}, mas))); })),
    varias: (p) => {
      const caja = h("div", { class: "opciones", role: "group", "aria-labelledby": "titulo" }), lleno = p.tope && h("p", { class: "nota", role: "status" });
      const toca = (e) => {
        const c = e.currentTarget, van = marcadas(caja, c, p.sola), pasa = p.tope && van.length > p.tope;
        if (pasa) { c.checked = false; van.splice(van.indexOf(c.value), 1); }
        if (lleno) lleno.textContent = pasa ? "Ya van tres. Quita una para marcar otra." : "";
        parte(p, "ops", van);
      };
      caja.append(...p.opciones.filter((o) => !p.sin?.(R, o)).map((o) => h("label", {}, h("input", { type: "checkbox", value: o, checked: R[p.id]?.ops?.includes(o), onchange: toca }), h("span", {}, o))));
      return [caja, lleno];
    },
    grupo: () => null,
    filas: (p) => {
      const caja = h("div", { class: "filas-dias" }), TOPE = 40;
      let filas = [...(suya(p).filas || [])], abierta = R[p.id] == null && filas.length === 1 ? 0 : -1; // la que ya viene escrita se abre para completarla
      // Una lista vacía también es respuesta: quitó la que ya venía.
      const guarda = () => { const v = { ...suya(p), filas: filas.map((f) => Object.fromEntries(Object.entries(f).filter(([, x]) => !nada(x)))) }; poner(p, v); };
      const pinta = (foco) => {
        caja.replaceChildren(filas.length ? h("ul", { class: "filas" }, filas.map((f, i) => h("li", {}, i === abierta ? editor(f, i) : h("div", { class: "con-quitar" },
          h("div", {}, h("p", {}, filaEn(f)[0]), h("p", {}, filaEn(f)[1])), h("button", { type: "button", class: "enlace", id: `cambia-${i}`, "aria-label": `Cambiar, ${filaEn(f).join(", ")}`, onclick: () => { abierta = i; pinta(`r-que-${i}`); } }, "Cambiar"))))) : "",
        abierta < 0 && filas.length < TOPE ? h("button", { type: "button", class: "boton-claro", id: "agrega", onclick: () => { filas = [...filas, {}]; abierta = filas.length - 1; pinta(`r-que-${abierta}`); } }, filas.length ? "Agregar otra fecha" : "Agregar una fecha") : "");
        if (foco) (document.getElementById(foco) || $(`[data-campo="${foco}"] input`, caja))?.focus();
      };
      const editor = (f, i) => {
        const pon = (k, v) => { f = filas[i] = { ...f, [k]: v }; guarda(); };
        const dia = (k, etiqueta, tipo = "date") => h("div", { class: "campo", "data-campo": `r-${k}-${i}` }, h("label", { for: `r-${k}-${i}` }, etiqueta), h("input", { type: tipo, id: `r-${k}-${i}`, value: f[k] || "", oninput: (e) => pon(k, e.currentTarget.value) }));
        const texto = (k, etiqueta, maximo = 80) => escrito({ id: `r-${k}-${i}`, etiqueta, valor: f[k], maximo, alCambiar: (v) => pon(k, v) });
        const camino = (k, etiqueta) => toques({ id: `r-${k}-${i}`, etiqueta, opciones: [["Ninguno", "0"], "1", "2", "3"], valor: f[k], alCambiar: (v) => pon(k, v) });
        const cuerpo = h("div", { class: "fila-datos" });
        const segun = () => cuerpo.replaceChildren(...(!f.que ? [] : [
          variosDias(f) ? h("div", { class: "par" }, dia("desde", "Desde"), dia("hasta", "Hasta")) : dia("desde", "Día"),
          [PUBLICA, PRIVADA].includes(f.que) && texto("lugar", f.que === PUBLICA ? "Lugar" : "Lugar, si lo quieres decir"),
          ([PUBLICA, PRIVADA].includes(f.que) || f.que === EUROPA) && texto("ciudad", "Ciudad"),
          f.que === PUBLICA && [dia("hora", "Hora, si ya la sabes", "time"), texto("enlace", "Enlace de los boletos, si hay", 300)],
          [PUBLICA, PRIVADA].includes(f.que) && [camino("antes", "Días que necesitas para llegar"), camino("despues", "Días para regresar")],
        ].flat().filter(Boolean)));
        segun();
        return h("div", { class: "fila", role: "group", "aria-label": `Fecha ${i + 1}` },
          toques({ id: `r-que-${i}`, etiqueta: "¿Qué es?", columnas: 2, opciones: p.que, valor: f.que, alCambiar: (v) => { pon("que", v); segun(); } }), cuerpo,
          h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", onclick: () => { if (hayDudas(p, `-${i}`)) return; abierta = -1; if (!f.que && !f.desde) { filas = filas.filter((x) => x !== f); guarda(); } pinta("agrega"); } }, "Listo"),
            h("button", { type: "button", class: "enlace peligro", onclick: () => { filas = filas.filter((x, k) => k !== i); abierta = -1; guarda(); pinta("agrega"); } }, "Quitar esta fecha")));
      };
      abrirFila = (i) => { abierta = i; pinta(); };
      pinta();
      return caja;
    },
  };
  const cambioDespues = (p) => R[p.id]?.ok === true && leFalta(p, R) && h("p", { class: "falla", role: "status" }, "Algo cambió después de que dijiste que sí. Revísalo otra vez.");

  /* ---------- Dudas ---------- */
  /* Un precio con un cero raro, un correo incompleto o una fecha al revés se preguntan una vez; si lo deja igual, sigue. */
  const avisadas = new Set();
  function hayDudas(p, de = "") {
    contenido.querySelectorAll("[data-duda]").forEach((x) => x.remove());
    contenido.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    const nuevas = dudas(p, R).filter((d) => d.campo.endsWith(de)).map((d) => ({ ...d, clave: JSON.stringify([p.id, d, p.tipo === "filas" ? R[p.id].filas[d.campo.split("-")[1]] : R[p.id][d.campo]]) })).filter((d) => !avisadas.has(d.clave));
    if (!nuevas.length) return false;
    if (p.tipo === "filas" && !de) abrirFila(Number(nuevas[0].campo.split("-")[1]));
    let primero;
    for (const d of nuevas) {
      const caja = $(`[data-campo="r-${d.campo}"]`, contenido);
      if (!caja) continue; // está en otra fila: le toca cuando se abra
      avisadas.add(d.clave);
      const c = $("input, textarea", caja), id = `duda-${d.campo}`;
      caja.append(h("p", { class: "falla", id, "data-duda": "", role: "alert" }, d.texto));
      if (!c) continue;
      c.setAttribute("aria-invalid", "true"); c.setAttribute("aria-errormessage", id);
      caja.addEventListener("input", () => { c.removeAttribute("aria-invalid"); caja.querySelector("[data-duda]")?.remove(); }, { once: true });
      primero ||= c;
    }
    primero?.focus({ preventScroll: true }); primero?.closest("[data-campo]").scrollIntoView({ block: "center" });
    return !!primero;
  }

  /* ---------- Pantallas ---------- */
  const actual = () => VD_PREGUNTAS.find((p) => p.id === paso);
  const VOLVER = { revision: "Volver a la revisión", partes: "Volver a tus respuestas", tabla: "Volver a tus precios" };
  function rotular() {
    const p = actual();
    if (!p) return;
    const lleva = contestada(p) || (!!p.puesto && R[p.id] == null); // lo que ya viene escrito se acepta al seguir
    const a = VOLVER[regreso[regreso.length - 1]?.[0]];
    const leyendo = porLeer && !lleva, conBotones = /confirma|tabla/.test(p.tipo) && !lleva; // ahí contestan los botones de la pregunta, no el de la barra
    sigue.textContent = leyendo ? "Seguir leyendo" : a || (lleva ? "Siguiente" : p.obligatoria ? "Dejar para después" : "Saltar");
    sigue.className = (a && !conBotones) || lleva || leyendo ? "boton" : "boton-claro"; // saltar nunca llama más que contestar
    for (const [nodo, seVe] of condicionales) nodo.hidden = !seVe();
    for (const [nodo, dice] of cuentas) { nodo.textContent = pegado(dice() || ""); nodo.hidden = !nodo.textContent; }
    contar();
  }
  const dibujo = (caja, d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", caja); s.setAttribute("aria-hidden", "true"); s.innerHTML = d; return s; };
  const candado = () => dibujo("0 0 20 20", '<path fill="currentColor" d="M6 8V6a4 4 0 0 1 8 0v2h.5A1.5 1.5 0 0 1 16 9.500v7a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 4 16.500v-7A1.500 1.500 0 0 1 5.500 8H6Zm1.800 0h4.400V6a2.200 2.200 0 0 0-4.400 0v2Z"/>');
  const logo = () => { const s = dibujo("0 0 800 440", '<use href="/assets/img/logo.svg#logo"/>'); s.classList.add("logo"); return s; };
  let listo = false, pintada = 0; // si ya se vio la primera pantalla, y cuándo se pintó la de ahora
  function pantalla({ avance, pie, entrada }, ...hijos) {
    contenido.classList.toggle("entrada", !!entrada);
    $("#avance").hidden = !avance; $("#pasos").hidden = !pie; atras.hidden = paso === "partes"; if (!dudoso) avisa("");
    contenido.replaceChildren(...hijos.flat(Infinity).filter(Boolean));
    contenido.setAttribute("aria-busy", "false");
    const t = $("h1", contenido); t.tabIndex = -1; t.id = "titulo";
    scrollTo({ top: 0, behavior: "instant" });
    if (listo) t.focus({ preventScroll: true });
    listo = true; pintada = Date.now();
  }
  /* Un doble toque en «Siguiente» caía en la pregunta nueva y se la brincaba. Con teclado, detail es 0. */
  document.addEventListener("click", (e) => { if (e.detail && Date.now() - pintada < 400 && e.target.closest("main, .pasos")) { e.preventDefault(); e.stopPropagation(); } }, true);

  /* Una raya por parte, llena según lo que ya contestó. Al tocar el nombre se ven todas. */
  function avance(aqui) {
    const l = lasSuyas(), partes = [...new Set(l.map((x) => x.parte))], de = llevan(l), hechas = de.filter(completa).length, ciento = Math.floor((100 * hechas) / de.length);
    $("#donde").textContent = aqui || "Todas las partes"; $("#donde").setAttribute("aria-label", aqui ? `${aqui}, parte ${partes.indexOf(aqui) + 1} de ${partes.length}. Ver todas` : "Todas las partes"); $("#donde").disabled = !aqui;
    $("#barra").replaceChildren(...partes.map((x) => { const s = de.filter((y) => y.parte === x); return h("i", { class: x === aqui ? "aqui" : null, style: `--va: ${s.length ? Math.floor((100 * s.filter(completa).length) / s.length) : 0}%` }); }));
    $("#barra").setAttribute("aria-valuenow", ciento); $("#barra").setAttribute("aria-valuetext", `${ciento} %, ${hechas} de ${de.length}`);
    $("#ciento").textContent = aqui ? pegado(`${ciento} %`) : "";
    if (!aqui) $("#donde").textContent = pegado(`${hechas} de ${de.length}, el ${ciento} %`);
  }
  /* Sus respuestas por partes, plegadas. Sirve a la mitad para brincar y al final para revisar. */
  function porPartes(abierta) {
    const l = lasSuyas();
    return [...new Set(l.map((x) => x.parte))].map((parte) => {
      const suyas = l.filter((x) => x.parte === parte), faltan = suyas.filter((x) => leFalta(x, R)).length;
      return h("details", { class: "parte", open: parte === abierta }, h("summary", {}, h("h2", {}, parte), h("span", { class: faltan ? null : "lista" }, faltan ? `Falta${faltan > 1 ? "n" : ""} ${faltan}` : "Completa")),
        suyas.map((x) => { const falta = leFalta(x, R), dice = guardada(x, R) ? "Ya está guardada." : VD_ENPALABRAS(x, R[x.id], R);
          return h("button", { type: "button", class: "respuesta", "data-ir": x.id, onclick: () => ir(x.id, [[paso, x.id]]) }, h("strong", {}, x.pregunta), dice && h("span", { class: "dice" }, dice), (falta || !dice) && h("span", { class: falta && dice ? "falla" : "sin" }, falta || "Sin contestar")); }));
    });
  }
  /* La misma pantalla con lo que cambió en otra ventana, sin mover de lugar a quien está escribiendo. */
  function repintar() {
    const a = document.activeElement, y = scrollY, en = contenido.contains(a) && a.id, punta = en && a.selectionEnd;
    pintar(); scrollTo({ top: y, behavior: "instant" });
    const c = en && document.getElementById(en);
    if (c) { c.focus({ preventScroll: true }); try { if (punta != null) c.setSelectionRange(punta, punta); } catch { /* no es de texto */ } }
  }
  function pintar() {
    const todas = lasSuyas(), p = actual();
    condicionales = []; cuentas = []; abrirFila = contar = () => {}; mira?.disconnect(); mira = null; porLeer = false;
    if (paso === "inicio") {
      const hechas = todas.some(contestada), sigueEn = todas.find((x) => x.id === R._paso) || todas.find((x) => !contestada(x));
      return pantalla({ entrada: true }, logo(), h("h1", {}, "Hola, Vicente"), h("div", { class: "pregunta" },
        hechas ? h("p", {}, `Llevas ${llevan(todas).filter(completa).length} de ${llevan(todas).length}.`) : ["Con tus respuestas, tu página da precios, aparta fechas y cierra tratos por ti.", "Toma cerca de una hora y se guarda solo. Vuelve cuando quieras, en este mismo teléfono."].map((x) => h("p", {}, x)),
        R._borradas?.length > 0 && h("p", {}, "Lo personal que contestaste ya se borró."),
        todas.some((x) => x.borra) && h("p", { class: "con-candado" }, candado(), "Lo que lleva candado es personal. Lo lee Claude y después se borra."),
        h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: () => ir(hechas && sigueEn ? sigueEn.id : hechas ? "revision" : todas[0].id) }, hechas ? "Seguir" : "Empezar"),
          hechas && h("button", { type: "button", class: "enlace", onclick: () => ir("revision") }, "Ver lo que llevo"))));
    }
    if (paso === "fin") {
      const pide = porMandar(R), faltan = faltantes().length;
      const dice = !faltan ? "Ya contesté las preguntas de mi página." : `Ya envié una parte de las preguntas de mi página. ${faltan > 1 ? `Me faltan ${faltan} y las contesto` : "Me falta una y la contesto"} después.`;
      const mensaje = `Hola, Emi. ${dice} Te mando ${unir(pide.map((x) => x[1]))}.`;
      return pantalla({ entrada: true }, logo(), h("h1", {}, faltan > 0 ? "Ya casi, Vicente" : "Gracias, Vicente"), h("div", { class: "pregunta" },
        h("p", {}, "Ahora mándale esto a Emi por WhatsApp."),
        h("ul", { class: "conocido" }, pide.map((x) => h("li", {}, x[0]))),
        h("div", { class: "acciones" }, h("a", { class: "boton", href: `https://wa.me/?text=${encodeURIComponent(mensaje)}`, target: "_blank", rel: "noopener" }, "Abrir WhatsApp"), h("button", { type: "button", class: "enlace", onclick: () => ir("revision") }, faltan > 1 ? `Contestar las ${faltan} que faltan` : faltan ? "Contestar la que falta" : "Ver mis respuestas")),
        h("p", { class: "nota" }, "Si alguien te busca por fuera, mándale tu página. Si te cambian o te cancelan un día, avísale a Emi ese mismo día."),
        h("p", { class: "nota con-candado" }, candado(), R._borradas?.length && !R._guardadas?.length ? "Lo personal ya se borró." : `Lo personal${todas.some((x) => x.borra && aMedias(x, R)) ? " que terminaste" : ""} ya no se abre${borra ? ` y se borra a más tardar el ${dias(borra)}` : " con este enlace"}.`)));
    }
    if (paso === "revision" || paso === "partes") {
      const fin = paso === "revision", faltan = faltantes(); avance();
      sigue.className = "boton"; sigue.textContent = !fin ? "Seguir donde iba" : faltan.length ? "Contestar lo que falta" : terminado ? "Enviar los cambios" : "Enviar";
      if (R._paso !== "revision" && fin) { R._paso = "revision"; cambio("_paso"); }
      const abierta = todas.find((x) => x.id === (fin ? "" : iba))?.parte || faltan[0]?.parte;
      return pantalla({ avance: true, pie: true }, h("h1", {}, fin ? "Revisa y envía" : "Lo que llevas"), h("p", { class: "nota" }, fin && !faltan.length ? "Ya está todo. Toca una respuesta para cambiarla." : "Toca una respuesta para cambiarla."),
        fin && todas.some((x) => x.borra && R[x.id] != null && contestada(x)) && h("p", { class: "nota con-candado" }, candado(), `Lo personal${faltan.some((x) => x.borra && R[x.id] != null) ? " que ya terminaste" : ""} no se abre después de enviarlo.`),
        h("form", { id: "pregunta", class: "revision", novalidate: true, onsubmit: (e) => { e.preventDefault(); if (!fin) return ir(todas.some((x) => x.id === iba) ? iba : "revision"); if (!faltan.length) return terminar(); ir(faltan[0].id, [["faltan"]]); } }, porPartes(abierta),
          fin && faltan.length > 0 && h("button", { type: "button", class: "enlace", onclick: terminar }, "Enviar así y terminar después")));
    }
    if (!p || !aplica(p, R)) return regreso.length ? volver() : ir(siguiente(p) || "revision", [], true); // dejó de aplicar: a la que sigue
    // El número es de su parte y la barra, de todo. Según lo que marca cambia cuántas le tocan, así que se cuenta otra vez con cada respuesta.
    contar = () => { const suyas = lasSuyas().filter((x) => x.parte === p.parte); avance(p.parte); $("#cuenta").textContent = `${suyas.indexOf(p) + 1} de ${suyas.length}`; };
    if (!regreso.length) iba = p.id;
    if (R._paso !== p.id) { R._paso = p.id; cambio("_paso"); }
    const ayuda = typeof p.ayuda === "function" ? p.ayuda(R) : p.ayuda, aviso = p.aviso && h("p", { class: "aviso-suave" }, p.aviso.texto);
    if (aviso) condicionales.push([aviso, () => p.aviso.si(R, suya(p))]);
    const nota = p.nota && h("p", { class: "nota" });
    if (nota) cuentas.push([nota, () => p.nota(R, suya(p))]);
    const explica = p.borra && h("p", { class: "aviso-suave", id: "explica", hidden: true }, CONFIANZA);
    pantalla({ avance: true, pie: true }, h("div", { class: "cejilla" }, h("span", { id: "cuenta" }), p.borra ? h("button", { type: "button", "aria-label": "Personal", "aria-expanded": "false", "aria-controls": "explica", onclick: (e) => { explica.hidden = !explica.hidden; e.currentTarget.setAttribute("aria-expanded", String(!explica.hidden)); } }, candado()) : marcaDe(p, R) && h("span", { class: "publica" }, marcaDe(p, R))), explica, h("h1", {}, p.pregunta), guardada(p, R) && h("p", { class: "aviso-suave" }, aMedias(p, R) ? "La dejaste a medias y aquí ya no se ve. Contéstala completa." : "Ya está guardada, por eso sale vacía. Contéstala otra vez solo si quieres cambiarla."), ayuda && h("p", { class: "nota", id: "ayuda" }, ayuda),
      h("form", { id: "pregunta", class: "pregunta", novalidate: true, onsubmit(e) {
        e.preventDefault();
        if (sigue.textContent === "Seguir leyendo") return bajar();
        if (R[p.id] == null && p.puesto) poner(p, p.puesto);
        if (hayDudas(p)) return;
        if (!leFalta(p, R)) quedaAMedias(p, false);
        avanzar();
      } }, p.animo && h("p", { class: "aviso-suave" }, p.animo), p.fotos && h("div", { class: "fotos" }, p.fotos.map(([src, alt], i) => h("figure", {}, h("img", { src, alt, width: 300, height: 300 }), h("figcaption", {}, String(i + 1))))), p.arriba && h("ul", { class: "conocido" }, p.arriba(R).map((x) => h("li", {}, x))), dibujar[p.tipo](p), nota, campos(p), aviso && h("div", { "aria-live": "polite" }, aviso), !["confirma", "tabla"].includes(p.tipo) && comentario(p)));
    rotular();
  }
  async function terminar() {
    if (sigue.getAttribute("aria-busy")) return;
    sigue.setAttribute("aria-busy", "true"); falla.hidden = true;
    for (const p of VD_PREGUNTAS) if (R[p.id] != null) quedaAMedias(p, !!leFalta(p, R));
    const bien = await guardar({ fin: true });
    sigue.removeAttribute("aria-busy");
    if (bien) {
      terminado = true;
      // El servidor ya no vuelve a entregar lo personal con este enlace: aquí tampoco se queda a la vista.
      const mandadas = VD_PREGUNTAS.filter((p) => p.borra && R[p.id] != null && !aMedias(p, R)).map((p) => p.id);
      for (const id of mandadas) { delete R[id]; delete servidor[id]; R._guardadas = servidor._guardadas = [...(R._guardadas || []).filter((x) => x !== id), id]; }
      if (mandadas.length || !borra) borra = new Date(Date.now() + DIAS_PERSONAL * 864e5 - 216e5).toISOString().slice(0, 10); // día en México
      return ir("fin");
    }
    falla.textContent = `No se pudo enviar. ${local.cabe ? "Tus respuestas siguen en este teléfono." : "No cierres esta página, para no perder tus respuestas."} Revisa la conexión e intenta de nuevo.`; falla.hidden = false;
  }
  function ir(destino, de = [], reemplaza = false) {
    paso = destino; regreso = de;
    history[reemplaza ? "replaceState" : "pushState"]({ paso, regreso }, "");
    pintar(); guardar();
  }
  /* La que sigue o la anterior de las que le tocan; sin «p», la primera. */
  function siguiente(p, hacia = 1) {
    for (let i = VD_PREGUNTAS.indexOf(p) + hacia; i >= 0 && i < VD_PREGUNTAS.length; i += hacia) if (aplica(VD_PREGUNTAS[i], R) && !(guardada(VD_PREGUNTAS[i], R) && contestada(VD_PREGUNTAS[i]))) return VD_PREGUNTAS[i].id;
    return "";
  }
  /* De vuelta a la revisión o a la tabla, en el renglón de donde salió. */
  function volver() {
    const [a, renglon] = regreso[regreso.length - 1];
    if (a === "faltan") return ir("revision");
    ir(a, regreso.slice(0, -1));
    const b = renglon && $(`[data-ir="${renglon}"]`, contenido);
    if (b) { const d = b.closest("details"); if (d) d.open = true; b.scrollIntoView({ block: "center", behavior: "instant" }); b.focus({ preventScroll: true }); }
  }
  /* Desde «Contestar lo que falta» va de una pendiente a otra y al final regresa a la revisión. */
  function avanzar() {
    if (regreso[0]?.[0] !== "faltan" || regreso.length > 1) return regreso.length ? volver() : ir(siguiente(actual()) || "revision");
    const n = VD_PREGUNTAS.indexOf(actual()), otra = faltantes().find((x) => VD_PREGUNTAS.indexOf(x) > n);
    return otra ? ir(otra.id, regreso) : ir("revision");
  }
  $("#donde").addEventListener("click", () => { if (!hayDudas(actual())) ir("partes"); });
  atras.addEventListener("click", () => {
    if (paso === "revision") return ir(lasSuyas().pop().id);
    if (regreso[0]?.[0] === "faltan" && regreso.length < 2) return ir("revision");
    if (regreso.length) return volver();
    ir(siguiente(actual(), -1) || "inicio");
  });
  addEventListener("popstate", (e) => { if (!e.state) return; ({ paso, regreso } = e.state); pintar(); });
  addEventListener("hashchange", () => location.reload()); // otro enlace: empieza de nuevo con él

  async function abrir() {
    if (!token) return noSirve();
    try {
      if (!await leerServidor()) return noSirve();
    } catch {
      return pantalla({}, h("h1", {}, "No se pudieron abrir las preguntas"), h("div", { class: "pregunta" }, h("p", {}, "Revisa tu conexión. Lo que ya contestaste está guardado."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: (e) => { const b = e.currentTarget; if (b.getAttribute("aria-busy")) return; b.setAttribute("aria-busy", "true"); abrir(); } }, "Intentar de nuevo"))));
    }
    // De lo personal que el servidor ya no enseña no se puede saber cuál es más nueva: vale la que está allá, salvo lo que aquí no se alcanzó a guardar.
    const respaldo = local.leer();
    local.quitar((servidor._guardadas || []).filter((id) => !respaldo[id]?.fallo));
    conciliar(local.leer());
    guardar();
    // Si ya había empezado, se abre donde iba, sin pasar por la entrada.
    const empezo = lasSuyas().some(contestada), aqui = lasSuyas().find((x) => x.id === R._paso);
    paso = terminado ? "fin" : !empezo || R._borradas?.length ? "inicio" : R._paso === "revision" ? "revision" : (aqui || lasSuyas().find((x) => !contestada(x)))?.id || "revision";
    history.replaceState({ paso, regreso }, "");
    pintar();
  }
  function noSirve() { pantalla({}, h("h1", {}, "Este enlace no sirve"), h("div", { class: "pregunta" }, h("p", {}, "Puede que esté incompleto, que ya se haya vencido o que te hayan mandado otro más nuevo. Pide uno a quien te lo pasó."))); }
  abrir();
})();
