/*
 * Vicente Diablo · los días de una contratación. El primero vive en `cotizaciones.fecha`; los demás, en `cotizacion_dias`.
 * De la cancelación y del saldo cuenta el primero; para saber si ya pasó, el último.
 */
import { fechaLarga, fechaReal } from "./_util.js";

/** Cuántos días caben en una sola contratación. */
export const TOPE_DIAS = 120;

/** Lo que se lee de una contratación: su fila y, en `dias`, los que siguen al primero, separados por comas. Sirve en SELECT y en RETURNING. */
export const FILA = "*, (SELECT group_concat(fecha) FROM (SELECT fecha FROM cotizacion_dias WHERE cotizacion = cotizaciones.id ORDER BY fecha)) AS dias";
/** Guarda los días además del primero: el id va en ?1 y la lista completa, en JSON, en ?2. Una sola instrucción para todos. */
export const GUARDAR_DIAS = `INSERT INTO cotizacion_dias (cotizacion, fecha)
  SELECT c.id, j.value FROM cotizaciones c, json_each(?2) j WHERE c.id = ?1 AND j.value <> c.fecha`;
/** Condición SQL: a la fila de `cotizaciones` le queda un día desde `fecha`. */
export const LE_QUEDA = (fecha) => `(cotizaciones.fecha >= ${fecha} OR EXISTS (SELECT 1 FROM cotizacion_dias q WHERE q.cotizacion = cotizaciones.id AND q.fecha >= ${fecha}))`;

/** Todos los días de una contratación leída con `FILA`, en orden. */
export const fechasDe = (c) => [c.fecha, ...(c.dias ? c.dias.split(",") : [])].sort();
export const ultimoDia = (c) => fechasDe(c).at(-1);

/**
 * Los días que manda el panel, limpios, en orden y sin repetir: la lista `fechas` o, si es uno solo, `fecha`. Null si alguno no
 * existe o no le sirve a `vale`, o si son demasiados.
 */
export function leerFechas({ fecha, fechas = [fecha] }, vale) {
  if (!Array.isArray(fechas) || !fechas.length || fechas.length > 2 * TOPE_DIAS || !fechas.every((f) => fechaReal(f) && vale(f))) return null;
  const lista = [...new Set(fechas)].sort();
  return lista.length <= TOPE_DIAS ? lista : null;
}

