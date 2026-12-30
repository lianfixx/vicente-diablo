#!/usr/bin/env node
/*
 * Genera las imágenes que se ven al compartir el sitio (og.jpg, og-en.jpg, og-nl.jpg, og-fr.jpg y og-contrataciones.jpg).
 * Las del inicio llevan el cielo, las palmeras y la cara de su portada; la de contrataciones, su foto en el escenario.
 * Todo sale del propio sitio y los títulos, de textos.js y textos-contrataciones.js.
 *
 * Uso: NODE_PATH=<carpeta con playwright> node herramientas/compartir.mjs
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SITIO = join(dirname(fileURLToPath(import.meta.url)), "../sitio");
const { chromium } = createRequire(join(process.env.NODE_PATH || "", "x.js"))("playwright");
const TIPOS = { ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".css": "text/css" };
const titulos = [...readFileSync(join(SITIO, "assets/js/textos.js"), "utf8").matchAll(/"donar\.titulo": "([^"]+)"/g)].map((m) => m[1]);
const negocios = readFileSync(join(SITIO, "assets/js/textos-contrataciones.js"), "utf8"), dice = (clave) => negocios.match(new RegExp(`"${clave.replace(".", "\\.")}": "([^"]+)"`))[1];
const foro = `${dice("frase.fija")}<br>${dice("frase.festival")}`;

const papel = readFileSync(join(SITIO, "assets/img/papel.svg"), "utf8"), logo = readFileSync(join(SITIO, "assets/img/logo.svg"), "utf8").match(/<symbol[^>]*>([\s\S]*)<\/symbol>/)[1];
const cielo = readFileSync(join(SITIO, "cartel/index.html"), "utf8").match(/<svg class="cielo"[^>]*>([\s\S]*?)<\/svg>/)[1];
const dibujo = (id, estilo) => { const [, caja, dentro] = papel.match(new RegExp(`<symbol id="${id}" viewBox="([^"]+)">([\\s\\S]*?)</symbol>`)); return `<svg viewBox="${caja}" style="position: absolute; ${estilo}">${dentro}</svg>`; };

const portada = (titulo, f) => `<!doctype html><link rel="stylesheet" href="http://sitio/assets/css/base.css"><style>
  body { position: relative; width: 1200px; height: 630px; margin: 0; overflow: hidden; background: #F9D45F; }
  h1 { position: absolute; left: 58px; top: 216px; width: ${f.ancho}px; margin: 0; color: #1F0B12; font: 400 ${f.letra}px/.9 "Diablo Titular"; text-wrap: balance; }
</style><svg viewBox="0 0 210 170" preserveAspectRatio="none" style="position: absolute; left: 40px; top: -330px; width: 1560px; height: 1270px; overflow: visible">${cielo}</svg>
${dibujo("palma", "left: 520px; bottom: 58px; width: 210px; transform: scaleX(-1)")}${dibujo("palma", "right: -34px; bottom: 50px; width: 300px")}
${dibujo("cara", "left: 668px; bottom: 74px; height: 440px; color: #CC0033")}
<h1>${titulo}</h1><svg viewBox="0 0 800 440" style="position: absolute; left: 52px; top: 34px; width: 256px; color: #CC0033">${logo}</svg>
<svg viewBox="0 0 400 100" preserveAspectRatio="none" style="position: absolute; left: 0; bottom: 0; width: 1200px; height: 104px"><path fill="#0B6E6E" d="M0 24C60 4 130 6 200 30S340 52 400 22V100H0Z"/><path fill="#21A99C" d="M0 52C70 26 150 26 220 50S350 66 400 46V100H0Z"/><path fill="#fff" d="M0 74C80 48 150 50 220 72S350 86 400 68V100H0Z"/></svg>`;
const hoja = (titulo, f) => `<!doctype html><link rel="stylesheet" href="http://sitio/assets/css/base.css"><style>
  body { position: relative; width: 1200px; height: 630px; margin: 0; overflow: hidden; background: ${f.fondo}; }
  img { position: absolute; ${f.foto} -webkit-mask: linear-gradient(90deg, #0000, #000 30%); mask: linear-gradient(90deg, #0000, #000 30%); }
  h1 { position: absolute; left: 62px; top: 212px; width: ${f.ancho}px; margin: 0; color: #F9D45F; font: 400 ${f.letra}px/.92 "Diablo Titular"; text-wrap: balance; word-spacing: ${f.palabras || "normal"}; }
  .logo { position: absolute; left: 58px; top: 36px; width: 236px; color: #fff; }
  .ola { position: absolute; left: 0; bottom: 0; width: 1200px; height: 92px; }
</style><img src="http://sitio/images/${f.archivo}.webp"><h1>${titulo}</h1>
<svg class="logo" viewBox="0 0 800 440">${logo}</svg>
<svg class="ola" viewBox="0 0 400 100" preserveAspectRatio="none"><path fill="#F9D45F" d="M0 38C70 8 150 8 220 36S350 56 400 32V100H0Z"/><path fill="#fff" d="M0 58C80 28 150 30 220 56S350 74 400 52V100H0Z"/></svg>`;

const FORO = { archivo: "vicente-foro", fondo: "#04100C", foto: "height: 760px; right: -110px; top: -40px;", ancho: 560, letra: 88 };

const navegador = await chromium.launch(), pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
await pagina.route("http://sitio/**", (r) => { const f = new URL(r.request().url()).pathname; return r.fulfill({ body: readFileSync(join(SITIO, f)), contentType: TIPOS[extname(f)], headers: { "access-control-allow-origin": "*" } }); });
for (const [nombre, titulo, formato, arma] of [["og", titulos[0], { ancho: 400, letra: 92 }, portada], ["og-en", titulos[1], { ancho: 480, letra: 84 }, portada], ["og-nl", titulos[2], { ancho: 480, letra: 84 }, portada], ["og-fr", titulos[3], { ancho: 480, letra: 84 }, portada], ["og-contrataciones", foro, FORO, hoja]]) {
  await pagina.setContent(arma(titulo, formato), { waitUntil: "networkidle" });
  await pagina.evaluate(() => document.fonts.ready);
  await pagina.screenshot({ path: join(SITIO, `${nombre}.jpg`), type: "jpeg", quality: 86 });
  console.log(`${nombre}.jpg`, titulo);
}
await navegador.close();
