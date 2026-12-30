#!/usr/bin/env node
/*
 * Genera el respaldo en papel del cuestionario de Vicente: documentos/cuestionario-vicente.md y su PDF.
 * Las preguntas salen de sitio/assets/js/preguntas.js, así que el papel y la pantalla siempre dicen lo mismo.
 *
 * Uso: NODE_PATH=<carpeta node_modules con playwright> node herramientas/cuestionario.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const RAIZ = dirname(import.meta.dirname), DESTINO = join(RAIZ, "documentos/cuestionario-vicente");
const ventana = {};
new Function("window", readFileSync(join(RAIZ, "sitio/assets/js/preguntas.js"), "utf8"))(ventana);
const { VD_PREGUNTAS: PREGUNTAS, VD_REGLAS } = ventana;

/* En qué se usa cada respuesta. Va solo en el .md, para quien la pasa a la página. */
const PARA = {
  discos: "Música de la portada y discos de la página de contrataciones", historia: "Portada, página de contrataciones, pie de página y nombre legal del contrato", formatos: "Formatos de la portada y del panel, contrato, rider", ambiente: "Página de contrataciones, respuesta a hoteles, bares y antros", reparto: "Contrato, rider, horarios de la cotización",
  tecnica: "Rider técnico, contrato, respuesta a festivales", pedidos: "Contrato, cotización", quien: "Qué se le pregunta, página de contrataciones y respuesta a solicitudes", zona_costa: "Zona «Costa de Oaxaca» en portada y condiciones, cotización",
  horas: "Horas por formato en el panel, portada, contrato", sonido: "Portada, condiciones, detalle de la reserva, contrato, rider", precio_costa: "Precios del panel, portada, cotización", cortas: "Cotización de serenatas y ceremonias", hora_extra: "Contrato, cotización, respuesta el día del evento",
  precio_mexico: "Zona México del panel, portada, cotización", precio_europa: "Zona Europa del panel, portada, cotización", noche: "Cotización a bares, hoteles y casinos, contrato", precio_noche: "Cotización a bares, hoteles y casinos", noches: "Cotización por temporada", pago_noche: "Respuesta a bares y antros, contrato",
  festival: "Página de contrataciones, cotización a festivales y foros", festival_pide: "Contrato y rider para festivales", clientes: "Cotización a empresas, gobierno y causas, uso de imagen", fechas_altas: "Cotización", rebaja: "Respuesta a solicitudes, cotización", espera: "Cotización y contrato con empresas y gobierno",
  no_hago: "Condiciones, respuesta a solicitudes, contrato", tabla: "Panel, portada y cotización", ocupado: "Días ocupados y conciertos del panel, portada", aviso: "Respuesta a solicitudes con poco tiempo", sin_preguntar: "Si se puede apartar en línea, operación diaria", viaje: "Cotización de viaje, rider, contrato", europa: "Cotización en Europa, avisar a tiempo quién tramita el permiso, retención en el país donde toca",
  trato: "Condiciones publicadas, contrato", trato_cancelas: "Condiciones publicadas, contrato", trato_lugar: "Condiciones, contrato, rider de hospitalidad", trato_trabajo: "Contrato, calendario, todo se pide por la página", permiso: "Toda la página, carteles de quien contrata, condiciones",
  factura: "Portada y condiciones, contrato, cotización y alta de proveedor con empresas", contacto: "Avisos del panel, contacto del día del evento", domicilio: "Reserva, cotización, aviso de privacidad, condiciones, contrato", fotos: "Créditos de las fotos", presumir: "Página de contrataciones",
  intereses: "Página de contrataciones, respuesta a propuestas", derechos: "Respuesta a disqueras, cine y marcas, contrato", algo_mas: "Lo que corresponda",
};
/* En papel no se esconde nada: se dice cuándo toca contestar. */
const FIESTAS = "Solo si marcaste personas, empresas, gobiernos o causas", CORTAS = "Solo si marcaste personas para su fiesta", NOCHES = "Solo si marcaste bares, hoteles o casinos", FESTIVAL = "Solo si marcaste festivales y foros";
const SOLO_SI = { ...Object.fromEntries(["horas", "sonido", "precio_costa", "hora_extra", "precio_mexico", "precio_europa"].map((id) => [id, FIESTAS])), cortas: CORTAS, noche: NOCHES, precio_noche: NOCHES, noches: NOCHES, pago_noche: "Solo si marcaste bares y antros", festival: FESTIVAL, festival_pide: FESTIVAL,
  clientes: "Solo si marcaste empresas, gobiernos o causas sociales", espera: "Solo si marcaste hoteles, casinos, festivales, empresas o gobiernos", europa: "Solo si tocas en Europa", derechos: "Solo si te interesa grabar, cine o disquera" };
