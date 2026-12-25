/*
 * Vicente Diablo · cliente mínimo de la API de Stripe para Cloudflare Workers (sin dependencias).
 *
 * Variables de entorno (Cloudflare Pages → Settings → Variables and secrets):
 *   STRIPE_SECRET_KEY      secreto · llave restringida (rk_…) o secreta (sk_…)
 *   STRIPE_WEBHOOK_SECRET  secreto · firma del webhook (whsec_…)
 *   STRIPE_TAX             «si» calcula impuestos con Stripe Tax; sin ella no se calculan. El total no cambia.
 *
 * Cobra la cuenta dueña de la llave: la de Emi, «Sistemas Digitales». Esa cuenta tiene otros negocios:
 * todo lo que se crea aquí lleva `metadata.sitio` y se exige al leerlo.
 */
import { SITIO, Falla } from "./_util.js";

export const VERSION_API = "2026-11-18.endive";

function aplanar(objeto, prefijo = "", salida = new URLSearchParams()) {
  for (const [clave, valor] of Object.entries(objeto)) {
    if (valor === undefined || valor === null) continue;
    const nombre = prefijo ? `${prefijo}[${clave}]` : clave;
    if (typeof valor === "object") aplanar(valor, nombre, salida); // las listas salen como nombre[0], nombre[1]…
    else salida.append(nombre, String(valor));
  }
  return salida;
}

export class ErrorStripe extends Error {
  constructor(respuesta, estado) {
    super(respuesta?.error?.message || `Stripe respondió ${estado}`);
    this.estado = estado;
    this.codigo = respuesta?.error?.code;
    this.campo = respuesta?.error?.param;
  }
}

