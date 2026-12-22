/* POST /api/panel/factura {id} · manda la factura del saldo que no salió al pagarse el anticipo. */
import { leerCotizacion, facturarSaldo } from "../../_cotizacion.js";
import { ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  const c = await leerCotizacion(env, id);
  if (!c) throw new Falla("no_encontrada", 404);
  if (c.estado !== "apartada" || c.factura_url || c.total <= c.anticipo) throw new Falla("estado", 409);
  try {
    await facturarSaldo(env, c, new URL(request.url).origin);
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502, { detalle: e.message.slice(0, 300) });
  }
  // La cancelaron mientras tanto: la factura se anuló.
  if (!(await leerCotizacion(env, id)).factura_url) throw new Falla("estado", 409);
  return json({ ok: true });
});
