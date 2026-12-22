/* POST /api/propina · propina voluntaria con importe libre (Checkout). */
import { CATALOGO } from "../_catalogo.js";
import { propinasAbiertas } from "../_estado.js";
import { stripe, cuentaVicente, json, sufijo, ErrorStripe } from "../_stripe.js";

const IDIOMAS = { es: "es-419", en: "en", nl: "nl", fr: "fr" };

export async function onRequestPost({ request, env }) {
  if (!propinasAbiertas(env)) return json({ error: "cerrado" }, 503);
  let d;
  try { d = await request.json(); } catch { return json({ error: "solicitud" }, 400); }
  const { minimo, maximo, moneda } = CATALOGO.propina;
  const importe = Math.round(Number(d.importe) * 100);
  if (!Number.isSafeInteger(importe) || importe < minimo || importe > maximo) return json({ error: "importe" }, 422);
  const idioma = IDIOMAS[d.idioma] ? d.idioma : "es";
  const cuenta = cuentaVicente(env);
  const origen = new URL(request.url).origin;
  try {
    const sesion = await stripe(env, "POST", "/v1/checkout/sessions", {
      mode: "payment",
      submit_type: "donate",
      locale: IDIOMAS[idioma],
      success_url: `${origen}/gracias/?tipo=propina`,
      cancel_url: `${origen}/#donar`,
      integration_identifier: `vd-propina-${sufijo()}`,
      // Propina voluntaria sin contraprestación: no se calcula impuesto (pendiente de confirmar con contador).
      line_items: [{
        quantity: 1,
        price_data: {
          currency: moneda,
          unit_amount: importe,
          product_data: { name: "Propina para Vicente Diablo", description: "Pago único y voluntario por su música." },
        },
      }],
      payment_intent_data: {
        description: "Propina · Vicente Diablo",
        application_fee_amount: cuenta ? Math.round((importe * CATALOGO.comision.propina) / 10000) : undefined,
        metadata: { tipo: "propina" },
      },
      metadata: { tipo: "propina", idioma },
    }, { cuenta });
    return json({ url: sesion.url });
  } catch (e) {
    return json({ error: "pago", detalle: e.codigo || undefined }, e instanceof ErrorStripe ? 502 : 500);
  }
}
