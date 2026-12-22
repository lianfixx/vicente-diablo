/*
 * POST /api/reservar · aparta una fecha con el anticipo (Stripe Checkout, IVA con
 * Stripe Tax). El saldo lo factura el webhook.
 */
import { CATALOGO, buscarPaquete } from "../_catalogo.js";
import { fechasOcupadas, rango } from "../_agenda.js";
import { reservasAbiertas } from "../_estado.js";
import { stripe, cuentaVicente, json, sufijo, ErrorStripe } from "../_stripe.js";

const IDIOMAS = { es: "es-419", en: "en", nl: "nl", fr: "fr" };
const EVENTOS = ["boda", "privado", "bar", "festival", "empresa", "otro"];
const texto = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const correoValido = (c) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c);

export async function onRequestPost({ request, env }) {
  if (!reservasAbiertas(env)) return json({ error: "cerrado" }, 503);
  let d;
  try { d = await request.json(); } catch { return json({ error: "solicitud" }, 400); }
  if (d.sitio) return json({ error: "solicitud" }, 400); // campo trampa para robots

  const elegido = buscarPaquete(texto(d.paquete, 40));
  const fecha = texto(d.fecha, 10);
  const datos = {
    nombre: texto(d.nombre, 120),
    correo: texto(d.correo, 200).toLowerCase(),
    telefono: texto(d.telefono, 40),
    lugar: texto(d.lugar, 200),
    hora: texto(d.hora, 5),
    evento: EVENTOS.includes(d.evento) ? d.evento : "otro",
    notas: texto(d.notas, 450),
  };
  const idioma = IDIOMAS[d.idioma] ? d.idioma : "es";
  const errores = [];
  if (!elegido) errores.push("paquete");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) errores.push("fecha");
  if (datos.nombre.length < 2) errores.push("nombre");
  if (!correoValido(datos.correo)) errores.push("correo");
  if (datos.lugar.length < 3) errores.push("lugar");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(datos.hora)) errores.push("hora");
  if (d.acepto !== true) errores.push("acepto");
  if (errores.length) return json({ error: "datos", campos: errores }, 422);

  const { desde, hasta } = rango();
  if (fecha < desde || fecha > hasta) return json({ error: "fecha_fuera" }, 409);

  try {
    if ((await fechasOcupadas(env)).has(fecha)) return json({ error: "fecha_ocupada" }, 409);

    const { region, paquete } = elegido;
    const anticipo = Math.round((paquete.precio * CATALOGO.anticipo) / 10000);
    const saldo = paquete.precio - anticipo;
    const cuenta = cuentaVicente(env);
    const origen = new URL(request.url).origin;
    const nombrePaquete = `${{ solo: "Solo", duo: "Dúo", banda: "Banda" }[paquete.formato]} · ${paquete.horas} h`;

    const sesion = await stripe(env, "POST", "/v1/checkout/sessions", {
      mode: "payment",
      locale: IDIOMAS[idioma],
      customer_email: datos.correo,
      customer_creation: "always",
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      success_url: `${origen}/gracias/?tipo=reserva&sesion={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origen}/#contratar`,
      integration_identifier: `vd-reserva-${sufijo()}`,
      automatic_tax: { enabled: true },
      line_items: [{
        quantity: 1,
        price_data: {
          currency: region.moneda,
          unit_amount: anticipo,
          tax_behavior: "inclusive",
          product_data: {
            name: `Anticipo ${CATALOGO.anticipo / 100} % · Vicente Diablo · ${nombrePaquete}`,
            description: `Presentación el ${fecha} a las ${datos.hora} en ${datos.lugar}. Saldo por factura ${CATALOGO.saldoDiasAntes} días antes.`,
            tax_code: CATALOGO.codigoFiscal,
          },
        },
      }],
      payment_intent_data: {
        description: `Reserva ${fecha} · ${nombrePaquete}`,
        application_fee_amount: cuenta ? Math.round((anticipo * CATALOGO.comision.reserva) / 10000) : undefined,
        metadata: { tipo: "reserva", fecha, paquete: paquete.id, region: region.id },
      },
      metadata: {
        tipo: "reserva", fecha, paquete: paquete.id, region: region.id, moneda: region.moneda,
        total: paquete.precio, anticipo, saldo, idioma, ...datos,
      },
    }, { cuenta, idempotencia: d.clave ? `reserva-${texto(d.clave, 60)}` : undefined });

    return json({ url: sesion.url });
  } catch (e) {
    const estado = e instanceof ErrorStripe ? 502 : 500;
    return json({ error: "pago", detalle: e.codigo || undefined }, estado);
  }
}

