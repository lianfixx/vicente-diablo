/* GET /api/catalogo · paquetes, reglas visibles y fechas ocupadas. */
import { CATALOGO } from "../_catalogo.js";
import { fechasOcupadas, rango } from "../_agenda.js";
import { json } from "../_stripe.js";

export async function onRequestGet({ env }) {
  let ocupadas = [];
  let agenda = true;
  try {
    ocupadas = [...(await fechasOcupadas(env))].sort();
  } catch {
    agenda = false; // Sin conexión con Stripe: el calendario no deja reservar.
  }
  const { desde, hasta } = rango();
  return json({
    prueba: CATALOGO.prueba,
    anticipo: CATALOGO.anticipo,
    saldoDiasAntes: CATALOGO.saldoDiasAntes,
    regiones: CATALOGO.regiones,
    propina: CATALOGO.propina,
    agenda,
    desde,
    hasta,
    ocupadas,
  }, 200, { "Cache-Control": "no-store" });
}
