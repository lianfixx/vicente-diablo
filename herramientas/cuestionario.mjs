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
  apodo: "Historia de la portada y de la página de contrataciones", llegaste: "Historia de la portada", sientan: "Frases de la portada y de la página de contrataciones", recuerdo: "Historia y lugares donde ha tocado", historia: "Portada, página de contrataciones, pie de página y nombre legal del contrato",
  formatos: "Formatos de la portada y del panel, contrato, lista técnica", donde_tocas: "Qué zonas se le preguntan y se ofrecen", armar: "Cotización de cada lugar, saber si se pagan viajes", ambiente: "Página de contrataciones, respuesta a hoteles, bares y antros", pedidos: "Contrato, cotización", reparto: "Contrato, lista técnica, horarios de la cotización",
  tecnica: "Lista técnica, contrato, respuesta a festivales", al_llegar: "Condiciones, contrato, lo que se le pide a quien organiza", quien: "Qué se le pregunta, página de contrataciones y respuesta a solicitudes", zona_costa: "Zona «Costa de Oaxaca» en portada y condiciones, cotización",
  sonido: "Portada, condiciones, detalle de la reserva, contrato, lista técnica", factura: "Contrato, cotización y alta de proveedor con empresas", llegan: "Dónde poner el enlace de su página", conocen: "A quién ofrecerlo primero, lugares donde ha tocado", meses: "Cuándo buscarle fechas", cobro_hoy: "Qué formas de pago ofrecer y a quién pedirle todo antes",
  cuentas: "Que ninguna propuesta lo deje perdiendo", horas: "Horas por formato en el panel, portada, contrato", precio_costa: "Precios del panel, portada, cotización", hora_extra: "Contrato, cotización, respuesta el día del evento", cortas: "Cotización de serenatas y ceremonias",
  precio_mexico: "Zona México del panel, portada, cotización", precio_europa: "Zona Europa del panel, portada, cotización", noche: "Cotización a bares, hoteles y casinos, contrato", pago_bar: "Cotización a bares y antros, contrato", precio_noche: "Cotización a bares, hoteles y casinos", noche_europa: "Cotización a bares, hoteles y casinos en Europa", noches: "Cotización por temporada",
  festival: "Cotización a festivales y foros, contrato", festival_europa: "Cotización a festivales de Europa", clientes: "Cotización a empresas, gobierno y causas", imagen: "Cotización a negocios, contrato y uso de imagen", fechas_altas: "Cotización, precios del año siguiente", rebaja: "Respuesta a solicitudes, cotización", regateo: "Qué contestar si ofrecen menos", espera: "Cotización y contrato con negocios y gobierno",
  no_hago: "Condiciones, respuesta a solicitudes, contrato", tabla: "Panel, portada y cotización", cuanto_viaje: "Precios del panel, portada, cotización de viaje", ritmo: "Agenda del panel, que no se crucen fechas", temporada: "Dónde y cuándo buscarle fechas", ocupado: "Días ocupados y conciertos del panel, portada", aviso: "Respuesta a solicitudes con poco tiempo",
  viaje: "Cotización de viaje, contrato, boletos, cuartos y equipaje", europa: "Cotización en Europa, avisar a tiempo quién tramita el permiso, factura allá",
  trato: "Condiciones publicadas, contrato", atrasos: "Qué se contesta cuando se atrasan o cambian de día", trato_cancelas: "Condiciones publicadas, contrato", permiso: "Toda la página, carteles de quien contrata, condiciones",
  contacto: "Avisos del panel, contacto del día del evento", domicilio: "Reserva, cotización, aviso de privacidad, condiciones, contrato", metas: "Qué buscarle primero", viene: "Lo nuevo en la portada, cuándo anunciarlo", intereses: "Página de contrataciones, respuesta a propuestas",
  derechos: "Respuesta a disqueras, cine y marcas, contrato", musica_desde: "Respuesta a disqueras, cine, marcas y otros artistas", fotos: "Créditos de las fotos", gracias: "Página de gracias", algo_mas: "Lo que corresponda",
};
/* En papel no se esconde nada: se dice cuándo toca contestar. */
const FIESTAS = "Solo si marcaste personas, empresas, gobiernos o causas", NOCHES = "Solo si marcaste bares, hoteles o casinos", LEJOS = "Solo si tocas fuera de la costa";
const SOLO_SI = { ...Object.fromEntries(["horas", "precio_costa", "hora_extra"].map((id) => [id, FIESTAS])), precio_mexico: `${FIESTAS} y tocas en otras partes de México`, precio_europa: `${FIESTAS} y tocas en Europa`, temporada: LEJOS, viaje: LEJOS, cuanto_viaje: "Solo si cobras el viaje aparte", armar: "Solo si tocas con más músicos", cortas: "Solo si marcaste personas para su fiesta", noche: NOCHES, precio_noche: NOCHES, noches: NOCHES, noche_europa: `${NOCHES} y tocas en Europa`, pago_bar: "Solo si marcaste bares y antros",
  festival: "Solo si marcaste festivales y foros", festival_europa: "Solo si marcaste festivales y foros y tocas en Europa", clientes: "Solo si marcaste empresas, gobiernos o causas sociales", imagen: "Solo si marcaste a alguien más que personas y causas", espera: "Solo si marcaste a alguien más que personas y causas", europa: "Solo si tocas en Europa", derechos: "Solo si te interesa grabar, cine o disquera", musica_desde: "Solo si te interesa grabar, escribir, cine o disquera" };
