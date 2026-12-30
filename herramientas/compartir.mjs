#!/usr/bin/env node
/*
 * Genera las imágenes que se ven al compartir el sitio (og.jpg, og-en.jpg, og-nl.jpg, og-fr.jpg y og-contrataciones.jpg).
 * Usa la foto, la letra y el logotipo del propio sitio, y el título de cada idioma sale de textos.js.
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
const foro = readFileSync(join(SITIO, "assets/js/textos-contrataciones.js"), "utf8").match(/"neg\.titulo": "([^"]+)"/)[1].replace(/<[^>]+>/g, " ");

const hoja = (titulo, f) => `<!doctype html><link rel="stylesheet" href="http://sitio/assets/css/base.css"><style>
  body { position: relative; width: 1200px; height: 630px; margin: 0; overflow: hidden; background: ${f.fondo}; }
  img { position: absolute; ${f.foto} -webkit-mask: linear-gradient(90deg, #0000, #000 30%); mask: linear-gradient(90deg, #0000, #000 30%); }
  h1 { position: absolute; left: 62px; top: 212px; width: ${f.ancho}px; margin: 0; color: #F9D45F; font: 400 ${f.letra}px/.92 "Diablo Titular"; text-wrap: balance; word-spacing: ${f.palabras || "normal"}; }
  .logo { position: absolute; left: 58px; top: 36px; width: 236px; color: #fff; }
  .ola { position: absolute; left: 0; bottom: 0; width: 1200px; height: 92px; }
</style><img src="http://sitio/images/${f.archivo}.webp"><h1>${titulo}</h1>
<svg class="logo" viewBox="0 0 800 440">${readFileSync(join(SITIO, "assets/img/logo.svg"), "utf8").match(/<symbol[^>]*>([\s\S]*)<\/symbol>/)[1]}</svg>
<svg class="ola" viewBox="0 0 400 100" preserveAspectRatio="none"><path fill="#F9D45F" d="M0 38C70 8 150 8 220 36S350 56 400 32V100H0Z"/><path fill="#fff" d="M0 58C80 28 150 30 220 56S350 74 400 52V100H0Z"/></svg>`;

const PORTADA = { archivo: "vicente-portada", fondo: "#050529", foto: "height: 690px; right: -250px; top: -34px;", ancho: 450, letra: 88 };
const FORO = { archivo: "vicente-foro", fondo: "#04100C", foto: "height: 760px; right: -110px; top: -40px;", ancho: 560, letra: 88 };

const navegador = await chromium.launch(), pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
await pagina.route("http://sitio/**", (r) => { const f = new URL(r.request().url()).pathname; return r.fulfill({ body: readFileSync(join(SITIO, f)), contentType: TIPOS[extname(f)], headers: { "access-control-allow-origin": "*" } }); });
for (const [nombre, titulo, formato] of [["og", titulos[0], { ...PORTADA, ancho: 390 }], ["og-en", titulos[1], PORTADA], ["og-nl", titulos[2], { ...PORTADA, ancho: 420, palabras: ".1em" }], ["og-fr", titulos[3], PORTADA], ["og-contrataciones", foro, FORO]]) {
  await pagina.setContent(hoja(titulo, formato), { waitUntil: "networkidle" });
  await pagina.evaluate(() => document.fonts.ready);
  await pagina.screenshot({ path: join(SITIO, `${nombre}.jpg`), type: "jpeg", quality: 86 });
  console.log(`${nombre}.jpg`, titulo);
}
await navegador.close();
