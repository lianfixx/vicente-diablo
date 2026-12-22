/*
 * GET  /api/cotizacion?c=id · lo que ve el cliente (sin su correo).
 * POST /api/cotizacion · acepta las condiciones y abre la página de pago del anticipo (30 minutos).
 */
import { leerAjustes, estaAbierto, exigirAbierto } from "../_estado.js";
import { ritmo } from "../_ritmo.js";
import { stripe, paginaDePago, idiomaValido, ErrorStripe } from "../_stripe.js";
import { leerCotizacion, fechaOcupada, cerrarSesion, confirmarAnticipo, vencimiento, conImpuestos, CODIGO_FISCAL, OCUPADA } from "../_cotizacion.js";
import { SITIO, json, manejar, leerJSON, limpiarCorreo, correoValido, hoyMexico, fechaLarga, ahoraISO, enSegundoPlano, Falla } from "../_util.js";

export const onRequestGet = manejar(async (contexto) => {
  const { request, env } = contexto, url = new URL(request.url);
  let c = await leerCotizacion(env, url.searchParams.get("c"));
  if (!c) throw new Falla("no_encontrada", 404);
  let ocupada = c.estado === "pendiente" && (await fechaOcupada(env, c.fecha));
  // Antes de decirle que perdió la fecha y que no se le cobró, se confirma en Stripe que no haya pagado.
  if (ocupada && c.sesion) {
    try {
      const sesion = await stripe(env, "GET", `/v1/checkout/sessions/${c.sesion}`);
      if (sesion.payment_status === "paid") {
        c = await confirmarAnticipo(env, sesion, url.origin, enSegundoPlano(contexto));
        ocupada = c.estado === "pendiente";
      }
    } catch (e) { console.error(e?.message); }
  }
  const saldo = c.total - c.anticipo;
  return json({
    nombre: c.nombre, fecha: c.fecha, hora: c.hora, lugar: c.lugar, detalle: c.detalle,
    moneda: c.moneda, total: c.total, anticipo: c.anticipo, saldo, idioma: c.idioma, estado: c.estado,
    vence: saldo > 0 ? c.factura_vence || vencimiento(c.fecha) : null,
    // La dirección de Stripe caduca: /api/saldo lleva a la vigente.
    factura_url: c.estado === "apartada" && c.factura_url ? `/api/saldo?c=${c.id}` : null,
    // Otra persona apartó el día o Vicente lo bloqueó.
    ocupada,
    // Una fecha que ya pasó no se puede pagar.
    abierto: estaAbierto(env, await leerAjustes(env)) && c.fecha >= hoyMexico(),
  });
});

/* Si se paga todo de una vez no es un anticipo. */
const TEXTOS = {
  es: (c, saldo) => [saldo ? "Anticipo · presentación de Vicente Diablo" : "Presentación de Vicente Diablo", `${fechaLarga(c.fecha, "es")}, ${c.lugar}.${saldo ? " El saldo te llega después en una factura por correo." : ""}`],
  en: (c, saldo) => [saldo ? "Deposit · performance by Vicente Diablo" : "Performance by Vicente Diablo", `${fechaLarga(c.fecha, "en")}, ${c.lugar}.${saldo ? " You’ll get an invoice for the balance by email." : ""}`],
  nl: (c, saldo) => [saldo ? "Aanbetaling · optreden van Vicente Diablo" : "Optreden van Vicente Diablo", `${fechaLarga(c.fecha, "nl")}, ${c.lugar}.${saldo ? " Voor het restbedrag krijg je later een factuur per e-mail." : ""}`],
  fr: (c, saldo) => [saldo ? "Acompte · concert de Vicente Diablo" : "Concert de Vicente Diablo", `${fechaLarga(c.fecha, "fr")}, ${c.lugar}.${saldo ? " Tu recevras ensuite la facture du solde par e-mail." : ""}`],
};

/** La página de pago ya se usó: si está pagada, se aparta la fecha aunque el webhook no haya llegado. */
async function yaUsada(contexto, id, origen) {
  const sesion = await stripe(contexto.env, "GET", `/v1/checkout/sessions/${id}`);
  if (sesion.payment_status !== "paid") throw new Falla("estado", 409);
  try { await confirmarAnticipo(contexto.env, sesion, origen, enSegundoPlano(contexto)); } catch (e) { console.error(e?.message); }
  throw new Falla("pagada", 409);
}

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  await exigirAbierto(env);
  await ritmo(request, env, "cotizacion");
  const d = await leerJSON(request);
  const c = await leerCotizacion(env, d.c);
  if (!c) throw new Falla("no_encontrada", 404);
  const correo = limpiarCorreo(d.correo);
  const campos = [!correoValido(correo) && "correo", d.acepto !== true && "acepto"].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  if (c.estado !== "pendiente" || c.fecha < hoyMexico()) throw new Falla("estado", 409);

  const origen = new URL(request.url).origin;
  const idioma = idiomaValido(c.idioma);
  const saldo = c.total - c.anticipo;
  const [nombre, descripcion] = TEXTOS[idioma](c, saldo);
  const resumen = `${saldo ? "Anticipo" : "Presentación"} · Vicente Diablo · ${c.fecha}`;
  const marcas = { cotizacion: c.id, fecha: c.fecha, idioma };
  try {
    // Primero lo ya pagado: quien pagó tiene que saberlo aunque el día ya no esté libre.
    if (c.sesion && (await cerrarSesion(env, c.sesion)) === "pagada") await yaUsada(contexto, c.sesion, origen);
    if (await fechaOcupada(env, c.fecha)) throw new Falla("fecha_ocupada", 409);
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
    // Si dos pestañas piden pagar a la vez, solo vive una página de pago; si el día se ocupó mientras tanto, ninguna.
    const guardada = await env.DB.prepare(
      `UPDATE cotizaciones SET sesion = ?2, correo = ?3, aceptado = ?4
       WHERE id = ?5 AND estado = 'pendiente' AND sesion IS ?6 AND NOT ${OCUPADA} RETURNING id`,
    ).bind(c.fecha, sesion.id, correo, ahoraISO(), c.id, c.sesion).first();
    if (guardada) return json({ url: sesion.url });
    await cerrarSesion(env, sesion.id);
    const ganadora = await leerCotizacion(env, c.id);
    if (ganadora.estado === "pendiente" && (await fechaOcupada(env, c.fecha))) throw new Falla("fecha_ocupada", 409);
    const otra = ganadora.estado === "pendiente" && ganadora.sesion
      ? await stripe(env, "GET", `/v1/checkout/sessions/${ganadora.sesion}`) : null;
    if (otra?.status === "complete") await yaUsada(contexto, otra.id, origen);
    if (otra?.status !== "open") throw new Falla("estado", 409);
    return json({ url: otra.url });
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    if (e.codigo === "email_invalid" || e.campo === "customer_email") throw new Falla("datos", 422, { campos: ["correo"] });
    console.error(e.message);
    throw new Falla("pago", 502);
  }
});
