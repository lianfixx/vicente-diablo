/*
 * Prueba de las funciones del servidor, sin red ni llaves de verdad: node pruebas/servidor.mjs (Node 22.15 o posterior)
 *
 * D1 se imita con node:sqlite y el esquema real de datos/. Stripe se imita en memoria: sesiones, facturas,
 * claves de idempotencia y fallos a pedido. Las solicitudes pasan por el enrutador de abajo, que aplica
 * el _middleware del panel igual que Cloudflare Pages. La pantalla del panel corre sobre una página imitada.
 * Los avisos al teléfono no salen: se anotan en `AVISOS`.
 */
import { DatabaseSync } from "node:sqlite";
import { createHmac, createECDH, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

/* Lo que se habría avisado a los teléfonos. Se registra antes de cargar las funciones, por eso se cargan con import(). */
const AVISOS = globalThis.AVISOS = [];
registerHooks({
  resolve: (nombre, contexto, seguir) => (nombre === "./_avisos.js" && contexto.parentURL?.endsWith("/functions/_noticias.js")
    ? { url: `data:text/javascript,${encodeURIComponent("export const avisar = async (env, aviso) => { globalThis.AVISOS.push(aviso); };")}`, shortCircuit: true }
    : seguir(nombre, contexto)),
});
const { hoyMexico, sumarDias, fechaReal, texto, parrafo, limpiarCorreo, correoValido } = await import("../functions/_util.js");
const { vencimiento } = await import("../functions/_cotizacion.js");
const { red } = await import("../functions/_ritmo.js");
const { PRUEBA, precioEn, tarifasValidas, describir } = await import("../functions/_tarifas.js");
const { alCancelar, sumarHabiles } = await import("../functions/_cancelacion.js");
const { avisar, cifrar } = await import("../functions/_avisos.js");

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
const S = { sesiones: new Map(), facturas: new Map(), clientes: new Map(), claves: new Map(), llamadas: [], n: 0, falla: null, prohibe: null, pausa: null, correoMalo: null, activa: true, deposita: true, destinos: [] };
function reiniciarStripe() { AVISOS.length = 0; S.prohibe = null; S.deposita = true; S.destinos = []; S.sesiones.clear(); S.facturas.clear(); S.clientes.clear(); S.claves.clear(); S.llamadas = []; S.falla = S.pausa = S.correoMalo = null; S.activa = true; PUSH.recibidos = []; PUSH.contesta = null; }
class E extends Error { constructor(estado, mensaje) { super(mensaje); this.estado = estado; } }

function atender(metodo, ruta, p) {
  const metadata = () => Object.fromEntries([...p].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v]));
  let m;
  if (metodo === "GET" && ruta === "/v1/account") return { id: "acct_prueba", charges_enabled: S.activa, payouts_enabled: S.deposita };
  if (metodo === "GET" && ruta === "/v1/webhook_endpoints") return { data: S.destinos };
  if (metodo === "GET" && ruta === "/v1/checkout/sessions") {
    const lista = [...S.sesiones.values()].reverse().sort((a, b) => b.created - a.created)
      .filter((s) => (!p.has("payment_intent") || s.payment_intent === p.get("payment_intent")) && (!p.has("status") || s.status === p.get("status")) && s.created >= Number(p.get("created[gte]") || 0));
    const desde = p.has("starting_after") ? lista.findIndex((s) => s.id === p.get("starting_after")) + 1 : 0, limite = Number(p.get("limit") || 10);
    return { data: lista.slice(desde, desde + limite), has_more: lista.length > desde + limite };
  }
  if (metodo === "GET" && ruta === "/v1/invoice_payments") {
    return { data: [...S.facturas.values()].filter((f) => f.pago && (f.pago === p.get("payment[payment_intent]") || f.id === p.get("invoice"))).map((f) => ({ invoice: f.id, payment: { type: "payment_intent", payment_intent: f.pago } })) };
  }
  if (metodo === "POST" && ruta === "/v1/customers") { const id = `cus_${++S.n}`; S.clientes.set(id, p.get("email")); return { id }; }
  if (metodo === "DELETE" && (m = /^\/v1\/customers\/(\w+)$/.exec(ruta))) { if (!S.clientes.delete(m[1])) throw new E(404, "No such customer"); return { id: m[1], deleted: true }; }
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
      footer: p.get("footer"), statement_descriptor: p.get("statement_descriptor"),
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
    if (m[2] === "pay") { if (!/open|uncollectible/.test(f.status) || p.get("paid_out_of_band") !== "true") throw new E(400, "Not payable"); f.status = "paid"; f.paid_out_of_band = true; }
    if (m[2] === "void") { if (f.status !== "open") throw new E(400, "Not open"); f.status = "void"; }
    if (!m[2] && metodo === "POST") f.due_date = Number(p.get("due_date"));
    return f;
  }
  throw new E(404, `Ruta sin imitar: ${metodo} ${ruta}`);
}
/** Servicios de avisos de los teléfonos: `contesta(url)` da el estado con que responden. */
const PUSH = { recibidos: [], contesta: null };
globalThis.fetch = async (url, { method, headers, body, redirect }) => {
  const u = new URL(url);
  if (/^(fcm\.googleapis\.com|web\.push\.apple\.com)$/.test(u.hostname)) {
    const estado = PUSH.contesta?.(url) ?? 201;
    PUSH.recibidos.push({ url, metodo: method, cabeceras: headers, cuerpo: body, desvio: redirect });
    return new Response(null, { status: estado });
  }
  if (u.origin !== "https://api.stripe.com") throw new Error(`Llamada inesperada a ${u.origin}`);
  const p = new URLSearchParams(method === "GET" ? u.search : body);
  const llamada = { metodo: method, ruta: u.pathname, p, version: headers["Stripe-Version"], clave: headers["Idempotency-Key"] };
  S.llamadas.push(llamada);
  await new Promise((r) => setImmediate(r));
  await S.pausa?.(llamada); // para acomodar solicitudes en un orden exacto
  const responder = (d, estado = 200) => new Response(JSON.stringify(d), { status: estado });
  if (S.falla?.(llamada)) return responder({ error: { message: "Fallo simulado de Stripe" } }, 500);
  if (S.prohibe?.(llamada)) return responder({ error: { message: "The provided key does not have the required permissions for this endpoint" } }, 403);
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
/** Con la revisión del día ya hecha, para que no se mezcle con lo que se prueba; `porRevisar` la deja pendiente. */
function entorno(extra = {}) {
  const env = { DB: new D1(), STRIPE_SECRET_KEY: LLAVE.prueba, STRIPE_WEBHOOK_SECRET: FIRMA, ...extra };
  env.DB.filas("INSERT INTO ajustes VALUES ('mantenimiento', ?)", hoyMexico());
  return env;
}
const porRevisar = (env) => env.DB.filas("DELETE FROM ajustes WHERE clave = 'mantenimiento'");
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
  ["payment", "pay", "en", "card", "false", "vicente-diablo-propina", "vicente-diablo", "propina", "vicente-diablo", "VICENTE DIABLO", "inclusive", null]);
  es("direcciones", [q.get("success_url"), q.get("cancel_url")], [`${ORIGEN}/gracias/?sesion={CHECKOUT_SESSION_ID}`, `${ORIGEN}/?importe=700&moneda=usd#donar`]);
  es("aviso en dólares", [/SISDIG VICENTE DIABLO/, /Mexican bank/].map((x) => x.test(q.get("custom_text[submit][message]"))), [true, true]);
  const euros = await p({ importe: 1500, moneda: "eur", idioma: "nl" });
  const { p: e } = S.llamadas.at(-1);
  es("en euros", [euros.estado, e.get("line_items[0][price_data][currency]"), e.get("line_items[0][price_data][unit_amount]"), e.get("cancel_url")], [200, "eur", "1500", `${ORIGEN}/?importe=1500&moneda=eur#donar`]);
  for (const [idioma, frase] of [["es", "regresa y elige pesos, porque no se le puede cobrar en otra moneda."], ["en", "choose pesos. It can’t be charged in another currency."],
    ["nl", "want in een andere valuta afschrijven kan niet."], ["fr", "choisis les pesos. Elle ne peut pas être débitée dans une autre devise."]]) {
    await p({ importe: 1500, moneda: "eur", idioma });
    es(`aviso en euros, en ${idioma}`, S.llamadas.at(-1).p.get("custom_text[submit][message]").endsWith(frase));
  }
  await p({ importe: 6000, moneda: "mxn", idioma: "xx" });
  es("aviso en pesos, en español", S.llamadas.at(-1).p.get("custom_text[submit][message]"), "Cobra Sistemas Digitales por encargo de Vicente. En tu estado de cuenta aparece como SISDIG VICENTE DIABLO.");
  for (const [idioma, frase] of [["en", "Sistemas Digitales collects the payment on Vicente’s behalf. Your statement will show SISDIG VICENTE DIABLO."], ["nl", "Sistemas Digitales int de betaling namens Vicente. Op je afschrift staat SISDIG VICENTE DIABLO."],
    ["fr", "Sistemas Digitales encaisse le paiement pour le compte de Vicente. Le relevé indiquera SISDIG VICENTE DIABLO."]]) {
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
  for (const [ruta, datos, tope] of [["/api/mensaje", { mensaje: "x" }, 60], ["/api/cotizacion", { c: "x" }, 10], ["/api/reserva", {}, 6], ["/api/propuesta", {}, 6], ["/api/panel/entrar", { token: "x" }, 10]]) {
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
  // El aviso de Stripe se retrasa y la página de gracias no llegó a contarla: el mensaje la registra y avisa.
  const otra = (await pedir(env, "POST", "/api/propina", { datos: { importe: 20000, moneda: "mxn" } })).d.url.split("/").pop();
  pagar(otra); AVISOS.length = 0;
  es("el mensaje también registra y avisa", [(await pedir(env, "POST", "/api/mensaje", { datos: { sesion: otra, mensaje: "Hola" } })).estado, AVISOS.map((x) => x.tipo)], [200, ["propina"]]);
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
  es("pie de la factura, con la dirección de su contrato", [f.footer, f.statement_descriptor],
    [`Cobra Sistemas Digitales por encargo de Vicente. En tu estado de cuenta aparece como SISDIG VICENTE DIABLO. Tu contrato está en ${ORIGEN}/cotizacion/?c=${id} y las condiciones en ${ORIGEN}/legal/terminos/`, "SISDIG VICENTE DIABLO"]);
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
  es("fecha bloqueada", (await panel("POST", "cotizacion", COTIZACION)).d, { error: "fecha_ocupada", ocupadas: [FECHA] });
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
  env.DB.falla = (q) => { if (q.includes("SET estado = ?1, sesion")) { env.DB.falla = null; env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ?", m); } return false; };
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
  S.falla = (l) => { if (l.metodo === "POST" && l.ruta === "/v1/checkout/sessions") env.DB.filas("INSERT INTO bloqueos (fecha) VALUES (?)", sumarDias(FECHA, 2)); return false; };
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
  es("sin pagos", [(await cancelar(a)).d, S.llamadas.length, estadoDe(env, a).estado], [{ ok: true, devolver: 0, compensar: 0, por_cobrar: false }, 0, "cancelada"]);
  const b = await crear(1);
  const sb = await abrirPago(env, b, "192.0.2.11");
  es("cierra la página de pago", [(await cancelar(b)).d.devolver, sb.status], [0, "expired"]);
  const c = await crear(2);
  const sc = await abrirPago(env, c, "192.0.2.12");
  await pagado(env, pagar(sc.id));
  es("anula la factura y avisa que hay que devolver", [(await cancelar(c)).d, S.facturas.get(estadoDe(env, c).factura).status, estadoDe(env, c).estado], [{ ok: true, devolver: 500_001, compensar: 0, por_cobrar: false }, "void", "cancelada"]);
  await pagado(env, sc);
  es("un webhook repetido no la revive", [estadoDe(env, c).estado, S.facturas.size], ["cancelada", 1]);
  es("la fecha queda libre", (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 2) })).estado, 200);
  es("repetir es inofensivo", (await cancelar(c)).d, { ok: true, devolver: 500_001, compensar: 0, por_cobrar: false });
  // Pagó justo antes de cancelar y el webhook llega después.
  const d = await crear(3);
  const sd = await abrirPago(env, d, "192.0.2.13");
  pagar(sd.id);
  es("pago en camino", (await cancelar(d)).d.devolver, 500_001);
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
  es("saldo pagado de una cancelada: sigue cancelada y ese saldo se devuelve", [estadoDe(env, g).estado, estadoDe(env, g).por_devolver], ["cancelada", 500000]);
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
    ["POST", "ajustes"], ["POST", "acceso"], ["DELETE", "dispositivo"], ["POST", "cuestionario"], ["DELETE", "cuestionario"], ["POST", "mover"], ["POST", "olvidar"], ["POST", "salir"],
    ["POST", "propuesta"], ["DELETE", "propuesta"], ["GET", "avisos"], ["POST", "avisos"], ["DELETE", "avisos"]]) {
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
  es("el enlace anterior deja de servir", [(await cues("GET", q1)).estado, (await cues("GET", q2)).d, (await pedir(env, "GET", "/api/cuestionario")).estado], [401, { respuestas: {}, terminado: false, borra: null }, 401]);
  const guardar = async (cambios, extra) => (await cues("PUT", q2, { datos: { cambios, ...extra } })).estado;
  const leer = async () => (await cues("GET", q2)).d;
  es("primer guardado, sin nulos", [await guardar({ trato: { op: "Corregir", texto: "viejo" }, nada: null }), (await leer())], [200, { respuestas: { trato: { op: "Corregir", texto: "viejo" } }, terminado: false, borra: null }]);
  await Promise.all([guardar({ tabla: "Escrito en Safari" }), guardar({ _paso: "nombre" })]);
  const juntas = (await leer()).respuestas; // llegan a la vez: el orden puede variar
  es("dos ventanas no se borran", [juntas.trato, juntas.tabla, juntas._paso], [{ op: "Corregir", texto: "viejo" }, "Escrito en Safari", "nombre"]);
  await guardar({ trato: { op: "Sí" }, tabla: null, ocupado: [{ fecha: FECHA }] }, { terminado: true });
  es("cada pregunta se reemplaza entera y null la quita", await leer(), { respuestas: { trato: { op: "Sí" }, _paso: "nombre", ocupado: [{ fecha: FECHA }] }, terminado: true, borra: sumarDias(hoyMexico(), 60) });
  await guardar({ ocupado: [] }, { terminado: false });
  es("terminado no se quita", await leer(), { respuestas: { trato: { op: "Sí" }, _paso: "nombre", ocupado: [] }, terminado: true, borra: sumarDias(hoyMexico(), 60) });
  es("200 KB en total, no por envío", [await guardar({ formatos: "x".repeat(120000) }), await guardar({ permiso: "ñ".repeat(43000) }), await guardar({ fotos: "x".repeat(205000) }), "permiso" in (await leer()).respuestas], [200, 413, 413, false]);
  es("lleno, se puede acortar", [await guardar({ formatos: "corto" }), (await leer()).respuestas.formatos], [200, "corto"]);
  es("cambios que no son objeto", [await guardar([1]), await guardar(undefined), await guardar("x")], [422, 422, 422]);
  es("en el panel", Object.keys((await datos()).cuestionario), ["respuestas", "actualizado", "terminado", "personales"]);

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
  formatos: { solo: { horas: 1, musicos: 1 }, duo: { horas: 2, musicos: 2 }, trio: { horas: 2, musicos: 3 }, banda: { horas: 3, musicos: 4 } },
  precios: { costa: { solo: 700001, duo: null, trio: null, banda: 2000000 }, mexico: { solo: null, duo: null, trio: null, banda: null }, europa: { solo: 70000, duo: null, trio: null, banda: null } },
  cambio: { usd: 1850, eur: 2150 }, sonido: "cliente",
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
    "nada": null, "lista": [], "vacías": {}, "sin formatos": con((t) => { delete t.formatos; }), "falta un formato que se ofrece": con((t) => { delete t.formatos.banda; }),
    "0 horas": con((t) => { t.formatos.solo.horas = 0; }), "13 horas": con((t) => { t.formatos.solo.horas = 13; }), "un cuarto de hora": con((t) => { t.formatos.solo.horas = 1.25; }), "12 horas y media": con((t) => { t.formatos.solo.horas = 12.5; }), "horas en texto": con((t) => { t.formatos.solo.horas = "2"; }),
    "0 músicos": con((t) => { t.formatos.banda.musicos = 0; }), "16 músicos": con((t) => { t.formatos.banda.musicos = 16; }), "músico y medio": con((t) => { t.formatos.banda.musicos = 1.5; }),
    "falta un precio de lo que se ofrece": con((t) => { delete t.precios.mexico.banda; }), "falta una zona": con((t) => { delete t.precios.mexico; }), "precio en texto": con((t) => { t.precios.costa.solo = "600000"; }),
    "precio con decimales": con((t) => { t.precios.costa.solo = 600000.5; }), "precio negativo": con((t) => { t.precios.costa.solo = -600000; }), "precio 0": con((t) => { t.precios.costa.solo = 0; }),
    "menos de lo que se cobra": con((t) => { t.precios.costa.solo = 1999; }), "más del tope": con((t) => { t.precios.costa.solo = 50_000_001; }),
    "en pesos no se podría cobrar": con((t) => { t.precios.europa.solo = 150; t.cambio.eur = 500; }), "en pesos pasa del tope de Stripe": con((t) => { t.precios.europa.solo = 50_000_000; }),
    "ningún precio": con((t) => { t.precios.costa = t.precios.europa = { solo: null, duo: null, trio: null, banda: null }; }),
    "sin cambio": con((t) => { delete t.cambio.usd; }), "dólar a 4.99": con((t) => { t.cambio.usd = 499; }), "euro a 100.01": con((t) => { t.cambio.eur = 10001; }), "cambio con decimales": con((t) => { t.cambio.eur = 2150.5; }),
  };
  es("no valen", Object.entries(malas).filter(([, t]) => tarifasValidas(t) !== null).map(([que]) => que), []);
  es("los límites sí", [con((t) => { t.precios.costa.solo = 2000; }), con((t) => { t.precios.costa.solo = 50_000_000; }), con((t) => { t.formatos.solo = { horas: 12, musicos: 15 }; }), con((t) => { t.formatos.solo.horas = 0.5; }), con((t) => { t.cambio = { usd: 500, eur: 10000 }; })].map((t) => tarifasValidas(t) !== null), Array(5).fill(true));
  // Lo que no se ofrece no estorba para guardar, y las guardadas antes de que hubiera trío siguen valiendo.
  const antiguas = con((t) => { delete t.formatos.trio; for (const z of Object.values(t.precios)) delete z.trio; });
  es("sin trío, como se guardaban antes", tarifasValidas(antiguas), TARIFAS);
  es("un formato que no se ofrece, con las horas mal o sin nada", [con((t) => { t.formatos.duo = { horas: 0, musicos: null }; }), con((t) => { delete t.formatos.duo; delete t.precios.costa.duo; delete t.precios.mexico.duo; delete t.precios.europa.duo; })].map((t) => tarifasValidas(t)?.formatos.duo), Array(2).fill({ horas: 2, musicos: 2 }));
  const palabras = (idioma, horas, formato = "trio", musicos = 3) => describir(idioma, { region: "costa", formato, horas, musicos });
  es("trío y medias horas, en español", [0.5, 1, 1.5, 2.5].map((h) => palabras("es", h)), ["media hora", "1 hora", "1 hora y media", "2 horas y media"].map((h) => `Vicente en trío, ${h}, en la costa de Oaxaca.`));
  es("en inglés", [0.5, 1, 1.5].map((h) => palabras("en", h)), ["half an hour", "1 hour", "1.5 hours"].map((h) => `Vicente as a trio, ${h}, on the coast of Oaxaca.`));
  es("en neerlandés", [0.5, 1, 1.5, 2.5].map((h) => palabras("nl", h)), ["een half uur", "1 uur", "anderhalf uur", "2,5 uur"].map((h) => `Vicente als trio, ${h}, aan de kust van Oaxaca.`));
  es("en francés", [0.5, 1, 1.5, 2.5].map((h) => palabras("fr", h)), ["une demi-heure", "1 heure", "1 heure et demie", "2 heures et demie"].map((h) => `Vicente en trio, ${h}, sur la côte d’Oaxaca.`));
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
  es("en las tres monedas, con trío; Europa no se publica sin temporada", [p.precios.costa.solo, p.precios.costa.trio.mxn, p.precios.mexico.trio.mxn, p.precios.europa], [{ mxn: 600000, usd: 34000, eur: 29000 }, 1350000, 1950000, { solo: null, duo: null, trio: null, banda: null }]);
  await panel("POST", "bloqueo", { desde: FECHA, abierto: "europa" });
  es("con temporada, sí", [(await reserva()).precios.europa.solo, (await reserva()).precios.europa.trio.eur], [{ mxn: 1260000, usd: 70000, eur: 60000 }, 135000]);
  es("guarda", [await guardar(TARIFAS), (await ajustes()).tarifas], [[200, { ok: true }], TARIFAS]);
  const g = await reserva();
  es("la portada usa los guardados", [g.prueba, g.formatos.solo, g.precios], [false, { horas: 1, musicos: 1 }, {
    costa: { solo: { mxn: 700001, usd: 38000, eur: 33000 }, duo: null, trio: null, banda: { mxn: 2000000, usd: 109000, eur: 94000 } },
    mexico: { solo: null, duo: null, trio: null, banda: null },
    europa: { solo: { mxn: 1505000, usd: 82000, eur: 70000 }, duo: null, trio: null, banda: null },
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
  es("detalle", c.detalle, "Vicente con banda (4 músicos), 3 horas, en la costa de Oaxaca. El sonido lo lleva Vicente.");
  const visto = (await pedir(env, "GET", `/api/cotizacion?c=${r.d.id}`)).d;
  es("el cliente la ve, sin correo ni teléfono", [visto.total, visto.saldo, visto.abierto, visto.ocupada, /correo|954|ejemplo|clave/.test(JSON.stringify(visto))], [1800000, 900000, true, false, false]);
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

  // Otras monedas, idiomas y formatos. Europa, en días de temporada.
  let n = 10;
  await panel("POST", "bloqueo", { desde: sumarDias(FECHA, 12), abierto: "europa" });
  await panel("POST", "bloqueo", { desde: sumarDias(FECHA, 14), abierto: "europa" });
  for (const [idioma, extra, detalle] of [
    ["en", { formato: "duo", moneda: "usd", total: 53000 }, "Vicente as a duo, 2 hours, on the coast of Oaxaca. Vicente brings the sound system."],
    ["nl", { region: "europa", formato: "banda", moneda: "eur", total: 180000 }, "Vicente met band (4 muzikanten), 3 uur, in Europa. Vicente neemt het geluid mee."],
    ["fr", { region: "mexico", formato: "banda", moneda: "eur", total: 124000, fecha: sumarDias(FECHA, 40) }, "Vicente avec son groupe (4 musiciens), 3 heures, au Mexique. Vicente apporte la sono."],
    ["xx", { region: "europa", formato: "solo", moneda: "mxn", total: 1260000 }, "Vicente solo, 2 horas, en Europa. El sonido lo lleva Vicente."],
  ]) {
    const x = await reservar(env, { idioma, fecha: sumarDias(FECHA, ++n), ...extra, clave: undefined, hora: undefined });
    const f = estadoDe(env, x.d.id);
    es(`detalle en ${idioma}`, [f.detalle, f.hora, paginaDe(x).amount_total, paginaDe(x).currency], [detalle, "", extra.total / 2, extra.moneda]);
  }
  const { cotizaciones } = (await panel("GET", "datos")).d;
  es("en el panel, el detalle se lee en español", ["en", "nl", "fr"].map((i) => cotizaciones.find((c) => c.idioma === i).detalle),
    ["Vicente a dúo, 2 horas, en la costa de Oaxaca. El sonido lo lleva Vicente.", "Vicente con banda (4 músicos), 3 horas, en Europa. El sonido lo lleva Vicente.", "Vicente con banda (4 músicos), 3 horas, en México. El sonido lo lleva Vicente."]);
  es("y el de las cotizaciones del panel no cambia", cotizaciones.find((c) => c.origen === "panel").detalle, COTIZACION.detalle);
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  const impar = await reservar(env, { formato: "solo", total: 700001, fecha: sumarDias(FECHA, 20), clave: undefined });
  es("total impar: anticipo hacia arriba, y una hora en singular", [paginaDe(impar).amount_total, estadoDe(env, impar.d.id).detalle], [350001, "Vicente solo, 1 hora, en la costa de Oaxaca. El sonido lo pone quien contrata."]);
});

await grupo("reserva: datos, trampa, precio, fechas y cobros cerrados", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const campos = async (x) => { const r = await reservar(env, x); return r.estado === 422 ? r.d.campos : r.d; };
  S.llamadas = [];
  es("todo mal", (await pedir(env, "POST", "/api/reserva", { datos: {} })).d, { error: "datos", campos: ["region", "formato", "moneda", "fecha", "lugar", "nombre", "correo", "telefono", "acepto"] });
  for (const [x, esperado] of [
    [{ region: "constructor" }, "region"], [{ region: ["costa"] }, "region"], [{ formato: "cuarteto" }, "formato"], [{ moneda: "gbp" }, "moneda"], [{ fecha: "2027-02-30" }, "fecha"], [{ hora: "25:00" }, "hora"],
    [{ lugar: "x" }, "lugar"], [{ nombre: " A " }, "nombre"], [{ correo: "ana@gmail" }, "correo"], [{ acepto: "true" }, "acepto"],
    [{ telefono: "954 123" }, "telefono"], [{ telefono: "" }, "telefono"], [{ telefono: 9541234567 }, "telefono"], [{ telefono: "1234567890123456" }, "telefono"], [{ telefono: `${" -".repeat(15)}9541234567` }, "telefono"],
  ]) es(`rechaza ${JSON.stringify(x)}`, await campos(x), [esperado]);
  es("trampa para robots", [(await reservar(env, { sitio: "http://spam.test" })).d, (await reservar(env, { sitio: "x" })).estado], [{ error: "solicitud" }, 400]);
  for (const total of [1799999, 0, "1800000", undefined, null]) es(`precio distinto (${total})`, await campos({ total }), { error: "precio", total: 1800000, horas: 3, musicos: 4, sonido: "incluido" });
  es("el precio de otra moneda", await campos({ moneda: "usd" }), { error: "precio", total: 100000, horas: 3, musicos: 4, sonido: "incluido" });
  const hoy = hoyMexico();
  es("fechas fuera de rango", [await campos({ fecha: sumarDias(hoy, 14) }), await campos({ fecha: sumarDias(hoy, 541) }), await campos({ fecha: "2020-01-01" })], Array(3).fill({ error: "fecha_fuera" }));
  es("nada de eso llega a Stripe ni crea filas", [S.llamadas.length, filasDe(env).length], [0, 0]);
  es("los dos extremos sí", [(await reservar(env, { fecha: sumarDias(hoy, 15), clave: undefined })).estado, (await reservar(env, { fecha: sumarDias(hoy, 540), clave: undefined })).estado], [200, 200]);

  // El precio cambia con la página abierta.
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  es("precio nuevo", await campos({}), { error: "precio", total: 2000000, horas: 3, musicos: 4, sonido: "cliente" });
  await panel("POST", "ajustes", { tarifas: con((t) => { t.formatos.banda = { horas: 1, musicos: 2 }; }) });
  es("mismo precio, pero menos horas o músicos de los que vio", [await campos({ total: 2000000, horas: 3 }), await campos({ total: 2000000, horas: 1, musicos: 4 }), await campos({ total: 2000000, horas: null })],
    Array(3).fill({ error: "precio", total: 2000000, horas: 1, musicos: 2, sonido: "cliente" }));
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
  es("llave real con precios: el de prueba no pasa y el guardado sí", [(await reservar(real)).d, paginaDe(await reservar(real, { total: 2000000 })).amount_total], [{ error: "precio", total: 2000000, horas: 3, musicos: 4, sonido: "cliente" }, 1000000]);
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
    [true, 1, otroDia, 34000, 17000, "usd", "Ana L.", "9541234567", "en", "Vicente solo, 2 hours, on the coast of Oaxaca. Vicente brings the sound system.", SANA]);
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
  const antes = filasDe(env), FECHA_VIEJA = sumarDias(FECHA, 9);
  env.DB.filas("INSERT INTO bloqueos (fecha, motivo) VALUES (?, 'Familia')", FECHA_VIEJA);
  env.DB.filas("INSERT INTO propinas (id, creado, importe, moneda) VALUES ('cs_test_antigua0001', ?, 5000, 'mxn')", haceDias(9));
  resto.forEach((f) => env.DB.migrar(f));
  es("conserva todo y completa lo nuevo", filasDe(env), antes.map((f) => ({ ...f, telefono: "", origen: "panel", clave: null, region: "", formato: "", horas: 0, musicos: 0,
    devuelto: 0, disputa: null, disputa_estado: null, disputa_vence: null, saldo_pago: null, saldo_devuelto: 0, saldo_disputa: null, saldo_disputa_estado: null, saldo_disputa_vence: null,
    devuelto_el: null, sonido: "", condiciones: null, recordado: null, factura_fallo: null, por_cobrar: 0, cancelo: "", por_devolver: 0, compensar: 0, movido: null, fiscal: null })));
  es("los días bloqueados siguen cerrados para todos, y las propinas, completas", [env.DB.filas("SELECT * FROM bloqueos"), env.DB.filas("SELECT importe, pago, devuelto, disputa FROM propinas")],
    [[{ fecha: FECHA_VIEJA, motivo: "Familia", abierto: "" }], [{ importe: 5000, pago: null, devuelto: 0, disputa: null }]]);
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
  after(...n) { for (const x of n) x.padre = this.padre; this.padre.hijos.splice(this.padre.hijos.indexOf(this) + 1, 0, ...n); }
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
  get form() { let x = this.padre; while (x && x.tag !== "form") x = x.padre; return x; }
  dispatchEvent(e) { this.emitir(e.type); }
  focus() {} scrollIntoView() {} showModal() { this.abierto = true; } close() { this.abierto = false; this.onclose?.(); }
}
const [PREGUNTAS_JS, SOLO_PANEL_JS] = ["preguntas", "panel"].map((f) => readFileSync(join(RAIZ, `sitio/assets/js/${f}.js`), "utf8"));
const PANEL_JS = ["const window = globalThis;", PREGUNTAS_JS, "Object.assign(window, lee);", SOLO_PANEL_JS].join("\n"); // el mismo orden que en la página
/** Abre un apartado del panel con los datos de la API. `lee` cambia funciones de preguntas.js y `navegador` es el aparato desde el que se abre. */
async function pantalla(env, panel, hash, lee = {}, navegador = navigator) {
  const documento = new Nodo("document");
  for (const id of ["contenido", "menu", "voz", "confirmar", "confirmar-titulo", "confirmar-texto", "confirmar-si", "confirmar-no"]) { const n = new Nodo(); n.setAttribute("id", id); documento.append(n); }
  Object.assign(documento, { createElement: (t) => new Nodo(t), getElementById: (id) => documento.querySelector(`#${id}`), body: new Nodo("body"), activeElement: null });
  let pendientes = 0;
  const red = { corta: null, lecturas: 0, enviado: [] }; // «GET» o «escribir»: esa solicitud sí llega al servidor, pero su respuesta se pierde
  const buscar = async (ruta, { method, body }) => {
    pendientes++; red.lecturas += method === "GET" ? 1 : 0;
    if (method !== "GET") red.enviado.push({ metodo: method, ruta, datos: JSON.parse(body) });
    try {
      const r = await pedir(env, method, ruta, { datos: body && JSON.parse(body), cookie: panel.cookie });
      if (red.corta === (method === "GET" ? "GET" : "escribir")) throw new TypeError("Failed to fetch"); 
      return { ok: r.estado < 400, status: r.estado, json: async () => r.d };
    } finally { pendientes--; }
  };
  const lugar = { hash, pathname: "/panel/", origin: ORIGEN }, oyentes = {};
  const calma = async () => { for (let quieto = 0; quieto < 10; quieto = pendientes ? 0 : quieto + 1) await new Promise((r) => setImmediate(r)); };
  new Function("document", "location", "history", "fetch", "addEventListener", "scrollTo", "scrollY", "CSS", "lee", "navigator", "FormData", PANEL_JS)(
    documento, lugar, { replaceState() {} }, buscar, (t, f) => { oyentes[t] = f; }, () => {}, 0, { escape: (x) => x }, lee, navegador,
    class { constructor(f) { this.f = f; } * [Symbol.iterator]() { for (const n of this.f.todos()) if (n.atributos.name && /^(input|select|textarea)$/.test(n.tag)) yield [n.atributos.name, n.value]; } });
  await calma();
  const $ = (s) => documento.querySelector(s);
  return {
    $, red, lugar, texto: (s) => $(s)?.hidden === false ? $(s).textContent : null,
    escribir(campos) { for (const [id, v] of Object.entries(campos)) { $(`#${id}`).value = v; $(`#${id}`).emitir("input"); } },
    async tocar(s, tipo = "click") { (typeof s === "string" ? $(s) : s).emitir(tipo); await calma(); },
    async ir(nuevo) { lugar.hash = nuevo; oyentes.hashchange(); await calma(); },
    async volver() { documento.emitir("visibilitychange"); await calma(); },
    /** Toca algo que pide confirmar y contesta; devuelve lo que se le advirtió. */
    async confirmar(s, tipo = "click", si = true) { // `si` también puede decir qué botones, en orden
      await this.tocar(s, tipo);
      if (!$("#confirmar").abierto) throw new Error(`${s} no pidió confirmar`);
      const texto = `${$("#confirmar-titulo").textContent} ${$("#confirmar-texto").textContent}`;
      if (typeof si === "string") { // «vicente otra»: quién canceló y qué botón del segundo aviso
        const dichos = [texto];
        for (const boton of si.split(" ")) { await this.tocar(`#confirmar-${boton}`); dichos.push($("#confirmar-texto").textContent); }
        return dichos.slice(0, -1).join(" ");
      }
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
  await contesta({ formatos: { ops: ["Solo"] }, horas: { solo: "2 horas" }, precio_costa: { solo: "6000", banda: "9000" }, trato: { ok: false, dato: ["Lo que se le mostró."], texto: "La mitad me parece mucho" } });
  const avisa = async () => (await pantalla(env, panel, "#hoy")).$("#contenido").textContent.includes("Vicente no ha dicho que sí al trato");
  es("avisa que no aceptó el trato", await avisa(), true);
  const leido = (await pantalla(env, panel, "#ajustes")).$("#contenido").textContent;
  es("sus respuestas, con lo que se le mostró y sin precios de lo que no ofrece",
    ["Solo, $6,000", "Solo, 2 horas", "Lo que se le mostró.", "La mitad me parece mucho", "$9,000"].map((t) => leido.includes(t)), [true, true, true, true, false]);
  await contesta({ trato: { ok: true, dato: ["Lo que se le mostró."] } });
  es("al aceptarlo deja de avisar", await avisa(), false);
});

/** El enlace de WhatsApp de una ficha o, si no tiene, el primero de sus botones. */
const porWhatsapp = (n) => { const enlaces = n.querySelectorAll(".acciones a"); return enlaces.find((a) => a.atributos.href.startsWith("https://wa.me/")) || enlaces[0]; };

await grupo("pantalla del panel: reservas del sitio", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (n) => sumarDias(FECHA, n);
  const ficha = (p, id) => { const n = p.$(`#c-${id}`), a = porWhatsapp(n), u = new URL(a.atributos.href, ORIGEN); return [n.querySelector(".como").textContent, a.textContent, u.host === "wa.me" ? u.pathname : u.hash]; };
  const mensaje = (p, id) => new URL(porWhatsapp(p.$(`#c-${id}`)).atributos.href).searchParams.get("text");

  // Ana reserva dos veces el mismo día y paga una; Beto se quedó sin el día.
  const [ana1, beto, ana2] = [await reservar(env, { clave: undefined }), await reservar(env, { clave: undefined, nombre: "Beto", correo: "beto@ejemplo.com", telefono: "9540000000" }), await reservar(env, { clave: undefined, correo: "otro@ejemplo.com", telefono: "954 123 4567" })];
  await pagado(env, pagar(paginaDe(ana2).id));
  // Tom: 10 dígitos, en inglés y en dólares. Sanne: con clave de país.
  const tom = await reservar(env, { clave: undefined, fecha: dia(1), idioma: "en", moneda: "usd", total: 100000, nombre: "Tom", telefono: "(212) 555-0142" });
  await panel("POST", "bloqueo", { desde: dia(2), abierto: "europa" });
  const sanne = await reservar(env, { clave: undefined, fecha: dia(2), idioma: "nl", region: "europa", moneda: "eur", total: 180000, nombre: "Sanne", telefono: "+31 6 12345678" });
  const eva = await reservar(env, { clave: undefined, fecha: dia(3), nombre: "Eva", telefono: "9541112233" });
  let p = await pantalla(env, panel, "#contratos");
  es("quien ya pagó con otra reserva no recibe «busquemos otra fecha»", ficha(p, ana1.d.id), ["Desde el sitio · sin pagarYa apartó esta fecha con otra reserva", "Ver la que pagó", `#contratos/${ana2.d.id}`]);
  es("a otra persona sí se le ofrece otra", ficha(p, beto.d.id), ["Desde el sitio · sin pagarEsa fecha ya no está libre", "Ofrecerle otra fecha por WhatsApp", "/529540000000"]);
  const avisa = (id) => p.$(`#c-${id}`).textContent.includes("no trae la clave de país");
  es("avisa si la clave de México puede no ser la suya", [ficha(p, tom.d.id)[2], avisa(tom.d.id), ficha(p, sanne.d.id)[2], avisa(sanne.d.id), ficha(p, eva.d.id)[2], avisa(eva.d.id)], ["/522125550142", true, "/31612345678", false, "/529541112233", false]);
  es("qué incluye, en español", [...p.$(`#c-${sanne.d.id}`).querySelectorAll("dd")].map((x) => x.textContent).includes("Vicente con banda (4 músicos), 3 horas, en Europa. El sonido lo lleva Vicente."));
  es("su enlace sirve", mensaje(p, eva.d.id).endsWith(`/cotizacion/?c=${eva.d.id}`));
  es("el correo, que es lo que promete la página, va primero", p.$(`#c-${eva.d.id}`).querySelectorAll(".acciones a").slice(0, 2).map((a) => [a.textContent, a.atributos.class]), [["Escribirle por correo", "boton"], ["Escribirle por WhatsApp", "boton-claro"]]);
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
  const guardar = async (cambio) => { p.escribir({ "horas-solo": "2", "musicos-solo": "1", "costa-solo": "6000", "cambio-usd": cambio, "cambio-eur": "21", sonido: "incluido" }); await p.tocar("#b-tarifas form", "submit"); return [p.texto("#cambio-usd-falla"), p.texto("#b-tarifas .resultado")]; };
  const guardado = async () => (await panel("GET", "datos")).d.ajustes.tarifas?.cambio.usd;
  const LISTO = "Precios guardados. Falta encender los cobros para que la gente reserve en el sitio.";
  for (const [escrito, centavos] of [["18.4523", 1845], ["18,45", 1845], ["$ 18.5", 1850], ["19", 1900]]) es(`cambio «${escrito}»`, [await guardar(escrito), await guardado()], [[null, LISTO], centavos]);
  es("no se entiende: dice cómo escribirlo y quita el aviso anterior", await guardar("18.4.5"), ["Escribe solo la cantidad, por ejemplo 18.45.", null]);
  es("fuera de rango: dice el rango", [await guardar("1845"), await guardar("4.99"), await guardado()], [["Va de 5 a 100 pesos.", null], ["Va de 5 a 100 pesos.", null], 1900]);
  await guardar("18.45");
  const pregunta = await p.confirmar("[data-foco=cobros]", "click", false);
  es("antes de encender dice lo que falta y pide confirmar", [/^¿Encender los cobros\?/.test(pregunta), pregunta.includes("Vicente no ha mandado el cuestionario."), pregunta.includes("No has guardado sus precios"), (await panel("GET", "datos")).d.cobros], [true, true, false, false]);
  // Lo que contestó Vicente y la reserva en línea todavía no aplica.
  const contesto = (r) => { env.DB.filas("DELETE FROM cuestionario"); env.DB.filas("INSERT INTO cuestionario (id, respuestas, actualizado, terminado) VALUES (1, ?, ?, ?)", JSON.stringify(r), new Date().toISOString(), new Date().toISOString()); };
  const dice = async (r) => { contesto(r); return (await pantalla(env, panel, "#ajustes")).confirmar("[data-foco=cobros]", "click", false); };
  const cuida = await dice({ rebaja: { ops: ["De lunes a jueves", "A quien ya me contrató antes", "Si pagan todo al apartar"], cuanto: "10 %" }, fechas_altas: { ops: ["Ninguna"], adelante: "5 % más" }, zona_costa: { ops: ["Huatulco", "Chacahua y Río Grande"], resto: "No voy" } });
  es("descuentos, 2028 y hasta dónde vale su precio de la costa", ["Vicente descuenta 10 % de lunes a jueves, a quien ya lo contrató antes y si pagan todo al apartar, y en línea se aparta al precio normal.", "Para fechas de 2028 Vicente cobra 5 % más, y en línea se aparta al precio de hoy.", "Vicente solo lo da en Puerto Escondido, Huatulco y Chacahua y Río Grande."].map((x) => cuida.includes(x)), [true, true, true]);
  const nada = await dice({ rebaja: { ops: ["Ninguno"] }, fechas_altas: { ops: ["Ninguna"], adelante: "Lo mismo" }, zona_costa: { ops: ["Chacahua y Río Grande", "Mazunte, San Agustinillo y Zipolite", "Puerto Ángel y Pochutla", "Huatulco", "Pinotepa Nacional", "Oaxaca de Juárez"] } });
  es("si no hay nada que cuidar, no lo dice", /descuenta|2028|solo lo da/.test(nada), false);
  env.DB.filas("DELETE FROM cuestionario");
  await p.confirmar("[data-foco=cobros]");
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
  es("aunque la fecha pase, mientras no se le devuelva: no", await olvidar({ contrato: c }), [409, "estado"]);
  await panel("POST", "cancelar", { id: c, resuelto: true });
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
  await guardar(t, { contacto: { correo: "x@ejemplo.mx" } });
  await guardar(t, { sonido: "Sí" }, { terminado: true });
  const antes = (await datos()).cuestionario;
  await new Promise((f) => setTimeout(f, 5));
  await guardar(t, { _paso: "nombre" });
  es("volver a mirarlo no es cambiar una respuesta", [antes.actualizado === antes.terminado, (await datos()).cuestionario.actualizado === antes.actualizado], [true, true]);
  await guardar(t, { sonido: "No" });
  const despues = (await datos()).cuestionario;
  es("corregir una respuesta sí se nota", [despues.actualizado > despues.terminado, despues.terminado === antes.terminado], [true, true]);
  es("cerrarlo", [(await panel("DELETE", "cuestionario", {})).estado, await abrir(t), (await datos()).cuestionario_enlace, (await datos()).cuestionario.respuestas.contacto?.correo], [200, 401, null, "x@ejemplo.mx"]);
});

