/*
 * GET /api/estado · lo que la portada necesita: si se puede dar, importes, conciertos, agenda, precios para reservar, correo, teléfono de trabajo y domicilio.
 *
 * Un día está libre en una zona si no está en `ocupadas`, si está en `temporada` solo cuando la zona es Europa y si, en los
 * días de viaje de esa zona (`reserva.viaje`, antes y después), ninguno está en `comprometidas`. El servidor aplica la misma
 * regla al reservar y al cobrar (functions/_agenda.js).
 */
import { PROPINA, leerAjustes, estaAbierto, sugeridos } from "../_estado.js";
import { tarifasVigentes, reservaPublica } from "../_tarifas.js";
import { limpiarReservas } from "../_cotizacion.js";
import { agendaPublica } from "../_agenda.js";
import { mantener } from "../_mantenimiento.js";
import { limpiarPropuestas } from "../_propuesta.js";
import { conTope } from "../_stripe.js";
import { json, hoyMexico, enSegundoPlano } from "../_util.js";

export async function onRequestGet(contexto) {
  const { request, env } = contexto;
  const datos = { abierto: false, propina: PROPINA, conciertos: [], ocupadas: [], comprometidas: [], temporada: [], correo: "", telefono: "", domicilio: "", reserva: null };
  try {
    const [hoy, origen, fondo] = [hoyMexico(), new URL(request.url).origin, enSegundoPlano(contexto)];
    const leidos = leerAjustes(env);
    // Después de responder: el plazo del aviso de privacidad y la revisión del día se cumplen aunque nadie abra el panel.
    const limitado = conTope(env, 38);
    fondo(limpiarPropuestas(env));
    fondo(limpiarReservas(limitado, origen, fondo));
    fondo(leidos.then((a) => mantener(limitado, origen, fondo, a)));
    const [ajustes, conciertos, agenda] = await Promise.all([
      leidos,
      env.DB.prepare("SELECT fecha, hora, lugar, ciudad, enlace FROM conciertos WHERE fecha >= ? ORDER BY fecha, hora LIMIT 6").bind(hoy).all(),
      agendaPublica(env, hoy),
    ]);
    const vigentes = sugeridos(ajustes);
    datos.propina = Object.fromEntries(Object.entries(PROPINA).map(([m, p]) => [m, { ...p, sugeridos: vigentes[m] }]));
    datos.conciertos = conciertos.results;
    Object.assign(datos, agenda);
    datos.correo = ajustes.correo || "";
    datos.telefono = ajustes.telefono || "";
    datos.domicilio = ajustes.domicilio || "";
    const tarifas = estaAbierto(env, ajustes) && tarifasVigentes(env, ajustes);
    if (tarifas) datos.reserva = reservaPublica(tarifas, hoy, agenda.temporada);
    datos.abierto = estaAbierto(env, ajustes);
  } catch (e) {
    console.error(e?.message); // Sin base: valores por omisión y cerrado.
  }
  return json(datos);
}
