/*
 * Prueba de las preguntas de Vicente, sin red ni navegador: node pruebas/preguntas.mjs
 *
 * Qué pregunta aplica, qué falta, los precios calculados y lo que leen otros: VD_ENPALABRAS (el panel),
 * VD_TARIFAS_DE (precios) y VD_DIAS_DE (días ocupados). El recorrido en pantalla está en navegador.js.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const RAIZ = dirname(import.meta.dirname);
const ventana = {};
new Function("window", readFileSync(join(RAIZ, "sitio/assets/js/preguntas.js"), "utf8"))(ventana);
const { VD_PREGUNTAS: P, VD_ENPALABRAS, VD_TARIFAS_DE, VD_DIAS_DE, VD_REGLAS } = ventana;
const { aplica, camposDe, leFalta, dudas, tabla, porMandar, cantidad, dinero, unir } = VD_REGLAS;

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

const FIJO = "Un precio fijo, ya con el viaje";
/* Todo lo de precios, contestado. */
const R = {
  formatos: { ops: ["Solo", "Dúo", "Banda"], cuantos: "5" },
  horas: { solo: "2 horas", duo: "1 hora y media", trio: "4 horas", banda: "Otra", banda_otra: "2.5" },
  sonido: { op: "Yo, y ya va en mi precio", personas: "80" },
  zona_costa: { ops: ["Mazunte, San Agustinillo y Zipolite", "Huatulco"] },
  precio_costa: { solo: "6,000", duo: "$8 000", trio: "1", banda: "Que me pregunten" },
  hora_extra: { op: "La mitad más" },
  precio_mexico: { op: FIJO, solo: "9 mil", duo: "14.000", banda: "Que me pregunten" },
  precio_europa: { op: FIJO, solo: "600", duo: "950", banda: "2500" },
  fechas_altas: { ops: ["Semana Santa", "31 de diciembre y 1 de enero"], cuanto: "Otro", otro: "30 %" },
  clientes: { hotel: "Igual", bar: "Igual", casino: "Depende", empresa: "Más", empresa_mas: "El doble", festival: "Más", festival_mas: "Otro", festival_otro: "35", gobierno: "No", causa: "Menos", causa_menos: "20 %" },
};
const con = (cambios) => ({ ...R, ...cambios });

grupo("las preguntas", () => {
  es("son 39, en nueve partes seguidas", [P.length, P.map((x) => x.parte).filter((x, i, t) => x !== t[i - 1])], [39, ["Tú", "Cómo tocas", "Tus precios", "Con quién tocas", "El trato", "Tu música", "Agenda y viajes", "Papeles y contacto", "Tu página"]]);
  es("sin nombres repetidos", new Set(P.map((x) => x.id)).size, 39);
  es("sin contestar nada, 33", suyas({}).length, 33);
  es("las condicionales", P.filter((x) => x.si).map((x) => x.id), ["noches", "festival", "derechos", "papeles_europa", "factura_europa", "papeles_empresa"]);
  es("las que se pueden saltar", P.filter((x) => !x.obligatoria).map((x) => x.id), ["noches", "festival", "no_hago", "intereses", "derechos", "factura_europa", "papeles_empresa", "suplente", "presumir", "algo_mas"]);
  es("las que dicen «Privado»", P.filter((x) => x.reservada).map((x) => x.id), ["rebaja", "derechos", "papeles_europa", "factura_europa", "papeles_empresa", "suplente"]);
  es("el domicilio se publica, y se dice al preguntarlo", P.filter((x) => x.id === "domicilio").map((x) => [Boolean(x.reservada), /sale en tu página/.test(x.ayuda)]), [[false, true]]);
  // Todo lo que se lee en pantalla.
  const leidos = [];
  const junta = (v, k) => { if (typeof v === "string") { if (!["id", "tipo", "autocompletar", "une"].includes(k) && !v.startsWith("/")) leidos.push(v); } else if (Array.isArray(v)) v.forEach((x) => junta(x, k)); else if (v && typeof v === "object") Object.entries(v).forEach(([c, x]) => junta(x, c)); };
  junta(P); P.forEach((x) => { junta(typeof x.ayuda === "function" ? x.ayuda(R) : ""); junta(x.muestra?.(R)); }); junta(porMandar(R)); junta(VD_TARIFAS_DE(R).notas);
  es("se revisa bastante texto", leidos.length > 300);
  es("sin dos puntos, punto y coma ni admiraciones", leidos.filter((t) => /[:;¡!]/.test(t)), []);
  es("los títulos caben en tres renglones de celular", P.filter((x) => x.pregunta.length > 68).map((x) => x.id), []);
});

