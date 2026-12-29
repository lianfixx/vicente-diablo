/* POST /api/mensaje · nombre y mensaje de quien dejó una propina pagada; una sola vez. */
import { ritmo } from "../_ritmo.js";
import { leerSesion } from "../_stripe.js";
import { registrarPropina } from "../_propina.js";
import { json, manejar, leerJSON, texto, enSegundoPlano, Falla } from "../_util.js";

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  await ritmo(request, env, "mensaje");
  const d = await leerJSON(request);
  const nombre = texto(d.nombre, 60);
  const mensaje = texto(d.mensaje, 280);
  if (!nombre && !mensaje) throw new Falla("datos", 422);
  const sesion = await leerSesion(env, d.sesion);
  if (sesion.metadata.tipo !== "propina" || sesion.payment_status !== "paid") throw new Falla("no_encontrada", 404);
  await registrarPropina(env, sesion, enSegundoPlano(contexto));
  const guardado = await env.DB.prepare(
    "UPDATE propinas SET nombre = ?, mensaje = ? WHERE id = ? AND nombre = '' AND mensaje = '' RETURNING id",
  ).bind(nombre, mensaje, sesion.id).first();
  if (!guardado) throw new Falla("ya_enviado", 409);
  return json({ ok: true });
});
