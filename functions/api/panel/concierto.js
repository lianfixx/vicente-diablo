/* POST /api/panel/concierto · anuncia una presentación pública en la portada. DELETE {id} la quita. */
import { cerrarPaginas } from "../../_cotizacion.js";
import { json, manejar, leerJSON, texto, fechaReal, horaValida, hoyMexico, aleatorio, enSegundoPlano, Falla } from "../../_util.js";

/** Solo direcciones https: nada de «javascript:» en la portada. */
function enlaceSeguro(v) {
  if (v === undefined || v === null || v === "") return "";
  try {
    const u = new URL(String(v).trim());
    return u.protocol === "https:" && u.href.length <= 500 ? u.href : null;
  } catch {
    return null;
  }
}

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const d = await leerJSON(request);
  const [hora, lugar, ciudad, enlace] = [texto(d.hora, 5), texto(d.lugar, 120), texto(d.ciudad, 80), enlaceSeguro(d.enlace)];
  const campos = [
    !(fechaReal(d.fecha) && d.fecha >= hoyMexico()) && "fecha",
    hora && !horaValida(hora) && "hora",
    lugar.length < 2 && "lugar",
    ciudad.length < 2 && "ciudad",
    enlace === null && "enlace",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  const id = aleatorio(9);
  await env.DB.prepare("INSERT INTO conciertos (id, fecha, hora, lugar, ciudad, enlace) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, d.fecha, hora, lugar, ciudad, enlace).run();
  // Quien estuviera por pagar ese día desde el sitio ya no puede; en las del panel, Vicente decidió hacer las dos cosas.
  enSegundoPlano(contexto)(cerrarPaginas(env, d.fecha, d.fecha, { soloSitio: true }));
  return json({ ok: true, id });
});

export const onRequestDelete = manejar(async ({ request, env }) => {
  const { id } = await leerJSON(request);
  if (typeof id !== "string") throw new Falla("datos", 422);
  await env.DB.prepare("DELETE FROM conciertos WHERE id = ?").bind(id).run();
  return json({ ok: true });
});
