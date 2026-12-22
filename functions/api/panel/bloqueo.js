/* POST /api/panel/bloqueo {desde, hasta?, motivo} · DELETE {fecha} · fechas en que Vicente no está disponible. */
import { json, manejar, leerJSON, texto, fechaReal, sumarDias, Falla } from "../../_util.js";

const MAXIMO = 120;

export const onRequestPost = manejar(async ({ request, env }) => {
  const d = await leerJSON(request);
  const hasta = d.hasta || d.desde;
  if (!fechaReal(d.desde) || !fechaReal(hasta) || hasta < d.desde || hasta > sumarDias(d.desde, MAXIMO - 1)) throw new Falla("datos", 422);
  const motivo = texto(d.motivo, 120);
  const fechas = [];
  for (let f = d.desde; f <= hasta; f = sumarDias(f, 1)) fechas.push(f);
  const alta = env.DB.prepare("INSERT INTO bloqueos (fecha, motivo) VALUES (?, ?) ON CONFLICT (fecha) DO UPDATE SET motivo = excluded.motivo");
  await env.DB.batch(fechas.map((f) => alta.bind(f, motivo)));
  return json({ ok: true, dias: fechas.length });
});

export const onRequestDelete = manejar(async ({ request, env }) => {
  const { fecha } = await leerJSON(request);
  if (!fechaReal(fecha)) throw new Falla("datos", 422);
  await env.DB.prepare("DELETE FROM bloqueos WHERE fecha = ?").bind(fecha).run();
  return json({ ok: true });
});
