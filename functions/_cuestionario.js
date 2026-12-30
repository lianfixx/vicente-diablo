/*
 * Vicente Diablo · lo que se queda y lo que se borra de sus respuestas.
 *
 * En la pantalla se le promete que lo personal solo lo lee Claude, que Emi no lo ve en el panel ni abriendo el enlace, y que se
 * borra al usarse, a más tardar 60 días después de enviarlo. Cómo se lee, se usa y se borra está en ia/CUESTIONARIO.md.
 * Lo personal solo se vuelve a abrir en el teléfono donde se escribió, y deja de abrirse al enviarlo.
 * Se borra a los 25 días porque Cloudflare guarda hasta 30 más del historial de la base, y quedan 5 de margen por si un día
 * nadie entra a la página. Si nunca lo envía, 60 días después de su último cambio y con el enlace ya vencido o cerrado. En el
 * panel se puede borrar antes.
 */
import { ahoraISO, hoyMexico, sumarDias } from "./_util.js";

/** Lo que la página necesita para trabajar. Lo que no esté aquí se borra: una pregunta nueva es personal mientras no se agregue. */
export const SE_QUEDAN = [
  "historia", "lugares", "formatos", "donde_tocas", "armar", "ambiente", "pedidos", "reparto", "tecnica", "al_llegar", "quien", "zona_costa", "sonido", "factura", "horas", "precio_costa",
  "hora_extra", "cortas", "precio_mexico", "precio_europa", "noche", "precio_noche", "noches", "festival", "clientes", "fechas_altas", "rebaja",
  "regateo", "espera", "no_hago", "tabla", "agenda", "temporada", "ocupado", "aviso", "sin_preguntar", "viaje", "viajan", "europa", "trato",
  "atrasos", "trato_cancelas", "trato_trabajo", "permiso", "contacto", "cuenta", "domicilio", "intereses", "derechos", "musica_desde", "fotos",
  "gracias",
];
export const DIAS_PROMETIDOS = 60, DIAS_ENVIADO = 25, DIAS_A_MEDIAS = 60;
export const esPersonal = (k) => !k.startsWith("_") && !SE_QUEDAN.includes(k);

/** Lo que se enseña en el panel: sin lo personal, y cuántas de esas hay por usar. Lo personal nunca sale del servidor por aquí. */
export function paraPanel({ respuestas, actualizado, terminado }) {
  const { _de, _medias, ...r } = JSON.parse(respuestas), todas = Object.entries(r), seVe = ([k]) => !esPersonal(k);
  return {
    respuestas: Object.fromEntries(todas.filter(seVe)), actualizado, terminado,
    personales: { cuantas: todas.filter((x) => !seVe(x)).length, borra: terminado ? sumarDias(hoyMexico(new Date(terminado)), DIAS_ENVIADO) : null },
  };
}

/**
 * Lo que ve quien abre el enlace, que Emi también tiene. `_de` dice en qué aparato se escribió cada respuesta personal: en otro no sale, y ya
 * enviada tampoco en ese, salvo la que dejó a medias (`_medias`). De las que no salen solo se dice cuáles son.
 */
export function paraEnlace({ respuestas, terminado }, aparato) {
  const { _de = {}, ...r } = JSON.parse(respuestas), guardadas = Object.keys(r).filter((k) => esPersonal(k) && (_de[k] !== aparato || (terminado && !r._medias?.includes(k))));
  for (const k of guardadas) delete r[k];
  return guardadas.length ? { ...r, _guardadas: guardadas } : r;
}

/** Quita lo personal y anota cuándo, para no volver a preguntarlo. Con `{ ya: true }` no espera la fecha. Devuelve si borró algo. */
export async function borrarPersonal(env, { ya = false } = {}) {
  const hace = (dias) => new Date(Date.now() - dias * 86_400_000).toISOString();
  return Boolean(await env.DB.prepare(
    `UPDATE cuestionario SET respuestas = json_set(json_patch(respuestas, (SELECT json_group_object(key, NULL) FROM json_each(cuestionario.respuestas)
         WHERE key NOT IN (SELECT value FROM json_each(?1)))), '$._borrado', ?2)
     WHERE (json_extract(respuestas, '$._borrado') IS NULL OR EXISTS (SELECT 1 FROM json_each(cuestionario.respuestas) WHERE substr(key, 1, 1) <> '_' AND key NOT IN (SELECT value FROM json_each(?1)))) AND (?3 OR terminado < ?4 OR (terminado IS NULL AND actualizado < ?5
       AND NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'cuestionario_vence' AND valor >= ?6))) RETURNING id`,
  ).bind(JSON.stringify(SE_QUEDAN), ahoraISO(), ya ? 1 : 0, hace(DIAS_ENVIADO - 1), hace(DIAS_A_MEDIAS), hoyMexico()).first());
}