/** Llama a la API v1 de Stripe. Todo fallo, también el de red, sale como `ErrorStripe`. */
export async function stripe(env, metodo, ruta, parametros = {}, { idempotencia } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw new ErrorStripe({ error: { message: "Falta la llave de Stripe." } }, 0);
  const cabeceras = { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Stripe-Version": VERSION_API };
  if (idempotencia) cabeceras["Idempotency-Key"] = idempotencia;
  let url = `https://api.stripe.com${ruta}`;
  let cuerpo;
  const campos = aplanar(parametros).toString();
  if (metodo === "GET") {
    if (campos) url += `?${campos}`;
  } else {
    cabeceras["Content-Type"] = "application/x-www-form-urlencoded";
    cuerpo = campos;
  }
  let r;
  let datos;
  try {
    r = await fetch(url, { method: metodo, headers: cabeceras, body: cuerpo, signal: AbortSignal.timeout(20_000) });
    datos = await r.json();
  } catch {
    throw new ErrorStripe({ error: { message: "No hubo respuesta de Stripe." } }, r?.status || 0);
  }
  if (!r.ok) throw new ErrorStripe(datos, r.status);
  return datos;
}

export const esDelSitio = (objeto) => objeto?.metadata?.sitio === SITIO;
/** Id de un campo que Stripe puede devolver como texto o como objeto expandido. */
export const idDe = (v) => (typeof v === "string" ? v : v?.id) || null;

/** Lee una sesión de Checkout de este sitio; las de otros negocios de la cuenta responden 404. */
export async function leerSesion(env, id) {
  if (typeof id !== "string" || !/^cs_(test|live)_[A-Za-z0-9]{8,240}$/.test(id)) throw new Falla("no_encontrada", 404);
  let sesion;
  try {
    sesion = await stripe(env, "GET", `/v1/checkout/sessions/${id}`);
  } catch (e) {
    if (e.estado === 404) throw new Falla("no_encontrada", 404);
    throw new Falla("pago", 502);
  }
  if (!esDelSitio(sesion)) throw new Falla("no_encontrada", 404);
  return sesion;
}

/* ---------- lo que se muestra en la página de pago ---------- */

const LOCALES = { es: "es-419", en: "en", nl: "nl", fr: "fr" };
export const idiomaValido = (i) => (typeof i === "string" && Object.hasOwn(LOCALES, i) ? i : "es");
/** El idioma como lo escribe Stripe; en español, el de América Latina: con el de España los importes salen «9.000,00». */
export const idiomaDeStripe = (i) => LOCALES[idiomaValido(i)];

/**
 * `cargo`: Stripe puede recortar el nombre en el estado de cuenta, así que no se promete completo.
 * `fuera`: propina en dólares o euros. `otra`: contratación en dólares o euros.
 */
export const AVISO = {
  es: {
    cargo: "En tu estado de cuenta aparece Sistemas Digitales, a veces abreviado.",
    fuera: "Si tu tarjeta es de un banco mexicano, regresa y elige pesos: no se le puede cobrar en otra moneda.",
    otra: "Si tu tarjeta es de un banco mexicano, el pago tiene que ser en pesos. Reserva de nuevo en pesos o pídelo por WhatsApp.",
  },
  en: {
    cargo: "Your statement will show Sistemas Digitales, sometimes shortened.",
    fuera: "If your card was issued by a Mexican bank, go back and choose pesos: it can’t be charged in another currency.",
    otra: "If your card was issued by a Mexican bank, you have to pay in pesos. Book again in pesos or ask on WhatsApp.",
  },
  nl: {
    cargo: "Op je afschrift staat Sistemas Digitales, soms afgekort.",
    fuera: "Is je kaart van een Mexicaanse bank? Ga dan terug en kies peso’s: in een andere munt afschrijven kan niet.",
    otra: "Is je kaart van een Mexicaanse bank? Dan moet je in peso’s betalen. Boek opnieuw in peso’s of vraag het via WhatsApp.",
  },
  fr: {
    cargo: "Ton relevé indique Sistemas Digitales, parfois en abrégé.",
    fuera: "Si ta carte vient d’une banque mexicaine, reviens en arrière et choisis les pesos : elle ne peut pas être débitée dans une autre monnaie.",
    otra: "Si ta carte vient d’une banque mexicaine, le paiement doit se faire en pesos. Refais ta réservation en pesos ou demande sur WhatsApp.",
  },
};

/** Texto junto al botón de pagar: quién cobra y, fuera de pesos, qué hacer con una tarjeta mexicana. */
export function avisoDePago(idioma, moneda, tipo) {
  const t = AVISO[idioma];
  if (moneda === "mxn") return t.cargo;
  return `${t.cargo} ${tipo === "propina" ? t.fuera : t.otra}`;
}

/**
 * Parámetros comunes de toda página de pago de este sitio. Solo tarjeta (incluye Apple Pay y Google Pay),
 * sin convertir la moneda: el importe que se ve es el que se eligió. Sin Link, para que Stripe no pida
 * guardar los datos ni el celular.
 */
export function paginaDePago({ tipo, idioma, moneda, importe, nombre, descripcion, codigoFiscal, exito, regreso, metadata, resumen }) {
  const marcas = { sitio: SITIO, tipo, ...metadata };
  return {
    mode: "payment",
    submit_type: "pay",
    locale: LOCALES[idioma],
    allowed_payment_method_types: ["card"],
    wallet_options: { link: { display: "never" } },
    adaptive_pricing: { enabled: false },
    integration_identifier: `${SITIO}-${tipo}`,
    branding_settings: { display_name: "Vicente Diablo" },
    custom_text: { submit: { message: avisoDePago(idioma, moneda, tipo) } },
    success_url: exito,
    cancel_url: regreso,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: moneda,
        unit_amount: importe,
        tax_behavior: "inclusive",
        product_data: { name: nombre, description: descripcion || undefined, tax_code: codigoFiscal },
      },
    }],
    payment_intent_data: { description: resumen, statement_descriptor_suffix: "VICENTE", metadata: marcas },
    metadata: marcas,
  };
}

/* ---------- firma del webhook ---------- */

/** Verifica la firma de un webhook de Stripe (esquema v1, tolerancia de 5 minutos). */
export async function verificarFirma(cuerpo, cabecera, secreto, ahora = Date.now()) {
  if (!cabecera || !secreto) return false;
  const partes = cabecera.split(",").map((p) => p.trim());
  const tiempo = Number(partes.find((p) => p.startsWith("t="))?.slice(2));
  const firmas = partes.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!tiempo || !firmas.length || Math.abs(ahora / 1000 - tiempo) > 300) return false;
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`${tiempo}.${cuerpo}`));
  const esperada = [...new Uint8Array(firma)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return firmas.some((f) => iguales(f, esperada));
}

function iguales(a, b) {
  if (a.length !== b.length) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferencia === 0;
}
