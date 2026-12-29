/*
 * POST /api/propuesta · propuesta de un festival, casino, bar, marca o disquera desde /contrataciones/. No cobra nada, así que
 * funciona con los cobros apagados. Se lee en el panel y se borra sola a los 12 meses.
 *
 * `clave` identifica el intento: mandarla otra vez no crea otra propuesta y, mientras nadie la atienda, guarda lo que se corrigió.
 */
import { ritmo } from "../_ritmo.js";
import { idiomaValido } from "../_stripe.js";
import { avisar } from "../_avisos.js";
import { limpiarPropuestas } from "../_propuesta.js";
import { json, manejar, exigirMismoSitio, leerJSON, texto, parrafo, limpiarCorreo, correoValido, esObjeto, ahoraISO, aleatorio, enSegundoPlano, Falla } from "../_util.js";

const PARA = ["festival", "casino", "bar", "marca", "disquera"];
/** Lo opcional y su tope. Una clave que no esté aquí no se guarda. */
const DATOS = { formato: 120, duracion: 120, aforo: 120, sonido: 120, espacio: 120, hospedaje: 120, trato: 120, interes: 120, cancion: 120, uso: 120, presupuesto: 60 };
/** Sin atender a la vez, en total y en un día: sin tope, un abuso desde muchas redes llenaría el panel y no dejaría de sonar el teléfono. */
const MAXIMO = 150, MAXIMO_DIA = 60;
const CAMPOS = ["para", "empresa", "ciudad", "cuando", "nombre", "correo", "telefono", "datos", "idioma"];

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  exigirMismoSitio(request);
  await ritmo(request, env, "propuesta");
  const d = await leerJSON(request);
  if (d.sitio) return json({ ok: true }); // campo oculto: solo lo llenan los robots, y así no saben que no se guardó

  const disquera = d.para === "disquera", v = esObjeto(d.datos) ? d.datos : {};
  const opcionales = {
    ...Object.fromEntries(Object.entries(DATOS).map(([k, max]) => [k, texto(v[k], max)]).filter(([, x]) => x)),
    ...(v.factura === true && { factura: true }),
    ...(parrafo(v.mas, 600) && { mas: parrafo(v.mas, 600) }),
  };
  const p = {
    para: PARA.includes(d.para) ? d.para : "", empresa: texto(d.empresa, 80), ciudad: texto(d.ciudad, 80), cuando: texto(d.cuando, 100), nombre: texto(d.nombre, 80),
    correo: limpiarCorreo(d.correo), telefono: texto(d.telefono, 31), // uno más del máximo: recortarlo guardaría un número equivocado
    datos: JSON.stringify(opcionales), idioma: idiomaValido(d.idioma),
  };
  const digitos = p.telefono.replace(/\D/g, "").length;
  const campos = [
    !p.para && "para",
    p.empresa.length < 2 && "empresa",
    !disquera && p.ciudad.length < 2 && "ciudad",
    !disquera && p.cuando.length < 2 && "cuando",
    disquera && !opcionales.interes && "interes",
    p.nombre.length < 2 && "nombre",
    !(correoValido(p.correo) && p.correo.length <= 120) && "correo",
    p.telefono && !(digitos >= 8 && digitos <= 15 && p.telefono.length <= 30) && "telefono",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });

  const aparte = enSegundoPlano(contexto);
  aparte(limpiarPropuestas(env));
  const clave = typeof d.clave === "string" && /^[0-9a-f]{32}$/i.test(d.clave) ? d.clave.toLowerCase() : aleatorio(24);
  await hacerLugar(env, clave);
  const id = aleatorio(9);
  const fila = await env.DB.prepare(
    `INSERT INTO propuestas (id, clave, creado, ${CAMPOS.join(", ")}) VALUES (?, ?, ?, ${CAMPOS.map(() => "?").join(", ")})
     ON CONFLICT (clave) DO UPDATE SET ${CAMPOS.map((k) => `${k} = excluded.${k}`).join(", ")} WHERE propuestas.atendida IS NULL RETURNING id`,
  ).bind(id, clave, ahoraISO(), ...CAMPOS.map((k) => p[k])).first();
  // Si ya existía, conserva su id: de esa ya se avisó.
  if (fila?.id === id) aparte(avisar(env, {
    tipo: "propuesta", ruta: "#contratos",
    titulo: `Propuesta de ${[p.empresa, p.ciudad].filter(Boolean).join(", ")}`,
    texto: `${(disquera ? opcionales.interes : p.cuando).replace(/[.\s]+$/, "")}. Ábrela en el panel.`,
  }));
  return json({ ok: true });
});

/** Corta si hay demasiadas sin atender. Repetir un intento ya guardado siempre se puede. */
async function hacerLugar(env, clave) {
  const { todas, hoy, repetida } = await env.DB.prepare(
    "SELECT COUNT(*) AS todas, COALESCE(SUM(creado >= ?1), 0) AS hoy, EXISTS (SELECT 1 FROM propuestas WHERE clave = ?2) AS repetida FROM propuestas WHERE atendida IS NULL",
  ).bind(new Date(Date.now() - 86_400_000).toISOString(), clave).first();
  if (!repetida && (todas >= MAXIMO || hoy >= MAXIMO_DIA)) throw new Falla("ritmo", 429);
}
