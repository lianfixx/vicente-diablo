/*
 * El formulario de fiestas de la portada y el de /contacto/, sin red ni navegador: node pruebas/contratar.mjs (Node 22.15 o posterior)
 *
 * Lee el HTML publicado, arma con él una página imitada y corre app.js, fechas.js, contratar.js y contacto.js tal cual. Lo que se manda a
 * /api/propuesta lo recibe la función de verdad, con D1 imitada en SQLite; el estado, la reserva y las gracias son simulados. Se prueba lo
 * que se guarda, lo que se manda y lo que se dice. Cómo se ve se revisa en navegador.js.
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { onRequestPost as propuesta } from "../functions/api/propuesta.js";

const RAIZ = dirname(import.meta.dirname), ORIGEN = "https://ejemplo.test", leer = (f) => readFileSync(join(RAIZ, f), "utf8");

let bien = 0, fallos = 0;
function es(que, dio, esperado = true) {
  const [a, b] = [JSON.stringify(dio), JSON.stringify(esperado)];
  if (a === b) { bien += 1; return; }
  fallos += 1; console.log(`  ✗ ${que}\n    dio      ${a}\n    esperaba ${b}`);
}
async function grupo(nombre, prueba) {
  const antes = fallos;
  try { await prueba(); } catch (e) { fallos += 1; console.log(`  ✗ se interrumpió: ${e.stack.split("\n").slice(0, 4).join(" ")}`); }
  console.log(`${fallos === antes ? "✓" : "✗"} ${nombre}`);
}

/* ---------- La base ---------- */
function entorno() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(join(RAIZ, "datos")).filter((x) => x.endsWith(".sql")).sort()) sql.exec(leer(`datos/${f}`));
  // «?1» se reusa dentro de la misma instrucción: D1 lo acepta así y node:sqlite también.
  const prepare = (q, v = []) => { const correr = () => sql.prepare(q).all(...v).map((f) => ({ ...f })); return { bind: (...x) => prepare(q, x), first: async () => correr()[0] ?? null, run: async () => ({ results: correr() }), all: async () => ({ results: correr() }) }; };
  return { env: { DB: { prepare, batch: async (l) => Promise.all(l.map((p) => p.all())) } }, guardadas: () => sql.prepare("SELECT * FROM propuestas ORDER BY creado").all().map((f) => ({ ...f, datos: JSON.parse(f.datos) })) };
}

