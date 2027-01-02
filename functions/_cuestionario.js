/*
 * Vicente Diablo · lo que se queda y lo que se borra de sus respuestas.
 *
 * En la pantalla se le promete que lo personal lo lee Claude, que no se publica tal cual, que se guarda en la cuenta de Emi sin
 * salirle en el panel ni al abrir el enlace, y que se borra de ahí a más tardar 60 días después de mandarlo. Cómo se lee, se usa y se
 * borra está en ia/CUESTIONARIO.md.
 * Lo personal solo se vuelve a abrir en el teléfono donde se escribió, y deja de abrirse al enviarlo.
 * Cada respuesta se borra a los 25 días de enviada, o de su último cambio si fue después, porque Cloudflare guarda hasta 30 más del
 * historial de la base, y quedan 5 de margen por si un día nadie entra a la página. Si nunca lo envía, 60 días después de su último
 * cambio y con el enlace ya vencido o cerrado. En el panel se puede borrar antes.
 *
 * Lo que lleva el servidor junto a las respuestas: `_de`, en qué aparato se escribió cada personal; `_cuando`, su último cambio;
 * `_borradas`, las que contestó y ya se borraron, para no volver a preguntarlas, y `_borrado`, cuándo fue la última vez.
 */
import { ahoraISO, hoyMexico, sumarDias } from "./_util.js";

/** Lo que la página necesita para trabajar. Lo que no esté aquí se borra: una pregunta nueva es personal mientras no se agregue. */
export const SE_QUEDAN = [
  "historia", "formatos", "donde_tocas", "armar", "ambiente", "pedidos", "reparto", "tecnica", "al_llegar", "quien", "zona_costa", "sonido", "factura", "horas", "precio_costa",
  "hora_extra", "cortas", "precio_mexico", "precio_europa", "noche", "pago_bar", "precio_noche", "noche_europa", "noches", "festival", "festival_europa", "clientes", "imagen", "fechas_altas", "rebaja",
  "regateo", "espera", "no_hago", "cuanto_viaje", "tabla", "temporada", "ocupado", "ritmo", "aviso", "viaje", "europa", "trato",
  "atrasos", "trato_cancelas", "permiso", "contacto", "domicilio", "intereses", "derechos", "musica_desde", "fotos",
  "gracias",
];
export const DIAS_PROMETIDOS = 60, DIAS_ENVIADO = 25, DIAS_A_MEDIAS = 60;
export const esPersonal = (k) => !k.startsWith("_") && !SE_QUEDAN.includes(k);
const personalesDe = (r) => Object.keys(r).filter(esPersonal);
/** Desde cuándo corre el plazo de una personal ya enviada: desde que la mandó o desde que la cambió, lo último. */
const desde = (k, r, terminado) => (r._cuando?.[k] > terminado ? r._cuando[k] : terminado);
/** Último día en que puede quedar algo personal, contando `dias`. Null si no lo ha enviado. */
export const hastaCuando = (r, terminado, dias) => (terminado ? sumarDias(hoyMexico(new Date([terminado, ...personalesDe(r).map((k) => desde(k, r, terminado))].sort().at(-1))), dias) : null);

/** La fila como está, o una vacía si no ha contestado nada. */
export async function leerFila(env) {
  const c = await env.DB.prepare("SELECT respuestas, actualizado, terminado FROM cuestionario WHERE id = 1").first();
  return { guardado: c?.respuestas ?? null, r: JSON.parse(c?.respuestas || "{}"), actualizado: c?.actualizado ?? null, terminado: c?.terminado ?? null };
}
/** Escribe solo si nadie la cambió desde que se leyó. Devuelve si pudo; si no, hay que leerla otra vez. */
export async function escribirFila(env, { guardado, r, actualizado, terminado }) {
  const nueva = JSON.stringify(r);
  return Boolean(await (guardado === null
    ? env.DB.prepare("INSERT INTO cuestionario (id, respuestas, actualizado, terminado) VALUES (1, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id").bind(nueva, actualizado, terminado)
    : env.DB.prepare("UPDATE cuestionario SET respuestas = ?, actualizado = ?, terminado = ? WHERE id = 1 AND respuestas = ? RETURNING id").bind(nueva, actualizado, terminado, guardado)).first());
}
/** Repite leer y escribir hasta que nadie se cruce. `cambia` recibe la fila y devuelve si hay algo que guardar. */
export async function conFila(env, cambia) {
  for (let vez = 0; vez < 6; vez++) {
    const fila = await leerFila(env), que = await cambia(fila);
    if (!que.guarda || (await escribirFila(env, fila))) return que;
  }
  throw new Error("cuestionario: demasiados cambios a la vez");
}

/** Lo que se enseña en el panel: sin lo personal, y cuántas de esas hay por usar. Lo personal nunca sale del servidor por aquí. */
export function paraPanel({ respuestas, actualizado, terminado }) {
  const todo = JSON.parse(respuestas), { _de, _medias, _cuando, _borradas, ...r } = todo;
  return {
    respuestas: Object.fromEntries(Object.entries(r).filter(([k]) => !esPersonal(k))), actualizado, terminado,
    personales: { cuantas: personalesDe(todo).length, borra: hastaCuando(todo, terminado, DIAS_ENVIADO) },
  };
}

/**
 * Lo que ve quien abre el enlace, que Emi también tiene. `_de` dice en qué aparato se escribió cada respuesta personal: en otro no sale, y ya
 * enviada tampoco en ese, salvo la que dejó a medias (`_medias`). De las que no salen solo se dice cuáles son.
 */
export const seVeEn = (k, { r, terminado }, aparato) => !esPersonal(k) || (r._de?.[k] === aparato && !(terminado && !r._medias?.includes(k)));
export function paraEnlace(fila, aparato) {
  const { _de, _cuando, ...r } = fila.r, guardadas = Object.keys(r).filter((k) => !k.startsWith("_") && !seVeEn(k, fila, aparato));
  for (const k of guardadas) delete r[k];
  return guardadas.length ? { ...r, _guardadas: guardadas } : r;
}

/** Quita lo personal al que ya se le pasó el plazo y anota cuál era. Con `{ ya: true }` quita todo sin esperar. Devuelve si borró algo. */
export async function borrarPersonal(env, { ya = false } = {}) {
  const hace = (dias) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const { borro } = await conFila(env, async ({ r, actualizado, terminado }) => {
    const personales = personalesDe(r);
    if (!personales.length) return { borro: false };
    const cerrado = ya || terminado ? true : !(await env.DB.prepare("SELECT 1 AS si FROM ajustes WHERE clave = 'cuestionario_vence' AND valor >= ?").bind(hoyMexico()).first());
    const tocan = personales.filter((k) => ya || (terminado ? desde(k, r, terminado) < hace(DIAS_ENVIADO - 1) : cerrado && actualizado < hace(DIAS_A_MEDIAS)));
    if (!tocan.length) return { borro: false };
    for (const k of tocan) { delete r[k]; delete r._de?.[k]; delete r._cuando?.[k]; }
    if (r._medias) r._medias = r._medias.filter((k) => !tocan.includes(k));
    for (const k of ["_de", "_cuando", "_medias"]) if (r[k] && !Object.keys(r[k]).length) delete r[k];
    r._borradas = [...new Set([...(r._borradas || []), ...tocan])];
    r._borrado = ahoraISO();
    return { guarda: true, borro: true };
  });
  return borro;
}