const faltan = PREGUNTAS.filter((p) => !PARA[p.id] || (p.si && !SOLO_SI[p.id])), sobran = [...new Set([...Object.keys(PARA), ...Object.keys(SOLO_SI)])].filter((id) => !PREGUNTAS.some((p) => p.id === id));
if (faltan.length || sobran.length) throw new Error(`Falta decir para qué sirve o cuándo aplica: ${faltan.map((p) => p.id).join(", ")}. Ya no existen: ${sobran.join(", ")}`);

const RAYA = "________", raya = (n) => "_".repeat(n);
const casilla = (o) => { const t = [].concat(o)[0]; return `☐ ${t}${/^(Otr[ao]|8 o más)$/.test(t) ? ` ${raya(6)}` : /^(Más|Menos)$/.test(t) ? ` ${raya(4)} %` : ""}`; };
/* [etiqueta, lo que se llena] de cada campo; lo que ya dice otro campo no se repite. */
const renglones = (p) => (p.campos || []).filter((c) => !c.callado).map((c) => [c.etiqueta + (p.id === "viaje" && c.id === "mas" ? ` (si no lo contestaste en la ${lugar("cuanto_viaje")})` : "") + (c.ayuda ? ` (${c.ayuda.charAt(0).toLowerCase()}${c.ayuda.slice(1).replace(/\.$/, "")})` : ""),
  c.opciones ? c.opciones.map(casilla).join("   ") : `${{ pesos: "$ ", euros: "€ " }[c.tipo] || ""}${p.puesto?.[c.id] || raya(c.tipo === "largo" ? 60 : ["pesos", "euros", "numero", "horas"].includes(c.tipo) ? 12 : 30)}`]);
