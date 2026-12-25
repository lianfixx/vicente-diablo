/*
 * POST /api/panel/mover {id, fecha, hora, lugar} · cambia el día, la hora o el lugar de un contrato pagado que no ha pasado.
 * Lo pagado se conserva. Si falta el saldo, la factura se anula y sale otra; si Stripe falla, la fecha ya quedó cambiada y
 * la factura se manda con /api/panel/factura.
 */
import { leerCotizacion, fechaOcupada, mover, facturarSaldo, cerrarPaginas } from "../../_cotizacion.js";
import { json, manejar, leerJSON, texto, horaValida, fechaReal, hoyMexico, enSegundoPlano, Falla } from "../../_util.js";

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const d = await leerJSON(request);
  const c = await leerCotizacion(env, d.id);
  if (!c) throw new Falla("no_encontrada", 404);
  const hoy = hoyMexico();
  const nuevo = { fecha: d.fecha, hora: texto(d.hora, 5), lugar: texto(d.lugar, 160) };
  const campos = [
    !(fechaReal(d.fecha) && d.fecha >= hoy) && "fecha",
    nuevo.hora && !horaValida(nuevo.hora) && "hora",
    nuevo.lugar.length < 2 && "lugar",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  if (!["apartada", "liquidada"].includes(c.estado) || c.fecha < hoy) throw new Falla("estado", 409);
  // Sin cambios no se le manda otra factura.
  if (Object.keys(nuevo).every((k) => nuevo[k] === c[k])) return json({ ok: true });

  const movida = await mover(env, c, nuevo);
  if (!movida) throw new Falla(d.fecha !== c.fecha && (await fechaOcupada(env, d.fecha)) ? "fecha_ocupada" : "estado", 409);
  // Quien estuviera por pagar ese día ya no puede.
  if (d.fecha !== c.fecha) enSegundoPlano(contexto)(cerrarPaginas(env, d.fecha));
  if (movida.estado === "apartada") {
    try { await facturarSaldo(env, movida, new URL(request.url).origin); } catch (e) { console.error(e?.message); }
  }
  return json({ ok: true });
});
