/*
 * Prueba de las preguntas de Vicente, sin red ni navegador: node pruebas/preguntas.mjs
 *
 * Qué pregunta aplica, qué falta, los precios calculados y lo que leen otros: VD_ENPALABRAS (el panel),
 * VD_TARIFAS_DE (precios) y VD_DIAS_DE (días ocupados). El recorrido en pantalla está en navegador.js.
 */
import { readFileSync } from "node:fs";
import { SE_QUEDAN, DIAS_PROMETIDOS, DIAS_ENVIADO, DIAS_A_MEDIAS } from "../functions/_cuestionario.js";
import { dirname, join } from "node:path";

const RAIZ = dirname(import.meta.dirname);
const ventana = {};
new Function("window", readFileSync(join(RAIZ, "sitio/assets/js/preguntas.js"), "utf8"))(ventana);
const { VD_PREGUNTAS: P, VD_ENPALABRAS, VD_TARIFAS_DE, VD_DIAS_DE, VD_REGLAS } = ventana;
const { aplica, camposDe, leFalta, dudas, tabla, porMandar, marcaDe, CONFIANZA, DIAS_PERSONAL, cantidad, dinero, unir } = VD_REGLAS;

let bien = 0, fallos = 0;
const texto = (v) => JSON.stringify(v);
function es(que, dio, esperado = true) {
  if (texto(dio) === texto(esperado)) { bien += 1; return; }
  fallos += 1; console.log(`  ✗ ${que}\n    dio      ${texto(dio)}\n    esperaba ${texto(esperado)}`);
}
function grupo(nombre, prueba) {
  const antes = fallos;
  try { prueba(); } catch (e) { fallos += 1; console.log(`  ✗ se interrumpió: ${e.stack.split("\n").slice(0, 3).join(" ")}`); }
  console.log(`${fallos === antes ? "✓" : "✗"} ${nombre}`);
}
const p = (id) => P.find((x) => x.id === id);
const dice = (id, r) => VD_ENPALABRAS(p(id), r[id], r);
const falta = (id, r) => leFalta(p(id), r);
const duda = (id, v, r = {}) => dudas(p(id), { ...r, [id]: v }).map((d) => d.campo);
const suyas = (r) => P.filter((x) => aplica(x, r)).map((x) => x.id);

const FIJO = "Un precio fijo, ya con el viaje", FIJO_Y_VIAJE = "Un precio fijo más el viaje", MAS_VIAJE = "Mi precio de la costa más el viaje", LEJOS = "Lo mismo más el viaje";
/* Todo lo de precios, contestado. */
const R = {
  quien: { ops: ["Personas para su fiesta", "Bares y antros", "Hoteles y restaurantes", "Casinos", "Festivales y foros", "Empresas y marcas", "Causas sociales"] },
  formatos: { ops: ["Solo", "Dúo", "Banda"], solo_lleva: ["Voz", "Guitarra"], duo_lleva: ["Voz", "Guitarra", "Percusiones"], banda_lleva: ["Voz", "Batería"], cuantos: "5" },
  donde_tocas: { ops: ["En otras partes de México", "En Europa"] },
  cuentas: { pagas: ["A los músicos"], musico: "1500" },
  horas: { solo: "2 horas", duo: "1 hora y media", trio: "4 horas", banda: "Otra", banda_otra: "2.5" },
  sonido: { op: "Yo, y ya va en mi precio", donde: ["Fiestas en la costa", "Otras partes de México", "Europa"], con: ["Solo", "Dúo", "Banda"], personas: "100", luces: "No" },
  zona_costa: { ops: ["Mazunte, San Agustinillo y Zipolite", "Huatulco"], resto: "Cobro lo mismo más el viaje" },
  precio_costa: { solo: "6,000", duo: "$8 000", trio: "1", banda: "18 mil", gente: "25 % más" },
  hora_extra: { op: "La mitad más", menos: "Cuesta lo mismo" },
  cortas: { ops: ["Serenata"], dura: "45 minutos", solo: "1500", lejos: LEJOS },
  precio_mexico: { op: MAS_VIAJE },
  precio_europa: { op: FIJO_Y_VIAJE, solo: "600", duo: "950" },
  cuanto_viaje: { cerca: "500", medio: "1200", lejos: "2500", europa: "120", mas: "Una persona" },
  fechas_altas: { ops: ["Semana Santa, de Ramos a Pascua", "Del 26 al 30 de diciembre", "31 de diciembre y 1 de enero"], cuanto: "50 %", fin: "El doble", junta: "Se suman los dos", adelante: "5 % más" },
  noche: { horas: "3 horas", mas: "La mitad más", menos: "Cuesta lo mismo", pides: ["Cena", "Bebidas"] },
  pago_bar: { paga: ["Una cantidad fija"] },
  precio_noche: { solo: "3,000", duo: "4500", hotel: "Igual", casino: "Más", casino_mas: "25 %", mexico: LEJOS },
  noche_europa: { solo: "350" },
  noches: { op: "Solo por temporada", semana: "3", tiempo: "Tres meses", baja: "10 %", desde: "4", cubre: "La repongo", cerca: "25 %", cerca_tiempo: "Un mes" },
  festival: { minutos: "45 minutos", solo: "12000", banda: "20000", media: "25 % más", grande: "50 % más", entradas: "Sí, en lugar de mi precio", parte: "50 %", minimo: "75 %", cubre: ["Viaje", "Hospedaje"] },
  festival_europa: { solo: "1200" },
  clientes: { empresa: "Más", empresa_mas: "25 %", causa: "Menos", causa_menos: "Otro", causa_otro: "35" },
  imagen: { ops: ["Subir pedazos del show a sus redes", "Usarte en anuncios pagados", "Que anuncies su marca en tus redes"], pedazos: "0", campana: "15000", redes: "5000" },
  rebaja: { ops: ["De lunes a jueves"], cuanto: "10 %" }, regateo: { ops: ["Que sí se puede bajar un poco"], hasta: "20 %" },
};
const con = (cambios) => ({ ...R, ...cambios });
const con_ = (...ops) => ({ quien: { ops } }), tocaEn = (...ops) => ({ donde_tocas: { ops } }), SOLO_COSTA = tocaEn("Solo en la costa"), SIN_EUROPA = tocaEn("En otras partes de México");
const campos = (id, r) => camposDe(p(id), r, r[id]).map((c) => c.id), campo = (id, c) => p(id).campos.find((x) => x.id === c);
const vivo = (id, c, r) => campo(id, c).vivo(r, r[id] || {}, campo(id, c));

