/*
 * POST /api/panel/olvidar {propina} o {contrato} · borra los datos de una persona que lo pide. Fechas e importes se quedan.
 * El detalle de una cotización del panel se escribe a mano y puede traer nombres: también se borra. El de una reserva lo arma el sitio.
 * De un contrato, solo si ya no hace falta para nada: cancelado sin dinero por devolver, o cancelado o pagado completo y con la
 * fecha pasada.
 */
import { leerCotizacion, cerrarSesion } from "../../_cotizacion.js";
import { ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, hoyMexico, Falla } from "../../_util.js";

/** En la propina, además, impide que la página de gracias acepte otro mensaje: solo recibe uno si no hay nada escrito. */
const BORRADOS = "Datos borrados";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { propina, contrato } = await leerJSON(request);
  if (typeof propina === "string") {
    const p = await env.DB.prepare("UPDATE propinas SET nombre = ?, mensaje = '' WHERE id = ? AND (nombre <> '' OR mensaje <> '') RETURNING id").bind(BORRADOS, propina).first();
    if (!p) throw new Falla("estado", 409);
    return json({ ok: true });
  }
  const c = await leerCotizacion(env, contrato);
  if (!c) throw new Falla("no_encontrada", 404);
  try {
    // Pagó justo antes de que se cancelara y el aviso no ha llegado: todavía hay que devolverle.
    if (c.estado === "cancelada" && !c.pago && c.sesion && (await cerrarSesion(env, c.sesion)) === "pagada") throw new Falla("estado", 409);
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502);
  }
  // Una fila «doble-» cancelada es un pago de más que ya se devolvió.
  const borrado = await env.DB.prepare(
    `UPDATE cotizaciones SET nombre = ?1, correo = '', telefono = '', lugar = '', hora = '', detalle = CASE formato WHEN '' THEN '' ELSE detalle END
     WHERE id = ?2 AND ((estado = 'cancelada' AND (pago IS NULL OR id LIKE 'doble-%')) OR (estado IN ('cancelada','liquidada') AND fecha < ?3)) RETURNING id`,
  ).bind(BORRADOS, c.id, hoyMexico()).first();
  if (!borrado) throw new Falla("estado", 409);
  return json({ ok: true });
});
