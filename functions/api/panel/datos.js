/* GET /api/panel/datos · todo lo que muestra el panel, en una sola respuesta. */
import { leerAjustes, modo, sugeridos } from "../../_estado.js";
import { tarifasGuardadas, impedimento, describir, PRUEBA } from "../../_tarifas.js";
import { vencimiento } from "../../_cotizacion.js";
import { json, manejar, hoyMexico, inicioDia } from "../../_util.js";

const COTIZACION = `id, creado, origen, nombre, correo, telefono, fecha, hora, lugar, region, formato, horas, musicos, detalle, moneda, total, anticipo, total - anticipo AS saldo,
  idioma, estado, aceptado, sesion, pago, anticipo_pagado, factura, factura_url, factura_vence, saldo_pagado`;

/** Reservas del sitio que nadie ha pagado: cualquiera puede crearlas, así que tienen su propio cupo en la lista. */
const SIN_PAGAR = "(origen = 'sitio' AND estado = 'pendiente')";

export const onRequestGet = manejar(async ({ request, env, data }) => {
  const hoy = hoyMexico();
  const origen = new URL(request.url).origin;
  const db = env.DB;
  const [ajustes, [sumas, propinas, cotizaciones, bloqueos, conciertos, dispositivos, cuestionario]] = await Promise.all([
    leerAjustes(env),
    db.batch([
      db.prepare(
        `SELECT moneda, COUNT(*) AS n, SUM(importe) AS total, SUM(CASE WHEN creado >= ?1 THEN importe ELSE 0 END) AS mes,
           SUM(CASE WHEN creado >= ?2 THEN importe ELSE 0 END) AS hoy FROM propinas GROUP BY moneda`,
      ).bind(inicioDia(`${hoy.slice(0, 7)}-01`), inicioDia(hoy)),
      db.prepare("SELECT id, creado, importe, moneda, nombre, mensaje FROM propinas ORDER BY creado DESC, id LIMIT 50"),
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
    ]).then((r) => r.map((x) => x.results)),
  ]);
  const suma = (campo) => Object.fromEntries(["usd", "mxn", "eur"].map((m) => [m, sumas.find((s) => s.moneda === m)?.[campo] || 0]));
  const [c] = cuestionario;
  return json({
    dispositivo: { id: data.dispositivo.id, nombre: data.dispositivo.nombre },
    modo: modo(env),
    cobros: ajustes.cobros === "si",
    hoy,
    propinas: { total: suma("total"), mes: suma("mes"), hoy: suma("hoy"), cuantas: sumas.reduce((n, s) => n + s.n, 0), lista: propinas },
    cotizaciones: cotizaciones.map((q) => ({
      ...q,
      // Se guarda en el idioma del cliente; el panel se lee en español.
      detalle: q.region ? describir("es", q) : q.detalle,
      // Su enlace ya no sirve para pagar aunque el día siga libre.
      caducada: q.estado === "pendiente" && Boolean(impedimento(env, ajustes, q, hoy)),
      factura_vence: q.factura_vence || (q.saldo > 0 && q.estado === "pendiente" ? vencimiento(q.fecha, hoy) : null),
      url: `${origen}/cotizacion/?c=${q.id}`,
    })),
    bloqueos,
    conciertos,
    ajustes: { correo: ajustes.correo || "", propina: sugeridos(ajustes), tarifas: tarifasGuardadas(ajustes), tarifas_prueba: PRUEBA },
    dispositivos: dispositivos.map((d) => ({ ...d, actual: d.id === data.dispositivo.id })),
    cuestionario: c ? { respuestas: JSON.parse(c.respuestas), actualizado: c.actualizado, terminado: c.terminado } : null,
  });
});
