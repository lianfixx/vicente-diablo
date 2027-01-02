/*
 * Vicente Diablo · vida de una cotización: anticipo pagado → fecha apartada → factura del saldo → liquidada.
 *
 * D1 es la fuente de verdad. Cada paso se guarda en cuanto ocurre y se decide mirando el estado real
 * (D1 y Stripe), así que un webhook repetido no duplica nada y uno que falló a la mitad sigue donde se
 * quedó, aunque ya hayan pasado las 24 h que Stripe recuerda las claves de idempotencia.
 */
import { SITIO, hoyMexico, sumarDias, ahoraISO, aleatorio, huella } from "./_util.js";
import { stripe, esDelSitio, idDe, idiomaDeStripe, AVISO, EN_ESTADO_DE_CUENTA } from "./_stripe.js";
import { VIAJE, CERRADA, ocupada } from "./_agenda.js";
import { FILA, fechasDe, ultimoDia, diasCortos } from "./_dias.js";
import { REGRESADO } from "./_cancelacion.js";
import { contar, noticias } from "./_noticias.js";

/** Días antes de la presentación en que vence el saldo; si son varias, antes de la primera. */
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
    ? env.DB.prepare(`SELECT ${FILA} FROM cotizaciones WHERE id = ?`).bind(id).first()
    : null;

/** El anticipo sigue en manos de Vicente: ni se devolvió completo ni se perdió con el banco. */
export const anticipoEnPie = (c) => c.devuelto < c.anticipo && c.disputa_estado !== "lost";
/** ¿Todavía se le cobra el saldo? Al contrato en pie, o al que se canceló a última hora y se dejó por cobrar. */
export const debeSaldo = (c) => !c.saldo_pagado && c.total > c.anticipo && ((c.estado === "apartada" && anticipoEnPie(c)) || (c.estado === "cancelada" && c.por_cobrar === 1));

/** Con qué empieza `pago` cuando el anticipo no entró por Stripe (functions/api/panel/pagado.js). Su saldo tampoco se factura ahí. */
export const FUERA = "fuera-";
export const pagoFuera = (c) => Boolean(c.pago?.startsWith(FUERA));

const haceDias = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
/**
 * Borra las reservas del sitio que nadie pagó: las de una fecha que ya pasó y, como dice el aviso de privacidad, las de hace
 * más de 30 días, también canceladas. Si intentaron pagar hace poco se espera: el aviso de Stripe puede tardar 3 días.
 * Antes de borrar pregunta a Stripe: si alguien pagó y el aviso no llegó, la registra. Va de diez en diez y nunca falla:
 * la que no se pueda revisar se queda para la próxima.
 */
export async function limpiarReservas(env, origen, fondo) {
  const hoy = hoyMexico(), anotar = (e) => console.error(e?.message);
  try {
    const { results } = await env.DB.prepare(
      `SELECT ${FILA} FROM cotizaciones WHERE origen = 'sitio' AND pago IS NULL AND ((estado = 'pendiente' AND fecha < ?1)
         OR (estado IN ('pendiente','cancelada') AND creado < ?2 AND COALESCE(aceptado, '') < ?3)) ORDER BY creado LIMIT 10`,
    ).bind(hoy, haceDias(30), haceDias(4)).all();
    await Promise.all(results.map(async (c) => {
      const s = c.sesion && (await buscar(env, `/v1/checkout/sessions/${c.sesion}`));
      if (s?.payment_status !== "paid") return env.DB.prepare("DELETE FROM cotizaciones WHERE id = ? AND pago IS NULL AND sesion IS ?").bind(c.id, c.sesion).run();
      if (c.fecha < hoy) return enConflicto(env, c.id, s.id, idDe(s.payment_intent), idDe(s.customer), fondo);
      return confirmarAnticipo(env, s, origen, fondo);
    }).map((p) => p.catch(anotar)));
  } catch (e) {
    anotar(e);
  }
}

/* ---------- anticipo pagado ---------- */

/**
 * Aparta la fecha, cierra las páginas de pago que ya no caben y manda la factura. Devuelve la cotización.
 * `fondo` es `enSegundoPlano(contexto)` y sirve para avisar al teléfono. Con `sinEsperar`, lo que depende de Stripe también
 * sigue después de responder: la persona no espera la factura.
 */
