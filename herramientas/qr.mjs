#!/usr/bin/env node
/*
 * Genera sitio/assets/img/qr.svg, el código QR del cartel (/cartel/), que lleva a la propina.
 *
 * Uso: node herramientas/qr.mjs <carpeta donde está instalado qrcode>
 * El paquete no vive en el repositorio. Para instalarlo aparte:
 *   mkdir -p /tmp/qr && npm --prefix /tmp/qr install qrcode && node herramientas/qr.mjs /tmp/qr
 * Un solo <path>, corrección de errores M y margen de 4 módulos, el mínimo que pide la norma.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIRECCION = "https://vicente-diablo.pages.dev/p";
const MARGEN = 4;
const DESTINO = join(dirname(fileURLToPath(import.meta.url)), "../sitio/assets/img/qr.svg");

const carpeta = process.argv[2];
if (!carpeta) {
  console.error("Falta la carpeta donde está instalado qrcode. Ejemplo: node herramientas/qr.mjs /tmp/qr");
  process.exit(1);
}
const QRCode = createRequire(join(resolve(carpeta), "package.json"))("qrcode");

const { modules, version } = QRCode.create(DIRECCION, { errorCorrectionLevel: "M" });
const lado = modules.size + MARGEN * 2;

// Cada tramo horizontal de módulos oscuros es un rectángulo de alto 1.
let trazo = "";
for (let y = 0; y < modules.size; y++) {
  for (let x = 0; x < modules.size; x++) {
    if (!modules.get(y, x)) continue;
    let ancho = 1;
    while (x + ancho < modules.size && modules.get(y, x + ancho)) ancho++;
    trazo += `M${x + MARGEN} ${y + MARGEN}h${ancho}v1h-${ancho}z`;
    x += ancho;
  }
}

mkdirSync(dirname(DESTINO), { recursive: true });
writeFileSync(DESTINO, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" width="${lado * 10}" height="${lado * 10}" shape-rendering="crispEdges" style="background:#fff"><path fill="#15181A" d="${trazo}"/></svg>\n`);
console.log(`QR versión ${version}, ${modules.size} módulos por lado, para ${DIRECCION}`);
