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
import { limpiarPropuestas, TOPES, APARTE } from "../_propuesta.js";
import { json, manejar, exigirMismoSitio, leerJSON, texto, parrafo, limpiarCorreo, correoValido, esObjeto, ahoraISO, aleatorio, fechaReal, fechaLarga, hoyMexico, huella, enSegundoPlano, Falla } from "../_util.js";

const LUGAR = ["empresa", "ciudad", "cuando", "nombre"];
/** Lo que no puede faltar según para qué es, además del correo. Lo que no esté en `CAMPOS` se busca en `DATOS`. */
const PIDE = {
  festival: LUGAR, casino: LUGAR, bar: LUGAR, marca: LUGAR, gobierno: LUGAR, disquera: ["empresa", "interes", "nombre"],
  fiesta: ["ciudad", "nombre"], duda: ["nombre", "mas"], propina: ["presupuesto"],
};
/** Lo opcional y su tope. Una clave que no esté aquí no se guarda. */
const DATOS = {
  desde: 10, hasta: 10, dias: 70, hora: 20, formato: 120, duracion: 120, aforo: 120, entrada: 60, espacio: 120, sonido: 120, hospedaje: 120, imagen: 60, exclusividad: 20,
  trato: 120, plazo: 40, porciento: 6, boleto: 30, presupuesto: 60, moneda: 3, interes: 120, cancion: 120, uso: 120, puesto: 60,
  razon: 120, rfc: 20, regimen: 80, cp: 10, cfdi: 80, orden: 2, zona: 60, motivo: 60, contrato: 40,
};
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
/** Lo que se elige de una lista: otra cosa no salió de la página. Del SAT basta la clave (catálogos c_RegimenFiscal y c_UsoCFDI). */
const LISTAS = {
  moneda: /^(MXN|USD|EUR)$/, orden: /^Sí$/, exclusividad: /^(Dos semanas|Un mes|Tres meses)$/,
  plazo: /^(Todo antes|Mitad antes y mitad (ese día|después)|A (15|30|60) días)$/,
  regimen: /^6(0[135678]|1[0-24-6]|2[0-6])\b/, cfdi: /^(G0[1-3]|I0[1-8]|D(0[1-9]|10)|S01|CP01|CN01)\b/,
};
/** RFC y código postal de México, o los de otro país, que solo se revisan por encima. La misma regla está en contrataciones.js. */
const FISCAL = {
  rfc: [/^[A-ZÑ&]{3,4}\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{2}[A\d]$/, /^(?=(.*\d){5})[A-Z\d][A-Z\d .\/-]{5,18}[A-Z\d]$/i],
  cp: [/^\d{5}$/, /^[A-Z\d][A-Z\d -]{1,8}[A-Z\d]$/i],
};
const NEGOCIO = ["festival", "casino", "bar", "marca", "gobierno"];
const ANIOS = 3; // con más anticipación que esto, la fecha está mal escrita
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
  // Con pesos, régimen o uso del CFDI, la factura es mexicana: su RFC se guarda sin guiones ni espacios, como lo pide el SAT.
  const o = opcionales, mexicana = o.moneda === "MXN" || Boolean(o.regimen || o.cfdi), sinGuiones = (o.rfc || "").replace(/[\s-]/g, "").toUpperCase();
  if (o.rfc && (mexicana || FISCAL.rfc[0].test(sinGuiones))) o.rfc = sinGuiones;
  if (!o.factura) delete o.cfdi; // sin factura no hay uso que declarar
  if (!/entrada|y porcentaje/.test(o.trato || "")) delete o.boleto;
  const p = {
    para, empresa: texto(d.empresa, 80), ciudad: texto(d.ciudad, 160), cuando: texto(d.cuando, 160), nombre: texto(d.nombre, 80),
    correo: limpiarCorreo(d.correo), telefono: texto(d.telefono, 31), // uno más del máximo: recortarlo guardaría un número equivocado
    datos: JSON.stringify(opcionales), idioma: idiomaValido(d.idioma),
  };
  // Las fechas de un negocio llegan del calendario: que existan, que falten por venir, que no sean de dentro de muchos años y que la última no sea antes que la primera.
  const negocio = NEGOCIO.includes(para), { desde, hasta, porciento } = opcionales, hoy = hoyMexico(), tope = `${Number(hoy.slice(0, 4)) + ANIOS}${hoy.slice(4)}`;
  const parece = (f) => /^\d{4,6}-\d\d-\d\d$/.test(f || ""), malas = negocio && [desde, parece(p.cuando) && p.cuando].some((f) => f && !(fechaReal(f) && f > hoy && f <= tope));
  const sinFecha = negocio && hasta && !(fechaReal(hasta) && hasta <= tope && desde && hasta > desde), parte = porciento && !(/^\d{1,3}( ?%)?$/.test(porciento) && parseInt(porciento, 10) >= 1 && parseInt(porciento, 10) <= 100);
  // En una fiesta los datos de la factura se escriben a mano y se guardan como vienen: su formulario no señala cuál está mal.
  const fiscal = ["regimen", "cfdi", "rfc", "cp"], bienFiscal = (k) => (LISTAS[k] || FISCAL[k][mexicana ? 0 : 1]).test(o[k]);
  const otros = [...Object.keys(LISTAS).filter((k) => o[k] && !fiscal.includes(k) && !LISTAS[k].test(o[k])), ...fiscal.filter((k) => o[k] && para !== "fiesta" && !bienFiscal(k)), o.boleto && !/^\d[\d.,]*( (MXN|USD|EUR))?$/.test(o.boleto) && "boleto"];
  const digitos = p.telefono.replace(/\D/g, "").length;
  const campos = [
    !para && "para",
    ...(PIDE[para] || LUGAR).filter((k) => (CAMPOS.includes(k) ? p[k].length < 2 : !opcionales[k])),
    malas && "desde",
    sinFecha && "hasta",
    o.dias && !diasBien(o) && "dias",
    parte && "porciento",
    ...otros,
    !(correoValido(p.correo) && p.correo.length <= 120) && "correo",
    p.telefono && !(digitos >= 8 && digitos <= 15 && p.telefono.length <= 30) && "telefono",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });

  const aparte = enSegundoPlano(contexto);
  aparte(limpiarPropuestas(env));
  const clave = typeof d.clave === "string" && /^[0-9a-f]{32}$/i.test(d.clave) ? d.clave.toLowerCase() : aleatorio(24);
  const id = aleatorio(9), valores = CAMPOS.map((k) => p[k]);
  const guardarCon = (clave) => env.DB.prepare(
    `INSERT INTO propuestas (id, clave, creado, ${CAMPOS.join(", ")}) VALUES (?, ?, ?, ${CAMPOS.map(() => "?").join(", ")})
     ON CONFLICT (clave) DO UPDATE SET ${CAMPOS.map((k) => `${k} = excluded.${k}`).join(", ")} WHERE propuestas.atendida IS NULL RETURNING id`,
  ).bind(id, clave, ahoraISO(), ...valores).first();
  await hacerLugar(env, clave, para);
  let fila = await guardarCon(clave);
  // Ya la habían atendido. Si la corrigió y la mandó otra vez es una solicitud nueva; su clave sale de lo escrito, para que repetirla no la duplique.
  if (!fila && !(await env.DB.prepare(`SELECT 1 AS si FROM propuestas WHERE clave = ? AND ${CAMPOS.map((k) => `${k} = ?`).join(" AND ")}`).bind(clave, ...valores).first())) {
    const otra = (await huella(clave + JSON.stringify(valores))).slice(0, 32);
    await hacerLugar(env, otra, para);
    fila = await guardarCon(otra);
  }
  // Si ya existía, conserva su id: de esa ya se avisó.
  const detalle = sinPunto((fechaReal(p.cuando) ? fechaLarga(p.cuando, "es") : p.cuando) || opcionales.interes || (para === "propina" ? opcionales.presupuesto : ""));
  if (fila?.id === id) aparte(avisar(env, {
    tipo: "propuesta", ruta: "#contratos",
    titulo: TITULO[para]?.(p, opcionales) || (para === "disquera" ? `Propuesta de ${p.empresa}` : `${p.empresa}, ${p.ciudad}, pide una cotización`),
    texto: `${detalle ? `${detalle}. ` : ""}Ábrela en el panel.`,
  }));
  return json({ ok: true });
});

