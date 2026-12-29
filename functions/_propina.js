/* Vicente Diablo · registro de propinas pagadas. */
import { idDe } from "./_stripe.js";
import { contar, noticias } from "./_noticias.js";

/**
 * Guarda la propina una sola vez, la avise primero el webhook, la página de gracias o la revisión diaria. A las guardadas
 * antes de que existiera `pago` se les pone: con él se reconoce después una devolución o una reclamación.
 * Con `fondo`, avisa al teléfono si es nueva.
 */
export async function registrarPropina(env, sesion, fondo) {
  const pago = idDe(sesion.payment_intent);
  const [{ results: [nueva] }] = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO propinas (id, creado, importe, moneda, pago) VALUES (?, ?, ?, ?, ?) RETURNING *")
      .bind(sesion.id, new Date(sesion.created * 1000).toISOString(), sesion.amount_total, sesion.currency, pago),
    env.DB.prepare("UPDATE propinas SET pago = ? WHERE id = ? AND pago IS NULL").bind(pago, sesion.id),
  ]);
  if (nueva) contar(env, fondo, noticias.propina(nueva));
}
