/*
 * Vicente Diablo · candado de cobros.
 *
 * Con llave de prueba todo está abierto. Con llave real:
 *   - nada se cobra hasta poner la variable COBROS_ACTIVOS=si en Cloudflare
 *     (después de activar la cuenta de Stripe y configurar Stripe Tax), y
 *   - las reservas siguen cerradas mientras el catálogo tenga `prueba: true`
 *     (precios que no son de Vicente).
 * Cerrado, el sitio no muestra precios y lleva a WhatsApp.
 */
import { CATALOGO } from "./_catalogo.js";

const esPrueba = (env) => /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY || "");
const realActivo = (env) => /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || "") && env.COBROS_ACTIVOS === "si";

export const propinasAbiertas = (env) => esPrueba(env) || realActivo(env);
export const reservasAbiertas = (env) => esPrueba(env) || (realActivo(env) && !CATALOGO.prueba);