const LOCAL = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };
/** Con más días que estos no se dicen uno por uno. */
const UNO_POR_UNO = 4;
const ENTRE = { es: " y ", en: " and ", nl: " en ", fr: " et " };
const unir = (partes, i) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")}${ENTRE[i]}${partes.at(-1)}`);
const parte = (f, i, cual) => new Intl.DateTimeFormat(LOCAL[i], { [cual]: cual === "day" ? "numeric" : "long", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`));
const numero = (f, i) => { const n = Number(f.slice(8)); return i === "fr" && n === 1 ? "1er" : String(n); };

/** «19, 20 y 21 de febrero de 2027»: el mes y el año se dicen una vez, al final de los suyos. En inglés el mes va antes. */
function seguidos(fechas, i, conSemana) {
  const mes = (f) => f.slice(0, 7), anio = (f) => f.slice(0, 4);
  return unir(fechas.map((f, n) => {
    const [antes, sigue] = [fechas[n - 1], fechas[n + 1]], semana = conSemana ? `${parte(f, i, "weekday")} ` : "";
    const cierraMes = !sigue || mes(sigue) !== mes(f), cierraAnio = !sigue || anio(sigue) !== anio(f), nombre = parte(f, i, "month");
    if (i === "en") return `${semana}${conSemana || !antes || mes(antes) !== mes(f) ? `${nombre} ` : ""}${numero(f, i)}${cierraAnio ? `, ${anio(f)}` : ""}`;
    const de = i === "es" ? " de " : " ";
    return `${semana}${numero(f, i)}${cierraMes ? `${de}${nombre}` : ""}${cierraAnio ? `${de}${anio(f)}` : ""}`;
  }), i);
}

const MAS = {
  es: (n) => ` y ${n} días más`, en: (n) => ` and ${n} more days`, nl: (n) => ` en nog ${n} dagen`, fr: (n) => ` et ${n} autres jours`,
};
/** Los días dentro de una frase, después de «el»: «5 de marzo de 2027», «19, 20 y 21 de febrero de 2027» o «5 de marzo de 2027 y 25 días más». */
export function diasCortos(fechas, idioma) {
  const i = LOCAL[idioma] ? idioma : "es";
  if (fechas.length === 1) return fechaLarga(fechas[0], i);
  return fechas.length <= UNO_POR_UNO ? seguidos(fechas, i) : `${fechaLarga(fechas[0], i)}${MAS[i](fechas.length - 1)}`;
}

/** Del primero al último, sin repetir el mes ni el año. */
function tramo(a, z, i) {
  const [mismoMes, mismoAnio] = [a.slice(0, 7) === z.slice(0, 7), a.slice(0, 4) === z.slice(0, 4)], de = i === "es" ? " de " : " ";
  if (i === "en") return `${parte(a, i, "month")} ${numero(a, i)}${mismoAnio ? "" : `, ${a.slice(0, 4)}`} to ${mismoMes ? "" : `${parte(z, i, "month")} `}${numero(z, i)}, ${z.slice(0, 4)}`;
  const inicio = `${numero(a, i)}${mismoMes ? "" : `${de}${parte(a, i, "month")}`}${mismoAnio ? "" : `${de}${a.slice(0, 4)}`}`, fin = `${numero(z, i)}${de}${parte(z, i, "month")}${de}${z.slice(0, 4)}`;
  return { es: `del ${inicio} al ${fin}`, nl: `van ${inicio} tot en met ${fin}`, fr: `du ${inicio} au ${fin}` }[i];
}
const LARGO = {
  es: { cuantos: "presentaciones", semana: (d) => `los ${d}`, plural: (d) => (/s$/.test(d) ? d : `${d}s`) },
  en: { cuantos: "shows", semana: (d) => d, plural: (d) => `${d}s` },
  nl: { cuantos: "optredens", semana: (d) => `elke ${d}`, plural: (d) => d },
  fr: { cuantos: "concerts", semana: (d) => `les ${d}`, plural: (d) => `${d}s` },
};
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const semanaDe = (f) => (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 es lunes
const entre = (a, z) => Math.round((Date.parse(z) - Date.parse(a)) / 86_400_000) + 1;

/**
 * Los días solos, como se leen en su renglón: «Viernes 19, sábado 20 y domingo 21 de febrero de 2027» o, si son muchos,
 * «Los viernes y sábados, del 5 de marzo al 29 de mayo de 2027, 26 presentaciones».
 */
export function diasLargos(fechas, idioma) {
  const i = LOCAL[idioma] ? idioma : "es", [a, z, n] = [fechas[0], fechas.at(-1), fechas.length], l = LARGO[i];
  if (n <= UNO_POR_UNO) return mayuscula(seguidos(fechas, i, true));
  const total = `${n} ${l.cuantos}`, largo = entre(a, z);
  if (largo === n) return `${mayuscula(tramo(a, z, i))}, ${total}`;
  // ¿Son siempre los mismos días de la semana, sin que falte ninguno entre el primero y el último?
  const suyos = [...new Set(fechas.map(semanaDe))].sort(), desde = semanaDe(a);
  const tocan = Array.from({ length: largo }, (_, k) => (desde + k) % 7).filter((d) => suyos.includes(d)).length;
  if (tocan !== n) return `${total}, ${tramo(a, z, i)}`;
  const nombres = suyos.map((d) => l.plural(parte(fechas.find((f) => semanaDe(f) === d), i, "weekday")));
  return `${mayuscula(l.semana(unir(nombres, i)))}, ${tramo(a, z, i)}, ${total}`;
}