grupo("las preguntas", () => {
  es("son 64, en doce partes seguidas", [P.length, P.map((x) => x.parte).filter((x, i, t) => x !== t[i - 1])], [64, ["Para conocerte", "Cómo tocas", "Con quién y dónde", "Cómo te va hoy", "Fiestas y eventos", "Bares, hoteles y casinos", "Festivales y empresas", "Tus reglas", "Tus días y tus viajes", "Los acuerdos", "Dónde encontrarte", "Tu música y lo que viene"]]);
  es("sin nombres ni títulos repetidos", [new Set(P.map((x) => x.id)).size, new Set(P.map((x) => x.pregunta)).size], [64, 64]);
  es("ningún campo se llama como el comentario ni se repite en su pregunta", P.filter((x) => { const l = (x.campos || []).map((c) => c.id); return l.includes("comentario") || new Set(l).size !== l.length; }).map((x) => x.id), []);
  es("las que usa el panel siguen ahí", ["trato", "trato_cancelas", "tabla", "permiso", "domicilio", "ocupado", "ritmo", "aviso", "fechas_altas"].every((id) => p(id)));
  es("las condicionales", P.filter((x) => x.si).map((x) => x.id), ["armar", "horas", "precio_costa", "hora_extra", "cortas", "precio_mexico", "precio_europa", "noche", "pago_bar", "precio_noche", "noche_europa", "noches", "festival", "festival_europa", "clientes", "imagen", "espera", "cuanto_viaje", "temporada", "viaje", "europa", "derechos", "musica_desde"]);
  es("las que se pueden saltar", P.filter((x) => !x.obligatoria).map((x) => x.id), ["recuerdo", "gracias", "algo_mas"]);
  const dicen = (cual, r = {}) => P.filter((x) => marcaDe(x, r) === cual).map((x) => x.id);
  es("las que salen en su página", dicen("Sale en tu página"), ["historia", "formatos", "ambiente", "zona_costa", "sonido", "horas", "precio_costa", "precio_mexico", "precio_europa", "no_hago", "domicilio", "intereses", "fotos", "gracias"]);
  es("si no toca en fiestas de personas, sus precios no salen", dicen("Sale en tu página", con_("Bares y antros")), ["historia", "formatos", "ambiente", "zona_costa", "no_hago", "domicilio", "intereses", "fotos", "gracias"]);
  es("las que llevan candado", dicen("Personal"), ["sientan", "apodo", "llegaste", "recuerdo", "llegan", "conocen", "meses", "cobro_hoy", "cuentas", "metas", "viene", "algo_mas"]);
  es("el servidor borra justo las que lo llevan", P.filter((x) => !SE_QUEDAN.includes(x.id)).map((x) => x.id), P.filter((x) => x.borra).map((x) => x.id));
  es("la lista del servidor no trae preguntas que ya no existen", SE_QUEDAN.filter((id) => !p(id)), []);
  es("lo que se queda no depende de lo que se borra", P.filter((x) => !x.borra && [x.si, ...(x.campos || []).map((c) => c.si)].some((f) => f && P.some((y) => y.borra && new RegExp(`\\br\\.${y.id}\\b|"${y.id}"`).test(String(f))))).map((x) => x.id), []);
  es("lo que se promete es lo que hace el servidor", [DIAS_PERSONAL, DIAS_PROMETIDOS, DIAS_ENVIADO + 30 <= DIAS_PROMETIDOS, DIAS_A_MEDIAS <= DIAS_PROMETIDOS], [60, 60, true, true]);
  es("al tocar el candado dice quién la lee, dónde se guarda, cuándo se borra y que a Emi no le sale en su panel", [/La lee Claude/, /se borra de ahí a más tardar 60 días/, /no se publica tal cual/, /Se guarda en la cuenta de Emi, no le sale en su panel/].every((x) => x.test(CONFIANZA)) && CONFIANZA.length < 220);
  // Emi es dueño de la base y podría abrirla: no se dice que nadie más puede leerlo, solo lo que sí cumple la página.
  es("no promete que nadie más puede leerlo", /\bsolo\b|nadie|únicamente/i.test(CONFIANZA), false);
  es("lo ya borrado no se vuelve a preguntar, y lo que nunca contestó, sí", [P.filter((x) => aplica(x, { _borradas: ["apodo", "metas"] }) && x.borra).length, falta("apodo", {}), falta("apodo", { _borradas: ["apodo"] }), falta("llegaste", { _borradas: ["apodo"] })], [10, "Sin contestar", "", "Sin contestar"]);
  const paginas = readFileSync(join(RAIZ, "sitio/index.html"), "utf8"), enlaces = P.filter((x) => x.enlace).map((x) => x.enlace[0]);
  es("cada enlace a una parte de la página llega a una parte que existe", enlaces.filter((x) => x.includes("#")).filter((x) => !paginas.includes(`id="${x.split("#")[1]}"`)), []);
  es("el domicilio se publica, y se dice al preguntarlo", [p("domicilio").publica, /cualquiera los va a poder ver/.test(p("domicilio").ayuda) && /No tiene que ser la de tu casa/.test(p("domicilio").campos[1].ayuda)], [true, true]);
  es("su teléfono y su correo no se publican", /^No sale en tu página/.test(p("contacto").ayuda) && !p("contacto").puesto);
  // Todo lo que se lee en pantalla.
  const leidos = [];
  const junta = (v, k) => { if (typeof v === "string") { if (!["id", "tipo", "autocompletar", "une"].includes(k) && !v.startsWith("/")) leidos.push(v); } else if (Array.isArray(v)) v.forEach((x) => junta(x, k)); else if (v && typeof v === "object") Object.entries(v).forEach(([c, x]) => junta(x, c)); };
  junta(P); P.forEach((x) => { junta(typeof x.ayuda === "function" ? x.ayuda(R) : ""); junta(x.muestra?.(R)); junta(x.arriba?.(R)); junta(x.nota?.(R, R[x.id] || {})); camposDe(x, R, R[x.id]).forEach((c) => junta(R[x.id] && c.vivo?.(R, R[x.id], c))); }); junta(CONFIANZA); junta(porMandar(R)); junta(VD_TARIFAS_DE(R).notas);
  es("se revisa bastante texto", leidos.length > 300);
  es("sin dos puntos, punto y coma ni admiraciones", leidos.filter((t) => /[:;¡!]/.test(t)), []);
  es("los títulos caben en tres renglones de celular", P.filter((x) => x.pregunta.length > 68).map((x) => x.id), []);
  // Todo se cierra en la página: ninguna respuesta puede dejar el trato para después.
  es("ninguna opción deja el trato abierto", leidos.filter((t) => /que me pregunten|que te pregunten|que le pregunten|depende|platicarlo|seg[úu]n el caso|a convenir/i.test(t)), []);
  es("no repite en cada pregunta quién la lee", P.filter((x) => /Claude/.test(JSON.stringify(x))).map((x) => x.id), []);
  // Emi pidió que aquí no vaya quién recibe los pagos ni a qué cuenta: eso se ve aparte.
  es("no pregunta por cuentas de banco ni dice quién recibe los pagos", leidos.filter((t) => /Sistemas Digitales|número de cuenta|estado de cuenta|CLABE|comisi[óo]n/i.test(t)), []);
  es("ningún teléfono escrito en las preguntas, que cualquiera puede leer", /\+?\d[\d\s]{9,}\d/.test(JSON.stringify(P)), false);
});

grupo("cantidades y texto", () => {
  es("como la escriba", ["6000", "6,000", "6.000", "$6 000", "6000 pesos", "6 mil", "6.5 mil", "6 mil 500", "€950", "1,250.50", "1.250.000", "10.000,00"].map(cantidad), [6000, 6000, 6000, 6000, 6000, 6000, 6500, 6500, 950, 1250.5, 1250000, 10000]);
  es("lo que no es una cantidad", ["", "depende", "6 o 7 mil", "-5", null, undefined, 6000].map(cantidad), [null, null, null, null, null, null, null]);
  const enDos = (banda_otra) => tabla({ ...con_("Personas para su fiesta"), formatos: { ops: ["Banda"] }, horas: { banda: "Otra", banda_otra } }).find((x) => x.ir === "horas").filas[0][1];
  es("las horas, como las escriba", ["2.5", "2½", "2 horas y media", "hora y media", "1:30", "2:00 horas", "90 minutos", "1 1/2", "3 a 4", "de 2 a 3 horas", "depende"].map(enDos), ["2 horas y media", "2 horas y media", "2 horas y media", "1 hora y media", "1 hora y media", "2 horas", "1 hora y media", "1 hora y media", "Falta contestar", "Falta contestar", "Falta contestar"]);
  es("dinero", [dinero(6000), dinero(950, "eur"), dinero(1250.5)], ["$6,000", "€950", "$1,250.50"]);
  es("listas", [unir([]), unir(["a"]), unir(["a", "b", "c"]), unir(["español", "inglés"])], ["", "a", "a, b y c", "español e inglés"]);
});

