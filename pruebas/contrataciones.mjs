/*
 * El formulario de /contrataciones/ sin red ni navegador: node --no-warnings pruebas/contrataciones.mjs (Node 22.15 o posterior)
 *
 * Lee la página ya generada, la pone en una imitación de navegador y corre app.js y contrataciones.js tal cual contra las funciones
 * de verdad, con D1 imitada en SQLite. Prueba qué se pregunta a cada quien, qué se avisa, qué se manda y qué queda guardado.
 * Cómo se ve se revisa en navegador.js.
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { onRequestGet as estadoDelSitio } from "../functions/api/estado.js";
import { onRequestPost as recibir } from "../functions/api/propuesta.js";
import { hoyMexico, sumarDias } from "../functions/_util.js";

const RAIZ = dirname(import.meta.dirname), ORIGEN = "https://ejemplo.test", leer = (f) => readFileSync(join(RAIZ, f), "utf8");
const PAGINA = leer("sitio/contrataciones/index.html"), GUIONES = ["textos", "textos-contrataciones", "datos", "app", "contrataciones"].map((f) => leer(`sitio/assets/js/${f}.js`)).join("\n;\n");

let bien = 0, fallos = 0;
function es(que, dio, esperado = true) {
  const [a, b] = [JSON.stringify(dio), JSON.stringify(esperado)];
  if (a === b) { bien += 1; return; }
  fallos += 1; console.log(`  ✗ ${que}\n    dio      ${a}\n    esperaba ${b}`);
}
async function grupo(nombre, prueba) {
  const antes = fallos;
  try { await prueba(); } catch (e) { fallos += 1; console.log(`  ✗ se interrumpió: ${e.stack.split("\n").slice(0, 5).join(" ")}`); }
  console.log(`${fallos === antes ? "✓" : "✗"} ${nombre}`);
}

/* ---------- La base ---------- */
function entorno() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(join(RAIZ, "datos")).filter((x) => x.endsWith(".sql")).sort()) sql.exec(leer(join("datos", f)));
  const prepare = (q, v = []) => { const correr = () => sql.prepare(q).all(...v).map((f) => ({ ...f })); return { correr, bind: (...x) => prepare(q, x), first: async () => correr()[0] ?? null, run: async () => ({ results: correr() }), all: async () => ({ results: correr() }) }; };
  const env = { DB: { prepare, batch: async (l) => l.map((p) => ({ results: p.correr() })) } };
  return { env, sql: (q, ...v) => prepare(q, v).correr(), guardadas: () => prepare("SELECT * FROM propuestas ORDER BY creado").correr().map((p) => ({ ...p, datos: JSON.parse(p.datos) })) };
}

