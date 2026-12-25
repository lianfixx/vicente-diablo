/*
 * POST /api/panel/cuestionario {} · enlace nuevo para que Vicente responda; vale 60 días y el anterior deja de servir.
 * DELETE · cierra el enlace. Las respuestas se quedan.
 */
import { guardarAjuste } from "../../_estado.js";
import { json, manejar, aleatorio, huella, hoyMexico, sumarDias } from "../../_util.js";

const DIAS = 60;

export const onRequestPost = manejar(async ({ request, env }) => {
  const token = aleatorio(32);
  const vence = sumarDias(hoyMexico(), DIAS);
  await env.DB.batch([guardarAjuste(env, "cuestionario_huella", await huella(token)), guardarAjuste(env, "cuestionario_vence", vence)]);
  return json({ url: `${new URL(request.url).origin}/cuestionario/#${token}`, vence });
});

export const onRequestDelete = manejar(async ({ env }) => {
  await env.DB.prepare("DELETE FROM ajustes WHERE clave IN ('cuestionario_huella', 'cuestionario_vence')").run();
  return json({ ok: true });
});
