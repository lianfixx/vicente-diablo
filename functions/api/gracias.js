/* GET /api/gracias?sesion=cs_… · comprueba el pago en Stripe y, si es propina, la registra. */
import { ritmo } from "../_ritmo.js";
import { leerSesion } from "../_stripe.js";
import { registrarPropina } from "../_propina.js";
import { json, manejar, Falla } from "../_util.js";

export const onRequestGet = manejar(async ({ request, env }) => {
  await ritmo(request, env, "gracias");
  const sesion = await leerSesion(env, new URL(request.url).searchParams.get("sesion"));
  const { tipo, cotizacion, fecha } = sesion.metadata;
  if (tipo !== "propina" && tipo !== "anticipo") throw new Falla("no_encontrada", 404);
  const pagado = sesion.payment_status === "paid";
  let mensaje = false;
  if (tipo === "propina" && pagado) {
    await registrarPropina(env, sesion);
    const p = await env.DB.prepare("SELECT nombre, mensaje FROM propinas WHERE id = ?").bind(sesion.id).first();
    mensaje = Boolean(p.nombre || p.mensaje);
  }
  return json({
    tipo, pagado, importe: sesion.amount_total, moneda: sesion.currency, mensaje,
    cotizacion: cotizacion || null, fecha: fecha || null,
  });
});
