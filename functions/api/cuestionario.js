/*
 * GET | PUT /api/cuestionario · respuestas de Vicente. Se entra con el enlace que se crea en el panel:
 * `Authorization: Bearer <token>`; en D1 solo está la huella del token vigente y hasta qué día vale.
 *
 * PUT {cambios: {pregunta: valor o null}, vio?: {pregunta: [lo que tenía]}, terminado?: true} · solo lo que cambió en esa ventana.
 * Cada pregunta se reemplaza entera; null la quita. Lo terminado no se reabre. «vio» es lo que esa ventana sabía que estaba guardado:
 * si otra ya la cambió, no se pisa. Se devuelve en «cambiadas» como está, la pantalla junta las dos y la vuelve a mandar.
 *
 * Lo personal queda atado al aparato donde se escribió, con una cookie de este navegador, y en otro no se abre. Como puede
 * que quien escribe no esté viendo lo que ya había, no se reemplaza: se junta, y un campo se quita mandándolo en null.
 */
import { DIAS_PROMETIDOS, conFila, esPersonal, hastaCuando, leerFila, paraEnlace, seVeEn } from "../_cuestionario.js";
import { json, manejar, leerJSON, esObjeto, aleatorio, huella, ahoraISO, hoyMexico, Falla } from "../_util.js";

const MAXIMO = 200 * 1024;
/* Lo que la pantalla guarda para sí: dónde va y qué dejó a medias. Lo demás que empieza con «_» lo pone solo el servidor. */
const SUYAS = ["_paso", "_medias"];

/* Sin los campos vacíos, que no se guardan. */
const sinNulos = (v) => (esObjeto(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, sinNulos(x)])) : v);
/* Lo nuevo encima de lo que había, campo por campo. */
const juntar = (hay, nuevo) => (esObjeto(nuevo) ? sinNulos({ ...(esObjeto(hay) ? hay : {}), ...nuevo }) : nuevo);
/*
 * Lo personal que otro aparato contestó mientras esta ventana creía que estaba vacío. Aquí no se le enseña, así que se junta:
 * un campo que aquí nunca se vio no se borra por venir vacío, y un texto libre se agrega debajo del que había.
 */
function sinPisar(hay, nuevo, vio) {
  if (esObjeto(nuevo)) return Object.fromEntries(Object.entries(nuevo).filter(([k, x]) => x !== null || vio.some((v) => v?.[k] != null)));
  if (typeof nuevo !== "string" || typeof hay !== "string" || nuevo.includes(hay)) return nuevo;
  const en = (v) => `\n${hay}\n`.lastIndexOf(`\n${v}\n`);
  const mio = vio.filter((v) => typeof v === "string" && v && en(v) >= 0).sort((a, b) => b.length - a.length)[0];
  return mio ? hay.slice(0, en(mio)) + nuevo + hay.slice(en(mio) + mio.length) : `${hay}\n${nuevo}`;
}
/* Dos respuestas son la misma aunque sus campos vengan en otro orden. */
const enOrden = (v) => (Array.isArray(v) ? v.map(enOrden) : esObjeto(v) ? Object.keys(v).filter((k) => v[k] !== null).sort().map((k) => [k, enOrden(v[k])]) : v ?? null);
const iguales = (a, b) => JSON.stringify(enOrden(a)) === JSON.stringify(enOrden(b));

/* El aparato es una cookie de 120 días que solo viaja a esta dirección. En la base queda su huella. */
const COOKIE = "vd-cuestionario";
async function aparatoDe(request) {
  const suyo = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(request.headers.get("Cookie") || "")?.[1], token = suyo || aleatorio(32), url = new URL(request.url);
  const seguro = url.protocol === "https:" ? " Secure;" : ""; // en http://localhost no hay cookies Secure
  return { aparato: await huella(token), cookie: { "Set-Cookie": `${COOKIE}=${token}; Path=/api/cuestionario; Max-Age=${120 * 86_400}; HttpOnly;${seguro} SameSite=Strict` } };
}

