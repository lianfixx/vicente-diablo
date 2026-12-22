/*
 * Prueba de las funciones del servidor, sin red ni llaves de verdad: node pruebas/servidor.mjs (Node 22.13 o posterior)
 *
 * D1 se imita con node:sqlite y el esquema real de datos/. Stripe se imita en memoria: sesiones, facturas,
 * claves de idempotencia y fallos a pedido. Las solicitudes pasan por el enrutador de abajo, que aplica
 * el _middleware del panel igual que Cloudflare Pages.
 */
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { hoyMexico, sumarDias, fechaReal, texto, parrafo } from "../functions/_util.js";
import { vencimiento } from "../functions/_cotizacion.js";
import { red } from "../functions/_ritmo.js";

const RAIZ = dirname(import.meta.dirname);
const ORIGEN = "https://ejemplo.test";
const LLAVE = { prueba: "rk_" + "test_x", real: "rk_" + "live_x" };
const FIRMA = "whsec_" + "x";

/* ---------- D1 ---------- */
class D1 {
  constructor() {
    this.sql = new DatabaseSync(":memory:");
    for (const f of readdirSync(join(RAIZ, "datos")).filter((n) => n.endsWith(".sql")).sort()) this.sql.exec(readFileSync(join(RAIZ, "datos", f), "utf8"));
    this.falla = null; // (texto SQL) => true para fallar
  }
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
const S = { sesiones: new Map(), facturas: new Map(), claves: new Map(), llamadas: [], n: 0, falla: null };
function reiniciarStripe() { S.sesiones.clear(); S.facturas.clear(); S.claves.clear(); S.llamadas = []; S.falla = null; }
class E extends Error { constructor(estado, mensaje) { super(mensaje); this.estado = estado; } }

function atender(metodo, ruta, p) {
  const metadata = () => Object.fromEntries([...p].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v]));
  let m;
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
  if (ruta === "/v1/invoices" && metodo === "GET") return { data: [...S.facturas.values()].filter((f) => f.customer === p.get("customer")) };
  if (ruta === "/v1/invoices") {
    const f = {
      id: `in_${++S.n}`, status: "draft", customer: p.get("customer"), currency: p.get("currency"), due_date: Number(p.get("due_date")), metadata: metadata(),
      lines: { data: [] }, hosted_invoice_url: null, enviada: 0, impuesto: p.get("automatic_tax[enabled]"), descripcion: p.get("description"),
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
  const responder = (d, estado = 200) => new Response(JSON.stringify(d), { status: estado });
  if (S.falla?.(llamada)) return responder({ error: { message: "Fallo simulado de Stripe" } }, 500);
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

/* ---------- enrutador ---------- */
const modulo = (r) => import(pathToFileURL(join(RAIZ, "functions/api", r)).href);
async function pedir(env, metodo, ruta, { datos, crudo, cabeceras = {}, cookie, origen = ORIGEN, base = ORIGEN, ip = "203.0.113.7" } = {}) {
  const url = new URL(ruta, base);
  const h = new Headers({ "CF-Connecting-IP": ip, ...cabeceras });
  if (metodo !== "GET") { if (origen) h.set("Origin", origen); if (!h.has("Content-Type")) h.set("Content-Type", "application/json"); }
  if (cookie) h.set("Cookie", cookie);
  const cuerpo = crudo ?? (metodo === "GET" ? undefined : JSON.stringify(datos ?? {}));
  const request = new Request(url, { method: metodo, headers: h, body: cuerpo });
  const nombre = url.pathname.replace("/api/", "");
  const manejador = (await modulo(`${nombre}.js`))[`onRequest${metodo[0]}${metodo.slice(1).toLowerCase()}`];
  const contexto = { request, env, data: {}, next: () => manejador(contexto) };
  const r = nombre.startsWith("panel/") ? await (await modulo("panel/_middleware.js")).onRequest(contexto) : await manejador(contexto);
  return { estado: r.status, d: await r.json(), cookie: r.headers.get("Set-Cookie"), cache: r.headers.get("Cache-Control") };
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
const COTIZACION = { nombre: "Ana López", fecha: FECHA, hora: "20:00", lugar: "Mazunte, Oaxaca", detalle: "Dos horas\ncon guitarra", moneda: "mxn", total: 1000001 };
const estadoDe = (env, id) => env.DB.filas("SELECT * FROM cotizaciones WHERE id = ?", id)[0];
/** Acepta y abre la página de pago; devuelve la sesión imitada. */
async function abrirPago(env, c, ip) {
  const r = await pedir(env, "POST", "/api/cotizacion", { datos: { c, correo: "Ana@Ejemplo.com", acepto: true }, ip });
  if (r.estado !== 200) throw new Error(`No abrió el pago: ${r.estado} ${JSON.stringify(r.d)}`);
  return S.sesiones.get(r.d.url.split("/").pop());
}
const silencio = console.error;
console.error = () => {}; // los fallos simulados se anotan a propósito

await grupo("utilerías: fechas reales, textos, vencimiento y red", async () => {
  es("fecha imposible", ["2027-02-30", "2027-13-01", "2027-02-29", "27-01-01", null, 5].map(fechaReal), Array(6).fill(false));
  es("fecha real", [fechaReal("2028-02-29"), fechaReal("2027-12-31")], [true, true]);
  es("texto limpia", texto("  a\u0000\n b  ", 10), "a b");
  es("texto no parte emojis", texto("🎸🎸🎸", 2), "🎸🎸");
  es("párrafo conserva saltos", parrafo("a\r\nb\u0007c\n\n\n\nd", 50), "a\nb c\n\nd");
  es("zona de México", hoyMexico(new Date("2027-01-01T05:30:00Z")), "2026-12-31");
  es("vence 7 días antes", vencimiento("2027-03-20", "2027-01-01"), "2027-03-13");
  es("vence al menos mañana", vencimiento("2027-01-05", "2027-01-01"), "2027-01-02");
  es("IPv6 por bloque", red("2001:db8:0:1::5") === red("2001:0db8:0000:0001:ffff::9"));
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
  es("sin base: valores por omisión y cerrado", [e.estado, e.d.abierto, e.d.propina.usd.sugeridos, e.d.ocupadas], [200, false, [500, 1000, 2000], []]);
  es("sin base: propina cerrada", (await propina(env)).estado, 503);
  es("sin caché", e.cache, "no-store");
});

await grupo("propina: parámetros e importes", async () => {
  const env = entorno();
  const p = (datos, extra) => pedir(env, "POST", "/api/propina", { datos, ...extra });
  const r = await p({ importe: 700, moneda: "usd", idioma: "en" });
  es("abre el pago", [r.estado, r.d.url.startsWith("https://checkout.stripe.com/")], [200, true]);
  const { p: q, version } = S.llamadas.at(-1);
  es("versión de la API", version, "2026-11-18.endive");
  es("parámetros", ["mode", "submit_type", "locale", "allowed_payment_method_types[0]", "adaptive_pricing[enabled]", "integration_identifier", "metadata[sitio]", "metadata[tipo]",
    "payment_intent_data[metadata][sitio]", "payment_intent_data[statement_descriptor_suffix]", "line_items[0][price_data][tax_behavior]", "automatic_tax[enabled]"].map((k) => q.get(k)),
  ["payment", "pay", "en", "card", "false", "vicente-diablo-propina", "vicente-diablo", "propina", "vicente-diablo", "VICENTE", "inclusive", null]);
  es("direcciones", [q.get("success_url"), q.get("cancel_url")], [`${ORIGEN}/gracias/?sesion={CHECKOUT_SESSION_ID}`, `${ORIGEN}/?importe=700&moneda=usd#donar`]);
  es("aviso en dólares", [/Sistemas Digitales/, /Mexican bank/].map((x) => x.test(q.get("custom_text[submit][message]"))), [true, true]);
  await p({ importe: 6000, moneda: "mxn", idioma: "xx" });
  es("aviso en pesos, en español", S.llamadas.at(-1).p.get("custom_text[submit][message]"), "En tu estado de cuenta el cargo aparece como «Sistemas Digitales».");
  for (const datos of [{ importe: 299, moneda: "usd" }, { importe: 50001, moneda: "usd" }, { importe: 5999, moneda: "mxn" }, { importe: 1000.5, moneda: "usd" },
    { importe: "1000", moneda: "usd" }, { importe: 1000, moneda: "eur" }, { importe: 1000, moneda: "constructor" }, { importe: null, moneda: "usd" }]) {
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
  for (const [ruta, datos] of [["/api/mensaje", { sesion: "x" }], ["/api/cotizacion", { c: "x" }], ["/api/panel/entrar", { token: "x" }]]) {
    const r = [];
    for (let i = 0; i < 11; i++) r.push((await pedir(env, "POST", ruta, { datos })).estado);
    es(`${ruta}: la 11 no pasa`, [r.slice(0, 10).includes(429), r[10]], [false, 429]);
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
  const [s3, s4] = await Promise.all([abrirPago(env, id, "192.0.2.3"), abrirPago(env, id, "192.0.2.4")]);
  es("dos pestañas a la vez: solo queda una página de pago", [s3.id === s4.id, [...S.sesiones.values()].filter((s) => s.status === "open").length], [true, 1]);

  pagar(s3.id);
  es("pagada pero sin webhook: no se paga otra vez", (await post({})).d, { error: "estado" });
  es("webhook", (await pagado(env, s3)).estado, 200);
  const c = estadoDe(env, id);
  const f = S.facturas.get(c.factura);
  es("apartada", [c.estado, c.pago, c.factura_vence, c.correo], ["apartada", `pi_${s3.id}`, sumarDias(FECHA, -7), "ana@ejemplo.com"]);
  es("factura enviada", [f.status, f.enviada, f.lines.data, f.metadata.sitio, f.impuesto, c.factura_url], ["open", 1, [{ amount: 500000 }], "vicente-diablo", "true", f.hosted_invoice_url]);
  es("vence al final del día en México", new Date(f.due_date * 1000).toISOString(), `${sumarDias(FECHA, -6)}T05:59:00.000Z`);
  es("fecha ocupada en la portada", (await pedir(env, "GET", "/api/estado")).d.ocupadas, [FECHA]);
  es("gracias del anticipo", (await pedir(env, "GET", `/api/gracias?sesion=${s3.id}`)).d, { tipo: "anticipo", pagado: true, importe: 500001, moneda: "mxn", mensaje: false, cotizacion: id, fecha: FECHA });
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
});

await grupo("cotización de contado, en dólares y a la fecha límite", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const { d } = await panel("POST", "cotizacion", { ...COTIZACION, moneda: "usd", total: 60000, porcentaje: 100, idioma: "fr" });
  es("sin saldo no hay vencimiento", (await pedir(env, "GET", `/api/cotizacion?c=${d.id}`)).d.vence, null);
  const s = await abrirPago(env, d.id);
  es("avisa de las tarjetas mexicanas en francés", /banque mexicaine/.test(S.llamadas.at(-1).p.get("custom_text[submit][message]")));
  es("sin impuesto automático", S.llamadas.at(-1).p.get("automatic_tax[enabled]"), null);
  await pagado(env, pagar(s.id));
  const c = estadoDe(env, d.id);
  es("liquidada sin factura", [c.estado, c.factura, S.facturas.size, Boolean(c.saldo_pagado)], ["liquidada", null, 0, true]);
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
  await panel("POST", "bloqueo", { desde: otra, motivo: "" });
  await pagado(env, pagar(sd.id));
  es("bloqueada durante el pago: conflicto", estadoDe(env, d).estado, "conflicto");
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
  es("cookie", panel.entrada.cookie.replace(/=[\w-]{43};/, "=T;"), "__Host-vd=T; Path=/; Max-Age=15552000; HttpOnly; Secure; SameSite=Strict");
  es("en D1 solo está la huella", JSON.stringify(env.DB.filas("SELECT * FROM dispositivos")).includes(panel.cookie.split("=")[1]), false);
  const usar = (token, extra) => pedir(env, "POST", "/api/panel/entrar", { datos: { token }, ip: "192.0.2.50", ...extra });
  es("usado dos veces", [(await usar(panel.token)).estado, (await usar(panel.token)).d], [401, { error: "enlace" }]);
  const { url } = (await panel("POST", "acceso", { nombre: "Emi" })).d;
  const token = url.split("#")[1];
  es("enlace nuevo", [url.startsWith(`${ORIGEN}/panel/#`), token.length], [true, 43]);
  const dos = await Promise.all([usar(token), usar(token)]);
  es("dos usos a la vez: entra uno", dos.map((r) => r.estado).sort(), [200, 401]);
  es("dos dispositivos", env.DB.filas("SELECT nombre FROM dispositivos ORDER BY nombre").map((d) => d.nombre), ["Emi", "Teléfono de Vicente"]);
  const vencido = (await panel("POST", "acceso", { nombre: "Tarde" })).d.url.split("#")[1];
  env.DB.filas("UPDATE accesos SET vence = '2020-01-01T00:00:00.000Z'");
  es("enlace vencido", (await usar(vencido)).estado, 401);
  es("token que no es texto", (await usar({ a: 1 })).estado, 401);
  const local = await usar((await panel("POST", "acceso", { nombre: "Local" })).d.url.split("#")[1], { base: "http://127.0.0.1:8791", origen: "http://127.0.0.1:8791", ip: "192.0.2.51" });
  es("en pruebas locales", local.cookie.startsWith("vd=") && !local.cookie.includes("Secure"));

  for (const [m, r] of [["GET", "datos"], ["POST", "cobros"], ["POST", "cotizacion"], ["POST", "cancelar"], ["POST", "bloqueo"], ["DELETE", "bloqueo"], ["POST", "concierto"], ["DELETE", "concierto"],
    ["POST", "ajustes"], ["POST", "acceso"], ["DELETE", "dispositivo"], ["POST", "cuestionario"], ["POST", "salir"]]) {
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
  poner(181);
  es("180 días sin usarse: fuera", [(await panel("GET", "datos")).estado, visto()], [401, undefined]);
});

await grupo("panel: datos, bloqueos, conciertos, ajustes, dispositivos y cuestionario", async () => {
  const env = entorno();
  const panel = await panelDe(env);
  const datos = async () => (await panel("GET", "datos")).d;
  const hoy = hoyMexico();
  const alta = (id, creado, importe, moneda) => env.DB.filas("INSERT INTO propinas (id, creado, importe, moneda) VALUES (?, ?, ?, ?)", id, creado, importe, moneda);
  alta("a", new Date().toISOString(), 500, "usd"); alta("b", new Date().toISOString(), 10000, "mxn"); alta("c", "2024-01-01T00:00:00.000Z", 700, "usd");
  let d = await datos();
  es("sumas", d.propinas.total, { usd: 1200, mxn: 10000 });
  es("hoy y mes", [d.propinas.hoy, d.propinas.mes, d.propinas.cuantas, d.propinas.lista.length], [{ usd: 500, mxn: 10000 }, { usd: 500, mxn: 10000 }, 3, 3]);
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

  es("ajustes", (await panel("POST", "ajustes", { correo: "Hola@Vicente.mx", propina: { usd: [300, 600, 900] } })).estado, 200);
  const e = (await pedir(env, "GET", "/api/estado")).d;
  es("se ven en la portada", [e.correo, e.propina.usd, e.propina.mxn.sugeridos], ["hola@vicente.mx", { sugeridos: [300, 600, 900], minimo: 300, maximo: 50000 }, [10000, 20000, 40000]]);
  for (const x of [{}, { correo: "x" }, { correo: 5 }, { propina: { usd: [1, 2, 3] } }, { propina: { usd: [900, 600, 700] } }, { propina: { eur: [500, 600, 700] } }, { propina: [] }]) {
    es(`ajuste malo ${JSON.stringify(x)}`, (await panel("POST", "ajustes", x)).estado, 422);
  }
  es("quitar el correo", [(await panel("POST", "ajustes", { correo: "" })).estado, (await datos()).ajustes.correo], [200, ""]);

  const q1 = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
  const q2 = (await panel("POST", "cuestionario", {})).d.url.split("#")[1];
  const cues = (metodo, t, extra) => pedir(env, metodo, "/api/cuestionario", { cabeceras: { Authorization: `Bearer ${t}` }, ...extra });
  es("el enlace anterior deja de servir", [(await cues("GET", q1)).estado, (await cues("GET", q2)).d, (await pedir(env, "GET", "/api/cuestionario")).estado], [401, { respuestas: {}, terminado: false }, 401]);
  await cues("PUT", q2, { datos: { respuestas: { p1: "Sí" }, terminado: true } });
  es("guardado", (await cues("GET", q2)).d, { respuestas: { p1: "Sí" }, terminado: true });
  es("límite de 60 KB", [(await cues("PUT", q2, { datos: { respuestas: { a: "x".repeat(59000) } } })).estado, (await cues("PUT", q2, { datos: { respuestas: { a: "x".repeat(62000) } } })).estado], [200, 413]);
  es("respuestas que no son objeto", (await cues("PUT", q2, { datos: { respuestas: [1] } })).estado, 422);
  es("en el panel", Object.keys((await datos()).cuestionario), ["respuestas", "actualizado", "terminado"]);

  const otro = await panelDe(env, "Otro");
  const ido = (await datos()).dispositivos.find((x) => x.nombre === "Otro").id;
  await panel("DELETE", "dispositivo", { id: ido });
  es("dispositivo fuera", (await otro("GET", "datos")).estado, 401);
  const salida = await panel("POST", "salir");
  es("salir", [salida.estado, salida.cookie.includes("Max-Age=0"), (await panel("GET", "datos")).estado], [200, true, 401]);
});

await grupo("encender cobros con llave real", async () => {
  const env = entorno({ STRIPE_SECRET_KEY: LLAVE.real });
  const panel = await panelDe(env);
  const abierto = async () => (await pedir(env, "GET", "/api/estado")).d.abierto;
  S.falla = () => true;
  es("si Stripe la rechaza, no enciende", [(await panel("POST", "cobros", { activo: true })).d, await abierto()], [{ error: "stripe", detalle: "Fallo simulado de Stripe" }, false]);
  S.falla = null;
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