grupo("cantidades y texto", () => {
  es("como la escriba", ["6000", "6,000", "6.000", "$6 000", "6000 pesos", "6 mil", "6.5 mil", "6 mil 500", "€950", "1,250.50", "1.250.000"].map(cantidad), [6000, 6000, 6000, 6000, 6000, 6000, 6500, 6500, 950, 1250.5, 1250000]);
  es("lo que no es una cantidad", ["", "depende", "Que me pregunten", "6 o 7 mil", "-5", null, undefined, 6000].map(cantidad), [null, null, null, null, null, null, null, null]);
  es("dinero", [dinero(6000), dinero(950, "eur"), dinero(1250.5)], ["$6,000", "€950", "$1,250.50"]);
  es("listas", [unir([]), unir(["a"]), unir(["a", "b", "c"]), unir(["español", "inglés"])], ["", "a", "a, b y c", "español e inglés"]);
});

grupo("qué aplica", () => {
  es("noches fijas si toca en hotel, bar o casino", [["hotel", "Igual"], ["bar", "Más"], ["casino", "Depende"], ["bar", "No"], ["empresa", "Igual"]].map(([c, v]) => aplica(p("noches"), { clientes: { [c]: v } })), [true, true, true, false, false]);
  es("festival", ["Igual", "No"].map((v) => aplica(p("festival"), { clientes: { festival: v } })), [true, false]);
  es("lo de Europa, menos si no toca allá", [undefined, "Por ahora no toco en Europa", "Que me pregunten cada vez"].map((op) => ["papeles_europa", "factura_europa"].map((id) => aplica(p(id), { precio_europa: { op } }))), [[false, false], [false, false], [true, true]]);
  es("de quién son sus canciones, si quiere cine o disquera", [["Solo tocar en vivo"], ["Escribir canciones por encargo"], ["Poner mis canciones en cine, series o anuncios"], ["Firmar con una disquera o distribuidora"]].map((ops) => aplica(p("derechos"), { intereses: { ops } })), [false, false, true, true]);
  es("papeles para empresas", [aplica(p("papeles_empresa"), { clientes: { gobierno: "Igual" } }), aplica(p("papeles_empresa"), { clientes: { bar: "Igual", causa: "Igual", gobierno: "No" } })], [true, false]);
  const campos = (id, r) => camposDe(p(id), r, r[id]).map((c) => c.id);
  es("precio solo de los formatos que ofrece", campos("precio_costa", R), ["solo", "duo", "banda"]);
  es("antes de decir cuáles, los cuatro", campos("precio_costa", {}), ["solo", "duo", "trio", "banda"]);
  es("precio en Europa solo si es fijo", [campos("precio_europa", R), campos("precio_europa", con({ precio_europa: { op: "Que me pregunten cada vez" } }))], [["solo", "duo", "banda"], []]);
  es("todo de corrido no tiene descanso", campos("reparto", { reparto: { seguido: "Todo de corrido" } }), ["seguido", "llegada"]);
  es("otro porcentaje", campos("clientes", { clientes: { empresa: "Más", empresa_mas: "Otro" } }).filter((x) => x.startsWith("empresa")), ["empresa", "empresa_mas", "empresa_otro"]);
  es("lo que dejó de aplicar no se lee ni falta", [dice("papeles_europa", { precio_europa: { op: "Por ahora no toco en Europa" }, papeles_europa: { op: "Prefiero hablarlo" } }), falta("papeles_europa", {})], ["", ""]);
  es("ni un precio de lo que ya no ofrece", dice("precio_costa", R), "Solo, $6,000\nDúo, $8,000\nBanda, que me pregunten");
});