export async function confirmarAnticipo(env, sesion, origen, fondo, { sinEsperar = false } = {}) {
  const id = sesion.metadata.cotizacion;
  const pago = idDe(sesion.payment_intent);
  const cliente = idDe(sesion.customer);
  let c = await leerCotizacion(env, id);
  // Un pago sin su cotización no debe pasar en silencio: Stripe reintenta y avisa del fallo.
  if (!c) throw new Error("El pago no corresponde a ninguna cotización");

  if (c.estado === "pendiente") {
    const apartada = await apartar(env, c, sesion.id, pago, cliente);
    if (apartada) contar(env, fondo, noticias.apartada(apartada));
    c = apartada || (await leerCotizacion(env, id));
  }
  // La fecha se vendió, se bloqueó o la cotización se canceló mientras esta persona pagaba.
  if (!c.pago) c = await enConflicto(env, id, sesion.id, pago, cliente, fondo);
  if (c.pago !== pago) {
    await registrarPagoDoble(env, c, sesion.id, pago, cliente, fondo);
    return c;
  }
  const resto = trasApartar(env, c, origen, fondo);
  if (sinEsperar) fondo(resto);
  else await resto;
  return c;
}

async function trasApartar(env, c, origen, fondo) {
  if (c.estado === "apartada" || c.estado === "liquidada") await cerrarPaginas(env, c.fecha, ultimoDia(c));
  if (debeSaldo(c)) await facturarSaldo(env, c, origen, fondo);
}

/** Aparta todos los días en una sola instrucción, si todavía caben; el índice único de D1 es la última barrera del primero. */
export async function apartar(env, c, sesion, pago, cliente) {
  const saldo = c.total - c.anticipo;
  const ahora = ahoraISO();
  try {
    return await env.DB.prepare(
      `UPDATE cotizaciones SET estado = ?1, sesion = ?2, pago = ?3, cliente = ?4, anticipo_pagado = ?5, saldo_pagado = ?6, factura_vence = ?7
       WHERE id = ?8 AND estado = 'pendiente' AND NOT ${CERRADA} RETURNING ${FILA}`,
    ).bind(saldo > 0 ? "apartada" : "liquidada", sesion, pago, cliente, ahora,
      saldo > 0 ? null : ahora, saldo > 0 ? vencimiento(c.fecha) : null, c.id).first();
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) return null;
    throw e;
  }
}

/** Condición SQL de `mover`: al contrato le toca otra factura del saldo. El día del evento ya no: vencería después. */
const OTRA_FACTURA = "saldo_pagado IS NULL AND total > anticipo AND (estado IN ('conflicto','cancelada') OR (estado = 'apartada' AND ?1 > ?10))";
/** Condición SQL de `mover`: ese día ya es de este contrato y sigue en pie. Aunque después se haya bloqueado, se queda. */
const YA_ES_SUYO = (fecha) => `(cotizaciones.estado IN ('apartada','liquidada') AND (cotizaciones.fecha = ${fecha}
  OR EXISTS (SELECT 1 FROM cotizacion_dias p WHERE p.cotizacion = cotizaciones.id AND p.fecha = ${fecha})))`;
/**
 * Cambia los días, la hora o el lugar de un contrato pagado, todo o nada. Null si algún día se ocupó o el contrato cambió
 * mientras tanto: lo dice `movido`, que es nuevo en cada cambio. Uno que pagó y se quedó sin fecha («conflicto»), o que se
 * canceló y va a usar lo pagado en otra, queda apartado o liquidado en las que se le pongan.
 * `factura_url` se vacía para que `facturarSaldo` haga la factura nueva, ahora o al reintentar.
 */