grupo("qué aplica", () => {
  const de = (parte, r) => P.filter((x) => x.parte === parte && aplica(x, r)).length, fiestas = con_("Personas para su fiesta");
  es("quien solo hace fiestas en México contesta 49, y si solo toca en la costa, 45", [SIN_EUROPA, SOLO_COSTA].map((r) => suyas({ ...fiestas, ...r }).length), [49, 45]);
  es("de lo que no toca no se le pregunta", [SOLO_COSTA, SIN_EUROPA, tocaEn("En Europa")].map((r) => ["precio_mexico", "precio_europa", "temporada", "viaje", "europa"].filter((id) => aplica(p(id), { ...fiestas, ...r }))), [[], ["precio_mexico", "temporada", "viaje"], ["precio_europa", "temporada", "viaje", "europa"]]);
  es("no ve nada de bares, festivales ni empresas", ["Bares, hoteles y casinos", "Festivales y empresas"].map((x) => de(x, fiestas)), [0, 0]);
  es("quien solo toca en bares no ve lo de fiestas", [de("Fiestas y eventos", con_("Bares y antros")), de("Bares, hoteles y casinos", con_("Bares y antros")), aplica(p("espera"), con_("Bares y antros"))], [0, 5, true]);
  es("cómo paga un bar, solo si acepta bares", ["Bares y antros", "Hoteles y restaurantes", "Casinos"].map((x) => aplica(p("pago_bar"), con_(x))), [true, false, false]);
  es("quien contrata como empresa se compara con una fiesta, así que sus precios se preguntan", ["Empresas y marcas", "Gobiernos y ayuntamientos", "Causas sociales"].map((x) => suyas(con_(x)).filter((id) => ["horas", "sonido", "precio_costa", "cortas", "hora_extra", "precio_mexico", "precio_europa"].includes(id)).length), [6, 6, 6]);
  es("empresa, gobierno y causa", ["Empresas y marcas", "Gobiernos y ayuntamientos", "Causas sociales", "Casinos"].map((x) => [aplica(p("clientes"), con_(x)), aplica(p("espera"), con_(x))]), [[true, true], [true, true], [true, false], [false, true]]);
  es("mientras no diga quién, se le pregunta de todos", P.filter((x) => !aplica(x, {})).map((x) => x.id), ["cuanto_viaje", "derechos", "musica_desde"]);
  es("cuánto sumar por el viaje, solo si lo cobra aparte y solo de donde va", [{ precio_mexico: { op: FIJO }, ...fiestas, ...SIN_EUROPA }, { precio_mexico: { op: MAS_VIAJE }, ...fiestas, ...SIN_EUROPA }, { precio_europa: { op: FIJO_Y_VIAJE }, ...fiestas, ...tocaEn("En Europa") }, { ...fiestas, ...SOLO_COSTA, zona_costa: { ops: ["Huatulco"], resto: "Cobro lo mismo más el viaje" } }].map((r) => (aplica(p("cuanto_viaje"), r) ? campos("cuanto_viaje", r) : [])), [[], ["cerca", "medio", "lejos", "mas"], ["europa", "mas"], ["cerca", "mas"]]);
  es("quién más viaja se pregunta una sola vez", [R, con({ precio_mexico: { op: FIJO }, precio_europa: { op: FIJO }, precio_noche: { mexico: "No voy" }, cortas: { ops: ["No hago visitas cortas"] }, zona_costa: { ops: ["Huatulco"], resto: "No voy" }, festival: { cubre: ["Ya va en lo que cobro"] } })].map((r) => ["cuanto_viaje", "viaje"].map((id) => aplica(p(id), r) && campos(id, r).includes("mas"))), [[true, false], [false, true]]);
  es("de quién son sus canciones, si le interesa grabar, cine o disquera", [["Solo tocar en vivo"], ["Escribir canciones por encargo"], ["Cantar o tocar en la grabación de otro artista"], ["Poner mis canciones en cine, series o anuncios"], ["Firmar con una disquera o distribuidora"]].map((ops) => aplica(p("derechos"), { intereses: { ops } })), [false, false, true, true, true]);
  es("solo no le pregunta qué puede armar", [{ formatos: { ops: ["Solo"] } }, { formatos: { ops: ["Solo", "Dúo"] } }].map((r) => aplica(p("armar"), r)), [false, true]);
  es("precio solo de los formatos que ofrece, y antes de decir cuáles, los cuatro", [campos("precio_costa", R), campos("precio_costa", {})], [["solo", "duo", "banda", "musico_mas", "gente"], ["solo", "duo", "trio", "banda", "musico_mas", "gente"]]);
  es("precio en Europa cuando ya dijo cómo", [campos("precio_europa", R), campos("precio_europa", con({ precio_europa: {} }))], [["solo", "duo", "banda"], []]);
  es("todo de corrido no tiene descanso", ["Todo de corrido", "1 hora"].map((seguido) => campos("reparto", { reparto: { seguido } }).includes("descanso")), [false, true]);
  es("el hotel y el casino se comparan con el bar, y sin bar el casino con el hotel", [campos("precio_noche", { ...R, precio_noche: {} }), campos("precio_noche", { formatos: { ops: ["Solo"] }, ...con_("Hoteles y restaurantes", "Casinos") }), campos("precio_noche", { formatos: { ops: ["Solo"] }, ...con_("Casinos") })], [["solo", "duo", "banda", "hotel", "casino", "mexico"], ["solo", "casino", "mexico"], ["solo", "mexico"]]);
  es("serenatas, sin banda y solo si las hace", [campos("cortas", R), campos("cortas", con({ cortas: { ops: ["Ceremonia de boda o misa"] } })).includes("ceremonia"), campos("cortas", con({ cortas: { ops: ["No hago visitas cortas"] } }))], [["dura", "solo", "duo", "conexion", "lejos"], true, []]);
  es("una parte de las entradas o de la venta, con lo menos que se lleva", [["Una cantidad fija"], ["La mitad de mi precio y una parte de las entradas"], ["Solo una parte de las entradas"], ["Una parte de lo que venda el bar"]].map((paga) => campos("pago_bar", { ...con_("Bares y antros"), pago_bar: { paga } })), [["paga"], ["paga", "parte"], ["paga", "parte", "minimo"], ["paga", "venta", "minimo"]]);
  es("lo del sonido se pregunta una sola vez", P.filter((x) => x.id !== "sonido" && (x.campos || []).some((c) => /sonido/.test(c.id))).map((x) => x.id), []);
  es("a quién se le espera el pago, si acepta varios", [["Todo después"], ["Todo antes de tocar"]].map((ops) => campos("espera", { quien: { ops: ["Bares y antros", "Gobiernos y ayuntamientos"] }, espera: { ops } }).includes("a_quien")).concat(campos("espera", { ...con_("Bares y antros"), espera: { ops: ["Todo después"] } }).includes("a_quien")), [true, false, false]);
  es("sin factura, si se daría de alta; los papeles, solo a quien le sirven", [["Sí", "No sé", "No estoy dado de alta"].map((op) => campos("factura", { factura: { op } }).includes("alta")), ["Personas para su fiesta", "Gobiernos y ayuntamientos"].map((x) => campos("factura", con_(x)).includes("papeles"))], [[false, true, true], [false, true]]);
  es("cuánta gente lo sigue, solo si toca abierto al público", ["Personas para su fiesta", "Bares y antros", "Festivales y foros"].map((x) => campos("quien", con_(x)).includes("gente")), [false, true, true]);
  es("si es gratis, qué le cubren y cuántas al año", ["Gratis", "Menos"].map((causa) => campos("clientes", con({ clientes: { causa, gratis: ["El pago de mis músicos"] } })).filter((x) => /^gratis/.test(x))), [["gratis", "gratis_musico", "gratis_cuantas"], []]);
  const suena = campo("sonido", "donde");
  es("el sonido va solo entre los lugares a donde toca", [fiestas, con_("Bares y antros"), con(SIN_EUROPA), con(SOLO_COSTA)].map((r) => suena.opciones.filter((o) => !suena.sin(r, o)).length), [3, 3, 4, 3]);
  es("el sonido se pregunta a todos, y las luces, a quien toca para negocios, que son quienes las piden", ["Festivales y foros", "Personas para su fiesta", "Casinos"].map((x) => aplica(p("sonido"), con_(x)) && campos("sonido", { ...con_(x), sonido: { op: "Quien me contrata" } })), [["luces"], [], ["luces"]]);
  es("festival en Europa, solo si va", [R, con(SIN_EUROPA)].map((r) => aplica(p("festival_europa"), r)), [true, false]);
  es("una parte de las entradas de un festival, con lo menos que se lleva", ["No, solo mi precio", "Sí, con la mitad de mi precio", "Sí, en lugar de mi precio"].map((entradas) => campos("festival", con({ festival: { entradas } })).filter((x) => ["parte", "minimo"].includes(x))), [[], ["parte"], ["parte", "minimo"]]);
  es("usar su imagen se pregunta a quien toca con negocios, y anunciar marcas, si acepta empresas", ["Personas para su fiesta", "Casinos", "Empresas y marcas"].map((x) => [aplica(p("imagen"), con_(x)), p("imagen").opciones.filter((o) => !p("imagen").sin(con_(x), o)).length]), [[false, 4], [true, 4], [true, 5]]);
  es("no tocar cerca se pregunta aunque no toque varias noches", campos("noches", con({ noches: { op: "No", cerca: "25 %" } })), ["cerca", "cerca_tiempo"]);
  es("un músico no lleva a Ciudad de México lo que ya dijo que no hace", [{}, SIN_EUROPA].map((r) => campos("armar", r)), [["costa", "cdmx", "mallorca", "holanda", "llevas"], ["costa", "cdmx"]]);
  const altas = (r) => ({ ...r, fechas_altas: { ops: ["10 de mayo"] } }), donde = campo("fechas_altas", "donde");
  es("en qué cobra más las fechas altas, solo si hace más de una cosa y solo entre lo que hace", [campos("fechas_altas", altas(R)).includes("donde"), campos("fechas_altas", altas({ ...fiestas, ...SIN_EUROPA })).includes("donde"), donde.opciones.map((o) => o[0]).filter((o) => !donde.sin(con_("Bares y antros", "Festivales y foros"), o))], [true, false, ["Noches en bares, hoteles y casinos", "Festivales", "Lo que toco en Europa"]]);
  es("el 31 de diciembre se pregunta aparte solo si marcó otra fecha", [["31 de diciembre y 1 de enero"], ["10 de mayo", "31 de diciembre y 1 de enero"], ["10 de mayo"]].map((ops) => campos("fechas_altas", { fechas_altas: { ops } }).includes("fin")), [false, true, false]);
  const dosFechas = (ops) => p("rebaja").opciones.filter((o) => !p("rebaja").sin(con_(...ops), o)).length;
  es("el descuento por dos contratos no sale a quien solo toca en bares", [dosFechas(["Bares y antros"]), dosFechas(["Bares y antros", "Festivales y foros"]), dosFechas(["Personas para su fiesta"])], [4, 5, 5]);
  es("lo que dejó de aplicar no se lee ni falta", [dice("europa", { ...SIN_EUROPA, europa: { papeles: "Sí" } }), falta("europa", SIN_EUROPA)], ["", ""]);
  es("una opción que ya no existe no cuenta como respuesta", [falta("rebaja", { rebaja: { ops: ["La de antes"], cuanto: "10 %" } }), falta("precio_mexico", { precio_mexico: { op: "La de antes" } })], ["Sin contestar", "Sin contestar"]);
});