await grupo("cuestionario: lo personal no llega al panel y se borra cuando se prometió", async () => {
  const CONTESTO = { formatos: { ops: ["Solo"] }, precio_costa: { solo: "6000" }, trato: { ok: true, dato: ["Lo que se le mostró."] }, apodo: { apodo: "Chente" }, llegaste: "Llegó cantando", cuentas: { musico: "30000" }, _paso: "algo_mas" };
  const armar = async () => {
    const env = entorno(), panel = await panelDe(env), t = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
    /* Un teléfono guarda su cookie entre una visita y otra, con el enlace que sea. */
    const telefono = () => { let cookie; return async (metodo, datos, enlace = t) => { const r = await pedir(env, metodo, "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${enlace}` }, datos, cookie }); cookie = r.cookie?.split(";")[0] || cookie; return r; }; };
    const suyo = telefono();
    const guarda = async (terminado) => (await suyo("PUT", { cambios: CONTESTO, ...(terminado && { terminado }) })).estado;
    const hay = () => Object.keys(JSON.parse(env.DB.filas("SELECT respuestas FROM cuestionario")[0].respuestas));
    const fila = (c, v) => { env.DB.filas(`UPDATE cuestionario SET ${c} = ?`, v); if (c === "terminado") { const x = JSON.parse(env.DB.filas("SELECT respuestas FROM cuestionario")[0].respuestas); for (const k of Object.keys(x._cuando || {})) x._cuando[k] = v; env.DB.filas("UPDATE cuestionario SET respuestas = ?", JSON.stringify(x)); } }, vence = (f) => env.DB.filas("UPDATE ajustes SET valor = ? WHERE clave = 'cuestionario_vence'", f);
    const otroDia = async () => { env.DB.filas("DELETE FROM ajustes WHERE clave = 'mantenimiento'"); await pedir(env, "GET", "/api/estado"); await new Promise((f) => setTimeout(f, 20)); return hay().includes("apodo"); };
    return { env, panel, suyo, telefono, guarda, hay, fila, vence, otroDia, enPanel: async () => (await panel("GET", "datos")).d.cuestionario };
  };
  const SE_QUEDA = ["formatos", "precio_costa", "trato"];

  let c = await armar();
  await c.guarda();
  let ve = await c.enPanel();
  es("el panel solo sabe cuántas son", [Object.keys(ve.respuestas).sort(), ve.personales, /Chente|cantando|30000/.test(JSON.stringify((await c.panel("GET", "datos")).d))], [["_paso", ...SE_QUEDA], { cuantas: 3, borra: null }, false]);
  es("él sí vuelve a ver todo lo suyo", Object.keys((await c.suyo("GET")).d.respuestas).length, 7);
  await c.guarda(true);
  es("al enviarlo se le dice el último día, y al panel cuándo se borra", [(await c.suyo("GET")).d.borra, (await c.enPanel()).personales], [sumarDias(hoyMexico(), 60), { cuantas: 3, borra: sumarDias(hoyMexico(), 25) }]);
  const abre = async (t) => (await c.suyo("GET", undefined, t)).d.respuestas;
  es("ya enviado, el enlace no vuelve a abrir lo personal", [Object.keys(await abre()).sort(), (await abre())._guardadas.sort()], [["_guardadas", "_paso", ...SE_QUEDA], ["apodo", "cuentas", "llegaste"]]);
  const otroEnlace = (await c.panel("POST", "cuestionario", {})).d.url.split("#")[1];
  es("tampoco uno nuevo", /Chente|cantando|30000/.test(JSON.stringify(await abre(otroEnlace))), false);
  c.fila("terminado", haceDias(23));
  es("a los 23 días sigue", await c.otroDia(), true);
  c.fila("terminado", haceDias(25));
  es("a los 25 se borra solo, aunque el enlace siga abierto", await c.otroDia(), false);
  es("lo que la página usa se queda", c.hay().sort(), ["_borradas", "_borrado", "_paso", ...SE_QUEDA]);
  ve = await c.enPanel();
  const tarde = (cambios) => pedir(c.env, "PUT", "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${otroEnlace}` }, datos: { cambios } });
  es("lo que manda una pestaña que se quedó abierta ya no entra", [(await tarde({ apodo: { cuento: "otra vez" }, formatos: { ops: ["Banda"] } })).estado, c.hay().includes("apodo"), JSON.parse(c.env.DB.filas("SELECT respuestas FROM cuestionario")[0].respuestas).formatos], [200, false, { ops: ["Banda"] }]);
  es("la que nunca contestó sí la puede contestar todavía", [(await tarde({ recuerdo: "La de Mazunte" })).estado, c.hay().includes("recuerdo"), (await c.enPanel()).personales], [200, true, { cuantas: 1, borra: sumarDias(hoyMexico(), 25) }]);
  es("y esa cuenta sus propios 25 días", [await c.otroDia(), c.hay().includes("recuerdo")], [false, true]);
  es("el panel ya no anuncia nada por usar", [ve.personales.cuantas, /^\d{4}-/.test(ve.respuestas._borrado), Boolean(ve.terminado)], [0, true, true]);

  c = await armar();
  await c.guarda(true);
  es("se borra desde el panel en cuanto se usa, una sola vez", [(await c.panel("DELETE", "cuestionario", { personal: true })).estado, c.hay().includes("llegaste"), (await c.panel("DELETE", "cuestionario", { personal: true })).estado, (await c.suyo("GET")).estado], [200, false, 409, 200]);
  await c.panel("POST", "cuestionario", {});
  es("con otro enlace no se le vuelve a preguntar lo que ya envió", c.hay().includes("_borrado"));

  // Lo que cambia después de enviarlo se borra 25 días después de ese cambio, no antes.
  c = await armar();
  await c.guarda(true); c.fila("terminado", haceDias(25)); await c.suyo("PUT", { cambios: { apodo: { cuento: "En la playa" } } });
  es("lo que cambió después de enviarlo se queda hasta que se cumpla su plazo", [await c.otroDia(), c.hay().includes("llegaste"), (await c.suyo("GET")).d.borra], [true, false, sumarDias(hoyMexico(), 60)]);

  // Dos ventanas abiertas a la vez: la que se quedó atrás no pisa lo que no ha visto.
  c = await armar();
  await c.guarda();
  const enBase = () => JSON.parse(c.env.DB.filas("SELECT respuestas FROM cuestionario")[0].respuestas), pone = async (cambios, vio, mas) => (await c.suyo("PUT", { cambios, vio, ...mas })).d;
  await pone({ precio_costa: { solo: "7000" } }, { precio_costa: [{ solo: "6000" }] });
  es("quien ya lo había visto lo cambia", enBase().precio_costa, { solo: "7000" });
  es("quien no lo ha visto recibe lo que hay y no lo pisa", [await pone({ precio_costa: { solo: "6000", duo: "9000" }, formatos: { ops: ["Solo", "Dúo"] } }, { precio_costa: [{ solo: "6000" }], formatos: [{ ops: ["Solo"] }] }, { terminado: true }), enBase().precio_costa, enBase().formatos], [{ ok: true, cambiadas: { precio_costa: { solo: "7000" } } }, { solo: "7000" }, { ops: ["Solo", "Dúo"] }]);
  es("y mientras no las junte, no queda como enviado", (await c.enPanel()).terminado, null);
  es("si ya dice lo mismo, no hay nada que juntar", await pone({ precio_costa: { solo: "7000" } }, { precio_costa: [null] }), { ok: true });
  es("lo que otra quitó también se nota", [await pone({ trato: null }, { trato: [{ ok: true, dato: ["Lo que se le mostró."] }] }), await pone({ trato: { ok: false } }, { trato: [{ dato: ["Lo que se le mostró."], ok: true }] })], [{ ok: true }, { ok: true, cambiadas: { trato: null } }]);
  es("lo personal que ve en su teléfono, igual", [await pone({ apodo: { apodo: "Vicho" } }, { apodo: [{ apodo: "Otro" }] }), enBase().apodo], [{ ok: true, cambiadas: { apodo: { apodo: "Chente" } } }, { apodo: "Chente" }]);
  const juntas = await Promise.all(Array.from({ length: 4 }, (_, i) => c.suyo("PUT", { cambios: { [["ritmo", "aviso", "viaje", "europa"][i]]: { nota: String(i) } } })));
  es("cuatro a la vez se guardan las cuatro", [juntas.map((x) => x.estado), ["ritmo", "aviso", "viaje", "europa"].every((k) => k in enBase())], [[200, 200, 200, 200], true]);

  // El enlace también lo tiene Emi: lo personal solo se abre en el teléfono donde se escribió, aunque falte enviarlo.
  c = await armar();
  await c.guarda();
  const deEmi = c.telefono(), visto = (await deEmi("GET")).d, guardado = () => JSON.parse(c.env.DB.filas("SELECT respuestas FROM cuestionario")[0].respuestas);
  es("en otro teléfono no se abre lo personal, solo dice cuál ya está", [/Chente|cantando|30000/.test(JSON.stringify(visto)), visto.respuestas._guardadas.sort(), visto.respuestas.formatos, "_de" in visto.respuestas], [false, ["apodo", "cuentas", "llegaste"], { ops: ["Solo"] }, false]);
  es("sin cookie, tampoco", /Chente|cantando|30000/.test(JSON.stringify((await c.telefono()("GET")).d)), false);
  const galleta = (await c.telefono()("GET")).cookie;
  es("la cookie solo viaja al cuestionario y no se lee desde la página", [/Path=\/api\/cuestionario;/.test(galleta), /HttpOnly; Secure; SameSite=Strict/.test(galleta)], [true, true]);
  es("en el panel no sale nada de eso", /_de|_medias|Chente/.test(JSON.stringify((await c.panel("GET", "datos")).d.cuestionario)), false);
  const segundo = (await c.panel("POST", "cuestionario", {})).d.url.split("#")[1];
  es("con otro enlace, su teléfono sí abre lo suyo y otro no", [Object.keys(await abre(segundo)).length, (await deEmi("GET", undefined, segundo)).d.respuestas._guardadas.length], [7, 3]);
  await deEmi("PUT", { cambios: { apodo: null, cuentas: { fijas: ["La temporada"] } } }, segundo);
  es("desde otro teléfono no se quita lo que ahí no se ve, y lo que se escribe se junta", [guardado().apodo, guardado().cuentas], [{ apodo: "Chente" }, { musico: "30000", fijas: ["La temporada"] }]);
  es("si se quiso quitar algo que ahí no se ve, lo dice", [(await deEmi("PUT", { cambios: { apodo: null } }, segundo)).d, (await c.suyo("PUT", { cambios: { recuerdo: null } }, segundo)).d], [{ ok: true, no_quitadas: ["apodo"] }, { ok: true }]);
  es("lo que se escribió desde dos teléfonos no se abre en ninguno", [(await abre(segundo))._guardadas, "apodo" in (await abre(segundo)), (await deEmi("GET", undefined, segundo)).d.respuestas._guardadas.sort()], [["cuentas"], true, ["apodo", "cuentas", "llegaste"]]);
  es("y sigue sin abrirse ahí", "cuentas" in (await deEmi("GET", undefined, segundo)).d.respuestas, false);
  await c.suyo("PUT", { cambios: { cuentas: { musico: null, fijas: ["La temporada"] }, llegaste: null } }, segundo);
  es("en el suyo sí puede borrar un renglón o la respuesta", [guardado().cuentas, "llegaste" in guardado(), "llegaste" in guardado()._de], [{ fijas: ["La temporada"] }, false, false]);
  await c.suyo("PUT", { cambios: { formatos: { solo_lleva: "voz" } } }, segundo);
  es("lo que no es personal se reemplaza entero", guardado().formatos, { solo_lleva: "voz" });
  await c.suyo("PUT", { cambios: { _de: { apodo: "x" }, _guardadas: ["x"], _borrado: "2027-01-01", _borradas: ["cuentas"], _cuando: { apodo: "x" }, _medias: ["apodo"] }, terminado: true }, segundo);
  es("la pantalla no puede escribir lo que lleva el servidor", ["_guardadas", "_borrado", "_borradas"].map((k) => k in guardado()).concat(guardado()._de.apodo === "x", guardado()._cuando.apodo === "x"), [false, false, false, false, false]);
  es("lo que dejó a medias se sigue abriendo en su teléfono, y en otro no", [(await abre(segundo)).apodo, (await abre(segundo))._guardadas, (await deEmi("GET", undefined, segundo)).d.respuestas.apodo], [{ apodo: "Chente" }, ["cuentas"], undefined]);
  await c.panel("DELETE", "cuestionario", { personal: true });
  es("al borrar no queda ni de qué teléfono era", Object.keys(guardado()).sort(), ["_borradas", "_borrado", "_paso", "formatos", "precio_costa", "trato"]);

  c = await armar();
  await c.guarda();
  c.fila("actualizado", haceDias(61));
  es("a medias y con el enlace vigente no se borra", await c.otroDia(), true);
  c.vence(sumarDias(hoyMexico(), -1));
  es("a medias, 60 días después y con el enlace vencido, sí", [await c.otroDia(), c.hay().includes("formatos")], [false, true]);
  await c.panel("POST", "cuestionario", {});
  es("y si se le manda otro enlace, se le pregunta de nuevo", c.hay().includes("_borrado"), false);
  es("sin nada contestado no hay qué borrar", (await (await armar()).panel("DELETE", "cuestionario", { personal: true })).estado, 409);

  // Sin llave de Stripe también se cumple.
  c = await armar();
  await c.guarda(true); c.fila("terminado", haceDias(40)); delete c.env.STRIPE_SECRET_KEY;
  es("el borrado no depende de Stripe", await c.otroDia(), false);

  // En la pantalla del panel.
  c = await armar();
  await c.guarda();
  const nota = async () => (await pantalla(c.env, c.panel, "#ajustes")).$("#b-cuestionario").textContent;
  es("a medias, dice que hay personales sin enseñarlas ni ofrecer borrarlas", [/Va en 6 respuestas/.test(await nota()), /Hay 3 respuestas personales, que lee Claude y aquí no salen\. Se borran después de usarse\./.test(await nota()), /Chente|cantando/.test(await nota()), /Ya se usaron, borrar/.test(await nota())], [true, true, false, false]);
  await c.guarda(true);
  const p = await pantalla(c.env, c.panel, "#ajustes");
  es("ya enviado, dice hasta cuándo", /Se borran el .* o antes, cuando ya se hayan usado\./.test(p.$("#b-cuestionario").textContent));
  await p.confirmar("[data-foco=q-personal]");
  es("y se borran desde ahí", [p.texto("#b-cuestionario .resultado"), c.hay().includes("apodo"), /Lo personal se borró hoy\./.test(p.$("#b-cuestionario").textContent)], ["Lo personal ya se borró. Lo demás sigue aquí.", false, true]);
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
  // Se canceló y va a usar lo pagado en otra fecha: revive con su dinero. Si ya se le devolvió algo, no.
  await panel("POST", "cancelar", { id: g });
  es("cancelada y pagada: toma otra fecha", [await mover(g, { fecha: dia(21) }), estadoDe(env, g).estado, estadoDe(env, g).fecha, estadoDe(env, g).por_devolver], [200, "liquidada", dia(21), 0]);
  await panel("POST", "cancelar", { id: g });
  env.DB.filas("UPDATE cotizaciones SET devuelto = 1 WHERE id = ?", g);
  es("si ya se le devolvió algo: no", await mover(g, { fecha: dia(22) }), [409, "estado"]);
  const sinPago = await crear(23);
  await panel("POST", "cancelar", { id: sinPago });
  es("cancelada sin pagar: no", (await panel("POST", "mover", { id: sinPago, fecha: dia(24), hora: "", lugar: "Zipolite" })).estado, 409);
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
  es("cancelar: el anticipo que nadie había registrado queda a la vista", [(await panel("POST", "cancelar", { id: b, estado: "pendiente" })).d.devolver > 0, estadoDe(env, b).estado, estadoDe(env, b).pago === sb.payment_intent], [true, "conflicto", true]);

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
  es("sin fecha y con todo pagado: queda liquidada, sin otra factura", [estadoDe(env, g).estado, await mover(g, { fecha: dia(10) }), estadoDe(env, g).estado, estadoDe(env, g).factura, S.llamadas.filter((l) => l.metodo === "POST" && l.ruta.startsWith("/v1/invoices")).length, estadoDe(env, g).por_devolver], ["cancelada", 200, "liquidada", fg.id, 0, 0]);
  env.DB.filas("INSERT INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, estado, pago) VALUES (?, ?, 'Ana', ?, 'X', 'Y', 'mxn', 2000, 1000, 'conflicto', 'pi_doble')", `doble-${"a".repeat(32)}`, haceDias(1), dia(12));
  es("un pago de más no se pone en una fecha", await mover(`doble-${"a".repeat(32)}`, { fecha: dia(13), lugar: "Zipolite" }), [409, "estado"]);

  // Otro lugar: lo que incluye ya no nombra la zona anterior.
  const h = (await reservar(env, { clave: undefined, fecha: dia(14) }));
  await pagado(env, pagar(paginaDe(h).id));
  const zona = estadoDe(env, h.d.id).detalle.includes("costa de Oaxaca");
  await mover(h.d.id, { hora: "17:00" });
  const igual = estadoDe(env, h.d.id).detalle.includes("costa de Oaxaca");
  await mover(h.d.id, { lugar: "Roma Norte, Ciudad de México" });
  const visto = (await panel("GET", "datos")).d.cotizaciones.find((x) => x.id === h.d.id).detalle;
  es("en otro lugar, el trato no nombra dos", [zona, igual, estadoDe(env, h.d.id).detalle, visto], [true, true, "Vicente con banda (4 músicos), 3 horas. El sonido lo lleva Vicente.", "Vicente con banda (4 músicos), 3 horas. El sonido lo lleva Vicente."]);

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
  es("cambia y ofrece avisarle", [estadoDe(env, id).fecha, estadoDe(env, id).lugar, /^La contratación de Ana López quedó para el .*, a las 19:00, en Zipolite\.Avisarle por correoAvisarle por WhatsApp$/.test(p.texto("#b-lista .resultado")), mensajeDe(p.$("#b-lista .resultado"), "Avisarle por WhatsApp").includes(" a las 19:00, en Zipolite. Lo que ya pagaste se conserva.")], [dia(2), "Zipolite", true, true]);
  S.falla = (l) => l.ruta.startsWith("/v1/invoices");
  p.escribir({ [`m-fecha-${id}`]: dia(3) });
  await p.confirmar(forma, "submit");
  S.falla = null;
  es("si la factura no sale, lo dice y deja mandarla", [estadoDe(env, id).fecha, p.texto("#b-lista .resultado").includes("La factura nueva no salió. Mándala desde aquí.Mandar la factura")], [dia(3), true]);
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
  await p.confirmar(`[data-foco=x-${dani}]`, "click", "si si");
  es("cancelado ya no dice cuándo vence su saldo", [estadoDe(env, dani).estado, / vence el | venció el /.test(p.$(`#c-${dani}`).textContent)], ["cancelada", false]);

  // Borrar los datos de quien no pagó no habla de su pago; de quien pagó, sí.
  await panel("POST", "cancelar", { id: beto });
  env.DB.filas("UPDATE cotizaciones SET fecha = ?, por_devolver = 0 WHERE id = ?", sumarDias(hoyMexico(), -1), dani);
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
  es("cobros apagados", [apagado.includes("Los cobros están apagados y en su enlace todavía no puede pagar."), apagado.includes("Recordar por WhatsApp"), apagado.includes("Puede pagarlo hasta")], [true, false, false]);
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
  es("dice qué días bloqueó y cuál se quedó igual", /^Bar ya se anuncia en el sitio\..*Por viaje también se bloquearon el .* y el .*\. El .* ya estaba bloqueado o apartado y se quedó igual\.$/.test(p.texto("#b-conciertos .resultado")));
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

await grupo("encender cobros con llave real, y comprobar sin encender", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
  const panel = await panelDe(env);
  const abierto = async () => (await pedir(env, "GET", "/api/estado")).d.abierto;
  const cobros = async (x) => { const r = await panel("POST", "cobros", x); return { estado: r.estado, ...r.d }; };
  const mal = (r) => r.pasos.filter((p) => !p.bien).map((p) => p.texto);
  const quedo = () => [S.clientes.size, S.facturas.size, abiertas().length];
  S.destinos = [{ url: `${ORIGEN}/api/webhook`, status: "enabled", enabled_events: ["*"] }];

  S.falla = () => true;
  const caido = await cobros({ activo: true });
  es("si Stripe no responde, no enciende y dice por qué", [caido.estado, caido.error, caido.detalle, await abierto()], [409, "stripe", "No se pudo leer la cuenta. Stripe dijo «Fallo simulado de Stripe»", false]);
  S.falla = null;
  S.prohibe = (l) => l.metodo === "POST" && l.ruta === "/v1/invoices";
  const sinFacturas = await cobros({ activo: true });
  es("sin permiso de facturas no enciende, lo dice claro y no deja nada", [sinFacturas.estado, sinFacturas.detalle, mal(sinFacturas), await abierto(), quedo()],
    [409, "La llave de Stripe no tiene permiso para hacer facturas.", ["La llave de Stripe no tiene permiso para hacer facturas."], false, [0, 0, 0]]);
  S.prohibe = (l) => l.ruta === "/v1/customers";
  es("sin permiso de clientes", mal(await cobros({ comprobar: true })), ["La llave de Stripe no tiene permiso para crear clientes."]);
  S.prohibe = null; S.activa = false;
  const inactiva = await cobros({ activo: true });
  es("con la cuenta sin activar no enciende", [inactiva.error, inactiva.inactiva, "detalle" in inactiva, await abierto()], ["stripe", true, false, false]);
  S.activa = true;

  // Comprobar: lo mismo, sin tocar el ajuste.
  S.llamadas = [];
  const bien = await cobros({ comprobar: true });
  es("comprobar no enciende", [bien.estado, bien.ok, bien.advertencias, mal(bien), bien.pasos.length, await abierto(), (await panel("GET", "datos")).d.cobros], [200, true, [], [], 9, false, false]);
  es("todo lo que hizo lo deshizo", quedo(), [0, 0, 0]);
  const pagina = S.llamadas.find((l) => l.metodo === "POST" && l.ruta === "/v1/checkout/sessions").p, factura = S.llamadas.find((l) => l.metodo === "POST" && l.ruta === "/v1/invoices").p;
  const deVerdad = async () => { const otro = entorno(); await reservar(otro, { clave: undefined }); return [...S.llamadas.at(-1).p.keys()].sort(); };
  es("abre una página con los mismos parámetros que un anticipo", [...pagina.keys()].sort(), await deVerdad());
  es("la comprobación no se confunde con un pago ni le escribe a nadie", [pagina.get("metadata[tipo]"), factura.get("metadata[tipo]"), pagina.get("customer_email"), S.llamadas.some((l) => /\/(send|finalize)$/.test(l.ruta))], ["ensayo", "ensayo", "comprobacion@example.com", false]);

  // Advertencias: se dicen y no impiden encender.
  S.deposita = false; S.destinos[0].enabled_events = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "invoice.paid"];
  const ojo = await cobros({ activo: true });
  es("enciende con advertencias", [ojo.estado, ojo.cobros, await abierto(), ojo.advertencias], [200, true, true, [
    "Stripe todavía no puede mandar el dinero al banco. Revisa en Stripe los datos de la cuenta bancaria.",
    "Al webhook de Stripe le faltan estos eventos para avisar de todo. charge.refunded, charge.dispute.created, charge.dispute.updated, charge.dispute.closed."]]);
  S.deposita = true; S.destinos[0].status = "disabled";
  es("webhook apagado o de otro sitio", (await cobros({ comprobar: true })).advertencias, [`En Stripe no hay un webhook encendido para ${ORIGEN}/api/webhook. Sin él, los pagos se registran tarde.`]);
  S.prohibe = (l) => l.ruta === "/v1/webhook_endpoints";
  const ciega = await cobros({ comprobar: true });
  es("si la llave no deja leer los webhooks, no se inventa", [ciega.ok, ciega.advertencias], [true, ["No se pudo revisar si Stripe avisa de todos los pagos, porque la llave no tiene permiso para leer sus webhooks."]]);
  es("comprobar no apaga", await abierto(), true);
  S.prohibe = null; S.llamadas = [];
  es("apaga sin llamar a Stripe", [(await cobros({ activo: false })).estado, S.llamadas.length, await abierto()], [200, 0, false]);
  es("activo debe ser sí o no", [(await cobros({ activo: "si" })).estado, (await cobros({ comprobar: "si" })).estado, (await cobros({})).estado], [422, 422, 422]);
  env.STRIPE_WEBHOOK_SECRET = "";
  es("sin firma del webhook no enciende", [(await cobros({ activo: true })).estado, mal(await cobros({ comprobar: true }))], [409, ["Falta la firma del webhook, así que los pagos no se registrarían."]]);
  env.STRIPE_SECRET_KEY = "";
  es("sin llave no enciende", [(await cobros({ activo: true })).estado, mal(await cobros({ comprobar: true })), (await panel("GET", "datos")).d.modo], [409, ["Falta la llave de Stripe."], "sin_llave"]);
});

/* ---------- agenda: viajes y temporada en Europa ---------- */
await grupo("agenda: la portada y el servidor dicen lo mismo", async () => {
  const { fechaCerrada } = await import("../functions/_agenda.js");
  const hoy = hoyMexico(), dia = (n) => sumarDias(hoy, n);
  let semilla = 7;
  const azar = (n) => { semilla = (semilla * 48271) % 2147483647; return semilla % n; };
  const distintos = [];
  let cerrados = 0, libres = 0;
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    const env = entorno();
    for (let i = 0; i < 8; i++) {
      const [f, zona] = [dia(20 + azar(24)), ["costa", "mexico", "europa", ""][azar(4)]];
      env.DB.filas("INSERT OR IGNORE INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, estado, region, origen) VALUES (?, '', 'X', ?, 'X', 'X', 'mxn', 2, 1, ?, ?, ?)",
        `x${i}`, f, ["apartada", "liquidada", "pendiente", "cancelada", "conflicto"][azar(5)], zona, zona ? "sitio" : "panel");
    }
    for (let i = 0; i < 9; i++) env.DB.filas("INSERT OR IGNORE INTO bloqueos VALUES (?, '', ?)", dia(20 + azar(24)), azar(3) ? "europa" : "");
    for (let i = 0; i < 2; i++) env.DB.filas("INSERT INTO conciertos (id, fecha, lugar, ciudad) VALUES (?, ?, 'X', 'X')", `k${i}`, dia(20 + azar(24)));
    const e = (await pedir(env, "GET", "/api/estado")).d;
    // La cuenta que hace la portada con lo que recibe.
    const libre = (f, zona) => !e.ocupadas.includes(f) && e.temporada.includes(f) === (zona === "europa")
      && ![...Array(e.reserva.viaje[zona])].some((_, i) => [-(i + 1), i + 1].some((n) => e.comprometidas.includes(sumarDias(f, n))));
    if (e.temporada.some((f) => e.ocupadas.includes(f))) distintos.push(["temporada dentro de ocupadas", vuelta]);
    for (let n = 18; n < 46; n++) for (const zona of ["costa", "mexico", "europa"]) {
      const [aqui, alla] = [libre(dia(n), zona), !(await fechaCerrada(env, dia(n), zona))];
      if (aqui !== alla) distintos.push([vuelta, dia(n), zona, aqui, alla]);
      if (alla) libres++; else cerrados++;
    }
  }
  es("60 agendas al azar, día por día y zona por zona", [distintos.slice(0, 3), libres > 500, cerrados > 500], [[], true, true]);
});

const MEXICO = { region: "mexico", total: 2600000 };
await grupo("agenda: una reserva en México cierra también los días de viaje", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (n) => sumarDias(FECHA, n);
  const intento = async (x) => { const r = await reservar(env, { clave: undefined, ...x }); return r.estado === 200 ? 200 : r.d.error; };
  const estado = async () => { const { ocupadas, comprometidas, temporada, reserva } = (await pedir(env, "GET", "/api/estado")).d; return { ocupadas, comprometidas, temporada, viaje: reserva.viaje }; };
  const [ayer, manana] = [paginaDe(await reservar(env, { clave: undefined, fecha: dia(-1) })), paginaDe(await reservar(env, { clave: undefined, fecha: dia(2) }))];
  const delPanel = await abrirPago(env, (await panel("POST", "cotizacion", { ...COTIZACION, fecha: dia(1) })).d.id, "192.0.2.90");
  const mia = await reservar(env, { clave: undefined, ...MEXICO });
  es("sin pagar no cierra nada", (await estado()).ocupadas, []);
  await pagado(env, pagar(paginaDe(mia).id));
  es("pagada: el día, el anterior y el siguiente", await estado(), { ocupadas: [dia(-1), FECHA, dia(1)], comprometidas: [FECHA], temporada: [], viaje: { costa: 0, mexico: 1, europa: 0 } });
  es("cierra la página de quien estaba por pagar la víspera; la de dos días después y la del panel siguen", [ayer.status, manana.status, delPanel.status], ["expired", "open", "open"]);
  es("en la costa: ni la víspera ni el día siguiente, y dos días después sí", [await intento({ fecha: dia(-1) }), await intento({ fecha: dia(1) }), await intento({ fecha: dia(2) })], ["fecha_ocupada", "fecha_ocupada", 200]);
  es("en México tampoco a dos días: chocarían los viajes solo si toca el compromiso", [await intento({ ...MEXICO, fecha: dia(1) }), await intento({ ...MEXICO, fecha: dia(2) })], ["fecha_ocupada", 200]);
  await pagado(env, pagar(delPanel.id));
  es("la del panel se paga aunque sea día de viaje: Vicente ya decidió", filasDe(env).find((c) => c.sesion === delPanel.id).estado, "apartada");

  // Para tocar en México hacen falta libres el día antes y el de después.
  await panel("POST", "bloqueo", { desde: dia(10) });
  await panel("POST", "concierto", { fecha: dia(20), lugar: "Bar", ciudad: "Zipolite" });
  await pagado(env, pagar(paginaDe(await reservar(env, { clave: undefined, fecha: dia(30) })).id));
  const junto = [];
  for (const n of [9, 11, 19, 21, 29, 31]) junto.push(await intento({ ...MEXICO, fecha: dia(n) }), await intento({ fecha: dia(n) }));
  es("junto a un bloqueo, un concierto o una reserva: México no, la costa sí", junto, Array(6).fill(["fecha_ocupada", 200]).flat());
  es("con un día de por medio, sí", await intento({ ...MEXICO, fecha: dia(12) }), 200);
});

await grupo("agenda: la regla se aplica al guardar, al abrir el pago y al confirmar", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (n) => sumarDias(FECHA, n);
  // Al guardar: el día se ocupa entre la revisión y el INSERT.
  env.DB.falla = (q) => { if (q.includes("INSERT INTO cotizaciones")) { env.DB.falla = null; env.DB.filas("INSERT INTO bloqueos (fecha) VALUES (?)", dia(1)); } return false; };
  es("se ocupa la víspera mientras se guarda", [(await reservar(env, { ...MEXICO })).d, filasDe(env).length, S.sesiones.size], [{ error: "fecha_ocupada" }, 0, 0]);
  // Al abrir el pago: se ocupa mientras Stripe hace la página.
  S.falla = (l) => { if (l.metodo === "POST" && l.ruta === "/v1/checkout/sessions") env.DB.filas("INSERT INTO bloqueos (fecha) VALUES (?)", dia(6)); return false; };
  es("se ocupa mientras se abre la página", [(await reservar(env, { ...MEXICO, fecha: dia(5) })).d, abiertas().length], [{ error: "fecha_ocupada" }, 0]);
  S.falla = null;
  // Al confirmar: dos personas pagan casi a la vez días que no caben juntos, y la segunda página no alcanzó a cerrarse.
  const [a, b] = [await reservar(env, { ...MEXICO, clave: undefined, fecha: dia(20) }), await reservar(env, { clave: undefined, fecha: dia(21), nombre: "Beto" })];
  const [pa, pb] = [pagar(paginaDe(a).id), pagar(paginaDe(b).id)];
  await pagado(env, pa); await pagado(env, pb);
  es("la segunda queda en conflicto, no en dos lugares a la vez", [estadoDe(env, a.d.id).estado, estadoDe(env, b.d.id).estado], ["apartada", "conflicto"]);
  es("avisa que se devuelva o se cambie", AVISOS.at(-1), { tipo: "conflicto", titulo: "Pagaron $9,000 MXN y la fecha no quedó apartada", texto: AVISOS.at(-1).texto, ruta: "#hoy" });
  es("con el lugar y qué hacer", /en Mazunte, Oaxaca\. Ponle otra fecha a su contrato o devuelve el dinero en Stripe\.$/.test(AVISOS.at(-1).texto));
  // Vicente sí puede aceptarla ese día: la regla de viaje no aplica a lo que decide en el panel.
  es("desde el panel se le puede poner ese mismo día", [(await panel("POST", "mover", { id: b.d.id, fecha: dia(21), hora: "20:00", lugar: "Mazunte, Oaxaca" })).estado, estadoDe(env, b.d.id).estado], [200, "apartada"]);
});

await grupo("agenda: Europa solo se vende en temporada", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const dia = (n) => sumarDias(FECHA, n);
  const EUROPA = { region: "europa", moneda: "eur", total: 180000 };
  const intento = async (x) => { const r = await reservar(env, { clave: undefined, ...x }); return r.estado === 200 ? 200 : r.d.error; };
  const estado = async () => (await pedir(env, "GET", "/api/estado")).d;
  es("sin temporada no se vende ni se publica el precio", [await intento(EUROPA), (await estado()).reserva.precios.europa.banda], ["fecha_ocupada", null]);
  await panel("POST", "bloqueo", { desde: dia(4), motivo: "Familia" });
  es("marcar la temporada no abre lo que ya estaba cerrado", (await panel("POST", "bloqueo", { desde: FECHA, hasta: dia(5), motivo: "Gira", abierto: "europa" })).d, { ok: true, dias: 5, cerrados: [dia(4)] });
  const e = await estado();
  es("la portada la recibe aparte de lo ocupado", [e.ocupadas, e.temporada, e.comprometidas, e.reserva.precios.europa.banda.eur], [[dia(4)], [FECHA, dia(1), dia(2), dia(3), dia(5)], [FECHA, dia(1), dia(2), dia(3), dia(4), dia(5)], 180000]);
  es("allá sí; en la costa y en México no, ni la víspera del viaje", [await intento(EUROPA), await intento({}), await intento(MEXICO), await intento({ ...MEXICO, fecha: dia(-1) }), await intento({ fecha: dia(-1) }), await intento({ ...EUROPA, fecha: dia(-1) }), await intento({ ...EUROPA, fecha: dia(4) })],
    [200, "fecha_ocupada", "fecha_ocupada", "fecha_ocupada", 200, "fecha_ocupada", "fecha_ocupada"]);
  es("el panel cotiza cualquier día de la temporada", (await panel("POST", "cotizacion", COTIZACION)).estado, 200);
  await pagado(env, pagar(paginaDe(await reservar(env, { ...EUROPA, clave: undefined, fecha: dia(2) })).id));
  es("vendido ese día, sale de la temporada", [(await estado()).temporada, (await estado()).ocupadas], [[FECHA, dia(1), dia(3), dia(5)], [dia(2), dia(4)]]);

  // Se quita un día o se cierra: quien estaba por pagar ahí ya no puede.
  const [s1, s3] = [paginaDe(await reservar(env, { ...EUROPA, clave: undefined, fecha: dia(1) })), paginaDe(await reservar(env, { ...EUROPA, clave: undefined, fecha: dia(3) }))];
  await panel("DELETE", "bloqueo", { fecha: dia(1) });
  es("quitar el día cierra su página, no las demás", [s1.status, s3.status], ["expired", "open"]);
  await panel("POST", "bloqueo", { desde: dia(3) });
  es("cerrarlo para todos también, y no se queda con el motivo anterior", [s3.status, env.DB.filas("SELECT motivo, abierto FROM bloqueos WHERE fecha = ?", dia(3))], ["expired", [{ motivo: "", abierto: "" }]]);
  es("solo se puede abrir para Europa", (await panel("POST", "bloqueo", { desde: dia(9), abierto: "costa" })).estado, 422);
  // Un concierto con viaje en plena temporada: esos días ya no se venden allá.
  const r = (await panel("POST", "concierto", { fecha: dia(0), lugar: "Paradiso", ciudad: "Ámsterdam", antes: 0, despues: 5 })).d;
  es("los días de viaje de un concierto se cierran también en temporada", [r.viaje, r.ocupados, (await estado()).temporada], [[dia(1), dia(5)], [dia(2), dia(3), dia(4)], []]);
  // Muy lejos o muy pronto no se puede apartar: tampoco se publica el precio.
  env.DB.filas("DELETE FROM bloqueos");
  await panel("POST", "bloqueo", { desde: sumarDias(hoyMexico(), 14), abierto: "europa" });
  es("temporada fuera del plazo para reservar: sin precio", (await estado()).reserva.precios.europa.banda, null);
});

