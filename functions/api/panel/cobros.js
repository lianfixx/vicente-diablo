/*
 * POST /api/panel/cobros {activo} · enciende o apaga los cobros con la llave real. {comprobar: true} hace la misma
 * comprobación sin cambiar nada.
 *
 * La comprobación recorre lo que hará falta al cobrar de verdad: la cuenta, un cliente y un borrador de factura, que se
 * borran, y una página de pago como la de un anticipo, que se cierra. No le escribe a nadie ni cobra nada. Si algo falla,
 * dice qué y los cobros siguen apagados; las advertencias no impiden encender.
 */
import { modo, guardarAjuste } from "../../_estado.js";
import { stripe, ErrorStripe } from "../../_stripe.js";
import { parametrosFactura, COBRO_MINIMO } from "../../_cotizacion.js";
import { parametrosAnticipo } from "../../_pago.js";
import { EVENTOS } from "../webhook.js";
import { SITIO, json, manejar, leerJSON, hoyMexico, sumarDias, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { activo, comprobar } = await leerJSON(request);
  const origen = new URL(request.url).origin;
  if (comprobar === true) {
    const { falla, ...resultado } = await ensayar(env, origen);
    return json({ ok: !falla, ...resultado });
  }
  if (typeof activo !== "boolean") throw new Falla("datos", 422);
  let resultado = {};
  if (activo) {
    if (modo(env) === "sin_llave") throw new Falla("stripe", 409, { detalle: SIN_LLAVE });
    if (!env.STRIPE_WEBHOOK_SECRET) throw new Falla("stripe", 409, { detalle: SIN_FIRMA });
    if (modo(env) === "real") {
      const { falla, ...ensayo } = await ensayar(env, origen);
      if (falla) throw new Falla("stripe", 409, { ...falla, ...ensayo });
      resultado = ensayo;
    }
  }
  await guardarAjuste(env, "cobros", activo ? "si" : "no").run();
  return json({ ok: true, cobros: activo, ...resultado });
});

const SIN_LLAVE = "Falta la llave de Stripe.";
const SIN_FIRMA = "Falta la firma del webhook, así que los pagos no se registrarían.";
const CORREO = "comprobacion@example.com"; // dominio reservado para ejemplos: no es de nadie

/**
 * Devuelve `pasos` ({texto, bien}), `advertencias` y, si algo falló, `falla`: el primer fallo como lo espera quien enciende.
 * Un paso que falla no detiene a los demás, para ver de una vez todo lo que hay que arreglar.
 */
