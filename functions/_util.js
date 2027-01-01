/* Vicente Diablo · utilerías comunes de las funciones: respuestas, lectura segura de JSON, fechas y huellas. */

/** Marca de este sitio en Stripe: la cuenta cobra también para otros negocios. */
export const SITIO = "vicente-diablo";

export function json(datos, estado = 200, extra = {}) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}

/** Error que se responde tal cual: `throw new Falla("datos", 422, { campos })`. */
export class Falla extends Error {
  constructor(codigo, estado = 400, extra = {}) {
    super(codigo);
    this.codigo = codigo;
    this.estado = estado;
    this.extra = extra;
  }
}

/** Envuelve un manejador: las `Falla` salen con su código; lo inesperado, como `servidor` 500 y sin detalles. */
export const manejar = (funcion) => async (contexto) => {
  try {
    return await funcion(contexto);
  } catch (e) {
    if (e instanceof Falla) return json({ error: e.codigo, ...e.extra }, e.estado);
    console.error(e?.message);
    return json({ error: "servidor" }, 500);
  }
};

/** Corta lo que no venga de este mismo sitio y en JSON: así otra página no puede mandar nada a nombre de quien la visita. */
export function exigirMismoSitio(request) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) throw new Falla("origen", 403);
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("Content-Type") || "")) throw new Falla("tipo", 415);
}

/** Sigue trabajando después de responder; si falla, se anota y quien espera no se entera. */
export const enSegundoPlano = (contexto) => (tarea) => contexto.waitUntil(tarea.catch((e) => console.error(e?.message)));

/** Lee el cuerpo sin pasar de `maximo` bytes (no se confía en Content-Length). */
export async function leerTexto(request, maximo) {
  if (Number(request.headers.get("Content-Length")) > maximo) throw new Falla("grande", 413);
  if (!request.body) return "";
  const lector = request.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximo) {
      await lector.cancel().catch(() => {});
      throw new Falla("grande", 413);
    }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { todo.set(p, i); i += p.byteLength; }
  return new TextDecoder().decode(todo);
}

export const esObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** Lee un objeto JSON; null, listas y texto suelto se rechazan. */
export async function leerJSON(request, maximo = 16 * 1024) {
  const cuerpo = await leerTexto(request, maximo);
  let datos;
  try { datos = JSON.parse(cuerpo); } catch { throw new Falla("solicitud", 400); }
  if (!esObjeto(datos)) throw new Falla("solicitud", 400);
  return datos;
}

/** Texto de una línea, sin caracteres de control, recortado a `max` caracteres. */
export function texto(v, max) {
  if (typeof v !== "string") return "";
  return [...v.replace(/[\s\p{Cc}]+/gu, " ").trim()].slice(0, max).join("").trim();
}

/** Texto que conserva los saltos de línea. */
export function parrafo(v, max) {
  if (typeof v !== "string") return "";
  const limpio = v.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]+/gu, " ").replace(/\n{3,}/g, "\n\n").trim();
  return [...limpio].slice(0, max).join("").trim();
}

/** Correo en minúsculas y sin el punto final que a veces agrega el teclado. */
export const limpiarCorreo = (v) => texto(v, 300).toLowerCase().replace(/[.\s]+$/, "");
/** Sin puntos seguidos, al principio ni junto a la arroba. Lo demás lo revisa Stripe. */
export const correoValido = (c) => c.length <= 200 && /^(?!\.|.*(?:\.\.|\.@|@\.))[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(c);
export const horaValida = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** AAAA-MM-DD que existe en el calendario (rechaza 2027-02-30). */
export function fechaReal(f) {
  if (typeof f !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(`${f}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

export function hoyMexico(ahora = new Date()) {
  return new Date(ahora - 216e5).toISOString().slice(0, 10);
}

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** El mismo formateador se usa muchas veces: hacer uno nuevo para cada día se come el tiempo de cómputo de la petición. */
const formateadores = new Map();
export function formatear(local, opciones, fecha) {
  const clave = local + JSON.stringify(opciones);
  if (!formateadores.has(clave)) formateadores.set(clave, new Intl.DateTimeFormat(local, { ...opciones, timeZone: "UTC" }));
  return formateadores.get(clave).format(new Date(`${fecha}T12:00:00Z`));
}

/** «5 de marzo de 2027», en el idioma de la persona. */
export function fechaLarga(fecha, idioma) {
  const local = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" }[idioma] || "es-MX";
  const s = formatear(local, { dateStyle: "long" }, fecha);
  return idioma === "fr" ? s.replace(/^1 /, "1er ") : s;
}

/** Momento UTC en que empieza un día en la Ciudad de México (UTC−6 todo el año desde 2022). */
export const inicioDia = (fecha) => new Date(`${fecha}T00:00:00-06:00`).toISOString();

export const ahoraISO = () => new Date().toISOString();

/** `bytes` aleatorios en base64url: sirve en una dirección sin escaparlo. */
export function aleatorio(bytes) {
  const n = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...n)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Huella SHA-256 en hexadecimal: lo único que se guarda de enlaces y sesiones. */
export async function huella(valor) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