const faltan = PREGUNTAS.filter((p) => !PARA[p.id] || (p.si && !SOLO_SI[p.id]));
if (faltan.length) throw new Error(`Falta decir para qué sirve o cuándo aplica: ${faltan.map((p) => p.id).join(", ")}`);

const RAYA = "________", raya = (n) => "_".repeat(n);
const casilla = (o) => { const t = [].concat(o)[0]; return `☐ ${t}${/^Otr[ao]$/.test(t) ? ` ${raya(6)}` : /^(Más|Menos)$/.test(t) ? ` ${raya(4)} %` : ""}`; };
/* [etiqueta, lo que se llena] de cada campo; lo que ya dice otro campo no se repite. */
const renglones = (p) => (p.campos || []).filter((c) => !c.callado).map((c) => [c.etiqueta + (c.ayuda ? ` (${c.ayuda.charAt(0).toLowerCase()}${c.ayuda.slice(1).replace(/\.$/, "")})` : ""),
  c.opciones ? c.opciones.map(casilla).join("   ") : `${{ pesos: "$ ", euros: "€ " }[c.tipo] || ""}${p.puesto?.[c.id] || raya(c.tipo === "largo" ? 60 : ["pesos", "euros", "numero", "horas"].includes(c.tipo) ? 12 : 30)}${c.libre ? `   ☐ ${VD_REGLAS.PREGUNTEN}` : ""}`]);
const lugar = (id) => PREGUNTAS.findIndex((p) => p.id === id) + 1;
/* Partes de una pregunta, sin formato: { nota, dichos, opciones, renglones, filas, escribe, fotos } */
function partes(p) {
  const x = { nota: typeof p.ayuda === "function" ? p.ayuda({}) : p.ayuda, opciones: [], renglones: renglones(p) };
  if (p.tipo === "confirma") {
    // Lo que en pantalla depende de sus respuestas, en papel se dice completo.
    x.dichos = p.id === "trato_lugar" ? [...p.muestra({}).slice(0, -1), `El sonido, cuando no lo llevas tú, con lo que marcaste en la pregunta ${lugar("tecnica")}.`]
      : p.id === "trato" ? [...p.muestra({}), `Con negocios, festivales y gobiernos se puede acordar otra forma de pago, si así lo dijiste en las preguntas ${lugar("pago_noche")} y ${lugar("espera")}.`] : p.dato;
    x.opciones = p.botones || ["Sí, está bien", "Corregir"]; x.escribe = p.corregir;
  }
  if (p.tipo === "tabla") { x.nota = `En la pantalla salen ya calculados. En papel, revisa las preguntas ${lugar("horas")} a ${lugar("fechas_altas")} y confirma.`; x.opciones = ["Sí, están bien", "Corregir"]; x.escribe = "¿Qué cambiamos?"; }
  if (p.tipo === "una" || p.tipo === "varias") x.opciones = p.opciones;
  if (p.tipo === "filas") x.filas = [["Qué es", "Desde", "Hasta", "Lugar", "Ciudad"], ...p.puesto.filas.map((f) => [f.que, f.desde.split("-").reverse().join("/"), "", f.lugar, f.ciudad]), ...Array.from({ length: 7 }, () => ["", "", "", "", ""])];
  if (p.tipo === "texto") x.escribe = "";
  if (p.fotos) x.fotos = p.fotos;
  return x;
}
const marcas = (p) => [p.reservada && "Privado", SOLO_SI[p.id], !p.obligatoria && "Se puede saltar"].filter(Boolean);
const ENTRADA = ["Con esto tu página puede cotizar, apartar fechas y preparar tus contratos sin preguntarte cada vez.", "Puedes contestar aquí o mandarle un audio a Emi diciendo el número de la pregunta. Lo que dice «Privado» no se publica.",
  "Tus respuestas las reciben Emi y Sistemas Digitales, que lleva tu página. Se usan para tu página, tus contratos y para contestarle a quien te quiera contratar. Para corregirlas o borrarlas, escríbele a Emi."];
const MANDAR = VD_REGLAS.porMandar({ factura: { op: "Sí" }, tecnica: { ops: PREGUNTAS.find((p) => p.id === "tecnica").opciones } }).map((x) => x[0] + (/Constancia/.test(x[0]) ? ", si estás dado de alta" : /lista técnica/.test(x[0]) ? ", si ya la tienes" : ""));
const porParte = [...new Set(PREGUNTAS.map((p) => p.parte))].map((parte) => [parte, PREGUNTAS.filter((p) => p.parte === parte)]);
const numero = (p) => PREGUNTAS.indexOf(p) + 1;

