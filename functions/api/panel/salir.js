/* POST /api/panel/salir · cierra la sesión de este dispositivo; 409 «ultimo» si no hay otro con acceso. */
import { ponerCookie, quitarDispositivo } from "../../_sesion.js";
import { json, manejar } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env, data }) => {
  // Los enlaces sin usar se conservan: es normal crear el del teléfono nuevo y salir del viejo antes de abrirlo.
  await quitarDispositivo(env, data.dispositivo.id);
  return json({ ok: true }, 200, { "Set-Cookie": ponerCookie(new URL(request.url), "") });
});
