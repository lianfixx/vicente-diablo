/*
 * Prueba de las funciones del servidor, sin red ni llaves de verdad: node pruebas/servidor.mjs (Node 22.13 o posterior)
 *
 * D1 se imita con node:sqlite y el esquema real de datos/. Stripe se imita en memoria: sesiones, facturas,
 * claves de idempotencia y fallos a pedido. Las solicitudes pasan por el enrutador de abajo, que aplica
 * el _middleware del panel igual que Cloudflare Pages. La pantalla del panel corre sobre una página imitada.
 */
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { hoyMexico, sumarDias, fechaReal, texto, parrafo, limpiarCorreo, correoValido } from "../functions/_util.js";
import { vencimiento } from "../functions/_cotizacion.js";
import { red } from "../functions/_ritmo.js";
import { PRUEBA, precioEn, tarifasValidas } from "../functions/_tarifas.js";

const RAIZ = dirname(import.meta.dirname);
const ORIGEN = "https://ejemplo.test";
const LLAVE = { prueba: "rk_" + "test_x", real: "rk_" + "live_x" };
const FIRMA = "whsec_" + "x";

/* ---------- D1 ---------- */
const TABLAS = readdirSync(join(RAIZ, "datos")).filter((n) => n.endsWith(".sql")).sort();
class D1 {
  constructor(tablas = TABLAS) {
    this.sql = new DatabaseSync(":memory:");
    tablas.forEach((f) => this.migrar(f));
    this.falla = null; // (texto SQL) => true para fallar
  }
  migrar(archivo) { this.sql.exec(readFileSync(join(RAIZ, "datos", archivo), "utf8")); }
  prepare(consulta, valores = []) {
    const correr = () => {
      if (this.falla?.(consulta)) throw new Error("D1_ERROR: fallo simulado");
      for (const v of valores) if (v === undefined) throw new Error("D1_TYPE_ERROR: undefined");
      const s = this.sql.prepare(consulta);
      return s.all(...valores).map((f) => ({ ...f }));
    };
    const esperar = () => new Promise((r) => setImmediate(r)); // deja que otras solicitudes se entrelacen
    return {
      correr,
      bind: (...v) => this.prepare(consulta, v),
      all: async () => { await esperar(); return { results: correr() }; },
      run: async () => { await esperar(); return { results: correr() }; },
      first: async () => { await esperar(); return correr()[0] ?? null; },
    };
  }
  async batch(lista) {
    await new Promise((r) => setImmediate(r));
    this.sql.exec("BEGIN");
    try {
      const r = lista.map((p) => ({ results: p.correr() }));
      this.sql.exec("COMMIT");
      return r;
    } catch (e) { this.sql.exec("ROLLBACK"); throw e; }
  }
  filas(consulta, ...v) { return this.sql.prepare(consulta).all(...v).map((f) => ({ ...f })); }
}

/* ---------- Stripe ---------- */
const S = { sesiones: new Map(), facturas: new Map(), clientes: new Map(), claves: new Map(), llamadas: [], n: 0, falla: null, pausa: null, correoMalo: null, activa: true };
function reiniciarStripe() { S.sesiones.clear(); S.facturas.clear(); S.clientes.clear(); S.claves.clear(); S.llamadas = []; S.falla = S.pausa = S.correoMalo = null; S.activa = true; }
class E extends Error { constructor(estado, mensaje) { super(mensaje); this.estado = estado; } }

function atender(metodo, ruta, p) {
  const metadata = () => Object.fromEntries([...p].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v]));
  let m;
  if (metodo === "GET" && ruta === "/v1/account") return { id: "acct_prueba", charges_enabled: S.activa };
  if (metodo === "POST" && ruta === "/v1/checkout/sessions") {
    // La API vigente rechaza payment_method_types en Checkout.
    if ([...p.keys()].some((k) => k.startsWith("payment_method_types"))) throw new E(400, "Received unknown parameter: payment_method_types");
    const id = `cs_test_${String(++S.n).padStart(12, "0")}`;
    const s = {
      id, object: "checkout.session", url: `https://checkout.stripe.com/${id}`, status: "open", payment_status: "unpaid", created: Math.floor(Date.now() / 1000),
      amount_total: Number(p.get("line_items[0][price_data][unit_amount]")), currency: p.get("line_items[0][price_data][currency]"),
      metadata: metadata(), payment_intent: null, customer: null,
    };
    S.sesiones.set(id, s);
    return s;
  }
  if ((m = /^\/v1\/checkout\/sessions\/(\w+)(\/expire)?$/.exec(ruta))) {
    const s = S.sesiones.get(m[1]);
    if (!s) throw new E(404, "No such checkout.session");
    if (m[2]) { if (s.status !== "open") throw new E(400, "Only open sessions can be expired"); s.status = "expired"; }
    return s;
  }
  if (metodo === "POST" && (m = /^\/v1\/customers\/(\w+)$/.exec(ruta))) { S.clientes.set(m[1], p.getAll("preferred_locales[0]")); return { id: m[1] }; }
  if (ruta === "/v1/invoices" && metodo === "GET") return { data: [...S.facturas.values()].filter((f) => !p.has("customer") || f.customer === p.get("customer")) };
  if (ruta === "/v1/invoices") {
    const f = {
      id: `in_${++S.n}`, status: "draft", customer: p.get("customer"), currency: p.get("currency"), due_date: Number(p.get("due_date")), metadata: metadata(),
      lines: { data: [] }, hosted_invoice_url: null, enviada: 0, impuesto: p.get("automatic_tax[enabled]"), description: p.get("description"),
    };
    S.facturas.set(f.id, f);
    return f;
  }
  if (ruta === "/v1/invoiceitems") {
    const f = S.facturas.get(p.get("invoice"));
    if (f?.status !== "draft") throw new E(400, "Invoice is not a draft");
    f.lines.data.push({ amount: Number(p.get("amount")) });
    return {};
  }
  if ((m = /^\/v1\/invoices\/(\w+)(?:\/(\w+))?$/.exec(ruta))) {
    const f = S.facturas.get(m[1]);
    if (!f) throw new E(404, "No such invoice");
    if (metodo === "DELETE") { if (f.status !== "draft") throw new E(400, "Not a draft"); S.facturas.delete(f.id); return { id: f.id, deleted: true }; }
    if (m[2] === "finalize") { if (f.status !== "draft") throw new E(400, "Already finalized"); f.status = "open"; f.hosted_invoice_url = `https://invoice.stripe.com/${f.id}`; }
    if (m[2] === "send") { if (f.status !== "open") throw new E(400, "Not open"); f.enviada++; }
    if (m[2] === "void") { if (f.status !== "open") throw new E(400, "Not open"); f.status = "void"; }
    if (!m[2] && metodo === "POST") f.due_date = Number(p.get("due_date"));
    return f;
  }
  throw new E(404, `Ruta sin imitar: ${metodo} ${ruta}`);
}
globalThis.fetch = async (url, { method, headers, body }) => {
  const u = new URL(url);
  if (u.origin !== "https://api.stripe.com") throw new Error(`Llamada inesperada a ${u.origin}`);
  const p = new URLSearchParams(method === "GET" ? u.search : body);
  const llamada = { metodo: method, ruta: u.pathname, p, version: headers["Stripe-Version"], clave: headers["Idempotency-Key"] };
  S.llamadas.push(llamada);
  await new Promise((r) => setImmediate(r));
  await S.pausa?.(llamada); // para acomodar solicitudes en un orden exacto
  const responder = (d, estado = 200) => new Response(JSON.stringify(d), { status: estado });
  if (S.falla?.(llamada)) return responder({ error: { message: "Fallo simulado de Stripe" } }, 500);
  if (S.correoMalo && p.get("customer_email") === S.correoMalo) return responder({ error: { message: "Invalid email address", code: "email_invalid", param: "customer_email" } }, 400);
  const previa = llamada.clave && S.claves.get(llamada.clave);
  if (previa) {
    if (previa.campos !== p.toString()) return responder({ error: { message: "Keys for idempotent requests can only be used with the same parameters" } }, 400);
    return responder(JSON.parse(previa.cuerpo));
  }
  try {
    const r = atender(method, u.pathname, p);
    if (llamada.clave) S.claves.set(llamada.clave, { campos: p.toString(), cuerpo: JSON.stringify(r) });
    return responder(r);
  } catch (e) {
    if (!(e instanceof E)) throw e;
    return responder({ error: { message: e.message } }, e.estado);
  }
};
function pagar(id) {
  const s = S.sesiones.get(id);
  if (s.status !== "open") throw new Error(`La sesión ${id} no se puede pagar: ${s.status}`);
  Object.assign(s, { status: "complete", payment_status: "paid", payment_intent: `pi_${id}`, customer: s.metadata.tipo === "anticipo" ? `cus_${id}` : null });
  return s;
}

/** Emi corrige una factura en Stripe: la original se anula y nace otra con otro id. */
function corregir(f, extra = {}) {
  const nueva = { ...f, id: `in_${++S.n}`, status: "open", from_invoice: { action: "revision", invoice: f.id }, ...extra };
  nueva.hosted_invoice_url = `https://invoice.stripe.com/${nueva.id}`;
  Object.assign(f, { status: "void", latest_revision: nueva.id });
  S.facturas.set(nueva.id, nueva);
  return nueva;
}

/* ---------- enrutador ---------- */
const modulo = (r) => import(pathToFileURL(join(RAIZ, "functions/api", r)).href);
async function pedir(env, metodo, ruta, { datos, crudo, cabeceras = {}, cookie, origen = ORIGEN, base = ORIGEN, ip = "203.0.113.7", sinEsperar = false } = {}) {
  const url = new URL(ruta, base);
  const h = new Headers({ "CF-Connecting-IP": ip, ...cabeceras });
  if (metodo !== "GET") { if (origen) h.set("Origin", origen); if (!h.has("Content-Type")) h.set("Content-Type", "application/json"); }
  if (cookie) h.set("Cookie", cookie);
  const cuerpo = crudo ?? (metodo === "GET" ? undefined : JSON.stringify(datos ?? {}));
  const request = new Request(url, { method: metodo, headers: h, body: cuerpo });
  const nombre = url.pathname.replace("/api/", "");
  const manejador = (await modulo(`${nombre}.js`))[`onRequest${metodo[0]}${metodo.slice(1).toLowerCase()}`];
  const aparte = [];
  const contexto = { request, env, data: {}, next: () => manejador(contexto), waitUntil: (t) => aparte.push(t) };
  const r = nombre.startsWith("panel/") ? await (await modulo("panel/_middleware.js")).onRequest(contexto) : await manejador(contexto);
  if (!sinEsperar) await Promise.all(aparte); // lo que Cloudflare termina después de responder
  return {
    estado: r.status, d: r.status === 302 ? null : await r.json(), cookie: r.headers.get("Set-Cookie"), cache: r.headers.get("Cache-Control"),
    destino: r.headers.get("Location"), aparte: Promise.all(aparte),
  };
}
function evento(env, tipo, objeto, { secreto = FIRMA, t = Math.floor(Date.now() / 1000) } = {}) {
  const crudo = JSON.stringify({ type: tipo, data: { object: objeto } });
  const v1 = createHmac("sha256", secreto).update(`${t}.${crudo}`).digest("hex");
  return pedir(env, "POST", "/api/webhook", { crudo, origen: null, cabeceras: { "Stripe-Signature": `t=${t},v1=${v1}` } });
}
const pagado = (env, sesion) => evento(env, "checkout.session.completed", sesion);

/* ---------- comprobaciones ---------- */
let fallos = 0;
let bien = 0;
function es(que, real, esperado = true) {
  const [a, b] = [JSON.stringify(real), JSON.stringify(esperado)];
  if (a === b) { bien++; return; }
  fallos++;
  console.log(`  ✗ ${que}\n      esperado ${b}\n      real     ${a}`);
}
async function grupo(nombre, prueba) {
  const antes = fallos;
  reiniciarStripe();
  try { await prueba(); } catch (e) { fallos++; console.log(`  ✗ ${nombre}: ${e.stack}`); }
  if (fallos === antes) console.log(`  ✓ ${nombre}`);
}
const entorno = (extra = {}) => ({ DB: new D1(), STRIPE_SECRET_KEY: LLAVE.prueba, STRIPE_WEBHOOK_SECRET: FIRMA, ...extra });
/** Deja entrar un dispositivo y devuelve una función para pedir como el panel. */
async function panelDe(env, nombre = "Teléfono") {
  const { crearEnlace } = await import("../functions/_sesion.js");
  const token = (await crearEnlace(env, ORIGEN, nombre)).split("#")[1];
  const r = await pedir(env, "POST", "/api/panel/entrar", { datos: { token }, ip: `198.51.100.${Math.floor(Math.random() * 250)}` });
  const cookie = r.cookie.split(";")[0];
  const p = (metodo, ruta, datos) => pedir(env, metodo, `/api/panel/${ruta}`, { datos, cookie });
  p.cookie = cookie; p.entrada = r; p.token = token;
  return p;
}
const FECHA = sumarDias(hoyMexico(), 60);
/** Un momento de hace `n` días, para simular lo que se creó antes. */
const haceDias = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
const COTIZACION = { nombre: "Ana López", fecha: FECHA, hora: "20:00", lugar: "Mazunte, Oaxaca", detalle: "Dos horas\ncon guitarra", moneda: "mxn", total: 1000001 };
const estadoDe = (env, id) => env.DB.filas("SELECT * FROM cotizaciones WHERE id = ?", id)[0];
/** Acepta y abre la página de pago; devuelve la sesión imitada. */
async function abrirPago(env, c, ip) {
  const r = await pedir(env, "POST", "/api/cotizacion", { datos: { c, correo: "Ana@Ejemplo.com", acepto: true }, ip });
  if (r.estado !== 200) throw new Error(`No abrió el pago: ${r.estado} ${JSON.stringify(r.d)}`);
  return S.sesiones.get(r.d.url.split("/").pop());
}
/** Detiene `n` solicitudes justo antes de abrir su página de pago y las suelta juntas: así son simultáneas de verdad. */
function alMismoTiempo(n) {
  let soltar;
  const juntas = new Promise((r) => { soltar = r; });
  S.pausa = (l) => {
    if (l.metodo !== "POST" || l.ruta !== "/v1/checkout/sessions") return null;
    if (--n === 0) { S.pausa = null; soltar(); }
    return juntas;
  };
}
const silencio = console.error;
console.error = () => {}; // los fallos simulados se anotan a propósito

await grupo("utilerías: fechas reales, textos, vencimiento y red", async () => {
  es("fecha imposible", ["2027-02-30", "2027-13-01", "2027-02-29", "27-01-01", null, 5].map(fechaReal), Array(6).fill(false));
  es("fecha real", [fechaReal("2028-02-29"), fechaReal("2027-12-31")], [true, true]);
  es("texto limpia", texto("  a\u0000\n b  ", 10), "a b");
  es("texto no parte emojis", texto("🎸🎸🎸", 2), "🎸🎸");
  es("párrafo conserva saltos", parrafo("a\r\nb\u0007c\n\n\n\nd", 50), "a\nb c\n\nd");
  es("correo: quita el punto final", limpiarCorreo(" Ana@Gmail.com. "), "ana@gmail.com");
  es("correos mal escritos", ["ana@gmail..com", "ana@.gmail.com", "ana.@gmail.com", ".ana@gmail.com", "a..b@gmail.com", "ana@gmail", "a@b@c.com"].map(correoValido), Array(7).fill(false));
  es("correos buenos", ["ana@gmail.com", "ana.lopez+boda@correo.unam.mx", "a@b.nl"].map(correoValido), [true, true, true]);
  es("zona de México", hoyMexico(new Date("2027-01-01T05:30:00Z")), "2026-12-31");
  es("vence 7 días antes", vencimiento("2027-03-20", "2027-01-01"), "2027-03-13");
  es("vence al menos mañana", vencimiento("2027-01-05", "2027-01-01"), "2027-01-02");
  es("IPv6 por bloque", red("2001:db8:0:1::5") === red("2001:0db8:0000:0001:ffff::9"));
  es("IPv6 por conexión entera", [red("2001:db8:0:1::5", 3) === red("2001:db8:0:ffff::5", 3), red("2001:db8:1::5", 3) === red("2001:db8:2::5", 3), red("203.0.113.7", 3)], [true, false, "203.0.113.7"]);
});

await grupo("candado", async () => {
  const propina = (env) => pedir(env, "POST", "/api/propina", { datos: { importe: 1000, moneda: "usd" } });
  for (const [nombre, llave, cobros, abierto] of [
    ["sin llave", "", "si", false], ["llave de prueba", LLAVE.prueba, null, true], ["llave real sin encender", LLAVE.real, null, false],
    ["llave real apagada", LLAVE.real, "no", false], ["llave real encendida", LLAVE.real, "si", true],
  ]) {
    const env = entorno({ STRIPE_SECRET_KEY: llave });
    if (cobros) env.DB.filas("INSERT INTO ajustes VALUES ('cobros', ?)", cobros);
    S.llamadas = [];
    es(`${nombre}: estado`, (await pedir(env, "GET", "/api/estado")).d.abierto, abierto);
    const r = await propina(env);
    es(`${nombre}: propina`, r.estado, abierto ? 200 : 503);
    es(`${nombre}: llamadas a Stripe`, S.llamadas.length, abierto ? 1 : 0);
  }
  const env = entorno();
  env.DB.falla = () => true;
  const e = await pedir(env, "GET", "/api/estado");
  es("sin base: valores por omisión y cerrado", [e.estado, e.d.abierto, e.d.propina.usd.sugeridos, e.d.ocupadas, e.d.reserva], [200, false, [500, 1000, 2000, 5000], [], null]);
  es("sin base: propina cerrada", (await propina(env)).estado, 503);
  es("sin caché", e.cache, "no-store");
});

await grupo("propina: parámetros e importes", async () => {
  const env = entorno();
  const p = (datos, extra) => pedir(env, "POST", "/api/propina", { datos, ...extra });
  const r = await p({ importe: 700, moneda: "usd", idioma: "en" });
  es("abre el pago", [r.estado, r.d.url.startsWith("https://checkout.stripe.com/")], [200, true]);
  const { p: q, version } = S.llamadas.at(-1);
  es("sin Link: Stripe no pide guardar datos ni el celular", q.get("wallet_options[link][display]"), "never");
  es("versión de la API", version, "2026-11-18.endive");
  es("parámetros", ["mode", "submit_type", "locale", "allowed_payment_method_types[0]", "adaptive_pricing[enabled]", "integration_identifier", "metadata[sitio]", "metadata[tipo]",
    "payment_intent_data[metadata][sitio]", "payment_intent_data[statement_descriptor_suffix]", "line_items[0][price_data][tax_behavior]", "automatic_tax[enabled]"].map((k) => q.get(k)),
  ["payment", "pay", "en", "card", "false", "vicente-diablo-propina", "vicente-diablo", "propina", "vicente-diablo", "VICENTE", "inclusive", null]);
  es("direcciones", [q.get("success_url"), q.get("cancel_url")], [`${ORIGEN}/gracias/?sesion={CHECKOUT_SESSION_ID}`, `${ORIGEN}/?importe=700&moneda=usd#donar`]);
  es("aviso en dólares", [/Sistemas Digitales/, /Mexican bank/].map((x) => x.test(q.get("custom_text[submit][message]"))), [true, true]);
  const euros = await p({ importe: 1500, moneda: "eur", idioma: "nl" });
  const { p: e } = S.llamadas.at(-1);
  es("en euros", [euros.estado, e.get("line_items[0][price_data][currency]"), e.get("line_items[0][price_data][unit_amount]"), e.get("cancel_url")], [200, "eur", "1500", `${ORIGEN}/?importe=1500&moneda=eur#donar`]);
  for (const [idioma, frase] of [["es", "regresa y elige pesos: no se le puede cobrar en otra moneda."], ["en", "it can’t be charged in another currency."],
    ["nl", "in een andere munt afschrijven kan niet."], ["fr", "elle ne peut pas être débitée dans une autre monnaie."]]) {
    await p({ importe: 1500, moneda: "eur", idioma });
    es(`aviso en euros, en ${idioma}`, S.llamadas.at(-1).p.get("custom_text[submit][message]").endsWith(frase));
  }
  await p({ importe: 6000, moneda: "mxn", idioma: "xx" });
  es("aviso en pesos, en español", S.llamadas.at(-1).p.get("custom_text[submit][message]"), "En tu estado de cuenta aparece Sistemas Digitales, a veces abreviado.");
  for (const [idioma, frase] of [["en", "Your statement will show Sistemas Digitales, sometimes shortened."], ["nl", "Op je afschrift staat Sistemas Digitales, soms afgekort."],
    ["fr", "Ton relevé indique Sistemas Digitales, parfois en abrégé."]]) {
    await p({ importe: 6000, moneda: "mxn", idioma });
    es(`aviso en ${idioma}`, S.llamadas.at(-1).p.get("custom_text[submit][message]"), frase);
  }
  for (const datos of [{ importe: 299, moneda: "usd" }, { importe: 50001, moneda: "usd" }, { importe: 5999, moneda: "mxn" }, { importe: 1000.5, moneda: "usd" },
    { importe: "1000", moneda: "usd" }, { importe: 299, moneda: "eur" }, { importe: 50001, moneda: "eur" }, { importe: 1000, moneda: "gbp" }, { importe: 1000, moneda: "constructor" }, { importe: null, moneda: "usd" }]) {
    es(`rechaza ${JSON.stringify(datos)}`, (await p(datos)).estado, 422);
  }
  es("JSON null", (await pedir(env, "POST", "/api/propina", { crudo: "null" })).estado, 400);
  es("JSON roto", (await pedir(env, "POST", "/api/propina", { crudo: "{" })).estado, 400);
  es("cuerpo enorme", (await pedir(env, "POST", "/api/propina", { crudo: `{"a":"${"x".repeat(20000)}"}` })).estado, 413);
  S.falla = () => true;
  es("Stripe caído", [(await p({ importe: 1000, moneda: "usd" })).estado, (await p({ importe: 1000, moneda: "usd" })).d], [502, { error: "pago" }]);
});