/** Días de la semana que existen, sin repetir, y al menos uno entre las fechas que pidieron. */
function diasBien({ dias, desde, hasta }) {
  const l = dias.split(", ");
  if (l.some((x, i) => !DIAS.includes(x) || l.indexOf(x) !== i)) return false;
  if (!(fechaReal(desde) && fechaReal(hasta))) return true; // de las fechas malas ya se avisa
  return Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${desde}T12:00:00Z`) + i * 86_400_000)).some((f) => f.toISOString().slice(0, 10) <= hasta && l.includes(DIAS[(f.getUTCDay() + 6) % 7]));
}

/**
 * Corta si hay demasiadas sin atender de su clase: sin tope, un abuso desde muchas redes llenaría el panel y no dejaría de sonar el
 * teléfono. Como no es culpa de quien escribe, no se le dice que espere unos minutos. Repetir un intento ya guardado siempre se puede.
 */
async function hacerLugar(env, clave, para) {
  const { todas, hoy, repetida } = await env.DB.prepare(
    `SELECT COUNT(*) AS todas, COALESCE(SUM(creado >= ?1), 0) AS hoy, EXISTS (SELECT 1 FROM propuestas WHERE clave = ?2) AS repetida
     FROM propuestas WHERE atendida IS NULL AND (para IN (${APARTE.map((x) => `'${x}'`).join(", ")})) = ?3`,
  ).bind(new Date(Date.now() - 86_400_000).toISOString(), clave, Number(APARTE.includes(para))).first();
  if (!repetida && (todas >= TOPES.total || hoy >= TOPES.dia)) throw new Falla("lleno", 429);
}
