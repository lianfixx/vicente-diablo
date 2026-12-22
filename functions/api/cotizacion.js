/*
 * GET  /api/cotizacion?c=id · lo que ve el cliente (sin su correo).
 * POST /api/cotizacion · acepta las condiciones y abre la página de pago del anticipo (30 minutos).
 */
import { leerAjustes, estaAbierto, exigirAbierto } from "../_estado.js";
import { ritmo } from "../_ritmo.js";
import { stripe, paginaDePago, idiomaValido, ErrorStripe } from "../_stripe.js";
import { leerCotizacion, fechaOcupada, cerrarSesion, vencimiento, conImpuestos, CODIGO_FISCAL } from "../_cotizacion.js";
import { SITIO, json, manejar, leerJSON, texto, correoValido, hoyMexico, fechaLarga, ahoraISO, Falla } from "../_util.js";

export const onRequestGet = manejar(async ({ request, env }) => {
  const c = await leerCotizacion(env, new URL(request.url).searchParams.get("c"));
  if (!c) throw new Falla("no_encontrada", 404);
  const saldo = c.total - c.anticipo;
  return json({
    nombre: c.nombre, fecha: c.fecha, hora: c.hora, lugar: c.lugar, detalle: c.detalle,
    moneda: c.moneda, total: c.total, anticipo: c.anticipo, saldo, idioma: c.idioma, estado: c.estado,
    vence: saldo > 0 ? c.factura_vence || vencimiento(c.fecha) : null,
    factura_url: c.factura_url || null,
    // Una fecha que ya pasó no se puede pagar.
    abierto: estaAbierto(env, await leerAjustes(env)) && c.fecha >= hoyMexico(),
  });
});

const TEXTOS = {
  es: (c, saldo) => ["Anticipo · presentación de Vicente Diablo", `${fechaLarga(c.fecha, "es")}, ${c.lugar}.${saldo ? " El saldo te llega después en una factura por correo." : ""}`],
  en: (c, saldo) => ["Deposit · performance by Vicente Diablo", `${fechaLarga(c.fecha, "en")}, ${c.lugar}.${saldo ? " You’ll get an invoice for the balance by email." : ""}`],
  nl: (c, saldo) => ["Aanbetaling · optreden van Vicente Diablo", `${fechaLarga(c.fecha, "nl")}, ${c.lugar}.${saldo ? " Voor het restbedrag krijg je later een factuur per e-mail." : ""}`],
  fr: (c, saldo) => ["Acompte · concert de Vicente Diablo", `${fechaLarga(c.fecha, "fr")}, ${c.lugar}.${saldo ? " Tu recevras ensuite la facture du solde par e-mail." : ""}`],
};

export const onRequestPost = manejar(async ({ request, env }) => {
  await exigirAbierto(env);
  await ritmo(request, env, "cotizacion");
  const d = await leerJSON(request);
  const c = await leerCotizacion(env, d.c);
  if (!c) throw new Falla("no_encontrada", 404);
  const correo = texto(d.correo, 201).toLowerCase();
  const campos = [!correoValido(correo) && "correo", d.acepto !== true && "acepto"].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  if (c.estado !== "pendiente" || c.fecha < hoyMexico()) throw new Falla("estado", 409);
  if (await fechaOcupada(env, c.fecha)) throw new Falla("fecha_ocupada", 409);

  const origen = new URL(request.url).origin;
  const idioma = idiomaValido(c.idioma);
  const saldo = c.total - c.anticipo;
  const [nombre, descripcion] = TEXTOS[idioma](c, saldo);
  const resumen = `Anticipo · Vicente Diablo · ${c.fecha}`;
  const marcas = { cotizacion: c.id, fecha: c.fecha, idioma };
  try {
    if (c.sesion && (await cerrarSesion(env, c.sesion)) === "pagada") throw new Falla("estado", 409);
    const sesion = await stripe(env, "POST", "/v1/checkout/sessions", {
      ...paginaDePago({
        tipo: "anticipo", idioma, moneda: c.moneda, importe: c.anticipo, nombre, descripcion, resumen, metadata: marcas,
        codigoFiscal: CODIGO_FISCAL,
        exito: `${origen}/gracias/?sesion={CHECKOUT_SESSION_ID}`,
        regreso: `${origen}/cotizacion/?c=${c.id}`,
      }),
      customer_email: correo,
      customer_creation: "always",
      // Stripe exige al menos 30 minutos; el minuto extra cubre la diferencia de relojes.
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      automatic_tax: conImpuestos(env) ? { enabled: true } : undefined,
      invoice_creation: { enabled: true, invoice_data: { description: `${nombre}. ${descripcion}`, metadata: { sitio: SITIO, tipo: "anticipo", ...marcas } } },
    });
    // Si dos pestañas piden pagar a la vez, solo vive una página de pago.
    const guardada = await env.DB.prepare(
      "UPDATE cotizaciones SET sesion = ?, correo = ?, aceptado = ? WHERE id = ? AND estado = 'pendiente' AND sesion IS ? RETURNING id",
    ).bind(sesion.id, correo, ahoraISO(), c.id, c.sesion).first();
    if (guardada) return json({ url: sesion.url });
    await cerrarSesion(env, sesion.id);
    const ganadora = await leerCotizacion(env, c.id);
    const otra = ganadora.estado === "pendiente" && ganadora.sesion
      ? await stripe(env, "GET", `/v1/checkout/sessions/${ganadora.sesion}`) : null;
    if (otra?.status !== "open") throw new Falla("estado", 409);
    return json({ url: otra.url });
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    console.error(e.message);
    throw new Falla("pago", 502);
  }
});