await grupo("ritmo: un bar comparte red, un abuso no", async () => {
  const env = entorno();
  const p = (ip) => pedir(env, "POST", "/api/propina", { datos: { importe: 1000, moneda: "usd" }, ip });
  env.DB.filas("INSERT INTO ritmo VALUES ('vieja', 1, 9)");
  const estados = [];
  for (let i = 0; i < 61; i++) estados.push((await p("203.0.113.9")).estado);
  es("60 pasan y la 61 no", [estados.slice(0, 60).every((e) => e === 200), estados[60]], [true, 429]);
  es("otra red sigue", (await p("203.0.113.10")).estado, 200);
  es("limpia ventanas viejas", env.DB.filas("SELECT * FROM ritmo WHERE clave = 'vieja'").length, 0);
  es("no guarda la IP", JSON.stringify(env.DB.filas("SELECT * FROM ritmo")).includes("203.0.113"), false);
  for (const [ruta, datos, tope] of [["/api/mensaje", { mensaje: "x" }, 60], ["/api/cotizacion", { c: "x" }, 10], ["/api/reserva", {}, 6], ["/api/panel/entrar", { token: "x" }, 10]]) {
    const r = [];
    for (let i = 0; i <= tope; i++) r.push((await pedir(env, "POST", ruta, { datos })).estado);
    es(`${ruta}: pasan ${tope} y la siguiente no`, [r.slice(0, tope).includes(429), r[tope]], [false, 429]);
  }
});

await grupo("gracias y mensaje", async () => {
  const env = entorno();
  const { d } = await pedir(env, "POST", "/api/propina", { datos: { importe: 10000, moneda: "mxn" } });
  const id = d.url.split("/").pop();
  const gracias = () => pedir(env, "GET", `/api/gracias?sesion=${id}`);
  const mensaje = (datos) => pedir(env, "POST", "/api/mensaje", { datos: { sesion: id, ...datos } });
  es("sin pagar", [(await gracias()).d.pagado, env.DB.filas("SELECT * FROM propinas").length], [false, 0]);
  es("mensaje sin pagar", (await mensaje({ nombre: "Leo", mensaje: "Hola" })).estado, 404);
  const s = pagar(id);
  es("pagada", (await gracias()).d, { tipo: "propina", pagado: true, importe: 10000, moneda: "mxn", mensaje: false, cotizacion: null, fecha: null });
  await gracias(); await pagado(env, s); await pagado(env, s);
  es("se registra una sola vez", env.DB.filas("SELECT importe, moneda FROM propinas"), [{ importe: 10000, moneda: "mxn" }]);
  es("mensaje vacío", (await mensaje({ nombre: " ", mensaje: "" })).estado, 422);
  const dos = await Promise.all([mensaje({ nombre: "Leo", mensaje: "x".repeat(400) }), mensaje({ nombre: "Otro", mensaje: "Dos" })]);
  es("dos a la vez: gana uno", dos.map((r) => r.estado).sort(), [200, 409]);
  es("recorta a 280", env.DB.filas("SELECT length(mensaje) AS n FROM propinas")[0].n <= 280);
  es("ya dejó mensaje", (await gracias()).d.mensaje, true);
  S.sesiones.set("cs_test_ajena00000", { ...s, id: "cs_test_ajena00000", metadata: { sitio: "otro-negocio", tipo: "propina" } });
  es("sesión de otro negocio", (await pedir(env, "GET", "/api/gracias?sesion=cs_test_ajena00000")).estado, 404);
  es("mensaje a otro negocio", (await pedir(env, "POST", "/api/mensaje", { datos: { sesion: "cs_test_ajena00000", mensaje: "x" } })).estado, 404);
  await pagado(env, S.sesiones.get("cs_test_ajena00000"));
  es("webhook de otro negocio se ignora", env.DB.filas("SELECT * FROM propinas").length, 1);
  S.llamadas = [];
  es("id inventado", [(await pedir(env, "GET", "/api/gracias?sesion=../refunds")).estado, (await pedir(env, "GET", "/api/gracias")).estado, S.llamadas.length], [404, 404, 0]);
  es("id inexistente", (await pedir(env, "GET", "/api/gracias?sesion=cs_test_noexiste00")).estado, 404);
});

await grupo("cotización completa: crear, pagar, facturar y liquidar", async () => {
  const env = entorno({ STRIPE_TAX: "si" });
  const panel = await panelDe(env);
  const nueva = await panel("POST", "cotizacion", COTIZACION);
  const { id, url } = nueva.d;
  es("dirección", [nueva.estado, url], [200, `${ORIGEN}/cotizacion/?c=${id}`]);
  const ver = async () => (await pedir(env, "GET", `/api/cotizacion?c=${id}`)).d;
  const v = await ver();
  es("vista del cliente", [v.total, v.anticipo, v.saldo, v.estado, v.vence, v.abierto, v.detalle, "correo" in v], [1000001, 500001, 500000, "pendiente", sumarDias(FECHA, -7), true, "Dos horas\ncon guitarra", false]);
  const post = (datos) => pedir(env, "POST", "/api/cotizacion", { datos: { c: id, correo: "ana@ejemplo.com", acepto: true, ...datos }, ip: "192.0.2.1" });
  es("sin aceptar", (await post({ acepto: "si" })).d, { error: "datos", campos: ["acepto"] });
  es("correo malo", (await post({ correo: "ana" })).estado, 422);
  es("no existe", [(await post({ c: "A".repeat(22) })).estado, (await pedir(env, "GET", "/api/cotizacion?c=nada")).estado, (await pedir(env, "GET", "/api/cotizacion")).estado], [404, 404, 404]);

  const s1 = await abrirPago(env, id, "192.0.2.2");
  const { p } = S.llamadas.at(-1);
  es("parámetros del anticipo", ["customer_email", "customer_creation", "invoice_creation[enabled]", "invoice_creation[invoice_data][metadata][sitio]", "automatic_tax[enabled]", "metadata[cotizacion]",
    "line_items[0][price_data][unit_amount]", "integration_identifier", "payment_intent_data[description]"].map((k) => p.get(k)),
  ["ana@ejemplo.com", "always", "true", "vicente-diablo", "true", id, "500001", "vicente-diablo-anticipo", `Anticipo · Vicente Diablo · ${FECHA}`]);
  const vive = Number(p.get("expires_at")) - Date.now() / 1000;
  es("la página de pago dura 30 minutos", vive > 1800 && vive < 1900);
  const s2 = await abrirPago(env, id, "192.0.2.2");
  es("abrir otra vez cierra la anterior", [s1.status, s2.status], ["expired", "open"]);
  alMismoTiempo(2);
  const [s3, s4] = await Promise.all([abrirPago(env, id, "192.0.2.3"), abrirPago(env, id, "192.0.2.4")]);
  es("dos pestañas a la vez: solo queda una página de pago", [s3.id === s4.id, [...S.sesiones.values()].filter((s) => s.status === "open").length], [true, 1]);

  pagar(s3.id);
  es("webhook", (await pagado(env, s3)).estado, 200);
  const c = estadoDe(env, id);
  const f = S.facturas.get(c.factura);
  es("apartada", [c.estado, c.pago, c.factura_vence, c.correo], ["apartada", `pi_${s3.id}`, sumarDias(FECHA, -7), "ana@ejemplo.com"]);
  es("factura enviada", [f.status, f.enviada, f.lines.data, f.metadata.sitio, f.impuesto, c.factura_url], ["open", 1, [{ amount: 500000 }], "vicente-diablo", "true", f.hosted_invoice_url]);
  es("vence ese día, también en hora universal", new Date(f.due_date * 1000).toISOString(), `${sumarDias(FECHA, -7)}T23:00:00.000Z`);
  es("el botón del saldo no caduca", [(await ver()).factura_url, (await ver()).ocupada], [`/api/saldo?c=${id}`, false]);
  es("pie de la factura", S.llamadas.find((l) => l.metodo === "POST" && l.ruta === "/v1/invoices").p.get("footer"), `En tu estado de cuenta aparece Sistemas Digitales, a veces abreviado. Condiciones: ${ORIGEN}/legal/terminos/`);
  es("fecha ocupada en la portada", (await pedir(env, "GET", "/api/estado")).d.ocupadas, [FECHA]);
  es("gracias del anticipo", (await pedir(env, "GET", `/api/gracias?sesion=${s3.id}`)).d, { tipo: "anticipo", pagado: true, importe: 500001, moneda: "mxn", mensaje: false, cotizacion: id, fecha: FECHA, estado: "apartada", saldo: 500000 });
  es("ya no se puede pagar", (await post({})).d, { error: "estado" });

  await Promise.all([pagado(env, s3), pagado(env, s3)]);
  es("webhook repetido: una factura, un envío", [S.facturas.size, f.enviada, f.lines.data.length], [1, 1, 1]);
  await evento(env, "invoice.paid", { id: "in_anticipo", metadata: { sitio: "vicente-diablo", tipo: "anticipo", cotizacion: id } });
  es("la factura del anticipo no liquida", estadoDe(env, id).estado, "apartada");
  f.status = "paid";
  await evento(env, "invoice.paid", f);
  const l = estadoDe(env, id);
  es("liquidada", [l.estado, Boolean(l.saldo_pagado)], ["liquidada", true]);
  await evento(env, "invoice.paid", f); await pagado(env, s3);
  es("repetir no cambia nada", estadoDe(env, id), l);
  es("liquidada: ya no hay factura por pagar", (await ver()).factura_url, null);
});

await grupo("cotización de contado, en dólares y a la fecha límite", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const { d } = await panel("POST", "cotizacion", { ...COTIZACION, moneda: "usd", total: 60000, porcentaje: 100, idioma: "fr" });
  es("sin saldo no hay vencimiento", (await pedir(env, "GET", `/api/cotizacion?c=${d.id}`)).d.vence, null);
  const s = await abrirPago(env, d.id);
  es("avisa de las tarjetas mexicanas en francés", /banque mexicaine/.test(S.llamadas.at(-1).p.get("custom_text[submit][message]")));
  es("no se llama anticipo", ["line_items[0][price_data][product_data][name]", "payment_intent_data[description]"].map((k) => S.llamadas.at(-1).p.get(k)),
    ["Concert de Vicente Diablo", `Presentación · Vicente Diablo · ${FECHA}`]);
  es("sin impuesto automático", S.llamadas.at(-1).p.get("automatic_tax[enabled]"), null);
  await pagado(env, pagar(s.id));
  const c = estadoDe(env, d.id);
  es("liquidada sin factura", [c.estado, c.factura, S.facturas.size, Boolean(c.saldo_pagado)], ["liquidada", null, 0, true]);
  const g = (await pedir(env, "GET", `/api/gracias?sesion=${s.id}`)).d;
  es("gracias sabe que no hay saldo", [g.estado, g.saldo], ["liquidada", 0]);
  for (const [i, [idioma, titulo]] of [["es", "Presentación de Vicente Diablo"], ["en", "Performance by Vicente Diablo"], ["nl", "Optreden van Vicente Diablo"]].entries()) {
    const x = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, i + 1), porcentaje: 100, idioma })).d;
    await abrirPago(env, x.id, "192.0.2.90");
    es(`todo de una vez, en ${idioma}`, S.llamadas.at(-1).p.get("line_items[0][price_data][product_data][name]"), titulo);
  }
  const manana = sumarDias(hoyMexico(), 1);
  const b = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(hoyMexico(), 3) })).d;
  await pagado(env, pagar((await abrirPago(env, b.id)).id));
  es("muy cerca: el saldo vence mañana", estadoDe(env, b.id).factura_vence, manana);
});

await grupo("panel: validación de cotizaciones", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const campos = async (x) => (await panel("POST", "cotizacion", { ...COTIZACION, ...x })).d.campos;
  es("fecha imposible", await campos({ fecha: "2027-02-30" }), ["fecha"]);
  es("fecha pasada", await campos({ fecha: sumarDias(hoyMexico(), -1) }), ["fecha"]);
  es("hora", await campos({ hora: "25:00" }), ["hora"]);
  es("moneda", await campos({ moneda: "gbp" }), ["moneda", "total"]);
  es("total con decimales", await campos({ total: 100.5 }), ["total"]);
  es("porcentaje", [await campos({ porcentaje: 9 }), await campos({ porcentaje: 101 }), await campos({ porcentaje: "50" })], [["porcentaje"], ["porcentaje"], ["porcentaje"]]);
  es("saldo que Stripe no puede cobrar", await campos({ total: 10000, porcentaje: 95 }), ["porcentaje"]);
  es("varios", await campos({ nombre: "", lugar: null, detalle: 5 }), ["nombre", "lugar", "detalle"]);
  await panel("POST", "bloqueo", { desde: FECHA, motivo: "Viaje" });
  es("fecha bloqueada", (await panel("POST", "cotizacion", COTIZACION)).d, { error: "fecha_ocupada" });
});

await grupo("doble venta simultánea", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const a = (await panel("POST", "cotizacion", COTIZACION)).d.id;
  const b = (await panel("POST", "cotizacion", { ...COTIZACION, nombre: "Beto" })).d.id;
  const c = (await panel("POST", "cotizacion", { ...COTIZACION, nombre: "Carla" })).d.id;
  const [sa, sb] = [await abrirPago(env, a), await abrirPago(env, b)];
  pagar(sa.id); pagar(sb.id);
  const r = await Promise.all([pagado(env, sa), pagado(env, sb), pagado(env, sa), pagado(env, sb)]);
  es("todos los webhooks se atienden", r.map((x) => x.estado).filter((x) => x !== 200 && x !== 500), []);
  await pagado(env, sa); await pagado(env, sb); // lo que haría Stripe si alguno respondió 500
  const estados = [estadoDe(env, a), estadoDe(env, b)];
  es("una apartada y una en conflicto", estados.map((x) => x.estado).sort(), ["apartada", "conflicto"]);
  const conflicto = estados.find((x) => x.estado === "conflicto");
  es("el conflicto no lleva factura y guarda su pago", [conflicto.factura, Boolean(conflicto.pago), S.facturas.size], [null, true, 1]);
  es("la tercera ya no abre pago", (await pedir(env, "POST", "/api/cotizacion", { datos: { c, correo: "c@ejemplo.com", acepto: true } })).d, { error: "fecha_ocupada" });
  const lista = (await panel("GET", "datos")).d.cotizaciones;
  es("el conflicto sale primero en el panel", [lista[0].estado, lista.length], ["conflicto", 3]);
  let unico = "";
  try { env.DB.filas("UPDATE cotizaciones SET estado = 'apartada' WHERE id = ?", conflicto.id); } catch (e) { unico = e.message; }
  es("el índice único lo impide aunque el código fallara", /UNIQUE/.test(unico));
  // Un segundo pago de la misma cotización, si llegara a existir, también se ve.
  const extra = { ...sa, id: "cs_test_extra00001", payment_intent: "pi_extra", metadata: { ...sa.metadata, cotizacion: estados.find((x) => x.estado === "apartada").id } };
  await pagado(env, extra); await pagado(env, extra);
  es("pago doble: fila aparte en conflicto, una sola vez", env.DB.filas("SELECT estado FROM cotizaciones WHERE pago = 'pi_extra'"), [{ estado: "conflicto" }]);
  // Vicente bloquea la fecha mientras alguien paga.
  const otra = sumarDias(FECHA, 5);
  const d = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: otra })).d.id;
  const sd = await abrirPago(env, d, "192.0.2.77");
  pagar(sd.id);
  await panel("POST", "bloqueo", { desde: otra, motivo: "" });
  await pagado(env, sd);
  es("bloqueada durante el pago: conflicto", estadoDe(env, d).estado, "conflicto");
});

await grupo("anticipo pagado sin webhook, conflicto y correo rechazado", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const crear = async (dias, extra) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, dias), ...extra })).d.id;
  const gracias = (s, extra) => pedir(env, "GET", `/api/gracias?sesion=${s.id}`, extra);
  const post = async (c, correo = "ana@ejemplo.com") => (await pedir(env, "POST", "/api/cotizacion", { datos: { c, correo, acepto: true }, ip: `192.0.2.${100 + (S.n % 100)}` }));

  // Gracias aparta la fecha y no hace esperar a la factura.
  const a = await crear(0);
  const sa = await abrirPago(env, a, "192.0.2.30");
  es("sin pagar no trae estado", "estado" in (await gracias(sa)).d, false);
  pagar(sa.id);
  S.falla = (l) => l.ruta.startsWith("/v1/invoices");
  let g = (await gracias(sa)).d;
  es("gracias aparta aunque falle la factura", [g.estado, g.saldo, estadoDe(env, a).factura_url], ["apartada", 500000, null]);
  S.falla = null;

  // El panel manda la factura que no salió.
  const factura = (id) => panel("POST", "factura", { id });
  S.falla = (l) => l.ruta.endsWith("/send");
  es("factura: Stripe falla", (await factura(a)).d, { error: "stripe", detalle: "Fallo simulado de Stripe" });
  S.falla = null;
  es("factura: sale", [(await factura(a)).d, S.facturas.size, Boolean(estadoDe(env, a).factura_url)], [{ ok: true }, 1, true]);
  es("factura: ya no aplica", [(await factura(a)).d, (await factura("A".repeat(22))).estado], [{ error: "estado" }, 404]);
  await pagado(env, sa);
  es("el webhook tardío no repite nada", [S.facturas.size, [...S.facturas.values()][0].enviada], [1, 1]);
  // La borraron en Stripe antes de mandarla.
  const z = await crear(20);
  const sz = pagar((await abrirPago(env, z, "192.0.2.31")).id);
  S.falla = (l) => l.ruta.endsWith("/finalize");
  await pagado(env, sz);
  S.falla = null;
  S.facturas.delete(estadoDe(env, z).factura);
  es("factura borrada: se hace otra", [(await factura(z)).d, S.facturas.get(estadoDe(env, z).factura).status], [{ ok: true }, "open"]);

  // El webhook llega mientras gracias todavía manda la factura.
  const b = await crear(1);
  const sb = pagar((await abrirPago(env, b, "192.0.2.32")).id);
  const r = await gracias(sb, { sinEsperar: true });
  es("responde sin esperar la factura", [r.d.estado, estadoDe(env, b).factura_url], ["apartada", null]);
  await Promise.all([pagado(env, sb), r.aparte]);
  await pagado(env, sb);
  const fb = [...S.facturas.values()].filter((f) => f.metadata.cotizacion === b);
  es("coinciden: una factura con un concepto", [fb.length, fb[0].lines.data.length, fb[0].status], [1, 1, "open"]);

  // Volver a pulsar pagar cuando ya se pagó.
  const c = await crear(2);
  const sc = pagar((await abrirPago(env, c, "192.0.2.33")).id);
  es("ya pagada: se confirma y se dice", [(await post(c)).d, estadoDe(env, c).estado, estadoDe(env, c).pago], [{ error: "pagada" }, "apartada", sc.payment_intent]);

  // Dos pagos el mismo día: el segundo se entera, aunque nunca llegue el webhook.
  const [d, e] = [await crear(3), await crear(3)];
  const [sd, se] = [await abrirPago(env, d, "192.0.2.34"), await abrirPago(env, e, "192.0.2.35")];
  pagar(sd.id); pagar(se.id);
  es("el primero la aparta", (await gracias(sd)).d.estado, "apartada");
  es("quien pagó después lo sabe al volver a su cotización", (await post(e)).d, { error: "pagada" });
  g = (await gracias(se)).d;
  es("y en gracias", [g.pagado, g.estado, g.saldo], [true, "conflicto", 500000]);
  // Un segundo pago de la misma cotización no cambia que la fecha es suya, y se ve en el panel.
  const doble = { ...sd, id: "cs_test_doble00001", payment_intent: "pi_doble" };
  S.sesiones.set(doble.id, doble);
  es("pago doble", [(await gracias(doble)).d.estado, env.DB.filas("SELECT estado FROM cotizaciones WHERE pago = 'pi_doble'")], ["apartada", [{ estado: "conflicto" }]]);
  // Cancelada con el pago en camino.
  const h = await crear(4);
  const sh = pagar((await abrirPago(env, h, "192.0.2.36")).id);
  await panel("POST", "cancelar", { id: h });
  es("cancelada con pago en camino", (await gracias(sh)).d.estado, "conflicto");

  // Se cancela justo entre leer la cotización y apartar la fecha: un pago, una sola fila.
  const m = await crear(6);
  const sm = pagar((await abrirPago(env, m, "192.0.2.37")).id);
  env.DB.falla = (q) => { if (q.includes("SET estado = ?2, sesion")) { env.DB.falla = null; env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", m); } return false; };
  await pagado(env, sm); await gracias(sm);
  es("cancelada al apartar: sin pago doble", env.DB.filas("SELECT id, estado FROM cotizaciones WHERE pago = ?", sm.payment_intent), [{ id: m, estado: "conflicto" }]);

  // Pagó, el aviso no llegó y el día se bloqueó: al volver no se le dice que no se le cobró.
  const q = await crear(7);
  pagar((await abrirPago(env, q, "192.0.2.38")).id);
  await panel("POST", "bloqueo", { desde: sumarDias(FECHA, 7), motivo: "Viaje" });
  const visto = (await pedir(env, "GET", `/api/cotizacion?c=${q}`)).d;
  es("pagó y el día se ocupó", [visto.estado, visto.ocupada], ["conflicto", false]);
  await panel("POST", "bloqueo", { desde: sumarDias(FECHA, 7) });
  es("bloquear otra vez sin motivo conserva el que había", env.DB.filas("SELECT motivo FROM bloqueos WHERE fecha = ?", sumarDias(FECHA, 7)), [{ motivo: "Viaje" }]);

  // Correo que Stripe no acepta.
  const k = await crear(5);
  S.correoMalo = "josé@gmail.com";
  es("correo rechazado por Stripe", [(await post(k, "José@gmail.com")).estado, (await post(k, "josé@gmail.com")).d], [422, { error: "datos", campos: ["correo"] }]);
  es("con el punto del teclado sí pasa", [(await post(k, "Ana@Gmail.com.")).estado, estadoDe(env, k).correo], [200, "ana@gmail.com"]);
});

