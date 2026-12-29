/*
 * POST /api/panel/concierto · anuncia una presentación pública en la portada. DELETE {id} la quita.
 * `antes` y `despues` (0 a 7) son días de viaje: se cierran los que estén libres, también los de una temporada en Europa, y
 * `ocupados` dice cuáles se quedaron como estaban.
 */
import { cerrarPaginas } from "../../_cotizacion.js";
import { ocupada } from "../../_agenda.js";
import { json, manejar, leerJSON, texto, fechaReal, horaValida, hoyMexico, sumarDias, aleatorio, enSegundoPlano, Falla } from "../../_util.js";

/** Solo direcciones https: nada de «javascript:» en la portada. */
function enlaceSeguro(v) {
  if (v === undefined || v === null || v === "") return "";
  try {
    const u = new URL(String(v).trim());
    return u.protocol === "https:" && u.href.length <= 500 ? u.href : null;
  } catch {
    return null;
  }
}

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const d = await leerJSON(request);
  const [hora, lugar, ciudad, enlace] = [texto(d.hora, 5), texto(d.lugar, 120), texto(d.ciudad, 80), enlaceSeguro(d.enlace)];
  const { antes = 0, despues = 0 } = d;
  const hoy = hoyMexico();
  const fueraDeRango = (n) => !Number.isInteger(n) || n < 0 || n > 7;
  const campos = [
    !(fechaReal(d.fecha) && d.fecha >= hoy) && "fecha",
    hora && !horaValida(hora) && "hora",
    lugar.length < 2 && "lugar",
    ciudad.length < 2 && "ciudad",
    enlace === null && "enlace",
    fueraDeRango(antes) && "antes",
    fueraDeRango(despues) && "despues",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  const id = aleatorio(9);
  const [primero, ultimo] = [sumarDias(d.fecha, -antes), sumarDias(d.fecha, despues)];
  const viaje = [];
  for (let f = primero; f <= ultimo; f = sumarDias(f, 1)) if (f !== d.fecha && f >= hoy) viaje.push(f);
  const bloquear = env.DB.prepare(
    `INSERT INTO bloqueos (fecha, motivo) SELECT ?1, ?2 WHERE NOT ${ocupada("?1")}
     ON CONFLICT (fecha) DO UPDATE SET motivo = excluded.motivo, abierto = '' RETURNING fecha`,
  );
  const [, ...altas] = await env.DB.batch([
    env.DB.prepare("INSERT INTO conciertos (id, fecha, hora, lugar, ciudad, enlace) VALUES (?, ?, ?, ?, ?, ?)").bind(id, d.fecha, hora, lugar, ciudad, enlace),
    ...viaje.map((f) => bloquear.bind(f, `Viaje a ${ciudad}`)),
  ]);
  // Quien estuviera por pagar esos días ya no puede. El del concierto, solo en el sitio: en las del panel, Vicente decidió hacer las dos cosas.
  enSegundoPlano(contexto)(cerrarPaginas(env, primero, ultimo));
  return json({ ok: true, id, viaje: viaje.filter((_, i) => altas[i].results.length), ocupados: viaje.filter((_, i) => !altas[i].results.length) });
});

export const onRequestDelete = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  if (typeof id !== "string") throw new Falla("datos", 422);
  await env.DB.prepare("DELETE FROM conciertos WHERE id = ?").bind(id).run();
  return json({ ok: true });
});
