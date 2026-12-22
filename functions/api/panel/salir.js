/* POST /api/panel/salir · cierra la sesión de este dispositivo. */
import { ponerCookie } from "../../_sesion.js";
import { json, manejar } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env, data }) => {
  await env.DB.prepare("DELETE FROM dispositivos WHERE id = ?").bind(data.dispositivo.id).run();
  return json({ ok: true }, 200, { "Set-Cookie": ponerCookie(new URL(request.url), "") });
});
