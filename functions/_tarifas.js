/*
 * Vicente Diablo · precios para reservar en línea. Los pone Vicente en el panel (ajuste `tarifas`) y el importe
 * que se cobra sale solo de aquí: lo que mande el navegador únicamente se compara.
 *
 * Importes en centavos. `cambio` son centavos de peso por 1 dólar y por 1 euro (1850 = $18.50).
 */
import { modo } from "./_estado.js";
import { COBRO_MINIMO, TOTAL_MAXIMO } from "./_cotizacion.js";
import { esObjeto, hoyMexico, sumarDias } from "./_util.js";

/** Moneda en que se escribe el precio de cada zona. */
const BASE = { costa: "mxn", mexico: "mxn", europa: "eur" };
export const REGIONES = Object.keys(BASE);
export const FORMATOS = ["solo", "duo", "banda"];
export const MONEDAS = ["mxn", "usd", "eur"];

/** Porcentaje que se paga al reservar. */
const ANTICIPO = 50;
/** Con cuántos días de anticipación se puede reservar en línea. */
export const MINIMO_DIAS = 15;
export const MAXIMO_DIAS = 540;
/** Cuántos días vale una cotización del panel. */
const VIGENCIA_DIAS = 30;

const PRECIO_MAXIMO = 50_000_000;
/** Un precio convertido sube al siguiente múltiplo de 10 unidades. */
const REDONDEO = 1000;

/** Precios de prueba, no son de Vicente: solo valen con llave de prueba y como ejemplo en el panel. */
export const PRUEBA = {
  formatos: { solo: { horas: 2, musicos: 1 }, duo: { horas: 2, musicos: 2 }, banda: { horas: 3, musicos: 4 } },
  precios: {
    costa: { solo: 600000, duo: 950000, banda: 1800000 },
    mexico: { solo: 900000, duo: 1400000, banda: 2600000 },
    europa: { solo: 60000, duo: 95000, banda: 180000 },
  },
  cambio: { usd: 1800, eur: 2100 },
};

export const anticipoDe = (total) => Math.round((total * ANTICIPO) / 100);

/** Precio en cualquiera de las tres monedas, o null si no se ofrece. En la de la zona es exacto. */
export function precioEn({ precios, cambio }, region, formato, moneda) {
  const precio = precios[region][formato];
  const base = BASE[region];
  if (precio === null || moneda === base) return precio;
  const pesos = { ...cambio, mxn: 100 };
  // Una sola división, con enteros y al final: redondear también al pasar por pesos subiría el precio dos veces.
  const [dividendo, divisor] = [precio * pesos[base], pesos[moneda] * REDONDEO];
  const resto = dividendo % divisor;
  return ((dividendo - resto) / divisor + (resto ? 1 : 0)) * REDONDEO;
}

const entero = (n, minimo, maximo) => Number.isSafeInteger(n) && n >= minimo && n <= maximo;

/** Arma una tabla de zonas × formatos. */
const tabla = (celda) => Object.fromEntries(REGIONES.map((r) => [r, Object.fromEntries(FORMATOS.map((f) => [f, celda(r, f)]))]));

/** Copia limpia de unas tarifas completas y cobrables, o null si algo no vale. */
export function tarifasValidas(v) {
  if (!esObjeto(v)) return null;
  const limpias = {
    formatos: Object.fromEntries(FORMATOS.map((f) => [f, { horas: v.formatos?.[f]?.horas, musicos: v.formatos?.[f]?.musicos }])),
    precios: tabla((r, f) => v.precios?.[r]?.[f]),
    cambio: { usd: v.cambio?.usd, eur: v.cambio?.eur },
  };
  const { formatos, precios, cambio } = limpias;
  if (!FORMATOS.every((f) => entero(formatos[f].horas, 1, 12) && entero(formatos[f].musicos, 1, 15))) return null;
  if (!entero(cambio.usd, 500, 10000) || !entero(cambio.eur, 500, 10000)) return null;
  // Ni el anticipo ni el saldo pueden quedar fuera de lo que Stripe cobra, se pague en la moneda que se pague.
  const cobrable = (r, f) => MONEDAS.every((m) => entero(precioEn(limpias, r, f, m), 2 * COBRO_MINIMO[m], TOTAL_MAXIMO));
  const lista = REGIONES.flatMap((r) => FORMATOS.map((f) => [r, f]));
  if (!lista.every(([r, f]) => precios[r][f] === null || (entero(precios[r][f], 1, PRECIO_MAXIMO) && cobrable(r, f)))) return null;
  return lista.some(([r, f]) => precios[r][f] !== null) ? limpias : null;
}