grupo("qué falta", () => {
  es("nada contestado", falta("formatos", {}), "Sin contestar");
  es("cuántos son en la banda", falta("formatos", { formatos: { ops: ["Banda"] } }), "Falta decir qué tocan en banda, cuántos son en la banda y con qué nombre se anuncia la banda.");
  es("un formato sin horas y «Otra» sin decir cuál", [falta("horas", { formatos: { ops: ["Solo", "Trío"] }, horas: { solo: "2 horas" } }), falta("horas", { formatos: { ops: ["Solo"] }, horas: { solo: "Otra" } })], ["Falta Trío.", "Falta decir cuántas horas en solo."]);
  es("con un precio basta, y el vacío es que no lo ofrece", [falta("precio_costa", con({ precio_costa: { duo: "8000", gente: "Lo mismo" } })), falta("precio_costa", con({ precio_costa: { musico_mas: "900", gente: "Lo mismo" } })), falta("precio_costa", con({ precio_costa: {} })), falta("noche_europa", R)], ["", "Falta poner al menos un precio.", "Sin contestar", ""]);
  es("lo escrito que no es una cantidad no contesta cuánto cobra, aunque otro precio sí", [falta("precio_costa", con({ precio_costa: { duo: "8000", solo: "depende", gente: "Lo mismo" } })), falta("precio_costa", con({ precio_costa: { solo: "la mitad", gente: "Lo mismo" } })), falta("sonido", con({ sonido: { ...R.sonido, op: "Yo, y se cobra aparte", costo: "según" } })), dice("precio_costa", con({ precio_costa: { solo: "depende" } }))], ["Falta escribir solo la cantidad en solo.", "Falta escribir solo la cantidad en solo.", "Falta decir cuánto cuesta.", "Solo, depende"]);
  es("un 0 es que no lo ofrece, si puso otro precio", [falta("precio_costa", con({ precio_costa: { duo: "8000", solo: "0", gente: "Lo mismo" } })), falta("precio_costa", con({ precio_costa: { solo: "0", gente: "Lo mismo" } }))], ["", "Falta poner al menos un precio."]);
  es("si son ocho o más, cuántos", [falta("formatos", con({ formatos: { ...R.formatos, anuncia: "Vicente Diablo", cuantos: "8 o más" } })), falta("formatos", con({ formatos: { ...R.formatos, anuncia: "Vicente Diablo", cuantos: "8 o más", cuantos_otro: "10" } }))], ["Falta decir cuántos son en la banda.", ""]);
  es("quién tomó las fotos se puede dejar sin decir", falta("fotos", { fotos: { permiso: "Sí, todas", calle: "No me acuerdo" } }), "");
  es("porcentaje de quien paga más", falta("clientes", { ...con_("Empresas y marcas"), clientes: { empresa: "Más" } }), "Falta decir cuánto más en empresa o marca.");
  es("ninguna fecha alta está completa", falta("fechas_altas", { fechas_altas: { ops: ["Ninguna"], adelante: "Lo mismo" } }), "");
  es("dijo que cambiaría algo y no dijo qué", [{ ok: false }, { ok: false, texto: "El anticipo" }, { ok: true, dato: p("trato").muestra({}) }].map((trato) => falta("trato", { trato })), ["Falta decir qué cambiamos.", "", ""]);
  es("sin días ocupados también es respuesta", [falta("ocupado", {}), falta("ocupado", { ocupado: { filas: [] } }), falta("ocupado", { ocupado: { filas: [{ que: "Tocada privada" }] } })], ["Sin contestar", "", "Falta completar una fecha."]);
  es("las que se pueden saltar no faltan", ["recuerdo", "gracias", "algo_mas"].map((id) => falta(id, {})).join(""), "");
  es("un comentario no es la respuesta", ["sientan", "precio_costa", "hora_extra", "trato"].map((id) => falta(id, { [id]: { comentario: "Luego te digo" } })), ["Sin contestar", "Sin contestar", "Sin contestar", "Sin contestar"]);
  es("ni hace falta en ninguna", P.filter((x) => /comentario/.test(falta(x.id, {}))).length, 0);
  const R_ = { _guardadas: ["apodo", "sientan"], _medias: ["sientan"] };
  es("lo personal que aquí no se enseña ya cuenta, menos lo que dejó a medias", [falta("apodo", R_), falta("sientan", R_), falta("llegaste", R_), falta("sientan", { ...R_, sientan: { ops: ["Que la pasen bien"] } })], ["", "La empezaste y quedó a medias. Contéstala completa.", "Sin contestar", ""]);
  es("contacto a medias", /el correo/.test(falta("contacto", { contacto: { whatsapp: "+52 954 000 0000" } })));
});

grupo("dudas que se preguntan una vez", () => {
  es("un cero de menos y uno de más", [duda("precio_costa", { solo: "600" }), duda("precio_costa", { solo: "600000" }), duda("precio_europa", { op: FIJO, solo: "60" })], [["solo"], ["solo"], ["solo"]]);
  es("cómo se dice", dudas(p("precio_costa"), { precio_costa: { solo: "600" } })[0].texto, "¿Son $600? Revisa que no falte un cero. Si está bien, sigue.");
  es("un formato chico más caro que uno grande", dudas(p("precio_costa"), { precio_costa: { solo: "6000", duo: "13000", trio: "12000" } }).map((d) => d.texto), ["Ir a dúo cuesta más que en trío. Si está bien, sigue."]);
  es("uno grande carísimo junto al chico", duda("precio_costa", { solo: "6000", banda: "180000" }), ["banda"]);
  es("precios normales no se preguntan", duda("precio_costa", { solo: "6000", duo: "8000", trio: "12000", banda: "18000" }), []);
  es("un precio con el que no le queda nada después de pagar a sus músicos", [duda("precio_costa", { duo: "1200" }, con({ cuentas: { pagas: ["A los músicos"], musico: "1500" } })), duda("precio_costa", { solo: "6000" }, R)], [["duo"], []]);
  es("tampoco en un festival ni en Europa", [duda("festival", { banda: "5000" }, R), duda("precio_europa", { op: FIJO, duo: "300" }, con({ cuentas: { pagas: ["A los músicos"], musico_euros: "350" } }))], [["banda"], ["duo"]]);
  es("un 0 donde se puede no cobrar no se pregunta", [duda("imagen", { ops: ["Subir pedazos del show a sus redes"], pedazos: "0" }, R), duda("precio_costa", { solo: "0" }, R)], [[], ["solo"]]);
  es("el mismo mes o el mismo día en dos listas que se contradicen", [dudas(p("meses"), { meses: { mas: ["Julio", "Agosto"], menos: ["Agosto"] } }).map((d) => [d.campo, d.texto]), duda("ritmo", { fijas: ["Viernes"], semana: ["Lunes"] }), duda("ritmo", { fijas: ["Ninguno"], semana: ["Ninguno"] })], [[["menos", "Agosto está en las dos listas, de más y de menos trabajo. Deja el que va en una."]], [], []]);
  es("un día que ya pasó", duda("ocupado", { filas: [{ que: "Tocada privada", desde: "2026-02-18" }, { que: "Temporada en Europa", desde: "2026-12-20", hasta: "2030-01-04" }] }), ["desde-0"]);
  es("México contra la costa", ["90000", "5000", "9000"].map((solo) => duda("precio_mexico", { op: FIJO, solo }, R)), [["solo"], ["solo"], []]);
  es("hora extra más cara que toda la fiesta, o más barata que la normal", ["7000", "1000", "4500"].map((solo) => duda("hora_extra", { op: "Otra cantidad", solo }, R)), [["solo"], ["solo"], []]);
  es("más lejos no puede salir más barato", duda("cuanto_viaje", { cerca: "2000", medio: "1200", lejos: "2500" }, R), ["medio"]);
  es("un festival a dúo más barato que solo, y un 31 más barato que las otras fechas", [duda("festival", { solo: "12000", duo: "8000" }, { quien: R.quien }), duda("festival_europa", { solo: "1200", duo: "900" }, R), duda("fechas_altas", { ...R.fechas_altas, cuanto: "Otro", otro: "150" }, R), duda("fechas_altas", R.fechas_altas, R)], [["solo"], ["solo"], ["fin"], []]);
  es("si por varias noches baja más de su máximo", duda("regateo", { ops: ["Que sí se puede bajar un poco"], hasta: "20 %" }, con({ noches: { ...R.noches, baja: "30 %" } })), ["hasta"]);
  es("si ya descuenta más de lo que dice que baja", [duda("regateo", { ops: ["Que sí se puede bajar un poco"], hasta: "5 %" }, R), duda("regateo", { ops: ["Que sí se puede bajar un poco"], hasta: "20 %" }, R)], [["hasta"], []]);
  es("más horas de las que aguanta en un día", [duda("horas", { solo: "4 horas" }, { reparto: { maximo: "3 horas" } }), duda("noche", { horas: "4 horas" }, { reparto: { maximo: "3 horas" } }), duda("horas", { solo: "4 horas" }, { reparto: { maximo: "Más de 5 horas" } })], [["solo"], ["horas"], []]);
  es("letras donde va una cantidad", duda("precio_costa", { solo: "depende" }), ["solo"]);
  es("porcentajes que no pueden ser", [duda("clientes", { empresa: "Menos", empresa_menos: "Otro", empresa_otro: "100" }), duda("clientes", { empresa: "Más", empresa_mas: "Otro", empresa_otro: "100" })], [["empresa_otro"], []]);
  es("correo, teléfono y código postal", [duda("contacto", { correo: "vicente@", whatsapp: "954 125" }), duda("contacto", { correo: "vicente@ejemplo.mx", whatsapp: "+52 954 000 0000" }), duda("domicilio", { completo: "Calle 1" }), duda("domicilio", { completo: "Calle 1, Centro, 71980" })].map((x) => x.sort()), [["correo", "whatsapp"], [], ["completo"], []]);
  es("fechas", duda("ocupado", { filas: [{}, { que: "Tocada privada" }, { que: "Temporada en Europa", desde: "2027-07-20", hasta: "2027-05-03" }, { que: "Tocada privada", desde: "2027-02-30" }, { que: "Viaje o descanso", desde: "2027-05-03" }] }), ["que-0", "desde-1", "hasta-2", "desde-3"]);
  es("sin contestar no hay dudas", P.flatMap((x) => dudas(x, {})), []);
});

