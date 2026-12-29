/* POST /api/panel/propuesta {id, atendida} · la marca como atendida o la regresa. DELETE {id} · la borra. */
import { json, manejar, leerJSON, ahoraISO, Falla } from "../../_util.js";

const exigirId = (id) => { if (typeof id !== "string") throw new Falla("datos", 422); };

export const onRequestPost = manejar(async ({ request, env }) => {
  const { id, atendida } = await leerJSON(request);
  exigirId(id);
  if (typeof atendida !== "boolean") throw new Falla("datos", 422);
  // Si ya estaba atendida se queda con la fecha de la primera vez.
  const p = await env.DB.prepare("UPDATE propuestas SET atendida = CASE WHEN ?2 IS NULL THEN NULL ELSE COALESCE(atendida, ?2) END WHERE id = ?1 RETURNING id")
    .bind(id, atendida ? ahoraISO() : null).first();
  if (!p) throw new Falla("no_encontrada", 404);
  return json({ ok: true });
});

export const onRequestDelete = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  exigirId(id);
  await env.DB.prepare("DELETE FROM propuestas WHERE id = ?").bind(id).run();
  return json({ ok: true });
});
