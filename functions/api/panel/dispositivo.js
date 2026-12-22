/* DELETE /api/panel/dispositivo {id} · cierra la sesión de un dispositivo. */
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestDelete = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  if (typeof id !== "string") throw new Falla("datos", 422);
  await env.DB.prepare("DELETE FROM dispositivos WHERE id = ?").bind(id).run();
  return json({ ok: true });
});
