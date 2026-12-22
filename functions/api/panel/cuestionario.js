/* POST /api/panel/cuestionario {} · enlace nuevo para que Vicente responda; el anterior deja de servir. */
import { guardarAjuste } from "../../_estado.js";
import { json, manejar, aleatorio, huella } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const token = aleatorio(32);
  await guardarAjuste(env, "cuestionario_huella", await huella(token)).run();
  return json({ url: `${new URL(request.url).origin}/cuestionario/#${token}` });
});
