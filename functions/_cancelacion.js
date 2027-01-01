/*
 * Vicente Diablo · qué pasa con el dinero cuando se cancela un contrato pagado, según las condiciones publicadas
 * (sitio/legal/terminos). Si cambian allá, cambian aquí.
 *
 *   Cancela el cliente   en los primeros 5 días hábiles   todo
 *                        con más de 30 días               todo, menos gastos comprobados con terceros
 *                        entre 30 y 8 días                 Vicente se queda con el anticipo
 *                        con 7 días o menos                el precio total
 *   Cancela Vicente      todo, y además lo mismo que pagaría el cliente con esa anticipación, nunca menos del 20 %
 *   Nadie tuvo la culpa  todo, menos gastos comprobados con terceros
 *
 * Si el contrato es por varios días, el plazo se cuenta hasta el primero y la regla vale para todos juntos.
 */
import { hoyMexico, sumarDias } from "./_util.js";

export const QUIENES = ["cliente", "vicente", "nadie"];
/** Con cuántos días o menos se debe el precio completo y se puede dejar el saldo por cobrar. */
export const ULTIMA_HORA = 7;
const CON_TIEMPO = 30;
const [HABILES_PARA_ARREPENTIRSE, HABILES_MUY_CERCA] = [5, 10];

const dias = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);
const diaDe = (momento) => hoyMexico(new Date(momento));

/** Descansos obligatorios de la Ley Federal del Trabajo, art. 74, sin los de jornada electoral. */
function festivos(anio) {
  const lunes = (mes, n) => {
    const primero = new Date(Date.UTC(anio, mes - 1, 1)).getUTCDay();
    return `${anio}-${String(mes).padStart(2, "0")}-${String(1 + ((8 - primero) % 7) + (n - 1) * 7).padStart(2, "0")}`;
  };
  return [`${anio}-01-01`, lunes(2, 1), lunes(3, 3), `${anio}-05-01`, `${anio}-09-16`, lunes(11, 3), `${anio}-12-25`,
    ...(anio % 6 === 2 ? [`${anio}-10-01`] : [])]; // cambio de gobierno: 2024, 2030…
}
const esHabil = (f) => ![0, 6].includes(new Date(`${f}T12:00:00Z`).getUTCDay()) && !festivos(Number(f.slice(0, 4))).includes(f);
/** El día hábil número `n` después de `fecha`. */
export function sumarHabiles(fecha, n) {
  let f = fecha;
  for (let faltan = n; faltan > 0;) { f = sumarDias(f, 1); if (esHabil(f)) faltan -= 1; }
  return f;
}

/** Los pagos del contrato: cuánto fue y cuánto ya regresó. Si el banco le dio la razón al cliente, regresó todo. */
const pagos = (c) => [
  { importe: c.pago ? c.anticipo : 0, devuelto: c.devuelto, estado: c.disputa_estado },
  { importe: c.pago && c.saldo_pagado ? c.total - c.anticipo : 0, devuelto: c.saldo_devuelto, estado: c.saldo_disputa_estado },
];
/** Las mismas dos cuentas en SQL: lo que ya regresó y el saldo que pagó. */
export const SALDO_PAGADO = "(CASE WHEN saldo_pagado IS NULL THEN 0 ELSE total - anticipo END)";
export const REGRESADO = `((CASE WHEN disputa_estado = 'lost' THEN anticipo ELSE devuelto END) + (CASE WHEN saldo_disputa_estado = 'lost' THEN ${SALDO_PAGADO} ELSE saldo_devuelto END))`;
const regresado = (c) => pagos(c).reduce((n, p) => n + (p.estado === "lost" ? p.importe : p.devuelto || 0), 0);
/** Lo que Vicente todavía tiene del cliente. */
export const cobrado = (c) => pagos(c).reduce((n, p) => n + p.importe, 0) - regresado(c);

/** Lo que toca si cancela `quien`: cuánto se devuelve, cuánto se paga además y por qué regla. */
export function alCancelar(c, quien, hoy = hoyMexico()) {
  const tiene = cobrado(c), faltan = dias(hoy, c.fecha);
  if (quien === "nadie") return { regla: "nadie", devolver: tiene, compensar: 0 };
  if (quien === "vicente") {
    const igual = faltan > CON_TIEMPO ? 0 : faltan > ULTIMA_HORA ? c.anticipo : c.total;
    return { regla: "vicente", devolver: tiene, compensar: Math.max(igual, Math.ceil(c.total / 5)) };
  }
  const contratado = diaDe(c.anticipo_pagado || c.creado);
  const muyCerca = c.origen !== "sitio" && c.fecha <= sumarHabiles(contratado, HABILES_MUY_CERCA);
  if (!muyCerca && hoy <= sumarHabiles(contratado, HABILES_PARA_ARREPENTIRSE)) return { regla: "cinco", devolver: tiene, compensar: 0 };
  if (faltan > CON_TIEMPO) return { regla: "tiempo", devolver: tiene, compensar: 0 };
  if (faltan > ULTIMA_HORA) return { regla: "anticipo", devolver: Math.max(0, tiene - c.anticipo), compensar: 0 };
  return { regla: "total", devolver: 0, compensar: 0 };
}

/** Lo que se guarda al cancelar: hasta dónde tiene que llegar lo devuelto. Así una devolución hecha en Stripe lo salda sola. */
export const metaDe = (c, { devolver }) => (devolver > 0 ? regresado(c) + devolver : 0);
/** Lo que falta devolver de un contrato cancelado. */
export const faltaDevolver = (c) => (c.estado === "cancelada" ? Math.max(0, c.por_devolver - regresado(c)) : 0);
/** Todavía se le debe algo al cliente: sus datos no se borran. */
export const seLeDebe = (c) => faltaDevolver(c) > 0 || (c.estado === "cancelada" && c.compensar > 0);
/** Un contrato cancelado que conserva su dinero puede volver con otra fecha. */
export const puedeVolver = (c) => c.estado === "cancelada" && Boolean(c.pago) && !c.id.startsWith("doble-") && regresado(c) === 0;