await grupo("un día que se ocupa cierra las otras páginas de pago", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const crear = async (dias) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, dias) })).d.id;
  const ver = async (id) => (await pedir(env, "GET", `/api/cotizacion?c=${id}`)).d;
  const [a, b, c] = [await crear(0), await crear(0), await crear(1)];
  const [sa, sb, sc] = [await abrirPago(env, a, "192.0.2.41"), await abrirPago(env, b, "192.0.2.42"), await abrirPago(env, c, "192.0.2.43")];
  es("libre", (await ver(b)).ocupada, false);
  await pagado(env, pagar(sa.id));
  es("al apartarse, la otra del mismo día se cierra", [sb.status, sc.status], ["expired", "open"]);
  es("el cliente lo sabe antes de llenar nada", [(await ver(b)).ocupada, (await ver(a)).ocupada], [true, false]);
  S.falla = (l) => l.ruta.endsWith("/expire");
  es("si Stripe falla, el bloqueo se guarda", [(await panel("POST", "bloqueo", { desde: FECHA, hasta: sumarDias(FECHA, 1), motivo: "Viaje" })).estado, sc.status], [200, "open"]);
  S.falla = null;
  await panel("POST", "bloqueo", { desde: sumarDias(FECHA, 1), motivo: "Viaje" });
  es("bloquear cierra la página abierta", [sc.status, (await ver(c)).ocupada], ["expired", true]);
  // La fecha se ocupa justo mientras Stripe abre la página: no queda ninguna abierta.
  const d = await crear(2);
  S.falla = (l) => { if (l.metodo === "POST" && l.ruta === "/v1/checkout/sessions") env.DB.filas("INSERT INTO bloqueos VALUES (?, '')", sumarDias(FECHA, 2)); return false; };
  es("se ocupa al abrir el pago", (await pedir(env, "POST", "/api/cotizacion", { datos: { c: d, correo: "a@b.mx", acepto: true }, ip: "192.0.2.44" })).d, { error: "fecha_ocupada" });
  S.falla = null;
  es("no queda abierta", [...S.sesiones.values()].filter((s) => s.status === "open").length, 0);
});

await grupo("saldo: dirección vigente y facturas corregidas en Stripe", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  let n = 0;
  const apartada = async () => {
    const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, n) })).d;
    await pagado(env, pagar((await abrirPago(env, id, `192.0.2.${70 + n++}`)).id));
    return [id, S.facturas.get(estadoDe(env, id).factura)];
  };
  const saldo = async (id) => { const r = await pedir(env, "GET", `/api/saldo?c=${id}`); return [r.estado, r.destino]; };
  const [a, fa] = await apartada();
  fa.hosted_invoice_url = "https://invoice.stripe.com/renovada";
  es("lleva a la dirección de hoy", await saldo(a), [302, "https://invoice.stripe.com/renovada"]);
  S.falla = () => true;
  es("Stripe caído: a la cotización", await saldo(a), [302, `/cotizacion/?c=${a}`]);
  S.falla = null;
  es("id raro", [await saldo("%22%3E//x"), (await pedir(env, "GET", "/api/saldo")).destino], [[302, "/cotizacion/?c=%22%3E%2F%2Fx"], "/cotizacion/?c="]);
  const p = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 30) })).d.id;
  es("sin apartar: a la cotización", await saldo(p), [302, `/cotizacion/?c=${p}`]);

  const f2 = corregir(fa, { metadata: {} });
  es("corregida: sigue la nueva", await saldo(a), [302, f2.hosted_invoice_url]);
  f2.status = "paid";
  es("pagada la corregida, sin marca", [(await evento(env, "invoice.paid", f2)).estado, estadoDe(env, a).estado, estadoDe(env, a).factura, estadoDe(env, a).factura_url], [200, "liquidada", f2.id, f2.hosted_invoice_url]);
  const l = estadoDe(env, a);
  await evento(env, "invoice.paid", f2);
  es("repetido no cambia nada", estadoDe(env, a), l);
  es("liquidada: a la cotización", await saldo(a), [302, `/cotizacion/?c=${a}`]);

  const [b, fb] = await apartada();
  const f4 = corregir(corregir(fb));
  fb.latest_revision = f4.id;
  f4.status = "paid";
  es("corregida dos veces", [(await evento(env, "invoice.paid", f4)).estado, estadoDe(env, b).estado], [200, "liquidada"]);

  const [c, fc] = await apartada();
  const suelta = { ...fc, id: "in_suelta", status: "paid" };
  es("un saldo que no se puede relacionar falla y se ve en Stripe", [(await evento(env, "invoice.paid", suelta)).estado, estadoDe(env, c).estado], [500, "apartada"]);
  es("facturas de otros negocios se ignoran", (await evento(env, "invoice.paid", { id: "in_otro", metadata: {}, from_invoice: { action: "revision", invoice: "in_ajena" } })).estado, 200);
  const f5 = corregir(fc);
  await panel("POST", "cancelar", { id: c });
  es("cancelar anula también la corregida", f5.status, "void");
});

await grupo("webhook con fallo en cada paso, retomado después de 24 h", async () => {
  const pasos = [
    ["listar facturas", (l) => l.metodo === "GET" && l.ruta === "/v1/invoices"],
    ["crear factura", (l) => l.metodo === "POST" && l.ruta === "/v1/invoices"],
    ["agregar concepto", (l) => l.ruta === "/v1/invoiceitems"],
    ["cerrar factura", (l) => l.ruta.endsWith("/finalize")],
    ["enviar factura", (l) => l.ruta.endsWith("/send")],
    ["guardar factura en D1", null, (q) => q.startsWith("UPDATE cotizaciones SET factura = ?")],
    ["guardar enlace en D1", null, (q) => q.startsWith("UPDATE cotizaciones SET factura_url")],
  ];
  for (const [nombre, stripe, d1] of pasos) {
    reiniciarStripe();
    const env = entorno();
    const panel = await panelDe(env);
    const { id } = (await panel("POST", "cotizacion", COTIZACION)).d;
    const s = pagar((await abrirPago(env, id)).id);
    S.falla = stripe; env.DB.falla = d1;
    es(`${nombre}: pide reintento`, (await pagado(env, s)).estado, 500);
    es(`${nombre}: la fecha ya quedó apartada`, estadoDe(env, id).estado, "apartada");
    S.falla = null; env.DB.falla = null;
    S.claves.clear(); // Stripe olvida las claves de idempotencia a las 24 h
    es(`${nombre}: se retoma`, (await pagado(env, s)).estado, 200);
    const f = [...S.facturas.values()];
    es(`${nombre}: una factura completa`, [f.length, f[0].status, f[0].lines.data.length, f[0].id === estadoDe(env, id).factura, estadoDe(env, id).factura_url === f[0].hosted_invoice_url], [1, "open", 1, true, true]);
  }
  // Se retoma cuando el plazo del borrador ya pasó.
  reiniciarStripe();
  const env = entorno();
  const panel = await panelDe(env);
  const { id } = (await panel("POST", "cotizacion", COTIZACION)).d;
  const s = pagar((await abrirPago(env, id)).id);
  S.falla = (l) => l.ruta.endsWith("/finalize");
  await pagado(env, s);
  [...S.facturas.values()][0].due_date = 1000;
  S.falla = null;
  await pagado(env, s);
  const manana = sumarDias(hoyMexico(), 1);
  es("plazo vencido: pasa a mañana", [estadoDe(env, id).factura_vence, [...S.facturas.values()][0].due_date > Date.now() / 1000], [manana, true]);
});

await grupo("webhook: firma", async () => {
  const env = entorno();
  const s = { id: "cs_test_1", payment_status: "paid", created: 1, amount_total: 500, currency: "usd", metadata: { sitio: "vicente-diablo", tipo: "propina" } };
  es("secreto ajeno", (await evento(env, "checkout.session.completed", s, { secreto: "whsec_otro" })).estado, 400);
  es("firma vieja", (await evento(env, "checkout.session.completed", s, { t: Math.floor(Date.now() / 1000) - 400 })).estado, 400);
  es("sin firma", (await pedir(env, "POST", "/api/webhook", { crudo: "{}" })).estado, 400);
  es("sin secreto configurado", (await evento({ ...env, STRIPE_WEBHOOK_SECRET: "" }, "checkout.session.completed", s, { secreto: "" + "x" })).estado, 400);
  es("evento sin objeto", (await evento(env, "x", null)).estado, 200);
  es("nada se registró", env.DB.filas("SELECT * FROM propinas").length, 0);
  es("pago de una cotización que no existe pide reintento", (await pagado(env, { ...s, metadata: { sitio: "vicente-diablo", tipo: "anticipo", cotizacion: "Z".repeat(22) } })).estado, 500);
  await pagado(env, { ...s, payment_status: "unpaid" });
  es("sin pagar no se registra", env.DB.filas("SELECT * FROM propinas").length, 0);
  await evento(env, "checkout.session.async_payment_succeeded", s);
  es("pago que se confirmó después", env.DB.filas("SELECT * FROM propinas").length, 1);
});

await grupo("cancelar", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const crear = async (dias) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, dias) })).d.id;
  const cancelar = (id) => panel("POST", "cancelar", { id });
  const a = await crear(0);
  S.llamadas = [];
  es("sin pagos", [(await cancelar(a)).d, S.llamadas.length, estadoDe(env, a).estado], [{ ok: true, devolver: false }, 0, "cancelada"]);
  const b = await crear(1);
  const sb = await abrirPago(env, b, "192.0.2.11");
  es("cierra la página de pago", [(await cancelar(b)).d.devolver, sb.status], [false, "expired"]);
  const c = await crear(2);
  const sc = await abrirPago(env, c, "192.0.2.12");
  await pagado(env, pagar(sc.id));
  es("anula la factura y avisa que hay que devolver", [(await cancelar(c)).d, S.facturas.get(estadoDe(env, c).factura).status, estadoDe(env, c).estado], [{ ok: true, devolver: true }, "void", "cancelada"]);
  await pagado(env, sc);
  es("un webhook repetido no la revive", [estadoDe(env, c).estado, S.facturas.size], ["cancelada", 1]);
  es("la fecha queda libre", (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 2) })).estado, 200);
  es("repetir es inofensivo", (await cancelar(c)).d, { ok: true, devolver: true });
  // Pagó justo antes de cancelar y el webhook llega después.
  const d = await crear(3);
  const sd = await abrirPago(env, d, "192.0.2.13");
  pagar(sd.id);
  es("pago en camino", (await cancelar(d)).d.devolver, true);
  await pagado(env, sd); await pagado(env, sd);
  es("cancelada con pago: conflicto, sin factura", [estadoDe(env, d).estado, estadoDe(env, d).factura, S.facturas.size], ["conflicto", null, 1]);
  await cancelar(d);
  es("tras devolver se cierra el conflicto", estadoDe(env, d).estado, "cancelada");
  // Cancelar mientras se crea la factura.
  const e = await crear(4);
  const se = await abrirPago(env, e, "192.0.2.14");
  pagar(se.id);
  await Promise.all([pagado(env, se), cancelar(e)]);
  await pagado(env, se);
  const fe = [...S.facturas.values()].filter((f) => f.metadata.cotizacion === e && f.status !== "void");
  es("a la vez: no queda factura por cobrar", [fe.length, ["cancelada", "conflicto"].includes(estadoDe(env, e).estado)], [0, true]);
  // Cancelada justo cuando Stripe cierra la factura: no se envía y se anula.
  const h = await crear(6);
  const sh = await abrirPago(env, h, "192.0.2.16");
  pagar(sh.id);
  S.falla = (l) => { if (l.ruta.endsWith("/finalize")) env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", h); return false; };
  await pagado(env, sh);
  S.falla = null;
  const fh = S.facturas.get(estadoDe(env, h).factura);
  es("cancelada al cerrar la factura: no se envía", [fh.status, fh.enviada], ["void", 0]);
  // Pagan el saldo de una cancelada cuya factura no se pudo anular.
  const g = await crear(5);
  await pagado(env, pagar((await abrirPago(env, g, "192.0.2.15")).id));
  S.falla = (l) => l.ruta.endsWith("/void");
  es("Stripe caído", [(await cancelar(g)).estado, estadoDe(env, g).estado], [502, "apartada"]);
  S.falla = null;
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", g);
  await evento(env, "invoice.paid", S.facturas.get(estadoDe(env, g).factura));
  es("saldo pagado de una cancelada: conflicto", estadoDe(env, g).estado, "conflicto");
  es("no existe", (await cancelar("A".repeat(22))).estado, 404);
});

await grupo("acceso: un solo uso, cookie, 401 y origen", async () => {
  const env = entorno();
  const panel = await panelDe(env, "Teléfono de Vicente");
  es("cookie", panel.entrada.cookie.replace(/=[\w-]{43};/, "=T;"), "__Host-vd=T; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict");
  es("en D1 solo está la huella", JSON.stringify(env.DB.filas("SELECT * FROM dispositivos")).includes(panel.cookie.split("=")[1]), false);
  const usar = (token, extra) => pedir(env, "POST", "/api/panel/entrar", { datos: { token }, ip: "192.0.2.50", ...extra });
  es("usado dos veces", [(await usar(panel.token)).estado, (await usar(panel.token)).d], [401, { error: "enlace" }]);
  const { url } = (await panel("POST", "acceso", { nombre: "Emi" })).d;
  const token = url.split("#")[1];
  es("enlace nuevo", [url.startsWith(`${ORIGEN}/panel/#`), token.length], [true, 43]);
  const dos = await Promise.all([usar(token), usar(token)]);
  es("dos usos a la vez: entra uno", dos.map((r) => r.estado).sort(), [200, 401]);
  const terco = (await panel("POST", "acceso", { nombre: "Emi" })).d.url.split("#")[1];
  env.DB.falla = (q) => q.includes("INSERT INTO dispositivos");
  es("si falla el alta, no entra", (await usar(terco)).estado, 500);
  env.DB.falla = null;
  es("y el enlace sigue sirviendo", (await usar(terco)).estado, 200);
  env.DB.filas("DELETE FROM dispositivos WHERE id IN (SELECT id FROM dispositivos WHERE nombre = 'Emi' LIMIT 1)");
  es("dos dispositivos", env.DB.filas("SELECT nombre FROM dispositivos ORDER BY nombre").map((d) => d.nombre), ["Emi", "Teléfono de Vicente"]);
  const vencido = (await panel("POST", "acceso", { nombre: "Tarde" })).d.url.split("#")[1];
  env.DB.filas("UPDATE accesos SET vence = '2020-01-01T00:00:00.000Z'");
  es("enlace vencido", (await usar(vencido)).estado, 401);
  es("token que no es texto", (await usar({ a: 1 })).estado, 401);
  const local = await usar((await panel("POST", "acceso", { nombre: "Local" })).d.url.split("#")[1], { base: "http://127.0.0.1:8791", origen: "http://127.0.0.1:8791", ip: "192.0.2.51" });
  es("en pruebas locales", local.cookie.startsWith("vd=") && !local.cookie.includes("Secure"));

  for (const [m, r] of [["GET", "datos"], ["POST", "cobros"], ["POST", "cotizacion"], ["POST", "cancelar"], ["POST", "factura"], ["POST", "bloqueo"], ["DELETE", "bloqueo"], ["POST", "concierto"], ["DELETE", "concierto"],
    ["POST", "ajustes"], ["POST", "acceso"], ["DELETE", "dispositivo"], ["POST", "cuestionario"], ["DELETE", "cuestionario"], ["POST", "mover"], ["POST", "olvidar"], ["POST", "salir"]]) {
    const sin = await pedir(env, m, `/api/panel/${r}`);
    es(`${m} ${r} sin sesión`, [sin.estado, sin.d], [401, { error: "sesion" }]);
    if (m === "GET") continue;
    es(`${m} ${r} desde otro sitio`, (await pedir(env, m, `/api/panel/${r}`, { cookie: panel.cookie, origen: "https://malo.test" })).estado, 403);
  }
  es("sin Origin", (await pedir(env, "POST", "/api/panel/cobros", { cookie: panel.cookie, origen: null })).estado, 403);
  es("formulario ajeno", (await pedir(env, "POST", "/api/panel/cobros", { cookie: panel.cookie, cabeceras: { "Content-Type": "text/plain" } })).estado, 415);
  es("entrar desde otro sitio", (await usar("x", { origen: "https://malo.test" })).estado, 403);
  es("cookie inventada", (await pedir(env, "GET", "/api/panel/datos", { cookie: `__Host-vd=${"A".repeat(43)}` })).estado, 401);

  const visto = () => env.DB.filas("SELECT visto FROM dispositivos WHERE nombre = 'Teléfono de Vicente'")[0]?.visto;
  const v0 = visto();
  es("el mismo día no se toca «visto»", [(await panel("GET", "datos")).cookie, visto()], [null, v0]);
  const poner = (dias) => env.DB.filas("UPDATE dispositivos SET visto = ? WHERE nombre = 'Teléfono de Vicente'", new Date(Date.now() - dias * 86_400_000).toISOString());
  poner(2);
  es("al otro día se renueva", [Boolean((await panel("GET", "datos")).cookie), visto() >= v0], [true, true]);
  poner(364);
  es("364 días sin usarse: sigue dentro", (await panel("GET", "datos")).estado, 200);
  poner(366);
  es("365 días sin usarse: fuera", [(await panel("GET", "datos")).estado, visto()], [401, undefined]);
});

