/*
 * Vicente Diablo · agenda: qué días se pueden vender y en qué zona. La regla vive solo aquí y en SQL, para que
 * reservar, abrir el pago y confirmarlo la apliquen dentro de la misma instrucción que guarda el cambio.
 *
 * Un compromiso es una reserva pagada, un concierto o un día bloqueado. Las cotizaciones del panel solo dependen de lo
 * vendido y lo bloqueado esos mismos días: con el viaje, la temporada y los conciertos, Vicente ya decidió al hacerlas.
 * Una contratación puede tener varios días (_dias.js): todos cuentan, y todos se revisan en la misma instrucción.
 */
import { sumarDias } from "./_util.js";

/** Días que ocupa el viaje, antes y después, según la zona. */
export const VIAJE = { costa: 0, mexico: 1, europa: 0 };
const CON_VIAJE = Object.entries(VIAJE).filter(([, n]) => n > 0);
const VIAJE_MAXIMO = Math.max(...Object.values(VIAJE));

/** Lo que puede decir `bloqueos.abierto`. Europa solo se vende en los días en que Vicente está allá. */
export const ABIERTOS = ["", "europa"];

const PAGADA = "IN ('apartada','liquidada')";
/** Todos los días vendidos, uno por renglón, con el contrato y la zona a los que pertenecen. */
const VENDIDOS = `(SELECT p.id, p.fecha, p.region FROM cotizaciones p WHERE p.estado ${PAGADA}
  UNION ALL SELECT p.id, d.fecha, p.region FROM cotizacion_dias d JOIN cotizaciones p ON p.id = d.cotizacion WHERE p.estado ${PAGADA})`;
const cerca = (fecha, n) => `BETWEEN date(${fecha}, '-${n} days') AND date(${fecha}, '+${n} days')`;

/** Condición SQL: ese día ya se vendió o Vicente lo cerró. `suyo` es el contrato que se está cambiando: sus propios días no le estorban. */
export const ocupada = (fecha, suyo) => `(EXISTS (SELECT 1 FROM ${VENDIDOS} o WHERE o.fecha = ${fecha}${suyo ? ` AND o.id <> ${suyo}` : ""})
  OR EXISTS (SELECT 1 FROM bloqueos b WHERE b.fecha = ${fecha} AND b.abierto = ''))`;

/** Condición SQL: ese día no se puede reservar desde el sitio en esa zona. */
const cerradaEnSitio = (fecha, zona) => `(${[
  ocupada(fecha),
  `EXISTS (SELECT 1 FROM conciertos k WHERE k.fecha = ${fecha})`,
  // Mientras está en Europa solo se vende allá, y allá solo se vende mientras está.
  `(${zona} = 'europa') <> EXISTS (SELECT 1 FROM bloqueos t WHERE t.fecha = ${fecha} AND t.abierto = 'europa')`,
  // Ese día viaja por otra reserva pagada.
  ...CON_VIAJE.map(([z, n]) => `EXISTS (SELECT 1 FROM ${VENDIDOS} v WHERE v.region = '${z}' AND v.fecha ${cerca(fecha, n)})`),
  // Los días en que viajaría por esta tienen otro compromiso; estar en Europa también lo es.
  ...CON_VIAJE.map(([z, n]) => `(${zona} = '${z}' AND (EXISTS (SELECT 1 FROM ${VENDIDOS} w WHERE w.fecha ${cerca(fecha, n)})
    OR EXISTS (SELECT 1 FROM bloqueos w WHERE w.fecha ${cerca(fecha, n)}) OR EXISTS (SELECT 1 FROM conciertos w WHERE w.fecha ${cerca(fecha, n)})))`),
].join("\n  OR ")})`;

/** Condición SQL sobre una fila pendiente de `cotizaciones`: alguno de sus días ya no está libre para ella. */
export const CERRADA = `(${ocupada("cotizaciones.fecha")}
  OR EXISTS (SELECT 1 FROM cotizacion_dias x WHERE x.cotizacion = cotizaciones.id AND ${ocupada("x.fecha")})
  OR (cotizaciones.origen = 'sitio' AND ${cerradaEnSitio("cotizaciones.fecha", "cotizaciones.region")}))`;
/** Lo mismo para una reserva del sitio que todavía no se guarda: la fecha va en ?1 y la zona en ?2. */
export const CERRADA_NUEVA = cerradaEnSitio("?1", "?2");

const cierto = async (consulta) => Boolean((await consulta.first())?.si);
/** De una lista de días, los que ya están apartados o bloqueados. Es la regla de las cotizaciones del panel. */
export const diasOcupados = async (env, fechas, suyo = "") => (await env.DB.prepare(
  `SELECT j.value AS fecha FROM json_each(?1) j WHERE ${ocupada("j.value", "?2")} ORDER BY j.value`,
).bind(JSON.stringify(fechas), suyo).all()).results.map((x) => x.fecha);
/** ¿Una reserva del sitio en esa zona ya no cabe ese día? */
export const fechaCerrada = (env, fecha, zona) => cierto(env.DB.prepare(`SELECT ${CERRADA_NUEVA} AS si`).bind(fecha, zona));
/** ¿Ya no se puede pagar el anticipo de esta cotización porque alguno de sus días se ocupó? */
export const diaOcupado = (env, c) => cierto(env.DB.prepare(`SELECT ${CERRADA} AS si FROM cotizaciones WHERE id = ?`).bind(c.id));

/**
 * La agenda para la portada, de hoy en adelante: `ocupadas` son los días cerrados para todos, con los de viaje de lo ya
 * pagado; `comprometidas`, los que tienen un compromiso, sin contar viajes; `temporada`, los que solo se venden en Europa.
 * Con eso repite la regla de arriba: ni en `ocupadas` ni, en los días de viaje de su zona, en `comprometidas`.
 */
export async function agendaPublica(env, hoy) {
  const { results } = await env.DB.prepare(
    `SELECT fecha, region AS zona, '' AS abierto FROM ${VENDIDOS} WHERE fecha >= ?1
     UNION SELECT fecha, '', '' FROM conciertos WHERE fecha >= ?1
     UNION SELECT fecha, '', abierto FROM bloqueos WHERE fecha >= ?1 ORDER BY fecha LIMIT 1000`,
  ).bind(sumarDias(hoy, -VIAJE_MAXIMO)).all();
  const [ocupadas, comprometidas, temporada] = [new Set(), new Set(), new Set()];
  for (const { fecha, zona, abierto } of results) {
    comprometidas.add(fecha);
    if (abierto) { temporada.add(fecha); continue; }
    const n = VIAJE[zona] || 0;
    for (let i = -n; i <= n; i++) ocupadas.add(sumarDias(fecha, i));
  }
  const lista = (dias) => [...dias].filter((f) => f >= hoy).sort();
  return { ocupadas: lista(ocupadas), comprometidas: lista(comprometidas), temporada: lista(temporada).filter((f) => !ocupadas.has(f)) };
}
