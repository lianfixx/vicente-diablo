/*
 * POST /api/webhook · eventos firmados de Stripe.
 *
 * Propina pagada → se registra. Anticipo pagado → aparta la fecha y factura el saldo. Saldo pagado → liquidada.
 * La cuenta tiene otros negocios: lo que no lleva la marca de este sitio se recibe y se ignora.
 */
import { verificarFirma, esDelSitio } from "../_stripe.js";
import { registrarPropina } from "../_propina.js";
import { confirmarAnticipo, saldoPagado } from "../_cotizacion.js";
import { json, manejar, leerTexto, Falla } from "../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const cuerpo = await leerTexto(request, 1024 * 1024);
  if (!(await verificarFirma(cuerpo, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET))) throw new Falla("firma", 400);
  const evento = JSON.parse(cuerpo);
  const objeto = evento?.data?.object;
  if (!esDelSitio(objeto)) return json({ recibido: true });
  const { tipo } = objeto.metadata;
  // Si algo falla se responde 500 y Stripe reintenta durante días; repetir no duplica nada.
  if (evento.type === "checkout.session.completed" || evento.type === "checkout.session.async_payment_succeeded") {
    if (objeto.payment_status === "paid") {
      if (tipo === "propina") await registrarPropina(env, objeto);
      if (tipo === "anticipo") await confirmarAnticipo(env, objeto, new URL(request.url).origin);
    }
  } else if (evento.type === "invoice.paid" && tipo === "saldo") {
    await saldoPagado(env, objeto);
  }
  return json({ recibido: true });
});