async function exigirToken(request, env) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") || "")?.[1];
  // Los enlaces de antes no guardaron vencimiento: siguen valiendo hasta que se cierren.
  const fila = token && (await env.DB.prepare(
    `SELECT 1 AS si FROM ajustes WHERE clave = 'cuestionario_huella' AND valor = ?
       AND NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'cuestionario_vence' AND valor < ?)`,
  ).bind(await huella(token), hoyMexico()).first());
  if (!fila) throw new Falla("sesion", 401);
}

export const onRequestGet = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const { aparato, cookie } = await aparatoDe(request), c = await leerFila(env);
  // El último día que puede quedar lo personal, para recordárselo al terminar.
  return json({ respuestas: paraEnlace(c, aparato), terminado: Boolean(c.terminado), borra: hastaCuando(c.r, c.terminado, DIAS_PROMETIDOS) }, 200, cookie);
});

export const onRequestPut = manejar(async ({ request, env }) => {
  await exigirToken(request, env);
  const { cambios, vio, terminado } = await leerJSON(request, MAXIMO * 3); // lo que cambió y lo que había
  if (!esObjeto(cambios)) throw new Falla("datos", 422);
  const { aparato, cookie } = await aparatoDe(request), ahora = ahoraISO();
  const { noQuitadas, cambiadas } = await conFila(env, (fila) => {
    const { r } = fila, noQuitadas = [], cambiadas = {}, de = { ...r._de }, cuando = { ...r._cuando };
    let contesto = false;
    for (const [k, nuevo] of Object.entries(cambios)) {
      if (k.startsWith("_")) { if (SUYAS.includes(k)) { if (nuevo === null) delete r[k]; else r[k] = nuevo; } continue; }
      const suya = esPersonal(k), ve = seVeEn(k, fila, aparato) || (suya && !(k in r));
      // Lo personal ya borrado no vuelve a entrar, aunque lo mande una pestaña que se quedó abierta o el respaldo de un teléfono.
      if (suya && r._borradas?.includes(k)) continue;
      // Desde otro aparato no se quita lo que ahí no se ve.
      if (suya && nuevo === null && k in r && de[k] !== aparato) { noQuitadas.push(k); continue; }
      const hay = r[k] ?? null;
      if (ve && Array.isArray(vio?.[k]) && !iguales(hay, nuevo) && !vio[k].some((x) => iguales(hay, x))) { cambiadas[k] = hay; continue; }
      contesto = true; // pasar de una pregunta a otra guarda solo dónde va (`_paso`): eso no es cambiar una respuesta
      if (nuevo === null) { delete r[k]; delete de[k]; delete cuando[k]; continue; }
      r[k] = suya ? juntar(r[k], !ve && Array.isArray(vio?.[k]) ? sinPisar(hay, nuevo, vio[k]) : nuevo) : sinNulos(nuevo);
      // Lo que se escribió desde dos aparatos no se abre en ninguno.
      if (suya) { de[k] = [undefined, aparato].includes(de[k]) ? aparato : "varios"; cuando[k] = ahora; }
    }
    for (const [k, v] of [["_de", de], ["_cuando", cuando]]) if (Object.keys(v).length) r[k] = v; else delete r[k];
    if (new TextEncoder().encode(JSON.stringify(r)).length > MAXIMO) throw new Falla("grande", 413);
    if (contesto || !fila.actualizado) fila.actualizado = ahora;
    if (terminado === true && !Object.keys(cambiadas).length) fila.terminado ||= ahora;
    return { guarda: true, noQuitadas, cambiadas };
  });
  return json({ ok: true, ...(noQuitadas.length && { no_quitadas: noQuitadas }), ...(Object.keys(cambiadas).length && { cambiadas }) }, 200, cookie);
});
