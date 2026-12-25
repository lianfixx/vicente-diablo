/* GET /api/estado · lo que la portada necesita: si se puede dar, importes, conciertos, fechas ocupadas, precios para reservar y correo. */
import { PROPINA, leerAjustes, estaAbierto, sugeridos } from "../_estado.js";
import { tarifasVigentes, reservaPublica } from "../_tarifas.js";
import { limpiarReservas } from "../_cotizacion.js";
import { json, hoyMexico, enSegundoPlano } from "../_util.js";

export async function onRequestGet(contexto) {
  const { request, env } = contexto;
  const datos = { abierto: false, propina: PROPINA, conciertos: [], ocupadas: [], correo: "", reserva: null };
  try {
    const hoy = hoyMexico();
    enSegundoPlano(contexto)(limpiarReservas(env, new URL(request.url).origin)); // el plazo del aviso de privacidad se cumple aunque nadie abra el panel
    const [ajustes, conciertos, ocupadas] = await Promise.all([
      leerAjustes(env),
      env.DB.prepare("SELECT fecha, hora, lugar, ciudad, enlace FROM conciertos WHERE fecha >= ? ORDER BY fecha, hora LIMIT 6").bind(hoy).all(),
      env.DB.prepare(
        `SELECT fecha FROM cotizaciones WHERE estado IN ('apartada','liquidada') AND fecha >= ?1
         UNION SELECT fecha FROM bloqueos WHERE fecha >= ?1
         UNION SELECT fecha FROM conciertos WHERE fecha >= ?1 ORDER BY fecha LIMIT 1000`,
      ).bind(hoy).all(),
    ]);
    const vigentes = sugeridos(ajustes);
    datos.propina = Object.fromEntries(Object.entries(PROPINA).map(([m, p]) => [m, { ...p, sugeridos: vigentes[m] }]));
    datos.conciertos = conciertos.results;
    datos.ocupadas = ocupadas.results.map((f) => f.fecha);
    datos.correo = ajustes.correo || "";
    const tarifas = estaAbierto(env, ajustes) && tarifasVigentes(env, ajustes);
    if (tarifas) datos.reserva = reservaPublica(tarifas, hoy);
    datos.abierto = estaAbierto(env, ajustes);
  } catch (e) {
    console.error(e?.message); // Sin base: valores por omisión y cerrado.
  }
  return json(datos);
}
