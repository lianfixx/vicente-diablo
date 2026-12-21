/*
 * Vicente Diablo · cliente mínimo de la API de Stripe para Cloudflare Workers (sin dependencias).
 *
 * Variables de entorno (Cloudflare Pages → Settings → Variables and secrets):
 *   STRIPE_SECRET_KEY      secreto · llave restringida (rk_…) o secreta (sk_…)
 *   STRIPE_WEBHOOK_SECRET  secreto · firma del webhook (whsec_…)
 *
 * Cobra la cuenta dueña de la llave: la de Emi («SISTEMAS DIGITALES»), decisión del 01/12/2026.
 * STRIPE_CUENTA_VICENTE es opcional y hoy no se usa: con una acct_… cobraría en una cuenta
 * conectada de Vicente y se aplicaría la comisión del catálogo.
 */
export const VERSION_API = "2026-11-18.endive";

function aplanar(objeto, prefijo = "", salida = new URLSearchParams()) {
  for (const [clave, valor] of Object.entries(objeto)) {
    if (valor === undefined || valor === null) continue;
    const nombre = prefijo ? `${prefijo}[${clave}]` : clave;
    if (Array.isArray(valor)) {
      valor.forEach((v, i) => (typeof v === "object" ? aplanar(v, `${nombre}[${i}]`, salida) : salida.append(`${nombre}[${i}]`, String(v))));
    } else if (typeof valor === "object") {
      aplanar(valor, nombre, salida);
    } else {
      salida.append(nombre, String(valor));
    }
  }
  return salida;
}

export class ErrorStripe extends Error {
  constructor(respuesta, estado) {
    super(respuesta?.error?.message || `Stripe respondió ${estado}`);
    this.estado = estado;
    this.codigo = respuesta?.error?.code;
  }
}

/** Llama a la API v1 de Stripe. `cuenta` agrega Stripe-Account (cobros directos en la cuenta conectada). */
export async function stripe(env, metodo, ruta, parametros = {}, { cuenta, idempotencia } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw new ErrorStripe({ error: { message: "Falta STRIPE_SECRET_KEY" } }, 500);
  const cabeceras = {
    Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
    "Stripe-Version": VERSION_API,
  };
  if (cuenta) cabeceras["Stripe-Account"] = cuenta;
  if (idempotencia) cabeceras["Idempotency-Key"] = idempotencia;
  let url = `https://api.stripe.com${ruta}`;
  let cuerpo;
  if (metodo === "GET") {
    const q = aplanar(parametros).toString();
    if (q) url += `?${q}`;
  } else {
    cabeceras["Content-Type"] = "application/x-www-form-urlencoded";
    cuerpo = aplanar(parametros).toString();
  }
  const r = await fetch(url, { method: metodo, headers: cabeceras, body: cuerpo });
  const datos = await r.json();
  if (!r.ok) throw new ErrorStripe(datos, r.status);
  return datos;
}

export const cuentaVicente = (env) => env.STRIPE_CUENTA_VICENTE || undefined;

/** Verifica la firma de un webhook de Stripe (esquema v1, tolerancia de 5 minutos). */
export async function verificarFirma(cuerpo, cabecera, secreto, ahora = Date.now()) {
  if (!cabecera || !secreto) return false;
  const partes = Object.fromEntries(
    cabecera.split(",").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]),
  );
  const firmas = cabecera.split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  const tiempo = Number(partes.t);
  if (!tiempo || !firmas.length || Math.abs(ahora / 1000 - tiempo) > 300) return false;
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`${tiempo}.${cuerpo}`));
  const esperada = [...new Uint8Array(firma)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return firmas.some((f) => f.length === esperada.length && iguales(f, esperada));
}

function iguales(a, b) {
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferencia === 0;
}

export function json(datos, estado = 200, extra = {}) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

/** 8 letras aleatorias para `integration_identifier`. */
export function sufijo() {
  const letras = "abcdefghijklmnopqrstuvwxyz";
  return [...crypto.getRandomValues(new Uint8Array(8))].map((n) => letras[n % 26]).join("");
}
