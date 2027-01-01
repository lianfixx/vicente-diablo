/*
 * POST /api/panel/mover {id, fechas, hora, lugar, antes} · cambia los días, la hora o el lugar de un contrato pagado que no ha
 * pasado (`fecha` si es un solo día). De uno que ya empezó, los días que pasaron se quedan como están. También o le pone fecha a quien pagó y se quedó sin ella, también si se canceló y va a usar lo pagado en otra. `antes` es lo que se veía en el panel: si otro dispositivo ya lo
 * cambió, responde 409. Lo pagado se conserva. Si falta el saldo, la factura se anula y sale otra; si Stripe falla, la fecha ya quedó cambiada y
 * la factura se manda con /api/panel/factura.
 */
import { leerCotizacion, mover, facturarSaldo, cerrarPaginas, anticipoEnPie } from "../../_cotizacion.js";
import { diasOcupados } from "../../_agenda.js";
import { leerFechas, fechasDe, ultimoDia } from "../../_dias.js";
import { puedeVolver } from "../../_cancelacion.js";
import { describir } from "../../_tarifas.js";
import { json, manejar, leerJSON, texto, horaValida, hoyMexico, enSegundoPlano, Falla } from "../../_util.js";

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const d = await leerJSON(request);
  const c = await leerCotizacion(env, d.id);
  if (!c) throw new Falla("no_encontrada", 404);
  const hoy = hoyMexico(), suyas = fechasDe(c);
  // Una pantalla de antes solo conoce el primer día: que se recargue, para no soltar los demás sin que nadie lo vea.
  if (suyas.length > 1 && !d.fechas) throw new Falla("estado", 409);
  const nuevo = { fechas: leerFechas(d, (f) => f > hoy || suyas.includes(f)), hora: texto(d.hora, 5), lugar: texto(d.lugar, 160) }; // para hoy ya no hay cuándo pagar el saldo
  const campos = [
    !nuevo.fechas && "fecha",
    nuevo.hora && !horaValida(nuevo.hora) && "hora",
    nuevo.lugar.length < 2 && "lugar",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  // Ya se le devolvió el anticipo: no hay nada pagado que llevar a otra fecha.
  if (c.pago && !anticipoEnPie(c)) throw new Falla("devuelto", 409);
  // Un pago de más («doble-») se devuelve; no tiene fecha que ponerle.
  const sinFecha = (c.estado === "conflicto" && !c.id.startsWith("doble-")) || puedeVolver(c);
  if (sinFecha ? nuevo.fechas[0] < hoy : !["apartada", "liquidada"].includes(c.estado) || ultimoDia(c) < hoy) throw new Falla("estado", 409);
  // Lo que ya tocó no se cambia.
  if (!sinFecha && suyas.some((f) => f < hoy && !nuevo.fechas.includes(f))) throw new Falla("datos", 422, { campos: ["fecha"] });
  const otroDia = sinFecha || String(nuevo.fechas) !== String(suyas);
  // Sin cambios no se le manda otra factura.
  if (!otroDia && nuevo.hora === c.hora && nuevo.lugar === c.lugar) return json({ ok: true });
  const recuperada = ["conflicto", "cancelada"].includes(d.antes?.estado) && !sinFecha; // otro dispositivo ya le puso fecha
  const yaCancelada = c.estado === "cancelada" && d.antes && d.antes.estado !== "cancelada"; // lo canceló otro dispositivo
  if (recuperada || yaCancelada || (d.antes && (String(d.antes.fechas || d.antes.fecha) !== String(suyas) || ["hora", "lugar"].some((k) => (d.antes[k] || "") !== c[k])))) throw new Falla("estado", 409);

  // Lo que incluye una reserva del sitio nombra la zona: en otro lugar ya no sería cierta.
  const zona = c.region && nuevo.lugar !== c.lugar ? { region: "", detalle: describir(c.idioma, { ...c, region: "" }) } : {};
  const movida = await mover(env, c, { ...nuevo, ...zona });
  if (!movida) {
    const ocupadas = otroDia ? await diasOcupados(env, sinFecha ? nuevo.fechas : nuevo.fechas.filter((f) => !suyas.includes(f)), c.id) : [];
    throw ocupadas.length ? new Falla("fecha_ocupada", 409, { ocupadas }) : new Falla("estado", 409);
  }
  // Quien estuviera por pagar uno de esos días, o uno en que ahora se viaja, ya no puede.
  if (otroDia) enSegundoPlano(contexto)(cerrarPaginas(env, nuevo.fechas[0], nuevo.fechas.at(-1)));
  if (movida.estado === "apartada" && movida.fecha > hoy) {
    try { await facturarSaldo(env, movida, new URL(request.url).origin, enSegundoPlano(contexto)); } catch (e) { console.error(e?.message); }
  }
  return json({ ok: true });
});
