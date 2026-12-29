/*
 * POST /api/panel/mover {id, fecha, hora, lugar, antes} · cambia el día, la hora o el lugar de un contrato pagado que no ha
 * pasado, o le pone fecha a quien pagó y se quedó sin ella, también si se canceló y va a usar lo pagado en otra. `antes` es lo que se veía en el panel: si otro dispositivo ya lo
 * cambió, responde 409. Lo pagado se conserva. Si falta el saldo, la factura se anula y sale otra; si Stripe falla, la fecha ya quedó cambiada y
 * la factura se manda con /api/panel/factura.
 */
import { leerCotizacion, mover, facturarSaldo, cerrarPaginas, anticipoEnPie } from "../../_cotizacion.js";
import { fechaOcupada } from "../../_agenda.js";
import { puedeVolver } from "../../_cancelacion.js";
import { describir } from "../../_tarifas.js";
import { json, manejar, leerJSON, texto, horaValida, fechaReal, hoyMexico, enSegundoPlano, Falla } from "../../_util.js";

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const d = await leerJSON(request);
  const c = await leerCotizacion(env, d.id);
  if (!c) throw new Falla("no_encontrada", 404);
  const hoy = hoyMexico();
  const nuevo = { fecha: d.fecha, hora: texto(d.hora, 5), lugar: texto(d.lugar, 160) };
  const campos = [
    !(fechaReal(d.fecha) && (d.fecha > hoy || d.fecha === c.fecha)) && "fecha", // para hoy ya no hay cuándo pagar el saldo
    nuevo.hora && !horaValida(nuevo.hora) && "hora",
    nuevo.lugar.length < 2 && "lugar",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  // Ya se le devolvió el anticipo: no hay nada pagado que llevar a otra fecha.
  if (c.pago && !anticipoEnPie(c)) throw new Falla("devuelto", 409);
  // Un pago de más («doble-») se devuelve; no tiene fecha que ponerle.
  const sinFecha = (c.estado === "conflicto" && !c.id.startsWith("doble-")) || puedeVolver(c);
  if (sinFecha ? d.fecha < hoy : !["apartada", "liquidada"].includes(c.estado) || c.fecha < hoy) throw new Falla("estado", 409);
  // Sin cambios no se le manda otra factura.
  if (!sinFecha && Object.keys(nuevo).every((k) => nuevo[k] === c[k])) return json({ ok: true });
  const recuperada = ["conflicto", "cancelada"].includes(d.antes?.estado) && !sinFecha; // otro dispositivo ya le puso fecha
  const yaCancelada = c.estado === "cancelada" && d.antes && d.antes.estado !== "cancelada"; // lo canceló otro dispositivo
  if (recuperada || yaCancelada || (d.antes && Object.keys(nuevo).some((k) => (d.antes[k] || "") !== c[k]))) throw new Falla("estado", 409);

  // Lo que incluye una reserva del sitio nombra la zona: en otro lugar ya no sería cierta.
  const zona = c.region && nuevo.lugar !== c.lugar ? { region: "", detalle: describir(c.idioma, { ...c, region: "" }) } : {};
  const movida = await mover(env, c, { ...nuevo, ...zona });
  const otroDia = sinFecha || d.fecha !== c.fecha;
  if (!movida) throw new Falla(otroDia && (await fechaOcupada(env, d.fecha)) ? "fecha_ocupada" : "estado", 409);
  // Quien estuviera por pagar ese día, o uno en que ahora se viaja, ya no puede.
  if (otroDia) enSegundoPlano(contexto)(cerrarPaginas(env, d.fecha));
  if (movida.estado === "apartada" && movida.fecha > hoy) {
    try { await facturarSaldo(env, movida, new URL(request.url).origin, enSegundoPlano(contexto)); } catch (e) { console.error(e?.message); }
  }
  return json({ ok: true });
});