/* ---------- Lo mínimo de un navegador ---------- */
class Nodo {
  constructor(tag, doc) { Object.assign(this, { tag, doc, atributos: {}, hijos: [], oidos: {}, padre: null, validity: { badInput: false }, offsetWidth: 90, offsetLeft: 0, marcado: false, escrito: null, style: { setProperty() {} } }); }
  setAttribute(k, v) { this.atributos[k] = String(v); if (k === "checked") this.marcado = true; } getAttribute(k) { return this.atributos[k] ?? null; } removeAttribute(k) { delete this.atributos[k]; }
  get id() { return this.atributos.id || ""; } get name() { return this.atributos.name || ""; } get type() { return this.atributos.type || (this.tag === "input" ? "text" : ""); }
  get hidden() { return "hidden" in this.atributos; } set hidden(v) { if (v) this.atributos.hidden = ""; else delete this.atributos.hidden; }
  get className() { return this.atributos.class || ""; } set className(v) { this.atributos.class = v; }
  get dataset() { const n = this; return new Proxy({}, { get: (_, k) => n.atributos[`data-${k}`], set: (_, k, v) => { n.atributos[`data-${k}`] = String(v); return true; }, has: (_, k) => `data-${k}` in n.atributos }); }
  get classList() { const n = this, l = () => n.className.split(/\s+/).filter(Boolean), pon = (x, si) => { const sin = l().filter((y) => y !== x); n.className = (si ? [...sin, x] : sin).join(" "); }; return { add: (x) => pon(x, true), remove: (x) => pon(x, false), toggle: (x, si) => pon(x, si ?? !l().includes(x)), contains: (x) => l().includes(x) }; }
  get options() { return this.tag === "select" ? this.hijos.filter((x) => x.tag === "option") : undefined; }
  get selectedOptions() { const o = this.options; return [o.find((x) => x.marcado) || o[0]]; } get selectedIndex() { return this.options.indexOf(this.selectedOptions[0]); } set selectedIndex(i) { this.options.forEach((x, k) => { x.marcado = k === i; }); }
  get value() { return this.tag === "select" ? this.selectedOptions[0]?.value ?? "" : this.tag === "option" || /radio|checkbox/.test(this.type) ? this.atributos.value ?? this.textContent : this.escrito ?? this.atributos.value ?? ""; }
  set value(v) { if (this.tag === "select") this.options.forEach((x) => { x.marcado = x.value === v; }); else this.escrito = String(v ?? ""); }
  get checked() { return this.marcado; } set checked(v) { if (v && this.type === "radio") this.doc.todos().filter((x) => x.type === "radio" && x.name === this.name).forEach((x) => { x.marcado = false; }); this.marcado = Boolean(v); }
  get textContent() { return this.hijos.map((x) => (x instanceof Nodo ? x.textContent : x)).join(""); } set textContent(x) { this.hijos = x === "" ? [] : [String(x)]; }
  get children() { return this.hijos.filter((x) => x instanceof Nodo); } get lastElementChild() { return this.children.at(-1); } get nextElementSibling() { const h = this.padre.children; return h[h.indexOf(this) + 1]; } get parentElement() { return this.padre; }
  get isConnected() { let x = this; while (x.padre) x = x.padre; return x === this.doc; }
  meter(i, n) { for (const x of n.flat()) { if (x instanceof Nodo) { x.remove(); x.padre = this; } this.hijos.splice(i, 0, x instanceof Nodo ? x : String(x)); i += 1; } }
  append(...n) { for (const x of n) this.meter(this.hijos.length, [x]); } prepend(...n) { this.meter(0, n); } insertBefore(n, r) { n.remove(); this.meter(this.hijos.indexOf(r), [n]); }
  before(n) { n.remove(); this.padre.meter(this.padre.hijos.indexOf(this), [n]); } after(n) { n.remove(); this.padre.meter(this.padre.hijos.indexOf(this) + 1, [n]); }
  remove() { if (this.padre) this.padre.hijos = this.padre.hijos.filter((y) => y !== this); this.padre = null; } replaceChildren(...n) { for (const x of this.children) x.padre = null; this.hijos = []; this.append(...n); } insertAdjacentHTML() {}
  todos() { return this.children.flatMap((x) => [x, ...x.todos()]); } contains(n) { return n === this || this.todos().includes(n); }
  es(parte) {
    return [...parte.matchAll(/:not\(([^)]*)\)|:(checked|disabled)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]|([#.]?)([\w-]+|\*)/g)].every(([, no, estado, k, v, tipo, nombre]) => (no !== undefined ? !this.es(no) : estado ? estado === "checked" && this.marcado
      : k ? k in this.atributos && (v === undefined || this.atributos[k] === v) : tipo === "#" ? this.id === nombre : tipo === "." ? this.classList.contains(nombre) : nombre === "*" || this.tag === nombre));
  }
  matches(s) { return s.split(",").some((uno) => { const l = uno.trim().split(/\s+/); if (!this.es(l.pop())) return false; for (let x = this.padre; x && l.length; x = x.padre) if (x.es(l[l.length - 1])) l.pop(); return !l.length; }); }
  querySelectorAll(s) { return this.todos().filter((n) => n.matches(s)); } querySelector(s) { return this.querySelectorAll(s)[0] ?? null; } closest(s) { for (let x = this; x; x = x.padre) if (x.matches(s)) return x; return null; }
  addEventListener(t, f) { (this.oidos[t] ||= []).push(f); }
  emitir(type, mas = {}) { const e = { type, target: this, detail: 1, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...mas }, espera = []; for (let x = this; x; x = x.padre) for (const f of x.oidos[type] || []) espera.push(f({ ...e, currentTarget: x, preventDefault() {} })); return Promise.all(espera); }
  get seVe() { for (let x = this; x; x = x.padre) if (x.hidden) return false; return true; }
  focus() { this.doc.activeElement = this; } blur() {} scrollIntoView() {} getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 44 }; }
}
const SIMBOLO = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'", nbsp: "\u00a0" }, claro = (s) => s.replace(/&([#\w]+);/g, (x, k) => SIMBOLO[k] ?? x);
const SOLAS = /^(input|img|br|meta|link|path|use|source)$/;
/** La página generada, hecha árbol. Basta con lo que escribe generar.py: etiquetas bien cerradas y atributos entre comillas. */
function arbol(html) {
  const doc = new Nodo("#document"); doc.doc = doc; let aqui = doc;
  for (const [, comentario, cierra, tag, atributos, texto] of html.replace(/<!doctype[^>]*>/i, "").matchAll(/(<!--[\s\S]*?-->)|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (comentario) continue;
    if (texto !== undefined) { if (texto.trim() || aqui.hijos.length) aqui.hijos.push(claro(texto)); continue; }
    if (cierra) { while (aqui.tag !== tag) aqui = aqui.padre; aqui = aqui.padre; continue; }
    const n = new Nodo(tag, doc); for (const [, k, v] of atributos.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) n.setAttribute(k, claro(v ?? "")); aqui.append(n);
    if (!SOLAS.test(tag) && !/\/$/.test(atributos)) aqui = n;
  }
  return doc;
}

/* ---------- La página abierta ---------- */
let conexion = 0;
async function abrir({ env, consulta = "", lengua = "es-MX", pestana = {} }) {
  const doc = arbol(PAGINA), main = doc.querySelector("main"), oyentes = {}, red = { corta: false, contesta: null, envios: [], vuela: 0 }, ip = `10.9.${(conexion += 1) >> 8}.${conexion & 255}`;
  Object.assign(doc, { documentElement: doc.querySelector("html"), body: doc.querySelector("body"), activeElement: null, createElement: (t) => new Nodo(t, doc), getElementById: (id) => doc.todos().find((n) => n.id === id) || null });
  const almacen = (o) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const buscar = async (ruta, { method = "GET", headers, body } = {}) => {
    red.vuela += 1;
    try {
      if (method === "POST") red.envios.push(JSON.parse(body));
      if (red.corta && method === "POST") throw new TypeError("Failed to fetch");
      if (red.contesta && method === "POST") return { ok: red.contesta.status === 200, status: red.contesta.status, json: async () => red.contesta.json };
      const aparte = [], r = await (method === "GET" ? estadoDelSitio : recibir)({ request: new Request(ORIGEN + ruta, { method, body, headers: { ...headers, Origin: ORIGEN, "CF-Connecting-IP": ip } }), env, data: {}, waitUntil: (p) => aparte.push(p) });
      await Promise.all(aparte); return { ok: r.ok, status: r.status, json: () => r.json() };
    } finally { red.vuela -= 1; }
  };
  const lugar = { pathname: "/contrataciones/", search: consulta, hash: "", origin: ORIGEN, replace() {} }, nada = class { observe() {} disconnect() {} };
  const mundo = {
    document: doc, location: lugar, history: { state: null, replaceState: (_, __, u) => { lugar.search = u.replace(lugar.pathname, ""); } }, navigator: { languages: [lengua] }, localStorage: almacen({}), sessionStorage: almacen(pestana), fetch: buscar,
    matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: (t, f) => (oyentes[t] ||= []).push(f), ResizeObserver: nada, IntersectionObserver: nada, requestAnimationFrame: () => 0, getComputedStyle: () => ({ fontSize: "16px", color: "" }),
    setTimeout: () => 0, scrollY: 0, innerWidth: 1440, innerHeight: 900, scrollTo() {}, Image: function () { return Object.assign(new Nodo("img", doc), { complete: true }); },
  };
  new Function(...Object.keys(mundo), "window", GUIONES)(...Object.values(mundo), mundo);
  const calma = async () => { for (let quieto = 0; quieto < 6; quieto = red.vuela ? 0 : quieto + 1) await new Promise((r) => setImmediate(r)); };
  for (const f of oyentes.DOMContentLoaded) f(); await calma();
  const $ = (s) => doc.querySelector(s), campo = (n) => $(`#p-${n}`), plano = (s) => s.replaceAll("\u00a0", " ");
  const v = {
    doc, $, red, campo, pestana, calma, lugar,
    /** Escribe o elige en cada campo, como lo haría una persona: primero «input» y, al salir, «change». */
    async pon(campos) { for (const [n, x] of Object.entries(campos)) { const e = campo(n); if (!e.seVe) throw new Error(`«${n}» no se ve`); if (e.type === "checkbox") e.checked = x; else { e.value = x; if (e.options && e.value !== x) throw new Error(`«${n}» no ofrece «${x}»`); } await e.emitir("input"); await e.emitir("change"); } },
    async marca(nombre, valor, si = true) { const e = doc.querySelectorAll(`input[name=${nombre}]`).find((x) => x.value === valor); e.checked = si; await e.emitir("input"); await e.emitir("change"); await calma(); },
    async manda() { await $("#propuesta-forma").emitir("submit"); await calma(); },
    async idioma(l) { await $(`[data-idioma=${l}]`).emitir("click"); await calma(); },
    get faltan() { return doc.querySelectorAll("#propuesta-forma .falla").filter((p) => !p.hidden && p.id !== "p-falla").map((p) => p.id.slice(2, -2)); },
    dice: (n) => { const p = $(`#p-${n}`); return p.hidden ? "" : plano(p.textContent); },
    /** Los nombres de los campos a la vista, sin el que solo llenan los robots. */
    get pregunta() { return [...new Set($("#propuesta-forma").querySelectorAll("input, select, textarea").filter((e) => e.seVe && !e.closest(".trampa")).map((e) => e.name || e.id.slice(2)))].filter((n) => n !== "quien"); },
    lista: (s) => $(s).children.map((d) => d.children.map((x) => plano(x.textContent))), get enviado() { return !$("#p-listo").hidden && $("#propuesta-forma").hidden; },
    opciones: (n) => campo(n).options.map((o) => o.value),
  };
  return v;
}
const HOY = hoyMexico(), DE = (n) => sumarDias(HOY, n), dia = (f) => (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7;
/** El primer lunes a un mes o más de aquí: de ahí se cuentan los demás días. */
const LUNES = (() => { let n = 30; while (dia(DE(n))) n += 1; return DE(n); })(), DIA = (n) => sumarDias(LUNES, n);
const corta = (f, l = "es-MX", anio = true) => new Intl.DateTimeFormat(l, { timeZone: "UTC", day: "numeric", month: "long", ...(anio && { year: "numeric" }) }).format(new Date(`${f}T12:00:00Z`));
const LLENO = { empresa: "Festival Sol", ciudad: "Mérida, México", desde: LUNES, nombre: "Ana Ruiz", correo: "ana@ejemplo.com" };

await grupo("a cada quien se le pregunta lo suyo", async () => {
  const v = await abrir(entorno());
  const siempre = ["empresa", "presupuesto", "moneda", "factura", "nombre", "puesto", "correo", "telefono", "mas"], tocar = ["ciudad", "espacio", "aforo", "modo", "desde", "hora", "formato", "duracion", "sonido", "hospedaje", "imagen", "plazo"];
  for (const [quien, suyos] of Object.entries({ festival: [...tocar, "entrada", "exclusividad", "trato"], casino: [...tocar, "exclusividad", "orden"], bar: [...tocar, "entrada", "trato"], marca: [...tocar, "entrada", "orden"], gobierno: [...tocar, "entrada", "orden"], disquera: ["interes", "cancion", "cuando"] })) {
    await v.marca("para", quien);
    es(quien, v.pregunta.sort(), [...siempre, ...suyos].sort());
  }
  await v.marca("para", "disquera");
  const conUso = []; for (const x of v.opciones("interes").slice(1)) { await v.pon({ interes: x }); if (v.pregunta.includes("uso")) conUso.push(x); }
  es("medio, país y plazo solo al usar o editar canciones", conUso, ["Usar una canción", "Editar sus canciones"]);
  es("una disquera no pide una fiesta", v.$("[data-t='sol.fiesta']").seVe, false);
});

await grupo("los campos van en filas parejas", async () => {
  const v = await abrir(entorno());
  const filas = (n) => { const g = v.campo(n).closest(".datos"), con = (clase) => g.children.filter((e) => !e.hidden && e.classList.contains(clase)).map((e) => e.querySelector("input, select").id.slice(2)); return [g.dataset.n, con("ultimo"), con("mitad")]; }; // cuántos van en filas, el que va solo y los que van de dos
  es("festival, la presentación", filas("duracion"), ["5", ["exclusividad"], ["imagen", "exclusividad"]]);
  es("festival, el pago", filas("plazo"), ["4", [], []]);
  await v.pon({ trato: "Porcentaje de la entrada" }); es("con porcentaje de la entrada", filas("plazo"), ["6", [], []]);
  await v.marca("para", "bar"); await v.pon({ trato: "Porcentaje de la venta" }); es("con porcentaje de la venta, el porcentaje va solo", filas("plazo"), ["5", ["porciento"], ["presupuesto", "moneda"]]);
  await v.marca("para", "marca"); es("una empresa", [filas("plazo"), filas("duracion")], [["3", ["moneda"], []], ["4", [], []]]);
  await v.pon({ factura: true }); es("la factura", filas("razon"), ["4", [], []]);
});

await grupo("lo que se ofrece depende de la entrada", async () => {
  const v = await abrir(entorno());
  const todos = ["", "Cantidad fija", "Porcentaje de la entrada", "Cantidad fija y porcentaje"];
  es("un festival no reparte la venta", v.opciones("trato"), todos);
  await v.pon({ trato: "Cantidad fija y porcentaje", porciento: "30", boleto: "250" }); await v.pon({ entrada: "Libre" });
  es("con entrada libre no hay porcentaje de la entrada ni precio del boleto", [v.opciones("trato"), v.campo("trato").value, v.pregunta.includes("porciento"), v.pregunta.includes("boleto")], [["", "Cantidad fija"], "", false, false]);
  await v.marca("para", "bar"); es("a un bar le queda la venta", v.opciones("trato"), ["", "Cantidad fija", "Porcentaje de la venta"]);
  await v.pon({ trato: "Porcentaje de la venta" }); es("sin precio del boleto", [v.pregunta.includes("porciento"), v.pregunta.includes("boleto")], [true, false]);
  await v.pon({ entrada: "Con boleto" }); es("y con boleto vuelven todas, sin perder la elegida", [v.opciones("trato"), v.campo("trato").value], [[...todos, "Porcentaje de la venta"], "Porcentaje de la venta"]);
  await v.idioma("fr"); es("en el idioma de la página", v.campo("trato").options.map((o) => o.textContent), ["À définir", "Montant fixe", "Pourcentage des entrées", "Fixe et pourcentage", "Pourcentage des ventes"]);
});

await grupo("lo mínimo se manda, y antes dice con qué sale mejor el precio", async () => {
  const e = entorno(), v = await abrir(e);
  await v.manda(); es("vacío, pide cinco cosas", [v.faltan, v.doc.activeElement.id, v.red.envios.length], [["empresa", "ciudad", "desde", "nombre", "correo"], "p-empresa", 0]);
  await v.pon(LLENO);
  es("dice qué falta", v.dice("exacto"), "Con el público, el tiempo, el sonido y el viaje te damos un precio más exacto.");
  const dicho = {}; for (const l of ["en", "nl", "fr", "es"]) { await v.idioma(l); dicho[l] = v.dice("exacto"); }
  es("en los cuatro idiomas", [dicho.en, dicho.nl, dicho.fr], ["Fill in audience, length, sound, and travel and we’ll give you a more exact price.", "Vul publiek, duur, geluid en reis in, dan krijg je een preciezere prijs.", "Indiquez le public, la durée, le son et le voyage pour recevoir un prix plus précis."]);
  await v.pon({ sonido: "Los ponen ellos", hospedaje: "Los cubren ellos" }); es("y se va acortando", v.dice("exacto"), "Con el público y el tiempo te damos un precio más exacto.");
  await v.pon({ aforo: "De 101 a 300", duracion: "1 hora" }); es("hasta quitarse", v.dice("exacto"), "");
  await v.pon({ aforo: "", duracion: "", sonido: "", hospedaje: "" }); await v.manda();
  es("no estorba para mandar", [v.enviado, e.guardadas().length], [true, 1]);
  es("se guarda lo que se contestó y la moneda a la vista", e.guardadas()[0].datos, { formato: "Que él proponga", moneda: "MXN" });
  es("la confirmación", [v.$("h2[tabindex]").textContent, v.dice("listo-p"), v.dice("listo-sigue"), v.lista("#p-listo-r"), v.doc.activeElement.tag], ["Ya tenemos tu solicitud", "La respuesta llega a ana@ejemplo.com.", "Te mandamos un enlace con el precio y todo lo que incluye, y ahí mismo apartas la fecha.", [["Evento", "Festival Sol, Mérida, México"], ["Cuándo", corta(LUNES)]], "h2"]);
});

await grupo("todo lo que se contesta llega y se lee igual antes y después", async () => {
  const e = entorno(), v = await abrir({ ...e, consulta: "?para=bar" });
  await v.pon({ empresa: "Bar Uno", ciudad: "Mérida, México", espacio: "Terraza", aforo: "De 101 a 300", entrada: "Con boleto" });
  await v.marca("modo", "semana"); await v.marca("dia", "jueves"); await v.marca("dia", "viernes"); await v.pon({ desde: LUNES, hasta: DIA(60), hora: "21:30" });
  await v.marca("formato", "Trío"); await v.pon({ duracion: "2 horas", sonido: "Que los lleve Vicente", hospedaje: "Que vayan en el precio", imagen: "Todo el show, grabado o en vivo" });
  await v.pon({ trato: "Cantidad fija y porcentaje", plazo: "Mitad antes y mitad ese día", porciento: "30%", boleto: "250", presupuesto: "12,500", factura: true });
  await v.pon({ razon: "Bar Uno SA de CV", rfc: "bun-010101-aa1", regimen: "601 General de Ley Personas Morales", cp: "97000", cfdi: "G03 Gastos en general", nombre: "Ana Ruiz", puesto: "Gerente", correo: "ana@ejemplo.com", telefono: "+52 999 000 0000", mas: "Hay terraza" });
  const antes = v.lista("#p-resumen dl"), anio = LUNES.slice(0, 4) !== DIA(60).slice(0, 4), cuando = `Jueves y viernes, del ${corta(LUNES, "es-MX", anio)} al ${corta(DIA(60))}`;
  es("el resumen", antes, [["Evento", "Bar Uno, Mérida, México"], ["Cuándo", `${cuando}, 21:30`], ["Presentación", "Trío, 2 horas"], ["Público", "De 101 a 300"], ["Entrada", "Con boleto, $250 MXN"], ["Escenario", "Terraza"], ["Sonido", "Que los lleve Vicente"], ["Viaje", "Que vayan en el precio"], ["Grabación", "Todo, grabado o en vivo"], ["Pago", "Cantidad fija y porcentaje, 30 %, mitad antes, resto ese día"], ["Presupuesto por día", "$12,500 MXN"], ["Factura", "Bar Uno SA de CV, BUN010101AA1, 601 General de Ley Personas Morales, 97000, G03 Gastos en general"]]);
  await v.manda(); const [g] = e.guardadas();
  es("la confirmación repite la lista", v.lista("#p-listo-r"), antes);
  es("se guarda en español y con sus claves", [g.para, g.cuando, g.datos], ["bar", cuando, { desde: LUNES, hasta: DIA(60), dias: "jueves, viernes", hora: "21:30", formato: "Trío", duracion: "2 horas", aforo: "De 101 a 300", entrada: "Con boleto", espacio: "Terraza", sonido: "Que los lleve Vicente", hospedaje: "Que vayan en el precio", imagen: "Todo el show, grabado o en vivo", trato: "Cantidad fija y porcentaje", plazo: "Mitad antes y mitad ese día", porciento: "30 %", boleto: "250 MXN", presupuesto: "12,500 MXN", moneda: "MXN", puesto: "Gerente", razon: "Bar Uno SA de CV", rfc: "BUN010101AA1", regimen: "601 General de Ley Personas Morales", cp: "97000", cfdi: "G03 Gastos en general", factura: true, mas: "Hay terraza" }]);
  await v.idioma("nl");
  es("y cambia de idioma con la página", [v.$("h2[tabindex]").textContent, v.lista("#p-listo-r").slice(2, 4), v.lista("#p-listo-r")[9]], ["We hebben je aanvraag", [["Optreden", "Trio, 2 uur"], ["Publiek", "101 tot 300"]], ["Betaling", "Vast bedrag plus een deel, 30%, helft vooraf, helft die dag"]]);
  es("lo escrito se borra de la pestaña", v.pestana, {});
});

await grupo("hotel o casino", async () => {
  const e = entorno(), v = await abrir({ ...e, consulta: "?para=casino" });
  const frases = []; for (const l of ["es", "en", "nl", "fr"]) { await v.idioma(l); frases.push(v.$("#palabra").textContent); }
  es("el título les queda a los dos", frases.some((x) => /hotel|hôtel|casino/i.test(x)), false); await v.idioma("es");
  await v.pon({ ...LLENO, empresa: "Hotel Mar", exclusividad: "Un mes", plazo: "A 30 días", orden: true }); await v.manda();
  es("exclusividad, plazo y orden de compra", [e.guardadas()[0].datos, v.lista("#p-listo-r").slice(2)], [{ formato: "Que él proponga", exclusividad: "Un mes", plazo: "A 30 días", moneda: "MXN", orden: "Sí" }, [["Exclusividad", "Un mes"], ["Pago", "A 30 días"], ["Orden de compra", "Sí"]]]);
});

await grupo("una disquera manda una propuesta", async () => {
  const e = entorno(), v = await abrir({ ...e, consulta: "?para=disquera" });
  await v.pon({ empresa: "Sello Y", interes: "Usar una canción", cancion: "Dirt Surf", uso: "Serie, México, dos años", cuando: "Marzo", nombre: "Leo", correo: "leo@ejemplo.com" });
  es("el resumen", [v.dice("resumen-t"), v.lista("#p-resumen dl"), v.dice("exacto")], ["Tu propuesta", [["Empresa", "Sello Y"], ["Qué necesitas", "Usar una canción"], ["Canción o disco", "Dirt Surf"], ["Medio, país y plazo", "Serie, México, dos años"], ["Para cuándo", "Marzo"]], ""]);
  await v.manda();
  es("la confirmación", [v.$("h2[tabindex]").textContent, v.$("#p-otra").textContent, v.$("#p-listo-sigue").seVe], ["Ya tenemos tu propuesta", "Mandar otra propuesta", false]);
  es("y se guarda", [e.guardadas()[0].cuando, e.guardadas()[0].datos], ["Marzo", { moneda: "MXN", interes: "Usar una canción", cancion: "Dirt Surf", uso: "Serie, México, dos años" }]);
});

await grupo("la moneda", async () => {
  const e = entorno(), v = await abrir({ ...e, lengua: "nl-NL" });
  await v.pon({ ...LLENO, empresa: "Zomerfest" }); await v.manda();
  es("viaja aunque no haya presupuesto", e.guardadas()[0].datos.moneda, "EUR");
  const a = await abrir(e); await a.pon({ empresa: "Foro" });
  const b = await abrir({ ...e, pestana: a.pestana, lengua: "nl-NL" }); es("si nadie la tocó, al volver sigue al idioma", [b.campo("empresa").value, b.campo("moneda").value], ["Foro", "EUR"]);
  await b.pon({ moneda: "USD" }); const c = await abrir({ ...e, pestana: b.pestana }); await c.idioma("fr"); es("y ya no cambia, ni al volver ni con el idioma", c.campo("moneda").value, "USD");
  await c.pon(LLENO); es("sale en el resumen si no hay cantidad", c.lista("#p-resumen dl").at(-1), ["Devise", "Dollars (USD)"]);
});

await grupo("cuándo paga, el presupuesto por día y una fecha por definir", async () => {
  const e = entorno(), v = await abrir(e), nota = () => v.$("#p-plazo-nota").seVe;
  const [en] = v.opciones("plazo").slice(1), dice = [nota()]; for (const x of v.opciones("plazo").slice(1)) { await v.pon({ plazo: x }); dice.push(nota()); }
  es("la primera es como cobra el sitio; de las que no, avisa", [en, dice], ["Mitad al apartar, resto 7 días antes", [false, false, false, true, true, true, true, true]]);
  await v.pon({ ...LLENO, plazo: en, presupuesto: "20000" }); await v.manda();
  es("y el servidor la acepta", e.guardadas()[0].datos.plazo, en);
  const b = await abrir(entorno()); const de = () => b.$("#p-presupuesto-d").textContent, uno = de(); await b.marca("modo", "varios"); const varios = de(); await b.marca("modo", "semana"); const semana = de(); await b.marca("modo", "sin");
  es("con varios días se pide por día", [uno, varios, semana, de()], ["Presupuesto", "Presupuesto por día", "Presupuesto por día", "Presupuesto"]);
  await b.pon({ empresa: "Foro", ciudad: "Mérida, México", cuando: "Primavera", nombre: "Ana Ruiz", correo: "ana@ejemplo.com" }); await b.manda();
  es("sin día, no promete un enlace para apartarlo", b.dice("listo-sigue"), "Te mandamos el precio y todo lo que incluye. Cuando tengas el día, lo apartas en línea.");
});

await grupo("los días ocupados se avisan y no estorban", async () => {
  const e = entorno(); for (const f of [DIA(1), DIA(3), DIA(10)]) e.sql("INSERT INTO bloqueos (fecha, motivo) VALUES (?, '')", f);
  const v = await abrir(e), dice = (f) => `El ${corta(f, "es-MX", f.slice(0, 4) !== LUNES.slice(0, 4))}`;
  await v.pon({ ...LLENO, desde: DIA(1) }); es("un día", v.dice("ocupado"), "Ese día no está libre. Elige otro, o manda la solicitud y te contestamos con otra fecha.");
  await v.marca("modo", "varios"); await v.pon({ desde: DIA(2), hasta: DIA(4) }); es("varios, con uno ocupado", v.dice("ocupado"), `${dice(DIA(3))} no está libre. Puedes mandar la solicitud y te contestamos con otra fecha.`);
  await v.pon({ desde: LUNES }); es("con dos", v.dice("ocupado"), `${dice(DIA(1))} y ${dice(DIA(3)).toLowerCase()} no están libres. Puedes mandar la solicitud y te contestamos con otras fechas.`);
  await v.marca("modo", "semana"); await v.pon({ hasta: DIA(20) }); es("cada semana, sin días marcados no dice nada", v.dice("ocupado"), "");
  await v.marca("dia", "jueves"); es("solo cuentan los días marcados", v.dice("ocupado").startsWith(`${dice(DIA(3))} y ${dice(DIA(10)).toLowerCase()} no están libres.`));
  await v.pon({ hasta: DIA(9) }); es("y solo entre las fechas", v.dice("ocupado").startsWith(`${dice(DIA(3))} no está libre.`));
  await v.pon({ hasta: "" }); es("sin último día, de ahí en adelante", v.dice("ocupado").startsWith(`${dice(DIA(3))} y ${dice(DIA(10)).toLowerCase()} no`));
  await v.manda(); es("y se manda igual", [v.enviado, e.guardadas()[0].cuando], [true, `Jueves, desde el ${corta(LUNES)}`]);
  for (let i = 11; i < 20; i += 1) e.sql("INSERT INTO bloqueos (fecha, motivo) VALUES (?, '')", DIA(i));
  const w = await abrir(e); await w.marca("modo", "varios"); await w.pon({ desde: LUNES, hasta: DIA(20) }); es("si son muchos, dice cuántos más", / y 8 días más no están libres\./.test(w.dice("ocupado")));
});

await grupo("cada semana", async () => {
  const e = entorno(), v = await abrir(e);
  await v.pon(LLENO); await v.marca("modo", "semana"); await v.manda(); es("pide los días", [v.faltan, v.dice("dias-f")], [["dias"], "Elige al menos un día."]);
  await v.marca("dia", "lunes"); await v.pon({ desde: DIA(1), hasta: DIA(4) }); await v.manda();
  es("y que alguno caiga entre las fechas", [v.faltan, v.dice("dias-f"), v.red.envios.length], [["dias"], "Entre esas fechas no cae ninguno de los días que marcaste.", 0]);
  await v.pon({ hasta: DIA(7) }); es("al corregirlo se quita el aviso", v.faltan, []);
  for (const d of ["martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]) await v.marca("dia", d);
  await v.pon({ hasta: DE(700) }); es("los siete son todos los días", v.lista("#p-resumen dl")[1][1].startsWith("Todos los días, del "));
  await v.manda(); const [g] = e.guardadas();
  es("la fecha llega completa y los días también", [g.cuando, g.datos.dias], [`Todos los días, del ${corta(DIA(1), "es-MX", DIA(1).slice(0, 4) !== DE(700).slice(0, 4))} al ${corta(DE(700))}`, "lunes, martes, miércoles, jueves, viernes, sábado, domingo"]);
});

await grupo("contestar no le quita el cursor a quien escribe", async () => {
  const v = await abrir(entorno()); await v.marca("modo", "sin"); const caja = v.campo("cuando").closest(".campo"); let movido = 0; caja.remove = function () { movido += 1; Nodo.prototype.remove.call(this); };
  await v.pon({ cuando: "Marzo", presupuesto: "9000", duracion: "1 hora" }); es("el campo no se saca y se vuelve a meter", movido, 0);
  await v.marca("para", "disquera"); es("solo cambia de grupo con una disquera", [movido > 0, caja.closest(".grupo").querySelector("legend").id], [true, "g-evento"]);
  await v.marca("para", "bar"); es("y regresa", caja.closest(".grupo").querySelector("legend").id, "g-fechas");
});

await grupo("una fecha de dentro de muchos años", async () => {
  const v = await abrir(entorno()), tope = corta(`${Number(HOY.slice(0, 4)) + 3}${HOY.slice(4)}`);
  await v.pon({ ...LLENO, desde: DE(2000) }); await v.manda(); es("dice hasta cuándo", v.dice("desde-f"), `Recibimos fechas hasta el ${tope}. Revisa el año.`);
  await v.pon({ desde: DE(-1) }); es("la que ya pasó dice otra cosa", v.dice("desde-f"), "Elige un día de mañana en adelante.");
  await v.marca("modo", "varios"); await v.pon({ desde: LUNES, hasta: DE(2000) }); await v.manda(); es("también el último día", v.dice("hasta-f"), `Recibimos fechas hasta el ${tope}. Revisa el año.`);
  await v.pon({ hasta: DIA(-1) }); es("y antes que el primero", v.dice("hasta-f"), "Elige un día posterior al primero.");
});

await grupo("el pago y la factura", async () => {
  const e = entorno(), v = await abrir(e);
  await v.pon({ ...LLENO, trato: "Porcentaje de la entrada", porciento: "140", boleto: "caro", factura: true }); await v.pon({ rfc: "xx", cp: "abc" }); await v.manda();
  es("señala lo que no sirve", [v.faltan, v.dice("rfc-f"), v.dice("cp-f"), v.red.envios.length], [["porciento", "boleto", "rfc", "cp"], "El RFC lleva 12 o 13 letras y números. Si tu empresa es de otro país, cambia la moneda y no elijas uso del CFDI. Si no tienes, déjalo en blanco.", "El código postal lleva 5 números.", 0]);
  es("cada aviso está ligado a su campo", v.faltan.every((n) => v.campo(n).getAttribute("aria-describedby") === `p-${n}-f` && v.campo(n).getAttribute("aria-invalid") === "true"));
  await v.pon({ porciento: "30 %", boleto: "$1,250.50", rfc: "GALE 900101 AB1", cp: "71980" }); es("corregido, se quitan", v.faltan, []);
  await v.pon({ rfc: "", cp: "" }); await v.manda(); es("y nada de la factura es obligatorio", [v.enviado, e.guardadas()[0].datos.boleto, e.guardadas()[0].datos.porciento, v.lista("#p-listo-r").at(-1)], [true, "1,250.50 MXN", "30 %", ["Factura", "Sí"]]);
  const w = await abrir({ ...e, lengua: "nl-NL" }); await w.pon({ ...LLENO, empresa: "Zomerfest", factura: true });
  es("a un negocio de otro país no se le pide régimen ni CFDI", [w.pregunta.includes("regimen"), w.pregunta.includes("cfdi"), w.pregunta.includes("rfc")], [false, false, true]);
  await w.pon({ rfc: "x", cp: "1012 AB" }); await w.manda(); es("su número también se revisa", [w.faltan, w.dice("rfc-f")], [["rfc"], "Controleer het nummer. Heb je er geen, laat het dan leeg."]);
  await w.pon({ moneda: "MXN" }); es("si cambia a pesos, el aviso también", [w.dice("rfc-f"), w.dice("cp-f")], ["Een RFC heeft 12 of 13 letters en cijfers. Komt je bedrijf uit een ander land, kies dan een andere valuta en geen CFDI-gebruik. Heb je er geen, laat het dan leeg.", ""]); await w.pon({ moneda: "EUR" });
  await w.pon({ rfc: "NL123456789B01" }); await w.manda(); es("y se guarda como es", [w.enviado, e.guardadas().at(-1).datos.rfc, e.guardadas().at(-1).datos.cp], [true, "NL123456789B01", "1012 AB"]);
});

await grupo("si no se puede mandar, no se pierde nada", async () => {
  const e = entorno(), v = await abrir(e); await v.pon(LLENO);
  const falla = () => v.$("#p-falla").hidden ? "" : v.$("#p-falla").textContent;
  v.red.corta = true; await v.manda(); es("sin conexión", [falla(), v.campo("empresa").value, v.enviado], ["No se pudo mandar. Tus datos siguen aquí, inténtalo otra vez.", "Festival Sol", false]); v.red.corta = false;
  v.red.contesta = { status: 429, json: { error: "ritmo" } }; await v.manda(); es("muchos intentos desde la misma conexión", falla(), "Hubo muchos intentos seguidos. Espera unos minutos y vuelve a intentar.");
  v.red.contesta = { status: 422, json: { error: "datos", campos: ["correo"] } }; await v.manda(); es("un dato que no acepta el servidor se señala", [v.faltan, falla()], [["correo"], ""]); v.red.contesta = null;
  for (let i = 0; i < 60; i += 1) e.sql("INSERT INTO propuestas (id, clave, creado, para, empresa, ciudad, cuando, nombre, correo, telefono, datos, idioma) VALUES (?, ?, ?, 'bar', '', '', '', '', '', '', '{}', 'es')", `x${i}`, `x${i}`, new Date().toISOString());
  await v.manda(); es("el buzón lleno dice la verdad", [falla(), v.campo("correo").value], ["Hoy recibimos muchas solicitudes. Lo que escribiste sigue aquí, inténtalo mañana.", "ana@ejemplo.com"]);
  const otra = await abrir({ ...e, pestana: v.pestana }); es("y al recargar sigue ahí", [otra.campo("empresa").value, otra.campo("desde").value], ["Festival Sol", LUNES]);
  e.sql("DELETE FROM propuestas"); await otra.manda(); await otra.$("#p-otra").emitir("click");
  es("otra solicitud conserva a quien escribe", [otra.campo("empresa").value, otra.campo("correo").value, otra.enviado], ["", "ana@ejemplo.com", false]);
  es("reintentar usa la misma clave", new Set(v.red.envios.map((x) => x.clave)).size, 1);
});

await grupo("los textos, en los cuatro idiomas", async () => {
  const v = await abrir(entorno()), T = {}; new Function("window", leer("sitio/assets/js/textos.js") + leer("sitio/assets/js/textos-contrataciones.js"))(T); const S = T.VD_TEXTOS_MAS;
  es("ninguno se queda sin su valor", Object.entries(S.es).filter(([k, x]) => ["en", "nl", "fr"].some((l) => String(S[l][k]?.match(/\{\w+\}/g)?.sort()) !== String(x.match(/\{\w+\}/g)?.sort()))).map(([k]) => k), []);
  es("en español se habla de tú, sin dos puntos, rayas ni exclamaciones", Object.entries(S.es).filter(([, x]) => /[:—–¡!]|\bsu (correo|solicitud|nombre)\b|necesitan\b|ustedes?\b/.test(x)).map(([k]) => k), []);
  es("«e-mail» no se parte", ["nl", "fr"].flatMap((l) => Object.entries(S[l]).filter(([, x]) => /e-mail/i.test(x)).map(([k]) => `${l} ${k}`)), []);
  await v.pon({ ...LLENO }); await v.idioma("fr"); await v.marca("modo", "varios"); const primero = `${Number(HOY.slice(0, 4)) + 1}-03-01`; await v.pon({ desde: primero, hasta: primero.replace("03-01", "05-01") });
  es("en francés, el día primero es 1er", v.lista("#p-resumen dl")[1][1], `Du 1er mars au 1er mai ${primero.slice(0, 4)}`);
});

console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
