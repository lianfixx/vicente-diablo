/*
 * Prueba del candado de cobros (sin red ni llaves de verdad): node pruebas/candado.mjs
 * Con llave real no se cobra sin COBROS_ACTIVOS=si, ni se reserva con precios de prueba.
 */
import { CATALOGO } from "../functions/_catalogo.js";
import { onRequestGet as catalogo } from "../functions/api/catalogo.js";
import { onRequestPost as reservar } from "../functions/api/reservar.js";
import { onRequestPost as propina } from "../functions/api/propina.js";
import { rango } from "../functions/_agenda.js";

let llamadas = 0;
globalThis.fetch = async (url) => {
  llamadas++;
  return new Response(JSON.stringify(String(url).includes("search") || String(url).includes("status=open")
    ? { data: [], has_more: false } : { url: "https://checkout.stripe.com/x" }));
};
const LLAVES = { ninguna: "", prueba: "rk_" + "test_x", real: "rk_" + "live_x" };
const post = (datos) => new Request("https://ejemplo.test/api", { method: "POST", body: JSON.stringify(datos) });
const reserva = {
  paquete: "costa-solo", fecha: rango().desde, nombre: "Cliente Prueba", correo: "a@example.com",
  lugar: "Puerto Escondido", hora: "20:00", acepto: true,
};
let fallos = 0;
async function caso(nombre, env, prueba, espera) {
  CATALOGO.prueba = prueba;
  const c = await (await catalogo({ env })).json();
  llamadas = 0;
  const r = (await reservar({ request: post(reserva), env })).status === 200;
  const llamadasReserva = llamadas; llamadas = 0;
  const p = (await propina({ request: post({ importe: 100 }), env })).status === 200;
  const bien = r === espera.reservas && p === espera.propinas && c.reservas === espera.reservas && c.propinas === espera.propinas
    && Boolean(c.regiones) === espera.reservas // cerrado no revela precios
    && (espera.reservas || llamadasReserva === 0) && (espera.propinas || llamadas === 0); // cerrado no llama a Stripe
  console.log((bien ? "  ✓ " : "  ✗ ") + nombre);
  if (!bien) fallos++;
}
const si = { reservas: true, propinas: true }; const no = { reservas: false, propinas: false };
await caso("sin llave: todo cerrado", { STRIPE_SECRET_KEY: LLAVES.ninguna, COBROS_ACTIVOS: "si" }, false, no);
await caso("llave de prueba: todo abierto", { STRIPE_SECRET_KEY: LLAVES.prueba }, true, si);
await caso("llave real sin activar: todo cerrado", { STRIPE_SECRET_KEY: LLAVES.real }, false, no);
await caso("llave real activa con precios de prueba: solo propinas", { STRIPE_SECRET_KEY: LLAVES.real, COBROS_ACTIVOS: "si" }, true, { reservas: false, propinas: true });
await caso("llave real activa con precios reales: todo abierto", { STRIPE_SECRET_KEY: LLAVES.real, COBROS_ACTIVOS: "si" }, false, si);
console.log(fallos ? `RESULTADO: falló (${fallos})` : "RESULTADO: aprobado");
process.exit(fallos ? 1 : 0);
