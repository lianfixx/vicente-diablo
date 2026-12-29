/*
 * GET /api/saldo?c=id · lleva a la factura del saldo.
 * La dirección que da Stripe caduca a los 120 días como máximo: se le pide la vigente cada vez.
 * Si no hay saldo por pagar o Stripe no responde, lleva a la cotización.
 */
import { leerCotizacion, facturaVigente, debeSaldo } from "../_cotizacion.js";
import { ritmo } from "../_ritmo.js";

export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get("c") || "";
  let destino;
  try {
    const c = await leerCotizacion(env, id);
    if (c && debeSaldo(c) && c.factura) {
      await ritmo(request, env, "saldo");
      const f = await facturaVigente(env, c.factura);
      if (f && f.status !== "void") destino = f.hosted_invoice_url;
    }
  } catch (e) {
    console.error(e?.message);
  }
  return new Response(null, {
    status: 302,
    headers: { Location: destino || `/cotizacion/?c=${encodeURIComponent(id)}`, "Cache-Control": "no-store" },
  });
}
