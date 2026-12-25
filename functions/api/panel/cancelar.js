/*
 * POST /api/panel/cancelar {id, estado, fecha} · cierra la página de pago, anula la factura del saldo y libera la fecha.
 * `estado` y `fecha` son los que se veían en el panel: si mientras tanto pagaron o le cambiaron el día, no se cancela a ciegas y responde 409.
 * `devolver` avisa que ya hubo un pago: el reembolso se hace en Stripe. Se puede repetir sin riesgo.
 */
import { leerCotizacion, cerrarSesion, anularFactura, revisarSaldo, confirmarAnticipo } from "../../_cotizacion.js";
import { stripe, ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { id, estado, fecha } = await leerJSON(request);
  const c = await leerCotizacion(env, id);
  if (!c) throw new Falla("no_encontrada", 404);
  if (c.estado !== "cancelada" && ((estado && estado !== c.estado) || (fecha && fecha !== c.fecha))) throw new Falla("estado", 409);
  // Pagó el saldo y el aviso de Stripe no ha llegado: que quien cancela vea primero que ya está todo pagado.
  if ((await revisarSaldo(env, c)).estado !== c.estado) throw new Falla("estado", 409);
  let pagada = Boolean(c.pago), cobrada = null;
  const limpiar = async ({ sesion, factura }) => {
    if (sesion && (await cerrarSesion(env, sesion)) === "pagada") {
      pagada = true;
      cobrada = await stripe(env, "GET", `/v1/checkout/sessions/${sesion}`); // se lee antes de guardar: si Stripe falla, no se canceló nada
    }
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
    // El anticipo se pagó y nadie lo ha registrado: queda en «conflicto», a la vista, hasta que se devuelva o se le ponga otra fecha.
    if (cobrada && !antes.pago) await confirmarAnticipo(env, cobrada, new URL(request.url).origin);
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502, { detalle: e.message.slice(0, 300) });
  }
  return json({ ok: true, devolver: pagada });
});
