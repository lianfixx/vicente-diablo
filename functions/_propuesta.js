/* Vicente Diablo · propuestas de foros, casinos, bares, marcas y disqueras: leerlas para el panel y borrarlas a los 12 meses. */

const haceUnAno = () => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 1); return d.toISOString(); };

/**
 * Cuántas caben sin atender, en total y en un día. Las dudas y las propinas cuentan aparte de lo que se pide para contratar: así
 * un abuso con unas no cierra la puerta a las otras.
 */
export const TOPES = { total: 150, dia: 60 };
export const APARTE = ["duda", "propina"];

/** Las que faltan de atender primero y completas (caben TOPES.total de cada clase, menos que este tope); después, de la más nueva a la más vieja. */
export async function leerPropuestas(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, creado, para, empresa, ciudad, cuando, nombre, correo, telefono, datos, idioma, atendida FROM propuestas
     WHERE creado >= ? ORDER BY atendida IS NOT NULL, creado DESC, id LIMIT 350`,
  ).bind(haceUnAno()).all();
  return results.map((p) => ({ ...p, datos: JSON.parse(p.datos) }));
}

/** Borra las recibidas hace más de 12 meses, de cien en cien. */
export const limpiarPropuestas = (env) =>
  env.DB.prepare("DELETE FROM propuestas WHERE id IN (SELECT id FROM propuestas WHERE creado < ? ORDER BY creado LIMIT 100)").bind(haceUnAno()).run();
