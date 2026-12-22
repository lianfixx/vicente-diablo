/*
 * DELETE /api/panel/dispositivo {id} · cierra la sesión de un dispositivo y anula los enlaces de acceso sin usar.
 * 409 «ultimo» si no quedaría ninguno con acceso.
 */
import { quitarDispositivo } from "../../_sesion.js";
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestDelete = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  if (typeof id !== "string") throw new Falla("datos", 422);
  await quitarDispositivo(env, id, { enlaces: true });
  return json({ ok: true });
});
