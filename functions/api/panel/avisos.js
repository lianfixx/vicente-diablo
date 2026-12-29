/*
 * GET    /api/panel/avisos · llave pública para registrarse, si este dispositivo ya recibe avisos y el nombre de los demás que los reciben.
 * POST   /api/panel/avisos {endpoint, p256dh, auth} · registra este dispositivo. {prueba: true} le manda uno de prueba.
 * DELETE /api/panel/avisos {} · deja de avisarle. Cerrar su sesión también lo quita (llave foránea en la base).
 */
import { llaveDeAvisos, registroValido, mandarA, TELEFONOS } from "../../_avisos.js";
import { json, manejar, leerJSON, ahoraISO, Falla } from "../../_util.js";

/** Los registros guardan la huella de la sesión, que no sale del servidor: aquí se busca por el id del dispositivo. */
const MIO = "dispositivo = (SELECT huella FROM dispositivos WHERE id = ?1)";

export const onRequestGet = manejar(async ({ env, data }) => {
  const { results } = await env.DB.prepare(`SELECT nombre, ${MIO} AS mio FROM avisos ORDER BY creado`).bind(data.dispositivo.id).all();
  return json({ llave: await llaveDeAvisos(env), este: results.some((r) => r.mio), otros: results.filter((r) => !r.mio).map((r) => r.nombre) });
});

export const onRequestPost = manejar(async ({ request, env, data }) => {
  const d = await leerJSON(request), { id } = data.dispositivo;
  if (d.prueba === true) return probar(env, id);
  const r = await registroValido(d);
  if (!r) throw new Falla("datos", 422);
  const { otros } = await env.DB.prepare(`SELECT COUNT(*) AS otros FROM avisos WHERE NOT ${MIO} AND endpoint <> ?2`).bind(id, r.endpoint).first();
  if (otros >= TELEFONOS) throw new Falla("lleno", 409);
  // El navegador cambia de dirección de vez en cuando: la nueva reemplaza a la anterior de este dispositivo.
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM avisos WHERE ${MIO} OR endpoint = ?2`).bind(id, r.endpoint),
    env.DB.prepare("INSERT INTO avisos (endpoint, p256dh, auth, nombre, dispositivo, creado) SELECT ?2, ?3, ?4, nombre, huella, ?5 FROM dispositivos WHERE id = ?1")
      .bind(id, r.endpoint, r.p256dh, r.auth, ahoraISO()),
  ]);
  return json({ ok: true });
});

async function probar(env, id) {
  const registro = await env.DB.prepare(`SELECT endpoint, p256dh, auth FROM avisos WHERE ${MIO}`).bind(id).first();
  const como = registro && (await mandarA(env, registro, { tipo: "prueba", titulo: "Aviso de prueba", texto: "Así te llegan los avisos del panel.", ruta: "#ajustes/avisos" }));
  if (como === "falla") throw new Falla("aviso", 502);
  if (como !== "enviado") throw new Falla("sin_registro", 409);
  return json({ ok: true });
}

export const onRequestDelete = manejar(async ({ env, data }) => {
  await env.DB.prepare(`DELETE FROM avisos WHERE ${MIO}`).bind(data.dispositivo.id).run();
  return json({ ok: true });
});
