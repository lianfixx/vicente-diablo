/*
 * Vicente Diablo · página de pago del anticipo (30 minutos).
 * La abren POST /api/cotizacion, con el enlace que mandó Vicente, y POST /api/reserva, desde la portada.
 */
import { stripe, paginaDePago, idiomaValido, ErrorStripe } from "./_stripe.js";
import { leerCotizacion, cerrarSesion, confirmarAnticipo, conImpuestos, pieDeFactura, CODIGO_FISCAL } from "./_cotizacion.js";
import { diaOcupado, CERRADA } from "./_agenda.js";
import { fechasDe, diasCortos } from "./_dias.js";
import { SITIO, ahoraISO, enSegundoPlano, Falla } from "./_util.js";

/**
 * Versión de las condiciones que se acepta al pagar: la fecha que dice sitio/legal/terminos/. Se guarda con la hora en
 * cada contrato, así que se cambia aquí el mismo día que allá.
 */
export const CONDICIONES = "2026-12-30";

/** Lo que la persona aceptó pagar: si cambia, la página de pago abierta antes ya no corresponde. */
const PACTADO = ["fecha", "lugar", "detalle", "moneda", "total", "anticipo"];

const dias = (c, idioma) => diasCortos(fechasDe(c), idioma);
/* Si se paga todo de una vez no es un anticipo. */
const TEXTOS = {
  es: (c, saldo) => [saldo ? "Anticipo · presentación de Vicente Diablo" : "Presentación de Vicente Diablo", `${dias(c, "es")}, ${c.lugar}.${saldo ? " El enlace para pagar el saldo te llega después por correo." : ""}`],
  en: (c, saldo) => [saldo ? "Deposit · performance by Vicente Diablo" : "Performance by Vicente Diablo", `${dias(c, "en")}, ${c.lugar}.${saldo ? " You’ll get the link to pay the balance by email." : ""}`],
  nl: (c, saldo) => [saldo ? "Aanbetaling · optreden van Vicente Diablo" : "Optreden van Vicente Diablo", `${dias(c, "nl")}, ${c.lugar}.${saldo ? " De link om het restbedrag te betalen krijg je later per e-mail." : ""}`],
  fr: (c, saldo) => [saldo ? "Acompte · concert de Vicente Diablo" : "Concert de Vicente Diablo", `${dias(c, "fr")}, ${c.lugar}.${saldo ? " Vous recevrez ensuite par e-mail le lien pour payer le solde." : ""}`],
};

/** Los fallos de Stripe salen como errores que la página sabe explicar. */
export async function conStripe(tarea) {
  try {
    return await tarea();
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    if (e.codigo === "email_invalid" || e.campo === "customer_email") throw new Falla("datos", 422, { campos: ["correo"] });
    console.error(e.message);
    throw new Falla("pago", 502);
  }
}

/** La página de pago ya se usó: si está pagada, se aparta la fecha aunque el webhook no haya llegado. Siempre corta con 409. */
async function yaUsada(contexto, id) {
  const { request, env } = contexto;
  const sesion = await stripe(env, "GET", `/v1/checkout/sessions/${id}`);
  if (sesion.payment_status !== "paid") throw new Falla("estado", 409);
  try { await confirmarAnticipo(env, sesion, new URL(request.url).origin, enSegundoPlano(contexto), { sinEsperar: true }); } catch (e) { console.error(e?.message); }
  throw new Falla("pagada", 409);
}

/** Cierra la página de pago anterior de esta cotización; si alguien alcanzó a pagar ahí, corta con «pagada». */
export async function cerrarAnterior(contexto, c) {
  if (c.sesion && (await cerrarSesion(contexto.env, c.sesion)) === "pagada") await yaUsada(contexto, c.sesion);
}

/** La página de pago del anticipo. La comprobación del panel abre una igual, con otro `tipo`, y la cierra. */
export function parametrosAnticipo(env, origen, c, correo, tipo = "anticipo") {
  const idioma = idiomaValido(c.idioma);
  const saldo = c.total - c.anticipo;
  const [nombre, descripcion] = TEXTOS[idioma](c, saldo);
  const marcas = { cotizacion: c.id, fecha: c.fecha, idioma };
  return {
    ...paginaDePago({
      origen, tipo, idioma, moneda: c.moneda, importe: c.anticipo, nombre, descripcion, metadata: marcas,
      resumen: `${saldo ? "Anticipo" : "Presentación"} · Vicente Diablo · ${c.fecha}`,
      codigoFiscal: CODIGO_FISCAL,
      exito: `${origen}/gracias/?sesion={CHECKOUT_SESSION_ID}`,
      regreso: `${origen}/cotizacion/?c=${c.id}`,
    }),
    customer_email: correo,
    customer_creation: "always",
    // El banco confirma que quien paga es dueño de la tarjeta: si después dice que no fue suyo, por lo general responde el banco.
    payment_method_options: { card: { request_three_d_secure: "any" } },
    // Stripe exige al menos 30 minutos; el minuto extra cubre la diferencia de relojes.
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    automatic_tax: conImpuestos(env) ? { enabled: true } : undefined,
    invoice_creation: { enabled: true, invoice_data: { description: `${nombre}. ${descripcion}`, footer: pieDeFactura(origen, c), metadata: { sitio: SITIO, tipo, ...marcas } } },
  };
}

/** Abre la página de pago del anticipo de una cotización pendiente y devuelve su dirección. */
export const abrirAnticipo = (contexto, c, correo) => conStripe(async () => {
  const { request, env } = contexto;
  // Primero lo ya pagado: quien pagó tiene que saberlo aunque el día ya no esté libre.
  await cerrarAnterior(contexto, c);
  if (await diaOcupado(env, c)) throw new Falla("fecha_ocupada", 409);
  const sesion = await stripe(env, "POST", "/v1/checkout/sessions", parametrosAnticipo(env, new URL(request.url).origin, c, correo));
  // Si dos pestañas piden pagar a la vez, solo vive una página de pago; si el día se ocupó mientras tanto, ninguna.
  // Tampoco sirve si la reserva cambió de día o de importe: se cobraría algo distinto a lo guardado.
  const guardada = await env.DB.prepare(
    `UPDATE cotizaciones SET sesion = ?1, correo = ?2, aceptado = ?3, condiciones = ?4
     WHERE id = ?5 AND estado = 'pendiente' AND sesion IS ?6 AND ${PACTADO.map((k, i) => `${k} = ?${i + 7}`).join(" AND ")}
       AND NOT ${CERRADA} RETURNING id`,
  ).bind(sesion.id, correo, ahoraISO(), CONDICIONES, c.id, c.sesion, ...PACTADO.map((k) => c[k])).first();
  if (guardada) return sesion.url;
  await cerrarSesion(env, sesion.id);
  const ganadora = await leerCotizacion(env, c.id);
  if (ganadora.estado === "pendiente" && (await diaOcupado(env, ganadora))) throw new Falla("fecha_ocupada", 409);
  const otra = ganadora.estado === "pendiente" && ganadora.sesion
    ? await stripe(env, "GET", `/v1/checkout/sessions/${ganadora.sesion}`) : null;
  if (otra?.status === "complete") await yaUsada(contexto, otra.id);
  // La otra solicitud pudo cambiar la reserva: su página cobra algo que esta persona no pidió.
  if (otra?.status !== "open" || PACTADO.some((k) => ganadora[k] !== c[k])) throw new Falla("estado", 409);
  return otra.url;
});