/* ---------- revisión diaria ---------- */
const llamadasA = (ruta, metodo = "POST") => S.llamadas.filter((l) => l.metodo === metodo && (ruta instanceof RegExp ? ruta.test(l.ruta) : l.ruta === ruta)).length;
/** Contratos del panel con el anticipo pagado; `vence` cambia el límite del saldo. */
const contratos = (env, panel) => {
  let n = 0;
  return async (vence, extra = {}) => {
    const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 2 * n), ...extra })).d;
    await pagado(env, pagar((await abrirPago(env, id, `192.0.${3 + (n >> 7)}.${1 + (n++ & 127)}`)).id));
    if (vence) env.DB.filas("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?", vence, id);
    return id;
  };
};

await grupo("revisión diaria: una vez al día, sin tardar ni fallar", async () => {
  const env = entorno();
  const visita = (x) => pedir(env, "GET", "/api/estado", x);
  const revisiones = () => llamadasA("/v1/checkout/sessions", "GET");
  await visita();
  es("si ya se hizo hoy, no llama a Stripe", S.llamadas.length, 0);
  porRevisar(env);
  await Promise.all([visita(), visita(), visita()]);
  await visita();
  es("cuatro visitas, una revisión", revisiones(), 1);
  env.DB.filas("UPDATE ajustes SET valor = ? WHERE clave = 'mantenimiento'", sumarDias(hoyMexico(), -1));
  const panel = await panelDe(env);
  await panel("GET", "datos"); await visita();
  es("al día siguiente otra vez, y también la dispara el panel", revisiones(), 2);
  // Una cotización que nadie pagó se borra a los 12 meses aunque su fecha no haya llegado: ya no se puede pagar.
  const sinPagar = async (creada) => { const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(hoyMexico(), 200) })).d; env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(creada), id); return id; };
  const [deHaceUnAnio, deEsteAnio] = [await sinPagar(366), await sinPagar(360)];
  porRevisar(env); await visita();
  es("las cotizaciones sin pagar se borran a los 12 meses", [deHaceUnAnio, deEsteAnio].map((id) => Boolean(estadoDe(env, id))), [false, true]);
  // Stripe tarda: la portada responde sin esperarlo.
  porRevisar(env);
  let soltar;
  const espera = new Promise((r) => { soltar = r; });
  S.pausa = () => espera;
  const r = await visita({ sinEsperar: true });
  es("responde antes de que Stripe conteste", [r.estado, r.d.abierto], [200, true]);
  soltar(); S.pausa = null;
  await r.aparte;
  porRevisar(env);
  S.falla = () => true;
  es("si Stripe falla, la portada ni se entera", [(await visita()).estado, (await panel("GET", "datos")).estado], [200, 200]);
  S.falla = null;
  porRevisar(env);
  env.DB.falla = (q) => q.includes("'mantenimiento'");
  es("si falla la base, tampoco", (await visita()).estado, 200);
  env.DB.falla = null; env.STRIPE_SECRET_KEY = "";
  await visita();
  es("sin llave no gasta el día", env.DB.filas("SELECT * FROM ajustes WHERE clave = 'mantenimiento'"), []);
});

await grupo("revisión diaria: recuerda el saldo 14 y 3 días antes, y el día que vence", async () => {
  const env = entorno();
  const panel = await panelDe(env), nuevo = contratos(env, panel), hoy = hoyMexico();
  const id = await nuevo(), f = S.facturas.get(estadoDe(env, id).factura);
  const correos = async (...faltan) => {
    const salen = [];
    for (const n of faltan) {
      env.DB.filas("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?", sumarDias(hoy, n), id);
      porRevisar(env); S.claves.clear();
      const antes = f.enviada;
      await pedir(env, "GET", "/api/estado");
      salen.push(f.enviada - antes);
    }
    return salen;
  };
  es("la factura salió con sus días contados", estadoDe(env, id).recordado, 53);
  es("un correo en cada momento, y nada en los demás días", await correos(20, 15, 14, 13, 4, 3, 2, 1, 0, 0), [0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  es("vencida ya no se manda otra vez", await correos(-1, -5), [0, 0]);
  env.DB.filas("UPDATE cotizaciones SET recordado = 10 WHERE id = ?", id);
  es("si salió hace poco, no repite el de 14 días", await correos(9, 3), [0, 1]);
  env.DB.filas("UPDATE cotizaciones SET recordado = NULL WHERE id = ?", id);
  es("si la revisión se saltó días, lo manda una vez en cuanto puede", await correos(11, 10, 2, 1), [1, 0, 1, 0]);
  // Falla: no se da por hecho.
  env.DB.filas("UPDATE cotizaciones SET recordado = 20 WHERE id = ?", id);
  S.falla = (l) => l.ruta.endsWith("/send");
  es("si Stripe no lo manda, queda para mañana", [await correos(14), estadoDe(env, id).recordado], [[0], 20]);
  S.falla = null;
  es("y mañana sale", await correos(13), [1]);
  // Ya pagó y el aviso no llegó: se registra en vez de cobrarle otra vez.
  Object.assign(f, { status: "paid" });
  es("a quien ya pagó no se le escribe", [await correos(3), estadoDe(env, id).estado], [[0], "liquidada"]);
  // Dos visitas del mismo día no lo mandan dos veces, aunque una revisión se repitiera.
  const otro = await nuevo(sumarDias(hoy, 3)), g = S.facturas.get(estadoDe(env, otro).factura);
  porRevisar(env);
  await Promise.all([pedir(env, "GET", "/api/estado"), panel("GET", "datos"), pedir(env, "GET", "/api/estado")]);
  es("tres visitas a la vez, un correo", g.enviada, 2);
  const cancelado = await nuevo(sumarDias(hoy, 3)), k = S.facturas.get(estadoDe(env, cancelado).factura);
  await panel("POST", "cancelar", { id: cancelado });
  porRevisar(env);
  await pedir(env, "GET", "/api/estado");
  es("uno cancelado no recibe nada", k.enviada, 1);
});

await grupo("revisión diaria: registra lo que Stripe cobró y el webhook no contó", async () => {
  const env = entorno();
  const propina = async () => pagar((await pedir(env, "POST", "/api/propina", { datos: { importe: 20000, moneda: "mxn" }, ip: `198.18.0.${++redes & 255}` })).d.url.split("/").pop());
  const p = await propina(), r = await reservar(env, { clave: undefined });
  pagar(paginaDe(r).id);
  const vieja = await propina(), ajena = await propina(), abierta = await reservar(env, { clave: undefined, fecha: sumarDias(FECHA, 3) });
  vieja.created -= 5 * 86_400; ajena.metadata = {};
  porRevisar(env); AVISOS.length = 0;
  await pedir(env, "GET", "/api/estado");
  const c = estadoDe(env, r.d.id);
  es("la propina, con su pago", env.DB.filas("SELECT id, importe, pago FROM propinas"), [{ id: p.id, importe: 20000, pago: p.payment_intent }]);
  es("la reserva, con su factura; lo que no se pagó sigue igual", [c.estado, S.facturas.get(c.factura).enviada, estadoDe(env, abierta.d.id).estado], ["apartada", 1, "pendiente"]);
  es("avisa de las dos", AVISOS.map((a) => a.tipo).sort(), ["apartada", "propina"]);
  porRevisar(env); S.llamadas = [];
  await pedir(env, "GET", "/api/estado");
  es("lo registrado no se vuelve a tocar", [S.llamadas.map((l) => `${l.metodo} ${l.ruta}`), AVISOS.length], [["GET /v1/checkout/sessions"], 2]);
  // Muchos pagos de otros negocios de la cuenta: pasa de hoja, con tope.
  for (let i = 0; i < 450; i++) S.sesiones.set(`cs_test_ajena${i}`, { id: `cs_test_ajena${i}`, status: "complete", payment_status: "paid", created: Math.floor(Date.now() / 1000) + 5, metadata: {}, payment_intent: `pi_ajena${i}` });
  porRevisar(env); S.llamadas = [];
  await pedir(env, "GET", "/api/estado");
  es("tres hojas como máximo", [S.llamadas.length, S.llamadas.at(-1).p.get("starting_after")], [3, "cs_test_ajena250"]);
});

await grupo("revisión diaria: saldos vencidos y tope de llamadas", async () => {
  const env = entorno();
  const panel = await panelDe(env), nuevo = contratos(env, panel), hoy = hoyMexico(), ayer = sumarDias(hoy, -1);
  const [a, b] = [await nuevo(ayer), await nuevo(ayer)];
  S.facturas.get(estadoDe(env, b).factura).status = "paid";
  porRevisar(env); AVISOS.length = 0;
  await pedir(env, "GET", "/api/estado"); await pedir(env, "GET", "/api/estado");
  es("registra la que ya se pagó y avisa una vez de la que no", [estadoDe(env, a).estado, estadoDe(env, b).estado, AVISOS.map((x) => x.tipo), AVISOS.at(-1).titulo], ["apartada", "liquidada", ["saldo", "vencido"], "Venció un saldo de $5,000 MXN"]);
  es("dice de cuándo y de dónde es", /^Es del .+ en Mazunte, Oaxaca y se tenía que pagar el /.test(AVISOS.at(-1).texto));
  env.DB.filas("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?", sumarDias(hoy, -15), a);
  porRevisar(env); AVISOS.length = 0;
  await pedir(env, "GET", "/api/estado");
  es("a las dos semanas deja de avisar", AVISOS, []);
  env.DB.filas("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?", ayer, a);
  S.falla = (l) => l.ruta.startsWith("/v1/invoices");
  porRevisar(env);
  await pedir(env, "GET", "/api/estado");
  es("si Stripe no responde, no acusa a nadie", AVISOS, []);
  S.falla = null;
  // El peor día: muchos por recordar, muchos vencidos, muchos sin registrar y muchas reservas viejas por borrar.
  for (let i = 0; i < 10; i++) { await nuevo(sumarDias(hoy, 3)); await nuevo(ayer); }
  for (let i = 0; i < 12; i++) {
    const r = await reservar(env, { clave: undefined, fecha: sumarDias(FECHA, 100 + i) });
    if (i < 5) pagar(paginaDe(r).id);
    else env.DB.filas("UPDATE cotizaciones SET creado = ?1, aceptado = ?1 WHERE id = ?2", haceDias(40), r.d.id);
  }
  for (const [quien, ver] of [["la portada", () => pedir(env, "GET", "/api/estado")], ["el panel", () => panel("GET", "datos")]]) {
    porRevisar(env); S.llamadas = []; S.claves.clear(); AVISOS.length = 0;
    await ver();
    es(`${quien} no pasa de las 50 llamadas que permite Cloudflare`, [S.llamadas.length <= 50, S.llamadas.length > 15], [true, true]);
  }
  for (let i = 0; i < 4; i++) { porRevisar(env); await pedir(env, "GET", "/api/estado"); }
  es("lo que no alcanzó se termina en los días siguientes", env.DB.filas("SELECT COUNT(*) AS n FROM cotizaciones WHERE origen = 'sitio' AND (estado = 'pendiente' OR factura_url IS NULL)")[0].n, 0);
});

/* ---------- domicilio, precios sin guardar y anticipos devueltos ---------- */
await grupo("domicilio de Vicente: se guarda, se publica y se quita", async () => {
  const env = entorno();
  const panel = await panelDe(env), donde = "Calle Ejemplo 12, Centro, 71980 Puerto Escondido, Oaxaca";
  const publico = async () => (await pedir(env, "GET", "/api/estado")).d.domicilio;
  const { id } = (await panel("POST", "cotizacion", COTIZACION)).d;
  es("sin domicilio no se inventa", [(await publico()) || "", (await pedir(env, "GET", `/api/cotizacion?c=${id}`)).d.domicilio || ""], ["", ""]);
  es("muy corto: no", (await panel("POST", "ajustes", { domicilio: "Centro" })).estado, 422);
  es("se guarda y lo ve quien va a pagar", [(await panel("POST", "ajustes", { domicilio: donde })).estado, await publico(), (await pedir(env, "GET", `/api/cotizacion?c=${id}`)).d.domicilio], [200, donde, donde]);
  es("en el panel sigue escrito: guardar el correo no lo borra", (await pantalla(env, panel, "#ajustes")).$("#domicilio").value, donde);
  es("se quita", [(await panel("POST", "ajustes", { domicilio: "" })).estado, (await publico()) || ""], [200, ""]);
  const tel = async () => [(await pedir(env, "GET", "/api/estado")).d.telefono, (await pedir(env, "GET", `/api/cotizacion?c=${id}`)).d.telefono];
  es("sin teléfono de trabajo no se inventa", await tel(), ["", ""]);
  es("incompleto o con letras: no", [(await panel("POST", "ajustes", { telefono: "4567" })).estado, (await panel("POST", "ajustes", { telefono: "mi número 5512345678" })).estado], [422, 422]);
  es("se guarda y lo ve quien va a pagar", [(await panel("POST", "ajustes", { telefono: "+52 55 1234 5678" })).estado, await tel()], [200, ["+52 55 1234 5678", "+52 55 1234 5678"]]);
  es("en el panel sigue escrito, y se quita", [(await pantalla(env, panel, "#ajustes")).$("#telefono").value, (await panel("POST", "ajustes", { telefono: "" })).estado, await tel()], ["+52 55 1234 5678", 200, ["", ""]]);
});

await grupo("pantalla del panel: los precios sin guardar siguen ahí", async () => {
  const env = entorno();
  const panel = await panelDe(env), p = await pantalla(env, panel, "#ajustes");
  p.escribir({ "horas-solo": "2", "musicos-solo": "1", "costa-solo": "8100", "cambio-usd": "18.5", "cambio-eur": "21", sonido: "incluido" });
  await p.ir("#contratos"); await p.ir("#ajustes");
  es("al volver de otra pestaña", ["horas-solo", "costa-solo", "sonido"].map((id) => p.$(`#${id}`).value), ["2", "8100", "incluido"]);
  await p.tocar("#b-tarifas form", "submit");
  p.escribir({ "costa-solo": "9999" });
  await p.tocar("#b-tarifas form", "submit");
  await p.ir("#contratos"); await p.ir("#ajustes");
  es("ya guardados, sale lo guardado", [p.$("#costa-solo").value.replace(/\D/g, ""), (await panel("GET", "datos")).d.ajustes.tarifas.precios.costa.solo], ["9999", 999900]);
});

await grupo("anticipo devuelto: ni otra fecha ni cobro del saldo", async () => {
  const env = entorno();
  const panel = await panelDe(env), nuevo = contratos(env, panel);
  const id = await nuevo();
  const mover = async (fecha) => { const r = await panel("POST", "mover", { id, fecha, hora: "", lugar: "Zipolite" }); return [r.estado, r.d.error]; };
  const c = filasDe(env).find((x) => x.id === id);
  await evento(env, "charge.refunded", { id: "ch_9", object: "charge", payment_intent: c.pago, amount_refunded: c.anticipo, currency: c.moneda, metadata: {} });
  es("con todo el anticipo devuelto no cambia de fecha", await mover(sumarDias(FECHA, 3)), [409, "devuelto"]);
  env.DB.filas("UPDATE cotizaciones SET devuelto = 0, disputa_estado = 'lost' WHERE id = ?", id);
  es("ni si el banco se lo regresó", await mover(sumarDias(FECHA, 3)), [409, "devuelto"]);
  env.DB.filas("UPDATE cotizaciones SET estado = 'conflicto', disputa_estado = NULL WHERE id = ?", id);
  await evento(env, "charge.refunded", { id: "ch_9", object: "charge", payment_intent: c.pago, amount_refunded: c.anticipo, currency: c.moneda, metadata: {} });
  es("un pago sin fecha, ya devuelto completo, deja de pedir que lo devuelvan", filasDe(env).find((x) => x.id === id).estado, "cancelada");
});

/* ---------- devoluciones y reclamaciones ---------- */
await grupo("devoluciones y reclamaciones del banco", async () => {
  const env = entorno();
  const panel = await panelDe(env), nuevo = contratos(env, panel), hoy = hoyMexico();
  const cobrar = async (importe) => { const s = pagar((await pedir(env, "POST", "/api/propina", { datos: { importe, moneda: "mxn" }, ip: `198.19.0.${++redes & 255}` })).d.url.split("/").pop()); await pagado(env, s); return s; };
  const cargo = (pago, devuelto, extra = {}) => evento(env, "charge.refunded", { id: "ch_1", object: "charge", payment_intent: pago, amount_refunded: devuelto, currency: "mxn", metadata: {}, ...extra });
  const vence = Math.floor(Date.parse(`${sumarDias(hoy, 9)}T23:59:59Z`) / 1000);
  const disputa = (tipo, pago, status, extra = {}) => evento(env, `charge.dispute.${tipo}`, { id: "du_1", object: "dispute", amount: 20000, currency: "mxn", charge: "ch_1", payment_intent: pago, status, evidence_details: { due_by: status.endsWith("needs_response") ? vence : null }, ...extra });
  const propinas = async () => (await panel("GET", "datos")).d.propinas;
  const deBase = (s) => env.DB.filas("SELECT devuelto, disputa, disputa_estado, disputa_vence FROM propinas WHERE id = ?", s.id)[0];

  const [p, q] = [await cobrar(50000), await cobrar(20000)];
  AVISOS.length = 0;
  es("devolución parcial y luego completa; repetida o atrasada no cambia nada", [(await cargo(p.payment_intent, 10000)).estado, (await cargo(p.payment_intent, 50000)).estado, (await cargo(p.payment_intent, 50000)).estado, (await cargo(p.payment_intent, 10000)).estado, deBase(p).devuelto], [200, 200, 200, 200, 50000]);
  es("avisa solo de lo nuevo, con el importe", AVISOS.map((a) => [a.tipo, a.titulo]), [["devolucion", "Devuelto $100 MXN"], ["devolucion", "Devuelto $500 MXN"]]);
  es("los totales restan lo devuelto", ((x) => [x.total.mxn, x.mes.mxn, x.hoy.mxn, x.cuantas])(await propinas()), [20000, 20000, 20000, 2]);

  AVISOS.length = 0;
  await disputa("created", q.payment_intent, "needs_response");
  es("reclamación: qué es y hasta cuándo se contesta", deBase(q), { devuelto: 0, disputa: "du_1", disputa_estado: "needs_response", disputa_vence: sumarDias(hoy, 9) });
  await disputa("updated", q.payment_intent, "needs_response"); await disputa("updated", q.payment_intent, "under_review"); await disputa("created", q.payment_intent, "needs_response");
  es("repetida o en desorden, no regresa", [deBase(q).disputa_estado, deBase(q).disputa_vence], ["under_review", null]);
  es("se avisa una vez, y contestada ya no", AVISOS.map((a) => [a.tipo, a.titulo, / Contesta en Stripe antes del /.test(a.texto)]), [["disputa", "Un banco reclama $200 MXN", true]]);
  await disputa("closed", q.payment_intent, "lost"); await disputa("updated", q.payment_intent, "under_review");
  es("perdida: se avisa, ya no cuenta y no se reabre sola", [deBase(q).disputa_estado, AVISOS.length, AVISOS.at(-1).titulo, (await propinas()).total.mxn], ["lost", 2, "El banco le devolvió el dinero a quien pagó", 0]);
  await disputa("updated", q.payment_intent, "appeal_needs_response");
  es("salvo que haya apelación", deBase(q).disputa_estado, "appeal_needs_response");
  await disputa("closed", q.payment_intent, "won");
  es("y si se gana, vuelve a contar", [deBase(q).disputa_estado, (await propinas()).total.mxn], ["won", 20000]);
  // Una consulta del banco que después se vuelve reclamación.
  const r = await cobrar(20000);
  for (const estado of ["warning_needs_response", "warning_under_review", "needs_response"]) await disputa("updated", r.payment_intent, estado, { id: "du_2" });
  es("una consulta que pasa a reclamación", [deBase(r).disputa_estado, deBase(r).disputa_vence], ["needs_response", sumarDias(hoy, 9)]);

  // Contrato: el anticipo y el saldo son pagos distintos.
  const id = await nuevo(), c = estadoDe(env, id), f = S.facturas.get(c.factura);
  Object.assign(f, { status: "paid", pago: "pi_del_saldo" });
  await evento(env, "invoice.paid", f);
  AVISOS.length = 0;
  await cargo(c.pago, 7000); await disputa("created", "pi_del_saldo", "needs_response", { id: "du_3", amount: 500000 }); await cargo("pi_del_saldo", 9000);
  const k = estadoDe(env, id);
  es("cada quien con lo suyo", [k.devuelto, k.disputa, k.saldo_pago, k.saldo_devuelto, k.saldo_disputa, k.saldo_disputa_estado, k.estado], [7000, null, "pi_del_saldo", 9000, "du_3", "needs_response", "liquidada"]);
  es("el aviso dice de qué contrato", [AVISOS.map((a) => a.titulo), AVISOS.every((a) => a.texto.includes("Mazunte, Oaxaca") && !a.texto.includes("Ana"))], [["Devuelto $70 MXN", "Un banco reclama $5,000 MXN", "Devuelto $90 MXN"], true]);
  S.llamadas = [];
  await cargo("pi_del_saldo", 9500);
  es("ya relacionado, no vuelve a preguntar", S.llamadas.length, 0);

  // Las propinas guardadas antes de tener `pago`, y lo que no es de este sitio.
  env.DB.filas("UPDATE propinas SET pago = NULL WHERE id = ?", p.id);
  env.DB.filas("UPDATE propinas SET devuelto = 0");
  await cargo(p.payment_intent, 100);
  es("una propina de antes se reconoce por su página de pago", env.DB.filas("SELECT pago, devuelto FROM propinas WHERE id = ?", p.id)[0], { pago: p.payment_intent, devuelto: 100 });
  const antes = JSON.stringify([filasDe(env), env.DB.filas("SELECT * FROM propinas")]);
  AVISOS.length = 0;
  es("de otro negocio, o sin pago: se recibe y se ignora", [(await cargo("pi_ajeno", 500)).estado, (await disputa("created", "pi_ajeno", "needs_response")).estado, (await disputa("created", null, "needs_response")).estado, JSON.stringify([filasDe(env), env.DB.filas("SELECT * FROM propinas")]) === antes, AVISOS.length], [200, 200, 200, true, 0]);
  S.falla = (l) => l.ruta === "/v1/invoice_payments";
  es("si Stripe no responde, se le pide que repita", (await cargo("pi_ajeno", 500)).estado, 500);
  S.falla = null; S.prohibe = (l) => l.ruta === "/v1/invoice_payments";
  es("sin permiso no sirve repetir", (await cargo("pi_ajeno", 500)).estado, 200);
  S.prohibe = null;
  const pronto = pagar(paginaDe(await reservar(env, { clave: undefined, fecha: sumarDias(FECHA, 77) })).id);
  es("antes que el aviso del pago: que repita", [(await cargo(pronto.payment_intent, 500)).estado, (await pagado(env, pronto)).estado, (await cargo(pronto.payment_intent, 500)).estado, filasDe(env).find((x) => x.sesion === pronto.id).devuelto], [500, 200, 200, 500]);

  // En la pantalla.
  env.DB.filas("UPDATE propinas SET disputa_estado = NULL, disputa = NULL, devuelto = 0, devuelto_el = NULL");
  await panel("GET", "datos");
  let v = await pantalla(env, panel, "#hoy");
  const atender = () => v.$("#b-atencion").textContent, ligas = () => v.$("#b-atencion").querySelectorAll("a").map((x) => x.atributos.href);
  es("por atender: la reclamación con su límite y la devolución", [/Un banco reclama este pago\.Es el saldo de Ana López, para el .+\. Contesta en Stripe antes del /.test(atender()), atender().includes("Devuelto $70\u00a0MXN."), atender().includes("Devuelto $95\u00a0MXN.")], [true, true, true]);
  es("con el enlace directo a cada pago", [ligas().includes("https://dashboard.stripe.com/test/payments/pi_del_saldo"), ligas().includes(`https://dashboard.stripe.com/test/payments/${c.pago}`)], [true, true]);
  es("el enlace a Stripe es para ver la cuenta, no «el saldo real»", [v.$("#b-recibido a").textContent, v.$("#b-recibido a").atributos.href], ["Ver toda la cuenta en Stripe", "https://dashboard.stripe.com/test/balance/overview"]);
  es("lo que entró descuenta lo devuelto", v.$("#b-recibido").querySelectorAll("tr")[2].querySelector(".monto").textContent, "$18,830.01\u00a0MXN");
  env.DB.filas("UPDATE cotizaciones SET devuelto_el = ?, saldo_disputa_estado = 'under_review'", haceDias(16));
  v = await pantalla(env, panel, "#hoy");
  es("lo contestado y lo de hace dos semanas ya no está por atender", [atender().includes("Un banco reclama"), atender().includes("Devuelto")], [false, false]);
  v = await pantalla(env, panel, "#contratos");
  es("en el contrato se queda", [/pagado \(hoy\), devuelto \$70/.test(v.$(`#c-${id}`).textContent), /devuelto \$95\u00a0MXN, el banco revisa la reclamación/.test(v.$(`#c-${id}`).textContent)], [true, true]);
});

/* ---------- avisos al teléfono ---------- */
await grupo("avisos al teléfono: uno por cada hecho nuevo", async () => {
  const env = entorno();
  const panel = await panelDe(env), nuevo = contratos(env, panel);
  const tomar = () => AVISOS.splice(0);
  const s = pagar((await pedir(env, "POST", "/api/propina", { datos: { importe: 1550, moneda: "usd" } })).d.url.split("/").pop());
  await Promise.all([pagado(env, s), pedir(env, "GET", `/api/gracias?sesion=${s.id}`), pagado(env, s)]);
  const [propina, ...mas] = tomar();
  es("propina: una vez, con su importe", [propina.tipo, propina.titulo, propina.ruta, mas], ["propina", "Propina de US$15.50", "#hoy", []]);
  const r = await reservar(env), pr = pagar(paginaDe(r).id);
  await Promise.all([pagado(env, pr), pedir(env, "GET", `/api/gracias?sesion=${pr.id}`)]);
  await pagado(env, pr);
  const [apartada, ...otras] = tomar();
  es("fecha apartada desde el sitio", [apartada.tipo, apartada.titulo.startsWith("Apartaron el "), apartada.texto, apartada.ruta, otras], ["apartada", true, "Pagaron $9,000 MXN para que toques en Mazunte, Oaxaca a las 20:00.", "#hoy", []]);
  await pagado(env, { ...pr, id: "cs_test_dobleaviso1", payment_intent: "pi_doble_aviso" }); await pagado(env, { ...pr, id: "cs_test_dobleaviso1", payment_intent: "pi_doble_aviso" });
  es("pago doble", tomar().map((a) => [a.tipo, a.titulo]), [["conflicto", "Pagaron dos veces $9,000 MXN"]]);
  const id = await nuevo(null, { fecha: sumarDias(FECHA, 50) });
  es("anticipo de una cotización", tomar().map((a) => [a.tipo, a.ruta]), [["apartada", "#contratos"]]);
  const f = S.facturas.get(estadoDe(env, id).factura);
  f.status = "paid";
  await Promise.all([evento(env, "invoice.paid", f), evento(env, "invoice.paid", f)]);
  es("saldo pagado", tomar().map((a) => [a.tipo, a.titulo]), [["saldo", "Pagaron el saldo de $5,000 MXN"]]);
  // La factura no sale: se avisa al fallar, no en cada reintento de Stripe.
  const otra = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 60) })).d.id, so = pagar((await abrirPago(env, otra, "192.0.2.99")).id);
  S.falla = (l) => l.ruta === "/v1/invoices";
  es("sin factura, Stripe reintenta", [(await pagado(env, so)).estado, (await pagado(env, so)).estado], [500, 500]);
  es("factura que no salió, una vez", tomar().map((a) => a.tipo), ["apartada", "factura"]);
  S.falla = null;
  await pagado(env, so);
  es("al salir se quita la marca", [tomar(), estadoDe(env, otra).factura_fallo, S.facturas.get(estadoDe(env, otra).factura).enviada], [[], null, 1]);
});