grupo("cuentas que ve mientras contesta", () => {
  es("a cuánto sale la hora y cuánto paga a sus músicos", ["solo", "duo", "banda"].map((f) => vivo("precio_costa", f, R)), ["$3,000 por hora", "$5,333 por hora\nPagas $1,500 a tu músico", "$7,200 por hora\nPagas $6,000 a tus músicos"]);
  es("en Europa, con lo que les paga allá, y en un festival, sin horas", [vivo("precio_europa", "duo", con({ cuentas: { pagas: ["A los músicos"], musico: "1500", musico_euros: "150" } })), vivo("precio_europa", "duo", R), vivo("festival", "banda", R)], ["€633 por hora\nPagas €150 a tu músico", "€633 por hora", "Pagas $6,000 a tus músicos"]);
  es("si no dijo cuánto les paga, solo la hora", vivo("precio_costa", "duo", con({ cuentas: {} })), "$5,333 por hora");
  es("empresa y causa, con su porcentaje", [vivo("clientes", "empresa_mas", R), vivo("clientes", "causa_menos", R)], ["A dúo, $10,000 en vez de $8,000", "A dúo, $5,200 en vez de $8,000"]);
  es("fechas altas, descuento y lo menos que acepta", [vivo("fechas_altas", "cuanto", R), vivo("rebaja", "cuanto", R), vivo("regateo", "hasta", R)], ["A dúo, $12,000 en vez de $8,000", "A dúo, $7,200 en vez de $8,000", "Lo menos a dúo sería $6,400"]);
  es("varias noches y un festival grande", [vivo("noches", "baja", R), vivo("festival", "grande", R), vivo("festival", "media", R), vivo("precio_costa", "gente", R)], ["A dúo, $4,050 por noche en vez de $4,500", "Solo, $18,000 en vez de $12,000", "Solo, 75 minutos serían $15,000", "A dúo, $10,000 en vez de $8,000"]);
  es("el viaje de todos, con quien los acompaña", [vivo("cuanto_viaje", "lejos", R), vivo("cuanto_viaje", "europa", R), vivo("cuanto_viaje", "lejos", con({ cuanto_viaje: { ...R.cuanto_viaje, mas: "Nadie más" } }))], ["6 personas, $15,000", "6 personas, €720", "5 personas, $12,500"]);
  es("con más de ocho, el viaje de todos", vivo("cuanto_viaje", "lejos", con({ formatos: { ...R.formatos, cuantos: "8 o más", cuantos_otro: "10" } })), "11 personas, $27,500");
  es("sin datos no dice nada ni se rompe", P.flatMap((x) => (x.campos || []).filter((c) => c.vivo).map((c) => c.vivo({}, {}, c))).filter(Boolean), []);
});

