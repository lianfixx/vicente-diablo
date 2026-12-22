/* POST /api/panel/entrar {token} · cambia un enlace de un solo uso por la cookie de este dispositivo. */
import { usarEnlace, ponerCookie } from "../../_sesion.js";
import { ritmo } from "../../_ritmo.js";
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  await ritmo(request, env, "entrar");
  const sesion = await usarEnlace(env, (await leerJSON(request)).token);
  if (!sesion) throw new Falla("enlace", 401);
  return json({ ok: true }, 200, { "Set-Cookie": ponerCookie(new URL(request.url), sesion) });
});