/* ---------- página de pago y facturas ---------- */
await grupo("página de pago y facturas: marca, banco, contrato y condiciones", async () => {
  const env = entorno();
  const { CONDICIONES } = await import("../functions/_pago.js");
  const r = await reservar(env, { idioma: "en" }), { p } = S.llamadas.at(-1);
  const marca = (q) => Object.fromEntries([...q].filter(([k]) => k.startsWith("branding_settings")).map(([k, v]) => [k.slice(18, -1).replace("][", "."), v]));
  const MARCA = { display_name: "Vicente Diablo", button_color: "#CC0033", background_color: "#FFFFFF", border_style: "rounded", "icon.type": "url", "icon.url": `${ORIGEN}/apple-touch-icon.png` };
  es("la página lleva la cara del sitio", marca(p), MARCA);
  es("en el banco y con la confirmación del banco", [p.get("payment_intent_data[statement_descriptor_suffix]"), p.get("payment_method_options[card][request_three_d_secure]")], ["VICENTE DIABLO", "any"]);
  es("la factura del anticipo lleva a su contrato", p.get("invoice_creation[invoice_data][footer]"), `Sistemas Digitales collects the payment on Vicente’s behalf. Your statement will show SISDIG VICENTE DIABLO. Your contract is at ${ORIGEN}/cotizacion/?c=${r.d.id} and the terms are at ${ORIGEN}/legal/terminos/`);
  await pedir(env, "POST", "/api/propina", { datos: { importe: 1000, moneda: "usd" } });
  const { p: q } = S.llamadas.at(-1);
  es("la propina: la misma cara, sin pedir confirmación del banco", [marca(q), q.get("payment_method_options[card][request_three_d_secure]")], [MARCA, null]);
  await pedir(env, "POST", "/api/propina", { datos: { importe: 1000, moneda: "usd" }, base: "http://localhost:8788", origen: "http://localhost:8788" });
  es("en local va sin icono: Stripe no lo podría abrir", Object.keys(marca(S.llamadas.at(-1).p)), ["display_name", "button_color", "background_color", "border_style"]);
  es("con la hora se guarda qué condiciones aceptó", [estadoDe(env, r.d.id).condiciones, Boolean(estadoDe(env, r.d.id).aceptado)], [CONDICIONES, true]);
  // Si las condiciones publicadas cambian de fecha, la constante tiene que cambiar con ellas.
  const [, d, mes, anio] = /Versión del (\d{1,2}) de (\p{L}+) de (\d{4})/u.exec(readFileSync(join(RAIZ, "sitio/legal/terminos/index.html"), "utf8"));
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  es("es la versión publicada", CONDICIONES, `${anio}-${String(MESES.indexOf(mes) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`);
});

/* ---------- cancelar a última hora ---------- */
await grupo("cancelar a última hora: anular la factura o dejarla por cobrar", async () => {
  const env = entorno();
  const panel = await panelDe(env), nuevo = contratos(env, panel), hoy = hoyMexico();
  const pronto = async (dias) => { const id = await nuevo(); env.DB.filas("UPDATE cotizaciones SET fecha = ?, factura_vence = ? WHERE id = ?", sumarDias(hoy, dias), sumarDias(hoy, 1), id); return id; };
  const cancelar = async (id, saldo) => { const r = await panel("POST", "cancelar", { id, saldo }); return r.estado === 200 ? r.d : [r.estado, r.d.error]; };
  const factura = (id) => S.facturas.get(estadoDe(env, id).factura);
  const [a, b, c, d] = [await pronto(7), await pronto(6), await pronto(8), await pronto(2)];
  es("con 8 días todavía se vende la fecha: solo se anula", [await cancelar(c, "cobrar"), estadoDe(env, c).estado, factura(c).status], [[422, "datos"], "apartada", "open"]);
  es("lo que no existe", await cancelar(a, "regalar"), [422, "datos"]);
  es("anular, como siempre", [await cancelar(b, "anular"), factura(b).status, estadoDe(env, b).por_cobrar], [{ ok: true, devolver: 0, compensar: 0, por_cobrar: false }, "void", 0]);
  es("una anulada ya no se puede dejar por cobrar", await cancelar(b, "cobrar"), [409, "estado"]);
  es("dejarla por cobrar", [await cancelar(a, "cobrar"), await cancelar(a, "cobrar"), estadoDe(env, a).estado, factura(a).status], [{ ok: true, devolver: 0, compensar: 0, por_cobrar: true }, { ok: true, devolver: 0, compensar: 0, por_cobrar: true }, "cancelada", "open"]);
  es("la fecha queda libre", (await pedir(env, "GET", "/api/estado")).d.ocupadas.includes(sumarDias(hoy, 7)), false);
  es("el cliente todavía llega a su factura", [(await pedir(env, "GET", `/api/saldo?c=${a}`)).destino, (await pedir(env, "GET", `/api/cotizacion?c=${a}`)).d.factura_url, (await pedir(env, "GET", `/api/cotizacion?c=${b}`)).d.factura_url], [factura(a).hosted_invoice_url, `/api/saldo?c=${a}`, null]);
  // Aunque haya muchos contratos, el que debe sigue a la vista.
  env.DB.filas("UPDATE cotizaciones SET creado = ? WHERE id = ?", haceDias(300), a);
  env.DB.filas(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 260)
    INSERT INTO cotizaciones (id, creado, nombre, fecha, lugar, detalle, moneda, total, anticipo, estado) SELECT 'vieja-' || i, ?1, 'X', '2020-01-01', 'X', 'X', 'mxn', 2000, 1000, 'cancelada' FROM n`, haceDias(3));
  es("no se pierde entre 260 canceladas", (await panel("GET", "datos")).d.cotizaciones.find((x) => x.id === a)?.por_cobrar, 1);
  env.DB.filas("DELETE FROM cotizaciones WHERE id LIKE 'vieja-%'");
  let p = await pantalla(env, panel, "#hoy");
  es("por atender", [/La contratación de Ana López se canceló y queda saldo por cobrar\./.test(p.$("#b-atencion").textContent), Boolean(p.$(`#b-atencion [data-foco=n-${a}]`))], [true, true]);
  p = await pantalla(env, panel, "#contratos");
  es("en contratos, entre los que siguen en pie", [p.$(`#c-${a} .como`).textContent, p.$("#b-lista details").querySelector(`#c-${a}`) === null, p.$(`#c-${a}`).textContent.includes("el saldo quedó por cobrar"), Boolean(p.$(`[data-foco=o-${a}]`))], ["Cancelada, saldo por cobrar", true, true, false]);
  // Mientras se deba, sus datos no se borran aunque la fecha haya pasado.
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoy, -3), a);
  es("con deuda no se olvida", (await panel("POST", "olvidar", { contrato: a })).estado, 409);
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoy, 7), a);
  // Vence y no paga: se avisa. Paga: queda bien registrado, sin marcarse como error.
  env.DB.filas("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?", sumarDias(hoy, -1), a);
  porRevisar(env); AVISOS.length = 0;
  await pedir(env, "GET", "/api/estado");
  es("vencida, avisa", AVISOS.map((x) => x.tipo), ["vencido"]);
  Object.assign(factura(a), { status: "paid" }); AVISOS.length = 0;
  await evento(env, "invoice.paid", factura(a));
  es("pagada: sigue cancelada, sin deuda y sin conflicto", [estadoDe(env, a).estado, Boolean(estadoDe(env, a).saldo_pagado), AVISOS.map((x) => [x.tipo, x.titulo])], ["cancelada", true, [["saldo", "Pagaron el saldo de $5,000 MXN"]]]);
  p = await pantalla(env, panel, "#contratos");
  es("y así se ve", p.$(`#c-${a} .como`).textContent, "Cancelada, saldo pagado");
  es("cancelar otra vez no borra que se cobró", [(await panel("POST", "cancelar", { id: a })).estado, estadoDe(env, a).por_cobrar], [200, 1]);

  // Desde la pantalla: pregunta y respeta la elección.
  p = await pantalla(env, panel, "#contratos");
  const dicho = await p.confirmar(`[data-foco=x-${d}]`, "click", "si otra");
  es("pregunta qué hacer con la factura", /Faltan 2 días y todavía debe el saldo de \$5,000\u00a0MXN\. Por las condiciones paga el precio completo, pero puedes anular su factura o dejarla por cobrar\./.test(dicho));
  es("la deja por cobrar y lo dice", [factura(d).status, estadoDe(env, d).por_cobrar, /^Cancelaste la contratación de Ana López\. Su factura de \$5,000\u00a0MXN sigue abierta/.test(p.texto("#b-lista .resultado")), p.$("#confirmar-otra")], ["open", 1, true, null]);
  await p.confirmar(`[data-foco=n-${d}]`);
  es("perdonarla la anula", [factura(d).status, estadoDe(env, d).por_cobrar, p.texto("#b-lista .resultado")], ["void", 0, "Anulaste la factura del saldo de Ana López."]);
  const e = await pronto(3);
  p = await pantalla(env, panel, "#contratos");
  await p.confirmar(`[data-foco=x-${e}]`, "click", "si si");
  es("la primera opción anula", [factura(e).status, estadoDe(env, e).por_cobrar], ["void", 0]);
  const g = await pronto(4);
  p = await pantalla(env, panel, "#contratos");
  await p.confirmar(`[data-foco=x-${g}]`, "click", false);
  es("«Volver» no cancela", [estadoDe(env, g).estado, factura(g).status], ["apartada", "open"]);
  const lejos = await nuevo();
  p = await pantalla(env, panel, "#contratos");
  await p.tocar(`[data-foco=x-${lejos}]`); await p.tocar("#confirmar-si");
  es("con tiempo no pregunta: dice que se anula", [p.$("#confirmar-otra"), p.$("#confirmar-texto").textContent.includes("Se anula la factura del saldo")], [null, true]);
  // La factura no había salido: se puede mandar aunque ya esté cancelada.
  const sin = await pronto(5);
  env.DB.filas("UPDATE cotizaciones SET factura = NULL, factura_url = NULL WHERE id = ?", sin);
  await cancelar(sin, "cobrar");
  es("se le manda la factura que faltaba", [(await panel("POST", "factura", { id: sin })).estado, factura(sin).status], [200, "open"]);
});

/* ---------- cuánto se devuelve ---------- */
await grupo("una pantalla vieja no deshace lo que hizo otra, y una factura anulada a mano se repone", async () => {
  const env = entorno(), panel = await panelDe(env), nuevo = contratos(env, panel), hoy = hoyMexico();
  const factura = (id) => S.facturas.get(estadoDe(env, id).factura), visto = (id) => { const { estado, fecha, hora, lugar } = estadoDe(env, id); return { estado, fecha, hora, lugar }; };
  const pide = async (ruta, x) => { const r = await panel("POST", ruta, x); return r.estado === 200 ? 200 : [r.estado, r.d.error]; };

  const a = await nuevo(), antes = visto(a);
  await panel("POST", "cancelar", { id: a, quien: "vicente" });
  const debe = estadoDe(env, a), otra = { id: a, fecha: sumarDias(FECHA, 40), hora: antes.hora, lugar: antes.lugar };
  es("cancelada en un teléfono: el otro no la revive sin verlo", [await pide("mover", { ...otra, antes }), estadoDe(env, a).estado, estadoDe(env, a).compensar === debe.compensar && debe.compensar > 0], [[409, "estado"], "cancelada", true]);
  es("viéndola cancelada, sí se le pone otra fecha", [await pide("mover", { ...otra, antes: visto(a) }), estadoDe(env, a).estado], [200, "apartada"]);

  const b = await nuevo();
  env.DB.filas("UPDATE cotizaciones SET fecha = ?, factura_vence = ? WHERE id = ?", sumarDias(hoy, 5), sumarDias(hoy, 1), b);
  await panel("POST", "cancelar", { id: b, saldo: "cobrar" });
  es("ni perdona el saldo que el otro dejó por cobrar", [await pide("cancelar", { id: b, estado: "apartada", fecha: sumarDias(hoy, 5), quien: "cliente", saldo: "anular" }), estadoDe(env, b).por_cobrar, factura(b).status], [[409, "estado"], 1, "open"]);
  es("«Ya no se lo cobro» sí", [await pide("cancelar", { id: b, saldo: "anular" }), estadoDe(env, b).por_cobrar, factura(b).status], [200, 0, "void"]);

  const c = await nuevo(), primera = factura(c);
  primera.status = "void";
  await pedir(env, "GET", `/api/saldo?c=${c}`);
  es("anulada en Stripe: el cliente ya no ve un botón que no cobra", (await pedir(env, "GET", `/api/cotizacion?c=${c}`)).d.factura_url, null);
  es("y el panel manda otra", [await pide("factura", { id: c }), factura(c).status, factura(c).id !== primera.id], [200, "open", true]);

  const r = await reservar(env, { fecha: sumarDias(FECHA, 60) });
  await pagado(env, pagar(paginaDe(r).id));
  await panel("POST", "cancelar", { id: r.d.id });
  es("cancelada, la misma pestaña puede volver a reservar ese día", (await reservar(env, { fecha: sumarDias(FECHA, 60) })).estado, 200);

  // Dos errores seguidos de Stripe: cada intento lleva otra clave, porque la primera repite su error un día entero.
  const d = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: sumarDias(FECHA, 80) })).d.id, claves = () => S.llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/v1/invoices").map((l) => l.clave);
  S.falla = (l) => l.metodo === "POST" && l.ruta === "/v1/invoices"; S.llamadas.length = 0;
  await pagado(env, pagar((await abrirPago(env, d)).id));
  await new Promise((f) => setTimeout(f, 3)); await pide("factura", { id: d }); await new Promise((f) => setTimeout(f, 3)); await pide("factura", { id: d });
  S.falla = null;
  es("cada intento es nuevo para Stripe", [claves().length >= 3, new Set(claves().slice(-2)).size], [true, 2]);
  es("y al volver sale una sola factura", [await pide("factura", { id: d }), [...S.facturas.values()].filter((f) => f.metadata.cotizacion === d).length], [200, 1]);
});

await grupo("cancelar: cuánto se devuelve según las condiciones", async () => {
  // Días hábiles con los descansos de la ley: 1 de enero, primer lunes de febrero, 25 de diciembre.
  es("días hábiles", [sumarHabiles("2026-12-24", 1), sumarHabiles("2026-12-29", 5), sumarHabiles("2027-01-29", 1), sumarHabiles("2030-09-30", 1)], ["2026-12-28", "2027-01-06", "2027-02-02", "2030-10-02"]);
  const base = { id: "a".repeat(22), origen: "sitio", estado: "apartada", pago: "pi_1", total: 10_000, anticipo: 5_000, anticipo_pagado: "2027-03-01T18:00:00Z", saldo_pagado: null, devuelto: 0, saldo_devuelto: 0, disputa_estado: null, saldo_disputa_estado: null };
  const si = (x, quien, hoy) => { const r = alCancelar({ ...base, ...x }, quien, hoy); return [r.regla, r.devolver, r.compensar]; };
  const LISTA = { estado: "liquidada", saldo_pagado: "2027-04-01T18:00:00Z" };
  es("cliente: hasta el quinto día hábil, todo", [si({ fecha: "2027-03-20" }, "cliente", "2027-03-08"), si({ fecha: "2027-03-20" }, "cliente", "2027-03-09")], [["cinco", 5_000, 0], ["anticipo", 0, 0]]);
  es("una cotización para dentro de diez días hábiles no tiene esos cinco", [si({ fecha: "2027-03-12", origen: "panel" }, "cliente", "2027-03-02"), si({ fecha: "2027-03-12" }, "cliente", "2027-03-02"), si({ fecha: "2027-03-17", origen: "panel" }, "cliente", "2027-03-02")], [["anticipo", 0, 0], ["cinco", 5_000, 0], ["cinco", 5_000, 0]]);
  es("cliente: 31, 30, 8 y 7 días", ["2027-04-29", "2027-04-30", "2027-05-22", "2027-05-23"].map((hoy) => si({ fecha: "2027-05-30" }, "cliente", hoy)), [["tiempo", 5_000, 0], ["anticipo", 0, 0], ["anticipo", 0, 0], ["total", 0, 0]]);
  es("si ya había pagado todo, el saldo regresa solo con más de 7 días", ["2027-04-29", "2027-05-22", "2027-05-23"].map((hoy) => si({ ...LISTA, fecha: "2027-05-30" }, "cliente", hoy)), [["tiempo", 10_000, 0], ["anticipo", 5_000, 0], ["total", 0, 0]]);
  es("Vicente: devuelve y compensa igual, nunca menos del 20 %", ["2027-04-29", "2027-05-22", "2027-05-23"].map((hoy) => si({ fecha: "2027-05-30" }, "vicente", hoy)), [["vicente", 5_000, 2_000], ["vicente", 5_000, 5_000], ["vicente", 5_000, 10_000]]);
  es("con un anticipo chico, el 20 %", si({ fecha: "2027-05-30", anticipo: 1_000 }, "vicente", "2027-05-22"), ["vicente", 1_000, 2_000]);
  es("nadie: lo pagado, sin penas", si({ ...LISTA, fecha: "2027-05-30" }, "nadie", "2027-05-29"), ["nadie", 10_000, 0]);
  es("lo ya devuelto o perdido con el banco no se devuelve dos veces", [si({ fecha: "2027-05-30", devuelto: 1_500 }, "nadie", "2027-05-01"), si({ fecha: "2027-05-30", disputa_estado: "lost" }, "nadie", "2027-05-01")], [["nadie", 3_500, 0], ["nadie", 0, 0]]);

  // De punta a punta: queda pendiente hasta que Stripe avisa de la devolución.
  const env = entorno(), panel = await panelDe(env), nuevo = contratos(env, panel);
  const [a, b, c] = [await nuevo(), await nuevo(), await nuevo()];
  const mitad = estadoDe(env, a).anticipo, fila = async (id) => (await panel("GET", "datos")).d.cotizaciones.find((x) => x.id === id);
  const devolver = (id, cuanto) => evento(env, "charge.refunded", { id: "ch_1", object: "charge", payment_intent: estadoDe(env, id).pago, amount_refunded: cuanto, currency: "mxn", metadata: {} });
  es("quien no existe", (await panel("POST", "cancelar", { id: a, quien: "otro" })).d, { error: "datos", campos: ["quien"] });
  es("en el panel, antes de cancelar", Object.values((await fila(a)).si_cancela).map((x) => x.regla), ["cinco", "vicente", "nadie"]);
  let p = await pantalla(env, panel, "#contratos");
  const dicho = await p.confirmar(`[data-foco=x-${a}]`, "click", "vicente si");
  es("pregunta quién canceló y dice cuánto toca", [/¿Quién canceló la contratación de Ana López\?/.test(dicho), /Se le devuelve lo que pagó, \$[\d,.]+\u00a0MXN, y además le tocan \$[\d,.]+\u00a0MXN porque canceló Vicente\./.test(dicho)], [true, true]);
  es("lo guarda", [estadoDe(env, a).estado, estadoDe(env, a).cancelo, estadoDe(env, a).por_devolver, estadoDe(env, a).compensar], ["cancelada", "vicente", mitad, Math.ceil(estadoDe(env, a).total / 5)]);
  const cliente = async (id) => { const { pagado: pago, por_devolver, compensar, devuelto } = (await pedir(env, "GET", `/api/cotizacion?c=${id}`)).d; return [pago, por_devolver, compensar, devuelto]; };
  es("el cliente ve lo suyo", await cliente(a), [mitad, mitad, estadoDe(env, a).compensar, 0]);
  p = await pantalla(env, panel, "#hoy");
  es("se queda por atender", /La contratación de Ana López se canceló\.Falta devolverle \$[\d,.]+\u00a0MXN y pagarle \$[\d,.]+\u00a0MXN porque canceló Vicente\./.test(p.$("#b-atencion").textContent), true);
  await devolver(a, mitad);
  es("al devolverlo en Stripe solo queda lo demás", [(await fila(a)).falta_devolver, await cliente(a), /Falta pagarle/.test((await pantalla(env, panel, "#hoy")).$("#b-atencion").textContent)], [0, [0, 0, estadoDe(env, a).compensar, mitad], true]);
  p = await pantalla(env, panel, "#hoy");
  await p.confirmar(`[data-foco=s-${a}]`);
  es("«Ya quedó» lo quita", [estadoDe(env, a).compensar, Boolean((await pantalla(env, panel, "#hoy")).$(`[data-foco=s-${a}]`))], [0, false]);
  es("resolver uno que sigue en pie: no", (await panel("POST", "cancelar", { id: b, resuelto: true })).estado, 409);
  // Arrepentirse a tiempo: con la devolución se cierra solo y ya se pueden borrar sus datos.
  await panel("POST", "cancelar", { id: b, quien: "cliente" });
  es("primeros cinco días: todo", [estadoDe(env, b).por_devolver, (await fila(b)).puede_volver], [mitad, true]);
  await devolver(b, mitad);
  es("devuelto: no queda nada pendiente ni puede volver", [(await fila(b)).falta_devolver, (await fila(b)).puede_volver, (await pantalla(env, panel, "#contratos")).$(`#c-${b} .como`).textContent], [0, false, "Cancelada"]);
  // Le devolvieron el anticipo sin cancelar: no se le cobra el saldo y el panel lo dice.
  await devolver(c, mitad);
  env.DB.filas("UPDATE cotizaciones SET factura_vence = ?, recordado = NULL WHERE id = ?", sumarDias(hoyMexico(), 3), c);
  porRevisar(env); S.llamadas = [];
  await pedir(env, "GET", "/api/estado");
  es("no se le recuerda un saldo que ya no debe", llamadasA(/\/send$/), 0);
  es("y avisa que el contrato sigue en pie", /El anticipo de Ana López se devolvió y su contrato sigue en pie\./.test((await pantalla(env, panel, "#hoy")).$("#b-atencion").textContent), true);
});

await grupo("pagos por fuera: transferencia o efectivo", async () => {
  const env = entorno(), panel = await panelDe(env);
  const anotar = async (id, que, x = {}) => { const { estado, fecha } = estadoDe(env, id); const r = await panel("POST", "pagado", { id, que, estado, fecha, ...x }); return r.estado === 200 ? 200 : [r.estado, r.d.error]; };
  const cotizar = async (fecha, nombre = "Ana López") => (await panel("POST", "cotizacion", { ...COTIZACION, fecha, nombre })).d.id;
  const fila = (id) => (({ estado, pago, saldo_pagado, factura }) => [estado, pago, Boolean(saldo_pagado), Boolean(factura)])(estadoDe(env, id));
  const a = await cotizar(FECHA), b = await cotizar(FECHA, "Beto");
  es("sin decir qué, o de quien no existe", [await anotar(a, "todo"), (await panel("POST", "pagado", { id: "z".repeat(22), que: "saldo" })).estado], [[422, "datos"], 404]);
  es("el saldo antes que el anticipo, no", await anotar(a, "saldo"), [409, "estado"]);
  es("si cambió mientras lo veías, no", await anotar(a, "anticipo", { fecha: sumarDias(FECHA, 1) }), [409, "estado"]);

  // Tenía abierta su página de pago: se cierra, y el día queda tomado para los demás.
  const pagina = (await abrirPago(env, a)).id, otra = (await abrirPago(env, b)).id;
  let p = await pantalla(env, panel, "#contratos");
  const dicho = await p.confirmar(`[data-foco=p-${a}]`);
  es("pregunta y aparta la fecha", [/¿Ana López ya te pagó \$[\d,.]+\u00a0MXN\?/.test(dicho), fila(a), S.sesiones.get(pagina).status, S.sesiones.get(otra).status], [true, ["apartada", `fuera-${a}`, false, false], "expired", "expired"]);
  es("en el sitio sale ocupado", (await pedir(env, "GET", "/api/estado")).d.ocupadas.includes(FECHA), true);
  es("el mismo día no se aparta dos veces, ni el mismo pago", [await anotar(b, "anticipo"), await anotar(a, "anticipo")], [[409, "fecha_ocupada"], [409, "estado"]]);
  const cliente = (await pedir(env, "GET", `/api/cotizacion?c=${a}`)).d;
  es("el cliente la ve apartada, sin enlaces a Stripe", [cliente.estado, cliente.fuera, cliente.factura_url ?? null], ["apartada", true, null]);
  es("cambiar de fecha no manda factura", [(await panel("POST", "mover", { id: a, fecha: sumarDias(FECHA, 3), hora: "", lugar: "Mazunte", antes: (({ estado, fecha, hora, lugar }) => ({ estado, fecha, hora, lugar }))(estadoDe(env, a)) })).estado, fila(a)], [200, ["apartada", `fuera-${a}`, false, false]]);
  p = await pantalla(env, panel, "#contratos");
  await p.confirmar(`[data-foco=p-${a}]`);
  es("y el saldo la deja pagada", fila(a), ["liquidada", `fuera-${a}`, true, false]);

  // Anticipo en línea y saldo por transferencia: su factura queda pagada en Stripe para que no le siga cobrando.
  const nuevo = contratos(env, panel), c = await nuevo(null, { fecha: sumarDias(FECHA, 12) });
  const factura = estadoDe(env, c).factura;
  es("saldo por fuera con factura", [await anotar(c, "saldo"), estadoDe(env, c).estado, S.facturas.get(factura).status, S.facturas.get(factura).paid_out_of_band], [200, "liquidada", "paid", true]);
  es("no se anota dos veces", await anotar(c, "saldo"), [409, "estado"]);

  // Pagó en línea y el aviso de Stripe no llegó: cuenta ese pago y no el de fuera.
  const d = await cotizar(sumarDias(FECHA, 20)); pagar((await abrirPago(env, d)).id);
  es("si ya había pagado en línea, se queda con ese pago", [await anotar(d, "anticipo"), estadoDe(env, d).estado, estadoDe(env, d).pago.startsWith("pi_")], [[409, "estado"], "apartada", true]);
  // Canceló quien pagó por fuera: la devolución no está en Stripe.
  const e = await cotizar(sumarDias(FECHA, 26)); await anotar(e, "anticipo");
  await panel("POST", "cancelar", { id: e, quien: "nadie" });
  const pendientes = (await pantalla(env, panel, "#hoy")).$("#b-atencion");
  es("al cancelar pide devolverle sin mandar a Stripe", [/Falta devolverle/.test(pendientes.textContent), pendientes.querySelectorAll("a").some((x) => /Stripe/.test(x.textContent))], [true, false]);
});