grupo("tabla de precios", () => {
  const g = (r, ir) => tabla(r).find((x) => (ir ? x.ir === ir : !x.ir))?.filas;
  es("la costa, y lo vacío es que no lo ofrece", [g(R, "precio_costa"), g(con({ precio_costa: { duo: "8000", musico_mas: "1200" } }), "precio_costa")], [[["Solo", "$6,000"], ["Dúo", "$8,000"], ["Banda", "$18,000"], ["Con más de 150 personas", "25 % más"]], [["Solo", "No lo ofreces"], ["Dúo", "$8,000"], ["Banda", "No lo ofreces"], ["Cada músico de más", "$1,200"], ["Con más de 150 personas", "Falta contestar"]]]);
  es("hora extra, a la decena de arriba", [g(R, "hora_extra"), g(con({ hora_extra: { op: "Lo mismo que cada hora normal" } }), "hora_extra")], [["La mitad más", ["Solo", "$4,500"], ["Dúo", "$8,000"], ["Banda", "$10,800"]], ["Lo mismo que cada hora normal", ["Solo", "$3,000"], ["Dúo", "$5,340"], ["Banda", "$7,200"]]]);
  es("hora extra de lo que solo ofrece en otra parte de México", [g(con({ precio_mexico: { op: FIJO, solo: "9000", duo: "12000", banda: "30000" }, precio_costa: { solo: "6000" } }), "hora_extra"), campos("hora_extra", con({ hora_extra: { op: "Otra cantidad" }, precio_mexico: { op: FIJO, duo: "12000" }, precio_costa: { solo: "6000" } })).slice(0, 2)], [["La mitad más", ["Solo", "$4,500"], ["Dúo", "$12,000"], ["Banda", "$18,000"]], ["solo", "duo"]]);
  es("sin negocios, la tabla no habla de luces", tabla({ ...R, ...con_("Personas para su fiesta"), sonido: { op: "Quien me contrata" } }).find((x) => x.ir === "sonido"), { titulo: "Tu sonido", ir: "sonido", filas: ["Lo pone quien te contrata"] });
  es("hora extra con su cantidad", g(con({ hora_extra: { op: "Otra cantidad", solo: "2500", duo: "3,000", banda: "7000" } }), "hora_extra"), [["Solo", "$2,500"], ["Dúo", "$3,000"], ["Banda", "$7,000"], ["En Europa", "Falta contestar"]]);
  es("México suma el viaje más largo de cada persona", g(R, "precio_mexico"), [["Solo", "$11,000"], ["Dúo", "$15,500"], ["Banda", "$33,000"]]);
  es("Europa suma el viaje, o ya lo trae", [g(R, "precio_europa"), g(con({ precio_europa: { op: FIJO, solo: "600", duo: "950" } }), "precio_europa")], [[["Solo", "€840"], ["Dúo", "€1,310"], ["Banda", "No lo ofreces"]], [["Solo", "€600"], ["Dúo", "€950"], ["Banda", "No lo ofreces"]]]);
  es("el viaje por persona", g(R, "cuanto_viaje"), [["Hasta 3 horas", "$500"], ["De 3 a 6 horas", "$1,200"], ["Más de 6 horas o en avión", "$2,500"], ["En Europa, a otra ciudad", "€120"]]);
  es("empresas y causas", [g(R, "clientes"), g(con({ clientes: { empresa: "Igual", causa: "Gratis", gratis_cuantas: "2" } }), "clientes")], [[["Empresa o marca", "25 % más"], ["Causa social", "35 % menos"]], [["Empresa o marca", "Lo mismo"], ["Causa social", "Gratis, hasta 2 al año"]]]);
  es("una noche, con lo del hotel y el casino, y aparte la de Europa", [tabla(R).find((x) => x.ir === "precio_noche").titulo, g(R, "precio_noche"), g(R, "noche_europa")], ["Una noche en un bar, 3 horas", [["Solo", "$3,000"], ["Dúo", "$4,500"], ["Banda", "No lo ofreces"], ["Hotel o restaurante", "Lo mismo"], ["Casino", "25 % más"], ["En otra parte de México", LEJOS]], [["Solo", "€350"], ["Dúo", "No lo ofreces"], ["Banda", "No lo ofreces"]]]);
  es("varias noches", [R, con({ noches: { op: "Sí", baja: "Nada", cerca: "Nada" } }), con({ noches: { op: "No", cerca: "No acepto" } }), con({ noches: { op: "Sí", baja: "10 %" } }), con({ noches: {} })].map((r) => g(r, "noches")), [["Desde 4 noches, cada una cuesta 10 % menos", ["Por no tocar cerca", "25 % más"]], ["Cada una cuesta lo mismo", ["Por no tocar cerca", "Lo mismo"]], ["No tocas así", ["Por no tocar cerca", "No aceptas"]], ["Falta contestar", ["Por no tocar cerca", "Falta contestar"]], ["Falta contestar"]]);
  es("cada hora de más de una noche, con su precio", g(R, "noche"), ["La mitad más", ["Solo", "$1,500"], ["Dúo", "$2,250"]]);
  es("lo que se lleva si un bar le paga una parte", [g(R, "pago_bar"), g(con({ pago_bar: { paga: ["La mitad de mi precio y una parte de las entradas", "Una parte de lo que venda el bar"], parte: "Otro", parte_otro: "65", venta: "10 %", minimo: "75 %" } }), "pago_bar"), g(con({ pago_bar: { paga: ["Solo una parte de las entradas"], parte: "70 %", minimo: "Nada" } }), "pago_bar")], [undefined, [["La mitad de tu precio, más una parte de las entradas", "65 %"], ["De lo que venda el bar", "10 %"], ["Por lo menos te llevas", "El 75 % de tu precio"]], [["Solo de las entradas", "70 %"], ["Por lo menos te llevas", "Nada fijo"]]]);
  es("un festival, con todo lo que se le suma", [tabla(R).find((x) => x.ir === "festival").titulo, g(R, "festival"), g(R, "festival_europa"), g(con({ festival: { ...R.festival, entradas: "No, solo mi precio" } }), "festival").pop(), g(con({ festival: { ...R.festival, entradas: "Sí, con la mitad de mi precio" } }), "festival").pop()], ["Un festival en México, 45 minutos", [["Solo", "$12,000"], ["Dúo", "No lo ofreces"], ["Banda", "$20,000"], ["Cada media hora más", "25 % más"], ["Con más de 1,000 personas", "50 % más"], ["Parte de las entradas", "50 %, y por lo menos el 75 % de tu precio"]], [["Solo", "€1,200"], ["Dúo", "No lo ofreces"], ["Banda", "No lo ofreces"]], ["Parte de las entradas", "No aceptas"], ["Parte de las entradas", "50 %, con la mitad de tu precio"]]);
  es("lo que cobra por su imagen", [g(R, "imagen"), g(con({ imagen: { ops: ["Nada de eso"] } }), "imagen"), g(con({ imagen: { ops: ["Grabar o transmitir el show completo"] } }), "imagen")], [[["Pedazos en sus redes", "Sin costo"], ["Tres meses de anuncios", "$15,000"], ["Cada anuncio en tus redes", "$5,000"]], ["No aceptas"], [["El show completo", "Falta contestar"]]]);
  es("fechas altas, sin repetir los días", [g(R, "fechas_altas"), g(con({ fechas_altas: { ops: ["Ninguna"] } }), "fechas_altas")], [[["Cuánto más", "50 % más"], ["El 31 de diciembre", "El doble"], ["Si se juntan dos aumentos", "Se suman los dos"], "Semana Santa, del 26 al 30 de diciembre y Año Nuevo", ["Para fechas de 2028", "5 % más"]], ["Ninguna"]]);
  es("lo que descuenta y hasta dónde baja", [g(R, "rebaja"), g(con({ rebaja: { ops: ["Ninguno"] } }), "rebaja"), g(R, "regateo"), g(con({ regateo: { ops: ["Que ese es mi precio"] } }), "regateo")], [[["De lunes a jueves", "10 %"]], ["Nada"], [["Bajas, como máximo", "20 %"]], undefined]);
  es("los ejemplos suman como él dijo", g(R), [["Empresa o marca, a dúo, Semana Santa", "$14,000"], ["Una fiesta a dúo, 31 de diciembre", "$16,000"], ["Una fiesta a dúo, de lunes a jueves", "$7,200"], ["Lo menos que aceptas a dúo", "$6,400"]]);
  es("si solo cuenta el aumento más alto, no se suman", g(con({ fechas_altas: { ...R.fechas_altas, junta: "Solo el más alto" } }))[0], ["Empresa o marca, a dúo, Semana Santa", "$12,000"]);
  es("si las fechas altas son solo en festivales, la fiesta no sube", [g(con({ fechas_altas: { ...R.fechas_altas, donde: ["Festivales"] } }))[0], tabla(con({ fechas_altas: { ...R.fechas_altas, donde: ["Festivales"] } })).find((x) => x.ir === "fechas_altas").nota], [["Empresa o marca, a dúo", "$10,000"], "Solo en festivales."]);
  es("serenatas", [g(R, "cortas"), g(con({ cortas: { ops: ["No hago visitas cortas"] } }), "cortas")], [[["Solo", "$1,500"], ["Dúo", "No lo ofreces"], ["Fuera de la costa", LEJOS]], ["No haces"]]);
  es("el sonido y las canciones nuevas", [g(R, "sonido"), g(con({ sonido: { op: "Yo, y se cobra aparte", costo: "2000", luces: "Sí, y se cobran aparte", luces_costo: "1500" } }), "sonido"), g(con({ sonido: { ...R.sonido, con: ["Solo"] } }), "sonido"), g(con({ sonido: { op: "Quien me contrata" } }), "sonido"), g(con({ pedidos: { op: "Sí, y las nuevas se cobran aparte", costo: "500" } }), "pedidos")],
    [["Ya va en tu precio", ["Luces", "No llevas"]], [["Se cobra aparte", "$2,000"], ["Luces", "$1,500"]], ["Ya va en tu precio", ["Dúo", "Lo pone quien te contrata"], ["Banda", "Lo pone quien te contrata"], ["Luces", "No llevas"]], ["Lo pone quien te contrata", ["Luces", "Falta contestar"]], [["Cada una", "$500"]]]);
  es("quien solo hace fiestas no aprueba precios de bar", tabla(con_("Personas para su fiesta")).map((x) => x.ir), ["horas", "precio_costa", "hora_extra", "cortas", "precio_mexico", "precio_europa", "sonido", "fechas_altas", "rebaja"]);
  es("cada renglón lleva a una pregunta que sí le toca", tabla(R).filter((x) => x.ir && !aplica(p(x.ir), R)), []);
  es("de donde no toca no hay precios", [SOLO_COSTA, SIN_EUROPA].map((r) => { const t = tabla(con(r)); return [t.map((x) => x.ir).filter((x) => /mexico|europa/.test(x)), t.find((x) => x.ir === "precio_noche").filas.map((x) => x[0]).filter((x) => /México|Europa/.test(x))]; }), [[[], []], [["precio_mexico"], ["En otra parte de México"]]]);
  es("lo que falta se nota", [g({}, "precio_costa")[0], g({}, "festival")[0], g({}, "rebaja")], [["Solo", "Falta contestar"], ["Solo", "Falta contestar"], ["Falta contestar"]]);
  // Si acepta la tabla y luego cambia un precio, ese sí ya no vale.
  const si = { ok: true, boton: "Sí, están bien", dato: p("tabla").muestra(R), cuando: "2027-01-05T03:00:00.000Z" };
  es("aceptada", [falta("tabla", con({ tabla: si })), dice("tabla", con({ tabla: si }))], ["", "Sí, están bien, el 4 de enero de 2027."]);
  const otra = con({ tabla: si, precio_costa: { ...R.precio_costa, solo: "7000" } });
  es("cambió después", [falta("tabla", otra), dice("tabla", otra)], ["Algo cambió después de que dijiste que sí. Revísalo otra vez.", "Sí, están bien, el 4 de enero de 2027.\nDespués cambió algo y falta que lo vuelva a revisar."]);
});