/* ---------- Lo mínimo de un navegador ---------- */
const VACIAS = new Set(["meta", "link", "img", "input", "br", "path", "use", "circle", "hr", "source"]);
const camello = (k) => `data-${k.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)}`;
class Nodo {
  constructor(tag, doc) {
    Object.assign(this, { tag, doc, atributos: {}, hijos: [], oidos: {}, padre: null, validity: { badInput: false }, _checked: false, _value: null, offsetWidth: 60, offsetHeight: 40, offsetLeft: 0 });
    this.style = { setProperty() {}, getPropertyValue: () => "" };
    this.dataset = new Proxy({}, { get: (_, k) => this.atributos[camello(k)], set: (_, k, v) => { this.atributos[camello(k)] = String(v); return true; }, has: (_, k) => camello(k) in this.atributos });
  }
  setAttribute(k, v) { this.atributos[k] = String(v); } getAttribute(k) { return this.atributos[k] ?? null; } removeAttribute(k) { delete this.atributos[k]; }
  get hidden() { return "hidden" in this.atributos; } set hidden(v) { if (v) this.atributos.hidden = ""; else delete this.atributos.hidden; }
  get id() { return this.atributos.id || ""; } set id(v) { this.atributos.id = v; }
  get className() { return this.atributos.class || ""; } set className(v) { this.atributos.class = v; }
  get type() { return this.atributos.type || (this.tag === "input" ? "text" : ""); } set type(v) { this.atributos.type = v; }
  get name() { return this.atributos.name || ""; }
  get href() { return this.atributos.href || ""; } set href(v) { this.atributos.href = v; }
  get pathname() { return new URL(this.href, ORIGEN).pathname; } get hash() { return new URL(this.href, ORIGEN).hash; }
  get checked() { return this._checked; }
  set checked(v) { if (v && this.type === "radio") for (const x of this.doc.todos()) if (x.type === "radio" && x.name === this.name) x._checked = false; this._checked = Boolean(v); }
  get options() { return this.todos().filter((x) => x.tag === "option"); }
  get selectedIndex() { return this._indice ?? Math.max(0, this.options.findIndex((o) => "selected" in o.atributos)); } set selectedIndex(i) { this._indice = i; }
  get value() {
    if (this.tag === "select") return this.options[this.selectedIndex]?.value ?? "";
    if (this.tag === "option") return this.atributos.value ?? this.textContent;
    return this._value ?? this.atributos.value ?? (this.tag === "textarea" ? this.textContent : "");
  }
  set value(v) { if (this.tag === "select") { this._indice = this.options.findIndex((o) => o.value === String(v)); return; } this._value = String(v ?? ""); }
  get classList() { const n = this, l = () => n.className.split(" ").filter(Boolean); return { add: (x) => { if (!l().includes(x)) n.className = [...l(), x].join(" "); }, remove: (x) => { n.className = l().filter((y) => y !== x).join(" "); }, toggle(x, si = !l().includes(x)) { if (si) this.add(x); else this.remove(x); }, contains: (x) => l().includes(x) }; }
  get isConnected() { let x = this; while (x.padre) x = x.padre; return x === this.doc; }
  get parentElement() { return this.padre; } get children() { return this.hijos.filter((x) => x instanceof Nodo); }
  set innerHTML(v) { this.hijos = []; }
  get textContent() { return this.hijos.map((x) => (x instanceof Nodo ? x.textContent : x)).join(""); } set textContent(x) { this.hijos = x === "" ? [] : [String(x)]; }
  meter(n, al) { for (const x of n.flat()) { if (x instanceof Nodo) { x.padre?.soltar(x); x.padre = this; } this.hijos[al](x instanceof Nodo ? x : String(x)); } }
  append(...n) { this.meter(n, "push"); } prepend(...n) { this.meter(n.reverse(), "unshift"); }
  soltar(x) { this.hijos = this.hijos.filter((y) => y !== x); } remove() { this.padre?.soltar(this); this.padre = null; }
  replaceChildren(...n) { for (const x of this.hijos) if (x instanceof Nodo) x.padre = null; this.hijos = []; this.append(...n); }
  todos() { return this.children.flatMap((x) => [x, ...x.todos()]); } contains(n) { return n === this || this.todos().includes(n); }
  /** Un selector simple: etiqueta, #id, .clase, [atributo], :checked. Otra cosa es un error, para que nada pase por alto. */
  es(parte) {
    const fichas = [...parte.matchAll(/([#.]?)([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]|:(checked)/g)];
    if (fichas.map((x) => x[0]).join("") !== parte) throw new Error(`la página imitada no entiende «${parte}»`);
    return fichas.every(([, tipo, nombre, k, a, b, c, marcada]) => (marcada ? this._checked : k ? k in this.atributos && (a ?? b ?? c) === undefined || this.atributos[k] === (a ?? b ?? c) && k in this.atributos : tipo === "#" ? this.id === nombre : tipo === "." ? this.classList.contains(nombre) : this.tag === nombre));
  }
  matches(s) {
    return s.split(",").some((t) => {
      const l = t.trim().split(/\s+(?![^[]*\])/); if (!this.es(l.pop())) return false;
      for (let x = this.padre, hijo = l[l.length - 1] === ">" && l.pop(); l.length; x = x.padre, hijo = false) {
        if (!x?.padre) return false;
        if (x.es(l[l.length - 1])) { l.pop(); if (l[l.length - 1] === ">") throw new Error(`la página imitada no entiende «${t}»`); } else if (hijo) return false;
      }
      return true;
    });
  }
  querySelectorAll(s) { return this.todos().filter((n) => n.matches(s)); } querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  closest(s) { for (let x = this; x?.padre; x = x.padre) if (x.matches(s)) return x; return null; }
  addEventListener(t, f) { (this.oidos[t] ||= []).push(f); }
  emitir(type, mas = {}) {
    const e = { type, target: this, detail: 0, preventDefault() {}, stopPropagation() {}, ...mas }, espera = [];
    for (let x = this; x; x = x.padre) { e.currentTarget = x; for (const f of x.oidos[type] || []) espera.push(f(e)); }
    return Promise.all(espera);
  }
  /** Un fieldset o una lista escondidos esconden lo suyo. */
  get seVe() { for (let x = this; x; x = x.padre) if (x.hidden) return false; return true; }
  focus() { this.doc.activeElement = this; } select() {} blur() {} animate() { return {}; } insertAdjacentHTML() {}
  scrollIntoView(o) { this.doc.llevo = { id: this.id || this.className, ...o }; }
  getBoundingClientRect() { return { top: 0, left: 0, width: 300, height: 40, bottom: 40, right: 300 }; }
}
/** El HTML lo escribe el generador y está bien cerrado: basta con leerlo etiqueta por etiqueta. */
function armar(html) {
  const doc = new Nodo("#document"); doc.doc = doc; let aqui = doc;
  const limpio = html.replace(/<!--.*?-->/gs, "").replace(/<(script|style)\b.*?<\/\1>/gs, "").replace(/<!doctype[^>]*>/i, "");
  const letras = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
  for (const [, cierra, tag, atributos, texto] of limpio.matchAll(/<(\/?)([\w-]+)((?:\s+[\w:.-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (texto !== undefined) { if (texto.trim()) aqui.hijos.push(letras(texto)); else if (aqui.hijos.length && !/\n/.test(texto)) aqui.hijos.push(" "); continue; }
    if (cierra) { while (aqui.tag !== tag) aqui = aqui.padre; aqui = aqui.padre; continue; }
    const n = new Nodo(tag, doc); aqui.append(n);
    for (const [, k, v = ""] of atributos.matchAll(/([\w:.-]+)(?:="([^"]*)")?/g)) n.setAttribute(k, letras(v));
    if ("checked" in n.atributos) n.checked = true;
    if (!VACIAS.has(tag)) aqui = n;
  }
  return doc;
}

const GUION = Object.fromEntries(["textos", "datos", "app", "fechas", "contratar", "contacto"].map((f) => [f, leer(`sitio/assets/js/${f}.js`)]));
/** Una pestaña: lo que guarda (`almacen`) sigue ahí al recargar o al ir a otra página del sitio. */
const pestana = () => ({ almacen: {}, recuerdos: {} });
async function abrir(ruta, { p = pestana(), estado = null, reserva = null, gracias = null, env = entorno().env, idiomas = ["es-MX"], falla = null } = {}) {
  const url = new URL(ruta, ORIGEN), archivo = join("sitio", url.pathname, "index.html"), html = leer(archivo), doc = armar(html);
  const guarda = (o) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const red = { enviado: [], lecturas: 0, estado, reserva, gracias, falla, ido: "" }, oyentes = {}, nuevo = (t) => new Nodo(t, doc);
  const ok = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
  const buscar = async (a, { body, headers } = {}) => {
    if (a === "/api/estado") { red.lecturas += 1; const d = typeof red.estado === "function" ? red.estado(red.lecturas) : red.estado; return d ? ok(structuredClone(d)) : ok({}, 503); }
    if (a.startsWith("/api/gracias")) return ok(red.gracias);
    const d = JSON.parse(body); red.enviado.push({ a, d });
    if (red.falla) return ok(red.falla.json, red.falla.status);
    if (a === "/api/reserva") return ok(red.reserva.json, red.reserva.status || 200);
    return propuesta({ request: new Request(ORIGEN + a, { method: "POST", body, headers: { ...headers, Origin: ORIGEN, "CF-Connecting-IP": "203.0.113.7" } }), env, waitUntil() {} });
  };
  Object.assign(doc, {
    createElement: nuevo, getElementById: (id) => doc.todos().find((n) => n.id === id) || null, activeElement: null, startViewTransition: undefined, fonts: { ready: Promise.resolve() },
    documentElement: doc.querySelector("html"), body: doc.querySelector("body"), createRange: () => ({ selectNodeContents() {} }),
  });
  class Observa { observe() {} disconnect() {} }
  const mundo = {
    document: doc, location: { ...Object.fromEntries(["pathname", "search", "hash", "origin", "href"].map((k) => [k, url[k]])), assign: (a) => { red.ido = a; }, replace: (a) => { red.ido = a; } }, history: { state: null, replaceState(_, __, a) { Object.assign(mundo.location, { search: "", pathname: new URL(a, ORIGEN).pathname }); } },
    fetch: buscar, navigator: { languages: idiomas, language: idiomas[0] }, sessionStorage: guarda(p.almacen), localStorage: guarda(p.recuerdos), performance, crypto,
    matchMedia: () => ({ matches: true, addEventListener() {} }), ResizeObserver: Observa, IntersectionObserver: Observa, scrollTo() {}, scrollY: 0, innerHeight: 844, innerWidth: 390, requestAnimationFrame: (f) => setTimeout(f, 0), cancelAnimationFrame() {},
    addEventListener: (t, f) => (oyentes[t] ||= []).push(f), dispatchEvent() {}, getComputedStyle: () => ({}), setTimeout: (f, ms) => setTimeout(f, Math.min(ms || 0, 9000) / 300), clearTimeout,
  };
  const suyos = ["textos", "datos", "app", "fechas", "contratar", "contacto"].filter((g) => html.includes(`/assets/js/${g}.js`));
  const correr = new Function(...Object.keys(mundo), "window", suyos.map((g) => GUION[g]).join("\n;"));
  correr(...Object.values(mundo), mundo);
  for (const f of oyentes.DOMContentLoaded || []) f();
  const calma = async () => { for (let i = 0; i < 12; i += 1) await new Promise((r) => setTimeout(r, 2)); };
  await calma();
  const $ = (s) => { const n = doc.querySelector(s); if (!n) throw new Error(`no está ${s} en ${ruta}`); return n; }, texto = (s) => $(s).textContent.replaceAll("\u00a0", " ");
  return {
    $, doc, red, p, calma, texto, almacen: p.almacen, ve: (s) => $(s).seVe, VD: mundo.VD,
    dice: (s) => ($(s).seVe ? texto(s) : ""),
    async escribe(campos) { for (const [s, v] of Object.entries(campos)) { const n = $(s); if (n.type === "checkbox") n.checked = v; else n.value = v; n.emitir("input"); if (n.type === "checkbox" || n.tag === "select") n.emitir("change"); } await calma(); },
    async elige(nombre, valor) { const n = $(`input[name=${nombre}][value=${valor}]`); n.checked = true; n.emitir("input"); n.emitir("change"); await calma(); },
    async toca(s) { await $(s).emitir("click", { target: $(s), detail: 1 }); await calma(); },
    async dia(f) { while (!doc.querySelector(`[data-fecha="${f}"]`)) { const visto = doc.querySelector(".calendario button").dataset.fecha; await $(visto > f ? "#mes-antes" : "#mes-despues").emitir("click"); } await $(`[data-fecha="${f}"]`).emitir("click"); await calma(); },
    async manda(s) { const h = $(s).emitir("submit"); await calma(); await h; await calma(); },
    async idioma(l) { await $(`.idiomas [data-idioma=${l}]`).emitir("click"); await calma(); },
    marcados: () => doc.querySelectorAll("[aria-invalid=true]").filter((n) => n.seVe).map((n) => n.id),
  };
}

/* ---------- Un sitio con precios ---------- */
const HOY = "2027-01-01", TOTAL = { mxn: 950000, usd: 53000, eur: 46000 };
const fila = { solo: TOTAL, duo: TOTAL, trio: TOTAL, banda: null };
const ESTADO = {
  abierto: true, conciertos: [], ocupadas: ["2027-02-18"], comprometidas: ["2027-02-18"], temporada: [], correo: "", telefono: "", domicilio: "",
  reserva: { prueba: false, minimoDias: 15, maximoDias: 540, anticipo: 50, hoy: HOY, sonido: "incluido", viaje: { costa: 0, mexico: 1, europa: 0 }, formatos: { solo: { horas: 2, musicos: 1 }, duo: { horas: 2, musicos: 2 }, trio: { horas: 2, musicos: 3 }, banda: { horas: 3, musicos: 4 } }, precios: { costa: fila, mexico: fila, europa: fila } },
};
const con = (cambios) => { const e = structuredClone(ESTADO); cambios(e); return e; };
const DATOS = { "#r-lugar": "Mazunte, Hotel Zoa", "#r-hora": "18:30", "#r-nombre": "Ana Ruiz", "#r-correo": "ana@example.com", "#r-telefono": "954 123 4567" };
const seguidos = (de, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${de}T12:00:00Z`) + i * 864e5).toISOString().slice(0, 10));

await grupo("lo escrito en fiestas sigue ahí al recargar", async () => {
  const p = pestana(), v = await abrir("/es/", { p, estado: ESTADO });
  await v.elige("region", "mexico"); await v.elige("formato", "trio"); await v.dia("2027-03-20"); await v.escribe({ ...DATOS, "#r-acepto": true });
  const g = JSON.parse(p.almacen["vd-reserva"]);
  es("la casilla de aceptar y la trampa para robots no se guardan", ["acepto", "sitio"].some((k) => k in g), false);
  const r = await abrir("/es/", { p, estado: ESTADO });
  es("vuelven los datos", Object.keys(DATOS).map((s) => r.$(s).value), Object.values(DATOS));
  es("y lo elegido", [r.$("input[name=region]:checked").value, r.$("input[name=formato]:checked").value, r.$('.calendario [aria-pressed="true"]').dataset.fecha], ["mexico", "trio", "2027-03-20"]);
  es("aceptar las condiciones se pide otra vez", r.$("#r-acepto").checked, false);
  const o = await abrir("/es/", { p, estado: con((e) => { e.ocupadas.push("2027-03-20"); }) });
  es("si entretanto se ocupó ese día, lo dice junto al calendario y conserva lo demás", [/no está libre/.test(o.dice("#r-dia")), o.$("#r-nombre").value], [true, "Ana Ruiz"]);
  const viejo = pestana(); viejo.almacen["vd-reserva"] = JSON.stringify({ clave: "a".repeat(32), fecha: "2027-03-20", region: "costa", formato: "solo", lugar: "Zipolite" });
  const w = await abrir("/es/", { p: viejo, estado: ESTADO });
  es("lo que se guardaba antes también se lee", [w.$("#r-lugar").value, w.$("#r-nombre").value, w.$("input[name=formato]:checked").value], ["Zipolite", "", "solo"]);
});

await grupo("volver del pago no borra la hora ni abre otra reserva", async () => {
  const p = pestana(), v = await abrir("/es/", { p, estado: ESTADO, reserva: { json: { url: "https://pago.test/x", id: "x" } } });
  await v.dia("2027-03-20"); await v.escribe({ ...DATOS, "#r-acepto": true }); await v.manda("#reserva");
  es("abre el pago", v.red.ido, "https://pago.test/x");
  const r = await abrir("/es/", { p, estado: ESTADO, reserva: { json: { url: "https://pago.test/y", id: "x" } } });
  await r.dia("2027-03-21"); await r.escribe({ "#r-acepto": true }); await r.manda("#reserva");
  const [a, b] = [v.red.enviado[0].d, r.red.enviado[0].d];
  es("al cambiar el día viajan la hora y los datos que ya había dado", [b.hora, b.nombre, b.correo, b.telefono, b.fecha], ["18:30", "Ana Ruiz", "ana@example.com", "+52 954 123 4567", "2027-03-21"]);
  es("con la misma clave", a.clave === b.clave && a.clave.length === 32);
  await abrir("/gracias/?sesion=cs_x", { p, estado: ESTADO, gracias: { pagado: true, tipo: "anticipo", estado: "apartada", saldo: 475000, importe: 475000, moneda: "mxn", cotizacion: "x" } });
  es("al quedar pagado se borra", "vd-reserva" in p.almacen, false);
});

await grupo("el aviso del día sale junto al calendario", async () => {
  const v = await abrir("/es/", { estado: ESTADO });
  await v.manda("#reserva");
  es("sin día, se pide ahí y no junto al botón", [v.dice("#r-dia"), v.dice("#r-falla")], ["Elige un día en el calendario.", ""]);
  es("y se lleva a la vista", v.doc.llevo.id, "r-dia");
  await v.idioma("en"); es("cambia de idioma", v.dice("#r-dia"), "Pick a day on the calendar.");
  await v.dia("2027-03-20"); es("al elegirlo se quita", v.dice("#r-dia"), "");
});

await grupo("con precio publicado se pide una cotización, no el precio", async () => {
  const { env, guardadas } = entorno(), p = pestana(), v = await abrir("/es/", { p, estado: ESTADO, env });
  await v.dia("2027-03-20");
  const cierre = () => v.$(".cierre").textContent;
  es("debajo del botón de pagar no va quién cobra, ni los plazos, ni el aviso de la cotización", [/Sistemas Digitales|cinco días|Cambios, cancelaciones/.test(cierre()), v.ve("#r-nota")], [false, false]);
  await v.toca("#r-cotizar button");
  es("el botón y lo que se explica", [v.texto("#r-pagar"), v.dice("#trato-aviso")], ["Pedir cotización", "Cuéntanos qué necesitas y te llega una cotización."]);
  es("el precio se queda como referencia, sin lo que se pagaría hoy", [v.dice("#trato-titulo"), v.dice("#trato-total"), v.ve("#trato-hoy"), v.ve("#trato-resto"), v.ve('[data-t="contratar.resto.enlace"]'), v.ve('[data-t="contratar.resto.p"]')], ["Precio de referencia", "$9,500 MXN", false, false, false, true]);
  es("el teléfono pasa a ser opcional y se dice cómo llega la respuesta", [v.ve('[for="r-telefono"] .opcional'), v.dice("#r-nota")], [true, "Te contestamos por correo o por WhatsApp, con un enlace para revisar todo y apartar la fecha."]);
  es("los datos fiscales no salen hasta pedir factura", v.ve("#r-razon"), false);
  await v.escribe({ ...DATOS, "#r-telefono": "", "#r-factura": true });
  es("al pedirla, sí", ["razon", "rfc", "regimen", "cp", "cfdi"].map((n) => v.ve(`#r-${n}`)), Array(5).fill(true));
  await v.escribe({ "#r-razon": "Hotel Zoa SA de CV", "#r-rfc": "HZO010101AB1", "#r-cp": "70902", "#r-cfdi": "G03 Gastos en general", "#r-mas": "Es una boda" });
  const r = await abrir("/es/", { p, estado: ESTADO, env });
  es("al recargar sigue pidiendo una cotización, con su factura", [r.texto("#r-pagar"), r.ve("#r-razon"), r.$("#r-razon").value, r.$("#r-cfdi").value], ["Pedir cotización", true, "Hotel Zoa SA de CV", "G03 Gastos en general"]);
  await r.manda("#reserva");
  const { d } = r.red.enviado[0];
  es("manda todo en español", d.datos, { zona: "Costa de Oaxaca", formato: "A dúo", hora: "18:30", moneda: "MXN", factura: true, razon: "Hotel Zoa SA de CV", rfc: "HZO010101AB1", cp: "70902", cfdi: "G03 Gastos en general", mas: "Es una boda" });
  es("y llega a la base", guardadas().map((x) => [x.para, x.ciudad, x.cuando, x.datos.razon, x.datos.factura]), [["fiesta", "Mazunte, Hotel Zoa", "2027-03-20", "Hotel Zoa SA de CV", true]]);
  es("la confirmación repite lo pedido, el correo y qué sigue", [r.dice("#r-listo-r"), r.dice("#r-listo-p")], ["A dúo, Mazunte, Hotel Zoa, 20 de marzo de 2027, 18:30, con factura.", "Te contestamos a ana@example.com, con un enlace para revisar todo y apartar la fecha."]);
  await r.idioma("fr"); es("y cambia de idioma", [r.dice("#r-listo-r"), r.dice("#r-listo-p")], ["En duo, Mazunte, Hotel Zoa, 20 mars 2027, 18:30, avec facture.", "On te répond à ana@example.com, avec un lien pour tout vérifier et réserver la date."]);
  es("lo guardado se borra al mandarlo", "vd-reserva" in p.almacen, false);
  await r.toca("#r-listo button"); es("se puede pedir otra fecha con los mismos datos", [r.ve("#reserva"), r.$("#r-nombre").value, r.$("#r-mas").value], [true, "Ana Ruiz", ""]);
  await r.escribe({ "#r-factura": false }); await r.manda("#reserva");
  es("sin factura no viajan sus datos", Object.keys(r.red.enviado[1].d.datos).filter((k) => /razon|rfc|cp|cfdi|regimen/.test(k)), []);
  const s = await abrir("/es/", { estado: ESTADO });
  await s.elige("region", "otro"); es("sin precio, se pide el precio", [s.texto("#r-pagar"), s.ve("#trato-cuentas")], ["Pedir el precio", false]);
  await s.elige("region", "costa"); await s.dia("2027-01-05"); es("con pocos días se pide una cotización, con el precio a la vista", [s.texto("#r-pagar"), s.dice("#trato-total"), /Falta poco/.test(s.dice("#trato-aviso"))], ["Pedir cotización", "$9,500 MXN", true]);
});

await grupo("lo que se escribe a mano para una fiesta", async () => {
  const { env, guardadas } = entorno(), v = await abrir("/es/", { estado: ESTADO, env });
  await v.toca("#r-cotizar button"); await v.escribe({ ...DATOS, "#r-telefono": "", "#r-factura": true, "#r-rfc": "GALE75", "#r-cp": "709" }); await v.manda("#reserva");
  es("un RFC o un código postal que no sirve se dice ahí mismo y no se manda", [v.dice("#r-rfc-f"), v.dice("#r-cp-f"), v.red.enviado.length], ["El RFC lleva 12 o 13 letras y números. Si es de otro país, cambia la moneda y no elijas uso del CFDI. Si no lo tienes a la mano, déjalo en blanco.", "El código postal lleva 5 números.", 0]);
  const regimenes = v.$("#r-regimen").querySelectorAll("option").map((o) => o.textContent);
  es("el régimen se elige, también el de quien no es empresa", [regimenes.length > 10, ["605", "616", "626", "601"].every((n) => regimenes.some((x) => x.startsWith(n)))], [true, true]);
  await v.escribe({ "#r-rfc": "gale-750101-ab1", "#r-cp": "70902", "#r-regimen": regimenes[2] }); await v.manda("#reserva");
  es("el RFC se guarda como lo pide el SAT", guardadas().map((x) => [x.datos.regimen, x.datos.rfc]), [["616 Sin obligaciones fiscales", "GALE750101AB1"]]);
  es("sin día, no promete un enlace para apartarlo", v.dice("#r-listo-p"), "Te contestamos a ana@example.com con el precio. Cuando tengas el día, lo apartas en línea.");
  const valen = []; for (const x of regimenes.slice(1)) { const o = entorno(), t = await abrir("/es/", { estado: ESTADO, env: o.env }); await t.toca("#r-cotizar button"); await t.escribe({ ...DATOS, "#r-telefono": "", "#r-factura": true, "#r-regimen": x }); await t.manda("#reserva"); valen.push(o.guardadas()[0]?.datos.regimen); }
  es("el servidor acepta todos los de la lista", valen, regimenes.slice(1));
  // Diez dígitos sin clave son de México solo si la fiesta es aquí.
  const tel = async (region) => { const t = await abrir("/es/", { estado: ESTADO }); await t.elige("region", region); if (t.ve("#r-cotizar button") && t.texto("#r-pagar") !== "Pedir cotización") await t.toca("#r-cotizar button"); await t.escribe({ ...DATOS, "#r-telefono": "612 345 6789" }); await t.manda("#reserva"); return t.red.enviado[0]?.d.telefono ?? t.dice("#r-telefono-f"); };
  es("a un teléfono de otro país no se le pone la clave de México", [await tel("costa"), await tel("otro")], ["+52 612 345 6789", "Escribe tu número completo, con clave de país."]);
});

await grupo("en Europa el calendario abre cuando Vicente está allá", async () => {
  const mayo = con((e) => { e.temporada = seguidos("2027-05-05", 21).filter((f) => f !== "2027-05-10"); e.ocupadas.push("2027-05-10"); });
  const v = await abrir("/nl/", { estado: mayo, idiomas: ["nl-NL"] });
  es("en neerlandés ya viene Europa y abre en mayo", [v.$("input[name=region]:checked").value, v.texto("#mes-nombre")], ["europa", "mei 2027"]);
  es("dice de qué día a qué día, aunque uno ya esté vendido", v.dice("#r-temporada"), "Vicente is in Europa van 5 tot en met 25 mei 2027.");
  await v.idioma("fr"); es("en francés", v.dice("#r-temporada"), "Vicente est en Europe du 5 au 25 mai 2027.");
  await v.idioma("en"); es("en inglés se va a la costa, que es lo suyo", [v.dice("#r-temporada"), v.texto("#mes-nombre")], ["", "January 2027"]);
  await v.elige("region", "europa"); es("y al elegir Europa vuelve a mayo", [v.dice("#r-temporada"), v.texto("#mes-nombre")], ["Vicente is in Europe from May 5 to May 25, 2027.", "May 2027"]);
  await v.toca("#mes-despues"); await v.elige("formato", "solo"); es("quien mueve el calendario se queda en su mes", v.texto("#mes-nombre"), "June 2027");
  await v.elige("region", "costa"); es("si ese mes tiene días libres en la otra zona, también", v.texto("#mes-nombre"), "June 2027");
  const dos = await abrir("/es/", { estado: con((e) => { e.temporada = [...seguidos("2027-05-28", 8), "2027-07-10"]; }) });
  await dos.elige("region", "europa"); es("con dos viajes dice los dos", dos.dice("#r-temporada"), "Vicente está en Europa del 28 de mayo al 4 de junio de 2027 y el 10 de julio de 2027.");
});

await grupo("si el precio cambia, ninguna moneda se queda con el viejo", async () => {
  const pagar = async (estado) => {
    const v = await abrir("/en/", { estado, idiomas: ["en-US"], reserva: { status: 409, json: { error: "precio", total: 60000, horas: 3, musicos: 2, sonido: "cliente" } } });
    await v.dia("2027-03-20"); await v.escribe({ ...DATOS, "#r-telefono": "+52 954 123 4567", "#r-acepto": true }); await v.manda("#reserva"); return v;
  };
  const nuevo = con((e) => { e.reserva.precios.costa.duo = { mxn: 1080000, usd: 60000, eur: 52000 }; });
  const a = await pagar((n) => (n > 1 ? nuevo : ESTADO));
  es("el total y los pesos dicen lo mismo", [a.dice("#trato-total"), a.dice("#trato-pesos"), a.texto("[data-detalle=duo]")], ["US$600", "That’s MX$10,800 if you pay in pesos.", "3-hour set"]);
  es("y lo avisa junto al botón", /price changed/.test(a.dice("#r-falla")));
  const b = await pagar(ESTADO);
  es("si la lectura llega vieja, manda el servidor y los pesos viejos no se enseñan", [b.dice("#trato-total"), b.dice("#trato-pesos")], ["US$600", ""]);
  es("lo escrito sigue ahí", b.$("#r-nombre").value, "Ana Ruiz");
});

await grupo("lo que puede salir mal, dicho junto al botón", async () => {
  const v = await abrir("/es/", { estado: ESTADO, reserva: { status: 409, json: { error: "fecha_fuera" } } });
  await v.dia("2027-01-16"); await v.escribe({ ...DATOS, "#r-acepto": true }); await v.manda("#reserva");
  es("el día dejó de poderse pagar en línea", [/Falta poco/.test(v.dice("#r-falla")), v.texto("#r-pagar")], [true, "Pedir cotización"]);
  v.red.falla = { status: 429, json: { error: "lleno" } }; await v.manda("#reserva");
  es("el buzón está lleno", [v.dice("#r-falla"), v.$("#r-lugar").value, "vd-reserva" in v.almacen], ["Hoy recibimos muchas solicitudes. Lo que escribiste sigue aquí, inténtalo mañana.", "Mazunte, Hotel Zoa", true]);
  v.red.falla = { status: 429, json: { error: "ritmo" } }; await v.manda("#reserva"); es("muchos intentos seguidos es otra cosa", /Espera unos minutos/.test(v.dice("#r-falla")));
  const r = await abrir("/es/", { estado: ESTADO, reserva: { status: 429, json: { error: "lleno" } } });
  await r.dia("2027-03-20"); await r.escribe({ ...DATOS, "#r-acepto": true }); await r.manda("#reserva");
  es("el «lleno» de la reserva sigue ofreciendo mandarlo como solicitud", [/no se puede apartar en línea/.test(r.dice("#r-falla")), r.texto("#r-pagar")], [true, "Pedir cotización"]);
});

await grupo("dudas y aclaraciones", async () => {
  const { env, guardadas } = entorno(), p = pestana(), v = await abrir("/contacto/?motivo=2&c=abc123def456", { p, estado: ESTADO, env });
  await v.escribe({ "#d-mensaje": "¿Puedo cambiar la hora?", "#d-nombre": "Ana Ruiz" });
  const r = await abrir("/contacto/?motivo=2&c=abc123def456", { p, estado: ESTADO, env });
  es("lo escrito sigue ahí al recargar", [r.$("#d-mensaje").value, r.$("#d-nombre").value, r.$("#d-motivo").selectedIndex], ["¿Puedo cambiar la hora?", "Ana Ruiz", 1]);
  await r.manda("#duda"); es("falta el correo", r.marcados(), ["d-correo"]);
  await r.escribe({ "#d-correo": "ana@example.com" }); r.red.falla = { status: 429, json: { error: "lleno" } }; await r.manda("#duda");
  es("con el buzón lleno lo dice y no borra nada", [r.dice("#d-falla"), r.$("#d-mensaje").value], ["Hoy recibimos muchas solicitudes. Lo que escribiste sigue aquí, inténtalo mañana.", "¿Puedo cambiar la hora?"]);
  r.red.falla = null; await r.manda("#duda");
  es("llega con su contratación", guardadas().map((x) => [x.para, x.datos.motivo, x.datos.contrato, x.datos.mas]), [["duda", "Algo de mi contratación", "abc123def456", "¿Puedo cambiar la hora?"]]);
  es("la confirmación dice a qué correo se contesta", r.dice("#d-listo-p"), "Te contestamos a ana@example.com.");
  await r.idioma("nl"); es("y cambia de idioma", r.dice("#d-listo-p"), "We antwoorden op ana@example.com.");
  es("lo guardado se borra al mandarlo", "vd-duda" in p.almacen, false);
  const q = pestana(), a = await abrir("/contacto/", { p: q, estado: ESTADO }); await a.escribe({ "#d-motivo": "Una queja", "#d-mensaje": "No llegó el recibo" });
  es("sin enlace, también vuelve el motivo elegido", (await abrir("/contacto/", { p: q, estado: ESTADO })).$("#d-motivo").value, "Una queja");
  const b = await abrir("/contacto/?motivo=3", { p: q, estado: ESTADO }); es("el motivo de un enlace nuevo manda, y el mensaje se queda", [b.$("#d-motivo").value, b.$("#d-mensaje").value], ["Una propina", "No llegó el recibo"]);
});

await grupo("la ciudad del concierto, en el idioma de la página", async () => {
  for (const guardada of ["La Haya", "Den Haag", "the hague"]) {
    const v = await abrir("/es/", { estado: con((e) => { e.conciertos = [{ fecha: "2027-02-18", hora: "20:30", lugar: "Musicon", ciudad: guardada, enlace: "" }, { fecha: "2027-03-01", hora: "", lugar: "Bar Uno", ciudad: "Mazunte", enlace: "" }]; }) }), dio = [];
    for (const l of ["es", "en", "nl", "fr"]) { await v.idioma(l); dio.push(v.texto("#fechas-lista strong")); }
    es(`guardada como «${guardada}»`, dio, ["Musicon, La Haya", "Musicon, The Hague", "Musicon, Den Haag", "Musicon, La Haye"]);
    es("la que no está en la lista sale como viene", v.doc.querySelectorAll("#fechas-lista strong")[1].textContent, "Bar Uno, Mazunte");
  }
});

await grupo("los nombres de los campos", async () => {
  for (const ruta of ["es", "en", "nl", "fr", "contacto", "gracias"]) {
    const doc = armar(leer(`sitio/${ruta}/index.html`)), campos = doc.querySelectorAll("input, select, textarea").filter((n) => n.closest(".campo") || n.closest(".casilla"));
    es(`/${ruta}/: cada campo tiene su nombre`, campos.filter((n) => !(doc.todos().some((l) => l.tag === "label" && l.getAttribute("for") === n.id && l.textContent.trim()) || n.closest("label"))).map((n) => n.id), []);
    es(`/${ruta}/: lo opcional va aparte, en gris`, doc.todos().filter((n) => n.tag === "label" && /\((opcional|optional|optioneel|facultatif)\)/.test(n.textContent) && !n.querySelector(".opcional")).map((n) => n.textContent), []);
    es(`/${ruta}/: cada aviso de un campo existe`, campos.flatMap((n) => (n.getAttribute("aria-describedby") || "").split(" ").filter((id) => id && !doc.todos().some((x) => x.id === id))), []);
  }
});

console.log(`\nRESULTADO: ${fallos ? `${fallos} fallos` : "aprobado"} (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