async function ensayar(env, origen) {
  const pasos = [], advertencias = [];
  let falla;
  const anotarFallo = (texto, extra = { detalle: texto }) => { pasos.push({ texto, bien: false }); falla ||= extra; };
  if (modo(env) === "sin_llave") {
    anotarFallo(SIN_LLAVE);
    return { pasos, advertencias, falla };
  }
  /** Corre un paso. `permiso` completa «La llave de Stripe no tiene permiso para…». */
  const paso = async (texto, permiso, tarea) => {
    try {
      const r = await tarea();
      if (r?.falla) anotarFallo(r.texto, r.falla);
      else pasos.push({ texto, bien: true });
      return r;
    } catch (e) {
      if (!(e instanceof ErrorStripe)) throw e;
      anotarFallo(e.estado === 403 ? `La llave de Stripe no tiene permiso para ${permiso}.` : `No se pudo ${permiso}. Stripe dijo «${e.message.slice(0, 260)}»`);
      return null;
    }
  };
  // Un evento de mentira, con los importes más chicos que Stripe acepta.
  const fecha = sumarDias(hoyMexico(), 30);
  const c = {
    id: "comprobacion", fecha, hora: "", lugar: "Comprobación del sitio", idioma: "es", moneda: "mxn",
    total: 2 * COBRO_MINIMO.mxn, anticipo: COBRO_MINIMO.mxn,
  };

  await paso("La cuenta de Stripe puede cobrar.", "leer la cuenta", async () => {
    const cuenta = await stripe(env, "GET", "/v1/account");
    // Con la cuenta a medias Stripe sí abre páginas de pago, pero rechaza la tarjeta de quien intenta pagar.
    if (cuenta.charges_enabled !== true) return { texto: "La cuenta de Stripe todavía no puede cobrar. Hay que terminar de activarla.", falla: { inactiva: true } };
    if (cuenta.payouts_enabled === false) advertencias.push("Stripe todavía no puede mandar el dinero al banco. Revisa en Stripe los datos de la cuenta bancaria.");
    return null;
  });

  if (env.STRIPE_WEBHOOK_SECRET) pasos.push({ texto: "La firma de los avisos de pago está puesta.", bien: true });
  else anotarFallo(SIN_FIRMA);

  // Sin permiso de clientes o de facturas, el saldo de la primera contratación no saldría.
  let cliente, factura;
  await paso("Se pueden crear clientes.", "crear clientes", async () => {
    cliente = await stripe(env, "POST", "/v1/customers", { name: "Comprobación del sitio", email: CORREO, metadata: { sitio: SITIO, tipo: "ensayo" } });
  });
  if (cliente) {
    await paso("Se pueden hacer facturas del saldo.", "hacer facturas", async () => {
      factura = await stripe(env, "POST", "/v1/invoices", parametrosFactura(env, { ...c, cliente: cliente.id }, origen, sumarDias(fecha, -7), "ensayo"));
    });
    if (factura) {
      // Con esto se reconoce, meses después, a qué contrato corresponde la devolución de un saldo.
      await stripe(env, "GET", "/v1/invoice_payments", { invoice: factura.id, limit: 1 }).catch((e) => {
        if (e.estado === 403) advertencias.push("La llave de Stripe no tiene permiso para leer los pagos de las facturas. Una devolución del saldo no aparecería en el panel.");
      });
      await paso("La factura de prueba se borró.", "borrar facturas", () => stripe(env, "DELETE", `/v1/invoices/${factura.id}`));
    }
    await paso("El cliente de prueba se borró.", "borrar clientes", () => stripe(env, "DELETE", `/v1/customers/${cliente.id}`));
  }

  let pagina;
  await paso("La página de pago abre.", "abrir páginas de pago", async () => {
    pagina = await stripe(env, "POST", "/v1/checkout/sessions", parametrosAnticipo(env, origen, c, CORREO, "ensayo"));
  });
  if (pagina) await paso("La página de pago de prueba se cerró.", "cerrar páginas de pago", () => stripe(env, "POST", `/v1/checkout/sessions/${pagina.id}/expire`));

  await revisarAvisos(env, origen, pasos, advertencias);
  return { pasos, advertencias, falla };
}

/** ¿Stripe le avisa al sitio de todo lo que necesita? Si la llave no permite leerlo, no se supone nada. */
async function revisarAvisos(env, origen, pasos, advertencias) {
  let destinos;
  try {
    destinos = (await stripe(env, "GET", "/v1/webhook_endpoints", { limit: 100 })).data;
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    advertencias.push(e.estado === 403 ? "No se pudo revisar si Stripe avisa de todos los pagos, porque la llave no tiene permiso para leer sus webhooks." : "No se pudo revisar si Stripe avisa de todos los pagos.");
    return;
  }
  const direccion = `${origen}/api/webhook`;
  const suyo = destinos.find((d) => d.url === direccion && d.status === "enabled");
  if (!suyo) {
    advertencias.push(`En Stripe no hay un webhook encendido para ${direccion}. Sin él, los pagos se registran tarde.`);
    return;
  }
  const faltan = suyo.enabled_events.includes("*") ? [] : EVENTOS.filter((e) => !suyo.enabled_events.includes(e));
  if (faltan.length) advertencias.push(`Al webhook de Stripe le ${faltan.length === 1 ? "falta este evento" : "faltan estos eventos"} para avisar de todo. ${faltan.join(", ")}.`);
  else pasos.push({ texto: "Stripe avisa de pagos, devoluciones y reclamaciones.", bien: true });
}