/* ---------- la pantalla con lo nuevo ---------- */
await grupo("pantalla del panel: Europa, viajes, trío y comprobar", async () => {
  const env = entorno();
  const panel = await panelDe(env), hoy = hoyMexico();
  const mesProximo = (() => { const d = new Date(`${hoy.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); })();
  const f = (n) => `${mesProximo}-${String(n).padStart(2, "0")}`;
  const enBase = () => env.DB.filas("SELECT fecha, motivo, abierto FROM bloqueos ORDER BY fecha").map((b) => [Number(b.fecha.slice(8)), b.motivo, b.abierto]);
  await panel("POST", "bloqueo", { desde: f(11), motivo: "Familia" });
  let p = await pantalla(env, panel, "#fechas");
  p.escribir({ desde: f(10), hasta: f(12), motivo: "Gira", abierto: "europa" });
  await p.tocar("#b-calendario form", "submit");
  es("marca la temporada y respeta lo cerrado", enBase(), [[10, "Gira", "europa"], [11, "Familia", ""], [12, "Gira", "europa"]]);
  es("lo dice", /^Del .+ estás en Europa\. Esos días solo se puede apartar allá\. Un día ya estaba bloqueado y sigue así\. Para abrirlo allá, libéralo antes\.$/.test(p.texto("#b-calendario .resultado > p") ?? p.$("#b-calendario .resultado p").textContent));
  const clase = (n) => p.$(`.dia[data-foco=${f(n)}]`).atributos.class;
  es("cada día con su color y su nombre", [clase(10), clase(11), p.$(`.dia[data-foco=${f(10)}]`).atributos["aria-label"].endsWith(", en Europa, Gira"), p.$("#b-calendario .leyenda").textContent], ["dia europa", "dia bloqueado", true, "BloqueadoEn Europa"]);
  await p.tocar("#b-calendario .resultado .enlace");
  es("deshacer deja todo como estaba", enBase(), [[11, "Familia", ""]]);
  // Cerrar encima de la temporada y deshacer: vuelve a ser temporada.
  await panel("POST", "bloqueo", { desde: f(20), hasta: f(21), motivo: "Gira", abierto: "europa" });
  p = await pantalla(env, panel, "#fechas");
  await p.tocar("[data-foco=despues]");
  p.escribir({ desde: f(20), hasta: f(21), motivo: "", abierto: "" });
  await p.tocar("#b-calendario form", "submit");
  es("cerrarla", enBase(), [[11, "Familia", ""], [20, "", ""], [21, "", ""]]);
  await p.tocar("#b-calendario .resultado .enlace");
  es("y regresarla", enBase(), [[11, "Familia", ""], [20, "Gira", "europa"], [21, "Gira", "europa"]]);
  // Un toque quita el día y otro lo regresa igual.
  await p.tocar(`.dia[data-foco=${f(20)}]`);
  es("tocar un día de Europa lo quita", [enBase().length, /ya no estás en Europa/.test(p.$("#b-calendario .resultado p").textContent)], [2, true]);
  await p.tocar("#b-calendario .resultado .enlace");
  es("deshacer lo regresa a Europa", enBase()[1], [20, "Gira", "europa"]);

  // Los días de viaje de un contrato pagado se ven, y los del concierto empiezan en 1 y 1.
  await pagado(env, pagar(paginaDe(await reservar(env, { ...MEXICO, clave: undefined })).id));
  p = await pantalla(env, panel, "#fechas");
  for (let i = 0; i < 4 && !p.$(`.dia[data-foco=${FECHA}]`); i++) await p.tocar("[data-foco=despues]");
  const junto = p.$(`.dia[data-foco=${sumarDias(FECHA, 1)}]`) || p.$(`.dia[data-foco=${sumarDias(FECHA, -1)}]`);
  es("el día de viaje aparece ocupado en el sitio", [junto.atributos.class.trim(), /ocupado en el sitio, viaje por el contrato de Ana López$/.test(junto.atributos["aria-label"])], ["dia viaje", true]);
  es("días de viaje de un concierto", [p.$("#p-antes").value, p.$("#p-despues").value], ["1", "1"]);

  // Una reserva sin pagar que ya no cabe por el viaje: el panel lo sabe por el servidor.
  const beto = await reservar(env, { clave: undefined, nombre: "Beto", fecha: sumarDias(FECHA, 2), ...MEXICO });
  await pagado(env, pagar(paginaDe(await reservar(env, { clave: undefined, nombre: "Caro", fecha: sumarDias(FECHA, 3) })).id));
  p = await pantalla(env, panel, "#hoy");
  es("se le ofrece otra fecha", /La fecha que pidió Beto ya no está libre\./.test(p.$("#b-atencion").textContent) && (await panel("GET", "datos")).d.cotizaciones.find((c) => c.id === beto.d.id).ocupada, true);

  // Precios: trío y medias horas.
  p = await pantalla(env, panel, "#ajustes");
  const guardar = async (x) => { p.escribir(x); await p.tocar("#b-tarifas form", "submit"); return p.texto("#horas-falla"); };
  es("trío y hora y media", [await guardar({ "horas-solo": "1.5", "musicos-solo": "1", "costa-solo": "6000", "horas-trio": "2,5", "musicos-trio": "3", "costa-trio": "13500", "cambio-usd": "18", "cambio-eur": "21", sonido: "aparte" }),
    ((t) => [t.formatos.solo, t.formatos.trio, t.precios.costa.trio, t.precios.costa.duo, t.sonido])((await panel("GET", "datos")).d.ajustes.tarifas)], [null, [{ horas: 1.5, musicos: 1 }, { horas: 2.5, musicos: 3 }, 1350000, null, "aparte"]]);
  es("lo que no se ofrece se ve vacío", [p.$("#horas-duo").value, p.$("#musicos-banda").value, p.$("#horas-trio").value], ["", "", "2.5"]);
  es("un cuarto de hora no", [await guardar({ "horas-solo": "1.25" }), await guardar({ "horas-solo": "12.5" }), await guardar({ "horas-solo": "x" })], Array(3).fill("Escribe cuántas horas son, hasta 12. Puede llevar media, por ejemplo 1.5."));
  es("músico y medio tampoco", [await guardar({ "horas-solo": "2", "musicos-solo": "1.5" }), p.texto("#musicos-falla")], [null, "Escribe cuántos músicos son, de 1 a 15."]);

  // Comprobar.
  env.STRIPE_SECRET_KEY = LLAVE.real; S.deposita = false; S.destinos = [{ url: `${ORIGEN}/api/webhook`, status: "enabled", enabled_events: ["*"] }];
  p = await pantalla(env, panel, "#ajustes");
  await p.tocar("[data-foco=comprobar]");
  const lineas = () => p.$("#b-cobros .comprobado").querySelectorAll("li").map((x) => `${x.atributos.class} ${x.textContent}`);
  es("renglón por renglón", [p.$("#b-cobros .resultado p").textContent, lineas().length, lineas()[0], lineas().at(-1).startsWith("ojo Revisa. Stripe todavía no puede mandar el dinero al banco."), (await panel("GET", "datos")).d.cobros],
    ["Se puede cobrar, y hay algo por revisar. Los cobros siguen apagados hasta que los enciendas.", 10, "bien Bien. La cuenta de Stripe puede cobrar.", true, false]);
  S.prohibe = (l) => l.ruta === "/v1/customers";
  await p.tocar("[data-foco=comprobar]");
  es("lo que falla", [p.$("#b-cobros .resultado p").textContent, lineas().filter((x) => x.startsWith("mal"))], ["Hay algo que arreglar antes de cobrar.", ["mal Falla. La llave de Stripe no tiene permiso para crear clientes."]]);
  await p.confirmar("[data-foco=cobros]");
  es("al encender, lo mismo", [p.$("#b-cobros .resultado p").textContent, lineas().filter((x) => x.startsWith("mal")).length], ["Los cobros siguen apagados. Stripe no pasó la comprobación. Abajo dice qué falló.", 1]);
});

/* ---------- avisos al teléfono y propuestas de foros ---------- */
const de64 = (s) => Buffer.from(s, "base64url");
/** Descifra como lo haría el navegador, con node:crypto: así no se comprueba el cifrado contra sí mismo. */
function descifrar(cuerpo, { privada, auth }) {
  const b = Buffer.from(cuerpo), sal = b.subarray(0, 16), largo = b[20], suya = b.subarray(21, 21 + largo), cifrado = b.subarray(21 + largo);
  const curva = createECDH("prime256v1"); curva.setPrivateKey(privada);
  const derivar = (material, conSal, info, n) => Buffer.from(hkdfSync("sha256", material, conSal, info, n));
  const material = derivar(curva.computeSecret(suya), auth, Buffer.concat([Buffer.from("WebPush: info\0"), curva.getPublicKey(), suya]), 32);
  const aes = createDecipheriv("aes-128-gcm", derivar(material, sal, "Content-Encoding: aes128gcm\0", 16), derivar(material, sal, "Content-Encoding: nonce\0", 12));
  aes.setAuthTag(cifrado.subarray(-16));
  const claro = Buffer.concat([aes.update(cifrado.subarray(0, -16)), aes.final()]);
  return { texto: claro.subarray(0, claro.lastIndexOf(2)).toString(), bloque: b.readUInt32BE(16), largo };
}
/** Un teléfono de mentiras: sus llaves, su dirección y lo que le ha llegado, ya descifrado. */
function telefono(direccion) {
  const curva = createECDH("prime256v1"), auth = randomBytes(16);
  curva.generateKeys();
  const t = { registro: { endpoint: direccion, p256dh: curva.getPublicKey("base64url"), auth: auth.toString("base64url") } };
  t.leer = () => PUSH.recibidos.filter((x) => x.url === direccion).map((x) => JSON.parse(descifrar(x.cuerpo, { privada: curva.getPrivateKey(), auth }).texto));
  return t;
}
const FCM = "https://fcm.googleapis.com/fcm/send/", APPLE = "https://web.push.apple.com/";

await grupo("avisos: cifrado del RFC 8291 y firma VAPID", async () => {
  // Ejemplo del apéndice A del RFC.
  const auth = "BTBZMqHH6r4Tts7J_aSIgg", publica = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", privada = "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94";
  const punto = de64("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const jwk = { kty: "EC", crv: "P-256", x: punto.subarray(1, 33).toString("base64url"), y: punto.subarray(33).toString("base64url") };
  const curva = { name: "ECDH", namedCurve: "P-256" };
  const par = { publicKey: await crypto.subtle.importKey("jwk", jwk, curva, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, curva, true, ["deriveBits"]) };
  const ejemplo = await cifrar("When I grow up, I want to be a watermelon", { p256dh: publica, auth }, { sal: de64("DGv6ra1nlYgDCS1FRnbzlw"), par });
  es("el ejemplo del RFC sale idéntico", Buffer.from(ejemplo).toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  const uno = await cifrar("Propuesta de Bar Ñandú 🎸", { p256dh: publica, auth }), dos = await cifrar("Propuesta de Bar Ñandú 🎸", { p256dh: publica, auth });
  es("lo que se cifra aquí se descifra allá", descifrar(uno, { privada: de64(privada), auth: de64(auth) }), { texto: "Propuesta de Bar Ñandú 🎸", bloque: 4096, largo: 65 });
  es("nunca sale igual dos veces", Buffer.compare(uno, dos) !== 0);

  const env = entorno(), panel = await panelDe(env), t = telefono(`${FCM}abc`);
  const { llave } = (await panel("GET", "avisos")).d;
  await panel("POST", "avisos", t.registro);
  await avisar(env, { tipo: "propuesta", titulo: "Propuesta de Bar X, Mazunte", texto: "Los jueves.", ruta: "#contratos" });
  es("llega completo", t.leer(), [{ tipo: "propuesta", titulo: "Propuesta de Bar X, Mazunte", texto: "Los jueves.", ruta: "#contratos" }]);
  const [{ cabeceras: h, metodo, desvio }] = PUSH.recibidos, [, jwt, k] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(h.Authorization), [cabeza, cuerpo, firma] = jwt.split(".");
  const verificador = await crypto.subtle.importKey("raw", de64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  es("la firma corresponde a la llave pública", [k === llave, await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verificador, de64(firma), Buffer.from(`${cabeza}.${cuerpo}`))], [true, true]);
  const { aud, exp, sub } = JSON.parse(de64(cuerpo)), faltan = exp - Date.now() / 1000;
  es("para ese servicio, por menos de un día y a nombre del sitio", [JSON.parse(de64(cabeza)), aud, faltan > 3600 && faltan <= 86_400, sub], [{ typ: "JWT", alg: "ES256" }, "https://fcm.googleapis.com", true, "https://vicente-diablo.pages.dev"]);
  es("cabeceras", [metodo, h["Content-Encoding"], Number(h.TTL) > 0, h.Urgency, desvio], ["POST", "aes128gcm", true, "high", "manual"]);
});

await grupo("avisos: registro, bajas y quién los recibe", async () => {
  const env = entorno(), vicente = await panelDe(env, "Teléfono de Vicente"), emi = await panelDe(env, "Teléfono de Emi");
  const llaves = await Promise.all([vicente, emi, vicente].map(async (p) => (await p("GET", "avisos")).d.llave));
  es("un solo par de llaves aunque se pidan a la vez", [new Set(llaves).size, env.DB.filas("SELECT COUNT(*) AS n FROM ajustes WHERE clave LIKE 'avisos%'")[0].n], [1, 1]);
  const { d: privada } = JSON.parse(env.DB.filas("SELECT valor FROM ajustes WHERE clave = 'avisos_llaves'")[0].valor).privada;
  const [a, b] = [telefono(`${FCM}vicente`), telefono(`${APPLE}emi`)];
  es("prueba sin registrarse", [(await vicente("POST", "avisos", { prueba: true })).estado, (await vicente("POST", "avisos", { prueba: true })).d.error], [409, "sin_registro"]);
  es("se registran", [(await vicente("POST", "avisos", a.registro)).d, (await emi("POST", "avisos", b.registro)).d], [{ ok: true }, { ok: true }]);
  const ve = async (p) => { const { este, otros } = (await p("GET", "avisos")).d; return [este, otros]; };
  es("cada quien ve lo suyo y el nombre de los demás", [await ve(vicente), await ve(emi)], [[true, ["Teléfono de Emi"]], [true, ["Teléfono de Vicente"]]]);
  const respuestas = await Promise.all([...["avisos", "datos"].map((r) => vicente("GET", r)), vicente("POST", "ajustes", { correo: "a@ejemplo.com" }), pedir(env, "GET", "/api/estado")]);
  const dicho = JSON.stringify(respuestas.map((r) => r.d));
  es("ninguna respuesta lleva la llave privada, las direcciones ni la huella de la sesión", [privada, "avisos_llaves", a.registro.endpoint, b.registro.endpoint, a.registro.auth, env.DB.filas("SELECT huella FROM dispositivos")[0].huella].map((x) => dicho.includes(x)), Array(6).fill(false));
  es("la prueba llega solo a quien la pide", [(await vicente("POST", "avisos", { prueba: true })).d, a.leer().map((x) => [x.titulo, x.ruta]), b.leer()], [{ ok: true }, [["Aviso de prueba", "#ajustes/avisos"]], []]);

  const nueva = telefono(`${FCM}vicente-nueva`);
  await vicente("POST", "avisos", nueva.registro);
  es("una dirección nueva reemplaza a la anterior", env.DB.filas("SELECT endpoint FROM avisos ORDER BY endpoint").map((x) => x.endpoint), [nueva.registro.endpoint, b.registro.endpoint]);

  const bien = a.registro, mal = async (cambio) => (await vicente("POST", "avisos", { ...bien, ...cambio })).estado;
  for (const endpoint of ["http://fcm.googleapis.com/x", "https://malo.test/x", "https://fcm.googleapis.com.malo.test/x", "https://fcm.googleapis.com@malo.test/x", "https://malo.test/fcm.googleapis.com", "https://fcm.googleapis.com:8443/x", "https://push.services.mozilla.com/x",
    "https://malonotify.windows.com/x", "https://127.0.0.1/x", "javascript:alert(1)", "", null, 5, `${FCM}${"x".repeat(1000)}`]) es(`no acepta ${String(endpoint).slice(0, 50)}`, await mal({ endpoint }), 422);
  for (const endpoint of ["https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-by3p.notify.windows.com/w/?token=x", `${APPLE}x`]) es(`acepta ${endpoint.slice(8, 45)}`, await mal({ endpoint }), 200);
  es("llaves que no son de un teléfono", [await mal({ p256dh: "AAAA" }), await mal({ p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url") }), await mal({ auth: "AAAA" }), await mal({ auth: { a: 1 } }), await mal({ p256dh: "%%%" })], Array(5).fill(422));

  // El servicio dice que ese teléfono ya no existe, o se cae.
  await vicente("POST", "avisos", nueva.registro);
  const quedan = () => env.DB.filas("SELECT nombre FROM avisos ORDER BY nombre").map((x) => x.nombre);
  PUSH.recibidos = []; PUSH.contesta = (url) => (url.includes("apple") ? 500 : 201);
  es("un servicio caído no borra nada ni detiene a los demás", [await avisar(env, { titulo: "x" }), nueva.leer().length, quedan()], [undefined, 1, ["Teléfono de Emi", "Teléfono de Vicente"]].map((x) => x ?? null));
  es("si la prueba no sale, lo dice", [(await emi("POST", "avisos", { prueba: true })).estado, (await emi("POST", "avisos", { prueba: true })).d.error], [502, "aviso"]);
  PUSH.contesta = () => { throw new TypeError("sin red"); };
  await avisar(env, { titulo: "x" });
  es("sin red tampoco lanza error", quedan().length, 2);
  PUSH.contesta = (url) => (url.includes("apple") ? 410 : 404);
  await avisar(env, { titulo: "x" });
  es("404 y 410 borran su registro", quedan(), []);
  PUSH.contesta = null;
  env.DB.falla = (q) => q.includes("avisos");
  es("sin base no lanza error", (await avisar(env, { titulo: "x" })) === undefined);
  env.DB.falla = null;

  // Cerrar un dispositivo se lleva su registro.
  await vicente("POST", "avisos", a.registro); await emi("POST", "avisos", b.registro);
  const deEmi = (await vicente("GET", "datos")).d.dispositivos.find((d) => !d.actual).id;
  await vicente("DELETE", "dispositivo", { id: deEmi });
  es("quitar un dispositivo quita sus avisos", quedan(), ["Teléfono de Vicente"]);
  const otro = await panelDe(env, "Otro"); await otro("POST", "avisos", b.registro);
  await otro("POST", "salir", {});
  es("salir también", quedan(), ["Teléfono de Vicente"]);
  const usado = await panelDe(env, "Heredado"); await usado("POST", "avisos", a.registro);
  es("un teléfono con sesión nueva no recibe doble", quedan(), ["Heredado"]);
  PUSH.recibidos = [];
  env.DB.filas("UPDATE dispositivos SET visto = '2020-01-01T00:00:00.000Z' WHERE nombre = 'Heredado'");
  await avisar(env, { titulo: "x" });
  es("quien perdió el acceso por no usarlo ya no recibe", PUSH.recibidos.length, 0);
  env.DB.filas("UPDATE dispositivos SET visto = ? WHERE nombre = 'Heredado'", haceDias(0));
  es("quitarlos", [(await usado("DELETE", "avisos", {})).d, quedan()], [{ ok: true }, []]);
  for (let i = 0; i < 8; i++) await (await panelDe(env, `Aparato ${i}`))("POST", "avisos", telefono(`${FCM}n${i}`).registro);
  es("ocho aparatos como máximo", [(await vicente("POST", "avisos", a.registro)).estado, (await vicente("POST", "avisos", a.registro)).d.error, quedan().length], [409, "lleno", 8]);
});

/* Lo que manda /contrataciones/. */
const PROPUESTA = { para: "bar", empresa: "Bar X", ciudad: "Mazunte", cuando: "Los jueves de 9 a 11 de la noche, desde febrero", nombre: "Ana López, gerente", correo: "Ana@Ejemplo.com", telefono: "954 000 0001",
  datos: { formato: "Dúo", duracion: "Dos sets", aforo: "Hasta 100", sonido: "Una parte", trato: "Cantidad fija", presupuesto: "8,000 pesos", factura: true, mas: "Hay terraza.\nCierra a las 12." }, idioma: "es", sitio: "", clave: "a".repeat(32) };
let red4 = 0;
const proponer = (env, cambio = {}, extra = {}) => pedir(env, "POST", "/api/propuesta", { datos: { ...PROPUESTA, clave: randomBytes(16).toString("hex"), ...cambio }, ip: `10.${++red4 >> 8}.${red4 & 255}.1`, ...extra });
const guardadas = (env) => env.DB.filas("SELECT * FROM propuestas ORDER BY creado, id");

await grupo("propuesta: cada renglón de la carta llega al panel", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: "" }), pagina = readFileSync(join(RAIZ, "sitio/contrataciones/index.html"), "utf8");
  const sueltos = ["para", "empresa", "ciudad", "cuando", "nombre", "correo", "telefono", "factura", "mas", "sitio", "modo", "dia"]; // «modo» y «dia» arman la fecha
  const renglones = [...new Set([...pagina.matchAll(/<(?:input|select|textarea)[^>]* name="(\w+)"/g)].map((m) => m[1]))].filter((n) => !sueltos.includes(n));
  const manda = { ...Object.fromEntries(renglones.map((n) => [n, "abcdef"])), desde: sumarDias(hoyMexico(), 40), hasta: sumarDias(hoyMexico(), 42), porciento: "30 %", trato: "Cantidad fija y porcentaje", boleto: "250 MXN", plazo: "Mitad antes y mitad ese día", exclusividad: "Un mes", orden: "Sí", factura: true, rfc: "BUN010101AA1", regimen: "601 General de Ley Personas Morales", cp: "68000", cfdi: "G03 Gastos en general" };
  await proponer(env, { datos: manda });
  const llego = JSON.parse(guardadas(env)[0].datos);
  es("el servidor guarda todos", [renglones.length > 8, renglones.filter((n) => llego[n] !== manda[n])], [true, []]);
  const nombres = SOLO_PANEL_JS.match(/const PIDE = \{([^}]*)\}/)[1];
  es("y el panel los enseña con su nombre", renglones.filter((n) => n !== "puesto" && !new RegExp(`\\b${n}: "`).test(nombres)), []); // el puesto va junto al nombre
});

await grupo("propuesta: qué guarda, qué rechaza y a quién avisa", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: "" }), panel = await panelDe(env), t = telefono(`${FCM}propuestas`);
  await panel("POST", "avisos", t.registro);
  const r = await proponer(env, { clave: PROPUESTA.clave });
  es("entra con los cobros apagados y sin llamar a Stripe", [r.estado, r.d, S.llamadas.length], [200, { ok: true }, 0]);
  const [p] = guardadas(env);
  es("guarda lo que escribió", { ...p, id: 0, creado: 0, datos: JSON.parse(p.datos) }, { id: 0, clave: PROPUESTA.clave, creado: 0, para: "bar", empresa: "Bar X", ciudad: "Mazunte", cuando: PROPUESTA.cuando, nombre: "Ana López, gerente", correo: "ana@ejemplo.com", telefono: "954 000 0001", datos: PROPUESTA.datos, idioma: "es", atendida: null });
  es("avisa a los teléfonos", t.leer(), [{ tipo: "propuesta", titulo: "Bar X, Mazunte, pide una cotización", texto: "Los jueves de 9 a 11 de la noche, desde febrero. Ábrela en el panel.", ruta: "#contratos" }]);
  await proponer(env, { clave: PROPUESTA.clave.toUpperCase(), telefono: "954 000 0002" });
  es("la misma clave corrige, no duplica ni vuelve a avisar", [guardadas(env).map((x) => [x.id === p.id, x.telefono]), t.leer().length], [[[true, "954 000 0002"]], 1]);
  await panel("POST", "propuesta", { id: p.id, atendida: true });
  const telefonos = () => guardadas(env).map((x) => [x.telefono, x.atendida !== null]).sort();
  es("ya atendida y repetida igual no se duplica", [(await proponer(env, { clave: PROPUESTA.clave, telefono: "954 000 0002" })).d, telefonos()], [{ ok: true }, [["954 000 0002", true]]]);
  const corrige = () => proponer(env, { clave: PROPUESTA.clave, telefono: "954 000 0003" });
  es("ya atendida no se cambia por fuera; si la corrigió llega como otra, una sola vez", [(await corrige()).d, (await corrige()).d, telefonos(), t.leer().length], [{ ok: true }, { ok: true }, [["954 000 0002", true], ["954 000 0003", false]], 2]);
  es("la trampa responde igual y no guarda", [(await proponer(env, { sitio: "https://x.test" })).d, guardadas(env).length, t.leer().length], [{ ok: true }, 2, 2]);

  const falta = async (cambio) => { const x = await proponer(env, cambio); return x.estado === 422 ? x.d.campos : x.estado; };
  es("vacía", await falta({ para: "", empresa: "", ciudad: "", cuando: "", nombre: "", correo: "", telefono: "" }), ["para", "empresa", "ciudad", "cuando", "nombre", "correo"]);
  es("tipos raros", await falta({ para: "constructor", empresa: 5, ciudad: null, cuando: {}, nombre: [], correo: 1, telefono: {}, datos: "x" }), ["para", "empresa", "ciudad", "cuando", "nombre", "correo"]);
  es("correo y teléfono", [await falta({ correo: "ana@ejemplo" }), await falta({ correo: `${"a".repeat(116)}@b.mx` }), await falta({ telefono: "123" }), await falta({ telefono: "1".repeat(31) }), await falta({ telefono: "+52 (954) 000 0001 - 0000000000" }), await falta({ telefono: "" })], [["correo"], ["correo"], ["telefono"], ["telefono"], ["telefono"], 200]);
  es("un ayuntamiento también puede pedir", [await falta({ para: "gobierno", empresa: "Ayuntamiento X" }), await falta({ para: "gobierno", ciudad: "" })], [200, ["ciudad"]]);
  es("una disquera dice qué busca y no necesita ciudad ni fecha", [await falta({ para: "disquera", ciudad: "", cuando: "", datos: {} }), await falta({ para: "disquera", empresa: "Sello Y", ciudad: "", cuando: "", datos: { interes: "Publicar música con él" } })], [["interes"], 200]);
  const DE = (n) => sumarDias(hoyMexico(), n), fechas = async (datos, cambio = {}) => falta({ ...cambio, datos });
  es("las fechas de un negocio existen, faltan por venir y van en orden", [await fechas({ desde: DE(30), hasta: DE(32) }), await fechas({ desde: DE(30) }), await fechas({ desde: "2027-02-30" }), await fechas({ desde: DE(-1) }), await fechas({ desde: DE(5000) }), await fechas({ desde: DE(30), hasta: DE(29) }), await fechas({ hasta: DE(30) }), await fechas({}, { cuando: DE(-3) }), await fechas({}, { cuando: DE(30) })],
    [200, 200, ["desde"], ["desde"], ["desde"], ["hasta"], ["hasta"], ["desde"], 200]);
  es("y el porcentaje va de 1 a 100", [await fechas({ porciento: "30" }), await fechas({ porciento: "30 %" }), await fechas({ porciento: "0" }), await fechas({ porciento: "120" }), await fechas({ porciento: "mucho" })], [200, 200, ["porciento"], ["porciento"], ["porciento"]]);
  const SEMANA = { dias: "jueves, viernes", desde: "", hasta: "" }; for (let i = 30; !SEMANA.desde; i++) if (new Date(`${DE(i)}T12:00:00Z`).getUTCDay() === 1) Object.assign(SEMANA, { desde: DE(i), hasta: DE(i + 60) }); // un lunes
  es("los días de cada semana existen, no se repiten y caen entre las fechas", [await fechas(SEMANA), await fechas({ ...SEMANA, hasta: sumarDias(SEMANA.desde, 3) }), await fechas({ ...SEMANA, hasta: sumarDias(SEMANA.desde, 2) }), await fechas({ ...SEMANA, dias: "jueves, jueves" }), await fechas({ ...SEMANA, dias: "Jueves" }), await fechas({ dias: "lunes, martes, miércoles, jueves, viernes, sábado, domingo", desde: SEMANA.desde })], [200, 200, ["dias"], ["dias"], ["dias"], 200]);
  es("lo que se elige de una lista sale de ella", [await fechas({ moneda: "EUR", plazo: "A 30 días", exclusividad: "Tres meses", orden: "Sí" }), await fechas({ moneda: "GBP" }), await fechas({ plazo: "Cuando se pueda" }), await fechas({ exclusividad: "Un año" }), await fechas({ orden: "No" })], [200, ["moneda"], ["plazo"], ["exclusividad"], ["orden"]]);
  const fiscal = (datos) => fechas({ factura: true, ...datos });
  es("una factura mexicana lleva RFC, código postal, régimen y uso de verdad", [await fiscal({ moneda: "MXN", rfc: "BUN010101AA1", cp: "68000", regimen: "601 General de Ley Personas Morales", cfdi: "G03 Gastos en general" }), await fiscal({ moneda: "MXN", rfc: "XAXX010101000" }), await fiscal({ moneda: "MXN", rfc: "xx", cp: "abc" }), await fiscal({ moneda: "MXN", rfc: "BUN011301AA1" }), await fiscal({ regimen: "699 Otro" }), await fiscal({ cfdi: "Z01" }), await fiscal({ moneda: "USD", regimen: "626", rfc: "NL123456789B01" })], [200, 200, ["rfc", "cp"], ["rfc"], ["regimen"], ["cfdi"], ["rfc"]]);
  es("en una fiesta también se revisan", [await falta({ para: "fiesta", ciudad: "Mazunte", nombre: "Leo", datos: { factura: true, moneda: "MXN", regimen: "Sueldos y salarios", rfc: "GALE900101AB", cfdi: "G03 Gastos en general" } }), await falta({ para: "fiesta", ciudad: "Mazunte", nombre: "Leo", datos: { factura: true, moneda: "MXN", regimen: "616 Sin obligaciones fiscales", rfc: "GALE900101AB1", cp: "70902" } })], [["regimen", "rfc"], 200]);
  es("la de otro país trae lo suyo, y ninguno es obligatorio", [await fiscal({ moneda: "EUR", rfc: "NL123456789B01", cp: "1012 AB" }), await fiscal({ moneda: "USD", rfc: "12-3456789", cp: "90210" }), await fiscal({ moneda: "EUR", rfc: "xx", cp: "?" }), await fiscal({ moneda: "MXN" })], [200, 200, ["rfc", "cp"], 200]);
  const guarda = async (datos) => { const empresa = `G${red4}`; await proponer(env, { empresa, datos }); return JSON.parse(guardadas(env).find((x) => x.empresa === empresa).datos); };
  es("un RFC con eñe o con & sirve aunque no se haya dicho la moneda", [await falta({ datos: { factura: true, rfc: "MUÑO750101AB1" } }), (await guarda({ factura: true, moneda: "USD", rfc: "h&m-010101-ab1" })).rfc], [200, "H&M010101AB1"]);
  es("el RFC se guarda como lo pide el SAT", (await guarda({ factura: true, moneda: "MXN", rfc: " bun-010101 aa1 " })).rfc, "BUN010101AA1");
  es("el precio del boleto solo va con porcentaje de la entrada, y el uso del CFDI con factura", [await guarda({ trato: "Cantidad fija y porcentaje", boleto: "250 MXN" }), await guarda({ trato: "Porcentaje de la venta", boleto: "250 MXN", cfdi: "G03 Gastos en general" })], [{ trato: "Cantidad fija y porcentaje", boleto: "250 MXN" }, { trato: "Porcentaje de la venta" }]);
  es("y lleva una cantidad", await fechas({ trato: "Porcentaje de la entrada", boleto: "caro" }), ["boleto"]);
  t.leer().length = 0; await proponer(env, { para: "disquera", empresa: "Sello Y", ciudad: "", cuando: "", datos: { interes: "Publicar música con él" } });
  es("su aviso lo dice", t.leer().at(-1), { tipo: "propuesta", titulo: "Propuesta de Sello Y", texto: "Publicar música con él. Ábrela en el panel.", ruta: "#contratos" });
  await proponer(env, { empresa: "E".repeat(100), cuando: "c".repeat(200), datos: { mas: "m".repeat(900), presupuesto: "p".repeat(90), uso: "u".repeat(200), factura: "sí", admin: true, __proto__: { x: 1 }, sonido: { a: 1 } } });
  const larga = guardadas(env).find((x) => x.empresa.startsWith("EEE")), d = JSON.parse(larga.datos);
  es("recorta a su tope y descarta lo que no conoce", [larga.empresa.length, larga.cuando.length, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.length]))], [80, 160, { presupuesto: 60, uso: 120, mas: 600 }]);
  es("idioma desconocido, en español", (await proponer(env, { empresa: "Z1", idioma: "xx" }), guardadas(env).find((x) => x.empresa === "Z1").idioma), "es");
  es("clave rara: entra con una propia", [(await proponer(env, { empresa: "Z2", clave: "' OR 1" })).estado, guardadas(env).find((x) => x.empresa === "Z2").clave.length], [200, 32]);
  es("solo desde el sitio", [(await proponer(env, {}, { origen: "https://malo.test" })).estado, (await proponer(env, {}, { origen: null })).estado, (await proponer(env, {}, { cabeceras: { "Content-Type": "text/plain" } })).estado], [403, 403, 415]);
  PUSH.contesta = () => 500;
  es("si el aviso no sale, la propuesta sí queda", [(await proponer(env, { empresa: "Z3" })).estado, guardadas(env).some((x) => x.empresa === "Z3")], [200, true]);
  env.DB.falla = (q) => q.includes("FROM avisos") || q.startsWith("DELETE FROM propuestas");
  es("ni si falla lo de segundo plano", (await proponer(env, { empresa: "Z4" })).estado, 200);
  env.DB.falla = null;
});