const lugar = (id) => PREGUNTAS.findIndex((p) => p.id === id) + 1;
/* Partes de una pregunta, sin formato: { nota, dichos, opciones, renglones, filas, escribe, fotos } */
function partes(p) {
  const x = { nota: typeof p.ayuda === "function" ? p.ayuda({}) : p.ayuda, opciones: [], renglones: renglones(p) };
  if (p.tipo === "confirma") {
    // Lo que en pantalla depende de sus respuestas, en papel se dice completo.
    x.dichos = p.id === "trato" ? [...p.muestra({}), `Con un negocio se puede acordar otra forma de pago, si así lo dijiste en la pregunta ${lugar("espera")}.`] : p.dato;
    x.opciones = p.botones || ["Sí, está bien", "Corregir"]; x.escribe = p.corregir;
  }
  if (p.tipo === "tabla") { x.nota = `En la pantalla salen ya calculados. En papel, revisa las preguntas ${lugar("horas")} a ${lugar("cuanto_viaje")} y confirma.`; x.opciones = ["Sí, están bien", "Corregir"]; x.escribe = "¿Qué cambiamos?"; }
  if (p.tipo === "una" || p.tipo === "varias") x.opciones = p.opciones;
  if (p.arriba) x.dichos = p.arriba({}); // lo que ya está acordado, antes de las opciones
  if (p.tipo === "filas") x.filas = [["Qué es", "Desde", "Hasta", "Hora", "Lugar y ciudad", "Días para llegar y volver"], ...p.puesto.filas.map((f) => [f.que, f.desde.split("-").reverse().join("/"), "", "", `${f.lugar}, ${f.ciudad}`, ""]), ...Array.from({ length: 8 }, () => ["", "", "", "", "", ""])];
  if (p.tipo === "texto") x.escribe = "";
  if (p.fotos) x.fotos = p.fotos;
  return x;
}
const marcas = (p) => [p.borra ? "Personal" : VD_REGLAS.marcaDe(p, {}), SOLO_SI[p.id], !p.obligatoria && "Se puede saltar"].filter(Boolean);
const ENTRADA = ["Con tus respuestas, tu página da precios, aparta fechas y cierra tratos por ti.",
  "Contesta mejor en el enlace que te mandaron, que hace las cuentas por ti. Esta hoja es por si no te abre. Junto a cada pregunta puedes escribir lo que quieras agregar.",
  "Las que dicen «Personal» déjalas en blanco y contéstalas en el enlace, porque esta hoja no se borra sola. Ahí las lee Claude, la inteligencia artificial que arma tu página, y después se borran. Las que dicen «Sale en tu página» las puede ver cualquiera."];
