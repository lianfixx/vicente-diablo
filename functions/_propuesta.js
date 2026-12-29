/* Vicente Diablo · propuestas de foros, casinos, bares, marcas y disqueras: leerlas para el panel y borrarlas a los 12 meses. */

const haceUnAno = () => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 1); return d.toISOString(); };

/** Las que faltan de atender primero y completas (su tope es menor que este); después, de la más nueva a la más vieja. */
export async function leerPropuestas(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, creado, para, empresa, ciudad, cuando, nombre, correo, telefono, datos, idioma, atendida FROM propuestas
     WHERE creado >= ? ORDER BY atendida IS NOT NULL, creado DESC, id LIMIT 200`,
  ).bind(haceUnAno()).all();
  return results.map((p) => ({ ...p, datos: JSON.parse(p.datos) }));
}

/** Borra las recibidas hace más de 12 meses, de cien en cien. */
export const limpiarPropuestas = (env) =>
  env.DB.prepare("DELETE FROM propuestas WHERE id IN (SELECT id FROM propuestas WHERE creado < ? ORDER BY creado LIMIT 100)").bind(haceUnAno()).run();
