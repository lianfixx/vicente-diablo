/*
 * POST /api/panel/pagado {id, que: "anticipo" | "saldo", estado, fecha} · anota un pago que no entró por el sitio: transferencia,
 * depósito o efectivo. El anticipo aparta los días igual que uno en línea, y la página de pago se cierra para que nadie pague dos veces.
 * El saldo deja el contrato pagado y, si había factura, también queda pagada en Stripe. `estado` y `fecha` son los que se veían en el
 * panel: si mientras tanto cambiaron, responde 409. No se avisa al teléfono: quien lo anota ya lo sabe.
 */
import { leerCotizacion, apartar, cerrarSesion, cerrarPaginas, confirmarAnticipo, revisarSaldo, saldarFuera, debeSaldo, FUERA } from "../../_cotizacion.js";
import { ultimoDia } from "../../_dias.js";
import { stripe, ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, hoyMexico, enSegundoPlano, Falla } from "../../_util.js";

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto, fondo = enSegundoPlano(contexto);
  const { id, que, estado, fecha } = await leerJSON(request);
  if (que !== "anticipo" && que !== "saldo") throw new Falla("datos", 422, { campos: ["que"] });
  const c = await leerCotizacion(env, id);
  if (!c) throw new Falla("no_encontrada", 404);
  if ((estado && estado !== c.estado) || (fecha && fecha !== c.fecha)) throw new Falla("estado", 409);
  try {
    if (que === "saldo") {
      // Lo pagó en línea y el aviso de Stripe no ha llegado: ya quedó registrado, no se anota otra vez.
      if (!debeSaldo(c) || (await revisarSaldo(env, c, fondo)).saldo_pagado) throw new Falla("estado", 409);
      await saldarFuera(env, c);
      return json({ ok: true });
    }
    if (c.estado !== "pendiente" || c.fecha < hoyMexico()) throw new Falla("estado", 409);
    if (c.sesion && (await cerrarSesion(env, c.sesion)) === "pagada") {
      await confirmarAnticipo(env, await stripe(env, "GET", `/v1/checkout/sessions/${c.sesion}`), new URL(request.url).origin, fondo);
      throw new Falla("estado", 409);
    }
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502, { detalle: e.message.slice(0, 300) });
  }
  if (!(await apartar(env, c, null, `${FUERA}${c.id}`, null))) throw new Falla("fecha_ocupada", 409);
  fondo(cerrarPaginas(env, c.fecha, ultimoDia(c)));
  return json({ ok: true });
});
