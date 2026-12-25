/*
 * Vicente Diablo · candado de cobros y ajustes del panel.
 *
 * Con llave de prueba todo está abierto. Con llave real nada se cobra hasta que en el panel se
 * enciende «Cobros en línea» (ajuste `cobros` = `si`). Sin llave, o si la base no responde, cerrado.
 */
import { Falla, esObjeto } from "./_util.js";

/** Importes de la propina, en centavos. */
export const PROPINA = {
  mxn: { sugeridos: [10000, 20000, 50000, 100000], minimo: 6000, maximo: 1000000 },
  usd: { sugeridos: [500, 1000, 2000, 5000], minimo: 300, maximo: 50000 },
  eur: { sugeridos: [500, 1000, 2000, 5000], minimo: 300, maximo: 50000 },
};

export function modo(env) {
  const llave = env.STRIPE_SECRET_KEY || "";
  if (/^(sk|rk)_test_/.test(llave)) return "prueba";
  if (/^(sk|rk)_live_/.test(llave)) return "real";
  return "sin_llave";
}

export async function leerAjustes(env) {
  const { results } = await env.DB.prepare("SELECT clave, valor FROM ajustes").all();
  return Object.fromEntries(results.map((a) => [a.clave, a.valor]));
}

export const guardarAjuste = (env, clave, valor) =>
  env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(clave, valor);

export const estaAbierto = (env, ajustes) => modo(env) === "prueba" || (modo(env) === "real" && ajustes.cobros === "si");

/** Corta con 503 si no se puede cobrar; si se puede, devuelve los ajustes. */
export async function exigirAbierto(env) {
  let ajustes = {};
  let hayBase = true;
  try { ajustes = await leerAjustes(env); } catch { hayBase = false; }
  if (!hayBase || !estaAbierto(env, ajustes)) throw new Falla("cerrado", 503);
  return ajustes;
}

/** Cuatro importes enteros, de menor a mayor y dentro de los límites. */
export function sugeridosValidos(moneda, lista) {
  const { minimo, maximo } = PROPINA[moneda];
  return Array.isArray(lista) && lista.length === 4
    && lista.every((n, i) => Number.isSafeInteger(n) && n >= minimo && n <= maximo && (i === 0 || n > lista[i - 1]));
}

/** Sugeridos vigentes: los del panel o, si faltan o no valen (antes eran tres), los de omisión. */
export function sugeridos(ajustes) {
  let guardados;
  try { guardados = JSON.parse(ajustes.propina || "{}"); } catch { guardados = {}; }
  if (!esObjeto(guardados)) guardados = {};
  return Object.fromEntries(Object.entries(PROPINA).map(([moneda, p]) =>
    [moneda, sugeridosValidos(moneda, guardados[moneda]) ? guardados[moneda] : p.sugeridos]));
}
