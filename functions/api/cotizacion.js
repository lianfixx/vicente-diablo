/*
 * GET  /api/cotizacion?c=id · lo que ve el cliente (sin su correo ni su teléfono).
 * POST /api/cotizacion · acepta las condiciones y abre la página de pago del anticipo (30 minutos).
 * Solo se paga mientras valga: las del panel vencen a los 30 días y las del sitio, si cambia el precio o falta poco (`impedimento`).
 */
import { leerAjustes, estaAbierto, exigirAbierto } from "../_estado.js";
import { ritmo } from "../_ritmo.js";
import { stripe } from "../_stripe.js";
import { leerCotizacion, diaOcupado, confirmarAnticipo, revisarSaldo, vencimiento } from "../_cotizacion.js";
import { impedimento, valeHasta } from "../_tarifas.js";
import { abrirAnticipo, cerrarAnterior, conStripe } from "../_pago.js";
import { json, manejar, leerJSON, limpiarCorreo, correoValido, hoyMexico, enSegundoPlano, Falla } from "../_util.js";

export const onRequestGet = manejar(async (contexto) => {
  const { request, env } = contexto, url = new URL(request.url);
  let c = await leerCotizacion(env, url.searchParams.get("c"));
  if (!c) throw new Falla("no_encontrada", 404);
  c = await revisarSaldo(env, c);
  const ajustes = await leerAjustes(env);
  let ocupada = c.estado === "pendiente" && (await diaOcupado(env, c));
  const motivo = c.estado === "pendiente" && impedimento(env, ajustes, c);
  // Antes de decirle que perdió la fecha y que no se le cobró, se confirma en Stripe que no haya pagado.
  if ((ocupada || motivo) && c.sesion) {
    try {
      const sesion = await stripe(env, "GET", `/v1/checkout/sessions/${c.sesion}`);
      if (sesion.payment_status === "paid") {
        c = await confirmarAnticipo(env, sesion, url.origin, enSegundoPlano(contexto));
        ocupada = c.estado === "pendiente";
      }
    } catch (e) { console.error(e?.message); }
  }
  const saldo = c.total - c.anticipo;
  return json({
    nombre: c.nombre, fecha: c.fecha, hora: c.hora, lugar: c.lugar, detalle: c.detalle,
    moneda: c.moneda, total: c.total, anticipo: c.anticipo, saldo, idioma: c.idioma, estado: c.estado, origen: c.origen,
    vence: saldo > 0 ? c.factura_vence || vencimiento(c.fecha) : null,
    // Último día para pagar el anticipo; solo en las del panel que siguen pendientes.
    vale: valeHasta(c),
    // La dirección de Stripe caduca: /api/saldo lleva a la vigente.
    factura_url: c.estado === "apartada" && c.factura_url ? `/api/saldo?c=${c.id}` : null,
    // Otra persona apartó el día o Vicente lo bloqueó.
    ocupada,
    // Una fecha que ya pasó no se puede pagar.
    abierto: estaAbierto(env, ajustes) && c.fecha >= hoyMexico() && !motivo,
    // Los cobros siguen abiertos, pero venció la cotización, cambió el precio o falta muy poco para la fecha.
    caducada: motivo === "precio" || motivo === "fecha_fuera",
  });
});

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  const ajustes = await exigirAbierto(env);
  await ritmo(request, env, "cotizacion");
  const d = await leerJSON(request);
  const c = await leerCotizacion(env, d.c);
  if (!c) throw new Falla("no_encontrada", 404);
  const correo = limpiarCorreo(d.correo);
  const campos = [!correoValido(correo) && "correo", d.acepto !== true && "acepto"].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  if (c.estado !== "pendiente" || c.fecha < hoyMexico()) throw new Falla("estado", 409);
  const motivo = impedimento(env, ajustes, c);
  if (motivo) {
    // Primero lo ya pagado; si no, tampoco debe seguir abierta la página con el precio anterior.
    await conStripe(() => cerrarAnterior(contexto, c));
    throw new Falla(motivo, motivo === "cerrado" ? 503 : 409);
  }
  return json({ url: await abrirAnticipo(contexto, c, correo) });
});
