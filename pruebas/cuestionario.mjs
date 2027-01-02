/*
 * El cuestionario de principio a fin, sin red ni navegador: node pruebas/cuestionario.mjs (Node 22.15 o posterior)
 *
 * Corre cuestionario.js tal cual sobre una página imitada y contra las funciones de verdad, con D1 imitada en SQLite. Así se
 * prueba lo que en navegador.js va con un servidor simulado: que todo lo contestado llega a la base, que dos ventanas no se
 * pisan, que 100 % es 100 % y qué pasa después de enviarlo. Cómo se ve se revisa en navegador.js.
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { onRequestGet, onRequestPut } from "../functions/api/cuestionario.js";
import { onRequestPost as enlaceNuevo } from "../functions/api/panel/cuestionario.js";
import { borrarPersonal } from "../functions/_cuestionario.js";

const RAIZ = dirname(import.meta.dirname), ORIGEN = "https://ejemplo.test";
const [PREGUNTAS_JS, CUESTIONARIO_JS] = ["preguntas", "cuestionario"].map((f) => readFileSync(join(RAIZ, `sitio/assets/js/${f}.js`), "utf8"));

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

/* ---------- La base y las funciones ---------- */
function entorno() {
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(join(RAIZ, "datos")).filter((x) => x.endsWith(".sql")).sort()) sql.exec(readFileSync(join(RAIZ, "datos", f), "utf8"));
  const espera = () => new Promise((r) => setImmediate(r)); // deja que otras solicitudes se crucen
  const prepare = (q, v = []) => { const correr = () => sql.prepare(q).all(...v).map((f) => ({ ...f })); return { correr, bind: (...x) => prepare(q, x), first: async () => { await espera(); return correr()[0] ?? null; }, run: async () => { await espera(); return { results: correr() }; }, all: async () => { await espera(); return { results: correr() }; } }; };
  const env = { DB: { prepare, batch: async (l) => l.map((p) => ({ results: p.correr() })) } };
  const fila = () => prepare("SELECT respuestas, actualizado, terminado FROM cuestionario").correr()[0];
  return { env, guardado: () => JSON.parse(fila()?.respuestas || "{}"), fila, sql: (q, ...v) => sql.prepare(q).run(...v) };
}
const crearEnlace = async (env) => (await (await enlaceNuevo({ request: new Request(`${ORIGEN}/api/panel/cuestionario`, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }), env })).json()).url.split("#")[1];

