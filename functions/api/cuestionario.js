/*
 * GET | PUT /api/cuestionario · respuestas de Vicente. Se entra con el enlace que se crea en el panel:
 * `Authorization: Bearer <token>`; en D1 solo está la huella del token vigente y hasta qué día vale.
 *
 * PUT {cambios: {pregunta: valor o null}, terminado?: true} · solo lo que cambió en esa ventana, para que dos
 * abiertas a la vez no se borren. Cada pregunta se reemplaza entera; null la quita. Lo terminado no se reabre.
 *
 * Lo personal queda atado al aparato donde se escribió, con una cookie de este navegador, y en otro no se abre. Como puede
 * que quien escribe no esté viendo lo que ya había, no se reemplaza: se junta, y un campo se quita mandándolo en null.
 */
import { DIAS_PROMETIDOS, SE_QUEDAN, esPersonal, paraEnlace } from "../_cuestionario.js";
import { json, manejar, leerJSON, esObjeto, aleatorio, huella, ahoraISO, hoyMexico, sumarDias, Falla } from "../_util.js";

const MAXIMO = 200 * 1024;

/* json_patch mezcla por dentro. Lo personal se queda así; lo demás primero se quita y luego se pone completo. */
const MEZCLA = `json_patch(json_patch(cuestionario.respuestas, (SELECT json_group_object(key, NULL) FROM json_each(?1)
  WHERE substr(key, 1, 1) = '_' AND key <> '_de' OR key IN (SELECT value FROM json_each(?6)))), ?1)`;
/* Lo que la pantalla guarda para sí: dónde va y qué dejó a medias. Lo demás que empieza con «_» lo pone solo el servidor. */
const SUYAS = ["_paso", "_medias"];

/* El aparato es una cookie de 120 días que solo viaja a esta dirección. En la base queda su huella. */
const COOKIE = "vd-cuestionario";
async function aparatoDe(request) {
  const suyo = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(request.headers.get("Cookie") || "")?.[1], token = suyo || aleatorio(32), url = new URL(request.url);
  const seguro = url.protocol === "https:" ? " Secure;" : ""; // en http://localhost no hay cookies Secure
  return { aparato: await huella(token), cookie: { "Set-Cookie": `${COOKIE}=${token}; Path=/api/cuestionario; Max-Age=${120 * 86_400}; HttpOnly;${seguro} SameSite=Strict` } };
}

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
  const { aparato, cookie } = await aparatoDe(request);
  const c = await env.DB.prepare("SELECT respuestas, terminado FROM cuestionario WHERE id = 1").first();
  // El último día que puede quedar lo personal, para recordárselo al terminar.
  return json({ respuestas: c ? paraEnlace(c, aparato) : {}, terminado: Boolean(c?.terminado), borra: c?.terminado ? sumarDias(hoyMexico(new Date(c.terminado)), DIAS_PROMETIDOS) : null }, 200, cookie);
});

export const onRequestPut = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const { cambios, terminado } = await leerJSON(request, MAXIMO);
  if (!esObjeto(cambios)) throw new Falla("datos", 422);
  const { aparato, cookie } = await aparatoDe(request);
  const { de, borrado } = await env.DB.prepare("SELECT json_extract(respuestas, '$._de') AS de, json_extract(respuestas, '$._borrado') AS borrado FROM cuestionario WHERE id = 1").first() || {};
  const deQuien = JSON.parse(de || "{}"), noQuitadas = [];
  for (const k of Object.keys(cambios)) {
    if (k.startsWith("_")) { if (!SUYAS.includes(k)) delete cambios[k]; }
    // Lo personal ya borrado no vuelve a entrar, aunque lo mande una pestaña que se quedó abierta o el respaldo de un teléfono. Desde otro aparato no se quita lo que ahí no se ve.
    else if (esPersonal(k) && (borrado || (cambios[k] === null && deQuien[k] && deQuien[k] !== aparato))) { if (!borrado) noQuitadas.push(k); delete cambios[k]; }
    // Lo que se escribió desde dos aparatos no se abre en ninguno.
    else if (esPersonal(k)) deQuien[k] = cambios[k] === null ? null : [undefined, aparato].includes(deQuien[k]) ? aparato : "varios";
  }
  const ahora = ahoraISO();
  // Pasar de una pregunta a otra guarda solo dónde va (`_paso`): eso no es cambiar una respuesta.
  const contesto = Object.keys(cambios).some((k) => !k.startsWith("_"));
  const guardado = await env.DB.prepare(
    `INSERT INTO cuestionario (id, respuestas, actualizado, terminado) VALUES (1, json_patch('{}', ?1), ?2, ?3)
     ON CONFLICT (id) DO UPDATE SET respuestas = ${MEZCLA}, actualizado = CASE WHEN ?5 THEN excluded.actualizado ELSE cuestionario.actualizado END,
       terminado = COALESCE(cuestionario.terminado, excluded.terminado)
     WHERE length(CAST(${MEZCLA} AS BLOB)) <= ?4 RETURNING id`,
  ).bind(JSON.stringify({ ...cambios, ...(Object.keys(deQuien).length && { _de: deQuien }) }), ahora, terminado === true ? ahora : null, MAXIMO, contesto ? 1 : 0, JSON.stringify(SE_QUEDAN)).first();
  if (!guardado) throw new Falla("grande", 413);
  return json({ ok: true, ...(noQuitadas.length && { no_quitadas: noQuitadas }) }, 200, cookie);
});
