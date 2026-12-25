/*
 * Vicente Diablo · vida de una cotización: anticipo pagado → fecha apartada → factura del saldo → liquidada.
 *
 * D1 es la fuente de verdad. Cada paso se guarda en cuanto ocurre y se decide mirando el estado real
 * (D1 y Stripe), así que un webhook repetido no duplica nada y uno que falló a la mitad sigue donde se
 * quedó, aunque ya hayan pasado las 24 h que Stripe recuerda las claves de idempotencia.
 */
import { SITIO, hoyMexico, sumarDias, ahoraISO, fechaLarga, huella } from "./_util.js";
import { stripe, esDelSitio, idDe, idiomaDeStripe, AVISO } from "./_stripe.js";

/** Días antes de la presentación en que vence el saldo. */
const SALDO_DIAS_ANTES = 7;
/** Código fiscal de Stripe Tax para una presentación en vivo (servicio general). */
export const CODIGO_FISCAL = "txcd_20030000";
/** Cobro mínimo que acepta Stripe por moneda, en centavos. */
export const COBRO_MINIMO = { usd: 50, mxn: 1000, eur: 50 };
/** Tope de Stripe por cobro. */
export const TOTAL_MAXIMO = 99_999_999;

export const conImpuestos = (env) => env.STRIPE_TAX === "si";

/** El saldo vence 7 días antes de la presentación o, si ya no se alcanza, mañana. */
export function vencimiento(fecha, hoy = hoyMexico()) {
  const [antes, manana] = [sumarDias(fecha, -SALDO_DIAS_ANTES), sumarDias(hoy, 1)];
  return antes > manana ? antes : manana;
}
// A las 5 de la tarde en México: Stripe escribe la fecha según el huso de la cuenta, y más tarde ya diría el día siguiente.
const horaLimite = (dia) => Math.floor(new Date(`${dia}T17:00:00-06:00`).getTime() / 1000);

export const leerCotizacion = (env, id) =>
  typeof id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(id)
    ? env.DB.prepare("SELECT * FROM cotizaciones WHERE id = ?").bind(id).first()
    : null;

/** Condición SQL; la fecha va en ?1. */
export const OCUPADA = `(EXISTS (SELECT 1 FROM cotizaciones o WHERE o.fecha = ?1 AND o.estado IN ('apartada','liquidada'))
  OR EXISTS (SELECT 1 FROM bloqueos b WHERE b.fecha = ?1))`;

/** Condición SQL; la fecha va en ?1. Aparte, porque un concierto solo estorba a las reservas del sitio. */
export const CON_CONCIERTO = "EXISTS (SELECT 1 FROM conciertos k WHERE k.fecha = ?1)";

/** Verdadero si la fecha ya está apartada o Vicente la bloqueó; con `conciertos`, también si ese día toca en público. */
export async function fechaOcupada(env, fecha, conciertos = false) {
  const r = await env.DB.prepare(`SELECT (${OCUPADA}${conciertos ? ` OR ${CON_CONCIERTO}` : ""}) AS ocupada`).bind(fecha).first();
  return Boolean(r.ocupada);
}

/**
 * ¿Ya no se puede pagar el anticipo de esta cotización? Un concierto solo estorba a las reservas del sitio:
 * en las del panel Vicente ya decidió que alcanza a hacer las dos cosas.
 */
export const diaOcupado = (env, c) => fechaOcupada(env, c.fecha, c.origen === "sitio");

const haceDias = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
/**
 * Borra las reservas del sitio que nadie pagó: las de una fecha que ya pasó y, como dice el aviso de privacidad, las de hace
 * más de 30 días, también canceladas. Si intentaron pagar hace poco se espera: el aviso de Stripe puede tardar 3 días.
 * Antes de borrar pregunta a Stripe: si alguien pagó y el aviso no llegó, la registra. Va de diez en diez y nunca falla:
 * la que no se pueda revisar se queda para la próxima.
 */