export async function mover(env, c, { fechas, hora, lugar, region = c.region, detalle = c.detalle }) {
  const [fecha, lista, marca] = [fechas[0], JSON.stringify(fechas), `${ahoraISO()} ${aleatorio(6)}`];
  const suyo = "cotizacion = (SELECT id FROM cotizaciones WHERE id = ?1 AND movido = ?2)";
  try {
    const [, , , { results: [movida] }] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE cotizaciones SET fecha = ?1, hora = ?2, lugar = ?3, region = ?11, detalle = ?12, movido = ?14,
           estado = CASE WHEN estado NOT IN ('conflicto','cancelada') THEN estado WHEN saldo_pagado IS NULL AND total > anticipo THEN 'apartada' ELSE 'liquidada' END,
           cancelo = '', por_devolver = 0, compensar = 0, por_cobrar = 0,
           factura_url = CASE WHEN ${OTRA_FACTURA} THEN NULL ELSE factura_url END,
           factura_vence = CASE WHEN ${OTRA_FACTURA} THEN ?4 ELSE factura_vence END
         WHERE id = ?5 AND estado = ?6 AND fecha = ?7 AND hora = ?8 AND lugar = ?9 AND movido IS ?15
           AND NOT EXISTS (SELECT 1 FROM json_each(?13) j WHERE NOT ${YA_ES_SUYO("j.value")} AND ${ocupada("j.value", "cotizaciones.id")})`,
      ).bind(fecha, hora, lugar, vencimiento(fecha), c.id, c.estado, c.fecha, c.hora, c.lugar, hoyMexico(), region, detalle, lista, marca, c.movido),
      env.DB.prepare(`DELETE FROM cotizacion_dias WHERE ${suyo}`).bind(c.id, marca),
      env.DB.prepare("INSERT INTO cotizacion_dias (cotizacion, fecha) SELECT c.id, j.value FROM cotizaciones c, json_each(?3) j WHERE c.id = ?1 AND c.movido = ?2 AND j.value <> c.fecha").bind(c.id, marca, lista),
      env.DB.prepare(`SELECT ${FILA} FROM cotizaciones WHERE id = ?1 AND movido = ?2`).bind(c.id, marca),
    ]);
    return movida || null;
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) return null;
    throw e;
  }
}

async function enConflicto(env, id, sesion, pago, cliente, fondo) {
  const fila = await env.DB.prepare(
    `UPDATE cotizaciones SET estado = 'conflicto', sesion = ?, pago = ?, cliente = ?, anticipo_pagado = ?
     WHERE id = ? AND estado IN ('pendiente','cancelada') AND pago IS NULL RETURNING ${FILA}`,
  ).bind(sesion, pago, cliente, ahoraISO(), id).first();
  if (fila) contar(env, fondo, noticias.conflicto(fila));
  return fila || leerCotizacion(env, id);
}

/**
 * Segundo pago de una misma cotización (no debería ocurrir: al abrir una página de pago se cierra la anterior).
 * Queda como fila aparte en «conflicto» para que se vea en el panel y se devuelva.
 */
async function registrarPagoDoble(env, c, sesion, pago, cliente, fondo) {
  const id = `doble-${(await huella(pago || sesion)).slice(0, 32)}`, ahora = ahoraISO();
  const [{ results: [fila] }] = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO cotizaciones (id, creado, nombre, correo, telefono, origen, region, formato, horas, musicos, sonido, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, estado, aceptado, sesion, pago, cliente, anticipo_pagado)
       SELECT ?1, ?2, nombre, correo, telefono, origen, region, formato, horas, musicos, sonido, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, 'conflicto', aceptado, ?3, ?4, ?5, ?2 FROM cotizaciones WHERE id = ?6 RETURNING *`,
    ).bind(id, ahora, sesion, pago, cliente, c.id),
    env.DB.prepare("INSERT OR IGNORE INTO cotizacion_dias (cotizacion, fecha) SELECT d.id, x.fecha FROM cotizaciones d, cotizacion_dias x WHERE d.id = ?1 AND d.creado = ?3 AND x.cotizacion = ?2").bind(id, c.id, ahora), // solo al crearla: después el contrato pudo cambiar de días
  ]);
  if (fila) contar(env, fondo, noticias.doble({ ...fila, dias: c.dias }));
}

/* ---------- factura del saldo ---------- */

const dia = (c) => diasCortos(fechasDe(c), c.idioma);
const T = {
  es: {
    concepto: (c) => `Saldo de la presentación de Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Saldo de la presentación de Vicente Diablo el ${dia(c)}${c.hora ? ` a las ${c.hora}` : ""} en ${c.lugar}.`,
    pie: (contrato, condiciones) => `${AVISO.es.cargo} Tu contrato está en ${contrato} y las condiciones en ${condiciones}`,
  },
  en: {
    concepto: (c) => `Balance for Vicente Diablo’s performance · ${dia(c)}`,
    descripcion: (c) => `Balance for Vicente Diablo’s performance on ${dia(c)}${c.hora ? ` at ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (contrato, condiciones) => `${AVISO.en.cargo} Your contract is at ${contrato} and the terms are at ${condiciones}`,
  },
  nl: {
    concepto: (c) => `Restbedrag voor het optreden van Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Restbedrag voor het optreden van Vicente Diablo op ${dia(c)}${c.hora ? ` om ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (contrato, condiciones) => `${AVISO.nl.cargo} Je contract staat op ${contrato} en de voorwaarden op ${condiciones}`,
  },
  fr: {
    concepto: (c) => `Solde du concert de Vicente Diablo · ${dia(c)}`,
    descripcion: (c) => `Solde du concert de Vicente Diablo le ${dia(c)}${c.hora ? ` à ${c.hora}` : ""}, ${c.lugar}.`,
    pie: (contrato, condiciones) => `${AVISO.fr.cargo} Votre contrat est sur ${contrato} et les conditions sur ${condiciones}`,
  },
};

