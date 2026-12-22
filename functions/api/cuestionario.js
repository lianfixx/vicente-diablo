/*
 * GET | PUT /api/cuestionario · respuestas de Vicente. Se entra con el enlace que se crea en el panel:
 * `Authorization: Bearer <token>`; en D1 solo está la huella del token vigente.
 *
 * PUT {cambios: {pregunta: valor o null}, terminado?: true} · solo lo que cambió en esa ventana, para que dos
 * abiertas a la vez no se borren. Cada pregunta se reemplaza entera; null la quita. Lo terminado no se reabre.
 */
import { json, manejar, leerJSON, esObjeto, huella, ahoraISO, Falla } from "../_util.js";

const MAXIMO = 60 * 1024;

/* json_patch también mezcla por dentro: primero se quitan las preguntas que cambian y luego se ponen completas. */
const MEZCLA = `json_patch(json_patch(cuestionario.respuestas, (SELECT json_group_object(key, NULL) FROM json_each(?1))), ?1)`;

async function exigirToken(request, env) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") || "")?.[1];
  const fila = token && (await env.DB.prepare("SELECT 1 AS si FROM ajustes WHERE clave = 'cuestionario_huella' AND valor = ?").bind(await huella(token)).first());
  if (!fila) throw new Falla("sesion", 401);
}

export const onRequestGet = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const c = await env.DB.prepare("SELECT respuestas, terminado FROM cuestionario WHERE id = 1").first();
  return json({ respuestas: c ? JSON.parse(c.respuestas) : {}, terminado: Boolean(c?.terminado) });
});

export const onRequestPut = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const { cambios, terminado } = await leerJSON(request, MAXIMO);
  if (!esObjeto(cambios)) throw new Falla("datos", 422);
  const ahora = ahoraISO();
  const guardado = await env.DB.prepare(
    `INSERT INTO cuestionario (id, respuestas, actualizado, terminado) VALUES (1, json_patch('{}', ?1), ?2, ?3)
     ON CONFLICT (id) DO UPDATE SET respuestas = ${MEZCLA}, actualizado = excluded.actualizado,
       terminado = COALESCE(cuestionario.terminado, excluded.terminado)
     WHERE length(CAST(${MEZCLA} AS BLOB)) <= ?4 RETURNING id`,
  ).bind(JSON.stringify(cambios), ahora, terminado === true ? ahora : null, MAXIMO).first();
  if (!guardado) throw new Falla("grande", 413);
  return json({ ok: true });
});