grupo("qué falta", () => {
  es("nada contestado", falta("formatos", {}), "Sin contestar");
  es("cuántos son en la banda", [falta("formatos", { formatos: { ops: ["Banda"] } }), falta("formatos", { formatos: { ops: ["Solo"] } })], ["Falta decir cuántos son en la banda.", ""]);
  es("un formato sin horas", falta("horas", { formatos: { ops: ["Solo", "Trío"] }, horas: { solo: "2 horas" } }), "Falta Trío.");
  es("«Otra» sin decir cuál", falta("horas", { formatos: { ops: ["Solo"] }, horas: { solo: "Otra" } }), "Falta decir cuántas horas en solo.");
  es("precio completo con «Que me pregunten»", falta("precio_costa", R), "");
  es("si agrega un formato, su precio falta", falta("precio_costa", con({ formatos: { ops: ["Solo", "Trío"] }, precio_costa: { solo: "6000" } })), "Falta Trío.");
  es("porcentaje de quien paga más", falta("clientes", { clientes: { hotel: "Más", bar: "No", casino: "No", empresa: "No", festival: "No", gobierno: "No", causa: "No" } }), "Falta decir cuánto más en hotel o restaurante.");
  es("ninguna fecha alta está completa", falta("fechas_altas", { fechas_altas: { ops: ["Ninguna"] } }), "");
  es("dijo que cambiaría algo y no dijo qué", [falta("trato", { trato: { ok: false } }), falta("trato", { trato: { ok: false, texto: "El anticipo" } }), falta("trato", { trato: { ok: true, dato: [] } })], ["Falta decir qué cambiamos.", "", ""]);
  es("sin días ocupados también es respuesta", [falta("ocupado", {}), falta("ocupado", { ocupado: { filas: [] } }), falta("ocupado", { ocupado: { filas: [{ que: "Tocada privada" }] } })], ["Sin contestar", "", "Falta completar una fecha."]);
  es("las que se pueden saltar no faltan", falta("suplente", {}), "");
  es("contacto a medias", falta("contacto", { contacto: { whatsapp: "+52 954 125 7547", idiomas: ["Otro"] } }), "Falta el correo y decir qué otro idioma.");
});

grupo("dudas que se preguntan una vez", () => {
  es("un cero de menos y uno de más", [duda("precio_costa", { solo: "600" }), duda("precio_costa", { solo: "600000" }), duda("precio_europa", { op: FIJO, solo: "60" })], [["solo"], ["solo"], ["solo"]]);
  es("cómo se dice", dudas(p("precio_costa"), { precio_costa: { solo: "600" } })[0].texto, "¿Son $600? Revisa que no falte un cero. Si está bien, sigue.");
  es("un formato chico más caro que uno grande", duda("precio_costa", { solo: "6000", duo: "80000", trio: "12000" }), ["duo"]);
  es("uno grande carísimo junto al chico", duda("precio_costa", { solo: "6000", banda: "180000" }), ["banda"]);
  es("precios normales no se preguntan", duda("precio_costa", { solo: "6000", duo: "8000", trio: "12000", banda: "18000" }), []);
  es("México contra la costa", [duda("precio_mexico", { op: FIJO, solo: "90000" }, R), duda("precio_mexico", { op: FIJO, solo: "9000" }, R)], [["solo"], []]);
  es("hora extra más cara que toda la fiesta", [duda("hora_extra", { op: "Otra cantidad", solo: "7000" }, R), duda("hora_extra", { op: "Otra cantidad", solo: "3000" }, R)], [["solo"], []]);
  es("letras donde va una cantidad", duda("precio_costa", { solo: "depende", duo: "Que me pregunten" }), ["solo"]);
  es("correo, teléfono y código postal", [duda("contacto", { correo: "vicente@", whatsapp: "954 125" }), duda("contacto", { correo: "vicente@ejemplo.mx", whatsapp: "+52 954 125 7547" }), duda("domicilio", { completo: "Calle 1" }), duda("domicilio", { completo: "Calle 1, Centro, 71980" })].map((x) => x.sort()), [["correo", "whatsapp"], [], ["completo"], []]);
  es("fechas", duda("ocupado", { filas: [{}, { que: "Tocada privada" }, { que: "Temporada en Europa", desde: "2027-07-20", hasta: "2027-05-03" }, { que: "Tocada privada", desde: "2027-02-30" }, { que: "Viaje o descanso", desde: "2027-05-03" }] }), ["que-0", "desde-1", "hasta-2", "desde-3"]);
  es("sin contestar no hay dudas", P.flatMap((x) => dudas(x, {})), []);
});

