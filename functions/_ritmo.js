/*
 * Vicente Diablo · freno de abusos: cuenta solicitudes por ventana de 10 minutos.
 *
 * No se guarda la IP, solo una huella que cambia cada día y lleva un secreto derivado de las llaves:
 * sin él no se puede volver a la dirección. Un bar entero comparte red, por eso la propina y su mensaje son generosos.
 * Con 6 reservas por ventana, una sola red no alcanza a llenar el tope de todo el sitio (`PAGINAS`, en 40 minutos).
 */
import { Falla, hoyMexico, huella } from "./_util.js";

const VENTANA = 600_000;
const LIMITES = { propina: 60, gracias: 240, mensaje: 60, entrar: 10, cotizacion: 10, reserva: 6, saldo: 60 };

/* Sin llaves configuradas (desarrollo) basta un valor al azar por proceso. */
let respaldo;
const secreto = (env) => env.STRIPE_WEBHOOK_SECRET || env.STRIPE_SECRET_KEY || (respaldo ||= crypto.randomUUID());

/** En IPv6 cada casa tiene un bloque /64: se cuenta el bloque, no la dirección. */
export function red(ip) {
  if (!ip.includes(":")) return ip;
  const [antes, despues] = ip.toLowerCase().split("::");
  const a = antes ? antes.split(":") : [];
  const b = despues ? despues.split(":") : [];
  const grupos = despues === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/** Cuenta esta solicitud y corta con 429 al pasar del límite. */
export async function ritmo(request, env, tipo) {
  const ip = red(request.headers.get("CF-Connecting-IP") || "local");
  const clave = `${tipo}:${await huella(`${hoyMexico()}|${ip}|${await huella(`ritmo|${secreto(env)}`)}`)}`;
  const ventana = Math.floor(Date.now() / VENTANA);
  const fila = await env.DB.prepare(
    "INSERT INTO ritmo (clave, ventana, n) VALUES (?, ?, 1) ON CONFLICT (clave, ventana) DO UPDATE SET n = n + 1 RETURNING n",
  ).bind(clave, ventana).first();
  if (fila.n === 1) await env.DB.prepare("DELETE FROM ritmo WHERE ventana < ?").bind(ventana - 1).run();
  if (fila.n > LIMITES[tipo]) throw new Falla("ritmo", 429);
}
