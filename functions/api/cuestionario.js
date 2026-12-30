/*
 * GET | PUT /api/cuestionario · respuestas de Vicente. Se entra con el enlace que se crea en el panel:
 * `Authorization: Bearer <token>`; en D1 solo está la huella del token vigente y hasta qué día vale.
 *
 * PUT {cambios: {pregunta: valor o null}, terminado?: true} · solo lo que cambió en esa ventana, para que dos
 * abiertas a la vez no se borren. Cada pregunta se reemplaza entera; null la quita. Lo terminado no se reabre.
 */
import { DIAS_PROMETIDOS, esPersonal, paraEnlace } from "../_cuestionario.js";
import { json, manejar, leerJSON, esObjeto, huella, ahoraISO, hoyMexico, sumarDias, Falla } from "../_util.js";

const MAXIMO = 160 * 1024;

/* json_patch también mezcla por dentro: primero se quitan las preguntas que cambian y luego se ponen completas. */
const MEZCLA = `json_patch(json_patch(cuestionario.respuestas, (SELECT json_group_object(key, NULL) FROM json_each(?1))), ?1)`;

async function exigirToken(request, env) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") || "")?.[1];
  // Los enlaces de antes no guardaron vencimiento: siguen valiendo hasta que se cierren.
  const fila = token && (await env.DB.prepare(
    `SELECT 1 AS si FROM ajustes WHERE clave = 'cuestionario_huella' AND valor = ?
       AND NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'cuestionario_vence' AND valor < ?)`,
  ).bind(await huella(token), hoyMexico()).first());
  if (!fila) throw new Falla("sesion", 401);
}

export const onRequestGet = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const c = await env.DB.prepare("SELECT respuestas, terminado FROM cuestionario WHERE id = 1").first();
  // El último día que puede quedar lo personal, para recordárselo al terminar.
  return json({ respuestas: c ? paraEnlace(c) : {}, terminado: Boolean(c?.terminado), borra: c?.terminado ? sumarDias(hoyMexico(new Date(c.terminado)), DIAS_PROMETIDOS) : null });
});

export const onRequestPut = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const { cambios, terminado } = await leerJSON(request, MAXIMO);
  if (!esObjeto(cambios)) throw new Falla("datos", 422);
  // Lo personal que ya se borró no vuelve a entrar, aunque lo mande una pestaña que se quedó abierta o el respaldo de un teléfono.
  if (await env.DB.prepare("SELECT 1 AS si FROM cuestionario WHERE json_extract(respuestas, '$._borrado') IS NOT NULL").first()) for (const k of Object.keys(cambios)) if (esPersonal(k)) delete cambios[k];
  const ahora = ahoraISO();
  // Pasar de una pregunta a otra guarda solo dónde va (`_paso`): eso no es cambiar una respuesta.
  const contesto = Object.keys(cambios).some((k) => !k.startsWith("_"));
  const guardado = await env.DB.prepare(
    `INSERT INTO cuestionario (id, respuestas, actualizado, terminado) VALUES (1, json_patch('{}', ?1), ?2, ?3)
     ON CONFLICT (id) DO UPDATE SET respuestas = ${MEZCLA}, actualizado = CASE WHEN ?5 THEN excluded.actualizado ELSE cuestionario.actualizado END,
       terminado = COALESCE(cuestionario.terminado, excluded.terminado)
     WHERE length(CAST(${MEZCLA} AS BLOB)) <= ?4 RETURNING id`,
  ).bind(JSON.stringify(cambios), ahora, terminado === true ? ahora : null, MAXIMO, contesto ? 1 : 0).first();
  if (!guardado) throw new Falla("grande", 413);
  return json({ ok: true });
});
