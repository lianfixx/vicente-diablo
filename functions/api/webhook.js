/*
 * POST /api/webhook · eventos firmados de Stripe.
 *
 * Propina pagada → se registra. Anticipo pagado → aparta la fecha y factura el saldo. Saldo pagado → liquidada.
 * Devolución o reclamación del banco → se anota en lo que se pagó.
 * La cuenta tiene otros negocios: lo que no es de este sitio se recibe y se ignora. En Stripe hay que suscribir `EVENTOS`.
 */
import { verificarFirma, esDelSitio } from "../_stripe.js";
import { registrarPropina } from "../_propina.js";
import { confirmarAnticipo, saldoPagado } from "../_cotizacion.js";
import { anotarDevolucion, anotarDisputa } from "../_devolucion.js";
import { json, manejar, leerTexto, enSegundoPlano, Falla } from "../_util.js";

/** Lo que Stripe tiene que avisar. El panel comprueba que estén todos. */
export const EVENTOS = [
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "invoice.paid",
  "charge.refunded", "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed",
];

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto, fondo = enSegundoPlano(contexto);
  const cuerpo = await leerTexto(request, 1024 * 1024);
  if (!(await verificarFirma(cuerpo, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET))) throw new Falla("firma", 400);
  const evento = JSON.parse(cuerpo);
  const objeto = evento?.data?.object;
  // Si algo falla se responde 500 y Stripe reintenta durante días; repetir no duplica nada.
  // Una factura corregida en Stripe puede llegar sin la marca: `saldoPagado` la reconoce por la que reemplaza.
  if (evento?.type === "invoice.paid" && objeto) await saldoPagado(env, objeto, fondo);
  // Estos no traen la marca: se reconocen por el pago.
  if (evento?.type === "charge.refunded" && objeto) await anotarDevolucion(env, objeto, fondo);
  if (/^charge\.dispute\.(created|updated|closed)$/.test(evento?.type) && objeto) await anotarDisputa(env, objeto, fondo);
  if (!esDelSitio(objeto)) return json({ recibido: true });
  const { tipo } = objeto.metadata;
  if (evento.type === "checkout.session.completed" || evento.type === "checkout.session.async_payment_succeeded") {
    if (objeto.payment_status === "paid") {
      if (tipo === "propina") await registrarPropina(env, objeto, fondo);
      if (tipo === "anticipo") await confirmarAnticipo(env, objeto, new URL(request.url).origin, fondo);
    }
  }
  return json({ recibido: true });
});
