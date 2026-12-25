/* GET /api/panel/datos · todo lo que muestra el panel, en una sola respuesta. */
import { leerAjustes, modo, sugeridos } from "../../_estado.js";
import { tarifasGuardadas, impedimento, valeHasta, describir, PRUEBA } from "../../_tarifas.js";
import { limpiarReservas, revisarSaldo, vencimiento } from "../../_cotizacion.js";
import { stripe } from "../../_stripe.js";
import { json, manejar, hoyMexico, inicioDia, sumarDias, enSegundoPlano } from "../../_util.js";

const COTIZACION = `id, creado, origen, nombre, correo, telefono, fecha, hora, lugar, region, formato, horas, musicos, detalle, moneda, total, anticipo, total - anticipo AS saldo,
  idioma, estado, aceptado, sesion, pago, anticipo_pagado, factura, factura_url, factura_vence, saldo_pagado`;

/** Reservas del sitio que nadie ha pagado: cualquiera puede crearlas, así que tienen su propio cupo en la lista. */
const SIN_PAGAR = "(origen = 'sitio' AND estado = 'pendiente')";

/** Con los cobros encendidos, ¿Stripe pausó la cuenta? Si no responde, no se alarma a nadie. */
const cuentaPausada = async (env, ajustes) => modo(env) === "real" && ajustes.cobros === "si"
  && stripe(env, "GET", "/v1/account").then((cuenta) => cuenta.charges_enabled === false, () => false);

/** Antes de decir que un saldo vence o venció, confirma en Stripe que no esté pagado; primero los de eventos que no han pasado. */
async function revisarSaldos(env, hoy) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM cotizaciones WHERE estado = 'apartada' AND factura IS NOT NULL AND factura_vence <= ? ORDER BY fecha < ?, factura_vence LIMIT 10",
  ).bind(sumarDias(hoy, 21), hoy).all(); // los mismos días que DIAS_AVISO en panel.js
  await Promise.all(results.map((c) => revisarSaldo(env, c)));
}

export const onRequestGet = manejar(async (contexto) => {
  const { request, env, data } = contexto;
  const hoy = hoyMexico();
  const origen = new URL(request.url).origin;
  const db = env.DB;
  const ajustes = await leerAjustes(env);
  // Lo que solo sabe Stripe. Si tarda más de 6 segundos el panel abre con lo guardado, y se verá en la siguiente lectura.
  const deStripe = Promise.all([cuentaPausada(env, ajustes), revisarSaldos(env, hoy), limpiarReservas(env, origen)]);
  enSegundoPlano(contexto)(deStripe);
  const [pausada] = await Promise.race([deStripe, new Promise((r) => { setTimeout(r, 6000, [false]); })]);
  const [sumas, propinas, cotizaciones, bloqueos, conciertos, dispositivos, cuestionario] = (await db.batch([
    db.prepare(
      `SELECT moneda, COUNT(*) AS n, SUM(importe) AS total, SUM(CASE WHEN creado >= ?1 THEN importe ELSE 0 END) AS mes,
         SUM(CASE WHEN creado >= ?2 THEN importe ELSE 0 END) AS hoy FROM propinas GROUP BY moneda`,
    ).bind(inicioDia(`${hoy.slice(0, 7)}-01`), inicioDia(hoy)),
    db.prepare("SELECT id, creado, importe, moneda, nombre, mensaje FROM propinas ORDER BY creado DESC, id LIMIT 500"),
    // Los conflictos primero: hay dinero que devolver. Si no caben todas, se quedan las que siguen en pie.
    db.prepare(
      `SELECT ${COTIZACION} FROM cotizaciones WHERE id IN (
         SELECT id FROM cotizaciones WHERE NOT ${SIN_PAGAR}
         ORDER BY estado = 'conflicto' DESC, (estado <> 'cancelada' AND fecha >= ?) DESC, creado DESC LIMIT 250)
       OR id IN (SELECT id FROM cotizaciones WHERE ${SIN_PAGAR} ORDER BY creado DESC LIMIT 50)
       ORDER BY estado = 'conflicto' DESC, creado DESC, id`,
    ).bind(hoy),
    db.prepare("SELECT fecha, motivo FROM bloqueos WHERE fecha >= ? ORDER BY fecha").bind(hoy),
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
    cotizaciones: cotizaciones.map((q) => ({
      ...q,
      // Se guarda en el idioma del cliente; el panel se lee en español.
      detalle: q.formato ? describir("es", q) : q.detalle,
      // Su enlace ya no sirve para pagar aunque el día siga libre.
      caducada: q.estado === "pendiente" && Boolean(impedimento(env, ajustes, q, hoy)),
      vale: valeHasta(q),
      factura_vence: q.factura_vence || (q.saldo > 0 && q.estado === "pendiente" ? vencimiento(q.fecha, hoy) : null),
      url: `${origen}/cotizacion/?c=${q.id}`,
    })),
    bloqueos,
    conciertos,
    ajustes: { correo: ajustes.correo || "", propina: sugeridos(ajustes), tarifas: tarifasGuardadas(ajustes), tarifas_prueba: PRUEBA },
    dispositivos: dispositivos.map((d) => ({ ...d, actual: d.id === data.dispositivo.id })),
    cuestionario: c ? { respuestas: JSON.parse(c.respuestas), actualizado: c.actualizado, terminado: c.terminado } : null,
    // Sin `vence` es un enlace de antes: vale hasta que se cierre.
    cuestionario_enlace: ajustes.cuestionario_huella ? { vence: ajustes.cuestionario_vence || null } : null,
  });
});