const descripcionDe = (c) => (T[c.idioma] || T.es).descripcion(c);
/** ¿La factura es de otros días, hora o lugar? Con muchos días no se dicen todos, así que la descripción sola no basta. */
const esDeAntes = (f, c) => f.description !== descripcionDe(c) || Boolean(f.metadata?.movido && f.metadata.movido !== (c.movido || "no"));
/** Pie de las dos facturas, la del anticipo y la del saldo: cómo aparece el cobro y la dirección privada de su contrato. */
export const pieDeFactura = (origen, c) => (T[c.idioma] || T.es).pie(`${origen}/cotizacion/?c=${c.id}`, `${origen}/legal/terminos/`);

/** ¿Se le sigue cobrando y con los mismos datos? Pudieron cancelarla o cambiarla de día mientras se hacía la factura. */
async function sigueIgual(env, c) {
  const a = await leerCotizacion(env, c.id);
  return debeSaldo(a) && a.movido === c.movido;
}

/** Lo de una factura se guarda solo si el contrato sigue en los mismos días, hora y lugar: si lo movieron, quien lo movió hace la suya. */
const MISMO = "id = ? AND movido IS ?";
const mismo = (c) => [c.id, c.movido];

/** Factura el saldo. Si no sale, el fallo se propaga y se avisa al teléfono una sola vez, no en cada reintento de Stripe. */
export async function facturarSaldo(env, c, origen, fondo) {
  if ((c.factura && c.factura_url) || pagoFuera(c)) return;
  try {
    await mandarFactura(env, c, origen, fondo);
  } catch (e) {
    if (e?.codigo === "idempotency_key_in_use") return; // la página de gracias y el aviso de Stripe coincidieron: la manda el otro
    const nueva = await env.DB.prepare(
      "UPDATE cotizaciones SET factura_fallo = ? WHERE id = ? AND factura_fallo IS NULL AND factura_url IS NULL AND saldo_pagado IS NULL AND (estado = 'apartada' OR por_cobrar = 1) RETURNING " + FILA,
    ).bind(ahoraISO(), c.id).first().catch(() => null);
    if (nueva) contar(env, fondo, noticias.factura(nueva));
    // Stripe repite un día entero la respuesta de una clave, también si fue un error: con otra hora, el siguiente intento es nuevo.
    else await env.DB.prepare("UPDATE cotizaciones SET factura_fallo = ? WHERE id = ? AND factura_fallo IS NOT NULL AND factura_url IS NULL").bind(ahoraISO(), c.id).run().catch(() => {});
    throw e;
  }
}

/** Crea, cierra y envía la factura del saldo. `factura_url` se guarda al final: es la señal de que ya se envió. */
async function mandarFactura(env, c, origen, fondo) {
  let f = c.factura ? await facturaVigente(env, c.factura) : null;
  // El contrato cambió de día, hora o lugar. Stripe no deja corregir el vencimiento de una factura abierta: se anula y sale otra.
  if (f && !["paid", "void"].includes(f.status) && esDeAntes(f, c)) {
    await anularFactura(env, f.id);
    f = await facturaVigente(env, f.id); // si alcanzaron a pagarla, sigue ahí
  }
  // Sin factura, o si la borraron o anularon en Stripe antes de mandarla.
  if (!f || f.status === "void") f = await crearFactura(env, c, origen);
  if (!f) return;

  if (f.status === "draft") {
    if (!f.lines?.data?.length) {
      try { await agregarConcepto(env, c, f); } catch (e) {
        if (!(e.estado >= 400 && e.estado < 500)) await stripe(env, "DELETE", `/v1/invoices/${f.id}`).catch(() => {});
        throw e;
      }
    }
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
    await stripe(env, "POST", `/v1/invoices/${f.id}/send`, {}, { idempotencia: `${SITIO}-enviar-${f.id}-${hoyMexico()}-${c.factura_fallo || ""}` });
  }
  // Con los días que faltaban al mandarla se sabe qué recordatorios ya no hacen falta.
  await env.DB.prepare(
    `UPDATE cotizaciones SET factura_url = ?, factura_fallo = NULL, recordado = CAST(julianday(factura_vence) - julianday(?) AS INTEGER) WHERE ${MISMO}`,
  ).bind(f.hosted_invoice_url || "", hoyMexico(), ...mismo(c)).run();
  if (f.status === "paid") await saldoPagado(env, conMarca(f, c), fondo);
}