await grupo("panel: datos, bloqueos, conciertos, ajustes, dispositivos y cuestionario", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const datos = async () => (await panel("GET", "datos")).d;
  const hoy = hoyMexico();
  const alta = (id, creado, importe, moneda) => env.DB.filas("INSERT INTO propinas (id, creado, importe, moneda) VALUES (?, ?, ?, ?)", id, creado, importe, moneda);
  alta("a", new Date().toISOString(), 500, "usd"); alta("b", new Date().toISOString(), 10000, "mxn"); alta("c", "2024-01-01T00:00:00.000Z", 700, "usd");
  let d = await datos();
  alta("d", new Date().toISOString(), 2000, "eur"); d = await datos();
  es("sumas", d.propinas.total, { usd: 1200, mxn: 10000, eur: 2000 });
  es("hoy y mes", [d.propinas.hoy, d.propinas.mes, d.propinas.cuantas, d.propinas.lista.length], [{ usd: 500, mxn: 10000, eur: 2000 }, { usd: 500, mxn: 10000, eur: 2000 }, 4, 4]);
  es("modo", [d.modo, d.cobros, d.hoy, d.dispositivos[0].actual, d.cuestionario], ["prueba", false, hoy, true, null]);

  es("bloqueo de un rango", (await panel("POST", "bloqueo", { desde: FECHA, hasta: sumarDias(FECHA, 2), motivo: "Gira" })).d.dias, 3);
  es("rango de 120 días", [(await panel("POST", "bloqueo", { desde: FECHA, hasta: sumarDias(FECHA, 119) })).estado, (await panel("POST", "bloqueo", { desde: FECHA, hasta: sumarDias(FECHA, 120) })).estado], [200, 422]);
  es("al revés o imposible", [(await panel("POST", "bloqueo", { desde: FECHA, hasta: hoy })).estado, (await panel("POST", "bloqueo", { desde: "2027-02-30" })).estado], [422, 422]);
  await panel("DELETE", "bloqueo", { fecha: FECHA });
  es("quitar uno", (await datos()).bloqueos.length, 119);

  const show = { fecha: FECHA, hora: "21:00", lugar: "Bar", ciudad: "Zipolite", enlace: "https://ejemplo.com/x" };
  const { id } = (await panel("POST", "concierto", show)).d;
  es("en la portada", (await pedir(env, "GET", "/api/estado")).d.conciertos, [show]);
  es("enlace peligroso", (await panel("POST", "concierto", { ...show, enlace: "javascript:alert(1)" })).d.campos, ["enlace"]);
  await panel("DELETE", "concierto", { id });
  es("quitado", (await datos()).conciertos, []);

  es("ajustes", (await panel("POST", "ajustes", { correo: "Hola@Vicente.mx", propina: { usd: [300, 600, 900, 1200], eur: [400, 800, 1200, 1600] } })).estado, 200);
  const e = (await pedir(env, "GET", "/api/estado")).d;
  es("se ven en la portada", [e.correo, e.propina.usd, e.propina.eur.sugeridos, e.propina.mxn.sugeridos],
    ["hola@vicente.mx", { sugeridos: [300, 600, 900, 1200], minimo: 300, maximo: 50000 }, [400, 800, 1200, 1600], [10000, 20000, 50000, 100000]]);
  env.DB.filas("UPDATE ajustes SET valor = ? WHERE clave = 'propina'", JSON.stringify({ usd: [300, 600, 900], eur: [400, 800, 1200, 1600] }));
  es("tres guardadas de antes: vuelven las de omisión", [(await datos()).ajustes.propina.usd, (await datos()).ajustes.propina.eur], [[500, 1000, 2000, 5000], [400, 800, 1200, 1600]]);
  for (const x of [{}, { correo: "x" }, { correo: 5 }, { propina: { usd: [1, 2, 3, 4] } }, { propina: { usd: [900, 600, 700, 1000] } }, { propina: { usd: [500, 600, 700] } }, { propina: { gbp: [500, 600, 700, 800] } }, { propina: [] }]) {
    es(`ajuste malo ${JSON.stringify(x)}`, (await panel("POST", "ajustes", x)).estado, 422);
  }
  es("quitar el correo", [(await panel("POST", "ajustes", { correo: "" })).estado, (await datos()).ajustes.correo], [200, ""]);

  const q1 = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
  const q2 = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
  const cues = (metodo, t, extra) => pedir(env, metodo, "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${t}` }, ...extra });
  es("el enlace anterior deja de servir", [(await cues("GET", q1)).estado, (await cues("GET", q2)).d, (await pedir(env, "GET", "/api/cuestionario")).estado], [401, { respuestas: {}, terminado: false }, 401]);
  const guardar = async (cambios, extra) => (await cues("PUT", q2, { datos: { cambios, ...extra } })).estado;
  const leer = async () => (await cues("GET", q2)).d;
  es("primer guardado, sin nulos", [await guardar({ p1: { op: "Corregir", texto: "viejo" }, nada: null }), (await leer())], [200, { respuestas: { p1: { op: "Corregir", texto: "viejo" } }, terminado: false }]);
  await Promise.all([guardar({ p2: "Escrito en Safari" }), guardar({ _paso: "nombre" })]);
  const juntas = (await leer()).respuestas; // llegan a la vez: el orden puede variar
  es("dos ventanas no se borran", [juntas.p1, juntas.p2, juntas._paso], [{ op: "Corregir", texto: "viejo" }, "Escrito en Safari", "nombre"]);
  await guardar({ p1: { op: "Sí" }, p2: null, lista: [{ fecha: FECHA }] }, { terminado: true });
  es("cada pregunta se reemplaza entera y null la quita", await leer(), { respuestas: { _paso: "nombre", p1: { op: "Sí" }, lista: [{ fecha: FECHA }] }, terminado: true });
  await guardar({ lista: [] }, { terminado: false });
  es("terminado no se quita", await leer(), { respuestas: { _paso: "nombre", p1: { op: "Sí" }, lista: [] }, terminado: true });
  es("60 KB en total, no por envío", [await guardar({ a: "x".repeat(40000) }), await guardar({ b: "ñ".repeat(15000) }), await guardar({ c: "x".repeat(62000) }), "b" in (await leer()).respuestas], [200, 413, 413, false]);
  es("lleno, se puede acortar", [await guardar({ a: "corto" }), (await leer()).respuestas.a], [200, "corto"]);
  es("cambios que no son objeto", [await guardar([1]), await guardar(undefined), await guardar("x")], [422, 422, 422]);
  es("en el panel", Object.keys((await datos()).cuestionario), ["respuestas", "actualizado", "terminado"]);

  const otro = await panelDe(env, "Otro");
  const ido = (await datos()).dispositivos.find((x) => x.nombre === "Otro").id;
  await panel("DELETE", "dispositivo", { id: ido });
  es("dispositivo fuera", (await otro("GET", "datos")).estado, 401);
  es("quitar uno que ya no está", (await panel("DELETE", "dispositivo", { id: ido })).estado, 200);
  // Quien se va pudo dejar un enlace creado.
  const perdido = await panelDe(env, "Perdido");
  const guardado = (await perdido("POST", "acceso", { nombre: "Otra vez" })).d.url.split("#")[1];
  const usar = (token) => pedir(env, "POST", "/api/panel/entrar", { datos: { token }, ip: "192.0.2.60" });
  await panel("DELETE", "dispositivo", { id: (await datos()).dispositivos.find((x) => x.nombre === "Perdido").id });
  es("quitar un dispositivo anula los enlaces que creó", (await usar(guardado)).estado, 401);
  // El último no puede salir ni quitarse; una sesión vencida no cuenta como otro dispositivo.
  const pendiente = (await panel("POST", "acceso", { nombre: "Nuevo" })).d.url.split("#")[1];
  const viejo = new Date(Date.now() - 366 * 86_400_000).toISOString();
  env.DB.filas("INSERT INTO dispositivos VALUES ('h', 'vencido', 'Vencido', ?, ?)", viejo, viejo);
  const ultimo = await panel("POST", "salir");
  es("el último no sale", [ultimo.estado, ultimo.d, ultimo.cookie], [409, { error: "ultimo" }, null]);
  const propio = (await datos()).dispositivo.id;
  es("ni se quita", [(await panel("DELETE", "dispositivo", { id: propio })).d, (await panel("GET", "datos")).estado], [{ error: "ultimo" }, 200]);
  // Crear el enlace del teléfono nuevo y salir del viejo antes de abrirlo no lo anula.
  const tercero = await panelDe(env, "Tercero");
  const salida = await panel("POST", "salir");
  es("el enlace pendiente sobrevive a salir", (await usar(pendiente)).estado, 200);
  es("el otro sigue dentro", (await tercero("GET", "datos")).estado, 200);
  es("salir", [salida.estado, salida.cookie.includes("Max-Age=0"), (await panel("GET", "datos")).estado], [200, true, 401]);
});

/* ---------- reservas desde la portada ---------- */
const TARIFAS = {
  formatos: { solo: { horas: 1, musicos: 1 }, duo: { horas: 2, musicos: 2 }, banda: { horas: 3, musicos: 4 } },
  precios: { costa: { solo: 700001, duo: null, banda: 2000000 }, mexico: { solo: null, duo: null, banda: null }, europa: { solo: 70000, duo: null, banda: null } },
  cambio: { usd: 1850, eur: 2150 },
};
const con = (cambio) => { const t = structuredClone(TARIFAS); cambio(t); return t; };
const CLAVE = "intento_de-prueba-0001";
const RESERVA = {
  region: "costa", formato: "banda", moneda: "mxn", total: 1800000, fecha: FECHA, hora: "20:00", lugar: "Mazunte, Oaxaca", nombre: "Ana López",
  correo: "Ana@Ejemplo.com", telefono: " +52 (954) 123-4567 ", idioma: "es", acepto: true, sitio: "", clave: CLAVE,
};
let redes = 0;
/** Pide desde otra red cada vez, para no toparse con el límite de ritmo. */
const reservar = (env, datos, extra) => pedir(env, "POST", "/api/reserva", { datos: { ...RESERVA, ...datos }, ip: `10.0.${redes >> 8}.${redes++ & 255}`, ...extra });
const paginaDe = (r) => S.sesiones.get(r.d.url.split("/").pop());
const filasDe = (env) => env.DB.filas("SELECT * FROM cotizaciones ORDER BY creado, id");
const abiertas = () => [...S.sesiones.values()].filter((s) => s.status === "open");

await grupo("tarifas: conversión, redondeo y validación", async () => {
  const en = (region, formato, t = PRUEBA) => ["mxn", "usd", "eur"].map((m) => precioEn(t, region, formato, m));
  es("pesos de la costa: exacto en pesos, hacia arriba en lo demás", en("costa", "solo"), [600000, 34000, 29000]);
  es("euros de Europa: exacto en euros, por pesos al dólar", en("europa", "solo"), [1260000, 70000, 60000]);
  es("múltiplo exacto: no sube otra vez", en("mexico", "solo"), [900000, 50000, 43000]);
  es("un centavo de más sube al siguiente", precioEn(con((t) => { t.precios.costa.solo = 1850001; }), "costa", "solo", "usd"), 101000);
  es("al dólar redondea una sola vez", precioEn(con((t) => { t.precios.europa.solo = 10001; t.cambio = { usd: 1000, eur: 1000 }; }), "europa", "solo", "usd"), 11000);
  es("lo que no se ofrece es null", en("costa", "duo", TARIFAS), [null, null, null]);
  // Contra aritmética exacta, con importes que en coma flotante quedan junto al múltiplo.
  const malos = [];
  for (let i = 0; i < 20000; i++) {
    const [precio, usd, eur] = [1 + ((i * 7919933) % 50_000_000), 500 + ((i * 37) % 9501), 500 + ((i * 91) % 9501)];
    const t = con((x) => { x.precios.costa.solo = precio; x.precios.europa.solo = precio; x.cambio = { usd, eur }; });
    const exacto = (n, d) => Number((BigInt(n) + BigInt(d) - 1n) / BigInt(d)) * 1000;
    if (precioEn(t, "costa", "solo", "usd") !== exacto(BigInt(precio) * 100n, usd * 1000)
      || precioEn(t, "europa", "solo", "mxn") !== exacto(BigInt(precio) * BigInt(eur), 100000)
      || precioEn(t, "europa", "solo", "usd") !== exacto(BigInt(precio) * BigInt(eur), usd * 1000)) malos.push([precio, usd, eur]);
  }
  es("20 mil importes, sin errores de coma flotante", malos, []);

  es("las de prueba valen", tarifasValidas(PRUEBA), PRUEBA);
  es("quita lo que sobra", tarifasValidas({ ...con((t) => { t.formatos.solo.nota = "x"; t.precios.luna = {}; }), otra: 1 }), TARIFAS);
  const malas = {
    "nada": null, "lista": [], "vacías": {}, "sin formatos": con((t) => { delete t.formatos; }), "falta un formato": con((t) => { delete t.formatos.duo; }),
    "0 horas": con((t) => { t.formatos.solo.horas = 0; }), "13 horas": con((t) => { t.formatos.solo.horas = 13; }), "hora y media": con((t) => { t.formatos.solo.horas = 1.5; }),
    "0 músicos": con((t) => { t.formatos.duo.musicos = 0; }), "16 músicos": con((t) => { t.formatos.duo.musicos = 16; }),
    "falta un precio": con((t) => { delete t.precios.costa.duo; }), "falta una zona": con((t) => { delete t.precios.mexico; }), "precio en texto": con((t) => { t.precios.costa.solo = "600000"; }),
    "precio con decimales": con((t) => { t.precios.costa.solo = 600000.5; }), "precio negativo": con((t) => { t.precios.costa.solo = -600000; }), "precio 0": con((t) => { t.precios.costa.solo = 0; }),
    "menos de lo que se cobra": con((t) => { t.precios.costa.solo = 1999; }), "más del tope": con((t) => { t.precios.costa.solo = 50_000_001; }),
    "en pesos no se podría cobrar": con((t) => { t.precios.europa.solo = 150; t.cambio.eur = 500; }), "en pesos pasa del tope de Stripe": con((t) => { t.precios.europa.solo = 50_000_000; }),
    "ningún precio": con((t) => { t.precios.costa = t.precios.europa = { solo: null, duo: null, banda: null }; }),
    "sin cambio": con((t) => { delete t.cambio.usd; }), "dólar a 4.99": con((t) => { t.cambio.usd = 499; }), "euro a 100.01": con((t) => { t.cambio.eur = 10001; }), "cambio con decimales": con((t) => { t.cambio.eur = 2150.5; }),
  };
  es("no valen", Object.entries(malas).filter(([, t]) => tarifasValidas(t) !== null).map(([que]) => que), []);
  es("los límites sí", [con((t) => { t.precios.costa.solo = 2000; }), con((t) => { t.precios.costa.solo = 50_000_000; }), con((t) => { t.formatos.solo = { horas: 12, musicos: 15 }; }), con((t) => { t.cambio = { usd: 500, eur: 10000 }; })].map((t) => tarifasValidas(t) !== null), Array(4).fill(true));
});

await grupo("tarifas: el panel las guarda y las quita, la portada las muestra", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const reserva = async () => (await pedir(env, "GET", "/api/estado")).d.reserva;
  const ajustes = async () => (await panel("GET", "datos")).d.ajustes;
  const guardar = async (tarifas) => { const r = await panel("POST", "ajustes", { tarifas }); return [r.estado, r.d]; };
  es("sin guardar: ejemplo en el panel", [(await ajustes()).tarifas, (await ajustes()).tarifas_prueba], [null, PRUEBA]);
  const p = await reserva();
  es("con llave de prueba, los de prueba", [p.prueba, p.minimoDias, p.maximoDias, p.anticipo, p.hoy, p.formatos], [true, 15, 540, 50, hoyMexico(), PRUEBA.formatos]);
  es("en las tres monedas", [p.precios.costa.solo, p.precios.europa.solo], [{ mxn: 600000, usd: 34000, eur: 29000 }, { mxn: 1260000, usd: 70000, eur: 60000 }]);
  es("guarda", [await guardar(TARIFAS), (await ajustes()).tarifas], [[200, { ok: true }], TARIFAS]);
  const g = await reserva();
  es("la portada usa los guardados", [g.prueba, g.formatos.solo, g.precios], [false, { horas: 1, musicos: 1 }, {
    costa: { solo: { mxn: 700001, usd: 38000, eur: 33000 }, duo: null, banda: { mxn: 2000000, usd: 109000, eur: 94000 } },
    mexico: { solo: null, duo: null, banda: null },
    europa: { solo: { mxn: 1505000, usd: 82000, eur: 70000 }, duo: null, banda: null },
  }]);
  es("mal: dice cuál y no cambia nada", [await guardar(con((t) => { t.cambio.usd = 0; })), await guardar([]), await guardar("x"), await guardar(false), (await ajustes()).tarifas],
    [...Array(4).fill([422, { error: "datos", campos: ["tarifas"] }]), TARIFAS]);
  es("un error en otro campo tampoco", [(await panel("POST", "ajustes", { correo: "x", tarifas: null })).d.campos, (await ajustes()).tarifas], [["correo"], TARIFAS]);
  env.STRIPE_SECRET_KEY = LLAVE.real;
  es("llave real apagada: sin reservas", await reserva(), null);
  env.DB.filas("INSERT INTO ajustes VALUES ('cobros', 'si')");
  es("llave real encendida: los guardados", [(await reserva()).prueba, (await reserva()).precios.costa.solo.mxn], [false, 700001]);
  es("quitar", [await guardar(null), (await ajustes()).tarifas, await reserva(), await guardar(null)], [[200, { ok: true }], null, null, [200, { ok: true }]]);
  for (const roto of ["{", "null", "[]", JSON.stringify(con((t) => { t.cambio.usd = 1; }))]) {
    env.DB.filas("INSERT INTO ajustes VALUES ('tarifas', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor", roto);
    es(`guardadas que no valen (${roto.slice(0, 5)}): nunca las de prueba con llave real`, [(await ajustes()).tarifas, await reserva(), (await pedir(env, "GET", "/api/estado")).d.abierto], [null, null, true]);
  }
});

await grupo("reserva completa: pagar el 50 %, factura y panel", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const r = await reservar(env);
  const s = paginaDe(r);
  const { p } = S.llamadas.at(-1);
  es("abre el pago", [r.estado, Object.keys(r.d), s.amount_total, s.currency], [200, ["url", "id"], 900000, "mxn"]);
  es("vuelve a su cotización", [p.get("cancel_url"), p.get("success_url"), p.get("customer_email"), p.get("integration_identifier")],
    [`${ORIGEN}/cotizacion/?c=${r.d.id}`, `${ORIGEN}/gracias/?sesion={CHECKOUT_SESSION_ID}`, "ana@ejemplo.com", "vicente-diablo-anticipo"]);
  const c = estadoDe(env, r.d.id);
  es("la fila", [c.origen, c.estado, c.nombre, c.correo, c.telefono, c.fecha, c.hora, c.lugar, c.moneda, c.total, c.anticipo, c.idioma, c.clave, c.sesion === s.id, Boolean(c.aceptado)],
    ["sitio", "pendiente", "Ana López", "ana@ejemplo.com", "+52 (954) 123-4567", FECHA, "20:00", "Mazunte, Oaxaca", "mxn", 1800000, 900000, "es", CLAVE, true, true]);
  es("detalle", c.detalle, "Vicente con banda (4 músicos), 3 horas, en la Costa de Oaxaca.");
  const visto = (await pedir(env, "GET", `/api/cotizacion?c=${r.d.id}`)).d;
  es("el cliente la ve, sin correo ni teléfono", [visto.total, visto.saldo, visto.abierto, visto.ocupada, /telefono|correo|954|ejemplo|clave/.test(JSON.stringify(visto))], [1800000, 900000, true, false, false]);
  const enPanel = (await panel("GET", "datos")).d.cotizaciones[0];
  es("el panel sabe de dónde vino", [enPanel.origen, enPanel.telefono, "clave" in enPanel], ["sitio", "+52 (954) 123-4567", false]);
  // Terminar de pagar desde la dirección de la cotización.
  const s2 = await abrirPago(env, r.d.id, "192.0.2.200");
  es("también se paga desde su cotización", [s.status, s2.status, s2.amount_total], ["expired", "open", 900000]);
  await pagado(env, pagar(s2.id));
  const a = estadoDe(env, r.d.id);
  es("apartada y con factura del saldo", [a.estado, a.factura_vence, S.facturas.get(a.factura).lines.data, S.facturas.get(a.factura).enviada], ["apartada", sumarDias(FECHA, -7), [{ amount: 900000 }], 1]);
  await pagado(env, { ...s2, id: "cs_test_dobleres01", payment_intent: "pi_doble_reserva" });
  es("un pago doble conserva teléfono y origen", env.DB.filas("SELECT telefono, origen, estado, clave FROM cotizaciones WHERE pago = 'pi_doble_reserva'"), [{ telefono: "+52 (954) 123-4567", origen: "sitio", estado: "conflicto", clave: null }]);
  es("la del panel no cambia", ((id) => [estadoDe(env, id).origen, estadoDe(env, id).telefono, estadoDe(env, id).clave])((await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 1) })).d.id), ["panel", "", null]);

  // Otras monedas, idiomas y formatos.
  let n = 10;
  for (const [idioma, extra, detalle] of [
    ["en", { formato: "duo", moneda: "usd", total: 53000 }, "Vicente as a duo (2 musicians), 2 hours, on the coast of Oaxaca."],
    ["nl", { region: "europa", formato: "banda", moneda: "eur", total: 180000 }, "Vicente met band (4 muzikanten), 3 uur, in Europa."],
    ["fr", { region: "mexico", formato: "banda", moneda: "eur", total: 124000 }, "Vicente avec son groupe (4 musiciens), 3 heures, au Mexique."],
    ["xx", { region: "europa", formato: "solo", moneda: "mxn", total: 1260000 }, "Vicente solo, 2 horas, en Europa."],
  ]) {
    const x = await reservar(env, { idioma, ...extra, fecha: sumarDias(FECHA, ++n), clave: undefined, hora: undefined });
    const f = estadoDe(env, x.d.id);
    es(`detalle en ${idioma}`, [f.detalle, f.hora, paginaDe(x).amount_total, paginaDe(x).currency], [detalle, "", extra.total / 2, extra.moneda]);
  }
  const { cotizaciones } = (await panel("GET", "datos")).d;
  es("en el panel, el detalle se lee en español", ["en", "nl", "fr"].map((i) => cotizaciones.find((c) => c.idioma === i).detalle),
    ["Vicente a dúo (2 músicos), 2 horas, en la Costa de Oaxaca.", "Vicente con banda (4 músicos), 3 horas, en Europa.", "Vicente con banda (4 músicos), 3 horas, en México."]);
  es("y el de las cotizaciones del panel no cambia", cotizaciones.find((c) => c.origen === "panel").detalle, COTIZACION.detalle);
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  const impar = await reservar(env, { formato: "solo", total: 700001, fecha: sumarDias(FECHA, 20), clave: undefined });
  es("total impar: anticipo hacia arriba, y una hora en singular", [paginaDe(impar).amount_total, estadoDe(env, impar.d.id).detalle], [350001, "Vicente solo, 1 hora, en la Costa de Oaxaca."]);
});