await grupo("solicitud: una fiesta, una duda y una propina", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: "" }), panel = await panelDe(env), t = telefono(`${FCM}solicitudes`);
  await panel("POST", "avisos", t.registro);
  const VACIA = { empresa: "", ciudad: "", cuando: "", nombre: "", telefono: "", datos: {} };
  const falta = async (cambio) => { const x = await proponer(env, { ...VACIA, ...cambio }); return x.estado === 422 ? x.d.campos : x.estado; };
  es("a una fiesta le hacen falta el lugar y el nombre", await falta({ para: "fiesta" }), ["ciudad", "nombre"]);
  es("el día es opcional", await falta({ para: "fiesta", ciudad: "Rancho X, Chacahua", nombre: "Ana López" }), 200);
  es("su aviso no trae el nombre de nadie", t.leer().at(-1), { tipo: "propuesta", titulo: "Piden precio para una fiesta en Rancho X, Chacahua", texto: "Ábrela en el panel.", ruta: "#contratos" });
  await proponer(env, { ...VACIA, para: "fiesta", ciudad: "Mazunte", cuando: "2027-08-14", nombre: "Leo Ruiz", datos: { formato: "Con banda", zona: "Costa de Oaxaca", hora: "19:30", factura: true } });
  es("y el día va en palabras", t.leer().at(-1).texto, "14 de agosto de 2027. Ábrela en el panel.");
  es("se guarda como llegó, con la fecha del calendario", guardadas(env).filter((x) => x.nombre === "Leo Ruiz").map((x) => [x.cuando, JSON.parse(x.datos)]), [["2027-08-14", { hora: "19:30", formato: "Con banda", zona: "Costa de Oaxaca", factura: true }]]);
  es("una duda necesita nombre y mensaje", [await falta({ para: "duda" }), await falta({ para: "duda", nombre: "Ana López", datos: { motivo: "Una queja", contrato: "abc123", mas: "x".repeat(1600) } })], [["nombre", "mas"], 200]);
  es("dice de qué es, y cabe un mensaje largo", [t.leer().at(-1).titulo, JSON.parse(guardadas(env).find((x) => x.para === "duda").datos).mas.length], ["Aclaración. Una queja", 1500]);
  es("una propina pendiente solo pide cuánto y a qué correo", [await falta({ para: "propina" }), await falta({ para: "propina", correo: "" }), await falta({ para: "propina", datos: { presupuesto: "$200 MXN" } })], [["presupuesto"], ["presupuesto", "correo"], 200]);
  es("su aviso", t.leer().at(-1), { tipo: "propuesta", titulo: "Alguien quiere dejar una propina", texto: "$200 MXN. Ábrela en el panel.", ruta: "#contratos" });

  const { id: contrato } = (await panel("POST", "cotizacion", COTIZACION)).d;
  await proponer(env, { ...VACIA, para: "duda", nombre: "Eva Sol", correo: "eva@ejemplo.com", datos: { motivo: "Algo de mi contratación", contrato, mas: "¿Puedo cambiar la hora?" } });
  let p = await pantalla(env, panel, "#contratos");
  const ficha = (nombre, para = "") => { const { id } = guardadas(env).filter((x) => x.nombre === nombre && (!para || x.para === para))[0]; return p.$(`#c-${id}`); };
  const eva = ficha("Eva Sol");
  es("la duda enlaza a su contratación y no ofrece cotizar", [eva.textContent.includes("¿Puedo cambiar la hora?"), eva.querySelectorAll(".ficha a").map((a) => a.atributos.href), eva.querySelectorAll(".acciones a").map((a) => a.textContent)], [true, [`#contratos/${contrato}`], ["Correo"]]);
  es("una contratación que no existe se dice", ficha("Ana López", "duda").textContent.includes("no está en tus contratos"));
  const { id: fiesta } = guardadas(env).find((x) => x.nombre === "Leo Ruiz");
  await p.tocar(`#c-${fiesta} [href=#contratos/nueva]`); await p.ir("#contratos/nueva");
  es("una fiesta se cotiza con su día y su hora", ["nombre", "fecha", "hora", "lugar"].map((k) => p.$(`#${k}`).value), ["Leo Ruiz", "2027-08-14", "19:30", "Mazunte"]);
  p = await pantalla(env, panel, "#hoy");
  es("en Hoy cada una dice qué es", ["Aclaración. Algo de mi contratación.", "Alguien quiere dejar $200 MXN.", "Aclaración. Una queja."].map((x) => p.$("#b-atencion").textContent.includes(x)), [true, true, true]);
});

await grupo("propuesta: freno, tope y borrado a los 12 meses", async () => {
  const env = entorno(), panel = await panelDe(env);
  const seguidas = [];
  for (let i = 0; i < 7; i++) seguidas.push((await proponer(env, {}, { ip: `2001:db8:1:${i}::1` })).estado);
  es("seis por conexión cada diez minutos, aunque cambie de bloque", seguidas, [200, 200, 200, 200, 200, 200, 429]);
  // Ni con paciencia una sola red se gasta el lugar de las demás: quince al día.
  for (let i = 0; i < 12; i++) { env.DB.filas("DELETE FROM ritmo WHERE clave NOT LIKE 'dia-%'"); seguidas.push((await proponer(env, {}, { ip: "2001:db8:1::1" })).estado); }
  es("y quince al día", seguidas.slice(7), [...Array(9).fill(200), 429, 429, 429]);
  env.DB.filas("DELETE FROM propuestas WHERE id IN (SELECT id FROM propuestas ORDER BY creado DESC LIMIT 9)");
  const poner = (n, dias, extra = "NULL") => env.DB.filas(`WITH RECURSIVE x(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM x WHERE i < ${n}) INSERT INTO propuestas SELECT 'v${dias}-' || i, 'v${dias}-' || i, ?, 'bar', 'Vieja', '', '', '', '', '', '{}', 'es', ${extra} FROM x`, haceDias(dias));
  poner(34, 0.5);
  env.DB.filas("DELETE FROM ritmo");
  poner(20, 0.4);
  es("sesenta en un día y la siguiente espera, sin echarle la culpa a quien escribe", [(await proponer(env)).estado, (await proponer(env)).d], [429, { error: "lleno" }]);
  const DUDA = { para: "duda", datos: { mas: "¿Tocan en domingo?" } };
  es("una duda sí entra: su tope es aparte", (await proponer(env, DUDA)).estado, 200);
  const [una] = guardadas(env).filter((x) => x.clave.length === 32);
  es("la que ya entró se puede repetir", (await proponer(env, { clave: una.clave })).estado, 200);
  env.DB.filas("UPDATE propuestas SET atendida = ?", haceDias(0));
  es("al atenderlas vuelve a haber lugar", (await proponer(env)).estado, 200);
  poner(150, 20);
  es("ciento cincuenta sin atender en total", (await proponer(env)).d, { error: "lleno" });
  env.DB.filas("UPDATE propuestas SET para = 'duda', creado = ?", haceDias(0.2));
  es("un aluvión de dudas no cierra las solicitudes, y al revés tampoco", [(await proponer(env, DUDA)).d, (await proponer(env)).estado, (await proponer(env, { para: "propina", datos: { presupuesto: "$200 MXN" } })).d], [{ error: "lleno" }, 200, { error: "lleno" }]);

  env.DB.filas("DELETE FROM propuestas");
  poner(230, 400); poner(3, 360, "'2026-01-01'");
  const viejas = () => env.DB.filas("SELECT COUNT(*) AS n FROM propuestas WHERE creado < ?", haceDias(366))[0].n;
  const { propuestas } = (await panel("GET", "datos")).d;
  es("las de más de un año no se ven y se borran de cien en cien", [propuestas.length, viejas()], [3, 130]);
  env.DB.filas("UPDATE propuestas SET atendida = ? WHERE creado < ?", haceDias(300), haceDias(366));
  await proponer(env); await proponer(env);
  es("también al llegar otra, atendidas o no", [viejas(), guardadas(env).length], [0, 5]);
});

await grupo("panel: propuestas atendidas, borradas y olvidadas", async () => {
  const env = entorno(), panel = await panelDe(env);
  const pausa = () => new Promise((f) => setTimeout(f, 2)); // para que no lleguen en el mismo milisegundo
  await proponer(env); await pausa(); await proponer(env, { empresa: "Foro Y", correo: "otra@ejemplo.com", telefono: "+52 1 954 000 0001" }); await pausa(); await proponer(env, { empresa: "Casino Z", correo: "z@ejemplo.com", telefono: "", para: "casino" });
  const lee = async () => (await panel("GET", "datos")).d.propuestas;
  const [z, y, x] = await lee();
  es("de la más nueva a la más vieja, sin la clave", [[z, y, x].map((p) => p.empresa), "clave" in z, x.datos.factura], [["Casino Z", "Foro Y", "Bar X"], false, true]);
  es("se marca una vez", [(await panel("POST", "propuesta", { id: z.id, atendida: true })).d, (await lee()).at(-1).id === z.id, (await lee()).at(-1).atendida?.length], [{ ok: true }, true, 24]);
  const cuando = (await lee()).at(-1).atendida;
  await panel("POST", "propuesta", { id: z.id, atendida: true });
  es("repetirlo conserva la primera fecha", (await lee()).at(-1).atendida, cuando);
  await panel("POST", "propuesta", { id: z.id, atendida: false });
  es("y se puede regresar", (await lee()).map((p) => p.atendida), [null, null, null]);
  es("datos malos", [(await panel("POST", "propuesta", { id: 5, atendida: true })).estado, (await panel("POST", "propuesta", { id: z.id, atendida: "si" })).estado, (await panel("POST", "propuesta", { id: "x", atendida: true })).estado, (await panel("DELETE", "propuesta", {})).estado], [422, 422, 404, 422]);
  es("se borra", [(await panel("DELETE", "propuesta", { id: z.id })).d, (await lee()).length], [{ ok: true }, 2]);
  // Al borrar los datos de un cliente se van también las propuestas que mandó con su correo o su teléfono.
  await proponer(env, { empresa: "De otra persona", correo: "nadie@ejemplo.com", telefono: "" });
  const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, correo: "ana@ejemplo.com", telefono: "954 000 0001" })).d;
  es("la cotización guarda el teléfono", [estadoDe(env, id).telefono, (await panel("POST", "cotizacion", { ...COTIZACION, telefono: "12" })).d.campos], ["954 000 0001", ["telefono"]]);
  await panel("POST", "cancelar", { id });
  await panel("POST", "olvidar", { contrato: id });
  es("olvidar a una persona borra lo suyo y nada más", (await lee()).map((p) => p.empresa), ["De otra persona"]);
});

await grupo("pantalla del panel: propuestas", async () => {
  const env = entorno(), panel = await panelDe(env);
  let p = await pantalla(env, panel, "#contratos");
  es("sin ninguna lo dice", p.$("#b-propuestas").textContent.includes("Todavía no hay solicitudes."));
  for (let i = 1; i <= 4; i++) { await proponer(env, { empresa: `Foro ${i}`, correo: `f${i}@ejemplo.com` }); await new Promise((f) => setTimeout(f, 2)); }
  await proponer(env, { para: "marca", telefono: "", idioma: "en", empresa: "Brand & Co", ciudad: "Los Ángeles" });
  p = await pantalla(env, panel, "#hoy");
  const hoy = p.$("#b-atencion");
  es("en Hoy salen tres y cuántas faltan", [hoy.textContent.includes("Brand & Co, Los Ángeles, pide una cotización.La mandó Ana López hoy.Ver la solicitud"), hoy.querySelectorAll("strong").filter((x) => /Foro|Brand/.test(x.textContent)).length, hoy.textContent.includes("Hay otras 2 solicitudes sin atender.")], [true, 3, true]);
  const id = guardadas(env).find((x) => x.empresa === "Foro 1").id, marca = guardadas(env).find((x) => x.empresa === "Brand & Co").id;
  p = await pantalla(env, panel, `#contratos/${id}`);
  es("las nuevas van antes que las contrataciones", p.$("#contenido").querySelectorAll("section").map((x) => x.id), ["b-propuestas", "b-lista"]);
  const ficha = p.$(`#c-${id}`), botones = () => p.$(`#c-${id}`).querySelectorAll(".acciones a").concat(p.$(`#c-${id}`).querySelectorAll(".acciones button")).map((x) => x.textContent);
  es("abre la que se tocó", "open" in ficha.atributos);
  es("dice en palabras lo que mandaron, una vez cada cosa", ["Bar o antro", "FormatoDúo", "TiempoDos sets", "PúblicoHasta 100", "PagoCantidad fija", "Ofrece8,000 pesos", "FacturaLa necesita", "Hay terraza.\nCierra a las 12.", "Mazunte", "Los jueves de 9", "f1@ejemplo.com", "954 000 0001"].map((x) => ficha.textContent.split(x).length - 1), Array(12).fill(1));
  es("botones", botones(), ["Hacer cotización", "Correo", "WhatsApp", "Atendida", "Borrar"]);
  const [, correo, wa] = ficha.querySelectorAll(".acciones a").map((x) => new URL(x.atributos.href, ORIGEN));
  es("WhatsApp con el saludo listo", [wa.pathname, wa.searchParams.get("text")], ["/529540000001", "Hola, Ana López. Recibimos tu solicitud de cotización de Vicente Diablo para Foro 1. Gracias por escribir. Te mandamos la cotización con el enlace para apartar la fecha."]);
  es("correo con asunto", [correo.protocol, correo.pathname, correo.searchParams.get("subject")], ["mailto:", "f1@ejemplo.com", "Tu solicitud de cotización de Vicente Diablo"]);
  const [, aMarca] = p.$(`#c-${marca}`).querySelectorAll(".acciones a");
  es("sin teléfono solo queda el correo, en su idioma", [aMarca.textContent, new URL(aMarca.atributos.href).searchParams.get("body")], ["Correo", "Hello, Ana López. We received your request for a Vicente Diablo quote for Brand & Co. Thank you for writing. We will send you the quote with a link to book the date."]);

  await p.tocar(`[data-foco=a-${id}]`);
  es("atendida", [p.texto("#b-propuestas .resultado p"), guardadas(env).find((x) => x.id === id).atendida !== null, p.$("#b-propuestas").textContent.includes("Atendidas (1)")], ["La solicitud de Foro 1 quedó como atendida.", true, true]);
  await p.tocar("#b-propuestas .resultado button");
  es("y se deshace", guardadas(env).find((x) => x.id === id).atendida, null);
  es("borrar avisa que no hay vuelta", await p.confirmar(`[data-foco=b-${id}]`), "¿Borrar la solicitud de Foro 1? Se borran sus datos y lo que escribió. No se puede deshacer.");
  es("y la borra", [p.texto("#b-propuestas .resultado"), guardadas(env).some((x) => x.id === id)], ["Borraste la solicitud de Foro 1.", false]);

  const dos = guardadas(env).find((x) => x.empresa === "Foro 2").id;
  await p.tocar(`#c-${dos} [href=#contratos/nueva]`);
  await p.ir("#contratos/nueva");
  const valor = (k) => p.$(`#${k}`).value;
  es("la cotización se abre con lo que ya se sabe", ["nombre", "correo", "telefono", "lugar", "idioma", "total"].map(valor), ["Ana López", "f2@ejemplo.com", "954 000 0001", "Foro 2, Mazunte", "es", ""]);
  // Lo del formulario nuevo: día, hora, escenario, formato, tiempo y moneda entran solos; el precio se escribe a mano.
  const DIA = sumarDias(hoyMexico(), 45);
  await proponer(env, { para: "festival", empresa: "Festival Z", correo: "z@ejemplo.com", cuando: DIA, datos: { desde: DIA, hasta: sumarDias(DIA, 2), hora: "21:30", formato: "Con banda", duracion: "1 hora", espacio: "Escenario Sur", presupuesto: "30,000 MXN", factura: true, razon: "Z, S.A.", rfc: "ZZZ010101AA1" } });
  p = await pantalla(env, panel, "#contratos"); const z = guardadas(env).find((x) => x.empresa === "Festival Z").id, pedido = p.$(`#c-${z}`).textContent;
  es("de la factura solo pide lo que falta", [/Falta pedirle régimen fiscal, código postal fiscal y uso del CFDI/.test(pedido), /RFC o número fiscalZZZ010101AA1/.test(pedido)], [true, true]);
  await p.tocar(`#c-${z} [href=#contratos/nueva]`); await p.ir("#contratos/nueva");
  es("la cotización de un festival se llena con lo que escribió", ["fecha", "hora", "lugar", "detalle", "moneda", "total"].map((k) => p.$(`#${k}`).value), [DIA, "21:30", "Festival Z, Escenario Sur, Mazunte", "Vicente Diablo con banda, 1 hora cada día.", "mxn", ""]);

  const { id: contrato } = (await panel("POST", "cotizacion", { ...COTIZACION, correo: "f2@ejemplo.com" })).d;
  await panel("POST", "cancelar", { id: contrato });
  p = await pantalla(env, panel, "#contratos");
  es("al borrar a un cliente avisa que se va su propuesta", (await p.confirmar(`[data-foco=o-${contrato}]`)).includes("También se borra completa la solicitud que mandó."));
  es("y se va", guardadas(env).some((x) => x.id === dos), false);

  // Lo que se copió de una persona no aparece en la cotización nueva de otra.
  const tres = guardadas(env).find((x) => x.empresa === "Foro 3").id;
  await p.tocar(`#c-${tres} [href=#contratos/nueva]`); await p.ir("#contratos/nueva"); await p.ir("#contratos");
  await p.tocar("#contenido .titulo a"); await p.ir("#contratos/nueva");
  es("«Nueva cotización» empieza vacía", [p.$("#nombre").value, p.$("#lugar").value, p.$("#contenido").textContent.includes("Lo que pidió")], ["", "", false]);

  const sinPagar = (await panel("POST", "cotizacion", { ...COTIZACION, nombre: "Leo Ruiz", fecha: sumarDias(FECHA, 9) })).d.id;
  p = await pantalla(env, panel, "#contratos");
  await p.confirmar(`[data-foco=x-${sinPagar}]`, "click", "si");
  es("al cancelar una sin pagar dice qué pasó", [p.texto("#b-lista .resultado p"), estadoDe(env, sinPagar).estado], ["Cancelaste la contratación de Leo Ruiz.", "cancelada"]);
});

await grupo("pantalla del panel: del cuestionario a los precios y la agenda", async () => {
  const env = entorno(), panel = await panelDe(env), dia = (n) => sumarDias(FECHA, n);
  env.DB.filas("INSERT INTO cuestionario VALUES (1, '{\"formatos\":{\"ops\":[\"Solo\"]}}', ?, NULL)", haceDias(0));
  let p = await pantalla(env, panel, "#ajustes", { VD_TARIFAS_DE: null, VD_DIAS_DE: null });
  const botones = () => p.$("#b-cuestionario").textContent;
  es("sin esas funciones no hay botones", [botones().includes("Pasar a mis precios"), botones().includes("Agregar a la agenda")], [false, false]);
  p = await pantalla(env, panel, "#ajustes", { VD_TARIFAS_DE: () => { throw new Error("respuesta rara"); }, VD_DIAS_DE: () => [] });
  es("ni si fallan o no hay nada", [botones().includes("Pasar a mis precios"), botones().includes("Agregar a la agenda")], [false, false]);

  await panel("POST", "ajustes", { tarifas: { ...PRUEBA, precios: { ...PRUEBA.precios, europa: { ...PRUEBA.precios.europa, solo: 123400 } } } });
  const vacio = { solo: null, duo: null, trio: null, banda: null };
  const lee = {
    VD_TARIFAS_DE: () => ({ formatos: { solo: { horas: 2, musicos: 1 }, duo: null, trio: { horas: 2, musicos: 3 }, banda: { horas: 3, musicos: null } }, precios: { costa: { solo: 600000, duo: null, trio: 1200000, banda: 1500050 }, mexico: vacio, europa: vacio }, notas: ["No dijo cuántos son en la banda."] }),
    VD_DIAS_DE: () => [{ desde: dia(0), hasta: dia(0), que: "publico", lugar: "Foro Sol", ciudad: "Oaxaca" }, { desde: dia(5), hasta: null, que: "privado", lugar: "", ciudad: "Puebla" }, { desde: dia(10), hasta: dia(140), que: "europa", lugar: "", ciudad: "" },
      { desde: dia(8), hasta: dia(9), que: "descanso", lugar: "", ciudad: "" }, { desde: dia(200), hasta: dia(200), que: "publico", lugar: "", ciudad: "Roma" }, { desde: "2020-01-01", hasta: "2020-01-02", que: "descanso" }, { desde: "x", hasta: "y", que: "privado" }],
  };
  p = await pantalla(env, panel, "#ajustes", lee);
  const antes = JSON.stringify((await panel("GET", "datos")).d.ajustes.tarifas), v = (id) => p.$(`#${id}`)?.value;
  await p.tocar(p.$("#b-cuestionario").querySelectorAll("button").find((b) => b.textContent === "Pasar a mis precios"));
  es("llena el formulario y deja vacío lo que no ofrece", ["horas-solo", "musicos-solo", "horas-duo", "musicos-banda", "costa-solo", "costa-duo", "costa-banda", "europa-solo"].map(v), ["2", "1", "", "", "6,000", "", "15,000.50", ""]);
  es("no guarda nada y lo dice arriba", [JSON.stringify((await panel("GET", "datos")).d.ajustes.tarifas) === antes, p.$("#b-tarifas .cuerpo").hijos[0].textContent], [true, "Estos son los precios que contestó Vicente. Todavía no se guardan. Revísalos y toca «Guardar precios».No dijo cuántos son en la banda."]);
  es("calcula las otras monedas y protege lo escrito", [p.$("#costa-solo-vista").textContent.includes("US$"), "data-escrito" in p.$("#b-tarifas form").atributos], [true, true]);

  const filas = () => p.$("#b-agenda").querySelectorAll("li"), fila = (n) => filas()[n].textContent, agregar = async (n) => { await p.tocar(filas()[n].querySelector("button")); return p.texto("#b-agenda .resultado"); };
  es("solo los días que no han pasado", [filas().length, /^Del \d+ de \S+( de \d{4})? al \d+ de \S+( de \d{4})?$/.test(filas()[2].querySelector("strong").textContent)], [5, true]);
  es("a una presentación sin lugar le falta el dato", [fila(4).includes("Falta el lugar."), filas()[4].querySelector("a").atributos.href], [true, "#fechas/conciertos"]);
  await panel("POST", "bloqueo", { desde: dia(8), motivo: "Familia" });
  es("agrega la presentación", [/ ya se anuncia en el sitio\.$/.test(await agregar(0)), env.DB.filas("SELECT fecha, lugar, ciudad FROM conciertos")], [true, [{ fecha: FECHA, lugar: "Foro Sol", ciudad: "Oaxaca" }]]);
  es("ya está, sin botón, y de la otra dice cuántos faltan", [fila(0).endsWith("Ya está"), filas()[0].querySelector("button"), fila(3).includes("Falta un día, los demás ya están ocupados.")], [true, null, true]);
  await agregar(1); await agregar(3);
  p.red.enviado.length = 0;
  await agregar(2);
  const de = (f) => env.DB.filas("SELECT motivo FROM bloqueos WHERE fecha = ?", f)[0]?.motivo;
  es("cada bloqueo con su motivo, sin pisar el que había", [de(dia(5)), de(dia(8)), de(dia(9)), de(dia(10)), de(dia(140)), de(dia(141)) ?? null], ["Evento privado, Puebla", "Familia", "Descanso", "Europa", "Europa", null]);
  es("lo de Europa va marcado y en tramos de 120 días", p.red.enviado.map((x) => x.datos), [{ desde: dia(10), hasta: dia(129), motivo: "Europa", abierto: "europa" }, { desde: dia(130), hasta: dia(140), motivo: "Europa", abierto: "europa" }]);
  es("y queda como agregada, sin botón", [fila(2).endsWith("Ya está"), filas()[2].querySelector("button")], [true, null]);
  // Con hora, boletos y los días de camino, que contestó en cada fecha.
  VD_DIAS_DE_CAMINO: {
    const suyos = [{ desde: dia(300), hasta: dia(300), que: "publico", lugar: "Musicon", ciudad: "Den Haag", hora: "20:30", enlace: "https://musicon.nl/", antes: 2, despues: 1 }, { desde: dia(310), hasta: dia(311), que: "privado", lugar: "", ciudad: "Mérida", hora: "", enlace: "", antes: 1, despues: 1 },
      { desde: dia(320), hasta: dia(320), que: "publico", lugar: "Foro", ciudad: "Puebla", hora: "", enlace: "musicon punto nl", antes: 0, despues: 0 }];
    p = await pantalla(env, panel, "#ajustes", { ...lee, VD_DIAS_DE: () => suyos });
    es("dice la hora y los días de camino", fila(0).includes("Presentación, Musicon, Den Haag, 20:30, 2 días para llegar, 1 para regresar"));
    await agregar(0); await panel("POST", "bloqueo", { desde: dia(312), motivo: "Familia" }); await agregar(1); await agregar(2);
    es("la anuncia con su hora y sus boletos, y aparta el camino", [env.DB.filas("SELECT hora, enlace FROM conciertos WHERE fecha = ?", dia(300)), [298, 299, 301].map((n) => Boolean(de(dia(n))))], [[{ hora: "20:30", enlace: "https://musicon.nl/" }], [true, true, true]]);
    es("de una tocada privada también, sin pisar lo que ya había", [309, 310, 311, 312].map((n) => de(dia(n))), ["Viaje a Mérida", "Evento privado, Mérida", "Evento privado, Mérida", "Familia"]);
    es("un enlace mal escrito no impide anunciarla", env.DB.filas("SELECT hora, enlace FROM conciertos WHERE fecha = ?", dia(320)), [{ hora: "", enlace: "" }]);
  }
  // Se agrega desde dos teléfonos: el segundo tiene la lista vieja.
  env.DB.filas("DELETE FROM conciertos");
  p = await pantalla(env, panel, "#ajustes", lee);
  const otra = await pantalla(env, panel, "#ajustes", lee);
  await agregar(0);
  await otra.tocar(otra.$("#b-agenda li button"));
  es("no se duplica", env.DB.filas("SELECT COUNT(*) AS n FROM conciertos")[0].n, 1);
  for (const k of Object.keys(lee)) delete globalThis[k];
});

await grupo("pantalla del panel: avisos en este teléfono", async () => {
  const env = entorno(), panel = await panelDe(env, "Teléfono de Emi"), t = telefono(`${FCM}pantalla`);
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1", ANDROID = "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36";
  const { llave } = (await panel("GET", "avisos")).d;
  let suscrita = null, pedidos = 0, respuesta = "granted";
  const registro = { pushManager: { getSubscription: async () => suscrita, subscribe: async (o) => {
    es("se suscribe con la llave del sitio y avisos siempre visibles", [Buffer.from(o.applicationServerKey).toString("base64url"), o.userVisibleOnly], [llave, true]);
    return (suscrita = { toJSON: () => ({ endpoint: t.registro.endpoint, keys: { p256dh: t.registro.p256dh, auth: t.registro.auth } }), unsubscribe: async () => { suscrita = null; } });
  } } };
  let mensajes = null;
  const aparato = (userAgent, extra = {}) => ({ userAgent, onLine: true, serviceWorker: { getRegistration: async () => registro, register: async (...x) => { es("registra solo el del panel", x, ["/panel/sw.js", { scope: "/panel/" }]); return registro; }, ready: Promise.resolve(registro), addEventListener: (_, f) => { mensajes = f; } }, ...extra });
  const aviso = { permission: "default", requestPermission: async () => { pedidos++; return (aviso.permission = respuesta); } };
  try {
    let p = await pantalla(env, panel, "#ajustes", {}, { userAgent: IPHONE, onLine: true });
    es("iPhone en Safari: cómo agregarlo a la pantalla de inicio", p.$("#b-avisos").querySelectorAll("p").map((x) => x.textContent), ["En Safari toca Compartir, luego «Agregar a Inicio», y abre el panel desde el icono nuevo.", "Si ahí te pide entrar, crea un enlace en «Quién puede entrar», cópialo y pégalo."]);
    es("y lo invita en Hoy", (await pantalla(env, panel, "#hoy", {}, { userAgent: IPHONE, onLine: true })).texto("#invitacion"), "Este teléfono todavía no te avisa cuando llega algo. Activar los avisos");
    p = await pantalla(env, panel, "#ajustes", {}, { userAgent: IPHONE, onLine: true, standalone: true });
    es("iPhone viejo ya instalado", p.$("#b-avisos").textContent.includes("Hace falta iOS 16.4 o más nuevo."));
    p = await pantalla(env, panel, "#hoy");
    es("una computadora sin avisos no insiste", p.texto("#invitacion"), null);
    Object.assign(globalThis, { Notification: aviso, PushManager: class {} });
    p = await pantalla(env, panel, "#hoy", {}, aparato(ANDROID));
    es("con el teléfono listo, invita y no pide permiso solo", [p.texto("#invitacion") !== null, pedidos], [true, 0]);
    p = await pantalla(env, panel, "#ajustes", {}, aparato(ANDROID));
    es("título y botón", [p.$("#t-avisos").textContent, p.$("#b-avisos button").textContent, pedidos], ["Avisos en este teléfono", "Avisarme aquí", 0]);
    respuesta = "default";
    await p.tocar("#b-avisos button");
    es("si cierra la pregunta, se queda igual", [p.texto("#b-avisos .resultado"), p.$("#b-avisos button").textContent], ["No se dio el permiso, así que aquí no van a llegar.", "Avisarme aquí"]);
    respuesta = "granted";
    await p.tocar("#b-avisos button");
    es("activos", [pedidos, p.texto("#b-avisos .resultado"), p.$("#b-avisos").querySelectorAll("button").map((x) => x.textContent), env.DB.filas("SELECT nombre FROM avisos")], [2, "Listo. Manda uno de prueba para ver que sí llegan.", ["Mandar uno de prueba", "Quitar"], [{ nombre: "Teléfono de Emi" }]]);
    await p.tocar("[data-foco=probar]");
    es("la prueba llega", [t.leer().map((x) => x.titulo), p.texto("#b-avisos .resultado").startsWith("Va en camino.")], [["Aviso de prueba"], true]);
    es("ya no invita", (await pantalla(env, panel, "#hoy", {}, aparato(ANDROID))).texto("#invitacion"), null);
    // El aviso se toca con el panel abierto: va a donde dice y lee otra vez.
    p = await pantalla(env, panel, "#hoy", {}, aparato(ANDROID));
    const lecturas = p.red.lecturas;
    mensajes({ data: { ruta: "#contratos" } });
    await p.ir(p.lugar.hash);
    es("lo lleva con datos nuevos", [p.lugar.hash, p.$("h1").textContent, p.red.lecturas > lecturas], ["#contratos", "Contratos", true]);
    mensajes({ data: { ruta: "javascript:alert(1)" } });
    es("solo dentro del panel", p.lugar.hash, "#contratos");
    PUSH.contesta = () => 410;
    p = await pantalla(env, panel, "#ajustes", {}, aparato(ANDROID));
    await p.tocar("[data-foco=probar]");
    es("si el servicio ya no lo conoce, se activa otra vez", [p.texto("#b-avisos .resultado"), p.$("#b-avisos button").textContent], ["Este aparato ya no tenía los avisos activos. Vuelve a tocar «Avisarme aquí».", "Avisarme aquí"]);
    PUSH.contesta = null;
    await p.tocar("[data-foco=avisos]"); await p.tocar("[data-foco=avisos]");
    es("quitar los quita en los dos lados", [p.texto("#b-avisos .resultado"), suscrita, env.DB.filas("SELECT * FROM avisos").length], ["Listo. A este teléfono ya no le llegan avisos.", null, 0]);
    aviso.permission = "denied";
    for (const [quien, texto] of [[aparato(ANDROID), "Toca el icono que está junto a la dirección del sitio"], [aparato(ANDROID, { standalone: true }), "Mantén presionado el icono del panel"], [aparato(IPHONE, { standalone: true }), "Entra a Configuración, Notificaciones"]]) {
      p = await pantalla(env, panel, "#ajustes", {}, quien);
      es(`bloqueados: ${texto}`, [p.$("#b-avisos").textContent.includes(texto), p.$("#b-avisos button")], [true, null]);
    }
    // Abierto desde el icono sin sesión: el enlace se pega.
    p = await pantalla(env, { cookie: "" }, "", {}, aparato(IPHONE, { standalone: true }));
    p.escribir({ enlace: "https://ejemplo.test/panel/" });
    await p.tocar("form", "submit");
    es("un enlace incompleto", p.texto("#enlace-falla"), "Pega el enlace completo, como te lo mandaron.");
    p.escribir({ enlace: ` ${(await panel("POST", "acceso", { nombre: "Icono" })).d.url} ` });
    await p.tocar("form", "submit");
    es("con el completo ofrece entrar", p.$("#contenido button").textContent, "Entrar en este dispositivo");
    es("en el navegador no se pide pegar nada", (await pantalla(env, { cookie: "" }, "", {}, aparato(ANDROID))).$("form"), null);
  } finally { delete globalThis.Notification; delete globalThis.PushManager; }
});

