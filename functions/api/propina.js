/* POST /api/propina · propina con importe libre: abre la página de pago de Stripe. */
import { PROPINA, exigirAbierto } from "../_estado.js";
import { ritmo } from "../_ritmo.js";
import { stripe, paginaDePago, idiomaValido, ErrorStripe } from "../_stripe.js";
import { json, manejar, leerJSON, Falla } from "../_util.js";

const TEXTOS = {
  es: ["Propina para Vicente Diablo", "Pago único y voluntario por su música."],
  en: ["Tip for Vicente Diablo", "A one-time, voluntary payment for his music."],
  nl: ["Fooi voor Vicente Diablo", "Een eenmalige, vrijwillige bijdrage voor zijn muziek."],
  fr: ["Pourboire pour Vicente Diablo", "Un paiement unique et volontaire pour sa musique."],
};

export const onRequestPost = manejar(async ({ request, env }) => {
  await exigirAbierto(env);
  await ritmo(request, env, "propina");
  const { importe, moneda, idioma: pedido } = await leerJSON(request);
  const limites = typeof moneda === "string" && Object.hasOwn(PROPINA, moneda) ? PROPINA[moneda] : null;
  if (!limites || !Number.isSafeInteger(importe) || importe < limites.minimo || importe > limites.maximo) throw new Falla("importe", 422);

  const idioma = idiomaValido(pedido);
  const origen = new URL(request.url).origin;
  const [nombre, descripcion] = TEXTOS[idioma];
  try {
    // Propina voluntaria sin nada a cambio: no se calcula impuesto (pendiente de confirmar con contador).
    const sesion = await stripe(env, "POST", "/v1/checkout/sessions", paginaDePago({
      origen, tipo: "propina", idioma, moneda, importe, nombre, descripcion,
      resumen: "Propina · Vicente Diablo",
      exito: `${origen}/gracias/?sesion={CHECKOUT_SESSION_ID}`,
      regreso: `${origen}/?importe=${importe}&moneda=${moneda}#donar`,
      metadata: { idioma },
    }));
    return json({ url: sesion.url });
  } catch (e) {
    if (!(e instanceof ErrorStripe)) throw e;
    console.error(e.message);
    throw new Falla("pago", 502);
  }
});