await grupo("reserva: datos, trampa, precio, fechas y cobros cerrados", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const campos = async (x) => { const r = await reservar(env, x); return r.estado === 422 ? r.d.campos : r.d; };
  S.llamadas = [];
  es("todo mal", (await pedir(env, "POST", "/api/reserva", { datos: {} })).d, { error: "datos", campos: ["region", "formato", "moneda", "fecha", "lugar", "nombre", "correo", "telefono", "acepto"] });
  for (const [x, esperado] of [
    [{ region: "constructor" }, "region"], [{ region: ["costa"] }, "region"], [{ formato: "trio" }, "formato"], [{ moneda: "gbp" }, "moneda"], [{ fecha: "2027-02-30" }, "fecha"], [{ hora: "25:00" }, "hora"],
    [{ lugar: "x" }, "lugar"], [{ nombre: " A " }, "nombre"], [{ correo: "ana@gmail" }, "correo"], [{ acepto: "true" }, "acepto"],
    [{ telefono: "954 123" }, "telefono"], [{ telefono: "" }, "telefono"], [{ telefono: 9541234567 }, "telefono"], [{ telefono: "1234567890123456" }, "telefono"], [{ telefono: `${" -".repeat(15)}9541234567` }, "telefono"],
  ]) es(`rechaza ${JSON.stringify(x)}`, await campos(x), [esperado]);
  es("trampa para robots", [(await reservar(env, { sitio: "http://spam.test" })).d, (await reservar(env, { sitio: "x" })).estado], [{ error: "solicitud" }, 400]);
  for (const total of [1799999, 0, "1800000", undefined, null]) es(`precio distinto (${total})`, await campos({ total }), { error: "precio", total: 1800000, horas: 3, musicos: 4 });
  es("el precio de otra moneda", await campos({ moneda: "usd" }), { error: "precio", total: 100000, horas: 3, musicos: 4 });
  const hoy = hoyMexico();
  es("fechas fuera de rango", [await campos({ fecha: sumarDias(hoy, 14) }), await campos({ fecha: sumarDias(hoy, 541) }), await campos({ fecha: "2020-01-01" })], Array(3).fill({ error: "fecha_fuera" }));
  es("nada de eso llega a Stripe ni crea filas", [S.llamadas.length, filasDe(env).length], [0, 0]);
  es("los dos extremos sí", [(await reservar(env, { fecha: sumarDias(hoy, 15), clave: undefined })).estado, (await reservar(env, { fecha: sumarDias(hoy, 540), clave: undefined })).estado], [200, 200]);

  // El precio cambia con la página abierta.
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  es("precio nuevo", await campos({}), { error: "precio", total: 2000000, horas: 3, musicos: 4 });
  await panel("POST", "ajustes", { tarifas: con((t) => { t.formatos.banda = { horas: 1, musicos: 2 }; }) });
  es("mismo precio, pero menos horas o músicos de los que vio", [await campos({ total: 2000000, horas: 3 }), await campos({ total: 2000000, horas: 1, musicos: 4 }), await campos({ total: 2000000, horas: null })],
    Array(3).fill({ error: "precio", total: 2000000, horas: 1, musicos: 2 }));
  const igual = await reservar(env, { total: 2000000, horas: 1, musicos: 2, fecha: sumarDias(FECHA, 9), clave: undefined });
  es("lo que vio es lo que se guarda", [igual.estado, ((c) => [c.region, c.formato, c.horas, c.musicos])(estadoDe(env, igual.d.id))], [200, ["costa", "banda", 1, 2]]);
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  es("lo que ya no se ofrece", [await campos({ formato: "duo" }), await campos({ region: "mexico" })], [["formato"], ["formato"]]);
  await panel("POST", "ajustes", { tarifas: null });

  // Fecha ocupada, de las tres maneras.
  const dia = (n) => sumarDias(FECHA, n);
  await panel("POST", "bloqueo", { desde: dia(1) });
  await panel("POST", "concierto", { fecha: dia(2), lugar: "Bar", ciudad: "Zipolite" });
  await pagado(env, pagar(paginaDe(await reservar(env, { fecha: dia(3) })).id));
  const antes = [filasDe(env).length, S.sesiones.size];
  es("bloqueada, con concierto o apartada por otra persona", [await campos({ fecha: dia(1) }), await campos({ fecha: dia(2) }), await campos({ fecha: dia(3), clave: "la-clave-de-otra-persona" })], Array(3).fill({ error: "fecha_ocupada" }));
  es("apartada con su propio pago", await campos({ fecha: dia(3) }), { error: "pagada" });
  es("ocupada: ni fila ni página de pago", [filasDe(env).length, S.sesiones.size], antes);
  es("la portada las marca", (await pedir(env, "GET", "/api/estado")).d.ocupadas, [dia(1), dia(2), dia(3)]);
  const delPanel = await panel("POST", "cotizacion", { ...COTIZACION, fecha: dia(2) });
  es("desde el panel sí se cotiza y se paga un día con concierto", [delPanel.estado, (await abrirPago(env, delPanel.d.id, "192.0.2.210")).status], [200, "open"]);
  // Se anuncia un concierto cuando ya había una reserva sin pagar.
  const tarde = await reservar(env, { fecha: dia(4), clave: undefined });
  await panel("POST", "concierto", { fecha: dia(4), lugar: "Bar", ciudad: "Zipolite" });
  es("una reserva del sitio ya no se paga ese día", [(await pedir(env, "GET", `/api/cotizacion?c=${tarde.d.id}`)).d.ocupada,
    (await pedir(env, "POST", "/api/cotizacion", { datos: { c: tarde.d.id, correo: "a@b.mx", acepto: true }, ip: "192.0.2.211" })).d], [true, { error: "fecha_ocupada" }]);

  // Cobros cerrados o sin precios.
  for (const [nombre, llave, cobros, tarifas] of [["sin llave", "", "si", TARIFAS], ["llave real apagada", LLAVE.real, "no", TARIFAS], ["llave real sin tarifas", LLAVE.real, "si", null]]) {
    const otro = entorno({ STRIPE_SECRET_KEY: llave });
    otro.DB.filas("INSERT INTO ajustes VALUES ('cobros', ?)", cobros);
    if (tarifas) otro.DB.filas("INSERT INTO ajustes VALUES ('tarifas', ?)", JSON.stringify(tarifas));
    S.llamadas = [];
    const x = await reservar(otro);
    es(`${nombre}: cerrado`, [x.estado, x.d, S.llamadas.length, filasDe(otro).length, (await pedir(otro, "GET", "/api/estado")).d.reserva], [503, { error: "cerrado" }, 0, 0, null]);
  }
  const real = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
  real.DB.filas("INSERT INTO ajustes VALUES ('cobros', 'si'), ('tarifas', ?)", JSON.stringify(TARIFAS));
  es("llave real con precios: el de prueba no pasa y el guardado sí", [(await reservar(real)).d, paginaDe(await reservar(real, { total: 2000000 })).amount_total], [{ error: "precio", total: 2000000, horas: 3, musicos: 4 }, 1000000]);
  env.DB.falla = () => true;
  es("sin base", (await reservar(env)).d, { error: "cerrado" });
});

await grupo("reserva: la clave repetida es un solo intento", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  /** Lo que nunca puede pasar: más de una página abierta, o una que cobre algo distinto a lo guardado. */
  const sana = (id) => { const c = estadoDe(env, id); const [s, ...mas] = abiertas().filter((x) => x.metadata.cotizacion === id); return [mas.length, s?.id === c.sesion, s?.amount_total === c.anticipo, s?.currency === c.moneda, s?.metadata.fecha === c.fecha]; };
  const SANA = [0, true, true, true, true];

  alMismoTiempo(3);
  const doble = await Promise.all([reservar(env), reservar(env), reservar(env)]);
  es("doble clic simultáneo: una fila y una página de pago", [doble.map((r) => r.estado), new Set(doble.map((r) => r.d.id)).size, new Set(doble.map((r) => r.d.url)).size, filasDe(env).length, abiertas().length], [[200, 200, 200], 1, 1, 1, 1]);
  const { id, url } = doble[0].d;
  es("un segundo clic tardío no cierra la página del primero", [(await reservar(env)).d, sana(id)], [{ url, id }, SANA]);
  env.DB.filas("UPDATE cotizaciones SET aceptado = ?", new Date(Date.now() - 15 * 60_000).toISOString());
  const nueva = await reservar(env);
  es("si le queda poco tiempo se abre otra", [nueva.d.id === id, nueva.d.url !== url, sana(id)], [true, true, SANA]);

  // Vuelve y corrige.
  const otroDia = sumarDias(FECHA, 1);
  const corregida = await reservar(env, { fecha: otroDia, formato: "solo", moneda: "usd", total: 34000, nombre: "Ana L.", telefono: "9541234567", idioma: "en" });
  const c = estadoDe(env, id);
  es("volver y corregir cambia la misma fila", [corregida.d.id === id, filasDe(env).length, c.fecha, c.total, c.anticipo, c.moneda, c.nombre, c.telefono, c.idioma, c.detalle, sana(id)],
    [true, 1, otroDia, 34000, 17000, "usd", "Ana L.", "9541234567", "en", "Vicente solo, 2 hours, on the coast of Oaxaca.", SANA]);
  es("otra clave es otra reserva", [(await reservar(env, { clave: "otro-intento-distinto" })).d.id !== id, filasDe(env).length], [true, 2]);
  es("sin clave, o con una que no vale, también", [(await reservar(env, { clave: undefined })).estado, (await reservar(env, { clave: "corta" })).estado, (await reservar(env, { clave: { a: 1 } })).estado, filasDe(env).length], [200, 200, 200, 5]);
  env.DB.filas("DELETE FROM cotizaciones WHERE id <> ?", id);

  // Pagó, el aviso no ha llegado, y vuelve a pulsar con otro día: se aparta el que pagó.
  pagar(paginaDe(corregida).id);
  es("ya pagada: se dice y no cambia", [(await reservar(env, { fecha: sumarDias(FECHA, 2) })).d, estadoDe(env, id).estado, estadoDe(env, id).fecha, estadoDe(env, id).total, filasDe(env).length], [{ error: "pagada" }, "apartada", otroDia, 34000, 1]);
  es("el mismo día ya es suyo: se le dice que ya pagó", (await reservar(env, { fecha: otroDia })).d, { error: "pagada" });
  const tercera = await reservar(env, { fecha: sumarDias(FECHA, 2) });
  es("ya no está pendiente: con la misma clave nace otra", [tercera.estado, tercera.d.id !== id, estadoDe(env, id).estado, filasDe(env).length], [200, true, "apartada", 2]);
  await panel("POST", "cancelar", { id: tercera.d.id });
  const cuarta = await reservar(env, { fecha: sumarDias(FECHA, 2) });
  es("cancelada en el panel: nace otra", [cuarta.estado, cuarta.d.id !== tercera.d.id, estadoDe(env, tercera.d.id).estado, sana(cuarta.d.id)], [200, true, "cancelada", SANA]);

  // La reserva cambia mientras Stripe abre la página de la versión anterior: la primera solicitud espera a que
  // la segunda cambie la fila, y la segunda a que la primera termine.
  const clave = "carrera-entre-pestanas";
  let cambiada, terminada, segunda;
  const cambio = new Promise((r) => { cambiada = r; });
  const fin = new Promise((r) => { terminada = r; });
  S.pausa = (l) => {
    if (l.ruta !== "/v1/checkout/sessions") return null;
    if (segunda) { cambiada(); return fin; }
    segunda = reservar(env, { clave, fecha: sumarDias(FECHA, 5), formato: "solo", total: 600000 });
    return cambio;
  };
  const primera = await reservar(env, { clave, fecha: sumarDias(FECHA, 4) });
  terminada();
  const { d: d2 } = await segunda;
  S.pausa = null;
  es("nunca queda una página que cobre lo anterior", [primera.d, estadoDe(env, d2.id).total, sana(d2.id)], [{ error: "estado" }, 600000, SANA]);
  // Al revés: la segunda cambia la reserva y termina antes. La primera no recibe una página con otro día y otro importe.
  let otra;
  S.pausa = async (l) => {
    if (otra || l.metodo !== "POST" || l.ruta !== "/v1/checkout/sessions") return;
    otra = reservar(env, { clave: "carrera-al-reves", fecha: sumarDias(FECHA, 8) });
    await otra;
  };
  const perdedora = await reservar(env, { clave: "carrera-al-reves", fecha: sumarDias(FECHA, 7), formato: "solo", total: 600000 });
  const { d: d3 } = await otra;
  S.pausa = null;
  es("quien pierde no recibe la página de la otra", [perdedora.d, estadoDe(env, d3.id).total, sana(d3.id)], [{ error: "estado" }, 1800000, SANA]);
  env.DB.filas("DELETE FROM cotizaciones WHERE estado = 'pendiente'");
  for (let i = 0; i < 25; i++) {
    const k = `revuelto-numero-${i}`;
    const pedidos = [[600000, "solo"], [950000, "duo"], [1800000, "banda"], [600000, "solo"]].map(async ([total, formato], j) => {
      for (let e = 0; e < (i * (j + 3)) % 11; e++) await new Promise((r) => setImmediate(r));
      return reservar(env, { clave: k, total, formato, fecha: sumarDias(FECHA, 30 + ((i + j) % 3)) });
    });
    const r = await Promise.all(pedidos);
    const [fila, ...mas] = env.DB.filas("SELECT id FROM cotizaciones WHERE clave = ?", k);
    if (mas.length || !r.some((x) => x.estado === 200) || r.some((x) => x.estado >= 500) || JSON.stringify(sana(fila.id)) !== JSON.stringify(SANA)) es(`revuelto ${i}`, [mas.length, r.map((x) => x.estado), sana(fila.id)], "una fila sana");
  }

  // Stripe falla o rechaza el correo: queda la fila con el teléfono, y reintentar la retoma.
  const k = "stripe-fallo-una-vez";
  const fecha = sumarDias(FECHA, 6);
  S.falla = (l) => l.metodo === "POST";
  es("Stripe caído", [(await reservar(env, { clave: k, fecha })).d, env.DB.filas("SELECT estado, telefono, sesion FROM cotizaciones WHERE clave = ?", k)], [{ error: "pago" }, [{ estado: "pendiente", telefono: "+52 (954) 123-4567", sesion: null }]]);
  S.falla = null;
  S.correoMalo = "josé@gmail.com";
  es("correo que Stripe no acepta", (await reservar(env, { clave: k, fecha, correo: "José@gmail.com" })).d, { error: "datos", campos: ["correo"] });
  const bien2 = await reservar(env, { clave: k, fecha });
  es("reintentar retoma la fila", [bien2.estado, env.DB.filas("SELECT id, correo FROM cotizaciones WHERE clave = ?", k), sana(bien2.d.id)], [200, [{ id: bien2.d.id, correo: "ana@ejemplo.com" }], SANA]);
});

await grupo("dos personas reservan el mismo día", async () => {
  const env = entorno();
  const [a, b] = await Promise.all([reservar(env, { clave: "persona-a-reserva" }), reservar(env, { clave: "persona-b-reserva", nombre: "Beto" })]);
  const [sa, sb] = [paginaDe(a), paginaDe(b)];
  await pagado(env, pagar(sa.id));
  es("la primera que paga la aparta y la otra página se cierra", [estadoDe(env, a.d.id).estado, estadoDe(env, b.d.id).estado, sb.status], ["apartada", "pendiente", "expired"]);
  es("la segunda se entera", (await reservar(env, { clave: "persona-b-reserva", nombre: "Beto" })).d, { error: "fecha_ocupada" });
});

await grupo("migración sobre una base con datos", async () => {
  const [primera, ...resto] = TABLAS;
  const env = entorno({ DB: new D1([primera]) });
  const alta = (id, fecha, estado, extra = {}) => env.DB.filas(
    "INSERT INTO cotizaciones (id, creado, nombre, correo, fecha, lugar, detalle, moneda, total, anticipo, estado, sesion, pago) VALUES (?, ?, 'Ana', 'ana@ejemplo.com', ?, 'Mazunte', 'Dos horas', 'mxn', 1000000, 500000, ?, ?, ?)",
    id, haceDias(5), fecha, estado, extra.sesion ?? null, extra.pago ?? null);
  const [p, q] = ["p".repeat(22), "q".repeat(22)];
  alta(p, FECHA, "pendiente"); alta(q, sumarDias(FECHA, 1), "apartada", { sesion: "cs_test_vieja00001", pago: "pi_vieja" }); alta("r".repeat(22), sumarDias(FECHA, 1), "pendiente");
  const antes = filasDe(env);
  resto.forEach((f) => env.DB.migrar(f));
  es("conserva todo y completa lo nuevo", filasDe(env), antes.map((f) => ({ ...f, telefono: "", origen: "panel", clave: null, region: "", formato: "", horas: 0, musicos: 0 })));
  const panel = await panelDe(env);
  es("el panel las muestra", (await panel("GET", "datos")).d.cotizaciones.map((c) => [c.origen, c.telefono]), Array(3).fill(["panel", ""]));
  await pagado(env, pagar((await abrirPago(env, p)).id));
  es("y se siguen pagando", estadoDe(env, p).estado, "apartada");
  es("y se reserva", (await reservar(env, { fecha: sumarDias(FECHA, 2) })).estado, 200);
  let unico = "";
  try { env.DB.filas("INSERT INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, clave) VALUES ('x', '', '', '', '', '', '', 1, 1, ?)", CLAVE); } catch (e) { unico = e.message; }
  es("una clave, una sola pendiente", /UNIQUE/.test(unico));
});

await grupo("panel: muchas reservas sin pagar no esconden un contrato", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const { id } = (await panel("POST", "cotizacion", COTIZACION)).d;
  await pagado(env, pagar((await abrirPago(env, id)).id));
  env.DB.filas("UPDATE cotizaciones SET creado = ?", haceDias(300));
  env.DB.filas(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 320)
    INSERT INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, origen) SELECT 'sitio-' || i, ?1, 'X', ?2, 'X', 'X', 'mxn', 2000, 1000, 'sitio' FROM n`, haceDias(3), sumarDias(FECHA, 200));
  const lista = (await panel("GET", "datos")).d.cotizaciones;
  es("sigue en la lista, en su lugar por fecha", [lista.length, lista.findIndex((c) => c.id === id)], [51, 50]);
  // Tampoco una cotización del panel sin pagar, aunque además haya muchas viejas o canceladas.
  const mia = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 1) })).d.id;
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(299), mia);
  env.DB.filas(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 260)
    INSERT INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, estado) SELECT 'vieja-' || i, ?1, 'X', ?2, 'X', 'X', 'mxn', 2000, 1000, 'cancelada' FROM n`, haceDias(200), sumarDias(FECHA, 200));
  const todas = (await panel("GET", "datos")).d.cotizaciones;
  es("lo que sigue en pie cabe siempre", [todas.length, [id, mia].every((x) => todas.some((c) => c.id === x)), todas.filter((c) => c.origen === "sitio").length], [300, true, 50]);
});

await grupo("reserva sin pagar: terminarla después sigue las reglas de hoy", async () => {
  const real = async (tarifas) => {
    const env = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
    env.DB.filas("INSERT INTO ajustes VALUES ('cobros', 'si')");
    const panel = await panelDe(env);
    if (tarifas) await panel("POST", "ajustes", { tarifas });
    return [env, panel];
  };
  let n = 0;
  const pagar1 = (env, c) => pedir(env, "POST", "/api/cotizacion", { datos: { c, correo: "a@b.mx", acepto: true }, ip: `192.0.3.${++n}` });
  const ver = async (env, c) => { const { d } = await pedir(env, "GET", `/api/cotizacion?c=${c}`); return [d.abierto, d.caducada, d.estado]; };

  // La misma base trabajó antes con llave de prueba.
  const prueba = entorno();
  const p = await reservar(prueba);
  es("con llave de prueba se termina", [await ver(prueba, p.d.id), (await pagar1(prueba, p.d.id)).estado], [[true, false, "pendiente"], 200]);
  prueba.STRIPE_SECRET_KEY = LLAVE.real;
  prueba.DB.filas("INSERT INTO ajustes VALUES ('cobros', 'si')");
  es("un precio de prueba no se cobra con llave real", [await ver(prueba, p.d.id), (await pagar1(prueba, p.d.id)).d, abiertas().length], [[false, false, "pendiente"], { error: "cerrado" }, 0]);
  prueba.DB.filas("INSERT INTO ajustes VALUES ('tarifas', ?)", JSON.stringify(TARIFAS));
  es("ni cuando ya hay precios guardados", [await ver(prueba, p.d.id), (await pagar1(prueba, p.d.id)).d], [[false, true, "pendiente"], { error: "precio" }]);

  // Vicente cambia o quita los precios.
  const [env, panel] = await real(TARIFAS);
  const poner = (tarifas) => panel("POST", "ajustes", { tarifas });
  const r = await reservar(env, { total: 2000000 });
  const enPanel = async (id) => (await panel("GET", "datos")).d.cotizaciones.find((c) => c.id === id).caducada;
  es("mientras vale, se termina", [await ver(env, r.d.id), (await pagar1(env, r.d.id)).estado, await enPanel(r.d.id)], [[true, false, "pendiente"], 200, false]);
  await poner(con((t) => { t.precios.costa.banda = 5000000; }));
  es("subió el precio: no se paga el anterior y su página se cierra", [await ver(env, r.d.id), (await pagar1(env, r.d.id)).d, abiertas().length, await enPanel(r.d.id)], [[false, true, "pendiente"], { error: "precio" }, 0, true]);
  await poner(con((t) => { t.formatos.banda.horas = 1; }));
  es("mismo precio por menos horas", (await pagar1(env, r.d.id)).d, { error: "precio" });
  await poner(con((t) => { t.precios.costa.banda = null; }));
  es("ya no se ofrece", (await pagar1(env, r.d.id)).d, { error: "precio" });
  await poner(null);
  es("sin precios: cerrado", [await ver(env, r.d.id), (await pagar1(env, r.d.id)).d, await enPanel(r.d.id)], [[false, false, "pendiente"], { error: "cerrado" }, true]);
  await poner(TARIFAS);
  es("vuelve el mismo precio", [await ver(env, r.d.id), (await pagar1(env, r.d.id)).estado], [[true, false, "pendiente"], 200]);

  // Los días mínimos.
  const mover = (dias) => env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoyMexico(), dias), r.d.id);
  mover(14);
  es("a 14 días ya no", [await ver(env, r.d.id), (await pagar1(env, r.d.id)).d], [[false, true, "pendiente"], { error: "fecha_fuera" }]);
  mover(15);
  es("a 15 sí", (await pagar1(env, r.d.id)).estado, 200);

  // Ya pagó y el aviso de Stripe no ha llegado: se le dice, aunque el precio haya cambiado.
  pagar(estadoDe(env, r.d.id).sesion);
  const r2 = await reservar(env, { total: 2000000, clave: "la-que-ve-su-enlace" });
  pagar(paginaDe(r2).id);
  await poner(null);
  es("pagada: se confirma al volver a pulsar", [(await pagar1(env, r.d.id)).d, estadoDe(env, r.d.id).estado], [{ error: "pagada" }, "apartada"]);
  es("pagada: se confirma al abrir su enlace", (await ver(env, r2.d.id))[2], "apartada");

  // En las cotizaciones del panel decide Vicente.
  const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(hoyMexico(), 3) })).d;
  es("la del panel no depende de los precios ni de los 15 días", [await ver(env, id), (await pagar1(env, id)).estado, await enPanel(id)], [[true, false, "pendiente"], 200, false]);
});

await grupo("un concierto cierra las páginas de pago del sitio, no las del panel", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const show = (dias) => ({ fecha: sumarDias(FECHA, dias), lugar: "Bar", ciudad: "Zipolite" });
  const s = paginaDe(await reservar(env));
  const otroDia = paginaDe(await reservar(env, { fecha: sumarDias(FECHA, 1), clave: undefined }));
  const mia = await abrirPago(env, (await panel("POST", "cotizacion", COTIZACION)).d.id, "192.0.2.220");
  await panel("POST", "concierto", show(0));
  es("solo la del sitio de ese día", [s.status, otroDia.status, mia.status], ["expired", "open", "open"]);
  // Se anuncia justo mientras Stripe abre la página.
  const anunciar = (dias) => { S.falla = (l) => { if (l.metodo === "POST" && l.ruta === "/v1/checkout/sessions") env.DB.filas("INSERT INTO conciertos (id, fecha, lugar, ciudad) VALUES (?, ?, 'Bar', 'Zipolite')", `c${dias}`, sumarDias(FECHA, dias)); return false; }; };
  const antes = abiertas().length;
  anunciar(2);
  es("se anuncia al abrir el pago", [(await reservar(env, { fecha: sumarDias(FECHA, 2), clave: undefined })).d, abiertas().length], [{ error: "fecha_ocupada" }, antes]);
  S.falla = null;
  const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 3) })).d;
  anunciar(3);
  es("la del panel sí se abre", (await abrirPago(env, id, "192.0.2.221")).status, "open");
  S.falla = null;
});

