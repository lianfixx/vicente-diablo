/*
 * GET | PUT /api/cuestionario · respuestas de Vicente. Se entra con el enlace que se crea en el panel:
 * `Authorization: Bearer <token>`; en D1 solo está la huella del token vigente.
 */
import { json, manejar, leerJSON, esObjeto, huella, ahoraISO, Falla } from "../_util.js";

const MAXIMO = 60 * 1024;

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
  const { respuestas, terminado } = await leerJSON(request, MAXIMO);
  if (!esObjeto(respuestas)) throw new Falla("datos", 422);
  const ahora = ahoraISO();
  await env.DB.prepare(
    `INSERT INTO cuestionario (id, respuestas, actualizado, terminado) VALUES (1, ?1, ?2, ?3)
     ON CONFLICT (id) DO UPDATE SET respuestas = excluded.respuestas, actualizado = excluded.actualizado,
       terminado = CASE WHEN excluded.terminado IS NULL THEN NULL ELSE COALESCE(cuestionario.terminado, excluded.terminado) END`,
  ).bind(JSON.stringify(respuestas), ahora, terminado === true ? ahora : null).run();
  return json({ ok: true });
});
