/* GET /api/panel/datos · todo lo que muestra el panel, en una sola respuesta. */
import { leerAjustes, modo, sugeridos } from "../../_estado.js";
import { tarifasGuardadas, impedimento, valeHasta, describir, PRUEBA } from "../../_tarifas.js";
import { paraPanel } from "../../_cuestionario.js";
import { limpiarReservas, revisarSaldo, vencimiento, pagoFuera } from "../../_cotizacion.js";
import { alCancelar, faltaDevolver, puedeVolver, QUIENES } from "../../_cancelacion.js";
import { CERRADA, VIAJE } from "../../_agenda.js";
import { FILA, LE_QUEDA, fechasDe, diasCortos, diasLargos } from "../../_dias.js";
import { fiscalDe, faltaFiscal } from "../../_fiscal.js";
import { mantener } from "../../_mantenimiento.js";
import * as buzon from "../../_propuesta.js";
import { stripe, conTope } from "../../_stripe.js";
import { json, manejar, hoyMexico, inicioDia, sumarDias, enSegundoPlano } from "../../_util.js";

const COTIZACION = `id, creado, origen, nombre, correo, telefono, fecha, hora, lugar, region, formato, horas, musicos, sonido, detalle, moneda, total, anticipo, total - anticipo AS saldo,
  idioma, estado, aceptado, condiciones, sesion, pago, anticipo_pagado, factura, factura_url, factura_vence, saldo_pagado, por_cobrar, cancelo, por_devolver, compensar, saldo_pago,
  devuelto_el, devuelto, disputa, disputa_estado, disputa_vence, saldo_devuelto, saldo_disputa, saldo_disputa_estado, saldo_disputa_vence, fiscal,
  ${FILA.slice(FILA.indexOf("("))}`;

/** Reservas del sitio que nadie ha pagado: cualquiera puede crearlas, así que tienen su propio cupo en la lista. */
const SIN_PAGAR = "(origen = 'sitio' AND estado = 'pendiente')";

/** Devuelto hace poco (?1) o con una reclamación por contestar: tiene que verse aunque sea antiguo. `de` como en _devolucion.js. */
const porAtender = (...prefijos) => `(devuelto_el >= ?1 OR ${prefijos.map((de) => `${de}disputa_estado LIKE '%needs_response'`).join(" OR ")})`;
/** Cuántos días se queda en «Por atender» una devolución; los mismos que DIAS_DEVUELTO en panel.js. */
const DIAS_DEVUELTO = 14;
/** Lo que queda de una propina: sin lo devuelto y, si el banco le dio la razón a quien pagó, nada. */
const NETO = "(CASE WHEN disputa_estado = 'lost' THEN 0 ELSE importe - devuelto END)";

/** Con los cobros encendidos, ¿Stripe pausó la cuenta? Si no responde, no se alarma a nadie. */
const cuentaPausada = async (env, ajustes) => modo(env) === "real" && ajustes.cobros === "si"
  && stripe(env, "GET", "/v1/account").then((cuenta) => cuenta.charges_enabled === false, () => false);

/** Antes de decir que un saldo vence o venció, confirma en Stripe que no esté pagado; primero los de eventos que no han pasado. */
async function revisarSaldos(env, hoy, fondo) {
  const { results } = await env.DB.prepare(
    `SELECT ${FILA} FROM cotizaciones WHERE (estado = 'apartada' OR por_cobrar = 1) AND saldo_pagado IS NULL AND factura IS NOT NULL AND factura_vence <= ? ORDER BY fecha < ?, factura_vence LIMIT 10`,
  ).bind(sumarDias(hoy, 21), hoy).all(); // los mismos días que DIAS_AVISO en panel.js
  await Promise.all(results.map((c) => revisarSaldo(env, c, fondo)));
}

/**
 * ¿El sitio dejó de recibir solicitudes, o está por dejar? Cuántas caben y cuáles cuentan aparte lo dice `_propuesta.js`, que es
 * de donde lo toma /api/propuesta para cortar. Solo van las que ya pasaron de cuatro quintas partes.
 */
