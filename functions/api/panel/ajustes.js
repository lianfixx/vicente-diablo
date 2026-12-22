/* POST /api/panel/ajustes {correo?, propina?} · correo público y propinas sugeridas (en centavos). */
import { PROPINA, leerAjustes, sugeridos, sugeridosValidos, guardarAjuste } from "../../_estado.js";
import { json, manejar, leerJSON, texto, correoValido, esObjeto, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const d = await leerJSON(request);
  const cambios = [];
  const campos = [];
  if (d.correo !== undefined) {
    const correo = texto(d.correo, 201).toLowerCase();
    if (typeof d.correo !== "string" || (correo && !correoValido(correo))) campos.push("correo");
    else cambios.push(guardarAjuste(env, "correo", correo));
  }
  if (d.propina !== undefined) {
    const bien = esObjeto(d.propina) && Object.keys(d.propina).length > 0
      && Object.entries(d.propina).every(([m, lista]) => Object.hasOwn(PROPINA, m) && sugeridosValidos(m, lista));
    if (!bien) campos.push("propina");
    else cambios.push(guardarAjuste(env, "propina", JSON.stringify({ ...sugeridos(await leerAjustes(env)), ...d.propina })));
  }
  if (campos.length || !cambios.length) throw new Falla("datos", 422, { campos });
  await env.DB.batch(cambios);
  return json({ ok: true });
});
