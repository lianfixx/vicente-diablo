/*
 * POST /api/panel/fiscal {id, fiscal} · guarda o corrige los datos de la factura de una contratación: lo que el cliente mandó después o
 * faltaba en su solicitud. `fiscal: null` la quita. No se guarda nada en una cuyos datos ya se borraron.
 */
import { BORRADOS } from "./olvidar.js";
import { fiscalLimpio } from "../../_fiscal.js";
import { json, manejar, leerJSON, esObjeto, Falla } from "../../_util.js";

export const onRequestPost = manejar(async ({ request, env }) => {
  const { id, fiscal } = await leerJSON(request);
  if (typeof id !== "string" || !(fiscal === null || esObjeto(fiscal))) throw new Falla("datos", 422);
  const fila = await env.DB.prepare("UPDATE cotizaciones SET fiscal = ? WHERE id = ? AND nombre <> ? RETURNING id")
    .bind(fiscal && JSON.stringify(fiscalLimpio(fiscal)), id, BORRADOS).first();
  if (!fila) throw new Falla("no_encontrada", 404);
  return json({ ok: true });
});