await grupo("reserva: un abuso desde muchas redes tiene tope", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const mia = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 1) })).d.id;
  const primera = await reservar(env);
  const intentos = [];
  for (let i = 0; i < 60; i++) intentos.push(await reservar(env, { clave: undefined }));
  es("35 sin pagar a la vez; las demás esperan", [intentos.filter((r) => r.estado === 200).length, intentos.at(-1).estado, intentos.at(-1).d, abiertas().length, filasDe(env).length], [34, 429, { error: "lleno" }, 35, 36]);
  es("quien ya tenía la suya la puede retomar", (await reservar(env, { nombre: "Ana L." })).d.id, primera.d.id);
  es("la cotización del panel se sigue viendo y se paga", [(await panel("GET", "datos")).d.cotizaciones.some((c) => c.id === mia), (await abrirPago(env, mia, "192.0.2.230")).status], [true, "open"]);
  // Una de las 35 paga: ninguna otra puede cobrar ese día.
  await pagado(env, pagar(estadoDe(env, primera.d.id).sesion));
  es("se cierran todas las de ese día", [estadoDe(env, primera.d.id).estado, abiertas().map((s) => s.metadata.cotizacion)], ["apartada", [mia]]);
  const vistas = S.llamadas.length;
  await panel("POST", "bloqueo", { desde: FECHA });
  es("en una sola llamada cada una: Cloudflare permite 50", [S.llamadas.length - vistas, S.llamadas.slice(vistas).every((l) => l.ruta.endsWith("/expire"))], [34, true]);

  // Pasado el rato se puede reservar otra vez, y lo que nadie pagó y ya pasó se borra.
  env.DB.filas("UPDATE cotizaciones SET creado = ?1, aceptado = ?1 WHERE origen = 'sitio'", new Date(Date.now() - 41 * 60_000).toISOString());
  const ayer = sumarDias(hoyMexico(), -1);
  const [a, b, c] = env.DB.filas("SELECT id FROM cotizaciones WHERE origen = 'sitio' AND estado = 'pendiente' LIMIT 3").map((f) => f.id);
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id IN (?, ?, ?, ?)", ayer, a, b, primera.d.id, mia);
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", b);
  es("al rato se puede", (await reservar(env, { fecha: sumarDias(FECHA, 2), clave: undefined })).estado, 200);
  es("solo se borra la del sitio que nadie pagó y ya pasó", [a, b, c, primera.d.id, mia].map((id) => Boolean(estadoDe(env, id))), [false, true, true, true, true]);
});

/* ---------- pantalla del panel ---------- */
/** Lo mínimo de un navegador para usar el panel sin abrir uno: árbol, selectores sencillos y eventos. */
class Nodo {
  constructor(tag = "div") { Object.assign(this, { tag, atributos: {}, hijos: [], oidos: {}, padre: null, hidden: false, value: "" }); }
  setAttribute(k, v) { this.atributos[k] = String(v); if (k === "hidden") this.hidden = true; }
  getAttribute(k) { return this.atributos[k] ?? null; }
  removeAttribute(k) { delete this.atributos[k]; }
  get id() { return this.atributos.id || ""; }
  get dataset() { return { foco: this.atributos["data-foco"] }; }
  get classList() { return { add() {}, remove() {} }; }
  get elements() { return new Proxy({}, { get: (_, k) => this.todos().find((n) => n.atributos.name === k) }); }
  get textContent() { return this.hijos.map((x) => (x instanceof Nodo ? x.textContent : x)).join(""); }
  set textContent(x) { this.replaceChildren(x); }
  append(...n) { for (const x of n) { if (x instanceof Nodo) x.padre = this; this.hijos.push(x instanceof Nodo ? x : String(x)); } }
  prepend(...n) { const antes = this.hijos; this.hijos = []; this.append(...n, ...antes); }
  replaceChildren(...n) { this.hijos = []; this.append(...n); }
  replaceWith(n) { n.padre = this.padre; this.padre.hijos[this.padre.hijos.indexOf(this)] = n; }
  remove() { this.padre.hijos = this.padre.hijos.filter((x) => x !== this); }
  todos() { return this.hijos.filter((x) => x instanceof Nodo).flatMap((x) => [x, ...x.todos()]); }
  contains(n) { return n === this || this.todos().includes(n); }
  es(parte) {
    return [...parte.matchAll(/([#.]?)([\w-]+)|\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)].every(([, tipo, nombre, k, v]) =>
      (k ? k in this.atributos && (v === undefined || this.atributos[k] === v)
        : tipo === "#" ? this.id === nombre : tipo === "." ? (this.atributos.class || "").split(" ").includes(nombre) : this.tag === nombre));
  }
  querySelectorAll(selector) {
    return this.todos().filter((n) => selector.split(",").some((s) => {
      const partes = s.trim().split(/\s+/);
      if (!n.es(partes.pop())) return false;
      for (let x = n.padre; x && partes.length; x = x.padre) if (x.es(partes.at(-1))) partes.pop();
      return !partes.length;
    }));
  }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  addEventListener(t, f) { (this.oidos[t] ||= []).push(f); }
  emitir(type) {
    this[`on${type}`]?.();
    for (let x = this; x; x = x.padre) for (const f of x.oidos[type] || []) f({ type, target: this, currentTarget: x, preventDefault() {} });
  }
  focus() {} scrollIntoView() {} showModal() { this.abierto = true; } close() { this.abierto = false; this.onclose?.(); }
}
const PANEL_JS = ["const window = globalThis;", ...["preguntas", "panel"].map((f) => readFileSync(join(RAIZ, `sitio/assets/js/${f}.js`), "utf8"))].join("\n"); // el mismo orden que en la página
/** Abre un apartado del panel con los datos de la API. */
async function pantalla(env, panel, hash) {
  const documento = new Nodo("document");
  for (const id of ["contenido", "menu", "voz", "confirmar", "confirmar-titulo", "confirmar-texto", "confirmar-si", "confirmar-no"]) { const n = new Nodo(); n.setAttribute("id", id); documento.append(n); }
  Object.assign(documento, { createElement: (t) => new Nodo(t), getElementById: (id) => documento.querySelector(`#${id}`), body: new Nodo("body"), activeElement: null });
  let pendientes = 0;
  const red = { corta: null, lecturas: 0 }; // «GET» o «escribir»: esa solicitud sí llega al servidor, pero su respuesta se pierde
  const buscar = async (ruta, { method, body }) => {
    pendientes++; red.lecturas += method === "GET" ? 1 : 0;
    try {
      const r = await pedir(env, method, ruta, { datos: body && JSON.parse(body), cookie: panel.cookie });
      if (red.corta === (method === "GET" ? "GET" : "escribir")) throw new TypeError("Failed to fetch"); 
      return { ok: r.estado < 400, status: r.estado, json: async () => r.d };
    } finally { pendientes--; }
  };
  const calma = async () => { for (let quieto = 0; quieto < 10; quieto = pendientes ? 0 : quieto + 1) await new Promise((r) => setImmediate(r)); };
  new Function("document", "location", "history", "fetch", "addEventListener", "scrollTo", "scrollY", "CSS", PANEL_JS)(
    documento, { hash, pathname: "/panel/", origin: ORIGEN }, { replaceState() {} }, buscar, () => {}, () => {}, 0, { escape: (x) => x });
  await calma();
  const $ = (s) => documento.querySelector(s);
  return {
    $, red, texto: (s) => $(s)?.hidden === false ? $(s).textContent : null,
    escribir(campos) { for (const [id, v] of Object.entries(campos)) { $(`#${id}`).value = v; $(`#${id}`).emitir("input"); } },
    async tocar(s, tipo = "click") { $(s).emitir(tipo); await calma(); },
    async volver() { documento.emitir("visibilitychange"); await calma(); },
    /** Toca algo que pide confirmar y contesta; devuelve lo que se le advirtió. */
    async confirmar(s, tipo = "click", si = true) {
      await this.tocar(s, tipo);
      if (!$("#confirmar").abierto) throw new Error(`${s} no pidió confirmar`);
      const texto = `${$("#confirmar-titulo").textContent} ${$("#confirmar-texto").textContent}`;
      await this.tocar(si ? "#confirmar-si" : "#confirmar-no");
      return texto;
    },
  };
}

await grupo("pantalla del panel: cuestionario", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const token = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
  const contesta = (cambios) => pedir(env, "PUT", "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${token}` }, datos: { cambios, terminado: true } });
  await contesta({ formatos: { ops: ["Solo"] }, precio_costa: { Solo: "6000", Banda: "9000", mas: "2" }, trato: { ok: false, dato: ["Lo que se le mostró."], texto: "La mitad me parece mucho" } });
  const avisa = async () => (await pantalla(env, panel, "#hoy")).$("#contenido").textContent.includes("Vicente no ha dicho que sí al trato");
  es("avisa que no aceptó el trato", await avisa(), true);
  const leido = (await pantalla(env, panel, "#ajustes")).$("#contenido").textContent;
  es("sus respuestas, con lo que se le mostró y sin precios de lo que no ofrece",
    ["Solo: 6000 pesos", "¿Cuántas horas tocas por ese precio? 2", "Lo que se le mostró.", "La mitad me parece mucho", "9000"].map((t) => leido.includes(t)), [true, true, true, true, false]);
  await contesta({ trato: { ok: true, dato: ["Lo que se le mostró."] } });
  es("al aceptarlo deja de avisar", await avisa(), false);
});

await grupo("pantalla del panel: reservas del sitio", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (n) => sumarDias(FECHA, n);
  const ficha = (p, id) => { const n = p.$(`#c-${id}`), a = n.querySelector(".acciones a"), u = new URL(a.atributos.href, ORIGEN); return [n.querySelector(".como").textContent, a.textContent, u.host === "wa.me" ? u.pathname : u.hash]; };
  const mensaje = (p, id) => new URL(p.$(`#c-${id} .acciones a`).atributos.href).searchParams.get("text");

  // Ana reserva dos veces el mismo día y paga una; Beto se quedó sin el día.
  const [ana1, beto, ana2] = [await reservar(env, { clave: undefined }), await reservar(env, { clave: undefined, nombre: "Beto", correo: "beto@ejemplo.com", telefono: "9540000000" }), await reservar(env, { clave: undefined, correo: "otro@ejemplo.com", telefono: "954 123 4567" })];
  await pagado(env, pagar(paginaDe(ana2).id));
  // Tom: 10 dígitos, en inglés y en dólares. Sanne: con clave de país.
  const tom = await reservar(env, { clave: undefined, fecha: dia(1), idioma: "en", moneda: "usd", total: 100000, nombre: "Tom", telefono: "(212) 555-0142" });
  const sanne = await reservar(env, { clave: undefined, fecha: dia(2), idioma: "nl", region: "europa", moneda: "eur", total: 180000, nombre: "Sanne", telefono: "+31 6 12345678" });
  const eva = await reservar(env, { clave: undefined, fecha: dia(3), nombre: "Eva", telefono: "9541112233" });
  let p = await pantalla(env, panel, "#contratos");
  es("quien ya pagó con otra reserva no recibe «busquemos otra fecha»", ficha(p, ana1.d.id), ["Desde el sitio · sin pagarYa apartó esta fecha con otra reserva", "Ver la que pagó", `#contratos/${ana2.d.id}`]);
  es("a otra persona sí se le ofrece otra", ficha(p, beto.d.id), ["Desde el sitio · sin pagarEsa fecha ya no está libre", "Ofrecerle otra fecha por WhatsApp", "/529540000000"]);
  const avisa = (id) => p.$(`#c-${id}`).textContent.includes("no trae la clave de país");
  es("avisa si la clave de México puede no ser la suya", [ficha(p, tom.d.id)[2], avisa(tom.d.id), ficha(p, sanne.d.id)[2], avisa(sanne.d.id), ficha(p, eva.d.id)[2], avisa(eva.d.id)], ["/522125550142", true, "/31612345678", false, "/529541112233", false]);
  es("qué incluye, en español", [...p.$(`#c-${sanne.d.id}`).querySelectorAll("dd")].map((x) => x.textContent).includes("Vicente con banda (4 músicos), 3 horas, en Europa."));
  es("su enlace sirve", mensaje(p, eva.d.id).endsWith(`/cotizacion/?c=${eva.d.id}`));
  p = await pantalla(env, panel, "#hoy");
  es("también en Por atender", [p.$("#b-atencion").textContent.match(/no trae la clave de país/g)?.length, /dos compromisos/.test(p.$("#b-atencion").textContent)], [1, false]);

  // Cambian los precios y se anuncia una presentación el día que Ana pagó.
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  await panel("POST", "concierto", { fecha: FECHA, lugar: "Casa Babylon", ciudad: "Mazunte" });
  p = await pantalla(env, panel, "#contratos");
  es("con el precio cambiado no se le manda un enlace que ya no sirve", [ficha(p, eva.d.id)[1], mensaje(p, eva.d.id).includes("/cotizacion/"), p.$(`#c-${eva.d.id}`).textContent.includes("Su enlace ya no sirve para pagar")], ["Escribirle por WhatsApp", false, true]);
  p = await pantalla(env, panel, "#hoy");
  es("presentación y contrato del sitio el mismo día", /dos compromisos\..*Ana López apartó ese día en el sitio y también anuncias Casa Babylon/.test(p.$("#b-atencion").textContent));
});

await grupo("pantalla del panel: precios y cantidades", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
  const panel = await panelDe(env);
  const p = await pantalla(env, panel, "#ajustes");
  const guardar = async (cambio) => { p.escribir({ "horas-solo": "2", "musicos-solo": "1", "costa-solo": "6000", "cambio-usd": cambio, "cambio-eur": "21" }); await p.tocar("#b-tarifas form", "submit"); return [p.texto("#cambio-usd-falla"), p.texto("#b-tarifas .resultado")]; };
  const guardado = async () => (await panel("GET", "datos")).d.ajustes.tarifas?.cambio.usd;
  const LISTO = "Precios guardados. Falta encender los cobros para que la gente reserve en el sitio.";
  for (const [escrito, centavos] of [["18.4523", 1845], ["18,45", 1845], ["$ 18.5", 1850], ["19", 1900]]) es(`cambio «${escrito}»`, [await guardar(escrito), await guardado()], [[null, LISTO], centavos]);
  es("no se entiende: dice cómo escribirlo y quita el aviso anterior", await guardar("18.4.5"), ["Escribe solo la cantidad, por ejemplo 18.45.", null]);
  es("fuera de rango: dice el rango", [await guardar("1845"), await guardar("4.99"), await guardado()], [["Va de 5 a 100 pesos.", null], ["Va de 5 a 100 pesos.", null], 1900]);
  await guardar("18.45");
  await p.tocar("#b-cobros button");
  es("al encender los cobros ya no dice que falta encenderlos", [/^Cobros encendidos/.test(p.texto("#b-cobros .resultado")), p.texto("#b-tarifas .resultado"), p.texto("#precios-como").startsWith("Con estos precios la gente reserva")], [true, null, true]);
  await p.tocar("#b-cantidades form", "submit");
  es("propinas guardadas", p.texto("#b-cantidades .resultado"), "Guardado. El sitio ya sugiere estas cantidades.");
  p.escribir({ usd0: "1" });
  await p.tocar("#b-cantidades form", "submit");
  es("propina mal: queda solo el error", [p.texto("#usd-falla"), p.texto("#b-cantidades .resultado")], ["Cada cantidad va de US$3 a US$500.", null]);
});

await grupo("reserva: solo desde el sitio, y una conexión no agota el cupo de todos", async () => {
  const env = entorno();
  es("desde otro sitio, sin origen o como formulario", [await reservar(env, {}, { origen: "https://malo.test" }), await reservar(env, {}, { origen: null }), await reservar(env, {}, { cabeceras: { "Content-Type": "text/plain" } })].map((r) => [r.estado, r.d.error]),
    [[403, "origen"], [403, "origen"], [415, "tipo"]]);
  es("nada se guardó", [filasDe(env).length, S.sesiones.size], [0, 0]);
  const estados = [];
  for (let i = 1; i <= 7; i++) estados.push((await reservar(env, { clave: undefined }, { ip: `2001:db8:5:${i}::1` })).estado);
  es("siete bloques de la misma conexión cuentan como una", estados, [...Array(6).fill(200), 429]);
  es("otra conexión sigue", (await reservar(env, { clave: undefined }, { ip: "2001:db8:6::1" })).estado, 200);
});

await grupo("lo que nadie pagó se borra a los 30 días", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const nueva = async () => (await reservar(env, { clave: undefined })).d.id;
  const dejar = (id, creado, { aceptado = creado, estado = "pendiente", pago = null } = {}) => env.DB.filas("UPDATE cotizaciones SET creado = ?, aceptado = ?, estado = ?, pago = ? WHERE id = ?", creado, aceptado, estado, pago, id);
  // Primero todas y luego su antigüedad: cada reserva nueva también hace limpieza.
  const [vieja, cancelada, reciente, reintento, pagadaYcancelada] = [await nueva(), await nueva(), await nueva(), await nueva(), await nueva()];
  dejar(vieja, haceDias(31)); dejar(cancelada, haceDias(31), { estado: "cancelada" }); dejar(reciente, haceDias(29));
  dejar(reintento, haceDias(40), { aceptado: haceDias(1) }); dejar(pagadaYcancelada, haceDias(90), { estado: "cancelada", pago: "pi_x" });
  const { id: mia } = (await panel("POST", "cotizacion", COTIZACION)).d;
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(90), mia);
  await panel("GET", "datos");
  es("al abrir el panel se van la pendiente y la cancelada; lo pagado, lo reciente y lo del panel se quedan",
    [vieja, cancelada, reciente, reintento, pagadaYcancelada, mia].map((id) => Boolean(estadoDe(env, id))), [false, false, true, true, true, true]);
  const otra = await nueva();
  dejar(otra, haceDias(31));
  await nueva();
  es("también cuando alguien reserva", Boolean(estadoDe(env, otra)), false);
  const ultima = await nueva();
  dejar(ultima, haceDias(31));
  await pedir(env, "GET", "/api/estado");
  es("y con cualquier visita al sitio", Boolean(estadoDe(env, ultima)), false);
});

await grupo("panel: borrar los datos de una persona", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const olvidar = async (x) => { const r = await panel("POST", "olvidar", x); return r.estado === 200 ? 200 : [r.estado, r.d.error]; };
  // Una propina con mensaje.
  const { d } = await pedir(env, "POST", "/api/propina", { datos: { importe: 10000, moneda: "mxn" } });
  const id = d.url.split("/").pop();
  pagar(id);
  await pedir(env, "POST", "/api/mensaje", { datos: { sesion: id, nombre: "Leo", mensaje: "Hola" } });
  es("propina: se borra una vez y la cantidad se queda", [await olvidar({ propina: id }), await olvidar({ propina: id }).then(() => env.DB.filas("SELECT nombre, mensaje, importe FROM propinas"))], [200, [{ nombre: "Datos borrados", mensaje: "", importe: 10000 }]]);
  es("ya no admite otro mensaje", [(await pedir(env, "POST", "/api/mensaje", { datos: { sesion: id, mensaje: "Otra vez" } })).estado, (await pedir(env, "GET", `/api/gracias?sesion=${id}`)).d.mensaje], [409, true]);
  es("propina que no existe", await olvidar({ propina: "x" }), [409, "estado"]);
  // Contratos: solo cuando ya no hacen falta.
  const crear = async (dias) => (await panel("POST", "cotizacion", { ...COTIZACION, correo: "ana@ejemplo.com", fecha: sumarDias(FECHA, dias) })).d.id;
  const a = await crear(0), ficha = (x) => { const c = estadoDe(env, x); return [c.nombre, c.correo, c.telefono, c.lugar, c.hora, c.fecha, c.total]; };
  es("pendiente: no", await olvidar({ contrato: a }), [409, "estado"]);
  await panel("POST", "cancelar", { id: a });
  es("cancelado sin pago: sí", [await olvidar({ contrato: a }), ficha(a)], [200, ["Datos borrados", "", "", "", "", FECHA, 1000001]]);
  const b = await crear(1);
  await pagado(env, pagar((await abrirPago(env, b, "192.0.2.120")).id));
  es("apartado: no", await olvidar({ contrato: b }), [409, "estado"]);
  S.facturas.get(estadoDe(env, b).factura).status = "paid";
  await evento(env, "invoice.paid", S.facturas.get(estadoDe(env, b).factura));
  es("pagado completo y por venir: no", [estadoDe(env, b).estado, await olvidar({ contrato: b })], ["liquidada", [409, "estado"]]);
  const c = await crear(2);
  await pagado(env, pagar((await abrirPago(env, c, "192.0.2.121")).id));
  await panel("POST", "cancelar", { id: c });
  es("cancelado con dinero por devolver: no", await olvidar({ contrato: c }), [409, "estado"]);
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoyMexico(), -1), b);
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoyMexico(), -2), c);
  es("cuando la fecha pasó, los dos sí", [await olvidar({ contrato: b }), await olvidar({ contrato: c }), estadoDe(env, c).pago !== null], [200, 200, true]);
  // Se canceló, pero la persona alcanzó a pagar y el aviso no ha llegado.
  const e = await crear(3), se = await abrirPago(env, e, "192.0.2.122");
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", e);
  pagar(se.id);
  es("cancelado con un pago en camino: no", await olvidar({ contrato: e }), [409, "estado"]);
  S.falla = () => true;
  es("Stripe no responde: no se borra a ciegas", [await olvidar({ contrato: e }), estadoDe(env, e).nombre], [[502, "stripe"], "Ana López"]);
  S.falla = null;
  es("no existe", await olvidar({ contrato: "A".repeat(22) }), [404, "no_encontrada"]);
});

