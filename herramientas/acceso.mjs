/*
 * Vicente Diablo · primer acceso al panel (después, los enlaces se crean desde el propio panel).
 *
 *   node herramientas/acceso.mjs "Teléfono de Vicente" [https://vicente-diablo.pages.dev]
 *
 * Imprime el SQL que hay que ejecutar en la base D1 y el enlace que hay que abrir. No se conecta a nada.
 * El enlace da acceso completo: sirve una vez, vence en 24 h y se manda solo a su dueño.
 */
import { aleatorio, huella, texto } from "../functions/_util.js";

const nombre = texto(process.argv[2], 60) || "Primer dispositivo";
let sitio;
try {
  sitio = new URL(process.argv[3] || "https://vicente-diablo.pages.dev").origin;
} catch {
  console.error("La dirección del sitio no es válida.");
  process.exit(1);
}
const token = aleatorio(32);
const vence = new Date(Date.now() + 24 * 3_600_000).toISOString();

console.log(`-- 1. Ejecutar en la base D1 del sitio (Cloudflare → D1 → Console, o wrangler d1 execute DB --remote --env production):
INSERT INTO accesos (huella, nombre, vence) VALUES ('${await huella(token)}', '${nombre.replace(/'/g, "''")}', '${vence}');

-- 2. Abrir en el dispositivo (una sola vez, antes de ${vence}):
-- ${sitio}/panel/#${token}`);
