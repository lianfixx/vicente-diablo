/*
 * Vicente Diablo · revisión diaria. Cloudflare Pages no tiene tareas programadas: la hace la primera visita del día, a la
 * portada (GET /api/estado) o al panel, después de contestarle. Nada de aquí puede tardar ni hacer fallar esa respuesta.
 *
 *   1. Recuerda el saldo: Stripe vuelve a mandar la factura 14 y 3 días antes de que venza y el día que vence.
 *   2. Concilia: registra las propinas y los anticipos pagados cuyo aviso no llegó.
 *   3. Revisa las facturas vencidas, por si ya se pagaron, y avisa al teléfono de las que no.
 *   4. Vuelve a intentar las facturas del saldo que no pudieron salir.
 *   5. Borra las cotizaciones del panel que nadie pagó, 12 meses después de hechas y con la fecha pasada.
 *   6. Borra lo personal que contestó Vicente en el cuestionario, en el plazo que se le prometió. Es lo único que no espera a la llave de Stripe.
 *
 * Borrar las reservas que nadie pagó (`limpiarReservas`) no espera a esto: corre en todas las visitas.
 * Lo que un día no alcance queda para el siguiente: la conciliación mira 4 días atrás y un recordatorio atrasado se manda
 * después, mientras no haya vencido. Cloudflare permite 50 llamadas por solicitud, así que quien llama manda el entorno con
 * tope (`conTope`) y deja lugar para los avisos al teléfono.
 */
import { modo } from "./_estado.js";
import { stripe, esDelSitio, idDe } from "./_stripe.js";
import { registrarPropina } from "./_propina.js";
import { borrarPersonal } from "./_cuestionario.js";
import { confirmarAnticipo, consultarSaldo, facturarSaldo } from "./_cotizacion.js";
import { FILA } from "./_dias.js";
import { contar, noticias } from "./_noticias.js";
import { SITIO, hoyMexico, sumarDias } from "./_util.js";

/** Días que faltan para que venza la factura en que se vuelve a mandar. */
const RECUERDOS = [0, 3, 14];
/** Contratos por vuelta en cada paso: cada uno gasta dos o tres llamadas. */
const POR_VUELTA = 6;
/** Conciliación: cuántos días atrás y cuántas páginas de 100. La cuenta tiene otros negocios y sus pagos también salen. */
const [DIAS_ATRAS, HOJAS] = [4, 3];
/** Después de estos días de vencido ya no se avisa cada mañana; en el panel sigue por atender. */
const DIAS_VENCIDO = 14;

/** Si el anticipo ya se devolvió, o el banco lo regresó, no se le cobra el saldo aunque nadie haya cancelado el contrato. */
const SIGUE_PAGADO = "devuelto < anticipo AND COALESCE(disputa_estado, '') <> 'lost'";

const anotar = (e) => console.error(e?.message);
const dias = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);

/** Hace la revisión si hoy no se ha hecho. `ajustes` son los que ya leyó quien llama. Nunca falla. */
export async function mantener(env, origen, fondo, ajustes) {
  try {
    const hoy = hoyMexico();
    if (ajustes.mantenimiento !== hoy) await borrarPersonal(env).catch(anotar);
    if (modo(env) === "sin_llave" || !(await tomarDia(env, ajustes, hoy))) return;
    for (const tarea of [recordar, conciliar, vencidos, facturar, limpiarCotizaciones]) await tarea(env, origen, fondo, hoy).catch(anotar);
  } catch (e) {
    anotar(e);
  }
}

/** Aparta el día en una sola instrucción: de dos visitas a la vez, solo una hace la revisión. */
async function tomarDia(env, ajustes, hoy) {
  if (ajustes.mantenimiento === hoy) return false;
  return Boolean(await env.DB.prepare(
    `INSERT INTO ajustes (clave, valor) VALUES ('mantenimiento', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor
     WHERE ajustes.valor < excluded.valor RETURNING valor`,
  ).bind(hoy).first());
}

/**
 * Vuelve a mandar la factura de los saldos por vencer. `recordado` son los días que faltaban en el último correo, contando
 * el primero: si la factura salió hace poco no se repite. Se marca antes de mandarla, y si Stripe no puede, se desmarca.
 */