await grupo("cuestionario: el enlace vence, se cierra y avisa de cambios", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const datos = async () => (await panel("GET", "datos")).d;
  const abrir = async (t) => (await pedir(env, "GET", "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${t}` } })).estado;
  const guardar = (t, cambios, extra) => pedir(env, "PUT", "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${t}` }, datos: { cambios, ...extra } });
  es("sin enlace", (await datos()).cuestionario_enlace, null);
  const r = (await panel("POST", "cuestionario", {})).d, t = r.url.split("#")[1], vence = sumarDias(hoyMexico(), 60);
  es("vale 60 días y el panel lo sabe, sin su huella", [r.vence, (await datos()).cuestionario_enlace, await abrir(t)], [vence, { vence }, 200]);
  const poner = (f) => env.DB.filas("UPDATE ajustes SET valor = ? WHERE clave = 'cuestionario_vence'", f);
  poner(hoyMexico());
  es("el último día todavía abre", await abrir(t), 200);
  poner(sumarDias(hoyMexico(), -1));
  es("al otro día ya no: ni leer ni guardar", [await abrir(t), (await guardar(t, { a: "x" })).estado], [401, 401]);
  env.DB.filas("DELETE FROM ajustes WHERE clave = 'cuestionario_vence'");
  es("uno de antes, sin fecha, sigue abierto", [await abrir(t), (await datos()).cuestionario_enlace], [200, { vence: null }]);
  await guardar(t, { nombre: "Vicente" });
  await guardar(t, { sonido: "Sí" }, { terminado: true });
  const antes = (await datos()).cuestionario;
  await new Promise((f) => setTimeout(f, 5));
  await guardar(t, { _paso: "nombre" });
  es("volver a mirarlo no es cambiar una respuesta", [antes.actualizado === antes.terminado, (await datos()).cuestionario.actualizado === antes.actualizado], [true, true]);
  await guardar(t, { sonido: "No" });
  const despues = (await datos()).cuestionario;
  es("corregir una respuesta sí se nota", [despues.actualizado > despues.terminado, despues.terminado === antes.terminado], [true, true]);
  es("cerrarlo", [(await panel("DELETE", "cuestionario", {})).estado, await abrir(t), (await datos()).cuestionario_enlace, (await datos()).cuestionario.respuestas.nombre], [200, 401, null, "Vicente"]);
});

await grupo("cotización del panel: vale 30 días y a más tardar un día antes", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const hoy = hoyMexico();
  const crear = async (dias) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(hoy, dias) }));
  const ver = async (id) => { const { d } = await pedir(env, "GET", `/api/cotizacion?c=${id}`); return [d.origen, d.vale, d.caducada, d.abierto]; };
  const enPanel = async (id) => { const c = (await panel("GET", "datos")).d.cotizaciones.find((x) => x.id === id); return [c.vale, c.caducada]; };
  const pagar1 = (id, ip) => pedir(env, "POST", "/api/cotizacion", { datos: { c: id, correo: "a@b.mx", acepto: true }, ip });
  const a = (await crear(60)).d.id;
  es("vale 30 días", [await ver(a), await enPanel(a)], [["panel", sumarDias(hoy, 30), false, true], [sumarDias(hoy, 30), false]]);
  const b = (await crear(5)).d.id;
  es("o hasta un día antes del evento", await ver(b), ["panel", sumarDias(hoy, 4), false, true]);
  es("para hoy ya no se crea; para mañana sí", [(await crear(0)).d.campos, (await crear(1)).estado], [["fecha"], 200]);
  const s = await abrirPago(env, a, "192.0.2.130");
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(30), a);
  es("a los 30 días todavía", (await ver(a))[2], false);
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(31), a);
  es("a los 31 venció: no se paga y se cierra la página que estuviera abierta", [await ver(a), await enPanel(a), (await pagar1(a, "192.0.2.131")).d, s.status],
    [["panel", sumarDias(hoy, -1), true, false], [sumarDias(hoy, -1), true], { error: "fecha_fuera" }, "expired"]);
  await pagado(env, pagar((await abrirPago(env, b, "192.0.2.132")).id));
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(60), b);
  es("ya pagada no vence", [await ver(b), await enPanel(b)], [["panel", null, false, true], [null, false]]);
  const r = (await reservar(env)).d.id;
  es("la del sitio no lleva fecha: depende del precio y de los días", await ver(r), ["sitio", null, false, true]);
});

await grupo("saldo pagado sin aviso de Stripe", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  let n = 0;
  const apartada = async (vence) => {
    const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, n) })).d;
    await pagado(env, pagar((await abrirPago(env, id, `192.0.2.${140 + n++}`)).id));
    if (vence) env.DB.filas("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?", vence, id);
    return [id, S.facturas.get(estadoDe(env, id).factura)];
  };
  const hoy = hoyMexico();
  const [a, fa] = await apartada();
  const dia = Math.floor(Date.now() / 1000) - 3 * 86_400;
  Object.assign(fa, { status: "paid", status_transitions: { paid_at: dia } });
  es("al abrir su cotización ya no se le cobra", [(await pedir(env, "GET", `/api/cotizacion?c=${a}`)).d.estado, estadoDe(env, a).saldo_pagado], ["liquidada", new Date(dia * 1000).toISOString()]);
  const [b, fb] = await apartada(sumarDias(hoy, -2)), [c, fc] = await apartada(sumarDias(hoy, 21)), [d, fd] = await apartada(sumarDias(hoy, 22));
  for (const f of [fb, fc, fd]) f.status = "paid";
  S.falla = (l) => l.ruta.startsWith("/v1/invoices");
  const roto = await panel("GET", "datos");
  es("Stripe no responde: el panel abre igual", [roto.estado, estadoDe(env, b).estado], [200, "apartada"]);
  S.falla = null; S.llamadas = [];
  const lista = (await panel("GET", "datos")).d.cotizaciones;
  es("el panel pregunta por los que vencieron o vencen en 21 días, y ya los muestra pagados", [b, c, d].map((id) => lista.find((x) => x.id === id).estado), ["liquidada", "liquidada", "apartada"]);
  es("solo por esos", S.llamadas.map((l) => l.ruta).sort(), [`/v1/invoices/${fb.id}`, `/v1/invoices/${fc.id}`].sort());
  for (let i = 0; i < 12; i++) await apartada(sumarDias(hoy, -1));
  S.llamadas = [];
  await panel("GET", "datos");
  es("diez por vez", S.llamadas.length, 10);
  // Sin pagar y sin factura no se molesta a Stripe.
  const p = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 40) })).d.id;
  S.llamadas = [];
  await pedir(env, "GET", `/api/cotizacion?c=${p}`);
  es("una pendiente no pregunta", S.llamadas.length, 0);
});

await grupo("cuenta de Stripe pausada", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
  const panel = await panelDe(env);
  const pausada = async () => (await panel("GET", "datos")).d.pausada;
  S.activa = false;
  es("con los cobros apagados no se pregunta", [await pausada(), S.llamadas.length], [false, 0]);
  env.DB.filas("INSERT INTO ajustes VALUES ('cobros', 'si')");
  es("encendidos: avisa", await pausada(), true);
  S.activa = true;
  es("activa: no avisa", await pausada(), false);
  S.falla = () => true;
  es("si Stripe no responde, no alarma", await pausada(), false);
  S.falla = null; S.activa = false;
  const p = await pantalla(env, panel, "#hoy");
  es("en Por atender, con el botón para apagar", [p.$("#b-atencion").textContent.includes("Stripe pausó tu cuenta."), p.$("#b-atencion").textContent.includes("Los cobros están apagados.")], [true, false]);
  await p.tocar("[data-foco=cobros]");
  es("apagar desde ahí", [p.$("#b-atencion").textContent.includes("Stripe pausó tu cuenta."), (await panel("GET", "datos")).d.cobros], [false, false]);
});

await grupo("contrato pagado: cambiar fecha, hora o lugar", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  let n = 0;
  const crear = async (dias, extra) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, dias), ...extra })).d.id;
  const pagada = async (dias, extra) => { const id = await crear(dias, extra); await pagado(env, pagar((await abrirPago(env, id, `192.0.2.${160 + n++}`)).id)); return id; };
  const mover = async (id, x) => { const c = estadoDe(env, id), r = await panel("POST", "mover", { id, fecha: c.fecha, hora: c.hora, lugar: c.lugar, ...x }); return r.estado === 200 ? 200 : [r.estado, r.d.error]; };
  const dia = (k) => sumarDias(FECHA, k);
  const facturas = (id) => [...S.facturas.values()].filter((f) => f.metadata.cotizacion === id).map((f) => [f.status, f.enviada]);

  const a = await pagada(0), antes = estadoDe(env, a), espera = await crear(1), sesionEspera = await abrirPago(env, espera, "192.0.2.150");
  es("a un día libre", await mover(a, { fecha: dia(1), hora: "18:30", lugar: "Zipolite" }), 200);
  const c = estadoDe(env, a), nueva = S.facturas.get(c.factura);
  es("conserva lo pagado y cambia lo demás", [c.estado, c.pago, c.anticipo_pagado, c.fecha, c.hora, c.lugar, c.factura_vence], ["apartada", antes.pago, antes.anticipo_pagado, dia(1), "18:30", "Zipolite", sumarDias(dia(1), -7)]);
  es("la factura anterior se anula y sale otra con su plazo", [facturas(a), c.factura !== antes.factura, c.factura_url === nueva.hosted_invoice_url, new Date(nueva.due_date * 1000).toISOString().slice(0, 10), nueva.description.includes("18:30 en Zipolite")], [[["void", 1], ["open", 1]], true, true, sumarDias(dia(1), -7), true]);
  es("quien estaba por pagar ese día ya no puede", sesionEspera.status, "expired");
  es("el día de antes queda libre", (await pedir(env, "GET", "/api/estado")).d.ocupadas, [dia(1)]);
  S.llamadas = [];
  es("sin cambios no se manda otra", [await mover(a, {}), S.llamadas.length], [200, 0]);
  es("solo el lugar: también sale factura nueva, el mismo día", [await mover(a, { lugar: "San Agustinillo" }), facturas(a), estadoDe(env, a).fecha], [200, [["void", 1], ["void", 1], ["open", 1]], dia(1)]);
  es("de regreso al dato de antes", [await mover(a, { lugar: "Zipolite" }), facturas(a).filter(([e]) => e === "open").length], [200, 1]);

  const b = await pagada(3);
  await panel("POST", "bloqueo", { desde: dia(4) });
  es("día apartado, bloqueado, pasado o mal escrito", [await mover(b, { fecha: dia(1) }), await mover(b, { fecha: dia(4) }), await mover(b, { fecha: sumarDias(hoyMexico(), -1) }), await mover(b, { hora: "25:00" }), await mover(b, { lugar: "" })],
    [[409, "fecha_ocupada"], [409, "fecha_ocupada"], [422, "datos"], [422, "datos"], [422, "datos"]]);
  es("y todo sigue igual", [estadoDe(env, b).fecha, facturas(b)], [dia(3), [["open", 1]]]);
  const e = await pagada(6);
  es("dos al mismo día a la vez: gana uno", (await Promise.all([mover(b, { fecha: dia(8) }), mover(e, { fecha: dia(8) })])).map((r) => JSON.stringify(r)).sort(), ["200", JSON.stringify([409, "fecha_ocupada"])]);

  // Stripe falla después de cambiar la fecha: se retoma con el botón de la factura.
  const f = await pagada(10);
  S.falla = (l) => l.ruta.endsWith("/void");
  es("Stripe falla al anular: la fecha cambió y falta la factura", [await mover(f, { fecha: dia(11) }), estadoDe(env, f).fecha, estadoDe(env, f).factura_url, facturas(f)], [200, dia(11), null, [["open", 1]]]);
  S.falla = null;
  es("se retoma", [(await panel("POST", "factura", { id: f })).estado, facturas(f), estadoDe(env, f).factura_vence], [200, [["void", 1], ["open", 1]], sumarDias(dia(11), -7)]);
  S.falla = (l) => l.ruta.endsWith("/send");
  es("falla al mandar la nueva", [await mover(f, { fecha: dia(12) }), estadoDe(env, f).factura_url], [200, null]);
  S.falla = null;
  es("se retoma sin repetirla", [(await panel("POST", "factura", { id: f })).estado, facturas(f)], [200, [["void", 1], ["void", 1], ["open", 1]]]);
  es("una sola abierta, de la fecha nueva", [...S.facturas.values()].filter((x) => x.metadata.cotizacion === f && x.status === "open").map((x) => x.metadata.fecha), [dia(12)]);

  // Pagó el saldo justo antes del cambio y el aviso no ha llegado: no se le cobra otra vez.
  const g = await pagada(14);
  S.facturas.get(estadoDe(env, g).factura).status = "paid";
  es("saldo ya pagado: queda liquidada con la fecha nueva", [await mover(g, { fecha: dia(15) }), estadoDe(env, g).estado, estadoDe(env, g).fecha, facturas(g)], [200, "liquidada", dia(15), [["paid", 1]]]);
  S.llamadas = [];
  es("liquidada: cambia sin tocar Stripe", [await mover(g, { fecha: dia(16) }), estadoDe(env, g).fecha, S.llamadas.filter((l) => l.ruta.startsWith("/v1/invoices")).length], [200, dia(16), 0]);

  es("pendiente o que no existe: no", [await mover(espera, { fecha: dia(20) }), (await panel("POST", "mover", { id: "A".repeat(22), fecha: dia(20), hora: "", lugar: "X" })).estado], [[409, "estado"], 404]);
  await panel("POST", "cancelar", { id: g });
  es("cancelada: no", await mover(g, { fecha: dia(21) }), [409, "estado"]);
  // La cancelan mientras se cambia: no revive ni queda factura por cobrar.
  const h = await pagada(24);
  env.DB.falla = (q) => { if (q.startsWith("UPDATE cotizaciones SET fecha = ?1")) { env.DB.falla = null; env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", h); } return false; };
  es("cancelada a la vez", [await mover(h, { fecha: dia(25) }), estadoDe(env, h).estado, estadoDe(env, h).fecha], [[409, "estado"], "cancelada", dia(24)]);
});

await grupo("pagos que el aviso de Stripe no contó y cambios desde dos dispositivos", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (k) => sumarDias(FECHA, k);
  let n = 0;
  const crear = async (dias, extra) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: dia(dias), ...extra })).d.id;
  const abrir = async (id) => abrirPago(env, id, `192.0.2.${40 + n++}`);
  const pagada = async (dias, extra) => { const id = await crear(dias, extra); await pagado(env, pagar((await abrir(id)).id)); return id; };
  const pedirle = async (ruta, x) => { const r = await panel("POST", ruta, x); return r.estado === 200 ? 200 : [r.estado, r.d.error]; };
  const mover = (id, x) => { const c = estadoDe(env, id); return pedirle("mover", { id, fecha: c.fecha, hora: c.hora, lugar: c.lugar, ...x }); };

  // Reserva del sitio que alguien pagó sin que llegara el aviso: antes de borrarla se pregunta.
  const vieja = async (dias, extra) => { const r = await reservar(env, { clave: undefined, fecha: dia(dias) }); pagar(paginaDe(r).id); env.DB.filas("UPDATE cotizaciones SET creado = ?1, aceptado = ?1 WHERE id = ?2", haceDias(35), r.d.id); if (extra) env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", extra, r.d.id); return r.d.id; };
  const r1 = await vieja(30), r2 = await vieja(31, sumarDias(hoyMexico(), -3));
  await panel("GET", "datos");
  es("limpiar no borra lo pagado: lo aparta, o avisa si la fecha ya pasó", [r1, r2].map((id) => estadoDe(env, id)?.estado), ["apartada", "conflicto"]);
  const r3 = await vieja(32);
  S.falla = (l) => l.ruta.startsWith("/v1/checkout/sessions/");
  es("si Stripe no responde, el panel abre y no se borra a ciegas", [(await panel("GET", "datos")).estado, estadoDe(env, r3)?.estado], [200, "pendiente"]);
  S.falla = null;

  // Cancelar con lo que se veía antes.
  const a = await pagada(0);
  es("cancelar: mientras tanto pagó", [await pedirle("cancelar", { id: a, estado: "pendiente" }), estadoDe(env, a).estado], [[409, "estado"], "apartada"]);
  S.facturas.get(estadoDe(env, a).factura).status = "paid";
  es("cancelar: ya pagó el saldo y no lo sabíamos", [await pedirle("cancelar", { id: a, estado: "apartada" }), estadoDe(env, a).estado], [[409, "estado"], "liquidada"]);
  es("viéndolo ya pagado, sí", [await pedirle("cancelar", { id: a, estado: "liquidada" }), estadoDe(env, a).estado], [200, "cancelada"]);
  const b = await crear(1), sb = await abrir(b);
  pagar(sb.id);
  es("cancelar: el anticipo que nadie había registrado queda a la vista", [(await panel("POST", "cancelar", { id: b, estado: "pendiente" })).d.devolver, estadoDe(env, b).estado, estadoDe(env, b).pago === sb.payment_intent], [true, "conflicto", true]);

  const b2 = await crear(2), sb2 = await abrir(b2);
  pagar(sb2.id);
  let lecturas = 0;
  S.falla = (l) => l.metodo === "GET" && l.ruta.startsWith("/v1/checkout/sessions/") && (lecturas += 1) >= 2; // la primera es para cerrar la página de pago
  es("cancelar: si Stripe falla al leer ese pago, no se canceló nada", [await pedirle("cancelar", { id: b2, estado: "pendiente" }), estadoDe(env, b2).estado], [[502, "stripe"], "pendiente"]);
  S.falla = null;

  // Cambiar la fecha con lo que se veía antes.
  const c = await pagada(3), antes = { fecha: dia(3), hora: COTIZACION.hora, lugar: COTIZACION.lugar };
  es("cambiar: con lo que está a la vista", await mover(c, { hora: "18:00", antes }), 200);
  es("cambiar: otro dispositivo ya lo había cambiado", [await mover(c, { fecha: dia(4), antes }), estadoDe(env, c).fecha], [[409, "estado"], dia(3)]);
  es("cancelar: otro dispositivo ya le había cambiado el día", [await pedirle("cancelar", { id: c, estado: "apartada", fecha: dia(5) }), estadoDe(env, c).estado], [[409, "estado"], "apartada"]);
  es("no se puede pasar a hoy: ya no hay cuándo pagar el saldo", await mover(c, { fecha: hoyMexico() }), [422, "datos"]);
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", hoyMexico(), c);
  const deHoy = estadoDe(env, c);
  es("el mismo día cambia la hora y conserva su factura", [await mover(c, { hora: "21:00" }), estadoDe(env, c).hora, estadoDe(env, c).factura === deHoy.factura, estadoDe(env, c).factura_url === deHoy.factura_url], [200, "21:00", true, true]);

  // Pagó y se quedó sin fecha: se le pone otra y sigue como cualquier contrato.
  const sinFecha = async (dias, extra) => { const id = await crear(dias, extra), s = pagar((await abrir(id)).id); await panel("POST", "bloqueo", { desde: dia(dias) }); await pagado(env, s); return id; };
  const e = await sinFecha(6);
  es("sin fecha: la misma sigue ocupada y otra apartada tampoco", [estadoDe(env, e).estado, await mover(e, {}), await mover(e, { fecha: dia(30) })], ["conflicto", [409, "fecha_ocupada"], [409, "fecha_ocupada"]]);
  es("sin fecha: se le pone una libre y sale la factura de su saldo", [await mover(e, { fecha: dia(7) }), estadoDe(env, e).estado, estadoDe(env, e).factura_vence, S.facturas.get(estadoDe(env, e).factura)?.enviada], [200, "apartada", sumarDias(dia(7), -7), 1]);
  const f = await sinFecha(8);
  await panel("DELETE", "bloqueo", { fecha: dia(8) });
  es("sin fecha: la suya se liberó y se queda con ella", [await mover(f, {}), estadoDe(env, f).estado, estadoDe(env, f).fecha], [200, "apartada", dia(8)]);
  es("sin fecha: otro dispositivo ya se la había devuelto", [await mover(f, { fecha: dia(11), antes: { estado: "conflicto", fecha: dia(8), hora: COTIZACION.hora, lugar: COTIZACION.lugar } }), estadoDe(env, f).fecha], [[409, "estado"], dia(8)]);
  const g = await pagada(9), fg = S.facturas.get(estadoDe(env, g).factura);
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", g);
  fg.status = "paid";
  await evento(env, "invoice.paid", fg);
  S.llamadas = [];
  es("sin fecha y con todo pagado: queda liquidada, sin otra factura", [estadoDe(env, g).estado, await mover(g, { fecha: dia(10) }), estadoDe(env, g).estado, estadoDe(env, g).factura, S.llamadas.filter((l) => l.metodo === "POST" && l.ruta.startsWith("/v1/invoices")).length], ["conflicto", 200, "liquidada", fg.id, 0]);
  env.DB.filas("INSERT INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, estado, pago) VALUES (?, ?, 'Ana', ?, 'X', 'Y', 'mxn', 2000, 1000, 'conflicto', 'pi_doble')", `doble-${"a".repeat(32)}`, haceDias(1), dia(12));
  es("un pago de más no se pone en una fecha", await mover(`doble-${"a".repeat(32)}`, { fecha: dia(13), lugar: "Zipolite" }), [409, "estado"]);

  // Otro lugar: lo que incluye ya no nombra la zona anterior.
  const h = (await reservar(env, { clave: undefined, fecha: dia(14) }));
  await pagado(env, pagar(paginaDe(h).id));
  const zona = estadoDe(env, h.d.id).detalle.includes("Costa de Oaxaca");
  await mover(h.d.id, { hora: "17:00" });
  const igual = estadoDe(env, h.d.id).detalle.includes("Costa de Oaxaca");
  await mover(h.d.id, { lugar: "Roma Norte, Ciudad de México" });
  const visto = (await panel("GET", "datos")).d.cotizaciones.find((x) => x.id === h.d.id).detalle;
  es("en otro lugar, el trato no nombra dos", [zona, igual, estadoDe(env, h.d.id).detalle, visto], [true, true, "Vicente con banda (4 músicos), 3 horas.", "Vicente con banda (4 músicos), 3 horas."]);

  // Borrar los datos: lo escrito a mano también puede traer nombres.
  const detalles = [];
  for (const id of [await crear(20), (await reservar(env, { clave: undefined, fecha: dia(21) })).d.id]) { await pedirle("cancelar", { id }); await pedirle("olvidar", { contrato: id }); detalles.push(estadoDe(env, id).detalle); }
  es("borrar datos: se va lo escrito a mano y se queda lo que armó el sitio", [detalles[0], detalles[1].startsWith("Vicente con banda")], ["", true]);
});

