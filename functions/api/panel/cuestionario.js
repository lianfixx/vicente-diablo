/*
 * POST /api/panel/cuestionario {} · enlace nuevo para que Vicente responda; vale 60 días y el anterior deja de servir.
 * DELETE · cierra el enlace. Las respuestas se quedan. Con {personal: true} borra lo personal que contestó, y el enlace sigue como estaba.
 */
import { borrarPersonal } from "../../_cuestionario.js";
import { guardarAjuste } from "../../_estado.js";
import { json, manejar, leerJSON, aleatorio, huella, hoyMexico, sumarDias, Falla } from "../../_util.js";

const DIAS = 60;

export const onRequestPost = manejar(async ({ request, env }) => {
  const token = aleatorio(32);
  const vence = sumarDias(hoyMexico(), DIAS);
  await env.DB.batch([guardarAjuste(env, "cuestionario_huella", await huella(token)), guardarAjuste(env, "cuestionario_vence", vence),
    // Lo dejó a medias y ya se borró: con el enlace nuevo se le vuelve a preguntar.
    env.DB.prepare("UPDATE cuestionario SET respuestas = json_remove(respuestas, '$._borrado', '$._borradas') WHERE terminado IS NULL")]);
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
