/*
 * POST /api/panel/olvidar {propina} o {contrato} · borra los datos de una persona que lo pide. Fechas e importes se quedan.
 * El detalle de una cotización del panel se escribe a mano y puede traer nombres: también se borra. El de una reserva lo arma el sitio.
 * De un contrato, solo si ya no hace falta para nada: cancelado sin dinero por devolver, o cancelado o pagado completo, sin nada por
 * cobrar y con todos sus días pasados. También se van los datos de su factura. Con el contrato se borran enteras las propuestas que mandó la misma persona; una sola se borra en /api/panel/propuesta.
 */
import { leerCotizacion, cerrarSesion } from "../../_cotizacion.js";
import { seLeDebe } from "../../_cancelacion.js";
import { LE_QUEDA } from "../../_dias.js";
import { ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, hoyMexico, Falla } from "../../_util.js";

/** En la propina, además, impide que la página de gracias acepte otro mensaje: solo recibe uno si no hay nada escrito. */
export const BORRADOS = "Datos borrados";
const digitos = (t) => t.replace(/\D/g, "").slice(-10); // sin la clave de país: a veces la escriben y a veces no

/** Borra las propuestas que llegaron con el mismo correo o el mismo teléfono. */
async function olvidarPropuestas(env, { correo, telefono }) {
  const { results } = await env.DB.prepare("SELECT id, correo, telefono FROM propuestas").all();
  const suyas = results.filter((p) => (correo && p.correo === correo) || (digitos(telefono).length >= 8 && digitos(p.telefono) === digitos(telefono)));
  if (suyas.length) await env.DB.prepare("DELETE FROM propuestas WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(suyas.map((p) => p.id))).run();
}

export const onRequestPost = manejar(async ({ request, env }) => {
  const { propina, contrato } = await leerJSON(request);
  if (typeof propina === "string") {
    const p = await env.DB.prepare("UPDATE propinas SET nombre = ?, mensaje = '' WHERE id = ? AND (nombre <> '' OR mensaje <> '') RETURNING id").bind(BORRADOS, propina).first();
    if (!p) throw new Falla("estado", 409);
    return json({ ok: true });
  }
  const c = await leerCotizacion(env, contrato);
  if (!c) throw new Falla("no_encontrada", 404);
  if (seLeDebe(c)) throw new Falla("estado", 409); // falta devolverle
  try {
    // Pagó justo antes de que se cancelara y el aviso no ha llegado: todavía hay que devolverle.
    if (c.estado === "cancelada" && !c.pago && c.sesion && (await cerrarSesion(env, c.sesion)) === "pagada") throw new Falla("estado", 409);
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502);
  }
  // Una fila «doble-» cancelada es un pago de más que ya se devolvió.
  const borrado = await env.DB.prepare(
    `UPDATE cotizaciones SET nombre = ?1, correo = '', telefono = '', lugar = '', hora = '', fiscal = NULL, detalle = CASE formato WHEN '' THEN '' ELSE detalle END
     WHERE id = ?2 AND ((estado = 'cancelada' AND (pago IS NULL OR id LIKE 'doble-%')) OR (estado IN ('cancelada','liquidada') AND NOT ${LE_QUEDA("?3")} AND NOT (COALESCE(por_cobrar, 0) = 1 AND saldo_pagado IS NULL))) RETURNING id`,
  ).bind(BORRADOS, c.id, hoyMexico()).first();
  if (!borrado) throw new Falla("estado", 409);
  await olvidarPropuestas(env, c);
  return json({ ok: true });
});