/** Las que guardó el panel, o null. */
export function tarifasGuardadas(ajustes) {
  try { return tarifasValidas(JSON.parse(ajustes.tarifas || "null")); } catch { return null; }
}

/** Las que valen hoy. Con llave real y sin precios guardados no hay: los de prueba nunca se cobran de verdad. */
export function tarifasVigentes(env, ajustes) {
  const guardadas = tarifasGuardadas(ajustes);
  if (guardadas) return { ...guardadas, prueba: false };
  return modo(env) === "prueba" ? { ...PRUEBA, prueba: true } : null;
}

/** Hasta qué día se puede pagar una cotización del panel: 30 días desde que se creó y a más tardar uno antes del evento. Null si no aplica. */
export function valeHasta(c) {
  if (c.origen === "sitio" || c.estado !== "pendiente") return null;
  const [treinta, antes] = [sumarDias(hoyMexico(new Date(c.creado)), VIGENCIA_DIAS), sumarDias(c.fecha, -1)];
  return treinta < antes ? treinta : antes;
}

/**
 * Por qué ya no se puede pagar una cotización pendiente («cerrado», «fecha_fuera» o «precio»), o null.
 * Las del panel solo vencen: el precio lo puso Vicente. Las del sitio siguen además las reglas de abajo.
 * Terminar de pagarla después sigue las reglas de quien reserva hoy: si no, bastaría con dejar una sin pagar para
 * congelar el precio, saltarse los días mínimos o pagar uno de prueba con la llave real.
 */
export function impedimento(env, ajustes, c, hoy = hoyMexico()) {
  if (c.origen !== "sitio") return valeHasta(c) < hoy ? "fecha_fuera" : null;
  const tarifas = tarifasVigentes(env, ajustes);
  if (!tarifas) return "cerrado";
  if (c.fecha < sumarDias(hoy, MINIMO_DIAS)) return "fecha_fuera";
  const incluye = tarifas.formatos[c.formato];
  const igual = incluye?.horas === c.horas && incluye.musicos === c.musicos && precioEn(tarifas, c.region, c.formato, c.moneda) === c.total;
  return igual ? null : "precio";
}

/** Lo que la portada necesita para reservar. */
export const reservaPublica = (tarifas, hoy) => ({
  prueba: tarifas.prueba,
  minimoDias: MINIMO_DIAS,
  maximoDias: MAXIMO_DIAS,
  anticipo: ANTICIPO,
  hoy,
  formatos: tarifas.formatos,
  precios: tabla((r, f) => (tarifas.precios[r][f] === null ? null : Object.fromEntries(MONEDAS.map((m) => [m, precioEn(tarifas, r, f, m)])))),
});

/* ---------- lo reservado, en palabras ---------- */

const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const DETALLE = {
  es: {
    formato: { solo: "Vicente solo", duo: "Vicente a dúo", banda: "Vicente con banda" },
    region: { costa: "en la Costa de Oaxaca", mexico: "en México", europa: "en Europa" },
    musicos: ["músico", "músicos"], horas: ["hora", "horas"],
  },
  en: {
    formato: { solo: "Vicente solo", duo: "Vicente as a duo", banda: "Vicente with his band" },
    region: { costa: "on the coast of Oaxaca", mexico: "in Mexico", europa: "in Europe" },
    musicos: ["musician", "musicians"], horas: ["hour", "hours"],
  },
  nl: {
    formato: { solo: "Vicente solo", duo: "Vicente als duo", banda: "Vicente met band" },
    region: { costa: "aan de kust van Oaxaca", mexico: "in Mexico", europa: "in Europa" },
    musicos: ["muzikant", "muzikanten"], horas: ["uur", "uur"],
  },
  fr: {
    formato: { solo: "Vicente en solo", duo: "Vicente en duo", banda: "Vicente avec son groupe" },
    region: { costa: "sur la côte d’Oaxaca", mexico: "au Mexique", europa: "en Europe" },
    musicos: ["musicien", "musiciens"], horas: ["heure", "heures"],
  },
};

/** «Vicente con banda (4 músicos), 3 horas, en la Costa de Oaxaca.» Sin zona si el contrato se cambió de lugar. */
export function describir(idioma, { region, formato, horas, musicos }) {
  const t = DETALLE[idioma];
  const gente = musicos > 1 ? ` (${cuantos(musicos, ...t.musicos)})` : "";
  return `${[`${t.formato[formato]}${gente}`, cuantos(horas, ...t.horas), t.region[region]].filter(Boolean).join(", ")}.`;
}