/** La factura con la marca de este contrato: corregida en Stripe puede venir sin ella. */
const conMarca = (f, c) => ({ ...f, metadata: { sitio: SITIO, tipo: "saldo", cotizacion: c.id } });

async function crearFactura(env, c, origen) {
  // Si ya se creó pero no alcanzó a guardarse en D1, se recupera del cliente (que es exclusivo de este pago).
  const previas = await stripe(env, "GET", "/v1/invoices", { customer: c.cliente, limit: 100 });
  let f = previas.data.find((x) => esDelSitio(x) && x.metadata.tipo === "saldo" && x.metadata.cotizacion === c.id && x.status !== "void" && !esDeAntes(x, c));
  if (!f) {
    const vence = vencimiento(c.fecha);
    // En qué idioma le escribe Stripe. Si no se puede guardar, la factura sale igual.
    await stripe(env, "POST", `/v1/customers/${c.cliente}`, { preferred_locales: [idiomaDeStripe(c.idioma)] }).catch((e) => console.error(e.message));
    f = await stripe(env, "POST", "/v1/invoices", parametrosFactura(env, c, origen, vence), {
      idempotencia: `${SITIO}-saldo-${c.id}-${vence}-${c.factura || "primera"}-${c.factura_fallo || ""}-${c.movido || ""}-${(await huella(descripcionDe(c))).slice(0, 12)}`,
    });
    await env.DB.prepare(`UPDATE cotizaciones SET factura_vence = ? WHERE ${MISMO}`).bind(vence, ...mismo(c)).run();
  }
  const suya = await env.DB.prepare(`UPDATE cotizaciones SET factura = ?1 WHERE id = ?2 AND movido IS ?3 AND (factura IS ?4 OR factura = ?1) RETURNING id`).bind(f.id, c.id, c.movido, c.factura).first();
  if (suya) return f;
  await anularFactura(env, f.id);
  return null;
}

/** La factura del saldo, todavía sin concepto. La comprobación del panel hace una igual y la borra. */
export const parametrosFactura = (env, c, origen, vence, tipo = "saldo") => ({
  customer: c.cliente,
  currency: c.moneda,
  collection_method: "send_invoice",
  due_date: horaLimite(vence),
  auto_advance: false,
  automatic_tax: conImpuestos(env) ? { enabled: true } : undefined,
  description: descripcionDe(c),
  footer: pieDeFactura(origen, c),
  statement_descriptor: EN_ESTADO_DE_CUENTA.completo,
  metadata: { sitio: SITIO, tipo, cotizacion: c.id, fecha: c.fecha, movido: c.movido || "no" },
});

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

/**
 * `invoice.paid` del saldo. Una cancelada que se dejó por cobrar sigue cancelada, ya sin deuda. Si se canceló sin deberlo y el
 * pago entró casi al mismo tiempo, sigue cancelada y ese saldo se suma a lo que hay que devolverle. Cualquier otra que ya no
 * estaba apartada queda en conflicto.
 */
export async function saldoPagado(env, factura, fondo) {
  const c = await cotizacionDe(env, factura);
  if (!c) return;
  const pagada = factura.status_transitions?.paid_at; // el aviso puede llegar días después
  const fila = await env.DB.prepare(
    `UPDATE cotizaciones SET saldo_pagado = ?1, factura = ?2, factura_url = COALESCE(?3, factura_url),
       estado = CASE estado WHEN 'apartada' THEN 'liquidada' WHEN 'cancelada' THEN estado ELSE 'conflicto' END,
       por_devolver = CASE WHEN estado = 'cancelada' AND por_cobrar <> 1 THEN MAX(por_devolver, ${REGRESADO}) + total - anticipo ELSE por_devolver END
     WHERE id = ?4 AND saldo_pagado IS NULL RETURNING ${FILA}`,
  ).bind(pagada ? new Date(pagada * 1000).toISOString() : ahoraISO(), factura.id, factura.hosted_invoice_url || null, c.id).first();
  if (fila) contar(env, fondo, fila.estado === "liquidada" || (fila.estado === "cancelada" && fila.por_cobrar === 1) ? noticias.saldo(fila) : noticias.saldoSinContrato(fila));
}