await grupo("el que muestra los avisos en el teléfono", async () => {
  const oidos = {}, mostrados = [], abiertos = [], enviados = [];
  let ventanas = [];
  const yo = { addEventListener: (t, f) => { oidos[t] = f; }, skipWaiting() {}, registration: { showNotification: async (...x) => mostrados.push(x) },
    clients: { claim() {}, matchAll: async () => ventanas, openWindow: async (u) => abiertos.push(u) } };
  const fuente = readFileSync(join(RAIZ, "sitio/panel/sw.js"), "utf8");
  new Function("self", "fetch", fuente)(yo, async (...x) => enviados.push(x));
  es("no toca la navegación ni guarda nada", ["fetch" in oidos, /caches|indexedDB/.test(fuente)], [false, false]);
  const pasa = async (tipo, e) => { let espera; oidos[tipo]({ ...e, waitUntil: (p) => { espera = p; } }); await espera; };
  await pasa("push", { data: { json: () => ({ titulo: "Propuesta de Bar X", texto: "Los jueves.", ruta: "#contratos" }) } });
  await pasa("push", { data: null });
  await pasa("push", { data: { json: () => ({ titulo: "T", ruta: "https://malo.test" }) } });
  es("muestra título, texto e icono, y siempre algo", mostrados.map(([t, o]) => [t, o.body, o.icon, o.data.ruta]), [["Propuesta de Bar X", "Los jueves.", "/panel/icono-192.png", "#contratos"], ["Vicente Diablo", "Hay algo nuevo en el panel.", "/panel/icono-192.png", "#hoy"], ["T", "Hay algo nuevo en el panel.", "/panel/icono-192.png", "#hoy"]]);
  const notification = { close() {}, data: { ruta: "#contratos" } };
  ventanas = [{ url: `${ORIGEN}/` }];
  await pasa("notificationclick", { notification });
  es("sin panel abierto, lo abre", abiertos, ["/panel/#contratos"]);
  const pasos = [];
  ventanas.push({ url: `${ORIGEN}/panel/#hoy`, focus: async () => pasos.push("enfoca"), postMessage: (m) => pasos.push(m) });
  await pasa("notificationclick", { notification });
  es("con panel abierto, lo enfoca y lo lleva", [pasos, abiertos.length], [["enfoca", { ruta: "#contratos" }], 1]);
  await pasa("pushsubscriptionchange", { newSubscription: { toJSON: () => ({ endpoint: `${FCM}z`, keys: { p256dh: "p", auth: "a" } }) } });
  es("si cambia de dirección la registra", [enviados[0][0], JSON.parse(enviados[0][1].body)], ["/api/panel/avisos", { endpoint: `${FCM}z`, p256dh: "p", auth: "a" }]);
  const manifiesto = JSON.parse(readFileSync(join(RAIZ, "sitio/panel/manifest.webmanifest"), "utf8"));
  const medida = (f) => { const b = readFileSync(join(RAIZ, "sitio", f)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
  es("se puede agregar a la pantalla de inicio", [manifiesto.display, manifiesto.start_url, manifiesto.scope, manifiesto.icons.map((i) => i.sizes === medida(i.src))], ["standalone", "/panel/", "/panel/", [true, true, true]]);
});

/* ---------- contrataciones de varios días ---------- */
const { diasCortos, diasLargos } = await import("../functions/_dias.js");
const TOPES_BUZON = await import("../functions/_propuesta.js");
const dias = (...n) => n.map((x) => sumarDias(FECHA, x));
/** El `n`-ésimo día desde FECHA que cae en ese día de la semana; 0 es lunes. */
const queCae = (semana, n = 0) => { let f = FECHA; while ((new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7 !== semana) f = sumarDias(f, 1); return sumarDias(f, 7 * n); };
const extras = (env, id) => env.DB.filas("SELECT fecha FROM cotizacion_dias WHERE cotizacion = ? ORDER BY fecha", id).map((x) => x.fecha);
const devuelto = (env, pago, cuanto) => evento(env, "charge.refunded", { id: "ch_1", object: "charge", payment_intent: pago, amount_refunded: cuanto, currency: "mxn", metadata: {} });
/** Una solicitud guardada con todas las claves del formulario, sin pasar por el servidor: aquí se prueba cómo se lee. */
const solicitud = (env, x = {}) => {
  const p = { id: `s${randomBytes(6).toString("hex")}`, clave: randomBytes(16).toString("hex"), creado: new Date().toISOString(), para: "festival", empresa: "Festival Z", ciudad: "Mazunte, México", cuando: "", nombre: "Ana López", correo: "ana@festival.mx", telefono: "", idioma: "es", ...x, datos: JSON.stringify(x.datos || {}) };
  env.DB.filas(`INSERT INTO propuestas (${Object.keys(p).join(", ")}) VALUES (${Object.keys(p).map(() => "?").join(", ")})`, ...Object.values(p));
  return p.id;
};
const COTIZACION_JS = readFileSync(join(RAIZ, "sitio/assets/js/cotizacion.js"), "utf8");
/** Abre la página del cliente, la de verdad, contra las funciones de verdad. */
async function hojaDe(env, id) {
  const documento = new Nodo("document"), ventana = {}, lugar = { search: `?c=${id}`, assign(x) { lugar.fue = x; } };
  const saltar = new Nodo("a"), hoja = new Nodo("main"); saltar.setAttribute("class", "saltar"); hoja.setAttribute("id", "hoja"); documento.append(saltar, hoja);
  Object.assign(documento, { createElement: (t) => new Nodo(t), getElementById: (x) => documento.querySelector(`#${x}`), documentElement: {} });
  let pendientes = 0;
  const buscar = async (ruta, { method = "GET", body } = {}) => {
    pendientes++;
    try { const r = await pedir(env, method, ruta, { datos: body && JSON.parse(body), ip: `10.77.${redes >> 8}.${redes++ & 255}` }); return { ok: r.estado < 400, status: r.estado, json: async () => r.d }; } finally { pendientes--; }
  };
  const calma = async () => { for (let quieto = 0; quieto < 10; quieto = pendientes ? 0 : quieto + 1) await new Promise((r) => setImmediate(r)); };
  new Function("document", "location", "window", "fetch", "navigator", COTIZACION_JS)(documento, lugar, ventana, buscar, { languages: ["es"] });
  await calma();
  return { hoja, lugar, texto: hoja.textContent, enlaces: hoja.querySelectorAll("a").map((a) => [a.textContent, a.atributos.href]),
    async pagar(correo = "ana@ejemplo.com") { hoja.querySelector("#correo").value = correo; hoja.querySelector("#acepto").checked = true; hoja.querySelector("form").emitir("submit"); await calma(); this.texto = hoja.textContent; return lugar.fue; } };
}

await grupo("varios días: cómo se dicen en los cuatro idiomas", async () => {
  const fin = ["2027-02-19", "2027-02-20", "2027-02-21"], viernes = Array.from({ length: 26 }, (_, i) => sumarDias("2027-03-05", 7 * (i >> 1) + (i & 1)));
  es("tres seguidos", ["es", "en", "nl", "fr"].map((i) => diasLargos(fin, i)), ["Viernes 19, sábado 20 y domingo 21 de febrero de 2027", "Friday February 19, Saturday February 20 and Sunday February 21, 2027", "Vrijdag 19, zaterdag 20 en zondag 21 februari 2027", "Vendredi 19, samedi 20 et dimanche 21 février 2027"]);
  es("dentro de una frase", ["es", "en", "nl", "fr"].map((i) => diasCortos(fin, i)), ["19, 20 y 21 de febrero de 2027", "February 19, 20 and 21, 2027", "19, 20 en 21 februari 2027", "19, 20 et 21 février 2027"]);
  es("una temporada", ["es", "en", "nl", "fr"].map((i) => diasLargos(viernes, i)), ["Los viernes y sábados, del 5 de marzo al 29 de mayo de 2027, 26 presentaciones", "Fridays and Saturdays, March 5 to May 29, 2027, 26 shows", "Elke vrijdag en zaterdag, van 5 maart tot en met 29 mei 2027, 26 optredens", "Les vendredis et samedis, du 5 mars au 29 mai 2027, 26 concerts"]);
  es("muchos en una frase", ["es", "en", "nl", "fr"].map((i) => diasCortos(viernes, i)), ["5 de marzo de 2027 y 25 días más", "March 5, 2027 and 25 more days", "5 maart 2027 en nog 25 dagen", "5 mars 2027 et 25 autres jours"]);
  es("si falta una noche no se dice «los viernes y sábados»", diasLargos(viernes.filter((_, i) => i !== 7), "es"), "25 presentaciones, del 5 de marzo al 29 de mayo de 2027");
  es("seguidos, entre años y el día primero en francés", [diasLargos(Array.from({ length: 7 }, (_, i) => sumarDias("2026-12-28", i)), "es"), diasCortos(["2026-12-31", "2027-01-01"], "fr")], ["Del 28 de diciembre de 2026 al 3 de enero de 2027, 7 presentaciones", "31 décembre 2026 et 1er janvier 2027"]);
});

await grupo("varios días: una cotización, un pago y todos los días apartados", async () => {
  const env = entorno(), panel = await panelDe(env);
  const crear = async (x = {}) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, ...x })).d;
  const campos = async (fechas) => (await crear({ fechas })).campos;
  es("listas que no sirven", [await campos([]), await campos([hoyMexico(), FECHA]), await campos(["2027-02-30"]), await campos("2027-03-01"), await campos(dias(...Array(121).keys()))], Array(5).fill(["fecha"]));
  const r = await crear({ fechas: dias(2, 0, 1, 1) });
  es("se guardan en orden y sin repetir: el primero en su columna y los demás aparte", [estadoDe(env, r.id).fecha, extras(env, r.id), r.fechas], [FECHA, dias(1, 2), dias(0, 1, 2)]);
  es("caben 120", (await crear({ fechas: dias(...[...Array(120).keys()].map((n) => n + 200)) })).fechas.length, 120);
  const publica = async () => (await pedir(env, "GET", `/api/cotizacion?c=${r.id}`)).d;
  es("la página del cliente los recibe todos, y el saldo vence contando desde el primero", ((d) => [d.fechas, d.cuando === diasLargos(d.fechas, "es"), d.dicho === diasCortos(d.fechas, "es"), d.vence])(await publica()), [dias(0, 1, 2), true, true, vencimiento(FECHA)]);
  const s = await abrirPago(env, r.id), pedido = S.llamadas.findLast((l) => l.ruta === "/v1/checkout/sessions" && l.metodo === "POST").p;
  es("la página de pago cobra un solo anticipo y dice los días", [pedido.get("line_items[0][price_data][unit_amount]"), pedido.get("line_items[0][price_data][product_data][description]").startsWith(`${diasCortos(dias(0, 1, 2), "es")}, Mazunte, Oaxaca.`)], ["500001", true]);
  AVISOS.length = 0;
  await pagado(env, pagar(s.id));
  const c = estadoDe(env, r.id), f = S.facturas.get(c.factura);
  es("pagado: una factura por el saldo, con todos los días", [c.estado, c.factura_vence, f.lines.data, f.description], ["apartada", vencimiento(FECHA), [{ amount: 500000 }], `Saldo de la presentación de Vicente Diablo el ${diasCortos(dias(0, 1, 2), "es")} a las 20:00 en Mazunte, Oaxaca.`]);
  es("el aviso al teléfono también", AVISOS[0].titulo, `Apartaron el ${diasCortos(dias(0, 1, 2), "es")}`);
  const estado = (await pedir(env, "GET", "/api/estado")).d;
  es("la portada los da por ocupados", dias(0, 1, 2, 3).map((x) => estado.ocupadas.includes(x)), [true, true, true, false]);
  es("no se cotiza ni se reserva ninguno", [await crear({ fechas: dias(2, 3, 4) }), (await reservar(env, { fecha: dias(1)[0], clave: undefined })).d], [{ error: "fecha_ocupada", ocupadas: dias(2) }, { error: "fecha_ocupada" }]);
  es("de junto sí", [(await crear({ fechas: dias(3, 4) })).fechas, (await reservar(env, { fecha: dias(5)[0], clave: undefined })).estado], [dias(3, 4), 200]);
  es("un concierto no cierra como viaje un día vendido", (await panel("POST", "concierto", { fecha: dias(3)[0], lugar: "Foro", ciudad: "Oaxaca", antes: 1, despues: 0 })).d.ocupados, dias(2));
  es("el panel los da juntos", ((q) => [q.fechas, q.dicho, q.cuando, "dias" in q])((await panel("GET", "datos")).d.cotizaciones.find((q) => q.id === r.id)), [dias(0, 1, 2), diasCortos(dias(0, 1, 2), "es"), diasLargos(dias(0, 1, 2), "es"), false]);
});

await grupo("varios días: dos clientes quieren el mismo día de una temporada", async () => {
  const env = entorno(), panel = await panelDe(env);
  const crear = async (fechas, nombre) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas, nombre })).d.id;
  // Cada quien por su lado: solo coinciden en un día que no es el primero de ninguno.
  const [a, b] = [await crear(dias(0, 7, 14, 21), "Ana"), await crear(dias(5, 6, 14), "Beto")];
  const [sa, sb] = [await abrirPago(env, a, "192.0.2.61"), await abrirPago(env, b, "192.0.2.62")];
  [sa, sb].forEach((s) => pagar(s.id));
  AVISOS.length = 0;
  await Promise.all([pagado(env, sa), pagado(env, sb)]);
  const [ea, eb] = [estadoDe(env, a), estadoDe(env, b)];
  es("pagan a la vez: uno aparta todos sus días y el otro ninguno", [[ea.estado, eb.estado].sort(), AVISOS.filter((x) => x.tipo === "conflicto").length], [["apartada", "conflicto"], 1]);
  const vendidos = async () => (await pedir(env, "GET", "/api/estado")).d.ocupadas;
  es("los días del que no alcanzó siguen libres", await vendidos(), ea.estado === "apartada" ? dias(0, 7, 14, 21) : dias(5, 6, 14));
  es("el dinero del segundo se queda a la vista, completo", [eb, ea].find((x) => x.estado === "conflicto").anticipo_pagado !== null);

  // La reserva de una fiesta cae en medio de una temporada que se está pagando.
  const t = await crear(dias(30, 37, 44), "Cleo"), fiesta = await reservar(env, { fecha: dias(37)[0], clave: undefined });
  const st = await abrirPago(env, t, "192.0.2.63"), sf = paginaDe(fiesta);
  await pagado(env, pagar(st.id));
  es("al apartarse la temporada, la página de pago de la fiesta se cierra", [estadoDe(env, t).estado, sf.status, (await pedir(env, "GET", `/api/cotizacion?c=${fiesta.d.id}`)).d.ocupada], ["apartada", "expired", true]);
  // Al revés: la temporada espera y alguien aparta uno de sus días, que no es el primero.
  const u = await crear(dias(60, 67, 74), "Dora"), su = await abrirPago(env, u, "192.0.2.64"), otra = await reservar(env, { fecha: dias(74)[0], clave: undefined });
  await pagado(env, pagar(paginaDe(otra).id));
  es("y si se aparta un día suelto, la de la temporada también", [su.status, (await pedir(env, "POST", "/api/cotizacion", { datos: { c: u, correo: "d@ejemplo.com", acepto: true }, ip: "192.0.2.65" })).d], ["expired", { error: "fecha_ocupada" }]);
  es("el panel sabe que ya no cabe", (await panel("GET", "datos")).d.cotizaciones.find((q) => q.id === u).ocupada, true);
  // Bloquear uno de sus días también la detiene, y por fuera tampoco se puede anotar.
  const v = await crear(dias(90, 91), "Eva"), sv = await abrirPago(env, v, "192.0.2.66");
  await panel("POST", "bloqueo", { desde: dias(91)[0] });
  es("bloqueado el segundo día", [sv.status, (await panel("POST", "pagado", { id: v, que: "anticipo" })).d.error], ["expired", "fecha_ocupada"]);
  const w = await crear(dias(95, 96), "Flor");
  await panel("POST", "pagado", { id: w, que: "anticipo" });
  es("por fuera aparta los dos", [estadoDe(env, w).estado, (await vendidos()).filter((x) => dias(95, 96).includes(x))], ["apartada", dias(95, 96)]);

  // Un segundo pago de la misma cotización queda aparte, con sus días, y no estorba.
  await evento(env, "checkout.session.completed", { ...S.sesiones.get(st.id), id: "cs_test_repetida0001", payment_intent: "pi_repetido", customer: "cus_repetido" });
  const doble = env.DB.filas("SELECT id, estado FROM cotizaciones WHERE id LIKE 'doble-%'")[0];
  es("pagó dos veces", [doble.estado, extras(env, doble.id)], ["conflicto", dias(37, 44)]);
  // Si después cambian los días del contrato y se vuelve a avisar del mismo pago, el aviso conserva los suyos.
  await panel("POST", "mover", { id: t, fechas: dias(30, 38, 45), hora: estadoDe(env, t).hora, lugar: estadoDe(env, t).lugar });
  await evento(env, "checkout.session.completed", { ...S.sesiones.get(st.id), id: "cs_test_repetida0001", payment_intent: "pi_repetido", customer: "cus_repetido" });
  es("y no se le pegan los de después", [extras(env, t), extras(env, doble.id)], [dias(38, 45), dias(37, 44)]);
});

await grupo("varios días: no se pasa de las 50 llamadas de Cloudflare", async () => {
  const env = entorno(), panel = await panelDe(env);
  const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas: dias(...Array(120).keys()) })).d, s = await abrirPago(env, id, "192.0.2.70");
  // Treinta y cinco personas con la página de pago abierta en días de esa temporada.
  const abiertas = [];
  for (let i = 0; i < 35; i++) abiertas.push(paginaDe(await reservar(env, { fecha: dias(i + 1)[0], clave: undefined })));
  S.llamadas = [];
  await pagado(env, pagar(s.id));
  es("aparta 120 días, cierra las 35 páginas y manda la factura", [estadoDe(env, id).estado, abiertas.every((x) => x.status === "expired"), S.facturas.get(estadoDe(env, id).factura).enviada, S.llamadas.length <= 50], ["apartada", true, 1, true]);
});

await grupo("varios días: cambiar fechas", async () => {
  const env = entorno(), panel = await panelDe(env), hoy = hoyMexico();
  let ip = 80;
  const pagada = async (fechas, x = {}) => { const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas, ...x })).d; await pagado(env, pagar((await abrirPago(env, id, `192.0.2.${ip++}`)).id)); return id; };
  const antes = (id) => { const c = estadoDe(env, id); return { estado: c.estado, fechas: [c.fecha, ...extras(env, id)], hora: c.hora, lugar: c.lugar }; };
  const mover = async (id, x) => { const a = antes(id), r = await panel("POST", "mover", { id, hora: a.hora, lugar: a.lugar, antes: a, ...x }); return r.estado === 200 ? 200 : [r.estado, r.d.error, r.d.ocupadas || r.d.campos].filter(Boolean); };
  const todas = (id) => [estadoDe(env, id).fecha, ...extras(env, id)];
  const a = await pagada(dias(0, 1, 2)), b = await pagada(dias(5, 6)), fa = S.facturas.get(estadoDe(env, a).factura);
  es("a un día de otro contrato no, y dice cuál", [await mover(a, { fechas: dias(0, 1, 6) }), todas(a)], [[409, "fecha_ocupada", dias(6)], dias(0, 1, 2)]);
  es("quita uno y pone otro", [await mover(a, { fechas: dias(1, 2, 3) }), todas(a)], [200, dias(1, 2, 3)]);
  const nueva = S.facturas.get(estadoDe(env, a).factura);
  es("el saldo sale en otra factura, con sus días y su límite", [fa.status, nueva.description.includes(diasCortos(dias(1, 2, 3), "es")), nueva.enviada, estadoDe(env, a).factura_vence], ["void", true, 1, vencimiento(dias(1)[0])]);
  const ocupadas = async () => (await pedir(env, "GET", "/api/estado")).d.ocupadas;
  es("el que soltó vuelve a estar libre y el nuevo se ocupa", await ocupadas(), dias(1, 2, 3, 5, 6));
  es("una pantalla de antes, que solo conoce el primer día, no suelta los demás", [await mover(a, { fecha: dias(20)[0] }), todas(a)], [[409, "estado"], dias(1, 2, 3)]);
  es("ni una que vio otros días", [await mover(a, { fechas: dias(8), antes: { ...antes(a), fechas: dias(0, 1, 2) } }), todas(a)], [[409, "estado"], dias(1, 2, 3)]);
  es("sin cambios no se manda otra factura", [await mover(a, { fechas: dias(3, 2, 1) }), estadoDe(env, a).factura], [200, nueva.id]);
  es("solo cambia el lugar: los días se quedan", [await mover(a, { fechas: dias(1, 2, 3), lugar: "Zipolite, Oaxaca" }), todas(a), estadoDe(env, a).lugar], [200, dias(1, 2, 3), "Zipolite, Oaxaca"]);
  // Uno de sus días se bloqueó después: sigue siendo suyo, pero no entra otro bloqueado.
  await panel("POST", "bloqueo", { desde: dias(2)[0] }); await panel("POST", "bloqueo", { desde: dias(4)[0] });
  es("conserva el suyo aunque esté bloqueado, y no toma otro", [await mover(a, { fechas: dias(2, 3) }), await mover(a, { fechas: dias(2, 3, 4) }), todas(a)], [200, [409, "fecha_ocupada", dias(4)], dias(2, 3)]);
  // Dos pantallas lo cambian a la vez: queda uno de los dos cambios, entero.
  const visto = antes(a), dobles = await Promise.all([dias(3, 9), dias(3, 10)].map((fechas) => panel("POST", "mover", { id: a, fechas, hora: visto.hora, lugar: visto.lugar, antes: visto })));
  es("dos cambios a la vez no se mezclan", [dobles.map((r) => r.estado).sort(), [String(dias(3, 9)), String(dias(3, 10))].includes(String(todas(a)))], [[200, 409], true]);
  // Alguien paga un día mientras a este contrato se lo están poniendo.
  const libre = todas(a)[1] === dias(9)[0] ? 10 : 9, { id: c } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas: dias(libre, 40), nombre: "Gil" })).d, sc = await abrirPago(env, c, "192.0.2.99");
  pagar(sc.id);
  const [movio] = await Promise.all([mover(a, { fechas: [dias(3)[0], dias(libre)[0]] }), pagado(env, sc)]), dueno = [a, c].filter((id) => /apartada|liquidada/.test(estadoDe(env, id).estado) && todas(id).includes(dias(libre)[0]));
  es("el día se queda con uno solo", [dueno.length, movio === 200 ? estadoDe(env, c).estado : "apartada"], [1, movio === 200 ? "conflicto" : "apartada"]);

  // Ya empezó: lo que pasó no se toca y lo que falta sí. Hasta que pasa el último, el contrato sigue vivo.
  const ayer = sumarDias(hoy, -1), manana = sumarDias(hoy, 1), pasado = sumarDias(hoy, 2);
  env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", ayer, b); env.DB.filas("UPDATE cotizacion_dias SET fecha = ? WHERE cotizacion = ?", manana, b);
  S.llamadas = [];
  es("no se quita un día que ya pasó", await mover(b, { fechas: [manana] }), [422, "datos", ["fecha"]]);
  es("cambia los que faltan, sin hacer otra factura", [await mover(b, { fechas: [ayer, pasado] }), todas(b), S.llamadas.filter((l) => l.ruta.startsWith("/v1/invoices") && l.metodo === "POST").length], [200, [ayer, pasado], 0]);
  env.DB.filas("UPDATE cotizaciones SET estado = 'liquidada', saldo_pagado = '2027-01-01' WHERE id = ?", b);
  es("mientras le quede un día no se borran sus datos", (await panel("POST", "olvidar", { contrato: b })).estado, 409);
  env.DB.filas("UPDATE cotizacion_dias SET fecha = ? WHERE cotizacion = ?", sumarDias(hoy, -1), b); env.DB.filas("UPDATE cotizaciones SET fecha = ? WHERE id = ?", sumarDias(hoy, -2), b);
  es("cuando pasaron todos ya no se mueve y sí se borran", [await mover(b, { fechas: dias(70) }), (await panel("POST", "olvidar", { contrato: b })).estado], [[409, "estado"], 200]);

  // Con muchos días la factura no los dice todos: aunque diga lo mismo, al cambiar uno sale otra con su límite.
  const larga = await pagada(dias(100, 101, 107, 108, 114)), primera = S.facturas.get(estadoDe(env, larga).factura);
  const movida = await mover(larga, { fechas: dias(100, 101, 107, 108, 115) }), segunda = S.facturas.get(estadoDe(env, larga).factura);
  es("temporada larga: cambiar el último también renueva la factura", [movida, primera.status, segunda.id !== primera.id, segunda.description === primera.description, segunda.enviada], [200, "void", true, true, 1]);

  // Pagó y se quedó sin fecha: se le ponen otras.
  const { id: e } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas: dias(50, 51) })).d, se = pagar((await abrirPago(env, e, "192.0.2.98")).id);
  await panel("POST", "bloqueo", { desde: dias(51)[0] }); await pagado(env, se);
  es("sin fecha: la misma no, otras dos sí", [estadoDe(env, e).estado, await mover(e, { fechas: dias(50, 51) }), await mover(e, { fechas: dias(50, 52) }), estadoDe(env, e).estado, todas(e), S.facturas.get(estadoDe(env, e).factura)?.enviada], ["conflicto", [409, "fecha_ocupada", dias(51)], 200, "apartada", dias(50, 52), 1]);
  es("al borrar la cotización se van sus días", (env.DB.filas("DELETE FROM cotizaciones WHERE id = ?", e), extras(env, e)), []);
});

await grupo("varios días: cancelar", async () => {
  const env = entorno(), panel = await panelDe(env), hoy = hoyMexico();
  const pagada = async (fechas, ip) => { const { id } = (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas })).d; await pagado(env, pagar((await abrirPago(env, id, ip)).id)); return id; };
  const a = await pagada(dias(0, 7, 14), "192.0.2.31"), { anticipo, total } = estadoDe(env, a);
  const ocupadas = async () => (await pedir(env, "GET", "/api/estado")).d.ocupadas;
  const fila = async (id) => (await panel("GET", "datos")).d.cotizaciones.find((q) => q.id === id);
  // El plazo cuenta hasta el primero: a 20 días del primero, aunque el último esté a más de 30.
  env.DB.filas("UPDATE cotizaciones SET fecha = ?, anticipo_pagado = ? WHERE id = ?", sumarDias(hoy, 20), haceDias(20), a);
  es("las reglas cuentan desde el primer día", ((s) => [s.cliente, s.vicente])((await fila(a)).si_cancela), [{ regla: "anticipo", devolver: 0, compensar: 0 }, { regla: "vicente", devolver: anticipo, compensar: anticipo }]);
  const p = await pantalla(env, panel, "#contratos"), dicho = await p.confirmar(`[data-foco=x-${a}]`, "click", "nadie si");
  es("el panel lo dice y avisa que todos sus días quedan libres", [/Sus días quedan libres en el sitio\./.test(dicho), estadoDe(env, a).estado, await ocupadas()], [true, "cancelada", []]);
  es("queda por devolver lo que pagó", (await fila(a)).falta_devolver, anticipo);
  es("sus días se pueden vender otra vez", typeof (await pagada(dias(7), "192.0.2.32")), "string");
  es("canceló y va a usar lo pagado en otras fechas", [(await panel("POST", "mover", { id: a, fechas: dias(8, 15), hora: COTIZACION.hora, lugar: COTIZACION.lugar })).estado, estadoDe(env, a).estado, estadoDe(env, a).por_devolver, await ocupadas()], [200, "apartada", 0, dias(7, 8, 15)]);

  // A media temporada: el contrato completo ya se debe, y eso se dice antes de cancelar.
  env.DB.filas("UPDATE cotizaciones SET fecha = ?, anticipo_pagado = ? WHERE id = ?", sumarDias(hoy, -3), haceDias(40), a);
  const q = await pantalla(env, panel, "#contratos"), aMedias = await q.confirmar(`[data-foco=x-${a}]`, "click", "vicente no");
  es("dice cuántos días ya pasaron", [/Ya pasó uno de sus 2 días y esta cuenta es por el contrato completo\./.test(aMedias), /Los días que faltan quedan libres en el sitio\./.test(aMedias), estadoDe(env, a).estado], [true, true, "apartada"]);
  es("el cliente debe el total", (await fila(a)).si_cancela.cliente, { regla: "total", devolver: 0, compensar: 0 });
  es("y Vicente compensaría el total", (await fila(a)).si_cancela.vicente.compensar, total);
});

await grupo("cancelar: el saldo que entra después se suma a lo que hay que devolver", async () => {
  const env = entorno(), panel = await panelDe(env), nuevo = contratos(env, panel);
  const fila = async (id) => (await panel("GET", "datos")).d.cotizaciones.find((q) => q.id === id), hoyDice = async () => (await pantalla(env, panel, "#hoy")).$("#b-atencion");
  const saldoDe = async (id, pago) => { const f = S.facturas.get(estadoDe(env, id).factura); Object.assign(f, { status: "paid", pago }); await evento(env, "invoice.paid", f); return f; };
  const a = await nuevo(), { anticipo, total, pago, factura } = estadoDe(env, a), saldo = total - anticipo;
  // Cancela en los primeros cinco días y su saldo entra casi al mismo tiempo: al cancelar, la factura ya no se pudo anular.
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada', cancelo = 'cliente', por_devolver = ? WHERE id = ?", anticipo, a);
  AVISOS.length = 0;
  const f = await saldoDe(a, "pi_saldo_a");
  es("sigue cancelada y falta devolver los dos pagos", [estadoDe(env, a).estado, estadoDe(env, a).por_devolver, (await fila(a)).falta_devolver], ["cancelada", total, total]);
  es("el aviso dice que es el saldo de un contrato cancelado", AVISOS.map((x) => x.titulo), ["Pagaron $5,000 MXN de un contrato cancelado"]);
  await evento(env, "invoice.paid", f);
  es("el aviso repetido de Stripe no lo suma otra vez", estadoDe(env, a).por_devolver, total);
  let h = await hoyDice();
  es("Hoy dice cuánto de cada pago y lleva a los dos", [/La contratación de Ana López se canceló\.Falta devolverle \$10,000\.01\u00a0MXN, \$5,000\.01\u00a0MXN del anticipo y \$5,000\u00a0MXN del saldo\./.test(h.textContent), h.querySelectorAll("a").filter((x) => /en Stripe$/.test(x.textContent)).map((x) => x.atributos.href.split("/").pop())], [true, [pago, factura]]);
  await devuelto(env, pago, anticipo);
  h = await hoyDice();
  es("devuelto el anticipo, todavía falta el saldo", [(await fila(a)).falta_devolver, /Falta devolverle \$5,000\u00a0MXN del saldo\./.test(h.textContent), h.querySelectorAll("a").filter((x) => /^Abrir el (saldo|anticipo|pago) en Stripe$/.test(x.textContent)).map((x) => x.textContent)], [saldo, true, ["Abrir el saldo en Stripe", "Abrir el pago en Stripe"]]);
  const cliente = async () => (({ pagado: queda, por_devolver, devuelto: ya }) => [queda, por_devolver, ya])((await pedir(env, "GET", `/api/cotizacion?c=${a}`)).d);
  es("y al cliente se le dice", await cliente(), [saldo, saldo, anticipo]);
  await devuelto(env, "pi_saldo_a", saldo);
  es("al devolver también el saldo se cierra solo", [(await fila(a)).falta_devolver, await cliente(), /La contratación de Ana López se canceló/.test((await hoyDice()).textContent)], [0, [0, 0, total], false]);

  // Canceló tarde y solo perdió el anticipo: el saldo que pagó después es lo único que se le devuelve.
  const b = await nuevo(null, { porcentaje: 71 }), cb = estadoDe(env, b), sb = cb.total - cb.anticipo;
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada', cancelo = 'cliente', por_devolver = 0 WHERE id = ?", b);
  await saldoDe(b, "pi_saldo_b");
  es("solo el saldo", (await fila(b)).falta_devolver, sb);
  await devuelto(env, "pi_saldo_b", sb);
  es("con eso queda cerrado, aunque el anticipo sea mayor", [estadoDe(env, b).estado, (await fila(b)).falta_devolver], ["cancelada", 0]);

  // Lo mismo, guardado en conflicto por la versión anterior: se cierra cuando lo devuelto cubre lo que tocaba, ni antes ni nunca.
  const viejo = async (id, toca) => { await saldoDe(id, `pi_saldo_${id.slice(0, 6)}`); env.DB.filas("UPDATE cotizaciones SET estado = 'conflicto', cancelo = 'cliente', por_devolver = ? WHERE id = ?", toca, id); return estadoDe(env, id); };
  const c = await nuevo(), cc = await viejo(c, anticipo), d = await nuevo(null, { porcentaje: 71 }), cd = await viejo(d, 0);
  await devuelto(env, cc.pago, cc.anticipo);
  es("devuelto solo el anticipo, sigue por atender", estadoDe(env, c).estado, "conflicto");
  await devuelto(env, `pi_saldo_${c.slice(0, 6)}`, cc.total - cc.anticipo); await devuelto(env, `pi_saldo_${d.slice(0, 6)}`, cd.total - cd.anticipo);
  es("con los dos, o con el saldo que era lo único que tocaba, se cierra", [estadoDe(env, c).estado, estadoDe(env, d).estado], ["cancelada", "cancelada"]);
  // Con saldo dejado por cobrar no cambia nada: pagarlo es lo que tocaba.
  const g = await nuevo();
  env.DB.filas("UPDATE cotizaciones SET estado = 'cancelada', por_cobrar = 1 WHERE id = ?", g);
  AVISOS.length = 0; await saldoDe(g, "pi_saldo_g");
  es("el saldo que se dejó por cobrar no se devuelve", [(await fila(g)).falta_devolver, AVISOS[0].titulo], [0, "Pagaron el saldo de $5,000 MXN"]);
});