/* ---------- Markdown ---------- */
const md = [`# Cuestionario para Vicente

> **El cuestionario vigente está en línea, en \`/cuestionario/\`.** Se contesta con un enlace que se crea en el
> panel, y las respuestas llegan ahí. Este documento y su PDF son el respaldo, por si hace falta hacerlo en papel
> o por audio. Los hace \`herramientas/cuestionario.mjs\` con las mismas preguntas de la pantalla: no se editan a mano.
> Las respuestas no se guardan en este repositorio, que es público.

${ENTRADA.join("\n\n")}
`];
porParte.forEach(([parte, lista], i) => {
  md.push(`## Parte ${i + 1}. ${parte}\n`);
  for (const p of lista) {
    const x = partes(p);
    md.push([`### ${numero(p)}. ${p.pregunta}`, marcas(p).length && `*${marcas(p).join(" · ")}*`, x.nota, x.dichos && x.dichos.map((t) => `- ${t}`).join("\n"), x.opciones.length && x.opciones.map((o) => `- ${casilla(o)}`).join("\n"),
      x.filas && [x.filas[0], x.filas[0].map(() => "---"), ...x.filas.slice(1)].map((f) => `| ${f.join(" | ")} |`).join("\n"), x.renglones.length && x.renglones.map(([a, b]) => `- ${a} ${b}`).join("\n"), x.escribe && `${x.escribe} ${RAYA}${RAYA}`, p.nota, `<sub>Se usa en: ${PARA[p.id]}.</sub>`].filter(Boolean).join("\n\n") + "\n");
  }
});
md.push(`## Al terminar\n\nMándale esto a Emi.\n\n${MANDAR.map((x) => `- ${x}`).join("\n")}\n\nSi alguien te cancela o te cambia un día, avísale a Emi ese mismo día.\n`);
writeFileSync(`${DESTINO}.md`, md.join("\n"));