const MANDAR = VD_REGLAS.porMandar({ formatos: { ops: ["Banda"] }, factura: { op: "Sí" }, tecnica: { ops: PREGUNTAS.find((p) => p.id === "tecnica").opciones } }).map((x) => x[0] + (/Constancia/.test(x[0]) ? ", si estás dado de alta" : /lista técnica/.test(x[0]) ? ", si ya la tienes" : ""));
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
    md.push([`### ${numero(p)}. ${p.pregunta}`, marcas(p).length && `*${marcas(p).join(" · ")}*`, x.nota, x.fotos && x.fotos.map(([, alt], i) => `${i + 1}. ${alt}`).join("\n"), x.dichos && x.dichos.map((t) => `- ${t}`).join("\n"), x.opciones.length && x.opciones.map((o) => `- ${casilla(o)}`).join("\n"),
      x.filas && [x.filas[0], x.filas[0].map(() => "---"), ...x.filas.slice(1)].map((f) => `| ${f.join(" | ")} |`).join("\n"), x.renglones.length && x.renglones.map(([a, b]) => `- ${a} ${b}`).join("\n"), x.escribe && `${x.escribe} ${RAYA}${RAYA}`, `<sub>Se usa en: ${PARA[p.id]}.</sub>`].filter(Boolean).join("\n\n") + "\n");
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
table { width: 100%; margin-top: 5pt; border-collapse: collapse; font-size: 9.5pt; } th, td { height: 19pt; padding: 2pt 5pt; border: .5pt solid #B9ADB1; text-align: left; } th { font-weight: 600; } td:nth-child(2), td:nth-child(3) { width: 12%; } td:nth-child(4) { width: 9%; } td:first-child { width: 25%; } td:last-child { width: 16%; }
.fotos { display: flex; flex-wrap: wrap; gap: 8pt; margin-top: 5pt; } .fotos figure { margin: 0; } .fotos img { display: block; width: 78pt; height: 60pt; object-fit: contain; border-radius: 3pt; background: #F3ECE2; } .fotos figcaption { font-weight: 600; text-align: center; } .escribe { margin-top: 5pt; font-weight: 600; }
</style><h1>Cuestionario para Vicente</h1><div class="entrada">${ENTRADA.map((t) => `<p>${e(t)}</p>`).join("")}</div>
${porParte.map(([parte, lista]) => `<h2>${e(parte)}</h2>${lista.map((p) => {
  const x = partes(p), largo = Math.max(0, ...x.opciones.map((o) => String(o).length)), junta = x.opciones.join("").length < 75 ? " juntas" : largo < 42 && x.opciones.length > 4 ? " dos" : "";
  return `<article><h3>${numero(p)}. ${e(p.pregunta)}</h3>${marcas(p).length ? `<p class="marca">${e(marcas(p).join(" · "))}</p>` : ""}${x.nota ? `<p class="nota">${e(x.nota)}</p>` : ""}
${x.dichos ? `<ul class="dichos">${x.dichos.map((t) => `<li>${e(t)}</li>`).join("")}</ul>` : ""}${x.fotos ? `<div class="fotos">${x.fotos.map(([src, alt], i) => `<figure><img src="${enlinea(src, "image/webp")}" alt="${e(alt)}"><figcaption>${i + 1}</figcaption></figure>`).join("")}</div>` : ""}
${x.opciones.length ? `<ul class="opciones${junta}">${x.opciones.map((o) => `<li>${e(casilla(o)).replace(/_{4,}/, "<u style='min-width:6em'></u>")}</li>`).join("")}</ul>` : ""}
${x.filas ? `<table>${x.filas.map((f, i) => `<tr>${f.map((c) => (i ? `<td>${e(c)}</td>` : `<th>${e(c)}</th>`)).join("")}</tr>`).join("")}</table>` : ""}
${x.renglones.length ? `<ul class="campos">${x.renglones.map(([a, b]) => (/^_{40,}$/.test(b) ? `<li style="display:block"><b>${e(a)}</b>${lineas(2)}</li>` : `<li><b>${e(a)}</b><div>${llena(b)}</div></li>`)).join("")}</ul>` : ""}
${x.escribe != null ? `${x.escribe ? `<p class="escribe">${e(x.escribe)}</p>` : ""}${lineas(x.escribe ? 1 : 3)}` : ""}</article>`;
}).join("")}`).join("")}
<article><h2>Al terminar</h2><p>Mándale esto a Emi.</p><ul class="dichos">${MANDAR.map((t) => `<li>${e(t)}</li>`).join("")}</ul><p>Si alguien te cancela o te cambia un día, avísale a Emi ese mismo día.</p></article>`;

const { chromium } = createRequire(import.meta.url)("playwright");
const navegador = await chromium.launch(), pagina = await navegador.newPage();
await pagina.setContent(html, { waitUntil: "load" });
// Las fotos van del tamaño en que se imprimen: con las originales, el PDF pesa 4 MB.
await pagina.evaluate(async () => {
  await document.fonts.ready;
  for (const i of document.images) {
    const c = document.createElement("canvas"), k = 330 / Math.max(i.naturalWidth, i.naturalHeight); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
    i.src = c.toDataURL("image/jpeg", 0.8); await i.decode();
  }
});
await pagina.pdf({ path: `${DESTINO}.pdf`, format: "Letter", printBackground: true, tagged: true, displayHeaderFooter: true, headerTemplate: "<span></span>", margin: { top: "14mm", bottom: "15mm", left: "17mm", right: "17mm" },
  footerTemplate: `<div style="width:100%;margin:0 17mm;font:8pt sans-serif;color:#6B5A60;display:flex;justify-content:space-between"><span>Cuestionario para Vicente</span><span><span class="pageNumber"></span> de <span class="totalPages"></span></span></div>` });
await navegador.close();
console.log(`Listo: documentos/cuestionario-vicente.md y .pdf, ${PREGUNTAS.length} preguntas.`);