async function recordar(env, origen, fondo, hoy) {
  const { results } = await env.DB.prepare(
    `SELECT ${FILA} FROM cotizaciones WHERE estado = 'apartada' AND ${SIGUE_PAGADO} AND saldo_pagado IS NULL AND factura IS NOT NULL AND factura_url <> ''
       AND factura_vence BETWEEN ? AND ? ORDER BY factura_vence LIMIT 100`,
  ).bind(hoy, sumarDias(hoy, Math.max(...RECUERDOS))).all();
  const tocan = results.map((c) => ({ c, faltan: dias(hoy, c.factura_vence) }))
    .map((x) => ({ ...x, aviso: RECUERDOS.find((n) => x.faltan <= n) }))
    .filter(({ c, aviso }) => c.recordado === null || c.recordado > aviso).slice(0, POR_VUELTA);
  await Promise.all(tocan.map(async ({ c, faltan, aviso }) => {
    const { c: actual, factura } = await consultarSaldo(env, c, fondo); // a quien ya pagó no se le escribe
    if (actual.saldo_pagado || factura?.status !== "open") return;
    const marcar = (valor, previo) => env.DB.prepare(
      "UPDATE cotizaciones SET recordado = ? WHERE id = ? AND factura = ? AND recordado IS ? AND estado = 'apartada' AND saldo_pagado IS NULL RETURNING id",
    ).bind(valor, c.id, c.factura, previo).first();
    if (!(await marcar(faltan, c.recordado))) return;
    try {
      await stripe(env, "POST", `/v1/invoices/${factura.id}/send`, {}, { idempotencia: `${SITIO}-recordar-${factura.id}-${aviso}-${hoy}` });
    } catch (e) {
      await marcar(c.recordado, faltan);
      throw e;
    }
  }).map((p) => p.catch(anotar)));
}

/** Páginas de pago completadas y pagadas de los últimos días que no están registradas. */
async function conciliar(env, origen, fondo) {
  const pagadas = [];
  for (let hoja = 0, despues; hoja < HOJAS; hoja++) {
    const { data, has_more: hayMas } = await stripe(env, "GET", "/v1/checkout/sessions", {
      status: "complete", created: { gte: Math.floor(Date.now() / 1000) - DIAS_ATRAS * 86_400 }, limit: 100, starting_after: despues,
    });
    pagadas.push(...data.filter((s) => esDelSitio(s) && s.payment_status === "paid" && ["propina", "anticipo"].includes(s.metadata.tipo)));
    if (!hayMas || !data.length) break;
    despues = data.at(-1).id;
  }
  if (!pagadas.length) return;
  const { results } = await env.DB.prepare(
    `SELECT value AS id FROM json_each(?1) WHERE value IN (SELECT id FROM propinas UNION SELECT pago FROM cotizaciones WHERE pago IS NOT NULL)`,
  ).bind(JSON.stringify(pagadas.map((s) => (s.metadata.tipo === "propina" ? s.id : idDe(s.payment_intent))))).all();
  const registradas = new Set(results.map((r) => r.id));
  // De una en una y primero las más antiguas, por si dos personas pagaron el mismo día.
  for (const s of pagadas.reverse()) {
    const propina = s.metadata.tipo === "propina";
    if (registradas.has(propina ? s.id : idDe(s.payment_intent))) continue;
    await (propina ? registrarPropina(env, s, fondo) : confirmarAnticipo(env, s, origen, fondo)).catch(anotar);
  }
}

/** Pregunta por las facturas vencidas. Solo avisa de las que Stripe confirma que siguen sin pagar. */
async function vencidos(env, origen, fondo, hoy) {
  const { results } = await env.DB.prepare(
    `SELECT ${FILA} FROM cotizaciones WHERE ((estado = 'apartada' AND ${SIGUE_PAGADO}) OR (estado = 'cancelada' AND por_cobrar = 1)) AND saldo_pagado IS NULL
       AND factura IS NOT NULL AND factura_vence < ? ORDER BY factura_vence DESC LIMIT ?`,
  ).bind(hoy, POR_VUELTA).all();
  const revisadas = await Promise.all(results.map((c) => consultarSaldo(env, c, fondo).catch(anotar)));
  const deben = revisadas.filter((r) => r && !r.c.saldo_pagado && r.c.factura_vence >= sumarDias(hoy, -DIAS_VENCIDO)).map((r) => r.c);
  if (deben.length) contar(env, fondo, noticias.vencido(deben));
}

/** Facturas que fallaron y Stripe ya no va a reintentar. Hacer una gasta hasta ocho llamadas: van de una en una y al final. */
async function facturar(env, origen, fondo) {
  const { results } = await env.DB.prepare(
    `SELECT ${FILA} FROM cotizaciones WHERE factura_fallo IS NOT NULL AND factura_url IS NULL AND saldo_pagado IS NULL AND cliente IS NOT NULL
       AND ((estado = 'apartada' AND ${SIGUE_PAGADO}) OR (estado = 'cancelada' AND por_cobrar = 1)) ORDER BY fecha LIMIT 3`,
  ).all();
  for (const c of results) await facturarSaldo(env, c, origen, fondo).catch(anotar);
}

/** Lo mismo que dice el aviso de privacidad: sin pago no hay nada que conservar. */
const limpiarCotizaciones = (env, origen, fondo, hoy) => env.DB.prepare(
  "DELETE FROM cotizaciones WHERE origen <> 'sitio' AND pago IS NULL AND estado IN ('pendiente','cancelada') AND fecha < ?1 AND creado < ?2",
).bind(hoy, new Date(Date.now() - 365 * 86_400_000).toISOString()).run();