async function buzones(env) {
  const { TOPES, APARTE } = buzon;
  if (!TOPES || !APARTE) return [];
  const { results } = await env.DB.prepare(
    `SELECT para IN (SELECT value FROM json_each(?1)) AS aparte, COUNT(*) AS todas, SUM(creado >= ?2) AS hoy FROM propuestas WHERE atendida IS NULL GROUP BY aparte`,
  ).bind(JSON.stringify(APARTE), new Date(Date.now() - 86_400_000).toISOString()).all();
  return results.map(({ aparte, todas, hoy }) => ({ aparte: aparte === 1, todas, hoy, lleno: todas >= TOPES.total || hoy >= TOPES.dia, cerca: todas >= TOPES.total * 0.8 || hoy >= TOPES.dia * 0.8 }))
    .filter((b) => b.cerca);
}

/** Todos sus días, cómo se dicen en el idioma del cliente y, si son varios, su renglón en español. */
function enDias(q) {
  const fechas = fechasDe(q);
  return { fechas, dicho: diasCortos(fechas, q.idioma), ...(fechas.length > 1 && { cuando: diasLargos(fechas, "es") }) };
}

export const onRequestGet = manejar(async (contexto) => {
  const { request, env, data } = contexto;
  const hoy = hoyMexico();
  const origen = new URL(request.url).origin;
  const db = env.DB;
  const fondo = enSegundoPlano(contexto);
  const [ajustes, propuestas, llenos] = await Promise.all([leerAjustes(env), buzon.leerPropuestas(env), buzones(env).catch(() => [])]);
  fondo(buzon.limpiarPropuestas(env));
  // Lo que solo sabe Stripe. Si tarda más de 6 segundos el panel abre con lo guardado, y se verá en la siguiente lectura.
  const deStripe = Promise.all([cuentaPausada(env, ajustes), revisarSaldos(env, hoy, fondo), limpiarReservas(env, origen, fondo)]);
  fondo(deStripe);
  // La revisión del día no se espera, y se le deja lugar a lo de arriba entre las 50 llamadas que permite Cloudflare.
  fondo(mantener(conTope(env, 20), origen, fondo, ajustes));
  const reciente = inicioDia(sumarDias(hoy, -DIAS_DEVUELTO));
  const [pausada] = await Promise.race([deStripe, new Promise((r) => { setTimeout(r, 6000, [false]); })]);
  const [sumas, propinas, cotizaciones, bloqueos, conciertos, dispositivos, cuestionario] = (await db.batch([
    db.prepare(
      `SELECT moneda, COUNT(*) AS n, SUM(${NETO}) AS total, SUM(CASE WHEN creado >= ?1 THEN ${NETO} ELSE 0 END) AS mes,
         SUM(CASE WHEN creado >= ?2 THEN ${NETO} ELSE 0 END) AS hoy FROM propinas GROUP BY moneda`,
    ).bind(inicioDia(`${hoy.slice(0, 7)}-01`), inicioDia(hoy)),
    db.prepare(
      `SELECT id, creado, importe, moneda, nombre, mensaje, pago, devuelto, devuelto_el, disputa, disputa_estado, disputa_vence FROM propinas
       WHERE id IN (SELECT id FROM propinas ORDER BY creado DESC, id LIMIT 500) OR ${porAtender("")} ORDER BY creado DESC, id`,
    ).bind(reciente),
    // Los conflictos primero: hay dinero que devolver. Si no caben todas, se quedan las que siguen en pie o por cobrar.
    db.prepare(
      `SELECT ${COTIZACION}, estado = 'pendiente' AND ${CERRADA} AS ocupada FROM cotizaciones WHERE id IN (
         SELECT id FROM cotizaciones WHERE NOT ${SIN_PAGAR}
         ORDER BY estado = 'conflicto' DESC, ((estado <> 'cancelada' AND ${LE_QUEDA("?2")}) OR (por_cobrar = 1 AND saldo_pagado IS NULL) OR (estado = 'cancelada' AND (compensar > 0 OR por_devolver > devuelto + saldo_devuelto)) OR ${porAtender("", "saldo_")}) DESC, creado DESC LIMIT 250)
       OR id IN (SELECT id FROM cotizaciones WHERE ${SIN_PAGAR} ORDER BY creado DESC LIMIT 50)
       ORDER BY estado = 'conflicto' DESC, creado DESC, id`,
    ).bind(reciente, hoy),
    db.prepare("SELECT fecha, motivo, abierto FROM bloqueos WHERE fecha >= ? ORDER BY fecha").bind(hoy),
    db.prepare("SELECT id, fecha, hora, lugar, ciudad, enlace FROM conciertos WHERE fecha >= ? ORDER BY fecha, hora").bind(hoy),
    db.prepare("SELECT id, nombre, creado, visto FROM dispositivos ORDER BY visto DESC, id"),
    db.prepare("SELECT respuestas, actualizado, terminado FROM cuestionario WHERE id = 1"),
  ])).map((r) => r.results);
  const suma = (campo) => Object.fromEntries(["usd", "mxn", "eur"].map((m) => [m, sumas.find((s) => s.moneda === m)?.[campo] || 0]));
  const [c] = cuestionario;
  return json({
    dispositivo: { id: data.dispositivo.id, nombre: data.dispositivo.nombre },
    modo: modo(env),
    cobros: ajustes.cobros === "si",
    pausada,
    hoy,
    propinas: { total: suma("total"), mes: suma("mes"), hoy: suma("hoy"), cuantas: sumas.reduce((n, s) => n + s.n, 0), lista: propinas },
    cotizaciones: cotizaciones.map(({ dias, fiscal, ...q }) => ({
      ...q,
      ...enDias({ ...q, dias }),
      // Pidió factura: lo que mandó y, aparte, lo que falta.
      fiscal: fiscalDe({ fiscal }),
      fiscal_falta: fiscal ? faltaFiscal(fiscalDe({ fiscal }), q.idioma) : [],
      ocupada: q.ocupada === 1, // su día ya no está libre para ella
      // Se guarda en el idioma del cliente; el panel se lee en español.
      detalle: q.formato ? describir("es", q) : q.detalle,
      // Su enlace ya no sirve para pagar aunque el día siga libre.
      caducada: q.estado === "pendiente" && Boolean(impedimento(env, ajustes, q, hoy)),
      vale: valeHasta(q),
      // Lo que toca según quién cancele, y lo que falta devolver si ya se canceló.
      si_cancela: /^(apartada|liquidada)$/.test(q.estado) ? Object.fromEntries(QUIENES.map((quien) => [quien, alCancelar(q, quien, hoy)])) : null,
      fuera: pagoFuera(q), // pagó el anticipo por transferencia o en efectivo
      falta_devolver: faltaDevolver(q),
      puede_volver: puedeVolver(q),
      factura_vence: q.factura_vence || (q.saldo > 0 && q.estado === "pendiente" ? vencimiento(q.fecha, hoy) : null),
      url: `${origen}/cotizacion/?c=${q.id}`,
    })),
    propuestas: propuestas.map((p) => (p.datos.factura ? { ...p, fiscal_falta: faltaFiscal(p.datos, p.idioma) } : p)),
    buzones: llenos,
    bloqueos,
    viaje: VIAJE,
    conciertos,
    ajustes: { correo: ajustes.correo || "", telefono: ajustes.telefono || "", domicilio: ajustes.domicilio || "", propina: sugeridos(ajustes), tarifas: tarifasGuardadas(ajustes), tarifas_prueba: PRUEBA },
    dispositivos: dispositivos.map((d) => ({ ...d, actual: d.id === data.dispositivo.id })),
    cuestionario: c ? paraPanel(c) : null,
    // Sin `vence` es un enlace de antes: vale hasta que se cierre.
    cuestionario_enlace: ajustes.cuestionario_huella ? { vence: ajustes.cuestionario_vence || null } : null,
  });
});