grupo("en palabras", () => {
  es("vacío si no contestó", P.map((x) => VD_ENPALABRAS(x, undefined, {}) + VD_ENPALABRAS(x, null) + VD_ENPALABRAS(x, {}, {})).join(""), "");
  es("su comentario se lee al final", [dice("horas", con({ horas: { ...R.horas, comentario: " En bodas alargo un poco " } })), dice("factura", { factura: { comentario: "Le pregunto a mi contador" } })], ["Solo, 2 horas\nDúo, 1 hora y media\nBanda, 2 horas y media\nComentario. En bodas alargo un poco", "Comentario. Le pregunto a mi contador"]);
  es("cuántos son en la banda solo si la ofrece", dice("formatos", { formatos: { ops: ["Solo"], solo_lleva: ["Voz", "Guitarra"], cuantos: "5" } }), "Solo\nCuando vas solo, voz, guitarra");
  es("opciones con coma, una por renglón", dice("zona_costa", R).split("\n").slice(0, 2), ["Mazunte, San Agustinillo y Zipolite", "Huatulco"]);
  es("lo que acepta de un bar, con su porcentaje", dice("pago_bar", con({ pago_bar: { paga: ["Solo una parte de las entradas"], parte: "Otro", parte_otro: "65", minimo: "50 %" } })), "Solo una parte de las entradas\n¿Qué parte de las entradas pides? 65 %\nSi esa parte sale baja, ¿cuánto te llevas por lo menos? 50 %");
  es("clientes", dice("clientes", R), "Empresa o marca, 25 % más\nCausa social, 35 % menos");
  es("su imagen, también cuando no cobra", dice("imagen", R), "Subir pedazos del show a sus redes, usarte en anuncios pagados, que anuncies su marca en tus redes\nPedazos en sus redes, sin costo\nTres meses de anuncios, $15,000\nCada anuncio en tus redes, $5,000");
  es("lo escrito libre empieza con mayúscula y un correo se deja como está", [dice("apodo", { apodo: { cuento: "de mi abuelo" } }), dice("factura", { factura: { op: "Sí", quien: "Mi contador o contadora", correo: "ana@ejemplo.mx" } }).split("\n").pop()], ["De mi abuelo", "¿A qué correo le mandamos los datos? ana@ejemplo.mx"]);
  es("trato", [{ ok: true, boton: "Sí, de acuerdo", cuando: "2026-12-29T18:00:00.000Z" }, { ok: true }, { ok: false, texto: "La mitad me parece mucho" }, { ok: false }].map((trato) => dice("trato", { trato: { ...trato, dato: p("trato").muestra({}) } })), ["Sí, de acuerdo, el 29 de diciembre de 2026.", "Sí.", "Hay que cambiar algo. La mitad me parece mucho", "Hay que cambiar algo. Falta decir qué."]);
  es("días", dice("ocupado", { ocupado: { filas: [{ que: "Tocada abierta al público", desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag", hora: "20:30", antes: "2", despues: "1" }, { que: "Temporada en Europa", desde: "2026-12-20", hasta: "2027-01-04", ciudad: "Pollença" }, { que: "Viaje o descanso", desde: "2027-03-10", hasta: "2027-03-25", ciudad: "no se dice" }] } }),
    "18 de febrero de 2027, tocada abierta al público, Musicon, Den Haag, a las 20:30, 2 días para llegar, 1 día para regresar\nDel 20 de diciembre de 2026 al 4 de enero de 2027, temporada en Europa, Pollença\nDel 10 al 25 de marzo de 2027, viaje o descanso");
  es("ningún día", dice("ocupado", { ocupado: { filas: [] } }), "Ningún día ocupado.");
  es("las opciones que no se dejan pegar a su pregunta se leen completas", dice("cuentas", { cuentas: { fijas: ["Siempre cobro lo mismo"], pagas: ["Nada de esto"] } }), "Siempre cobras lo mismo\nDe lo que cobras, tú no pagas nada de esto");
  es("un campo sin su opción no dice nada", [dice("sonido", { sonido: { costo: "1500" } }), dice("ambiente", { ambiente: { bajito: "Solo o a dúo" } })], ["", "Si piden bajarle al volumen, ¿puedes? Solo o a dúo"]);
  es("lo que se le mostró es una lista, como la lee el panel", P.filter((x) => x.dato && !Array.isArray(x.dato)).length, 0);
  es("respuestas con otra forma no rompen nada", P.map((x) => ["texto", 5, [], { ops: "Solo" }, { filas: "x" }, { ok: true, cuando: "ayer" }, { comentario: 7 }].map((v) => typeof VD_ENPALABRAS(x, v, { [x.id]: v })).every((t) => t === "string")).every(Boolean));
});

grupo("VD_TARIFAS_DE", () => {
  const t = VD_TARIFAS_DE(R);
  es("formatos", t.formatos, { solo: { horas: 2, musicos: 1 }, duo: { horas: 1.5, musicos: 2 }, trio: null, banda: { horas: 2.5, musicos: 5 } });
  es("precios en centavos, ya con el viaje", t.precios, { costa: { solo: 600000, duo: 800000, trio: null, banda: 1800000 }, mexico: { solo: 1100000, duo: 1550000, trio: null, banda: 3300000 }, europa: { solo: 84000, duo: 131000, trio: null, banda: null } });
  es("lo que se le enseña es lo que se publica", ["costa", "mexico", "europa"].flatMap((z) => tabla(R).find((x) => x.ir === `precio_${z}`).filas.filter(([f]) => ["Solo", "Dúo", "Banda"].includes(f)).map(([f, v]) => [v, t.precios[z][{ Solo: "solo", "Dúo": "duo", Banda: "banda" }[f]]])).filter(([v, c]) => (c ? v !== dinero(c / 100, /€/.test(v) ? "eur" : "mxn") : v !== "No lo ofreces")), []);
  es("notas", t.notas, [
    "El precio de la costa también vale en Mazunte, San Agustinillo y Zipolite, Huatulco.", "En los demás lugares de la costa cobra lo mismo más el viaje.", "El precio incluye su sonido. Alcanza para 100 personas.",
    "Con más de 150 personas cobra 25 % más. La reserva en línea todavía no lo suma.", "En otra parte de México cobra lo de la costa más el viaje. En estos precios ya va el más largo.", "En Europa no ofrece banda.", "En Europa cobra un precio fijo más el viaje a otra ciudad, €120 por persona, que en estos precios ya va sumado.",
    "Viaje por persona, ida y vuelta con hospedaje y comidas, $500 hasta 3 horas, $1,200 de 3 a 6 horas y $2,500 más lejos o en avión. Viaja una persona más con los músicos.",
    "Hora extra, la mitad más. En México, solo $4,500, dúo $8,000 y banda $10,800. Si piden menos horas, cuesta lo mismo.",
    "Cobra 50 % más en Semana Santa, del 26 al 30 de diciembre y Año Nuevo. El 31 de diciembre, el doble. Si se juntan dos aumentos, se suman los dos.", "Para fechas de 2028 cobra 5 % más.",
    "Empresa o marca, 25 % más.", "Causa social, 35 % menos.", "Serenatas y visitas cortas, 45 minutos, solo $1,500. Fuera de la costa, lo mismo más el viaje.", "Si un negocio lo graba o usa su imagen, pedazos en las redes del negocio sin costo, tres meses de anuncios $15,000 y cada anuncio en las redes de Vicente $5,000.",
    "Una noche en un bar, 3 horas, solo $3,000 y dúo $4,500. En otra parte de México, lo mismo más el viaje.", "Esa noche, cada hora de más cuesta la mitad más. Si piden menos horas, cuesta lo mismo.", "De noche no ofrece banda.", "Esa noche el sonido lo pone el lugar.", "Una noche en Europa, solo €350.", "Una noche en un hotel o restaurante, lo mismo.", "Una noche en un casino, 25 % más.",
    "Varias noches en un mismo lugar, solo por temporada, hasta 3 por semana, 10 % menos cada una desde 4 noches.", "Por no tocar en otro lugar cerca cobra 25 % más, hasta un mes.", "En un festival, 45 minutos, solo $12,000 y banda $20,000. Cada media hora más, 25 % más. Con más de 1,000 personas, 50 % más.", "En un festival de Europa, solo €1,200.", "Un festival le cubre aparte viaje y hospedaje."]);
  const dondeSuena = VD_TARIFAS_DE(con({ sonido: { op: "Yo, y ya va en mi precio", con: ["Solo", "Dúo"], personas: "Más de 300" } }));
  es("si no lleva sonido en todos los formatos, no se promete en la página", [dondeSuena.sonido, dondeSuena.notas.slice(2, 4), t.sonido], ["", ["Lleva su sonido nada más cuando va solo y a dúo.", "El precio incluye su sonido. Alcanza para más de 300 personas."], "incluido"]);
  const nada = { solo: null, duo: null, trio: null, banda: null }, sinPortada = { costa: nada, mexico: nada, europa: nada };
  const deBar = VD_TARIFAS_DE(con({ quien: { ops: ["Bares y antros"] } })), deEmpresa = VD_TARIFAS_DE(con({ quien: { ops: ["Empresas y marcas"] } }));
  es("si no toca en fiestas, la portada queda sin precios y lo del bar va en notas", [deBar.precios, deBar.sonido, deBar.notas.some((x) => /^Una noche en un bar/.test(x)), deBar.notas.some((x) => /hora extra/i.test(x))], [sinPortada, "", true, false]);
  es("lo que cobra a una empresa va en notas, no en la portada", [deEmpresa.precios, deEmpresa.notas.includes("Un evento en la costa, solo $6,000, dúo $8,000 y banda $18,000."), deEmpresa.notas.includes("Empresa o marca, 25 % más.")], [sinPortada, true, true]);
  const noViaja = VD_TARIFAS_DE(con({ sonido: { ...R.sonido, donde: ["Fiestas en la costa", "Europa"] } }));
  es("si a otra parte de México no lleva sonido, no se promete", [noViaja.sonido, noViaja.notas.includes("No lleva su sonido a otra parte de México.")], ["", true]);
  const soloBares = VD_TARIFAS_DE(con({ sonido: { op: "Yo, y se cobra aparte", costo: "2000", donde: ["Bares, hoteles y casinos"] } }));
  es("si solo lo lleva a los bares, en una fiesta lo pone quien contrata", [soloBares.sonido, soloBares.notas.includes("El sonido lo pone quien contrata."), soloBares.notas.includes("Esa noche su sonido se cobra aparte, $2,000.")], ["cliente", true, true]);
  es("gratis, con lo que le cubren", [["El viaje", "El pago de mis músicos"], ["Nada"]].map((gratis) => VD_TARIFAS_DE(con({ clientes: { ...R.clientes, causa: "Gratis", gratis, gratis_musico: "800", gratis_cuantas: "2" } })).notas.find((x) => /^Causa/.test(x))), ["Causa social, gratis, y le cubren el viaje y el pago de sus músicos, $800 cada uno. Hasta 2 al año.", "Causa social, gratis, sin que le cubran nada. Hasta 2 al año."]);
  es("sin precios, null", [undefined, null, {}, { formatos: R.formatos, horas: R.horas }, { precio_costa: { solo: "depende" } }].map(VD_TARIFAS_DE), [null, null, null, null, null]);
  es("sin decir cuánto cuesta el viaje no hay precio que publicar", (({ precios }) => [precios.mexico, precios.europa, precios.costa.solo])(VD_TARIFAS_DE(con({ cuanto_viaje: {} }))), [nada, nada, 600000]);
  es("de donde no toca no pasa ningún precio, y lo dice", [SIN_EUROPA, tocaEn("En Europa"), SOLO_COSTA].map((r) => { const x = VD_TARIFAS_DE(con(r)); return [x.precios.mexico.solo, x.precios.europa.solo, x.notas.find((n) => /no toca en|Solo toca/.test(n)), x.notas.some((n) => /noche en Europa/.test(n))]; }), [[1100000, null, "Por ahora no toca en Europa.", false], [null, 84000, "Por ahora no toca en otras partes de México.", true], [null, null, "Solo toca en la costa.", false]]);
  es("la hora extra en Europa, si puso una cantidad en pesos", VD_TARIFAS_DE(con({ hora_extra: { op: "Otra cantidad", solo: "2500", europa: "El doble" } })).notas.find((n) => /^Hora extra/.test(n)), "Hora extra. En México, solo $2,500. En Europa, el doble.");
  es("cuánto cobra en otros países", ["Sí, al precio de Europa", "Sí, al precio de la costa", "Por ahora no"].map((paises) => VD_TARIFAS_DE(con({ temporada: { paises } })).notas.filter((n) => /otros países/.test(n))), [["En otros países cobra el precio de Europa, más el viaje."], ["En otros países cobra el precio de la costa, más el viaje."], []]);
  es("un formato que ya no ofrece no se cuela", VD_TARIFAS_DE(con({ formatos: { ops: ["Dúo"] } })).precios.costa, { solo: null, duo: 800000, trio: null, banda: null });
  es("horas escritas", ["2.5", "2,5", "2½", "2 y media", "2 horas y media", "3", "media", "muchas"].map((banda_otra) => VD_TARIFAS_DE(con({ horas: { banda: "Otra", banda_otra } })).formatos.banda.horas), [2.5, 2.5, 2.5, 2.5, 2.5, 3, 0.5, null]);
  const PRIVADO = /lunes a jueves|entradas|30 días|bajar|10 % menos$|Calle|6,400|1,500 a|comentario secreto/;
  es("los descuentos, lo que paga a sus músicos y los comentarios no salen en las notas", VD_TARIFAS_DE(con({ pago_bar: { paga: ["Solo una parte de las entradas"], parte: "70 %" }, espera: { ops: ["Todo después"], dias: "30 días" }, domicilio: { completo: "Calle 1" }, precio_costa: { ...R.precio_costa, comentario: "comentario secreto" } })).notas.filter((n) => PRIVADO.test(n)), []);
});

grupo("VD_DIAS_DE", () => {
  es("sin contestar", [undefined, null, {}, { ocupado: {} }, { ocupado: { filas: [] } }].map(VD_DIAS_DE), [[], [], [], [], []]);
  es("en orden y completos", VD_DIAS_DE({ ocupado: { filas: [
    { que: "Temporada en Europa", desde: "2027-05-03", hasta: "2027-07-20", ciudad: " Pollença ", lugar: "se ignora" },
    { que: "Tocada abierta al público", desde: "2027-02-18", hasta: "2027-02-20", lugar: "Musicon", ciudad: "Den Haag", hora: "20:30", enlace: "https://musicon.nl", antes: "2", despues: "1" },
    { que: "Tocada privada", desde: "2027-03-01", ciudad: "Huatulco", antes: "1", despues: "0", hora: "20:00" },
    { que: "Viaje o descanso", desde: "2027-04-10", hasta: "2027-04-01" }, { desde: "2027-08-01" }, { que: "Tocada privada" }, { que: "Tocada privada", desde: "2027-02-30" }] } }), [
    { desde: "2027-02-18", hasta: "2027-02-18", que: "publico", lugar: "Musicon", ciudad: "Den Haag", hora: "20:30", enlace: "https://musicon.nl", antes: 2, despues: 1 },
    { desde: "2027-03-01", hasta: "2027-03-01", que: "privado", lugar: "", ciudad: "Huatulco", hora: "", enlace: "", antes: 1, despues: 0 },
    { desde: "2027-04-01", hasta: "2027-04-10", que: "descanso", lugar: "", ciudad: "", hora: "", enlace: "", antes: 0, despues: 0 },
    { desde: "2027-05-03", hasta: "2027-07-20", que: "europa", lugar: "", ciudad: "Pollença", hora: "", enlace: "", antes: 0, despues: 0 },
    { desde: "2027-08-01", hasta: "2027-08-01", que: "privado", lugar: "", ciudad: "", hora: "", enlace: "", antes: 0, despues: 0 }]);
});

grupo("lo que le manda a Emi", () => {
  const pide = (r) => porMandar(r).map((x) => x[0].split(" ").slice(0, 3).join(" "));
  es("siempre", pide({}), ["De cinco a", "Un video en"]);
  es("la foto con toda la banda, solo si la ofrece", [["Solo", "Banda"], ["Solo"]].map((ops) => /banda/.test(porMandar({ formatos: { ops } })[0].join(" "))), [true, false]);
  es("constancia y lista técnica si las tiene", pide({ factura: { op: "Sí" }, tecnica: { ops: ["Ya tengo mi lista técnica y se la mando a Emi"] } }).slice(0, 2), ["Tu Constancia de", "Tu lista técnica"]);
  es("sin alta no pide constancia", pide({ factura: { op: "No estoy dado de alta" } }).length, 2);
});

grupo("cabe en el servidor", () => {
  // Todo lleno hasta el tope de cada cuadro y con acentos, que pesan doble.
  const LARGO = Number(/LARGO = (\d+)/.exec(readFileSync(join(RAIZ, "sitio/assets/js/cuestionario.js"), "utf8"))[1]), lleno = (n) => "ñ".repeat(n), todo = {}, comentario = lleno(400);
  for (const x of P) {
    const campos = Object.fromEntries((x.campos || []).map((c) => [c.id, c.tipo === "varias" ? c.opciones.map((o) => [].concat(o)[0]) : c.opciones ? [].concat(c.opciones[0])[0] : lleno(c.maximo || (c.tipo === "largo" ? LARGO : ["pesos", "euros", "numero", "horas"].includes(c.tipo) ? 20 : 120))]));
    todo[x.id] = x.tipo === "texto" ? lleno(LARGO) : x.tipo === "confirma" || x.tipo === "tabla" ? { ok: false, texto: lleno(LARGO), pregunta: x.pregunta, dato: x.dato || x.muestra(R), boton: "Cambiaría algo", cuando: new Date().toISOString(), comentario }
      : x.tipo === "filas" ? { ...campos, filas: Array.from({ length: 40 }, () => ({ que: "Tocada abierta al público", desde: "2027-02-18", hasta: "2027-02-18", lugar: lleno(80), ciudad: lleno(80), hora: "20:30", enlace: lleno(300), antes: "3", despues: "3" })), comentario } : { comentario, ops: x.opciones, op: x.opciones?.[0], ...campos };
  }
  const peso = Buffer.byteLength(JSON.stringify(todo)), tope = Number(/MAXIMO = (\d+) \* 1024/.exec(readFileSync(join(RAIZ, "functions/api/cuestionario.js"), "utf8"))[1]);
  es(`con todo lleno pesa ${Math.round(peso / 1024)} KB de ${tope}`, peso < (tope - 4) * 1024);
});

console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