/** El saldo se pagó por fuera. Si tiene factura abierta, queda pagada en Stripe para que nadie la pague otra vez. */
export async function saldarFuera(env, c) {
  const f = c.factura ? await facturaVigente(env, c.factura) : null;
  if (f?.status === "open" || f?.status === "uncollectible") return saldoPagado(env, conMarca(await stripe(env, "POST", `/v1/invoices/${f.id}/pay`, { paid_out_of_band: true }), c));
  if (f?.status === "draft") await anularFactura(env, f.id);
  await env.DB.prepare(
    "UPDATE cotizaciones SET saldo_pagado = ?, factura_fallo = NULL, estado = CASE WHEN estado = 'apartada' THEN 'liquidada' ELSE estado END WHERE id = ? AND saldo_pagado IS NULL",
  ).bind(ahoraISO(), c.id).run();
}

/**
 * El aviso de Stripe puede no llegar: antes de cobrarle a quien ya pagó se pregunta por su factura y, si está pagada, se registra.
 * Devuelve la cotización como quedó y la factura, si la hay.
 */
export async function consultarSaldo(env, c, fondo) {
  if (!debeSaldo(c) || !c.factura) return { c, factura: null };
  const factura = await facturaVigente(env, c.factura);
  // La anularon a mano en Stripe: ese enlace ya no cobra. Sin él, el panel puede mandar otra.
  if (!factura || factura.status === "void") {
    const suelta = await env.DB.prepare(`UPDATE cotizaciones SET factura_url = NULL WHERE id = ? AND factura = ? AND saldo_pagado IS NULL RETURNING ${FILA}`).bind(c.id, c.factura).first();
    return { c: suelta || c, factura };
  }
  if (factura.status !== "paid") return { c, factura };
  await saldoPagado(env, conMarca(factura, c), fondo);
  return { c: await leerCotizacion(env, c.id), factura };
}

/** Lo mismo, sin fallar nunca: si Stripe no responde, la cotización se queda como estaba. */
export async function revisarSaldo(env, c, fondo) {
  try {
    return (await consultarSaldo(env, c, fondo)).c;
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
  const directa = await env.DB.prepare(`SELECT ${FILA} FROM cotizaciones WHERE factura IN (?, ?)`).bind(factura.id, previa || factura.id).first();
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

/** Hasta dónde llega un cambio en la agenda: el viaje de una reserva alcanza los días de junto. */
const ALCANCE = Math.max(...Object.values(VIAJE));
/**
 * Después de un cambio en la agenda entre dos días, cierra las páginas de pago abiertas que ya no caben: cada pago que
 * entre ahí habría que devolverlo y Stripe se queda con su comisión. Nunca falla: si una no se cierra, su pago queda
 * en «conflicto».
 */
export async function cerrarPaginas(env, desde, hasta = desde) {
  const anotar = (e) => console.error(e?.message);
  try {
    const { results } = await env.DB.prepare(
      `SELECT sesion FROM cotizaciones WHERE estado = 'pendiente' AND sesion IS NOT NULL AND aceptado >= ?3
         AND (fecha BETWEEN ?1 AND ?2 OR EXISTS (SELECT 1 FROM cotizacion_dias y WHERE y.cotizacion = cotizaciones.id AND y.fecha BETWEEN ?1 AND ?2))
         AND ${CERRADA} ORDER BY aceptado DESC LIMIT ${PAGINAS}`,
    ).bind(sumarDias(desde, -ALCANCE), sumarDias(hasta, ALCANCE), desdeAbiertas()).all();
    // Sin consultarlas antes, para gastar una sola llamada en cada una: si ya no estaba abierta, Stripe lo rechaza con 400.
    await Promise.all(results.map((p) => stripe(env, "POST", `/v1/checkout/sessions/${p.sesion}/expire`).catch((e) => e.estado === 400 || anotar(e))));
  } catch (e) {
    anotar(e);
  }
}
