/*
 * GET /api/gracias?sesion=cs_… · comprueba el pago en Stripe y lo registra si el webhook no ha llegado.
 * Con un anticipo pagado agrega cómo quedó la cotización (`estado`) y lo que falta por pagar (`saldo`).
 */
import { ritmo } from "../_ritmo.js";
import { leerSesion, idDe } from "../_stripe.js";
import { registrarPropina } from "../_propina.js";
import { leerCotizacion, confirmarAnticipo } from "../_cotizacion.js";
import { json, manejar, enSegundoPlano, Falla } from "../_util.js";

export const onRequestGet = manejar(async (contexto) => {
  const { request, env } = contexto;
  await ritmo(request, env, "gracias");
  const url = new URL(request.url);
  const sesion = await leerSesion(env, url.searchParams.get("sesion"));
  const { tipo, cotizacion, fecha } = sesion.metadata;
  if (tipo !== "propina" && tipo !== "anticipo") throw new Falla("no_encontrada", 404);
  const pagado = sesion.payment_status === "paid";
  let mensaje = false;
  if (tipo === "propina" && pagado) {
    await registrarPropina(env, sesion, enSegundoPlano(contexto));
    const p = await env.DB.prepare("SELECT nombre, mensaje FROM propinas WHERE id = ?").bind(sesion.id).first();
    mensaje = Boolean(p.nombre || p.mensaje);
  }
  let contratacion = {};
  if (tipo === "anticipo" && pagado) {
    let c = await leerCotizacion(env, cotizacion);
    if (c && c.pago !== idDe(sesion.payment_intent)) {
      try { c = await confirmarAnticipo(env, sesion, url.origin, enSegundoPlano(contexto), { sinEsperar: true }); } catch (e) { console.error(e?.message); }
    }
    if (c) contratacion = { estado: c.estado, saldo: c.total - c.anticipo };
  }
  return json({
    tipo, pagado, importe: sesion.amount_total, moneda: sesion.currency, mensaje,
    cotizacion: cotizacion || null, fecha: fecha || null, ...contratacion,
  });
});
