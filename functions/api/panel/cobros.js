/*
 * POST /api/panel/cobros {activo} · enciende o apaga los cobros con la llave real.
 * Antes de encender comprueba que la cuenta esté activada, consulta las facturas y abre y cierra una página de pago de US$5:
 * si algo falla (cuenta sin activar, llave sin permisos), se dice por qué y sigue apagado.
 */
import { modo, guardarAjuste } from "../../_estado.js";
import { stripe, paginaDePago, ErrorStripe } from "../../_stripe.js";
import { json, manejar, leerJSON, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { activo } = await leerJSON(request);
  if (typeof activo !== "boolean") throw new Falla("datos", 422);
  if (activo) {
    if (modo(env) === "sin_llave") throw new Falla("stripe", 409, { detalle: "Falta la llave de Stripe." });
    if (!env.STRIPE_WEBHOOK_SECRET) throw new Falla("stripe", 409, { detalle: "Falta la firma del webhook: los pagos no se registrarían." });
    if (modo(env) === "real") await ensayar(env, new URL(request.url).origin);
  }
  await guardarAjuste(env, "cobros", activo ? "si" : "no").run();
  return json({ ok: true, cobros: activo });
});

async function ensayar(env, origen) {
  try {
    // Con la cuenta a medias Stripe sí abre páginas de pago, pero rechaza la tarjeta de quien intenta pagar.
    const cuenta = await stripe(env, "GET", "/v1/account");
    if (cuenta.charges_enabled !== true) throw new Falla("stripe", 409, { inactiva: true });
    // Sin permiso de facturas, el saldo de la primera contratación no saldría.
    await stripe(env, "GET", "/v1/invoices", { limit: 1 });
    const sesion = await stripe(env, "POST", "/v1/checkout/sessions", paginaDePago({
      tipo: "ensayo", idioma: "es", moneda: "usd", importe: 500, nombre: "Comprobación del sitio",
      resumen: "Comprobación · Vicente Diablo", exito: `${origen}/`, regreso: `${origen}/`,
    }));
    await stripe(env, "POST", `/v1/checkout/sessions/${sesion.id}/expire`);
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    throw new Falla("stripe", 409, { detalle: e.message.slice(0, 300) });
  }
}
