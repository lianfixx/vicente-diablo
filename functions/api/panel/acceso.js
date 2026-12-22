/* POST /api/panel/acceso {nombre} · enlace de un solo uso (24 h) para otro dispositivo o persona. */
import { crearEnlace } from "../../_sesion.js";
import { json, manejar, leerJSON, texto, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const nombre = texto((await leerJSON(request)).nombre, 60);
  if (!nombre) throw new Falla("datos", 422, { campos: ["nombre"] });
  return json({ url: await crearEnlace(env, new URL(request.url).origin, nombre) });
});
