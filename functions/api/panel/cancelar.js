/*
 * POST /api/panel/cancelar {id} · cierra la página de pago, anula la factura del saldo y libera la fecha.
 * `devolver` avisa que ya hubo un pago: el reembolso se hace en Stripe. Se puede repetir sin riesgo.
 */
import { leerCotizacion, cerrarSesion, anularFactura } from "../../_cotizacion.js";
import { ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  const c = await leerCotizacion(env, id);
  if (!c) throw new Falla("no_encontrada", 404);
  let pagada = Boolean(c.pago);
  const limpiar = async ({ sesion, factura }) => {
    if (sesion && (await cerrarSesion(env, sesion)) === "pagada") pagada = true;
    if (factura) await anularFactura(env, factura);
  };
  try {
    await limpiar(c);
    const antes = await env.DB.prepare("UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ? RETURNING sesion, factura, pago").bind(c.id).first();
    // Si mientras tanto llegó un pago o se creó la factura, también se atiende.
    pagada ||= Boolean(antes.pago);
    await limpiar({
      sesion: antes.sesion !== c.sesion ? antes.sesion : null,
      factura: antes.factura !== c.factura ? antes.factura : null,
    });
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502, { detalle: e.message.slice(0, 300) });
  }
  return json({ ok: true, devolver: pagada });
});
