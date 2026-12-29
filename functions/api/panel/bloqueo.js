/*
 * POST /api/panel/bloqueo {desde, hasta?, motivo, abierto?} · DELETE {fecha} · días en que Vicente no está disponible.
 * Con `abierto: "europa"` está allá: esos días se pueden reservar en Europa y en ningún otro lado. Un día que ya estaba
 * cerrado para todos sigue así, y `cerrados` dice cuáles son.
 */
import { cerrarPaginas } from "../../_cotizacion.js";
import { ABIERTOS } from "../../_agenda.js";
import { json, manejar, leerJSON, texto, fechaReal, sumarDias, enSegundoPlano, Falla } from "../../_util.js";

const MAXIMO = 120;

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const d = await leerJSON(request);
  const hasta = d.hasta || d.desde;
  if (!fechaReal(d.desde) || !fechaReal(hasta) || hasta < d.desde || hasta > sumarDias(d.desde, MAXIMO - 1) || !ABIERTOS.includes(d.abierto ?? "")) throw new Falla("datos", 422);
  const [motivo, abierto] = [texto(d.motivo, 120), d.abierto ?? ""];
  const fechas = [];
  for (let f = d.desde; f <= hasta; f = sumarDias(f, 1)) fechas.push(f);
  const alta = env.DB.prepare(
    `INSERT INTO bloqueos (fecha, motivo, abierto) VALUES (?, ?, ?) ON CONFLICT (fecha) DO UPDATE SET abierto = excluded.abierto,
       motivo = CASE WHEN excluded.motivo = '' AND excluded.abierto = bloqueos.abierto THEN bloqueos.motivo ELSE excluded.motivo END
     WHERE excluded.abierto = '' OR bloqueos.abierto <> '' RETURNING fecha`,
  );
  const altas = await env.DB.batch(fechas.map((f) => alta.bind(f, motivo, abierto)));
  const cerrados = fechas.filter((_, i) => !altas[i].results.length);
  // Quien estuviera por pagar uno de esos días ya no puede.
  enSegundoPlano(contexto)(cerrarPaginas(env, d.desde, hasta));
  return json({ ok: true, dias: fechas.length - cerrados.length, cerrados });
});

export const onRequestDelete = manejar(async (contexto) => {
  const { request, env } = contexto;
  const { fecha } = await leerJSON(request);
  if (!fechaReal(fecha)) throw new Falla("datos", 422);
  await env.DB.prepare("DELETE FROM bloqueos WHERE fecha = ?").bind(fecha).run();
  // Sin la temporada, ese día ya no se vende en Europa.
  enSegundoPlano(contexto)(cerrarPaginas(env, fecha));
  return json({ ok: true });
});
