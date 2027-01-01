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

/**
 * El mismo entorno, con un máximo de llamadas a Stripe. Cloudflare permite 50 por solicitud, sumando lo que se hace en
 * segundo plano: quien revisa muchas cosas a la vez se queda corto antes de quitarle el lugar a lo demás.
 */
export const conTope = (env, llamadas) => Object.create(env, { tope: { value: { quedan: llamadas } } });

/** Llama a la API v1 de Stripe. Todo fallo, también el de red, sale como `ErrorStripe`. */
export async function stripe(env, metodo, ruta, parametros = {}, { idempotencia } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw new ErrorStripe({ error: { message: "Falta la llave de Stripe." } }, 0);
  if (env.tope && --env.tope.quedan < 0) throw new ErrorStripe({ error: { message: "Se llegó al tope de llamadas a Stripe de esta solicitud." } }, 0);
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

/** Cómo sale el cobro en el estado de cuenta. En tarjeta Stripe lo arma con el prefijo de la cuenta, SISDIG, y la terminación. */
export const EN_ESTADO_DE_CUENTA = { completo: "SISDIG VICENTE DIABLO", terminacion: "VICENTE DIABLO" };
/**
 * `cargo`: quién cobra y con qué nombre aparece el cobro, para que nadie lo reclame por no reconocerlo.
 * `fuera`: propina en dólares o euros. `otra`: contratación en dólares o euros.
 */
export const AVISO = {
  es: {
    cargo: "Cobra Sistemas Digitales por encargo de Vicente. En tu estado de cuenta aparece como SISDIG VICENTE DIABLO.",
    fuera: "Si tu tarjeta es de un banco mexicano, regresa y elige pesos, porque no se le puede cobrar en otra moneda.",
    otra: "Si tu tarjeta es de un banco mexicano, el pago tiene que ser en pesos. Reserva de nuevo en pesos o pídelo en Dudas y aclaraciones.",
  },
  en: {
    cargo: "Sistemas Digitales collects the payment on Vicente’s behalf. Your statement will show SISDIG VICENTE DIABLO.",
    fuera: "If your card was issued by a Mexican bank, go back and choose pesos. It can’t be charged in another currency.",
    otra: "If your card was issued by a Mexican bank, you have to pay in pesos. Book again in pesos or ask under Questions and help.",
  },
  nl: {
    cargo: "Sistemas Digitales int de betaling namens Vicente. Op je afschrift staat SISDIG VICENTE DIABLO.",
    fuera: "Is je kaart van een Mexicaanse bank? Ga dan terug en kies peso’s, want in een andere valuta afschrijven kan niet.",
    otra: "Is je kaart van een Mexicaanse bank? Dan moet je in peso’s betalen. Boek opnieuw in peso’s of vraag het via Vragen en hulp.",
  },
  fr: {
    cargo: "Sistemas Digitales encaisse le paiement pour le compte de Vicente. Le relevé indiquera SISDIG VICENTE DIABLO.",
    fuera: "Si ta carte vient d’une banque mexicaine, reviens en arrière et choisis les pesos. Elle ne peut pas être débitée dans une autre devise.",
    otra: "Si votre carte vient d’une banque mexicaine, le paiement doit se faire en pesos. Refaites la réservation en pesos ou écrivez-nous dans Questions et aide.",
  },
};

/** Texto junto al botón de pagar: cómo aparece el cobro y, fuera de pesos, qué hacer con una tarjeta mexicana. */
export function avisoDePago(idioma, moneda, tipo) {
  const t = AVISO[idioma];
  if (moneda === "mxn") return t.cargo;
  return `${t.cargo} ${tipo === "propina" ? t.fuera : t.otra}`;
}

/** La página de Stripe con la cara del sitio. El icono va por dirección, y Stripe solo la abre si es https (en pruebas locales no). */
const marca = (origen) => ({
  display_name: "Vicente Diablo",
  button_color: "#CC0033",
  background_color: "#FFFFFF",
  border_style: "rounded",
  icon: origen.startsWith("https://") ? { type: "url", url: `${origen}/apple-touch-icon.png` } : undefined,
});

/**
 * Parámetros comunes de toda página de pago de este sitio. Solo tarjeta (incluye Apple Pay y Google Pay),
 * sin convertir la moneda: el importe que se ve es el que se eligió. Sin Link, para que Stripe no pida
 * guardar los datos ni el celular.
 */
export function paginaDePago({ origen, tipo, idioma, moneda, importe, nombre, descripcion, codigoFiscal, exito, regreso, metadata, resumen }) {
  const marcas = { sitio: SITIO, tipo, ...metadata };
  return {
    mode: "payment",
    submit_type: "pay",
    locale: LOCALES[idioma],
    allowed_payment_method_types: ["card"],
    wallet_options: { link: { display: "never" } },
    adaptive_pricing: { enabled: false },
    integration_identifier: `${SITIO}-${tipo}`,
    branding_settings: marca(origen),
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
    payment_intent_data: { description: resumen, statement_descriptor_suffix: EN_ESTADO_DE_CUENTA.terminacion, metadata: marcas },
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
