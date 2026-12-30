/*
 * POST /api/panel/cuestionario {} · enlace nuevo para que Vicente responda; vale 60 días y el anterior deja de servir.
 * DELETE · cierra el enlace. Las respuestas se quedan. Con {personal: true} borra lo personal que contestó, y el enlace sigue como estaba.
 */
import { borrarPersonal, SE_QUEDAN } from "../../_cuestionario.js";
import { guardarAjuste } from "../../_estado.js";
import { json, manejar, leerJSON, aleatorio, huella, hoyMexico, sumarDias, Falla } from "../../_util.js";

const DIAS = 60;

export const onRequestPost = manejar(async ({ request, env }) => {
  const token = aleatorio(32);
  const vence = sumarDias(hoyMexico(), DIAS);
  await env.DB.batch([guardarAjuste(env, "cuestionario_huella", await huella(token)), guardarAjuste(env, "cuestionario_vence", vence),
    // Lo dejó a medias y ya se borró: con el enlace nuevo se le vuelve a preguntar.
    env.DB.prepare(`UPDATE cuestionario SET respuestas = json_set(json_remove(respuestas, '$._borrado'), '$._guardadas', json((SELECT json_group_array(key) FROM json_each(cuestionario.respuestas)
      WHERE substr(key, 1, 1) <> '_' AND key NOT IN (SELECT value FROM json_each(?))))) WHERE terminado IS NULL`).bind(JSON.stringify(SE_QUEDAN))]);
  return json({ url: `${new URL(request.url).origin}/cuestionario/#${token}`, vence });
});

export const onRequestDelete = manejar(async ({ request, env }) => {
  if ((await leerJSON(request)).personal === true) {
    if (!(await borrarPersonal(env, { ya: true }))) throw new Falla("estado", 409);
    return json({ ok: true });
  }
  await env.DB.prepare("DELETE FROM ajustes WHERE clave IN ('cuestionario_huella', 'cuestionario_vence')").run();
  return json({ ok: true });
});
