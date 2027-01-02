/*
 * POST /api/panel/cancelar {id, estado, fecha, quien?, saldo?} · cierra la página de pago, anula la factura del saldo y libera la fecha.
 * `quien` canceló (cliente, vicente o nadie) decide cuánto se le devuelve: se guarda y el panel lo recuerda hasta que se devuelva.
 * Si canceló el cliente y faltan 7 días o menos se puede mandar `saldo: "cobrar"`: la factura se queda abierta y el contrato, cancelado
 * y por cobrar. Repetirlo con `saldo: "anular"` lo perdona.
 * {id, resuelto: true} quita el recordatorio de un contrato ya cancelado: se devolvió por otro lado o se arreglaron de otra forma.
 * `estado` y `fecha` son los que se veían en el panel: si mientras tanto pagaron o le cambiaron el día, no se cancela a ciegas y responde 409.
 * `devolver` es lo que falta regresar y `compensar`, lo que se paga además; la devolución se hace en Stripe. Se puede repetir sin riesgo.
 */
import { leerCotizacion, cerrarSesion, anularFactura, revisarSaldo, confirmarAnticipo, debeSaldo } from "../../_cotizacion.js";
import { alCancelar, metaDe, faltaDevolver, QUIENES, ULTIMA_HORA } from "../../_cancelacion.js";
import { FILA } from "../../_dias.js";
import { stripe, ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, hoyMexico, sumarDias, enSegundoPlano, Falla } from "../../_util.js";

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto, fondo = enSegundoPlano(contexto);
  const { id, estado, fecha, quien = "cliente", saldo = "anular", resuelto } = await leerJSON(request);
  if (saldo !== "anular" && saldo !== "cobrar") throw new Falla("datos", 422, { campos: ["saldo"] });
  if (!QUIENES.includes(quien)) throw new Falla("datos", 422, { campos: ["quien"] });
  const c = await leerCotizacion(env, id);
  if (!c) throw new Falla("no_encontrada", 404);
  if (resuelto === true) {
    if (c.estado !== "cancelada") throw new Falla("estado", 409);
    await env.DB.prepare("UPDATE cotizaciones SET por_devolver = 0, compensar = 0 WHERE id = ? AND estado = 'cancelada'").bind(c.id).run();
    return json({ ok: true });
  }
  if (c.estado !== "cancelada" && ((estado && estado !== c.estado) || (fecha && fecha !== c.fecha))) throw new Falla("estado", 409);
  // Otro dispositivo la canceló y dejó el saldo por cobrar: desde una pantalla vieja no se perdona sin verlo.
  if (c.estado === "cancelada" && c.por_cobrar === 1 && saldo === "anular" && estado && estado !== "cancelada") throw new Falla("estado", 409);
  // Pagó el saldo y el aviso de Stripe no ha llegado: que quien cancela vea primero que ya está todo pagado.
  if ((await revisarSaldo(env, c, fondo)).saldo_pagado !== c.saldo_pagado) throw new Falla("estado", 409);
  const cobrar = saldo === "cobrar";
  if (cobrar && !debeSaldo(c)) throw new Falla("estado", 409);
  if (cobrar && (quien !== "cliente" || c.fecha > sumarDias(hoyMexico(), ULTIMA_HORA))) throw new Falla("datos", 422, { campos: ["saldo"] });
  // Solo un contrato en pie tiene algo que repartir; uno en conflicto o de más se devuelve completo y se cierra a mano.
  const toca = /^(apartada|liquidada)$/.test(c.estado) ? alCancelar(c, quien) : null;
  let cobrada = null;
  const limpiar = async ({ sesion, factura }) => {
    if (sesion && (await cerrarSesion(env, sesion)) === "pagada") {
      cobrada = await stripe(env, "GET", `/v1/checkout/sessions/${sesion}`); // se lee antes de guardar: si Stripe falla, no se canceló nada
    }
    if (factura && !cobrar) await anularFactura(env, factura);
  };
  let fin;
  try {
    await limpiar(c);
    const antes = await env.DB.prepare(
      `UPDATE cotizaciones SET estado = 'cancelada', por_cobrar = CASE WHEN saldo_pagado IS NULL THEN ?1 ELSE por_cobrar END${toca ? ", cancelo = ?3, por_devolver = ?4, compensar = ?5" : ""}
       WHERE id = ?2 AND saldo_pagado IS ?6 AND estado = ?7 AND movido IS ?8 RETURNING ${FILA}`,
    ).bind(cobrar ? 1 : 0, c.id, ...(toca ? [quien, metaDe(c, toca), toca.compensar] : [null, null, null]), c.saldo_pagado, c.estado, c.movido).first();
    if (!antes) throw new Falla("estado", 409); // pagó el saldo en ese instante: que quien cancela lo vea primero
    // Si mientras tanto llegó un pago o se creó la factura, también se atiende.
    await limpiar({
      sesion: antes.sesion !== c.sesion ? antes.sesion : null,
      factura: antes.factura !== c.factura ? antes.factura : null,
    });
    // Pagó entre que se leyó y se canceló: se le regresa como a cualquiera.
    fin = c.pago || !antes.pago ? antes : await env.DB.prepare(`UPDATE cotizaciones SET cancelo = ?, por_devolver = ? WHERE id = ? RETURNING ${FILA}`)
      .bind(quien, metaDe(antes, alCancelar(antes, quien)), c.id).first();
    // El anticipo se pagó y nadie lo ha registrado: queda en «conflicto», a la vista, hasta que se devuelva o se le ponga otra fecha.
    if (cobrada && !antes.pago) await confirmarAnticipo(env, cobrada, new URL(request.url).origin, fondo);
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 502, { detalle: e.message.slice(0, 300) });
  }
  return json({ ok: true, devolver: cobrada && !fin.pago ? cobrada.amount_total : faltaDevolver(fin), compensar: fin.compensar, por_cobrar: cobrar });
});