/* ---------- Lo mínimo de un navegador ---------- */
let enfoque = null;
class Nodo {
  constructor(tag, doc) { Object.assign(this, { tag, doc, atributos: {}, hijos: [], oidos: {}, padre: null, style: {}, checked: false, _value: "", offsetHeight: 80 }); }
  setAttribute(k, v) { this.atributos[k] = String(v); if (k === "checked") this.checked = true; if (k === "value") this._value = String(v); }
  getAttribute(k) { return this.atributos[k] ?? null; }
  removeAttribute(k) { delete this.atributos[k]; }
  get hidden() { return "hidden" in this.atributos; } set hidden(v) { if (v) this.atributos.hidden = ""; else delete this.atributos.hidden; }
  get disabled() { return "disabled" in this.atributos; } set disabled(v) { if (v) this.atributos.disabled = ""; else delete this.atributos.disabled; }
  get open() { return "open" in this.atributos; } set open(v) { if (v) this.atributos.open = ""; else delete this.atributos.open; }
  get id() { return this.atributos.id || ""; } set id(v) { this.atributos.id = v; }
  get className() { return this.atributos.class || ""; } set className(v) { this.atributos.class = v; }
  get type() { return this.atributos.type || (this.tag === "input" ? "text" : ""); } get name() { return this.atributos.name || ""; }
  get value() { return this._value; } set value(v) { this._value = String(v ?? ""); }
  get dataset() { return { ir: this.atributos["data-ir"], campo: this.atributos["data-campo"] }; }
  get classList() { const n = this, l = () => n.className.split(" ").filter(Boolean); return { add: (x) => { if (!l().includes(x)) n.className = [...l(), x].join(" "); }, remove: (x) => { n.className = l().filter((y) => y !== x).join(" "); }, toggle(x, si) { if (si) this.add(x); else this.remove(x); }, contains: (x) => l().includes(x) }; }
  get isConnected() { let x = this; while (x.padre) x = x.padre; return x === this.doc; }
  set innerHTML(v) { this.hijos = []; }
  get textContent() { return this.hijos.map((x) => (x instanceof Nodo ? x.textContent : x)).join(""); } set textContent(x) { this.hijos = x === "" ? [] : [String(x)]; }
  append(...n) { for (const x of n.flat()) { if (x instanceof Nodo) { x.padre?.soltar(x); x.padre = this; } this.hijos.push(x instanceof Nodo ? x : String(x)); } }
  soltar(x) { this.hijos = this.hijos.filter((y) => y !== x); }
  replaceChildren(...n) { for (const x of this.hijos) if (x instanceof Nodo) x.padre = null; this.hijos = []; this.append(...n.filter((x) => x !== "")); }
  remove() { this.padre?.soltar(this); this.padre = null; }
  todos() { return this.hijos.filter((x) => x instanceof Nodo).flatMap((x) => [x, ...x.todos()]); }
  contains(n) { return n === this || this.todos().includes(n); }
  es(parte) { return [...parte.matchAll(/([#.]?)([\w-]+)(?![^[]*\])|\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, tipo, nombre, k, v]) => (k ? k in this.atributos && (v === undefined || this.atributos[k] === v) : tipo === "#" ? this.id === nombre : tipo === "." ? this.classList.contains(nombre) : this.tag === nombre)); }
  cumple(selector) { return selector.split(",").some((s) => { const l = s.trim().split(/\s+(?![^[]*\])/); if (!this.es(l.pop())) return false; for (let x = this.padre; x && l.length; x = x.padre) if (x.es?.(l[l.length - 1])) l.pop(); return !l.length; }); }
  querySelectorAll(s) { return this.todos().filter((n) => n.cumple(s)); } querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  closest(s) { for (let x = this; x; x = x.padre) if (x.cumple?.(s)) return x; return null; }
  addEventListener(t, f, o) { (this.oidos[t] ||= []).push({ f, una: !!o?.once, antes: o === true }); }
  emitir(type, mas = {}) {
    const ruta = []; for (let x = this; x; x = x.padre) ruta.push(x);
    const e = { type, target: this, detail: 0, defaultPrevented: false, parado: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.parado = true; }, ...mas };
    const toca = (x, antes) => { e.currentTarget = x; for (const o of [...(x.oidos[type] || [])]) if (o.antes === antes) { if (o.una) x.oidos[type] = x.oidos[type].filter((y) => y !== o); o.f(e); } };
    for (const x of [...ruta].reverse()) if (!e.parado) toca(x, true);
    for (const x of ruta) if (!e.parado) toca(x, false);
    return e;
  }
  get seVe() { for (let x = this; x; x = x.padre) if (x.hidden) return false; return true; }
  focus() { enfoque = this; } scrollIntoView() {} setSelectionRange() {} getBoundingClientRect() { return { top: 0, height: 44 }; }
}

/** Abre el enlace en una ventana. Dos ventanas del mismo `telefono` comparten cookie y almacenamiento. */
const telefono = () => ({ cookie: "", almacen: {} });
async function ventana({ env, token, tel = telefono(), larga = false }) {
  const doc = new Nodo("#document"); doc.doc = doc;
  const nuevo = (t) => new Nodo(t, doc), pon = (t, id, en = doc, atributos = {}) => { const n = nuevo(t); n.id = id; for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v); en.append(n); return n; };
  const cabeza = pon("header", "avance"); pon("button", "donde", cabeza); pon("span", "ciento", cabeza); pon("span", "guardado", cabeza); pon("div", "barra", cabeza);
  const main = pon("main", "contenido"), pasos = pon("div", "pasos", doc, { class: "pasos" }); pon("p", "falla", pasos, { hidden: "" }); pon("button", "atras", pasos); const sigue = pon("button", "sigue", pasos, { type: "submit" });
  Object.assign(doc, { createElement: nuevo, createElementNS: (_, t) => nuevo(t), getElementById: (id) => doc.todos().find((n) => n.id === id) || null }); doc.oculta = false;
  Object.defineProperties(doc, { activeElement: { get: () => enfoque }, hidden: { get: () => doc.oculta, set() {} } });
  const oyentes = {}, red = { corta: false, vuela: 0, lecturas: 0, envios: [] }, historia = [], ojos = [];
  const buscar = async (ruta, { method = "GET", headers, body } = {}) => {
    red.vuela += 1; if (method === "GET") red.lecturas += 1; else red.envios.push(JSON.parse(body));
    try {
      if (red.corta === true) throw new TypeError("Failed to fetch");
      const r = await (method === "GET" ? onRequestGet : onRequestPut)({ request: new Request(ORIGEN + ruta, { method, body, headers: { ...headers, Origin: ORIGEN, ...(tel.cookie && { Cookie: tel.cookie }) } }), env });
      tel.cookie = r.headers.get("Set-Cookie")?.split(";")[0] || tel.cookie;
      if (red.corta === "vuelta") throw new TypeError("Failed to fetch"); // llegó, pero la respuesta se perdió
      return { ok: r.ok, status: r.status, json: () => r.json() };
    } finally { red.vuela -= 1; }
  };
  const relojes = new Set(), reloj = (f, ms) => { const t = setTimeout(() => { relojes.delete(t); f(); }, Math.min(ms, 9000) / 100); relojes.add(t); return t; };
  const calma = async () => { for (let quieto = 0; quieto < 12; quieto = red.vuela || (relojes.size && !red.corta) ? 0 : quieto + 1) await new Promise((r) => setTimeout(r, 1)); };
  const mundo = {
    document: doc, location: { hash: `#${token}`, reload() {} }, fetch: buscar, addEventListener: (t, f) => (oyentes[t] ||= []).push(f), scrollTo() {}, scrollY: 0, scrollBy: () => { red.bajo = true; }, innerHeight: 800, matchMedia: () => ({ matches: true }),
    history: { pushState: (s) => historia.push(s), replaceState: (s) => { historia[Math.max(0, historia.length - 1)] = s; } }, setTimeout: reloj, clearTimeout: (t) => { relojes.delete(t); clearTimeout(t); },
    localStorage: { getItem: (k) => tel.almacen[k] ?? null, setItem: (k, v) => { if (tel.lleno) throw new Error("QuotaExceededError"); tel.almacen[k] = v; }, removeItem: (k) => { delete tel.almacen[k]; } },
    IntersectionObserver: class { constructor(f) { this.f = f; } observe(n) { ojos.push(this); reloj(() => this.f([{ isIntersecting: !larga, boundingClientRect: { top: 900 } }]), 1); } disconnect() { this.f = () => {}; } },
  };
  new Function(...Object.keys(mundo), "window", `${PREGUNTAS_JS};const { VD_PREGUNTAS, VD_ENPALABRAS, VD_REGLAS } = window;${CUESTIONARIO_JS}`)(...Object.values(mundo), mundo);
  await calma();
  const P = mundo.VD_PREGUNTAS, campo = (id) => main.querySelectorAll(`[data-campo="r-${id}"]`)[0], todos = () => main.todos().filter((n) => n.seVe);
  const v = {
    P, main, red, doc, calma, tel, historia, ojos, reglas: mundo.VD_REGLAS,
    get paso() { return historia[historia.length - 1].paso; }, get titulo() { return main.querySelector("h1").textContent; }, get boton() { return sigue.textContent; }, get texto() { return main.textContent.replaceAll("\u00a0", " "); },
    get avance() { return doc.getElementById("barra").getAttribute("aria-valuetext"); }, get aviso() { const f = doc.getElementById("falla"); return f.hidden ? "" : f.textContent; }, get estado() { return doc.getElementById("guardado").textContent; },
    async sigue() { const f = main.querySelector("form"); f.emitir("submit"); await calma(); },
    async toca(texto) { const b = todos().find((n) => ["button", "a"].includes(n.tag) && n.textContent === texto); if (!b) throw new Error(`no está «${texto}» en «${v.titulo}»`); b.emitir("click"); await calma(); },
    async atras() { doc.getElementById("atras").emitir("click"); await calma(); },
    async ve(id) { doc.getElementById("donde").emitir("click"); await calma(); const b = main.querySelector(`[data-ir="${id}"]`); if (!b) throw new Error(`no está ${id}`); b.emitir("click"); await calma(); },
    marca(valor, si = true, en = main.querySelector(".opciones")) {
      const c = en?.querySelectorAll("input").find((x) => x.value === valor); if (!c) throw new Error(`no está la opción «${valor}» en «${v.titulo}»`);
      if (c.type === "radio") { if (c.checked) return; for (const x of en.querySelectorAll("input")) x.checked = false; c.checked = true; } else { if (c.checked === si) return; c.checked = si; }
      c.emitir("change");
    },
    escribe(id, valor) { const c = campo(id)?.querySelector("input, textarea") || main.querySelectorAll("textarea").find((x) => x.id === id); if (!c) throw new Error(`no está ${id} en «${v.titulo}»`); c.value = valor; c.emitir("input"); },
    dice: (id) => campo(id)?.textContent.replaceAll("\u00a0", " ") || "", visible: (id) => !!campo(id)?.seVe,
    async vuelve() { doc.oculta = true; doc.emitir("visibilitychange"); doc.oculta = false; doc.emitir("visibilitychange"); await calma(); },
    async conexion() { for (const f of oyentes.online || []) f(); await calma(); },
    apaga() { for (const t of relojes) clearTimeout(t); relojes.clear(); }, // se queda sin batería: la página no alcanza a hacer nada
    cierra() { doc.oculta = true; doc.emitir("visibilitychange"); for (const t of relojes) clearTimeout(t); },
  };
  /* Contesta la pregunta a la vista: lo que diga `pide`, y en lo demás la primera opción o algo que sirva. */
  const PONE = { solo: ["6000", "600"], duo: ["8000", "950"], trio: ["12000", "1500"], banda: ["18000", "2500"], lejos: ["4000", "150"], medio: ["1500", "150"], cerca: ["500", "150"], europa: ["150", "150"], regreso_total: ["40000", "1"], cruzar: ["2000", "2000"], cruzar_mas: ["1500", "1500"], musico: ["1000", "60"], musico_euros: ["60", "60"] };
  v.contesta = (pide = {}) => {
    const grandes = main.querySelector(".opciones");
    if (grandes) { const l = [].concat(pide.ops || pide.op || []); if (l.length) l.forEach((x) => v.marca(x)); else if (!grandes.querySelectorAll("input").some((x) => x.checked)) v.marca(grandes.querySelector("input").value); }
    for (let vuelta = 0, falta = true; falta && vuelta < 12; vuelta += 1) {
      falta = false;
      for (const caja of main.querySelectorAll("[data-campo]").filter((n) => n.seVe && n.padre.tag === "form")) {
        const id = caja.dataset.campo.slice(2), quiere = pide[id];
        if (caja.tag === "fieldset") {
          if (caja.puesto) continue; caja.puesto = falta = true;
          if (quiere) [].concat(quiere).forEach((x) => v.marca(x, true, caja)); else if (!caja.querySelectorAll("input").some((x) => x.checked)) v.marca(caja.querySelector("input").value, true, caja);
          continue;
        }
        const c = caja.querySelector("input, textarea");
        if (!c || caja.escrita) continue; caja.escrita = falta = true;
        if (quiere == null && c.value) continue;
        c.value = quiere ?? (c.type === "email" ? "vicente@ejemplo.mx" : c.type === "tel" ? "+52 954 000 0000" : c.getAttribute("inputmode") === "decimal" ? PONE[id]?.[+caja.textContent.includes("€")] || (caja.querySelector(".con-signo") ? "2000" : "5") : id === "completo" ? "Calle 1, Centro, 71980" : "Lo que contestó"); c.emitir("input");
      }
    }
  };
  /* De principio a fin. Devuelve las que vio, en orden. */
  v.recorre = async (dice, hasta = "revision") => {
    const vio = [];
    for (let n = 0; v.paso !== hasta; n += 1) {
      if (n > 80) throw new Error(`no llegó a ${hasta}, se quedó en ${v.paso}`);
      const aqui = v.paso, p = P.find((x) => x.id === aqui); vio.push(aqui);
      if (["confirma", "tabla"].includes(p.tipo)) { await v.toca(p.botones[0]); continue; }
      v.contesta(dice[aqui]); await v.sigue();
      if (v.paso === aqui && p.tipo === "filas") { await v.toca("Listo"); await v.sigue(); }
      if (v.paso === aqui) await v.sigue(); // una duda se pregunta una vez
      if (v.paso === aqui) throw new Error(`no pasa de «${v.titulo}»`);
    }
    return vio;
  };
  return v;
}
const abrir = async (mas = {}) => { const e = entorno(), token = await crearEnlace(e.env); return { ...e, token, v: await ventana({ env: e.env, token, ...mas }) }; };

/* ---------- Lo que contesta ---------- */
const TODO = {
  formatos: { ops: ["Solo", "Dúo", "Trío", "Banda"], cuantos: "5" }, donde_tocas: { ops: ["En otras partes de México", "En Europa"] },
  quien: { ops: ["Personas para su fiesta", "Bares y antros", "Hoteles y restaurantes", "Casinos", "Festivales y foros", "Empresas y marcas", "Gobiernos y ayuntamientos", "Causas sociales"] }, zona_costa: { ops: ["Huatulco"] }, sonido: { op: "Yo, y se cobra aparte", costo: "2000", luces: "Sí, y se cobran aparte", luces_costo: "1000" },
  cuentas: { pagas: ["A los músicos"] }, pago_bar: { paga: ["La mitad de mi precio y una parte de las entradas", "Una parte de lo que venda el bar"] }, noches: { op: "Sí" }, festival: { entradas: "Sí, en lugar de mi precio", cubre: ["Viaje"] },
  clientes: { empresa: "Más", causa: "Gratis", gratis: ["El pago de mis músicos"] }, imagen: { ops: ["Subir pedazos del show a sus redes", "Grabar o transmitir el show completo", "Usarte en anuncios pagados", "Que anuncies su marca en tus redes"], pedazos: "0" },
  precio_mexico: { op: "Mi precio de la costa más el viaje" }, precio_europa: { op: "Un precio fijo más el viaje" }, fechas_altas: { ops: ["10 de mayo", "31 de diciembre y 1 de enero"] }, rebaja: { ops: ["De lunes a jueves"] }, regateo: { ops: ["Que sí se puede bajar un poco"], hasta: "30 %" }, espera: { ops: ["Todo después"] },
  ritmo: { fijas: ["Ninguno"], semana: ["Lunes"] }, meses: { mas: ["Diciembre"], menos: ["Septiembre"] }, intereses: { ops: ["Cantar o tocar en la grabación de otro artista", "Escribir canciones por encargo", "Poner mis canciones en cine, series o anuncios", "Firmar con una disquera o distribuidora", "Abrir conciertos o salir de gira con otro artista"] }, derechos: { editora: "Sí", firmado: "Sí" },
};
const SOLO_FIESTAS = { formatos: { ops: ["Solo"] }, quien: { ops: ["Personas para su fiesta"] }, donde_tocas: { ops: ["En otras partes de México"] }, intereses: { ops: ["Solo tocar en vivo"] }, ritmo: { fijas: ["Ninguno"], semana: ["Ninguno"] }, meses: { mas: ["Diciembre"], menos: ["Septiembre"] }, cortas: { ops: ["Serenata"], solo: "1500" }, precio_mexico: { op: "Un precio fijo, ya con el viaje", solo: "9000" } };
const PERSONALES = ["sientan", "apodo", "llegaste", "recuerdo", "llegan", "conocen", "meses", "cobro_hoy", "cuentas", "metas", "viene", "algo_mas"];

await grupo("todas las preguntas, hasta enviarlo", async () => {
  const { env, token, v, guardado, fila } = await abrir();
  es("la entrada dice lo necesario", [v.titulo, /se guarda solo/.test(v.texto), /Lo lee Claude y después se borra/.test(v.texto), /solo lo lee|nadie/i.test(v.texto)], ["Hola, Vicente", true, true, false]);
  await v.toca("Empezar");
  const vio = await v.recorre(TODO);
  es("le salen las 64, en orden y una vez", vio, v.P.map((p) => p.id));
  es("al final no falta nada y dice 100 %", [v.titulo, v.boton, v.avance, /Falta|Sin contestar/.test(v.texto)], ["Revisa y envía", "Enviar", "100 %, 64 de 64", false]);
  es("todo está en la base", v.P.filter((p) => guardado()[p.id] == null).map((p) => p.id), []);
  es("ninguna respuesta se lee vacía", v.P.filter((p) => !v.main.querySelector(`[data-ir="${p.id}"] .dice`)?.textContent).map((p) => p.id), []);
  es("lo que escribió con 0 queda sin costo", /Pedazos en sus redes, sin costo/.test(v.texto));
  await v.sigue();
  es("al enviarlo queda terminado y da las gracias", [v.titulo, Boolean(fila().terminado)], ["Gracias, Vicente", true]);
  const wa = new URL(v.main.querySelector("a").getAttribute("href")).searchParams.get("text");
  es("el mensaje para Emi", [/^Hola, Emi\. Ya contesté las preguntas de mi página\. Te mando mi Constancia/.test(wa), /toda la banda/.test(wa), /[:;¡!]/.test(wa)], [true, true, false]);
  const otra = await ventana({ env, token, tel: v.tel });
  es("al volver con el enlace ya no se abre lo personal", [otra.titulo, /Lo personal ya no se abre y se borra a más tardar el/.test(otra.texto)], ["Gracias, Vicente", true]);
});

await grupo("quien solo hace fiestas", async () => {
  const { v } = await abrir();
  await v.toca("Empezar");
  const vio = await v.recorre(SOLO_FIESTAS);
  es("contesta 49 y nada de negocios ni de Europa", [vio.length, vio.filter((x) => /noche|festival|clientes|imagen|espera|pago_bar|^europa|derechos|armar/.test(x)), v.avance], [49, [], "100 %, 49 de 49"]);
});

await grupo("el avance solo cuenta lo completo", async () => {
  const { v } = await abrir();
  await v.toca("Empezar");
  v.marca("Que la pasen bien"); await v.sigue();
  const con = v.avance; v.escribe("cuento", "En un camión"); await v.calma();
  es("a medias no suma, y al completarla sí", [con, v.avance, v.boton], ["1 %, 1 de 58", "1 %, 1 de 58", "Siguiente"]);
  v.marca("Vicente", true, v.main.querySelector('[data-campo="r-dicen"]')); await v.calma();
  es("completa, suma", v.avance, "3 %, 2 de 58");
  await v.sigue(); await v.sigue(); await v.sigue();
  es("las que se pueden saltar no estorban si las salta", [v.paso, v.avance], ["historia", "3 %, 2 de 58"]);
  await v.ve("llegaste");
  es("desde sus respuestas se vuelve", v.boton, "Volver a tus respuestas");
});

await grupo("se manda así y se termina después", async () => {
  const { v } = await abrir();
  await v.toca("Empezar");
  const dice = { ...SOLO_FIESTAS, factura: { op: "No sé" } };
  await v.recorre(dice, "contacto"); await v.sigue(); await v.sigue(); await v.recorre(dice);
  es("faltan dos", [v.boton, /Faltan 2/.test(v.texto)], ["Contestar lo que falta", true]);
  await v.toca("Enviar así y terminar después");
  const wa = () => new URL(v.main.querySelector("a").getAttribute("href")).searchParams.get("text");
  es("dice qué personal ya no se abre", /Lo personal ya no se abre y se borra a más tardar el/.test(v.texto));
  es("el mensaje no dice que ya acabó", [v.titulo, wa().startsWith("Hola, Emi. Ya envié una parte de las preguntas de mi página. Me faltan 2 y las contesto después. Te mando fotos recientes, con el nombre")], ["Ya casi, Vicente", true]);
  await v.toca("Contestar las 2 que faltan"); await v.sigue(); v.contesta(); await v.sigue();
  es("va de una en una y regresa", v.paso, "domicilio"); v.contesta(); await v.sigue();
  es("y ya no falta", [v.paso, v.boton], ["revision", "Enviar los cambios"]);
});

await grupo("tres como máximo", async () => {
  const { v, guardado } = await abrir();
  await v.toca("Empezar"); await v.ve("llegan");
  for (const x of ["Me recomiendan", "Me vuelven a llamar los mismos", "Me escriben por mis redes", "Me invitan otros músicos"]) v.marca(x);
  await v.calma();
  es("la cuarta no entra y lo dice", [guardado().llegan.ops, /Ya van tres\. Quita una para marcar otra\./.test(v.texto)], [["Me recomiendan", "Me vuelven a llamar los mismos", "Me escriben por mis redes"], true]);
  v.marca("Me recomiendan", false); v.marca("Me invitan otros músicos"); await v.calma();
  es("quitando una, sí", [guardado().llegan.ops, /Ya van tres/.test(v.texto)], [["Me vuelven a llamar los mismos", "Me escriben por mis redes", "Me invitan otros músicos"], false]);
  v.marca("Casi no me llegan"); await v.calma();
  es("«casi no me llegan» va sola aunque ya haya tres", guardado().llegan.ops, ["Casi no me llegan"]);
});

await grupo("las largas se leen antes de contestar", async () => {
  const { v } = await abrir({ larga: true });
  await v.toca("Empezar"); await v.ve("trato");
  es("también cuando se abre desde sus respuestas", v.boton, "Seguir leyendo");
  await v.atras(); await v.sigue(); await v.recorre({}, "historia");
  es("mientras no se ve la respuesta", v.boton, "Seguir leyendo");
  await v.sigue();
  es("baja y no cambia de pregunta", [v.red.bajo, v.paso], [true, "historia"]);
  v.ojos[v.ojos.length - 1].f([{ isIntersecting: true, boundingClientRect: { top: 500 } }]);
  es("ya a la vista, se puede dejar para después", v.boton, "Dejar para después");
});

await grupo("dos ventanas a la vez", async () => {
  const { env, token, v: a, guardado } = await abrir();
  await a.toca("Empezar"); a.marca("Que la pasen bien"); await a.sigue();
  const b = await ventana({ env, token, tel: a.tel });
  await a.ve("precio_costa"); await b.ve("precio_costa");
  a.escribe("solo", "6000"); await a.calma();
  b.escribe("duo", "8000"); await b.calma();
  es("cada una cambió un precio y quedan los dos", guardado().precio_costa, { solo: "6000", duo: "8000" });
  es("la segunda ve los dos y lo dice", [b.main.querySelector("#r-solo").value, b.main.querySelector("#r-duo").value.replace(",", ""), /Juntamos las dos/.test(b.aviso)], ["6,000", "8000", true]);
  await a.vuelve();
  es("la primera, al volver a ella, también", [a.main.querySelector("#r-duo").value, a.paso], ["8,000", "precio_costa"]);
  // El mismo campo en las dos: vale lo último que se escribió, sin perder lo demás.
  await a.ve("formatos"); await b.vuelve(); await b.ve("formatos");
  a.marca("Solo"); a.marca("Dúo"); await a.calma(); b.marca("Banda"); await b.calma();
  es("lo marcado se suma", guardado().formatos.ops, ["Solo", "Dúo", "Banda"]);
  await a.vuelve(); a.marca("Dúo", false); await a.calma(); b.marca("Trío"); await b.calma();
  es("y lo que una desmarcó no regresa", guardado().formatos.ops, ["Solo", "Banda", "Trío"]);
  await a.vuelve(); await a.ve("apodo"); await b.ve("apodo"); a.escribe("cuento", "En un camión"); await a.calma(); b.escribe("cuento", "Una noche en la playa"); await b.calma();
  es("lo personal también se cuida en su teléfono", guardado().apodo, { cuento: "Una noche en la playa" });
  await a.vuelve();
  es("y la otra lo ve al volver", a.main.querySelector("#r-cuento").value, "Una noche en la playa");
  const lecturas = a.red.lecturas, aqui = a.main.querySelector("h1"); await a.vuelve();
  es("si nada cambió, no se mueve la pantalla", [a.red.lecturas > lecturas, a.main.querySelector("h1") === aqui], [true, true]);
  // Enviar desde una ventana atrasada no da por enviado lo que no ha juntado.
  await b.ve("quien"); b.marca("Casinos"); await b.calma(); await a.ve("quien"); a.marca("Bares y antros"); await a.calma();
  es("quién lo contrata, de las dos", guardado().quien.ops, ["Casinos", "Bares y antros"]);
});

await grupo("sin conexión", async () => {
  const { env, token, v, guardado } = await abrir();
  await v.toca("Empezar"); await v.ve("precio_costa");
  v.red.corta = true; v.escribe("solo", "6000"); await new Promise((r) => setTimeout(r, 40));
  es("lo dice y no dice que se guardó", [v.estado, /Sin conexión/.test(v.aviso), guardado().precio_costa], ["Falta guardar", true, undefined]);
  // Mientras tanto contestó otra cosa de la misma pregunta en la computadora.
  const compu = await ventana({ env, token }); await compu.toca("Empezar"); await compu.ve("precio_costa"); compu.escribe("banda", "18000"); await compu.calma();
  v.red.corta = false; await v.conexion();
  es("al volver se juntan", [guardado().precio_costa, v.estado], [{ banda: "18000", solo: "6000" }, "Guardado"]);
  // La respuesta se perdió pero sí se guardó: al reintentar no se duplica ni se confunde.
  v.red.corta = "vuelta"; v.escribe("duo", "8000"); await new Promise((r) => setTimeout(r, 40)); v.red.corta = false; await v.conexion();
  es("si llegó y no se supo, queda igual", [guardado().precio_costa, v.estado], [{ banda: "18000", solo: "6000", duo: "8000" }, "Guardado"]);
  // Se cierra a media palabra y se vuelve a abrir.
  v.red.corta = true; v.escribe("trio", "12000"); v.cierra();
  const otra = await ventana({ env, token, tel: v.tel });
  es("lo que no alcanzó a guardar se recupera al abrir", guardado().precio_costa.trio, "12000"); otra.cierra();
  // Un teléfono que no deja guardar nada, como en modo privado o sin espacio.
  const lleno = await ventana({ env, token, tel: Object.assign(telefono(), { lleno: true }) });
  await lleno.ve("festival"); lleno.red.corta = true; lleno.escribe("solo", "12000"); await new Promise((r) => setTimeout(r, 40));
  es("si el teléfono no lo puede guardar, no dice que ahí se queda", lleno.aviso, "Sin conexión. No cierres esta página hasta que vuelva, para no perder lo que escribiste."); lleno.cierra();
});

await grupo("lo personal desde dos teléfonos abiertos a la vez", async () => {
  const { env, token, v: a, guardado } = await abrir(), b = await ventana({ env, token });
  await a.toca("Empezar"); await b.toca("Empezar"); await a.ve("llegaste"); await b.ve("llegaste");
  a.escribe("r", "Llegué en camión."); await a.calma();
  b.escribe("r", "Me quedé"); await b.calma(); b.escribe("r", "Me quedé por el mar."); await b.calma();
  es("lo que escribe el segundo se agrega, sin borrar lo del primero ni repetirse", guardado().llegaste, "Llegué en camión.\nMe quedé por el mar.");
  await a.ve("apodo"); await b.ve("apodo"); a.escribe("cuento", "Una noche en Zicatela"); await a.calma();
  b.marca("El Diablo", true, b.main.querySelector('[data-campo="r-dicen"]')); await b.calma();
  es("ni lo que el segundo dejó vacío porque no lo vio", guardado().apodo, { cuento: "Una noche en Zicatela", dicen: "El Diablo" });
});

await grupo("lo personal, después de enviarlo", async () => {
  const { env, token, v, guardado, sql } = await abrir();
  await v.toca("Empezar"); await v.recorre(SOLO_FIESTAS); await v.sigue();
  // Cambia una ya enviada y el teléfono se apaga antes de que salga.
  await v.toca("Ver mis respuestas"); v.main.querySelector('[data-ir="llegaste"]').emitir("click"); await v.calma(); v.escribe("r", "Llegué en 1998."); v.apaga();
  const tras = await ventana({ env, token, tel: v.tel });
  es("lo que volvió a contestar y no alcanzó a salir se manda al abrir", guardado().llegaste, "Llegué en 1998.");
  await tras.toca("Ver mis respuestas"); tras.main.querySelector('[data-ir="llegaste"]').emitir("click"); await tras.calma(); await tras.sigue(); tras.cierra(); // «Siguiente» la da por terminada
  const otro = await ventana({ env, token });
  await otro.toca("Ver mis respuestas");
  es("en otro teléfono solo dice que ya está guardada", [/Lo que contestó/.test(otro.main.querySelector('[data-ir="apodo"]').textContent), /Ya está guardada\./.test(otro.main.querySelector('[data-ir="apodo"]').textContent)], [false, true]);
  // Se cambia una, pasan los días y se borra todo menos esa.
  const viejo = new Date(Date.now() - 30 * 86_400_000).toISOString(), r = guardado(); for (const k of Object.keys(r._cuando)) if (k !== "apodo") r._cuando[k] = viejo;
  sql("UPDATE cuestionario SET respuestas = ?, terminado = ?", JSON.stringify(r), viejo); await borrarPersonal(env);
  es("se borra cada una en su plazo", [PERSONALES.filter((k) => k in guardado()), guardado()._borradas.length], [["apodo"], 11]);
  await borrarPersonal(env, { ya: true });
  const despues = await ventana({ env, token, tel: v.tel });
  es("y al volver lo dice, sin volver a pedirlas", [/Lo personal ya se borró\./.test(despues.texto), despues.titulo], [true, "Gracias, Vicente"]);
  await despues.toca("Ver mis respuestas");
  es("ya no salen en sus respuestas", [PERSONALES.filter((k) => despues.main.querySelector(`[data-ir="${k}"]`)), despues.avance], [[], "100 %, 37 de 37"]);
});

console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