grupo("tabla de precios", () => {
  const g = (r, ir) => tabla(r).find((x) => (ir ? x.ir === ir : !x.ir))?.filas;
  es("hora extra, a la decena de arriba", [g(R, "hora_extra"), g(con({ hora_extra: { op: "Lo mismo que cada hora normal" } }), "hora_extra")], [["La mitad más", ["Solo", "$4,500"], ["Dúo", "$8,000"]], ["Lo mismo que cada hora normal", ["Solo", "$3,000"], ["Dúo", "$5,340"]]]);
  es("hora extra con su cantidad", g(con({ hora_extra: { op: "Otra cantidad", solo: "2500", duo: "3,000", banda: "7000" } }), "hora_extra"), [["Solo", "$2,500"], ["Dúo", "$3,000"], ["Banda", "$7,000"]]);
  es("la costa", g(R, "precio_costa"), [["Solo", "$6,000"], ["Dúo", "$8,000"], ["Banda", "Que te pregunten"]]);
  es("Europa en euros", g(R, "precio_europa")[1], ["Dúo", "€950"]);
  es("Europa como la costa", g(con({ precio_europa: { op: "Lo mismo que cobro en la costa, más el viaje" } }), "precio_europa"), ["Lo de la costa, en euros, más el viaje"]);
  es("con quién", g(R, "clientes").map((x) => x[1]), ["Lo mismo", "Lo mismo", "Según el caso", "El doble", "35 % más", "No tocas ahí", "20 % menos"]);
  es("el ejemplo junta quién y cuándo", g(R), [["Empresa o marca, dúo, 31 de diciembre y 1 de enero", "$20,800"]]);
  es("sin fechas altas no hay ejemplo", g(con({ fechas_altas: { ops: ["Ninguna"] } })) === undefined);
  es("lo que falta se nota", g({}, "precio_costa"), [["Solo", "Falta contestar"], ["Dúo", "Falta contestar"], ["Trío", "Falta contestar"], ["Banda", "Falta contestar"]]);
  // Si acepta la tabla y luego cambia un precio, ese sí ya no vale.
  const si = { ok: true, boton: "Sí, están bien", dato: p("tabla").muestra(R), cuando: "2027-01-05T03:00:00.000Z" };
  es("aceptada", [falta("tabla", con({ tabla: si })), dice("tabla", con({ tabla: si }))], ["", "Sí, están bien, el 4 de enero de 2027."]);
  const otra = con({ tabla: si, precio_costa: { ...R.precio_costa, solo: "7000" } });
  es("cambió después", [falta("tabla", otra), dice("tabla", otra)], ["Algo cambió después de que dijiste que sí. Revísalo otra vez.", "Sí, están bien, el 4 de enero de 2027.\nDespués cambió algo y falta que lo vuelva a revisar."]);
});

