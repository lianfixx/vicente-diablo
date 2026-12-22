/* Vicente Diablo · registro de propinas pagadas. */

/** Guarda la propina una sola vez, la avise primero el webhook o la página de gracias. */
export const registrarPropina = (env, sesion) =>
  env.DB.prepare("INSERT OR IGNORE INTO propinas (id, creado, importe, moneda) VALUES (?, ?, ?, ?)")
    .bind(sesion.id, new Date(sesion.created * 1000).toISOString(), sesion.amount_total, sesion.currency).run();
