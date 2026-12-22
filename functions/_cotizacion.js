/*
 * Vicente Diablo · vida de una cotización: anticipo pagado → fecha apartada → factura del saldo → liquidada.
 *
 * D1 es la fuente de verdad. Cada paso se guarda en cuanto ocurre y se decide mirando el estado real
 * (D1 y Stripe), así que un webhook repetido no duplica nada y uno que falló a la mitad sigue donde se
 * quedó, aunque ya hayan pasado las 24 h que Stripe recuerda las claves de idempotencia.
 */
import { SITIO, hoyMexico, sumarDias, ahoraISO, fechaLarga, huella } from "./_util.js";
import { stripe, esDelSitio, idDe } from "./_stripe.js";

/** Días antes de la presentación en que vence el saldo. */
const SALDO_DIAS_ANTES = 7;
/** Código fiscal de Stripe Tax para una presentación en vivo (servicio general). */
export const CODIGO_FISCAL = "txcd_20030000";
/** Cobro mínimo que acepta Stripe por moneda, en centavos. */
export const COBRO_MINIMO = { usd: 50, mxn: 1000, eur: 50 };

export const conImpuestos = (env) => env.STRIPE_TAX === "si";

/** El saldo vence 7 días antes de la presentación o, si ya no se alcanza, mañana. */
export function vencimiento(fecha, hoy = hoyMexico()) {
  const [antes, manana] = [sumarDias(fecha, -SALDO_DIAS_ANTES), sumarDias(hoy, 1)];
  return antes > manana ? antes : manana;
}
const alFinalDe = (dia) => Math.floor(new Date(`${dia}T23:59:00-06:00`).getTime() / 1000);

export const leerCotizacion = (env, id) =>
  typeof id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(id)
    ? env.DB.prepare("SELECT * FROM cotizaciones WHERE id = ?").bind(id).first()
    : null;

const OCUPADA = `(EXISTS (SELECT 1 FROM cotizaciones o WHERE o.fecha = ?1 AND o.estado IN ('apartada','liquidada'))
  OR EXISTS (SELECT 1 FROM bloqueos b WHERE b.fecha = ?1))`;

/** Verdadero si la fecha ya está apartada o Vicente la bloqueó. */
export async function fechaOcupada(env, fecha) {
  const r = await env.DB.prepare(`SELECT ${OCUPADA} AS ocupada`).bind(fecha).first();
  return Boolean(r.ocupada);
}

/* ---------- anticipo pagado ---------- */

export async function confirmarAnticipo(env, sesion, origen) {
  const id = sesion.metadata.cotizacion;
  const pago = idDe(sesion.payment_intent);
  const cliente = idDe(sesion.customer);
  let c = await leerCotizacion(env, id);
  // Un pago sin su cotización no debe pasar en silencio: Stripe reintenta y avisa del fallo.
  if (!c) throw new Error("El pago no corresponde a ninguna cotización");

  if (c.estado === "pendiente") {
    c = (await apartar(env, c, sesion.id, pago, cliente)) || (await leerCotizacion(env, id));
    // La fecha se vendió o se bloqueó mientras esta persona pagaba.
    if (c.estado === "pendiente") c = await enConflicto(env, id, sesion.id, pago, cliente);
  } else if (c.estado === "cancelada" && !c.pago) {
    c = await enConflicto(env, id, sesion.id, pago, cliente);
  }
  if (c.pago !== pago) return registrarPagoDoble(env, c, sesion.id, pago, cliente);
  if (c.estado === "apartada") await facturarSaldo(env, c, origen);
}

/** Aparta la fecha en una sola instrucción; el índice único de D1 es la última barrera. */
async function apartar(env, c, sesion, pago, cliente) {
  const saldo = c.total - c.anticipo;
  const ahora = ahoraISO();
  try {
    return await env.DB.prepare(
      `UPDATE cotizaciones SET estado = ?2, sesion = ?3, pago = ?4, cliente = ?5, anticipo_pagado = ?6, saldo_pagado = ?7, factura_vence = ?8
       WHERE id = ?9 AND estado = 'pendiente' AND NOT ${OCUPADA} RETURNING *`,
    ).bind(c.fecha, saldo > 0 ? "apartada" : "liquidada", sesion, pago, cliente, ahora,
      saldo > 0 ? null : ahora, saldo > 0 ? vencimiento(c.fecha) : null, c.id).first();
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) return null;
    throw e;
  }
}