export async function limpiarReservas(env, origen) {
  const hoy = hoyMexico(), anotar = (e) => console.error(e?.message);
  try {
    const { results } = await env.DB.prepare(
      `SELECT * FROM cotizaciones WHERE origen = 'sitio' AND pago IS NULL AND ((estado = 'pendiente' AND fecha < ?1)
         OR (estado IN ('pendiente','cancelada') AND creado < ?2 AND COALESCE(aceptado, '') < ?3)) ORDER BY creado LIMIT 10`,
    ).bind(hoy, haceDias(30), haceDias(4)).all();
    await Promise.all(results.map(async (c) => {
      const s = c.sesion && (await buscar(env, `/v1/checkout/sessions/${c.sesion}`));
      if (s?.payment_status !== "paid") return env.DB.prepare("DELETE FROM cotizaciones WHERE id = ? AND pago IS NULL AND sesion IS ?").bind(c.id, c.sesion).run();
      if (c.fecha < hoy) return enConflicto(env, c.id, s.id, idDe(s.payment_intent), idDe(s.customer));
      return confirmarAnticipo(env, s, origen);
    }).map((p) => p.catch(anotar)));
  } catch (e) {
    anotar(e);
  }
}

/* ---------- anticipo pagado ---------- */

/**
 * Aparta la fecha, cierra las otras páginas de pago de ese día y manda la factura. Devuelve la cotización.
 * Con `aparte`, lo que depende de Stripe sigue después de responder: la persona no espera la factura.
 */
export async function confirmarAnticipo(env, sesion, origen, aparte) {
  const id = sesion.metadata.cotizacion;
  const pago = idDe(sesion.payment_intent);
  const cliente = idDe(sesion.customer);
  let c = await leerCotizacion(env, id);
  // Un pago sin su cotización no debe pasar en silencio: Stripe reintenta y avisa del fallo.
  if (!c) throw new Error("El pago no corresponde a ninguna cotización");

  if (c.estado === "pendiente") c = (await apartar(env, c, sesion.id, pago, cliente)) || (await leerCotizacion(env, id));
  // La fecha se vendió, se bloqueó o la cotización se canceló mientras esta persona pagaba.
  if (!c.pago) c = await enConflicto(env, id, sesion.id, pago, cliente);
  if (c.pago !== pago) {
    await registrarPagoDoble(env, c, sesion.id, pago, cliente);
    return c;
  }
  const resto = trasApartar(env, c, origen);
  if (aparte) aparte(resto);
  else await resto;
  return c;
}

