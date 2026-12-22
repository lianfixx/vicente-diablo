/*
 * Puerta de /api/panel/…: toda escritura viene de este mismo sitio y en JSON, y todo salvo «entrar» exige sesión.
 * Deja el dispositivo en `context.data.dispositivo`.
 */
import { dispositivoDe } from "../../_sesion.js";
import { manejar, Falla } from "../../_util.js";

export const onRequest = manejar(async (contexto) => {
  const { request, env, data, next } = contexto;
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD") {
    if (request.headers.get("Origin") !== url.origin) throw new Falla("origen", 403);
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get("Content-Type") || "")) throw new Falla("tipo", 415);
  }
  if (url.pathname.replace(/\/$/, "") === "/api/panel/entrar") return next();

  const dispositivo = await dispositivoDe(request, env, url);
  if (!dispositivo) throw new Falla("sesion", 401);
  data.dispositivo = dispositivo;
  const respuesta = await next();
  if (!dispositivo.renovar || respuesta.headers.has("Set-Cookie")) return respuesta;
  const nueva = new Response(respuesta.body, respuesta);
  nueva.headers.append("Set-Cookie", dispositivo.renovar);
  return nueva;
});
