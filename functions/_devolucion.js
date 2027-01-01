/*
 * Vicente Diablo · dinero que regresa: devoluciones hechas en Stripe y reclamaciones de los bancos.
 *
 * Stripe avisa con el cargo o la reclamación, que no llevan la marca de este sitio: se reconocen por su PaymentIntent.
 * Un contrato puede tener dos, el del anticipo y el del saldo; lo del saldo se guarda en columnas con `saldo_` delante.
 */
import { stripe, esDelSitio, idDe } from "./_stripe.js";
import { registrarPropina } from "./_propina.js";
import { contar, noticias } from "./_noticias.js";
import { REGRESADO, SALDO_PAGADO } from "./_cancelacion.js";
import { FILA } from "./_dias.js";
import { ahoraISO, hoyMexico } from "./_util.js";

/** Lo que se pagó con ese PaymentIntent, según D1: la tabla, su fila y con qué empiezan sus columnas. */
async function guardado(env, pago) {
  const [propina, cotizacion] = (await env.DB.batch([
    env.DB.prepare("SELECT * FROM propinas WHERE pago = ?").bind(pago),
    env.DB.prepare(`SELECT ${FILA} FROM cotizaciones WHERE pago = ?1 OR saldo_pago = ?1`).bind(pago),
  ])).map((r) => r.results[0]);
  if (propina) return { tabla: "propinas", x: propina, de: "" };
  return cotizacion ? { tabla: "cotizaciones", x: cotizacion, de: cotizacion.pago === pago ? "" : "saldo_" } : null;
}

/** Una lista de Stripe. Si la llave no tiene permiso, reintentar no sirve: se anota y sigue como si no hubiera nada. */
async function lista(env, ruta, parametros) {
  try {
    return (await stripe(env, "GET", ruta, { ...parametros, limit: 1 })).data;
  } catch (e) {
    if (e.estado < 400 || e.estado >= 500 || e.estado === 429) throw e;
    console.error(e.message);
    return [];
  }
}

/**
 * Lo mismo, preguntando a Stripe por lo que no se tiene: a qué factura corresponde (el PaymentIntent de un saldo no llega en
 * `invoice.paid`) o de qué página salió (las propinas de antes no lo guardaban). Null si es de otro negocio de la cuenta.
 */
async function deQuien(env, pago, fondo) {
  if (!pago) return null;
  const directo = await guardado(env, pago);
  if (directo) return directo;
  const [cobro] = await lista(env, "/v1/invoice_payments", { payment: { type: "payment_intent", payment_intent: pago } });
  if (cobro?.invoice) {
    const { results } = await env.DB.prepare("UPDATE cotizaciones SET saldo_pago = ? WHERE factura = ? RETURNING id").bind(pago, idDe(cobro.invoice)).all();
    if (results.length) return guardado(env, pago);
  }
  const [sesion] = await lista(env, "/v1/checkout/sessions", { payment_intent: pago });
  if (!esDelSitio(sesion)) return null;
  if (sesion.metadata.tipo === "propina") {
    await registrarPropina(env, sesion, fondo);
    return guardado(env, pago);
  }
  // El anticipo todavía no se registra: Stripe vuelve a avisar cuando ya esté.
  throw new Error("La devolución o reclamación llegó antes que su pago");
}

const filaDe = (tabla) => (tabla === "cotizaciones" ? FILA : "*");
/**
 * Quien pagó y se quedó sin fecha, o pagó dos veces, ya tiene de vuelta todo lo que le toca: no queda nada por resolver. Cuentan los
 * dos pagos. De uno que ya se había cancelado, lo que se fijó ese día más el saldo que entró después.
 */
const cerrarConflicto = (env, id) => env.DB.prepare(
  `UPDATE cotizaciones SET estado = 'cancelada' WHERE id = ? AND estado = 'conflicto'
     AND ${REGRESADO} >= (CASE cancelo WHEN '' THEN anticipo ELSE por_devolver END) + ${SALDO_PAGADO} RETURNING id`,
).bind(id);

/** `charge.refunded`. `amount_refunded` es lo devuelto en total, así que un aviso repetido o atrasado no cambia nada. */
export async function anotarDevolucion(env, cargo, fondo) {
  const suyo = await deQuien(env, idDe(cargo.payment_intent), fondo);
  if (!suyo) return;
  const { tabla, x, de } = suyo;
  const [{ results: [fila] }] = await env.DB.batch([
    env.DB.prepare(`UPDATE ${tabla} SET ${de}devuelto = ?1, devuelto_el = ?2 WHERE id = ?3 AND ${de}devuelto < ?1 RETURNING ${filaDe(tabla)}`).bind(cargo.amount_refunded, ahoraISO(), x.id),
    ...(tabla === "cotizaciones" ? [cerrarConflicto(env, x.id)] : []),
  ]);
  if (fila) contar(env, fondo, noticias.devolucion(cargo.amount_refunded, cargo.currency, fila));
}

/* Los avisos pueden llegar en desorden: una reclamación solo avanza. Terminada, únicamente se reabre si alguien apela. */
const PASO = {
  warning_needs_response: 1, warning_under_review: 2, needs_response: 3, under_review: 4,
  won: 5, lost: 5, warning_closed: 5, prevented: 5, appeal_needs_response: 6, appeal_under_review: 7,
};
const TERMINADA = 5;
const avanza = (antes, ahora) => PASO[ahora] === TERMINADA || !(PASO[ahora] < PASO[antes]);

/** `charge.dispute.*`: guarda en qué va y, si hay que contestar, hasta qué día. */
export async function anotarDisputa(env, disputa, fondo) {
  const suyo = await deQuien(env, idDe(disputa.payment_intent), fondo);
  if (!suyo) return;
  const { tabla, x, de } = suyo;
  const [id, estado] = [x[`${de}disputa`], x[`${de}disputa_estado`]];
  const otra = id !== disputa.id;
  if (!otra && !avanza(estado, disputa.status)) return;
  const limite = disputa.evidence_details?.due_by;
  const vence = /needs_response$/.test(disputa.status) && limite ? hoyMexico(new Date(limite * 1000)) : null;
  const [{ results: [fila] }] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE ${tabla} SET ${de}disputa = ?1, ${de}disputa_estado = ?2, ${de}disputa_vence = ?3 WHERE id = ?4 AND ${de}disputa IS ?5 AND ${de}disputa_estado IS ?6 RETURNING ${filaDe(tabla)}`,
    ).bind(disputa.id, disputa.status, vence, x.id, id, estado),
    ...(disputa.status === "lost" && tabla === "cotizaciones" ? [cerrarConflicto(env, x.id)] : []),
  ]);
  // Otro aviso la cambió en medio: Stripe reintenta y se decide con lo nuevo.
  if (!fila) throw new Error("La reclamación cambió mientras se guardaba");
  // Mientras el banco revisa lo que se contestó no hay nada que hacer: eso no se avisa.
  if (otra || (estado !== disputa.status && !/under_review$/.test(disputa.status))) contar(env, fondo, noticias.disputa(disputa.status, vence, disputa.amount, disputa.currency, fila));
}
