/*
 * POST /api/webhook · eventos de Stripe (firmados). Con cobros directos, los eventos llegan del
 * webhook de Connect con `account` = cuenta de Vicente.
 *
 * Reserva pagada → confirma la fecha y emite la factura del saldo (Stripe Invoicing) con IVA y
 * la comisión de la plataforma; Stripe la envía por correo al cliente.
 */
import { CATALOGO } from "../_catalogo.js";
import { sumarDias, hoyMexico } from "../_agenda.js";
import { stripe, verificarFirma, json } from "../_stripe.js";

export async function onRequestPost({ request, env }) {
  const cuerpo = await request.text();
  if (!(await verificarFirma(cuerpo, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET))) {
    return json({ error: "firma" }, 400);
  }
  const evento = JSON.parse(cuerpo);
  const cuenta = evento.account || undefined;
  try {
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(evento.type)) {
      const sesion = evento.data.object;
      if (sesion.metadata?.tipo === "reserva" && sesion.payment_status === "paid") {
        await confirmarReserva(env, sesion, cuenta);
      }
    }
    return json({ recibido: true });
  } catch (e) {
    // 500 para que Stripe reintente; la operación es idempotente.
    return json({ error: "proceso", detalle: e.message?.slice(0, 200) }, 500);
  }
}

export async function confirmarReserva(env, sesion, cuenta) {
  const m = sesion.metadata;
  const pi = await stripe(env, "GET", `/v1/payment_intents/${sesion.payment_intent}`, {}, { cuenta });
  if (pi.metadata?.factura_saldo) return; // ya procesada

  const saldo = Number(m.saldo);
  let factura;
  if (saldo > 0) {
    const hoy = hoyMexico();
    const vence = [sumarDias(m.fecha, -CATALOGO.saldoDiasAntes), sumarDias(hoy, 1)].sort().pop();
    const venceSeg = Math.floor(new Date(`${vence}T23:59:00-06:00`).getTime() / 1000);
    const comision = cuenta ? Math.round((saldo * CATALOGO.comision.reserva) / 10000) : undefined;
    factura = await stripe(env, "POST", "/v1/invoices", {
      customer: sesion.customer,
      currency: m.moneda,
      collection_method: "send_invoice",
      due_date: venceSeg,
      auto_advance: false,
      automatic_tax: { enabled: true },
      application_fee_amount: comision,
      description: `Saldo de la presentación de Vicente Diablo el ${m.fecha} a las ${m.hora} en ${m.lugar}.`,
      footer: "Gracias por tu reserva. Condiciones: vicente-diablo.pages.dev/legal/terminos/",
      metadata: { tipo: "saldo", fecha: m.fecha, paquete: m.paquete, sesion: sesion.id },
    }, { cuenta, idempotencia: `saldo-factura-${sesion.id}` });
    await stripe(env, "POST", "/v1/invoiceitems", {
      customer: sesion.customer,
      invoice: factura.id,
      currency: m.moneda,
      amount: saldo,
      tax_behavior: "inclusive",
      tax_code: CATALOGO.codigoFiscal,
      description: `Saldo ${100 - CATALOGO.anticipo / 100} % · presentación ${m.fecha}`,
    }, { cuenta, idempotencia: `saldo-concepto-${sesion.id}` });
    await stripe(env, "POST", `/v1/invoices/${factura.id}/finalize`, { auto_advance: false }, { cuenta, idempotencia: `saldo-finalizar-${sesion.id}` });
    await stripe(env, "POST", `/v1/invoices/${factura.id}/send`, {}, { cuenta, idempotencia: `saldo-enviar-${sesion.id}` });
  }
  await stripe(env, "POST", `/v1/payment_intents/${pi.id}`, {
    metadata: { estado: "confirmada", factura_saldo: factura ? factura.id : "sin-saldo" },
  }, { cuenta });
}