await grupo("concierto con días de viaje", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (k) => sumarDias(FECHA, k);
  const show = { fecha: FECHA, lugar: "Bar", ciudad: "Zipolite" };
  const enBase = () => env.DB.filas("SELECT fecha, motivo FROM bloqueos ORDER BY fecha").map((b) => [b.fecha, b.motivo]);
  es("fuera de rango", (await panel("POST", "concierto", { ...show, antes: 8, despues: -1 })).d.campos, ["antes", "despues"]);
  es("nada se guardó", env.DB.filas("SELECT * FROM conciertos").length, 0);
  // Un día ya bloqueado con su motivo, otro apartado y alguien por pagar en un tercero.
  await panel("POST", "bloqueo", { desde: dia(1), motivo: "Familia" });
  const id = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: dia(-1) })).d.id;
  await pagado(env, pagar((await abrirPago(env, id, "192.0.2.200")).id));
  const s = await abrirPago(env, (await panel("POST", "cotizacion", { ...COTIZACION, fecha: dia(-2) })).d.id, "192.0.2.201");
  const mismoDia = await abrirPago(env, (await panel("POST", "cotizacion", COTIZACION)).d.id, "192.0.2.202");
  const r = (await panel("POST", "concierto", { ...show, antes: 2, despues: 2 })).d;
  es("bloquea los libres y dice cuáles se quedaron igual", [r.viaje, r.ocupados], [[dia(-2), dia(2)], [dia(-1), dia(1)]]);
  es("no pisa el motivo que había", enBase(), [[dia(-2), "Viaje a Zipolite"], [dia(1), "Familia"], [dia(2), "Viaje a Zipolite"]]);
  es("cierra el pago del día de viaje, no el del panel el mismo día", [s.status, mismoDia.status], ["expired", "open"]);
  const pronto = (await panel("POST", "concierto", { ...show, fecha: hoyMexico(), antes: 3 })).d;
  es("los días que ya pasaron no se bloquean", [pronto.viaje, pronto.ocupados], [[], []]);
  es("sin decir días, ninguno", (await panel("POST", "concierto", { ...show, fecha: dia(30) })).d.viaje, []);
});

await grupo("Stripe le escribe a cada quien en su idioma", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  let n = 0;
  const factura = async (idioma) => {
    const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, idioma, fecha: sumarDias(FECHA, n) })).d;
    await pagado(env, pagar((await abrirPago(env, id, `192.0.2.${210 + n++}`)).id));
    const c = estadoDe(env, id);
    return [S.clientes.get(c.cliente), S.facturas.get(c.factura)?.enviada];
  };
  es("los cuatro idiomas", [await factura("es"), await factura("en"), await factura("nl"), await factura("fr")], [[["es-419"], 1], [["en"], 1], [["nl"], 1], [["fr"], 1]]);
  S.falla = (l) => l.ruta.startsWith("/v1/customers");
  es("si no se puede guardar, la factura sale igual", await factura("nl"), [undefined, 1]);
});

await grupo("pantalla del panel: contratos pagados, vencidos y datos borrados", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (k) => sumarDias(FECHA, k);
  const atencion = async () => (await pantalla(env, panel, "#hoy")).$("#b-atencion");
  const mensajeDe = (nodo, texto) => new URL(nodo.querySelectorAll("a").find((a) => a.textContent === texto).atributos.href).searchParams.get("text");

  // Pagó en el sitio: aparece una semana con su WhatsApp.
  const r = await reservar(env, { clave: undefined });
  await pagado(env, pagar(paginaDe(r).id));
  let t = await atencion();
  es("reserva pagada en Por atender", [/Ana López apartó el .* desde el sitio\.Es en Mazunte, Oaxaca, a las 20:00\. Pagó \$9,000.MXN hoy\./.test(t.textContent), mensajeDe(t, "Escribirle por WhatsApp").startsWith("Hola, Ana López. Tu pago llegó y Vicente Diablo ya tiene apartado el ")], [true, true]);
  env.DB.filas("UPDATE cotizaciones SET anticipo_pagado = ?", haceDias(9));
  es("a los nueve días ya no", (await atencion()).textContent.includes("desde el sitio"), false);

  // Cambiar el día, la hora o el lugar.
  let p = await pantalla(env, panel, "#contratos");
  const id = r.d.id, forma = `#c-${id} form`;
  await p.tocar(forma, "submit");
  es("sin cambiar nada lo dice", [p.texto(`#m-fecha-${id}-falla`), p.$("#confirmar").abierto], ["Todavía no cambias nada.", undefined]);
  p.escribir({ [`m-fecha-${id}`]: dia(2), [`m-hora-${id}`]: "19:00", [`m-lugar-${id}`]: "Zipolite" });
  es("advierte antes de cambiar", /^¿Cambiar la contratación de Ana López\? Queda para el .*, a las 19:00, en Zipolite\. Lo que ya pagó se conserva\. La factura del saldo se anula y le llega otra por correo\. El .* vuelve a estar libre en el sitio\. No se le avisa del cambio; escríbele tú\.$/.test(await p.confirmar(forma, "submit", false)));
  es("si se arrepiente, no cambia", estadoDe(env, id).fecha, FECHA);
  await p.confirmar(forma, "submit");
  es("cambia y ofrece avisarle", [estadoDe(env, id).fecha, estadoDe(env, id).lugar, /^La contratación de Ana López quedó para el .*, a las 19:00, en Zipolite\.Avisarle por WhatsApp$/.test(p.texto("#b-lista .resultado")), mensajeDe(p.$("#b-lista .resultado"), "Avisarle por WhatsApp").includes(" a las 19:00, en Zipolite. Lo que ya pagaste se conserva.")], [dia(2), "Zipolite", true, true]);
  S.falla = (l) => l.ruta.startsWith("/v1/invoices");
  p.escribir({ [`m-fecha-${id}`]: dia(3) });
  await p.confirmar(forma, "submit");
  S.falla = null;
  es("si la factura no sale, lo dice y deja mandarla", [estadoDe(env, id).fecha, p.texto("#b-lista .resultado").includes("La factura nueva no salió: mándala desde aquí.Mandar la factura")], [dia(3), true]);
  await p.tocar(`#b-lista .resultado [data-foco=f-${id}]`);
  es("y sale", [p.texto("#b-lista .resultado"), Boolean(estadoDe(env, id).factura_url)], ["Se mandó la factura del saldo a Ana López. Le llega por correo.", true]);

  // Una cotización del panel que venció.
  const q = (await panel("POST", "cotizacion", { ...COTIZACION, nombre: "Beto", fecha: dia(10) })).d.id;
  const calendario = async () => {
    const x = await pantalla(env, panel, "#fechas"), [a, b] = [hoyMexico(), dia(10)].map((f) => Number(f.slice(0, 4)) * 12 + Number(f.slice(5, 7)));
    for (let i = a; i < b; i++) await x.tocar("[data-foco=despues]");
    return x.$("#b-calendario").textContent.includes("Cotizado, sin pagar");
  };
  es("mientras vale, su día sale como cotizado", await calendario(), true);
  t = await atencion();
  es("mientras vale, dice hasta cuándo", /Beto no ha pagado el anticipo\.\$5,000\.01.MXN para apartar el .*\. Puede pagarlo hasta el /.test(t.textContent));
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(40), q);
  t = await atencion();
  es("vencida: ya no se le manda el enlace", [t.textContent.includes("La cotización de Beto venció."), t.textContent.includes("Beto no ha pagado"), mensajeDe(t, "Escribirle por WhatsApp").includes("/cotizacion/")], [true, false, false]);
  p = await pantalla(env, panel, "#contratos");
  es("también en su ficha", [/^Venció el .* sin que pagara$/.test(p.$(`#c-${q} .como`).textContent), p.$(`#c-${q}`).textContent.includes("cada cotización vale 30 días")], [true, true]);
  es("vencida, su día ya no sale como cotizado", await calendario(), false);

  // Borrar datos.
  await panel("POST", "cancelar", { id: q });
  p = await pantalla(env, panel, "#contratos");
  es("solo en el que ya no hace falta", [p.$(`[data-foco=o-${id}]`), Boolean(p.$(`[data-foco=o-${q}]`))], [null, true]);
  es("advierte qué se borra", (await p.confirmar(`[data-foco=o-${q}]`)).startsWith("¿Borrar los datos de Beto? Se borran su nombre, correo, teléfono, lugar, hora y lo que escribiste en «Qué incluye»."));
  es("y lo borra", [p.texto("#b-lista .resultado"), estadoDe(env, q).nombre, p.$(`[data-foco=o-${q}]`)], ["Listo, se borraron los datos de Beto.", "Datos borrados", null]);
});

await grupo("pantalla del panel: lo que dice coincide con lo que pasó", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (k) => sumarDias(FECHA, k);
  let n = 0;
  const crear = async (dias, extra) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: dia(dias), ...extra })).d.id;
  const pagada = async (dias, extra) => { const id = await crear(dias, extra); await pagado(env, pagar((await abrirPago(env, id, `192.0.2.${70 + n++}`)).id)); return id; };
  const hoy = async () => (await pantalla(env, panel, "#hoy")).$("#b-atencion").textContent;

  // Se corta la conexión al guardar o al volver a leer.
  let p = await pantalla(env, panel, "#fechas");
  const anunciar = async (lugar, k) => { p.escribir({ "p-fecha": dia(k), "p-lugar": lugar, "p-ciudad": "Mazunte", "p-antes": "0", "p-despues": "0" }); await p.tocar("#b-conciertos form", "submit"); return p.$("#b-conciertos .resultado").textContent; };
  p.red.corta = "GET";
  es("se guardó y falló la lectura: no dice que no se guardó", [await anunciar("Bar Uno", 1), env.DB.filas("SELECT lugar FROM conciertos").length], ["El cambio se guardó, pero la pantalla no se actualizó. Recarga la página para verlo.", 1]);
  p.red.corta = null; p.red.lecturas = 0;
  await p.volver(); await p.volver();
  es("y al volver a la pantalla se lee otra vez, sin esperar un minuto", p.red.lecturas, 1);
  p.red.corta = "escribir";
  es("se cortó al guardar: dice que no se sabe", await anunciar("Bar Dos", 2), "Se cortó la conexión y no se sabe si se guardó. Revisa cómo quedó antes de repetirlo.");
  p.red.corta = null;

  // Quitar una presentación también la quita del calendario.
  p = await pantalla(env, panel, "#fechas");
  while (!p.$(`[data-foco="${dia(1)}"]`)) await p.tocar("[data-foco=despues]");
  const conPunto = () => p.$(`[data-foco="${dia(1)}"]`).atributos["aria-label"].includes("presentación");
  const antes = conPunto();
  await p.tocar("#b-conciertos .con-quitar button");
  es("al quitarla, su día se libera a la vista", [antes, conPunto()], [true, false]);

  // Un día bloqueado con alguien que todavía no paga.
  const beto = await crear(5, { nombre: "Beto" });
  await panel("POST", "bloqueo", { desde: dia(5) });
  es("su fecha se ocupó: sigue en Por atender", /La fecha que cotizaste a Beto ya no está libre\..*Ofrecerle otra fecha por WhatsApp/.test(await hoy()));

  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(35), beto);
  es("también si su cotización ya venció", /La fecha que cotizaste a Beto ya no está libre\./.test(await hoy()));

  // Pagó y se quedó sin fecha: se le pone desde su ficha.
  const caro = await crear(6, { nombre: "Caro" }), sc = pagar((await abrirPago(env, caro, "192.0.2.90")).id);
  await panel("POST", "bloqueo", { desde: dia(6) });
  await pagado(env, sc);
  p = await pantalla(env, panel, "#contratos");
  const forma = `#c-${caro} form`;
  p.escribir({ [`m-fecha-${caro}`]: hoyMexico() });
  await p.tocar(forma, "submit");
  es("para hoy ya no se puede", p.texto(`#m-fecha-${caro}-falla`), "Elige un día a partir de mañana.");
  p.escribir({ [`m-fecha-${caro}`]: dia(7) });
  const aviso = await p.confirmar(forma, "submit");
  es("dice lo que va a pasar y queda apartada", [aviso.includes("Le llega por correo la factura del saldo."), aviso.includes("vuelve a estar libre"), estadoDe(env, caro).estado, estadoDe(env, caro).fecha], [true, false, "apartada", dia(7)]);

  // Cambiar un contrato cuyo día también está bloqueado, y cancelarlo.
  const dani = await pagada(8, { nombre: "Dani" });
  await panel("POST", "bloqueo", { desde: dia(8) });
  p = await pantalla(env, panel, "#contratos");
  p.escribir({ [`m-fecha-${dani}`]: dia(9) });
  es("no promete libre un día bloqueado", (await p.confirmar(`#c-${dani} form`, "submit")).includes("vuelve a estar libre"), false);
  await p.confirmar(`[data-foco=x-${dani}]`);
  es("cancelado ya no dice cuándo vence su saldo", [estadoDe(env, dani).estado, / vence el | venció el /.test(p.$(`#c-${dani}`).textContent)], ["cancelada", false]);

  // Borrar los datos de quien no pagó no habla de su pago; de quien pagó, sí.
  await panel("POST", "cancelar", { id: beto });
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoyMexico(), -1), dani);
  p = await pantalla(env, panel, "#contratos");
  es("lo que queda en Stripe", [(await p.confirmar(`[data-foco=o-${beto}]`, "click", false)).includes("En Stripe quedan"), (await p.confirmar(`[data-foco=o-${dani}]`, "click", false)).includes("En Stripe quedan los datos de su pago.")], [false, true]);

  // Mensaje en francés con el día primero.
  const primero = `${Number(FECHA.slice(0, 4)) + 1}-05-01`;
  const lea = (await panel("POST", "cotizacion", { ...COTIZACION, nombre: "Léa", idioma: "fr", fecha: primero })).d.id;
  p = await pantalla(env, panel, "#contratos");
  es("«1er mai»", new URL(p.$(`#c-${lea} .acciones a`).atributos.href).searchParams.get("text").includes("1er mai"));

  // El enlace del cuestionario ya venció.
  await panel("POST", "cuestionario", {});
  env.DB.filas("UPDATE ajustes SET valor = ? WHERE clave = 'cuestionario_vence'", sumarDias(hoyMexico(), -1));
  es("el enlace vencido no se anuncia como vigente", /El enlace que creaste venció el .*\. Crea otro para que Vicente entre/.test((await pantalla(env, panel, "#ajustes")).$("#b-cuestionario").textContent));

  // Con los cobros apagados nadie paga: no se propone mandar un enlace que no cobra.
  await crear(20, { nombre: "Fer" });
  env.STRIPE_SECRET_KEY = LLAVE.real;
  const apagado = await hoy();
  es("cobros apagados", [apagado.includes("Los cobros están apagados: en su enlace todavía no puede pagar."), apagado.includes("Recordar por WhatsApp"), apagado.includes("Puede pagarlo hasta")], [true, false, false]);
});

await grupo("pantalla del panel: propinas, viaje y enlace del cuestionario", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  for (let i = 0; i < 502; i++) env.DB.filas("INSERT INTO propinas (id, creado, importe, moneda, nombre, mensaje) VALUES (?, ?, 5000, 'mxn', ?, '')", `t${i}`, new Date(Date.now() - i * 60_000).toISOString(), i ? "" : "Leo");
  let p = await pantalla(env, panel, "#hoy");
  const propinas = () => p.$("#b-propinas");
  es("500 a la vista y dice dónde está el resto", [propinas().querySelectorAll("li").length, propinas().textContent.includes("En Stripe están los pagos anteriores, sin nombre ni mensaje."), propinas().querySelectorAll("button").length], [500, true, 1]);
  es("advierte antes de borrar", /^¿Borrar el nombre y el mensaje de Leo\? La propina de \$50.MXN sigue contando\./.test(await p.confirmar("#b-propinas button")));
  es("borra y ya no ofrece borrar", [p.texto("#b-propinas .resultado"), propinas().querySelectorAll("button").length, propinas().textContent.includes("Datos borrados")], ["Listo, se borraron el nombre y el mensaje.", 0, true]);

  p = await pantalla(env, panel, "#fechas");
  await panel("POST", "bloqueo", { desde: sumarDias(FECHA, 1), motivo: "Familia" });
  p.escribir({ "p-fecha": FECHA, "p-lugar": "Bar", "p-ciudad": "Zipolite", "p-antes": "8", "p-despues": "1" });
  await p.tocar("#b-conciertos form", "submit");
  es("días de viaje de 0 a 7", [p.texto("#p-antes-falla"), p.texto("#p-despues-falla")], ["De 0 a 7.", null]);
  p.escribir({ "p-antes": "2" });
  await p.tocar("#b-conciertos form", "submit");
  es("dice qué días bloqueó y cuál se quedó igual", /^Bar ya se anuncia en el sitio\..*También quedó bloqueado por viaje: .* y .*\. Ya estaba bloqueado o apartado, y se quedó igual: .*\.$/.test(p.texto("#b-conciertos .resultado")));
  await p.tocar("#b-conciertos .con-quitar button");
  es("al quitarla recuerda los días de viaje", p.texto("#b-conciertos .resultado").includes("Los días de viaje siguen bloqueados"));

  p = await pantalla(env, panel, "#ajustes");
  const nota = () => p.$("#b-cuestionario").textContent;
  es("sin enlace", [nota().includes("El enlace sirve 60 días."), nota().includes("Cerrar enlace")], [true, false]);
  await p.tocar("[data-foco=q-crear]");
  es("al crearlo dice hasta cuándo sirve", /^Enlace listo\. Mándaselo a Vicente\. Sirve hasta el /.test(p.texto("#b-cuestionario .resultado")));
  await p.confirmar("[data-foco=q-cerrar]");
  es("se cierra", [p.texto("#b-cuestionario .resultado"), (await panel("GET", "datos")).d.cuestionario_enlace], ["Enlace cerrado. Las respuestas siguen aquí.", null]);
  const token = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
  const contesta = (cambios, extra) => pedir(env, "PUT", "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${token}` }, datos: { cambios, ...extra } });
  await contesta({ trato: { ok: true } }, { terminado: true });
  const avisa = async () => (await pantalla(env, panel, "#hoy")).$("#b-atencion").textContent.includes("Vicente cambió sus respuestas.");
  es("recién enviado no avisa", await avisa(), false);
  await new Promise((f) => setTimeout(f, 5));
  await contesta({ correo: "x@y.mx" });
  es("si cambia algo después, avisa", [await avisa(), (await pantalla(env, panel, "#ajustes")).$("#b-cuestionario").textContent.includes("Cambió sus respuestas hoy.")], [true, true]);
});

await grupo("encender cobros con llave real", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
  const panel = await panelDe(env);
  const abierto = async () => (await pedir(env, "GET", "/api/estado")).d.abierto;
  S.falla = () => true;
  es("si Stripe la rechaza, no enciende", [(await panel("POST", "cobros", { activo: true })).d, await abierto()], [{ error: "stripe", detalle: "Fallo simulado de Stripe" }, false]);
  S.falla = (l) => l.ruta.startsWith("/v1/invoices");
  es("sin permiso de facturas no enciende", [(await panel("POST", "cobros", { activo: true })).estado, await abierto(), S.sesiones.size], [409, false, 0]);
  S.falla = null; S.activa = false;
  es("con la cuenta sin activar no enciende", [(await panel("POST", "cobros", { activo: true })).d, await abierto(), S.sesiones.size], [{ error: "stripe", inactiva: true }, false, 0]);
  S.activa = true;
  es("enciende", [(await panel("POST", "cobros", { activo: true })).estado, await abierto()], [200, true]);
  const [s] = S.sesiones.values();
  es("la comprobación es de US$5 y queda cerrada", [s.amount_total, s.currency, s.status], [500, "usd", "expired"]);
  es("apaga sin llamar a Stripe", [(await panel("POST", "cobros", { activo: false })).estado, await abierto()], [200, false]);
  es("activo debe ser sí o no", (await panel("POST", "cobros", { activo: "si" })).estado, 422);
  env.STRIPE_WEBHOOK_SECRET = "";
  es("sin firma del webhook no enciende", (await panel("POST", "cobros", { activo: true })).estado, 409);
  env.STRIPE_SECRET_KEY = "";
  es("sin llave no enciende", [(await panel("POST", "cobros", { activo: true })).estado, (await panel("GET", "datos")).d.modo], [409, "sin_llave"]);
});

console.error = silencio;
console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