async function enConflicto(env, id, sesion, pago, cliente) {
  const fila = await env.DB.prepare(
    `UPDATE cotizaciones SET estado = 'conflicto', sesion = ?, pago = ?, cliente = ?, anticipo_pagado = ?
     WHERE id = ? AND estado IN ('pendiente','cancelada') AND pago IS NULL RETURNING *`,
  ).bind(sesion, pago, cliente, ahoraISO(), id).first();
  return fila || leerCotizacion(env, id);
}

/**
 * Segundo pago de una misma cotización (no debería ocurrir: al abrir una página de pago se cierra la anterior).
 * Queda como fila aparte en «conflicto» para que se vea en el panel y se devuelva.
 */
async function registrarPagoDoble(env, c, sesion, pago, cliente) {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO cotizaciones (id, creado, nombre, correo, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, estado, aceptado, sesion, pago, cliente, anticipo_pagado)
     SELECT ?1, ?2, nombre, correo, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, 'conflicto', aceptado, ?3, ?4, ?5, ?2 FROM cotizaciones WHERE id = ?6`,
  ).bind(`doble-${(await huella(pago || sesion)).slice(0, 32)}`, ahoraISO(), sesion, pago, cliente, c.id).run();
}

/* ---------- factura del saldo ---------- */

const dia = (c) => fechaLarga(c.fecha, c.idioma);
const T = {
  es: {
    concepto: (c) => `Saldo de la presentación de Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Saldo de la presentación de Vicente Diablo el ${dia(c)}${c.hora ? ` a las ${c.hora}` : ""} en ${c.lugar}.`,
    pie: (o) => `El cargo aparece en tu estado de cuenta como «Sistemas Digitales». Condiciones: ${o}/legal/terminos/`,
  },
  en: {
    concepto: (c) => `Balance for Vicente Diablo’s performance · ${dia(c)}`,
    descripcion: (c) => `Balance for Vicente Diablo’s performance on ${dia(c)}${c.hora ? ` at ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (o) => `The charge appears on your statement as “Sistemas Digitales”. Terms: ${o}/legal/terminos/`,
  },
  nl: {
    concepto: (c) => `Restbedrag voor het optreden van Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Restbedrag voor het optreden van Vicente Diablo op ${dia(c)}${c.hora ? ` om ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (o) => `Op je afschrift staat de betaling als ‘Sistemas Digitales’. Voorwaarden: ${o}/legal/terminos/`,
  },
  fr: {
    concepto: (c) => `Solde du concert de Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Solde du concert de Vicente Diablo le ${dia(c)}${c.hora ? ` à ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (o) => `Sur ton relevé, le paiement apparaît au nom de « Sistemas Digitales ». Conditions : ${o}/legal/terminos/`,
  },
};

/** Crea, cierra y envía la factura del saldo. `factura_url` se guarda al final: es la señal de que ya se envió. */
export async function facturarSaldo(env, c, origen) {
  if (c.factura && c.factura_url) return;
  let f = c.factura ? await stripe(env, "GET", `/v1/invoices/${c.factura}`) : await crearFactura(env, c, origen);

  if (f.status === "draft") {
    if (!f.lines?.data?.length) await agregarConcepto(env, c, f);
    const manana = sumarDias(hoyMexico(), 1);
    if (f.due_date && f.due_date < alFinalDe(manana)) {
      // Se reanudó tarde: el plazo guardado ya pasó.
      await stripe(env, "POST", `/v1/invoices/${f.id}`, { due_date: alFinalDe(manana) });
      await env.DB.prepare("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?").bind(manana, c.id).run();
    }
    // Si la cancelaron mientras tanto, la factura no llega a existir.
    if ((await leerCotizacion(env, c.id)).estado !== "apartada") {
      await anularFactura(env, f.id);
      return;
    }
    f = await stripe(env, "POST", `/v1/invoices/${f.id}/finalize`, { auto_advance: false });
  }
  if (f.status === "open") {
    if ((await leerCotizacion(env, c.id)).estado !== "apartada") {
      await anularFactura(env, f.id);
      return;
    }
    await stripe(env, "POST", `/v1/invoices/${f.id}/send`, {}, { idempotencia: `${SITIO}-enviar-${f.id}-${hoyMexico()}` });
  }
  await env.DB.prepare("UPDATE cotizaciones SET factura_url = ? WHERE id = ?").bind(f.hosted_invoice_url || "", c.id).run();
  if (f.status === "paid") await saldoPagado(env, { ...f, metadata: { sitio: SITIO, tipo: "saldo", cotizacion: c.id } });
}

async function crearFactura(env, c, origen) {
  // Si ya se creó pero no alcanzó a guardarse en D1, se recupera del cliente (que es exclusivo de este pago).
  const previas = await stripe(env, "GET", "/v1/invoices", { customer: c.cliente, limit: 100 });
  let f = previas.data.find((x) => esDelSitio(x) && x.metadata.tipo === "saldo" && x.metadata.cotizacion === c.id && x.status !== "void");
  if (!f) {
    const vence = vencimiento(c.fecha);
    const t = T[c.idioma] || T.es;
    f = await stripe(env, "POST", "/v1/invoices", {
      customer: c.cliente,
      currency: c.moneda,
      collection_method: "send_invoice",
      due_date: alFinalDe(vence),
      auto_advance: false,
      automatic_tax: conImpuestos(env) ? { enabled: true } : undefined,
      description: t.descripcion(c),
      footer: t.pie(origen),
      metadata: { sitio: SITIO, tipo: "saldo", cotizacion: c.id, fecha: c.fecha },
    }, { idempotencia: `${SITIO}-saldo-${c.id}-${vence}` });
    await env.DB.prepare("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?").bind(vence, c.id).run();
  }
  await env.DB.prepare("UPDATE cotizaciones SET factura = ? WHERE id = ?").bind(f.id, c.id).run();
  return f;
}

const agregarConcepto = (env, c, f) => stripe(env, "POST", "/v1/invoiceitems", {
  customer: c.cliente,
  invoice: f.id,
  currency: c.moneda,
  amount: c.total - c.anticipo,
  tax_behavior: "inclusive",
  tax_code: CODIGO_FISCAL,
  description: (T[c.idioma] || T.es).concepto(c),
  metadata: { sitio: SITIO, tipo: "saldo", cotizacion: c.id },
}, { idempotencia: `${SITIO}-concepto-${f.id}` });

/** Lee un objeto de Stripe; null si no existe (por ejemplo, si se creó con otra llave). */
async function buscar(env, ruta) {
  try {
    return await stripe(env, "GET", ruta);
  } catch (e) {
    if (e.estado === 404) return null;
    throw e;
  }
}

/** Borra la factura si es borrador o la anula si sigue abierta. Una pagada no se toca. */
export async function anularFactura(env, id) {
  const f = await buscar(env, `/v1/invoices/${id}`);
  if (!f || f.deleted || !esDelSitio(f)) return;
  if (f.status === "draft") await stripe(env, "DELETE", `/v1/invoices/${id}`);
  else if (f.status === "open" || f.status === "uncollectible") await stripe(env, "POST", `/v1/invoices/${id}/void`);
}

/** `invoice.paid` del saldo. Si la cotización ya no estaba apartada, queda en conflicto para devolverlo. */
export async function saldoPagado(env, factura) {
  const id = factura.metadata.cotizacion;
  const ahora = ahoraISO();
  await env.DB.prepare(
    `UPDATE cotizaciones SET saldo_pagado = ?1, factura = COALESCE(factura, ?2),
       estado = CASE estado WHEN 'apartada' THEN 'liquidada' ELSE 'conflicto' END
     WHERE id = ?3 AND saldo_pagado IS NULL AND (factura IS NULL OR factura = ?2)`,
  ).bind(ahora, factura.id, id).run();
}

/* ---------- páginas de pago abiertas ---------- */

/**
 * Cierra la página de pago de una cotización. Devuelve «pagada» si alguien alcanzó a pagar.
 * Sin esto, un enlace viejo podría cobrar dos veces.
 */
export async function cerrarSesion(env, id) {
  let s = await buscar(env, `/v1/checkout/sessions/${id}`);
  if (!s) return "cerrada";
  if (s.status === "open") {
    try {
      s = await stripe(env, "POST", `/v1/checkout/sessions/${id}/expire`);
    } catch (e) {
      // Pudo completarse justo ahora; si no, el fallo se propaga.
      s = await stripe(env, "GET", `/v1/checkout/sessions/${id}`);
      if (s.status === "open") throw e;
    }
  }
  return s.status === "complete" ? "pagada" : "cerrada";
}
