/* GET /api/catalogo · qué está abierto, paquetes, reglas visibles y fechas ocupadas. */
import { CATALOGO } from "../_catalogo.js";
import { fechasOcupadas, rango } from "../_agenda.js";
import { propinasAbiertas, reservasAbiertas } from "../_estado.js";
import { json } from "../_stripe.js";

export async function onRequestGet({ env }) {
  const reservas = reservasAbiertas(env);
  const base = { reservas, propinas: propinasAbiertas(env), propina: CATALOGO.propina };
  if (!reservas) return json(base); // Sin precios: no son de Vicente o aún no se puede cobrar.

  let ocupadas = [];
  let agenda = true;
  try {
    ocupadas = [...(await fechasOcupadas(env))].sort();
  } catch {
    agenda = false; // Sin conexión con Stripe: el calendario no deja reservar.
  }
  const { desde, hasta } = rango();
  return json({
    ...base,
    prueba: CATALOGO.prueba,
    anticipo: CATALOGO.anticipo,
    saldoDiasAntes: CATALOGO.saldoDiasAntes,
    regiones: CATALOGO.regiones,
    agenda,
    desde,
    hasta,
    ocupadas,
  });
}
