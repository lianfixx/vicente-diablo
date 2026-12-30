/*
 * POST /api/panel/ajustes {correo?, telefono?, domicilio?, propina?, tarifas?} · contacto y domicilio públicos, propinas sugeridas y precios
 * para reservar en línea (en centavos). `tarifas: null` los quita: la gente vuelve a pedir el precio.
 */
import { PROPINA, leerAjustes, sugeridos, sugeridosValidos, guardarAjuste } from "../../_estado.js";
import { tarifasValidas } from "../../_tarifas.js";
import { json, manejar, leerJSON, limpiarCorreo, correoValido, esObjeto, texto, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const d = await leerJSON(request);
  const cambios = [];
  const campos = [];
  if (d.correo !== undefined) {
    const correo = limpiarCorreo(d.correo);
    if (typeof d.correo !== "string" || (correo && !correoValido(correo))) campos.push("correo");
    else cambios.push(guardarAjuste(env, "correo", correo));
  }
  if (d.telefono !== undefined) {
    const telefono = texto(d.telefono, 30), cifras = telefono.replace(/\D/g, "").length;
    if (typeof d.telefono !== "string" || (telefono && (!/^\+?[\d\s().-]+$/.test(telefono) || cifras < 10 || cifras > 15))) campos.push("telefono");
    else cambios.push(guardarAjuste(env, "telefono", telefono));
  }
  if (d.domicilio !== undefined) {
    const domicilio = texto(d.domicilio, 300);
    if (typeof d.domicilio !== "string" || (domicilio && domicilio.length < 15)) campos.push("domicilio");
    else cambios.push(guardarAjuste(env, "domicilio", domicilio));
  }
  if (d.propina !== undefined) {
    const bien = esObjeto(d.propina) && Object.keys(d.propina).length > 0
      && Object.entries(d.propina).every(([m, lista]) => Object.hasOwn(PROPINA, m) && sugeridosValidos(m, lista));
    if (!bien) campos.push("propina");
    else cambios.push(guardarAjuste(env, "propina", JSON.stringify({ ...sugeridos(await leerAjustes(env)), ...d.propina })));
  }
  if (d.tarifas === null) cambios.push(env.DB.prepare("DELETE FROM ajustes WHERE clave = 'tarifas'"));
  else if (d.tarifas !== undefined) {
    const tarifas = tarifasValidas(d.tarifas);
    if (!tarifas) campos.push("tarifas");
    else cambios.push(guardarAjuste(env, "tarifas", JSON.stringify(tarifas)));
  }
  if (campos.length || !cambios.length) throw new Falla("datos", 422, { campos });
  await env.DB.batch(cambios);
  return json({ ok: true });
});