await grupo("factura: los datos viajan de la solicitud al contrato y se borran con el cliente", async () => {
  const env = entorno(), panel = await panelDe(env);
  const crear = async (fiscal, x = {}) => (await panel("POST", "cotizacion", { ...COTIZACION, ...x, ...(fiscal !== undefined && { fiscal }) })).d.id;
  const guarda = (id) => JSON.parse(estadoDe(env, id).fiscal), fila = async (id) => (await panel("GET", "datos")).d.cotizaciones.find((q) => q.id === id);
  const a = await crear({ razon: " Hotel Mar, S.A. ", rfc: "HMA010101AB1", otra: "no", cp: 5 }), b = await crear(undefined, { fecha: dias(1)[0] });
  es("guarda solo lo suyo, y nada si no la pidió", [guarda(a), estadoDe(env, b).fiscal, (await fila(b)).fiscal], [{ razon: "Hotel Mar, S.A.", rfc: "HMA010101AB1" }, null, null]);
  es("dice qué falta", (await fila(a)).fiscal_falta, ["regimen", "cp", "cfdi"]);
  es("la página del cliente sabe qué falta, no lo que ya dio", ((d) => [d.factura, JSON.stringify(d).includes("HMA010101AB1")])((await pedir(env, "GET", `/api/cotizacion?c=${a}`)).d), [{ falta: ["regimen", "cp", "cfdi"] }, false]);
  const hoja = await hojaDe(env, a);
  es("y se lo pide", hoja.texto.includes("Pediste factura. Para hacerla falta el régimen fiscal, el código postal fiscal y el uso del CFDI. Mándalo en Dudas y aclaraciones."));
  let p = await pantalla(env, panel, "#contratos");
  es("se ve en la ficha", ["Falta pedirle régimen fiscal, código postal fiscal y uso del CFDI.", "Hotel Mar, S.A.", "HMA010101AB1"].map((x) => p.$(`#c-${a}`).textContent.includes(x)), [true, true, true]);
  p.escribir({ [`f-regimen-${a}`]: "601", [`f-cp-${a}`]: "70934", [`f-cfdi-${a}`]: "G03" });
  await p.tocar(p.$(`#f-cp-${a}`).form, "submit");
  es("se completa desde ahí", [p.texto("#b-lista .resultado"), (await fila(a)).fiscal_falta, guarda(a)], ["Guardaste los datos de la factura de Ana López.", [], { razon: "Hotel Mar, S.A.", rfc: "HMA010101AB1", regimen: "601", cp: "70934", cfdi: "G03" }]);
  es("el cliente lee que ya están", (await hojaDe(env, a)).texto.includes("Pediste factura y ya tenemos tus datos."));
  es("a quien no la pidió se le dice que la pida a tiempo", (await hojaDe(env, b)).texto.includes("Si necesitas factura (CFDI), pídela antes de pagar."));
  // Una empresa de otro país no tiene régimen ni uso del CFDI.
  const fr = await crear({ razon: "Bar Lyon SARL", rfc: "FR 12 345678901", cp: "69001" }, { fecha: dias(2)[0], idioma: "fr", moneda: "eur" }), sin = await crear({}, { fecha: dias(3)[0], idioma: "nl", moneda: "eur" });
  es("de otro país: no se le pide el régimen", [(await fila(fr)).fiscal_falta, (await fila(sin)).fiscal_falta], [[], ["rfc", "razon", "cp"]]);
  p = await pantalla(env, panel, "#contratos");
  es("y el panel lo dice", p.$(`#c-${fr}`).textContent.includes("La necesita y ya mandó sus datos. Su número fiscal es de otro país, así que no lleva régimen."));
  es("rutas: quitarla, mal formada y de quien no existe", [(await panel("POST", "fiscal", { id: b, fiscal: null })).estado, (await panel("POST", "fiscal", { id: b, fiscal: "x" })).estado, (await panel("POST", "fiscal", { id: "z".repeat(22), fiscal: {} })).estado, (await pedir(env, "POST", "/api/panel/fiscal", { datos: { id: b, fiscal: {} } })).estado], [200, 422, 404, 401]);
  await panel("POST", "cancelar", { id: a });
  await panel("POST", "olvidar", { contrato: a });
  es("«Borrar datos del cliente» se los lleva y ya no se pueden poner", [estadoDe(env, a).fiscal, (await panel("POST", "fiscal", { id: a, fiscal: { rfc: "X" } })).estado], [null, 404]);
});

await grupo("pantalla del panel: de la solicitud de varios días a la cotización", async () => {
  const env = entorno(), panel = await panelDe(env);
  const abrir = async (id) => { const p = await pantalla(env, panel, "#contratos"); await p.tocar(p.$(`#c-${id}`).querySelectorAll(".acciones a").find((a) => a.textContent === "Hacer cotización")); await p.ir("#contratos/nueva"); return p; };
  const valor = (p, ...k) => k.map((x) => p.$(`#${x}`).value), masDias = (p) => p.$(".dias-elegidos").querySelectorAll("li").map((x) => x.querySelector("span").textContent);
  // El sábado ya es de otro cliente y el domingo está bloqueado.
  const otro = (await panel("POST", "cotizacion", { ...COTIZACION, nombre: "Beto", fecha: dias(1)[0] })).d.id;
  await panel("POST", "pagado", { id: otro, que: "anticipo" }); await panel("POST", "bloqueo", { desde: dias(2)[0] });
  const z = solicitud(env, { cuando: "Del 1 al 4", datos: { desde: dias(0)[0], hasta: dias(3)[0], formato: "Banda", duracion: "Más de 3 horas", sonido: "Los ponen ellos", hospedaje: "Que vayan en el precio", imagen: "Fragmentos en redes", exclusividad: "Un mes", trato: "Cantidad fija y porcentaje", porciento: "30 %", boleto: "250 MXN", plazo: "Mitad antes y mitad después", moneda: "MXN", factura: true, rfc: "ZZZ010101AA1", orden: "Sí" } });
  let p = await pantalla(env, panel, "#contratos");
  const ficha = p.$(`#c-${z}`).textContent;
  es("la ficha dice qué días ya no están, antes de cotizar", [/Son 4 días, y 2 siguen libres\. El .+ ya está apartado por Beto\. El .+ está bloqueado en Fechas\./.test(ficha), /Cuándo pagaMitad antes y mitad después/.test(ficha), /ExclusividadUn mes/.test(ficha), /Boleto250 MXN/.test(ficha), /MonedaMXN/.test(ficha), /Orden de compraSí/.test(ficha)], Array(6).fill(true));
  p = await abrir(z);
  es("trae todos los días", [valor(p, "fecha"), masDias(p).length, masDias(p).filter((x) => x.endsWith(", ya no está libre")).length], [dias(0), 3, 2]);
  es("y qué incluye, un renglón por cosa", valor(p, "detalle")[0].split("\n"), ["Vicente Diablo con banda, más de 3 horas cada día.", "El sonido y las luces los pone quien contrata.", "El precio incluye viaje y hospedaje.", "Se pueden grabar fragmentos para redes.", "Exclusividad de un mes en la ciudad.", "Además, el 30 % de la entrada, con boletos de 250 MXN, que se paga al cerrar la noche."]);
  const pantallaNueva = p.$("#contenido").textContent;
  es("junto al precio dice qué cantidad va ahí, y del plazo avisa", [pantallaNueva.includes("Pidió el 30 % de la entrada. Aquí va la cantidad garantizada, que es lo que se cobra en línea. El porcentaje queda escrito en «Qué incluye»."), pantallaNueva.includes("Pidió pagar mitad antes y mitad después. En línea el anticipo y el saldo se cobran antes del evento.")], [true, true]);
  p.escribir({ total: "90000" });
  await p.tocar("#b-nueva form", "submit");
  es("con días que ya no están no se crea, y dice cuáles", [/^El .+ y .+ ya no están libres\. Quítalos para seguir\.$/.test(p.texto("#fecha-falla")), p.red.enviado.length], [true, 0]);
  await p.tocar(p.$(".dias-mas").querySelectorAll("button").find((b) => b.textContent === "Quitar los que ya no están libres"));
  es("los quita de un toque", masDias(p).length, 1);
  // Agregar: un día, un tramo y solo un día de la semana.
  p.escribir({ "mas-de": dias(10)[0] }); await p.tocar("#mas-agregar");
  const lunes = queCae(0, 3);
  p.escribir({ "mas-de": lunes, "mas-a": sumarDias(lunes, 20), "mas-que": "4" }); await p.tocar("#mas-agregar");
  es("agrega uno suelto y los viernes de tres semanas", masDias(p).length, 5);
  p.escribir({ "mas-de": dias(9)[0], "mas-a": dias(8)[0], "mas-que": "" }); await p.tocar("#mas-agregar");
  es("al revés no", p.texto("#mas-a-falla"), "Va antes del primero.");
  await p.tocar(p.$(".dias-elegidos").querySelectorAll("button").at(-1));
  await p.tocar("#b-nueva form", "submit");
  const creada = p.red.enviado.find((x) => x.ruta.endsWith("/cotizacion")).datos, c = env.DB.filas("SELECT * FROM cotizaciones WHERE total = 9000000")[0];
  es("se crea con sus días y los datos de la factura", [creada.fechas.length, [c.fecha, ...extras(env, c.id)], JSON.parse(c.fiscal), guardadas(env).find((x) => x.id === z).atendida !== null], [5, creada.fechas, { rfc: "ZZZ010101AA1", orden: "Sí" }, true]);
  es("y al terminar dice que se apartan juntos", p.$("#contenido").textContent.includes("Sus días se apartan juntos cuando paga."));

  // Cada semana: los días marcados entre las dos fechas; de una solicitud anterior se leen de «cuándo».
  const desde = queCae(3), datos = { desde, hasta: sumarDias(desde, 15), duracion: "30 minutos" };
  const s = solicitud(env, { para: "bar", empresa: "Bar Tarde", datos: { ...datos, dias: "jueves, viernes" } }), vieja = solicitud(env, { para: "bar", empresa: "Bar Viejo", cuando: "Jueves y viernes, del 4 de marzo al 19 de marzo de 2027", datos });
  for (const id of [s, vieja]) { p = await abrir(id); es("los jueves y viernes de dos semanas", [valor(p, "fecha", "detalle"), masDias(p).length], [[desde, "Presentación de Vicente Diablo, 30 minutos cada día."], 5]); }
  const abierta = solicitud(env, { para: "bar", empresa: "Bar Abierto", datos: { desde: sumarDias(desde, 1), dias: "lunes" } });
  p = await abrir(abierta);
  es("sin último día abre con el primero que toca", [valor(p, "fecha"), masDias(p).length], [[sumarDias(desde, 4)], 0]);
  es("y lo avisa", (await pantalla(env, panel, "#contratos")).$(`#c-${abierta}`).textContent.includes("No dijo hasta cuándo, así que la cotización abre con el primer día. Agrega los demás."));
  const larga = solicitud(env, { para: "casino", empresa: "Hotel Año", cuando: "Todos los días, del 1 al 30", datos: { desde: dias(200)[0], hasta: dias(400)[0] } });
  p = await abrir(larga);
  es("más de 120 días: entran 120 y se dice", [masDias(p).length, (await pantalla(env, panel, "#contratos")).$(`#c-${larga}`).textContent.includes("Son más de 120 días. En una cotización caben 120. Haz otra para los demás.")], [119, true]);
});

await grupo("pantalla del panel: moneda, idioma y porcentaje de una solicitud", async () => {
  const env = entorno(), panel = await panelDe(env);
  const abrir = async (x) => { const id = solicitud(env, x), p = await pantalla(env, panel, "#contratos"); await p.tocar(p.$(`#c-${id}`).querySelectorAll(".acciones a").find((a) => a.textContent === "Hacer cotización")); await p.ir("#contratos/nueva"); return p; };
  const moneda = async (x) => (await abrir(x)).$("#moneda").value, base = { ciudad: "Centro", cuando: dias(20)[0] };
  es("la que eligió, la de su presupuesto o la del boleto", [await moneda({ ...base, datos: { moneda: "USD" } }), await moneda({ ...base, idioma: "nl", datos: { presupuesto: "12,500 MXN" } }), await moneda({ ...base, datos: { boleto: "20 EUR" } })], ["usd", "mxn", "eur"]);
  es("la zona o el país", [await moneda({ ...base, para: "fiesta", empresa: "", datos: { zona: "Europa" } }), await moneda({ ...base, ciudad: "Utrecht, Nederland" }), await moneda({ ...base, ciudad: "Lyon, France", idioma: "fr" }), await moneda({ ...base, ciudad: "Mazunte", idioma: "en" }), await moneda({ ...base, para: "fiesta", empresa: "", datos: { zona: "Otra parte de México" } })], ["eur", "eur", "eur", "mxn", "mxn"]);
  es("el teléfono o el idioma", [await moneda({ ...base, telefono: "+31 6 12345678", idioma: "en" }), await moneda({ ...base, telefono: "+1 212 555 0142", idioma: "en" }), await moneda({ ...base, telefono: "954 000 0001" }), await moneda({ ...base, idioma: "nl" })], ["eur", "usd", "mxn", "eur"]);
  es("si no se sabe o se contradicen, vacía", [await moneda(base), await moneda({ ...base, idioma: "en", telefono: "212 555 0142" }), await moneda({ ...base, idioma: "fr", telefono: "+52 954 000 0001" })], ["", "", ""]);
  const p = await abrir({ ...base, empresa: "Foro Duda" });
  p.escribir({ detalle: "Una hora", total: "9000" });
  await p.tocar("#b-nueva form", "submit");
  es("y no deja crear sin elegirla", [p.texto("#moneda-falla"), p.red.enviado.length, p.$("#moneda").querySelectorAll("option")[0].textContent], ["Elige la moneda.", 0, "Elige la moneda"]);
  p.escribir({ moneda: "eur" }); await p.tocar("#b-nueva form", "submit");
  es("elegida, se crea", env.DB.filas("SELECT moneda, total FROM cotizaciones"), [{ moneda: "eur", total: 900000 }]);
  // Solo porcentaje, en el idioma de quien la va a leer.
  for (const [idioma, dice] of [["es", "Presentación de Vicente Diablo, 2 horas.\nAdemás, el 20 % de la venta, que se paga al cerrar la noche.\nTodo se paga antes del evento."], ["en", "Performance by Vicente Diablo, 2 hours.\nPlus 20% of sales, paid at the end of the night.\nEverything is paid before the event."],
    ["nl", "Optreden van Vicente Diablo, 2 uur.\nDaarnaast 20% van de omzet, te betalen aan het eind van de avond.\nAlles wordt vóór het evenement betaald."], ["fr", "Concert de Vicente Diablo, 2 heures.\nEn plus, 20 % des ventes, à régler en fin de soirée.\nTout est payé avant l’événement."]]) {
    es(`qué incluye, en ${idioma}`, (await abrir({ ...base, para: "bar", idioma, datos: { formato: "Que él proponga", duracion: "2 horas", trato: "Porcentaje de la venta", porciento: "20 %", plazo: "Todo antes" } })).$("#detalle").value, dice);
  }
  es("sin decir cuánto, se avisa", (await abrir({ ...base, para: "bar", datos: { trato: "Porcentaje de la entrada" } })).$("#contenido").textContent.includes("Pidió un porcentaje de la entrada. Aquí va la cantidad garantizada, que es lo que se cobra en línea. El porcentaje escríbelo en «Qué incluye»."));
  es("en Europa, los pesos que nadie escribió no se dan por buenos", [await moneda({ ...base, ciudad: "Madrid, España", datos: { moneda: "MXN" } }), await moneda({ ...base, ciudad: "Madrid, España", datos: { moneda: "MXN", presupuesto: "9,000 MXN" } }), await moneda({ ...base, ciudad: "Mazunte", datos: { moneda: "MXN" } })], ["", "mxn", "mxn"]);
  // Una marca no es un lugar, y de lo que Vicente cobra aparte se avisa junto al precio.
  const marca = await abrir({ ...base, para: "marca", empresa: "Mezcal X", idioma: "en", datos: { formato: "Dúo", duracion: "1 hora y media", espacio: "Terraza", imagen: "En anuncios pagados", exclusividad: "Un mes" } });
  es("la marca va en lo que incluye y no en el lugar", [marca.$("#lugar").value, marca.$("#detalle").value.split("\n").slice(0, 2)], ["Terraza, Centro", ["For Mezcal X.", "Vicente Diablo as a duo, an hour and a half."]]);
  es("y avisa de lo que se cobra aparte", marca.$("#contenido").textContent.includes("Pidió exclusividad en la ciudad y usar su imagen en anuncios pagados. Se cobra aparte, así que súmalo al precio o quítalo de «Qué incluye»."));
  es("lo que ofrece con varios días es por día", ((x) => x.$("#contenido").textContent.includes("Ofrece por día$5,000 MXN") || x.$("#contenido").textContent.includes("Ofrece por día5,000 MXN"))(await abrir({ ...base, datos: { desde: dias(20)[0], hasta: dias(22)[0], presupuesto: "5,000 MXN" } })));
  es("el nombre solo no dice qué incluye", (await abrir({ ...base, para: "gobierno", empresa: "Ayuntamiento X", datos: { formato: "Que él proponga" } })).$("#detalle").value, "");
  // Una fiesta parte del precio que el sitio ya le enseñó.
  await panel("POST", "ajustes", { tarifas: TARIFAS });
  const fiesta = await abrir({ ...base, para: "fiesta", empresa: "", datos: { zona: "Costa de Oaxaca", formato: "Con banda", moneda: "MXN" } });
  es("en una fiesta dice cuánto cuesta en el sitio y por cuántas horas", [fiesta.$("#contenido").textContent.replaceAll("\u00a0", " ").includes("En el sitio esto cuesta $20,000 MXN, 3 horas y el sonido lo pone quien contrata."), fiesta.$("#detalle").value, fiesta.$("#total").value], [true, "Vicente Diablo con banda, 3 horas.", ""]);
  const enDolares = await abrir({ ...base, para: "fiesta", empresa: "", idioma: "en", datos: { zona: "Costa de Oaxaca", formato: "Con banda", moneda: "USD" } });
  es("y en la moneda que vio", enDolares.$("#contenido").textContent.replaceAll("\u00a0", " ").match(/En el sitio esto cuesta ([^,]*(?:,\d{3})?[^,]*),/)?.[1], `US$${(precioEn(TARIFAS, "costa", "banda", "usd") / 100).toLocaleString("en-US")}`);
  const sinPrecio = await abrir({ ...base, para: "fiesta", empresa: "", datos: { zona: "Otro país", formato: "Con banda" } });
  es("donde no hay precio publicado, no dice nada", sinPrecio.$("#contenido").textContent.includes("En el sitio esto cuesta"), false);
  // Hoy: una solicitud pide cotización; propuesta, solo la de una disquera.
  solicitud(env, { ...base, creado: new Date(Date.now() + 500).toISOString() });
  solicitud(env, { para: "disquera", empresa: "Sello Y", ciudad: "", creado: new Date(Date.now() + 1000).toISOString(), datos: { interes: "Publicar música con él" } });
  const hoy = (await pantalla(env, panel, "#hoy")).$("#b-atencion").textContent;
  const disquera = env.DB.filas("SELECT id FROM propuestas WHERE para = 'disquera'")[0].id;
  es("a una disquera se le contesta, no se le cotiza un día", (await pantalla(env, panel, "#contratos")).$(`#c-${disquera}`).querySelectorAll(".acciones a, .acciones button").map((x) => x.textContent), ["Correo", "Atendida", "Borrar"]);
  es("cada cosa por su nombre", [hoy.includes("Llegó una propuesta de Sello Y."), hoy.includes("Ver la propuesta"), /Festival Z, Centro, pide una cotización\./.test(hoy), (hoy.match(/propuesta/g) || []).length], [true, true, true, 2]);
});

await grupo("pantalla del panel: contratos de varios días", async () => {
  const env = entorno(), panel = await panelDe(env);
  const crear = async (fechas, x = {}) => (await panel("POST", "cotizacion", { ...COTIZACION, fecha: undefined, fechas, correo: "ana@ejemplo.com", telefono: "954 123 4567", ...x })).d.id;
  const a = await crear(dias(0, 1, 2)), fr = await crear(dias(30, 31), { idioma: "fr", nombre: "Marie", moneda: "eur", total: 90000 });
  let p = await pantalla(env, panel, "#contratos");
  const enlaces = (id) => p.$(`#c-${id}`).querySelectorAll(".acciones a"), cuerpo = (x) => new URL(x.atributos.href).searchParams.get("body");
  es("el mensaje dice todos los días", cuerpo(enlaces(a)[0]).startsWith(`Hola, Ana López. Esta es la cotización de Vicente Diablo para el ${diasCortos(dias(0, 1, 2), "es")}.`));
  es("en francés, de vous", [cuerpo(enlaces(fr)[0]).startsWith(`Bonjour Marie. Voici le devis de Vicente Diablo pour le ${diasCortos(dias(30, 31), "fr")}. Vous y trouvez le détail et vous pouvez réserver la date`), /\b(tu|ton|ta|tes|toi)\b/i.test(cuerpo(enlaces(fr)[0]))], [true, false]);
  await p.confirmar(`[data-foco=p-${a}]`);
  es("al anotar que pagó, en plural", /^El .+ quedaron apartados para Ana López\.$/.test(p.texto("#b-lista .resultado")));
  es("la ficha los dice", [p.$(`#c-${a}`).textContent.includes(diasLargos(dias(0, 1, 2), "es")), p.$(`#c-${a}`).querySelector(".como").textContent], [true, "Fechas apartadas, saldo por pagar"]);
  // Cambiarlos desde la ficha.
  const b = await crear(dias(5), { nombre: "Beto" }); await panel("POST", "pagado", { id: b, que: "anticipo" });
  p = await pantalla(env, panel, "#contratos");
  const forma = p.$(`#m-fecha-${a}`).form, lista = () => forma.querySelector(".dias-elegidos").querySelectorAll("li");
  es("un contrato de un día no ofrece más", p.$(`#m-fecha-${b}`).form.querySelector(".dias-elegidos"), null);
  await p.tocar(lista()[1].querySelector("button"));
  p.escribir({ [`m-mas-${a}-de`]: dias(5)[0] }); await p.tocar(`#m-mas-${a}-agregar`);
  es("avisa si el día nuevo es de otro", forma.textContent.includes("ya está apartado por Beto."));
  await p.tocar(forma, "submit");
  es("y no lo deja", /ya no está libre\. Quítalo para seguir\.$/.test(p.texto(`#m-fecha-${a}-falla`)));
  await p.tocar(lista()[1].querySelector("button"));
  p.escribir({ [`m-mas-${a}-de`]: dias(7)[0], [`m-mas-${a}-a`]: dias(8)[0] }); await p.tocar(`#m-mas-${a}-agregar`);
  const aviso = await p.confirmar(forma, "submit");
  es("dice cómo queda, cuántos eran y qué se libera", [/Antes eran 3 días y ahora son 4; el precio no cambia\./.test(aviso), /vuelve a estar libre en el sitio\./.test(aviso), [estadoDe(env, a).fecha, ...extras(env, a)]], [true, true, dias(0, 1, 7, 8)]);
  // El calendario los marca todos y lleva al contrato.
  p = await pantalla(env, panel, "#fechas");
  while (!p.$(`[data-foco=${dias(7)[0]}]`)) await p.tocar("[data-foco=despues]");
  es("en el calendario, cada día es suyo", /apartado por Ana López$/.test(p.$(`[data-foco=${dias(7)[0]}]`).atributos["aria-label"]));
  // Una cotización a la que le vendieron un día: qué decir y cómo seguir.
  const d = await crear(dias(40, 41, 42), { nombre: "Dora" }), e = await crear(dias(41), { nombre: "Eva" }); await panel("POST", "pagado", { id: e, que: "anticipo" });
  p = await pantalla(env, panel, "#hoy");
  const hoy = p.$("#b-atencion");
  es("Hoy dice cuál de sus días", /Uno de los días que cotizaste a Dora ya no está libre\.El .+ ya está apartado por Eva\. Su enlace ya no sirve para pagar\./.test(hoy.textContent));
  es("el mensaje no dice que se ocuparon todos", cuerpo(hoy.querySelectorAll("a").find((x) => x.textContent === "Ofrecerle otra fecha por correo")), "Hola, Dora. Uno de los días que pediste con Vicente Diablo ya no está disponible. ¿Quieres que busquemos otro?");
  p = await pantalla(env, panel, "#contratos");
  await p.tocar(p.$(`#c-${d}`).querySelectorAll("a").find((x) => x.textContent === "hazle una cotización nueva")); await p.ir("#contratos/nueva");
  es("la nueva trae los que siguen libres", [p.$("#fecha").value, p.$(".dias-elegidos").querySelectorAll("li").length, p.$("#nombre").value], [dias(40)[0], 1, "Dora"]);
});

await grupo("pantalla del panel: viaje de una presentación fuera de México y buzón lleno", async () => {
  const env = entorno(), panel = await panelDe(env), hoy = async () => pantalla(env, panel, "#hoy");
  const anunciar = (n, ciudad, x = {}) => panel("POST", "concierto", { fecha: dias(n)[0], lugar: "Musicon", ciudad, antes: 0, despues: 0, ...x });
  await anunciar(0, "Den Haag"); await anunciar(5, "Mazunte"); await anunciar(10, "Utrecht, Países Bajos", { antes: 2, despues: 1 });
  let p = await hoy();
  es("avisa solo de la que está lejos y sin días de viaje", p.$("#b-atencion").textContent.match(/[^.]*no tiene días de viaje/g)?.length, 1);
  await p.tocar(p.$("#b-atencion").querySelectorAll("button").find((b) => b.textContent === "Bloquear esos días"));
  es("los bloquea ahí mismo y deja de avisar", [env.DB.filas("SELECT fecha, motivo FROM bloqueos WHERE fecha IN (?, ?) ORDER BY fecha", ...dias(-1, 1)), /no tiene días de viaje/.test((await hoy()).$("#b-atencion").textContent)], [dias(-1, 1).map((fecha) => ({ fecha, motivo: "Viaje a Den Haag" })), false]);
  // Cuántas caben lo dice _propuesta.js: aquí solo se prueba que se avise cuando ese archivo lo publica.
  const { TOPES, APARTE } = TOPES_BUZON, llenar = (n, para) => { for (let i = 0; i < n; i++) solicitud(env, { para, creado: haceDias(3) }); };
  const buzones = async () => (await panel("GET", "datos")).d.buzones.map(({ aparte, lleno }) => [aparte, lleno]);
  es("con lugar no dice nada", await buzones(), []);
  llenar((TOPES?.total || 150) - 5, "bar");
  es("cerca del tope avisa", await buzones(), TOPES ? [[false, false]] : []);
  llenar(5, "bar"); if (APARTE) llenar(TOPES.total, APARTE[0]);
  es("lleno, cada clase por su lado", await buzones(), TOPES ? [[false, true], [true, true]] : []);
  if (TOPES) es("y Hoy lo dice primero que las solicitudes", /El sitio dejó de recibir solicitudes\.Hay 150 sin atender/.test((await hoy()).$("#b-atencion").textContent));
});

await grupo("página del cliente: lo que se lee antes y después de pagar", async () => {
  const env = entorno(), panel = await panelDe(env);
  const crear = async (x) => (await panel("POST", "cotizacion", { ...COTIZACION, ...x })).d.id;
  // Varios días: el renglón, la lista plegada y los plazos.
  const largos = Array.from({ length: 6 }, (_, i) => queCae(4, i)), a = await crear({ fecha: undefined, fechas: largos });
  let h = await hojaDe(env, a);
  es("dice todos los días y deja ver la lista", [h.texto.includes(diasLargos(largos, "es")), h.hoja.querySelector("details").querySelectorAll("li").length, h.texto.includes("Las fechas todavía no están apartadas."), h.texto.includes("Los plazos se cuentan hasta el primer día.")], [true, 6, true, true]);
  const fue = await h.pagar();
  es("y se paga ahí", fue?.startsWith("https://checkout.stripe.com/"));
  await pagado(env, pagar(fue.split("/").pop()));
  h = await hojaDe(env, a);
  es("pagada", [h.texto.includes("Las fechas están apartadas"), h.enlaces.some(([x, y]) => x.startsWith("Pagar el saldo") && y === `/api/saldo?c=${a}`)], [true, true]);
  // Un solo día: igual que siempre.
  const b = await crear({ fecha: dias(60)[0] });
  h = await hojaDe(env, b);
  es("de un día no habla de varios", [h.hoja.querySelector("details"), /fechas|primer día/.test(h.texto), h.texto.includes("entre 30 y 8 días pierdes el anticipo")], [null, false, true]);
  // Se paga completo: lo que se pierde es todo, no «el anticipo».
  for (const [idioma, dice, no] of [["es", "con 30 días o menos no se devuelve nada", /anticipo/], ["en", "with 30 days or less nothing is refunded", /deposit/], ["nl", "bij 30 dagen of minder krijg je niets terug", /aanbetaling/], ["fr", "à 30 jours ou moins, rien n’est remboursé", /acompte/]]) {
    h = await hojaDe(env, await crear({ fecha: dias(61)[0], porcentaje: 100, idioma }));
    es(`pagada completa, en ${idioma}`, [h.texto.includes(dice), no.test(h.texto)], [true, false]);
  }
  // En francés se habla de vous, en todos los estados.
  const tuteo = /(^|[^\p{L}])(tu|ton|ta|tes|toi|te|t’)(?=[^\p{L}]|\p{L}*’)/iu, frances = [];
  const c = await crear({ fecha: undefined, fechas: dias(70, 71), idioma: "fr", nombre: "Marie", moneda: "eur", total: 90000, fiscal: {} });
  frances.push((await hojaDe(env, c)).texto);
  await panel("POST", "pagado", { id: c, que: "anticipo" }); frances.push((await hojaDe(env, c)).texto);
  await panel("POST", "pagado", { id: c, que: "saldo" }); frances.push((await hojaDe(env, c)).texto);
  await panel("POST", "cancelar", { id: c, quien: "vicente" }); frances.push((await hojaDe(env, c)).texto);
  es("de vous", [frances.map((x) => tuteo.test(x.replace(/Vicente/g, ""))), frances[0].startsWith("Marie, voici le détail"), frances[0].includes("Il nous manque encore votre numéro fiscal, la raison sociale et le code postal de facturation.")], [[false, false, false, false], true, true]);

  // Reserva del sitio en dólares: también el total en pesos, y si ya no se puede pagar, a elegir otro día.
  const r = await reservar(env, { clave: undefined, moneda: "usd", total: 100000, idioma: "en", fecha: dias(80)[0] });
  h = await hojaDe(env, r.d.id);
  es("el total en pesos de hoy", [h.texto.includes("That’s MX$18,000 if you pay in pesos."), (await pedir(env, "GET", `/api/cotizacion?c=${r.d.id}`)).d.total_mxn], [true, 1800000]);
  const enPesos = await reservar(env, { clave: undefined, fecha: dias(81)[0] });
  es("si ya paga en pesos, no", (await pedir(env, "GET", `/api/cotizacion?c=${enPesos.d.id}`)).d.total_mxn, null);
  await panel("POST", "ajustes", { tarifas: con((t) => { t.precios.costa.banda = 2500000; }) });
  h = await hojaDe(env, r.d.id);
  es("cambió el precio: no repite el viejo en pesos y lleva a ver el de hoy", [/pesos/.test(h.texto), h.enlaces[0]], [false, ["See today’s price", "/#contratar"]]);
  await panel("POST", "bloqueo", { desde: dias(81)[0] });
  h = await hojaDe(env, enPesos.d.id);
  es("se ocupó su día: elige otro ahí mismo", [h.texto.includes("Elige otro día en la página."), h.enlaces.map(([x]) => x)], [true, ["Elegir otro día", "Dudas y aclaraciones"]]);
  await panel("POST", "bloqueo", { desde: dias(60)[0] });
  h = await hojaDe(env, b);
  es("la que hizo Vicente sigue llevando a escribir", h.enlaces.map(([x]) => x), ["Dudas y aclaraciones"]);
});

console.error = silencio;
console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