/* ---------- PDF ---------- */
const e = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const enlinea = (ruta, tipo) => `data:${tipo};base64,${readFileSync(join(RAIZ, "sitio", ruta)).toString("base64")}`;
const lineas = (n) => `<div class="lineas">${"<i></i>".repeat(n)}</div>`;
const llena = (t) => e(t).replace(/_{4,}/g, (r) => `<u style="min-width:${Math.min(r.length * 0.42, 16)}em"></u>`).replace(/ {3}/g, "</span> <span>").replace(/^/, "<span>").concat("</span>");
const html = `<!doctype html><html lang="es-MX"><meta charset="utf-8"><title>Cuestionario de Vicente Diablo</title><style>
@font-face { font-family: Archivo; src: url(${enlinea("assets/fonts/archivo-latin.woff2", "font/woff2")}); font-weight: 100 900; font-stretch: 62% 125%; }
* { box-sizing: border-box; } body { margin: 0; font: 10.5pt/1.42 Archivo, sans-serif; color: #1F0B12; } p, h1, h2, h3, ul { margin: 0; padding: 0; list-style: none; }
h1 { font-size: 24pt; line-height: 1.05; font-stretch: 80%; margin-bottom: 8pt; } .entrada p { margin-bottom: 5pt; max-width: 40em; }
h2 { font-size: 16pt; font-stretch: 80%; margin: 18pt 0 8pt; padding-top: 7pt; border-top: 2pt solid #1F0B12; break-after: avoid; }
article { break-inside: avoid; padding: 0 0 12pt; } h3 { font-size: 11.5pt; line-height: 1.25; } .marca { color: #0B6E6E; font-size: 9pt; font-weight: 600; } .nota { color: #6B5A60; font-size: 9.5pt; }
.dichos { margin: 4pt 0; } .dichos li { padding: 2.5pt 0; border-top: .5pt solid #E6DEDF; } .opciones { margin-top: 4pt; } .opciones li { padding: 1.5pt 0; } .opciones.juntas { display: flex; flex-wrap: wrap; gap: 0 18pt; } .opciones.dos { columns: 2; }
.campos { margin-top: 5pt; } .campos li { display: grid; grid-template-columns: 13.5em 1fr; gap: 10pt; padding: 3.5pt 0; border-top: .5pt solid #E6DEDF; } .campos b { font-weight: 600; } .campos div:not(.lineas) { display: flex; flex-wrap: wrap; gap: 2pt 13pt; } span { white-space: nowrap; }
u { display: inline-block; height: 1.05em; border-bottom: .75pt solid #8C7D82; text-decoration: none; vertical-align: baseline; } .lineas i { display: block; height: 19pt; border-bottom: .75pt solid #B9ADB1; }
table { width: 100%; margin-top: 5pt; border-collapse: collapse; font-size: 9.5pt; } th, td { height: 19pt; padding: 2pt 5pt; border: .5pt solid #B9ADB1; text-align: left; } th { font-weight: 600; } td:nth-child(2), td:nth-child(3) { width: 13%; } td:first-child { width: 28%; }
.fotos { display: flex; gap: 8pt; margin-top: 5pt; } .fotos img { width: 70pt; height: 70pt; object-fit: cover; border-radius: 3pt; } .escribe { margin-top: 5pt; font-weight: 600; }
</style><h1>Cuestionario para Vicente</h1><div class="entrada">${ENTRADA.map((t) => `<p>${e(t)}</p>`).join("")}</div>
${porParte.map(([parte, lista]) => `<h2>${e(parte)}</h2>${lista.map((p) => {
  const x = partes(p), largo = Math.max(0, ...x.opciones.map((o) => String(o).length)), junta = x.opciones.join("").length < 75 ? " juntas" : largo < 42 && x.opciones.length > 4 ? " dos" : "";
  return `<article><h3>${numero(p)}. ${e(p.pregunta)}</h3>${marcas(p).length ? `<p class="marca">${e(marcas(p).join(" · "))}</p>` : ""}${x.nota ? `<p class="nota">${e(x.nota)}</p>` : ""}
${x.dichos ? `<ul class="dichos">${x.dichos.map((t) => `<li>${e(t)}</li>`).join("")}</ul>` : ""}${x.fotos ? `<div class="fotos">${x.fotos.map(([src, alt]) => `<img src="${enlinea(src, "image/webp")}" alt="${e(alt)}">`).join("")}</div>` : ""}
${x.opciones.length ? `<ul class="opciones${junta}">${x.opciones.map((o) => `<li>${e(casilla(o)).replace(/_{4,}/, "<u style='min-width:6em'></u>")}</li>`).join("")}</ul>` : ""}
${x.filas ? `<table>${x.filas.map((f, i) => `<tr>${f.map((c) => (i ? `<td>${e(c)}</td>` : `<th>${e(c)}</th>`)).join("")}</tr>`).join("")}</table>` : ""}
${x.renglones.length ? `<ul class="campos">${x.renglones.map(([a, b]) => (/^_{40,}$/.test(b) ? `<li style="display:block"><b>${e(a)}</b>${lineas(2)}</li>` : `<li><b>${e(a)}</b><div>${llena(b)}</div></li>`)).join("")}</ul>` : ""}
${x.escribe != null ? `${x.escribe ? `<p class="escribe">${e(x.escribe)}</p>` : ""}${lineas(x.escribe ? 1 : 3)}` : ""}${p.nota ? `<p class="nota">${e(p.nota)}</p>` : ""}</article>`;
}).join("")}`).join("")}
<article><h2>Al terminar</h2><p>Mándale esto a Emi.</p><ul class="dichos">${MANDAR.map((t) => `<li>${e(t)}</li>`).join("")}</ul><p>Si alguien te cancela o te cambia un día, avísale a Emi ese mismo día.</p></article>`;

const { chromium } = createRequire(import.meta.url)("playwright");
const navegador = await chromium.launch(), pagina = await navegador.newPage();
await pagina.setContent(html, { waitUntil: "load" });
// Las fotos van del tamaño en que se imprimen: enteras, el PDF pesa 4 MB.
await pagina.evaluate(async () => {
  await document.fonts.ready;
  for (const i of document.images) {
    const c = document.createElement("canvas"), lado = Math.min(i.naturalWidth, i.naturalHeight); c.width = c.height = 260;
    c.getContext("2d").drawImage(i, (i.naturalWidth - lado) / 2, (i.naturalHeight - lado) / 2, lado, lado, 0, 0, 260, 260);
    i.src = c.toDataURL("image/jpeg", 0.8); await i.decode();
  }
});
await pagina.pdf({ path: `${DESTINO}.pdf`, format: "Letter", printBackground: true, tagged: true, displayHeaderFooter: true, headerTemplate: "<span></span>", margin: { top: "14mm", bottom: "15mm", left: "17mm", right: "17mm" },
  footerTemplate: `<div style="width:100%;margin:0 17mm;font:8pt sans-serif;color:#6B5A60;display:flex;justify-content:space-between"><span>Cuestionario para Vicente</span><span><span class="pageNumber"></span> de <span class="totalPages"></span></span></div>` });
await navegador.close();
console.log(`Listo: documentos/cuestionario-vicente.md y .pdf, ${PREGUNTAS.length} preguntas.`);