async function trasApartar(env, c, origen) {
  if (c.estado === "apartada" || c.estado === "liquidada") await cerrarPaginas(env, c.fecha);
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

/** Condición SQL de `mover`: al contrato le toca otra factura del saldo. El día del evento ya no: vencería después. */
const OTRA_FACTURA = "saldo_pagado IS NULL AND total > anticipo AND (estado = 'conflicto' OR (estado = 'apartada' AND ?1 > ?10))";
/**
 * Cambia el día, la hora o el lugar de un contrato pagado, en una sola instrucción. Null si el día se ocupó o el contrato
 * cambió mientras tanto. Uno que pagó y se quedó sin fecha («conflicto») queda apartado o liquidado en la que se le ponga.
 * `factura_url` se vacía para que `facturarSaldo` haga la factura nueva, ahora o al reintentar.
 */
export async function mover(env, c, { fecha, hora, lugar, region = c.region, detalle = c.detalle }) {
  try {
    return await env.DB.prepare(
      `UPDATE cotizaciones SET fecha = ?1, hora = ?2, lugar = ?3, region = ?11, detalle = ?12,
         estado = CASE WHEN estado <> 'conflicto' THEN estado WHEN saldo_pagado IS NULL AND total > anticipo THEN 'apartada' ELSE 'liquidada' END,
         factura_url = CASE WHEN ${OTRA_FACTURA} THEN NULL ELSE factura_url END,
         factura_vence = CASE WHEN ${OTRA_FACTURA} THEN ?4 ELSE factura_vence END
       WHERE id = ?5 AND estado = ?6 AND fecha = ?7 AND hora = ?8 AND lugar = ?9
         AND ((fecha = ?1 AND estado <> 'conflicto') OR NOT ${OCUPADA}) RETURNING *`,
    ).bind(fecha, hora, lugar, vencimiento(fecha), c.id, c.estado, c.fecha, c.hora, c.lugar, hoyMexico(), region, detalle).first();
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
    `INSERT OR IGNORE INTO cotizaciones (id, creado, nombre, correo, telefono, origen, region, formato, horas, musicos, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, estado, aceptado, sesion, pago, cliente, anticipo_pagado)
     SELECT ?1, ?2, nombre, correo, telefono, origen, region, formato, horas, musicos, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, 'conflicto', aceptado, ?3, ?4, ?5, ?2 FROM cotizaciones WHERE id = ?6`,
  ).bind(`doble-${(await huella(pago || sesion)).slice(0, 32)}`, ahoraISO(), sesion, pago, cliente, c.id).run();
}

/* ---------- factura del saldo ---------- */

const dia = (c) => fechaLarga(c.fecha, c.idioma);
const T = {
  es: {
    concepto: (c) => `Saldo de la presentación de Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Saldo de la presentación de Vicente Diablo el ${dia(c)}${c.hora ? ` a las ${c.hora}` : ""} en ${c.lugar}.`,
    pie: (o) => `${AVISO.es.cargo} Condiciones: ${o}/legal/terminos/`,
  },
  en: {
    concepto: (c) => `Balance for Vicente Diablo’s performance · ${dia(c)}`,
    descripcion: (c) => `Balance for Vicente Diablo’s performance on ${dia(c)}${c.hora ? ` at ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (o) => `${AVISO.en.cargo} Terms: ${o}/legal/terminos/`,
  },
  nl: {
    concepto: (c) => `Restbedrag voor het optreden van Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Restbedrag voor het optreden van Vicente Diablo op ${dia(c)}${c.hora ? ` om ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (o) => `${AVISO.nl.cargo} Voorwaarden: ${o}/legal/terminos/`,
  },
  fr: {
    concepto: (c) => `Solde du concert de Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Solde du concert de Vicente Diablo le ${dia(c)}${c.hora ? ` à ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (o) => `${AVISO.fr.cargo} Conditions : ${o}/legal/terminos/`,
  },
};

const descripcionDe = (c) => (T[c.idioma] || T.es).descripcion(c);

/** ¿Sigue apartada y con los mismos datos? Pudieron cancelarla o cambiarla de día mientras se hacía la factura. */
async function sigueIgual(env, c) {
  const a = await leerCotizacion(env, c.id);
  return a.estado === "apartada" && ["fecha", "hora", "lugar"].every((k) => a[k] === c[k]);
}

/** Lo de una factura se guarda solo si el contrato sigue en el mismo día, hora y lugar: si lo movieron, quien lo movió hace la suya. */
const MISMO = "id = ? AND fecha = ? AND hora = ? AND lugar = ?";
const mismo = (c) => [c.id, c.fecha, c.hora, c.lugar];

/** Crea, cierra y envía la factura del saldo. `factura_url` se guarda al final: es la señal de que ya se envió. */
export async function facturarSaldo(env, c, origen) {
  if (c.factura && c.factura_url) return;
  let f = c.factura ? await facturaVigente(env, c.factura) : null;
  // El contrato cambió de día, hora o lugar. Stripe no deja corregir el vencimiento de una factura abierta: se anula y sale otra.
  if (f && !["paid", "void"].includes(f.status) && f.description !== descripcionDe(c)) {
    await anularFactura(env, f.id);
    f = await facturaVigente(env, f.id); // si alcanzaron a pagarla, sigue ahí
  }
  // Sin factura, o si la borraron o anularon en Stripe antes de mandarla.
  if (!f || f.status === "void") f = await crearFactura(env, c, origen);

  if (f.status === "draft") {
    if (!f.lines?.data?.length) await agregarConcepto(env, c, f);
    const manana = sumarDias(hoyMexico(), 1);
    if (f.due_date && f.due_date < horaLimite(manana)) {
      // Se reanudó tarde: el plazo guardado ya pasó.
      await stripe(env, "POST", `/v1/invoices/${f.id}`, { due_date: horaLimite(manana) });
      await env.DB.prepare("UPDATE cotizaciones SET factura_vence = ? WHERE id = ?").bind(manana, c.id).run();
    }
    // Si la cancelaron o la movieron mientras tanto, la factura no llega a existir.
    if (!(await sigueIgual(env, c))) {
      await anularFactura(env, f.id);
      return;
    }
    try {
      f = await stripe(env, "POST", `/v1/invoices/${f.id}/finalize`, { auto_advance: false });
    } catch (e) {
      // El webhook y la página de gracias pueden coincidir: si el otro ya la cerró, se sigue con esa.
      f = await stripe(env, "GET", `/v1/invoices/${f.id}`);
      if (f.status === "draft") throw e;
    }
  }
  if (f.status === "open") {
    if (!(await sigueIgual(env, c))) {
      await anularFactura(env, f.id);
      return;
    }
    await stripe(env, "POST", `/v1/invoices/${f.id}/send`, {}, { idempotencia: `${SITIO}-enviar-${f.id}-${hoyMexico()}` });
  }
  await env.DB.prepare(`UPDATE cotizaciones SET factura_url = ? WHERE ${MISMO}`).bind(f.hosted_invoice_url || "", ...mismo(c)).run();
  if (f.status === "paid") await saldoPagado(env, conMarca(f, c));
}

/** La factura con la marca de este contrato: corregida en Stripe puede venir sin ella. */
const conMarca = (f, c) => ({ ...f, metadata: { sitio: SITIO, tipo: "saldo", cotizacion: c.id } });

async function crearFactura(env, c, origen) {
  // Si ya se creó pero no alcanzó a guardarse en D1, se recupera del cliente (que es exclusivo de este pago).
  const previas = await stripe(env, "GET", "/v1/invoices", { customer: c.cliente, limit: 100 });
  let f = previas.data.find((x) => esDelSitio(x) && x.metadata.tipo === "saldo" && x.metadata.cotizacion === c.id && x.status !== "void" && x.description === descripcionDe(c));
  if (!f) {
    const vence = vencimiento(c.fecha);
    const descripcion = descripcionDe(c);
    // En qué idioma le escribe Stripe. Si no se puede guardar, la factura sale igual.
    await stripe(env, "POST", `/v1/customers/${c.cliente}`, { preferred_locales: [idiomaDeStripe(c.idioma)] }).catch((e) => console.error(e.message));
    f = await stripe(env, "POST", "/v1/invoices", {
      customer: c.cliente,
      currency: c.moneda,
      collection_method: "send_invoice",
      due_date: horaLimite(vence),
      auto_advance: false,
      automatic_tax: conImpuestos(env) ? { enabled: true } : undefined,
      description: descripcion,
      footer: (T[c.idioma] || T.es).pie(origen),
      metadata: { sitio: SITIO, tipo: "saldo", cotizacion: c.id, fecha: c.fecha },
    }, { idempotencia: `${SITIO}-saldo-${c.id}-${vence}-${c.factura || "primera"}-${(await huella(descripcion)).slice(0, 12)}` });
    await env.DB.prepare(`UPDATE cotizaciones SET factura_vence = ? WHERE ${MISMO}`).bind(vence, ...mismo(c)).run();
  }
  await env.DB.prepare(`UPDATE cotizaciones SET factura = ? WHERE ${MISMO}`).bind(f.id, ...mismo(c)).run();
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
export async function buscar(env, ruta) {
  try {
    return await stripe(env, "GET", ruta);
  } catch (e) {
    if (e.estado === 404) return null;
    throw e;
  }
}

/** La factura guardada o, si la corrigieron en Stripe, la que la reemplazó. Null si no existe o es de otro negocio. */
export async function facturaVigente(env, id) {
  let f = await buscar(env, `/v1/invoices/${id}`);
  if (!f || f.deleted || !esDelSitio(f)) return null;
  // Al corregirla, Stripe anula la original y anota ahí la última revisión.
  if (f.status === "void" && f.latest_revision) f = (await buscar(env, `/v1/invoices/${idDe(f.latest_revision)}`)) || f;
  return f;
}

/** Borra la factura si es borrador o la anula si sigue abierta. Una pagada no se toca. */
export async function anularFactura(env, id) {
  const f = await facturaVigente(env, id);
  if (f?.status === "draft") await stripe(env, "DELETE", `/v1/invoices/${f.id}`);
  else if (f?.status === "open" || f?.status === "uncollectible") await stripe(env, "POST", `/v1/invoices/${f.id}/void`);
}

/** `invoice.paid` del saldo. Si la cotización ya no estaba apartada, queda en conflicto para devolverlo. */
export async function saldoPagado(env, factura) {
  const c = await cotizacionDe(env, factura);
  if (!c) return;
  const pagada = factura.status_transitions?.paid_at; // el aviso puede llegar días después
  await env.DB.prepare(
    `UPDATE cotizaciones SET saldo_pagado = ?1, factura = ?2, factura_url = COALESCE(?3, factura_url),
       estado = CASE estado WHEN 'apartada' THEN 'liquidada' ELSE 'conflicto' END
     WHERE id = ?4 AND saldo_pagado IS NULL`,
  ).bind(pagada ? new Date(pagada * 1000).toISOString() : ahoraISO(), factura.id, factura.hosted_invoice_url || null, c.id).run();
}

/**
 * El aviso de Stripe puede no llegar: antes de cobrarle a quien ya pagó se pregunta por su factura y, si está pagada, se registra.
 * Devuelve la cotización como quedó. Nunca falla: si Stripe no responde, se queda como estaba.
 */
export async function revisarSaldo(env, c) {
  if (c.estado !== "apartada" || !c.factura) return c;
  try {
    const f = await facturaVigente(env, c.factura);
    if (f?.status !== "paid") return c;
    await saldoPagado(env, conMarca(f, c));
    return await leerCotizacion(env, c.id);
  } catch (e) {
    console.error(e?.message);
    return c;
  }
}

/**
 * Cotización a la que corresponde una factura pagada, o null si no es un saldo de este sitio. Corregirla en
 * Stripe crea otra con otro id. Un saldo que no se puede relacionar falla, para que se vea en Stripe.
 */
async function cotizacionDe(env, factura) {
  const previa = idDe(factura.from_invoice?.invoice);
  const directa = await env.DB.prepare("SELECT * FROM cotizaciones WHERE factura IN (?, ?)").bind(factura.id, previa || factura.id).first();
  if (directa?.factura === factura.id || (directa && !directa.saldo_pagado)) return directa;
  if (!directa && (!esDelSitio(factura) || factura.metadata.tipo !== "saldo")) return null;
  const c = directa ? null : await leerCotizacion(env, factura.metadata.cotizacion);
  if (c && !c.saldo_pagado) {
    if (!c.factura) return c;
    // Corregida más de una vez: la guardada ya no se puede pagar.
    const guardada = await buscar(env, `/v1/invoices/${c.factura}`);
    if (!guardada || guardada.status === "void") return c;
  }
  throw new Error("El saldo pagado no corresponde a la factura de ninguna cotización");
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

/**
 * Cuántas se cierran en una sola solicitud: Cloudflare permite 50 llamadas y la factura del saldo necesita otras.
 * También es el tope de reservas del sitio sin pagar a la vez, para que siempre alcance.
 */
export const PAGINAS = 35;
/** Duran 31 minutos: las que se abrieron antes de este momento ya vencieron. */
export const desdeAbiertas = () => new Date(Date.now() - 40 * 60_000).toISOString();

/**
 * Cierra las páginas de pago abiertas de los días que ya no están libres: cada pago que entre ahí habría que
 * devolverlo y Stripe se queda con su comisión. Nunca falla: si una no se cierra, su pago queda en «conflicto».
 * Con `soloSitio` no toca las cotizaciones del panel.
 */
export async function cerrarPaginas(env, desde, hasta = desde, { soloSitio = false } = {}) {
  const anotar = (e) => console.error(e?.message);
  try {
    const { results } = await env.DB.prepare(
      `SELECT sesion FROM cotizaciones WHERE estado = 'pendiente' AND sesion IS NOT NULL AND fecha BETWEEN ? AND ? AND aceptado >= ?
         ${soloSitio ? "AND origen = 'sitio'" : ""} ORDER BY aceptado DESC LIMIT ${PAGINAS}`,
    ).bind(desde, hasta, desdeAbiertas()).all();
    // Sin consultarlas antes, para gastar una sola llamada en cada una: si ya no estaba abierta, Stripe lo rechaza con 400.
    await Promise.all(results.map((p) => stripe(env, "POST", `/v1/checkout/sessions/${p.sesion}/expire`).catch((e) => e.estado === 400 || anotar(e))));
  } catch (e) {
    anotar(e);
  }
}
