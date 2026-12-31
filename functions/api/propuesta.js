/*
 * POST /api/propuesta · todo lo que se pide desde el sitio sin pagar: el precio de una fiesta, la propuesta de un festival,
 * casino, bar, marca, gobierno o disquera, una duda o aclaración, y una propina mientras los cobros están cerrados. No cobra nada, así
 * que funciona con los cobros apagados. Se lee en el panel, de ahí se contesta, y se borra sola a los 12 meses.
 *
 * `clave` identifica el intento: mandarla otra vez no crea otra y, mientras nadie la atienda, guarda lo que se corrigió.
 */
import { ritmo } from "../_ritmo.js";
import { idiomaValido } from "../_stripe.js";
import { avisar } from "../_avisos.js";
import { limpiarPropuestas } from "../_propuesta.js";
import { json, manejar, exigirMismoSitio, leerJSON, texto, parrafo, limpiarCorreo, correoValido, esObjeto, ahoraISO, aleatorio, fechaReal, fechaLarga, hoyMexico, enSegundoPlano, Falla } from "../_util.js";

const LUGAR = ["empresa", "ciudad", "cuando", "nombre"];
/** Lo que no puede faltar según para qué es, además del correo. Lo que no esté en `CAMPOS` se busca en `DATOS`. */
const PIDE = {
  festival: LUGAR, casino: LUGAR, bar: LUGAR, marca: LUGAR, gobierno: LUGAR, disquera: ["empresa", "interes", "nombre"],
  fiesta: ["ciudad", "nombre"], duda: ["nombre", "mas"], propina: ["presupuesto"],
};
/** Lo opcional y su tope. Una clave que no esté aquí no se guarda. */
const DATOS = {
  desde: 10, hasta: 10, hora: 20, formato: 120, duracion: 120, aforo: 120, entrada: 60, espacio: 120, sonido: 120, hospedaje: 120, imagen: 60,
  trato: 120, porciento: 6, presupuesto: 60, interes: 120, cancion: 120, uso: 120, puesto: 60, razon: 120, rfc: 20, regimen: 80, cp: 10, zona: 60, motivo: 60, contrato: 40,
};
const NEGOCIO = ["festival", "casino", "bar", "marca", "gobierno"];
const ANIOS = 3; // con más anticipación que esto, la fecha está mal escrita
/** Sin atender a la vez, en total y en un día: sin tope, un abuso desde muchas redes llenaría el panel y no dejaría de sonar el teléfono. */
const MAXIMO = 150, MAXIMO_DIA = 60;
const CAMPOS = ["para", "empresa", "ciudad", "cuando", "nombre", "correo", "telefono", "datos", "idioma"];

/** Lo que se lee con el teléfono bloqueado: nunca lleva el nombre de una persona. */
const TITULO = {
  fiesta: (p) => `Piden precio para una fiesta en ${p.ciudad}`,
  duda: (p, d) => (d.motivo ? `Aclaración. ${d.motivo}` : "Llegó una duda"),
  propina: () => "Alguien quiere dejar una propina",
};
const sinPunto = (t) => t.replace(/[.\s]+$/, "");

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  exigirMismoSitio(request);
  await ritmo(request, env, "propuesta");
  const d = await leerJSON(request);
  if (d.sitio) return json({ ok: true }); // campo oculto: solo lo llenan los robots, y así no saben que no se guardó

  const para = Object.hasOwn(PIDE, d.para) ? d.para : "", v = esObjeto(d.datos) ? d.datos : {}, mas = parrafo(v.mas, para === "duda" ? 1500 : 600);
  const opcionales = {
    ...Object.fromEntries(Object.entries(DATOS).map(([k, max]) => [k, texto(v[k], max)]).filter(([, x]) => x)),
    ...(v.factura === true && { factura: true }),
    ...(mas && { mas }),
  };
  const p = {
    para, empresa: texto(d.empresa, 80), ciudad: texto(d.ciudad, 160), cuando: texto(d.cuando, 100), nombre: texto(d.nombre, 80),
    correo: limpiarCorreo(d.correo), telefono: texto(d.telefono, 31), // uno más del máximo: recortarlo guardaría un número equivocado
    datos: JSON.stringify(opcionales), idioma: idiomaValido(d.idioma),
  };
  // Las fechas de un negocio llegan del calendario: que existan, que falten por venir, que no sean de dentro de muchos años y que la última no sea antes que la primera.
  const negocio = NEGOCIO.includes(para), { desde, hasta, porciento } = opcionales, hoy = hoyMexico(), tope = `${Number(hoy.slice(0, 4)) + ANIOS}${hoy.slice(4)}`;
  const parece = (f) => /^\d{4,6}-\d\d-\d\d$/.test(f || ""), malas = negocio && [desde, parece(p.cuando) && p.cuando].some((f) => f && !(fechaReal(f) && f > hoy && f <= tope));
  const sinFecha = negocio && hasta && !(fechaReal(hasta) && hasta <= tope && desde && hasta > desde), parte = porciento && !(/^\d{1,3}( ?%)?$/.test(porciento) && parseInt(porciento, 10) >= 1 && parseInt(porciento, 10) <= 100);
  const digitos = p.telefono.replace(/\D/g, "").length;
  const campos = [
    !para && "para",
    ...(PIDE[para] || LUGAR).filter((k) => (CAMPOS.includes(k) ? p[k].length < 2 : !opcionales[k])),
    malas && "desde",
    sinFecha && "hasta",
    parte && "porciento",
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
  const detalle = sinPunto((fechaReal(p.cuando) ? fechaLarga(p.cuando, "es") : p.cuando) || opcionales.interes || (para === "propina" ? opcionales.presupuesto : ""));
  if (fila?.id === id) aparte(avisar(env, {
    tipo: "propuesta", ruta: "#contratos",
    titulo: TITULO[para]?.(p, opcionales) || `Propuesta de ${[p.empresa, p.ciudad].filter(Boolean).join(", ")}`,
    texto: `${detalle ? `${detalle}. ` : ""}Ábrela en el panel.`,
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