grupo("en palabras", () => {
  es("vacío si no contestó", P.map((x) => VD_ENPALABRAS(x, undefined, {}) + VD_ENPALABRAS(x, null) + VD_ENPALABRAS(x, {}, {})).join(""), "");
  es("horas", dice("horas", R), "Solo, 2 horas\nDúo, 1 hora y media\nBanda, 2 horas y media");
  es("cuántos son en la banda solo si la ofrece", [dice("formatos", R), dice("formatos", { formatos: { ops: ["Solo"], cuantos: "5" } })], ["Solo, dúo, banda\n¿Cuántos son en la banda, contándote? 5", "Solo"]);
  es("opciones con coma, una por renglón", dice("zona_costa", R), "Mazunte, San Agustinillo y Zipolite\nHuatulco");
  es("clientes", dice("clientes", R), "Hotel o restaurante, lo mismo\nBar o antro, lo mismo\nCasino, según el caso\nEmpresa o marca, el doble\nFestival o foro, 35 % más\nGobierno o ayuntamiento, no toco ahí\nCausa social, 20 % menos");
  es("trato", [{ ok: true, boton: "Sí, de acuerdo", cuando: "2026-12-29T18:00:00.000Z" }, { ok: true }, { ok: false, texto: "La mitad me parece mucho" }, { ok: false }].map((trato) => dice("trato", { trato })), ["Sí, de acuerdo, el 29 de diciembre de 2026.", "Sí.", "Hay que cambiar algo. La mitad me parece mucho", "Hay que cambiar algo. Falta decir qué."]);
  es("días", dice("ocupado", { ocupado: { filas: [{ que: "Tocada abierta al público", desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag" }, { que: "Temporada en Europa", desde: "2026-12-20", hasta: "2027-01-04", ciudad: "Pollença" }, { que: "Viaje o descanso", desde: "2027-03-10", hasta: "2027-03-25", ciudad: "no se dice" }], semana: ["Lunes", "Martes"] } }),
    "18 de febrero de 2027, tocada abierta al público, Musicon, Den Haag\nDel 20 de diciembre de 2026 al 4 de enero de 2027, temporada en Europa, Pollença\nDel 10 al 25 de marzo de 2027, viaje o descanso\n¿Hay días de la semana en que no tocas? Lunes y martes");
  es("ningún día", dice("ocupado", { ocupado: { filas: [] } }), "Ningún día ocupado.");
  es("contacto", dice("contacto", { contacto: { whatsapp: "+52 954 125 7547", idiomas: ["Español", "Otro"], otro: "Alemán" } }), "WhatsApp +52 954 125 7547\n¿En qué idiomas contestas? Español y alemán");
  es("un campo sin su opción no dice nada", [dice("sonido", { sonido: { costo: "1500" } }), dice("no_hago", { no_hago: { tope: "2 de la mañana" } })], ["", "¿Hasta qué hora tocas, a más tardar? 2 de la mañana"]);
  es("lo que se le mostró es una lista, como la lee el panel", P.filter((x) => x.dato && !Array.isArray(x.dato)).length, 0);
  es("el sonido va en la lista de quien contrata solo si lo pone él", [p("trato_lugar").muestra(R).length, p("trato_lugar").muestra({ sonido: { op: "Quien me contrata" }, tecnica: { ops: ["Micrófono para voz", "Luces"] } })[4]], [4, "El sonido, con micrófono para voz y luces."]);
  es("respuestas con otra forma no rompen nada", P.map((x) => ["texto", 5, [], { ops: "Solo" }, { filas: "x" }, { ok: true, cuando: "ayer" }].map((v) => typeof VD_ENPALABRAS(x, v, { [x.id]: v })).every((t) => t === "string")).every(Boolean));
});

grupo("VD_TARIFAS_DE", () => {
  const t = VD_TARIFAS_DE(R);
  es("formatos", t.formatos, { solo: { horas: 2, musicos: 1 }, duo: { horas: 1.5, musicos: 2 }, trio: null, banda: { horas: 2.5, musicos: 5 } });
  es("precios en centavos", t.precios, { costa: { solo: 600000, duo: 800000, trio: null, banda: null }, mexico: { solo: 900000, duo: 1400000, trio: null, banda: null }, europa: { solo: 60000, duo: 95000, trio: null, banda: 250000 } });
  es("notas", t.notas, [
    "El precio de la costa también vale en Mazunte, San Agustinillo y Zipolite, Huatulco.", "El precio incluye su sonido. Alcanza para 80 personas.",
    "Banda en la costa, que le pregunten.", "Banda en otra parte de México, que le pregunten.",
    "Hora extra, la mitad más. En la costa, solo $4,500 y dúo $8,000.", "Cobra 30 % más en Semana Santa, 31 de diciembre y 1 de enero.",
    "Al mismo precio que una fiesta, hotel o restaurante, bar o antro.", "Casino, según el caso.", "Empresa o marca, el doble.", "Festival o foro, 35 % más.", "Gobierno o ayuntamiento, no toca ahí.", "Causa social, 20 % menos."]);
  es("sin precios, null", [undefined, null, {}, { formatos: R.formatos, horas: R.horas }, { precio_costa: { solo: "Que me pregunten" } }, { precio_costa: { solo: "depende" } }].map(VD_TARIFAS_DE), [null, null, null, null, null, null]);
  const igual = VD_TARIFAS_DE(con({ precio_europa: { op: "Lo mismo que cobro en la costa, más el viaje", solo: "600" }, precio_mexico: { op: "Mi precio de la costa más lo que cueste el viaje", solo: "9000" } }));
  es("lo de la costa más el viaje no es precio fijo", [igual.precios.europa, igual.precios.mexico, igual.notas.filter((n) => /viaje/.test(n))], [{ solo: null, duo: null, trio: null, banda: null }, { solo: null, duo: null, trio: null, banda: null }, ["En otra parte de México cobra lo de la costa más el viaje.", "En Europa cobra lo de la costa más el viaje."]]);
  es("no toca en Europa", VD_TARIFAS_DE(con({ precio_europa: { op: "Por ahora no toco en Europa", solo: "600" } })).notas.includes("Por ahora no toca en Europa."));
  es("solo una zona basta", VD_TARIFAS_DE({ precio_europa: { op: FIJO, duo: "950" } }), { formatos: { solo: null, duo: { horas: null, musicos: 2 }, trio: null, banda: null }, precios: { costa: { solo: null, duo: null, trio: null, banda: null }, mexico: { solo: null, duo: null, trio: null, banda: null }, europa: { solo: null, duo: 95000, trio: null, banda: null } }, notas: [], sonido: "" });
  es("un formato que ya no ofrece no se cuela", VD_TARIFAS_DE(con({ formatos: { ops: ["Dúo"] } })).precios.costa, { solo: null, duo: 800000, trio: null, banda: null });
  es("horas escritas", ["2.5", "2,5", "2½", "2 y media", "2 horas y media", "3", "media", "muchas"].map((banda_otra) => VD_TARIFAS_DE(con({ horas: { banda: "Otra", banda_otra } })).formatos.banda.horas), [2.5, 2.5, 2.5, 2.5, 2.5, 3, 0.5, null]);
  const notas = VD_TARIFAS_DE(con({ noches: { op: "Solo por temporada", formato: "Solo", horas: "3 horas", precio: "3000" }, festival: { minutos: "45 minutos", pesos: "20000", euros: "Que me pregunten" } })).notas.slice(-2);
  es("noches fijas y festival", notas, ["Noches fijas, solo por temporada, solo, 3 horas, $3,000 por noche.", "En un festival, 45 minutos, desde $20,000."]);
  es("la rebaja y lo privado no salen en las notas", VD_TARIFAS_DE(con({ rebaja: { op: "Hasta 20 % menos" }, domicilio: { completo: "Calle 1" } })).notas.some((n) => /rebaja|Hasta 20|Calle/.test(n)), false);
});

grupo("VD_DIAS_DE", () => {
  es("sin contestar", [undefined, null, {}, { ocupado: {} }, { ocupado: { filas: [] } }].map(VD_DIAS_DE), [[], [], [], [], []]);
  es("en orden y completos", VD_DIAS_DE({ ocupado: { filas: [
    { que: "Temporada en Europa", desde: "2027-05-03", hasta: "2027-07-20", ciudad: " Pollença ", lugar: "se ignora" },
    { que: "Tocada abierta al público", desde: "2027-02-18", hasta: "2027-02-20", lugar: "Musicon", ciudad: "Den Haag" },
    { que: "Tocada privada", desde: "2027-03-01", ciudad: "Huatulco" },
    { que: "Viaje o descanso", desde: "2027-04-10", hasta: "2027-04-01" }, { desde: "2027-08-01" }, { que: "Tocada privada" }, { que: "Tocada privada", desde: "2027-02-30" }] } }), [
    { desde: "2027-02-18", hasta: "2027-02-18", que: "publico", lugar: "Musicon", ciudad: "Den Haag" },
    { desde: "2027-03-01", hasta: "2027-03-01", que: "privado", lugar: "", ciudad: "Huatulco" },
    { desde: "2027-04-01", hasta: "2027-04-10", que: "descanso", lugar: "", ciudad: "" },
    { desde: "2027-05-03", hasta: "2027-07-20", que: "europa", lugar: "", ciudad: "Pollença" },
    { desde: "2027-08-01", hasta: "2027-08-01", que: "privado", lugar: "", ciudad: "" }]);
});

grupo("lo que se manda por WhatsApp", () => {
  const pide = (r) => porMandar(r).map((x) => x[0].split(" ").slice(0, 3).join(" "));
  es("siempre", pide({}), ["Las canciones de", "De cinco a", "Un video en"]);
  es("constancia y lista técnica si las tiene", pide({ factura: { op: "Sí" }, tecnica: { ops: ["Ya tengo mi lista técnica y la mando por WhatsApp"] } }).slice(0, 2), ["Tu Constancia de", "Tu lista técnica"]);
  es("sin alta no pide constancia", pide({ factura: { op: "No estoy dado de alta" } }).length, 3);
});

grupo("cabe en el servidor", () => {
  // Todo lleno hasta el tope de cada cuadro y con acentos, que pesan doble.
  const LARGO = Number(/LARGO = (\d+)/.exec(readFileSync(join(RAIZ, "sitio/assets/js/cuestionario.js"), "utf8"))[1]), lleno = (n) => "ñ".repeat(n), todo = {};
  for (const x of P) {
    const campos = Object.fromEntries((x.campos || []).map((c) => [c.id, c.tipo === "varias" ? c.opciones.map((o) => [].concat(o)[0]) : c.opciones ? [].concat(c.opciones[0])[0] : lleno(c.maximo || (c.tipo === "largo" ? LARGO : ["pesos", "euros", "numero", "horas"].includes(c.tipo) ? 20 : 120))]));
    todo[x.id] = x.tipo === "texto" ? lleno(LARGO) : x.tipo === "confirma" || x.tipo === "tabla" ? { ok: false, texto: lleno(LARGO), pregunta: x.pregunta, dato: x.dato || x.muestra(R), boton: "Cambiaría algo", cuando: new Date().toISOString() }
      : x.tipo === "filas" ? { ...campos, filas: Array.from({ length: 40 }, () => ({ que: "Tocada abierta al público", desde: "2027-02-18", hasta: "2027-02-18", lugar: lleno(80), ciudad: lleno(80) })) } : { ops: x.opciones, op: x.opciones?.[0], ...campos };
  }
  const peso = Buffer.byteLength(JSON.stringify(todo));
  es(`con todo lleno pesa ${Math.round(peso / 1024)} KB de 60`, peso < 58 * 1024);
});

console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
