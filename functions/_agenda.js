/*
 * Vicente Diablo · disponibilidad de fechas.
 * Stripe es la fuente de verdad: una fecha está ocupada si hay un anticipo pagado para ella,
 * o un pago de reserva abierto (alguien está pagando en este momento), o si Vicente la marcó
 * en el catálogo. No se necesita base de datos.
 */
import { CATALOGO } from "./_catalogo.js";
import { stripe, cuentaVicente } from "./_stripe.js";

export function hoyMexico(ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(ahora);
}

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function rango(ahora = new Date()) {
  const hoy = hoyMexico(ahora);
  return { desde: sumarDias(hoy, CATALOGO.minimoDias), hasta: sumarDias(hoy, CATALOGO.maximoDias) };
}

export async function fechasOcupadas(env) {
  const ocupadas = new Set(CATALOGO.fechasOcupadas);
  const cuenta = cuentaVicente(env);
  // Anticipos pagados (PaymentIntent con metadata tipo=reserva).
  let pagina;
  do {
    const r = await stripe(env, "GET", "/v1/payment_intents/search", {
      query: "metadata['tipo']:'reserva' AND status:'succeeded'",
      limit: 100,
      page: pagina,
    }, { cuenta });
    r.data.forEach((pi) => {
      if (pi.metadata?.fecha && pi.metadata?.estado !== "cancelada") ocupadas.add(pi.metadata.fecha);
    });
    pagina = r.has_more ? r.next_page : undefined;
  } while (pagina);
  // Pagos de reserva abiertos en este momento (Checkout expira en 30 minutos).
  const abiertas = await stripe(env, "GET", "/v1/checkout/sessions", { status: "open", limit: 100 }, { cuenta });
  abiertas.data.forEach((s) => { if (s.metadata?.tipo === "reserva" && s.metadata?.fecha) ocupadas.add(s.metadata.fecha); });
  return ocupadas;
}
