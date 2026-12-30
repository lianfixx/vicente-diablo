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
  quien: { ops: ["Personas para su fiesta", "Bares y antros", "Hoteles y restaurantes", "Casinos", "Festivales y foros", "Empresas y marcas", "Causas sociales"] },
  formatos: { ops: ["Solo", "Dúo", "Banda"], solo_lleva: "voz y guitarra", duo_lleva: "voz, guitarra y cajón", banda_lleva: "voz, guitarra, bajo, batería y teclado", cuantos: "5" },
  horas: { solo: "2 horas", duo: "1 hora y media", trio: "4 horas", banda: "Otra", banda_otra: "2.5" },
  sonido: { op: "Yo, y ya va en mi precio", personas: "80" },
  zona_costa: { ops: ["Mazunte, San Agustinillo y Zipolite", "Huatulco"] },
  precio_costa: { solo: "6,000", duo: "$8 000", trio: "1", banda: "Que me pregunten" },
  hora_extra: { op: "La mitad más" },
  precio_mexico: { op: FIJO, solo: "9 mil", duo: "14.000", banda: "Que me pregunten" },
  precio_europa: { op: FIJO, solo: "600", duo: "950", banda: "2500" },
  fechas_altas: { ops: ["Semana Santa", "31 de diciembre y 1 de enero"], cuanto: "Otro", otro: "30 %" },
  noche: { horas: "3 horas", sonido: "El lugar", pides: ["Cena", "Bebidas"] },
  precio_noche: { solo: "3,000", duo: "4500", banda: "Que me pregunten", hotel: "Igual", casino: "Más", casino_mas: "25 %", mexico: "Lo mismo más el viaje", euros: "350" },
  noches: { op: "Solo por temporada", semana: "3", tiempo: "Tres meses", baja: "10 %", cubre: "La repongo" },
  festival: { con: "Banda", minutos: "45 minutos", pesos: "20000", euros: "Que me pregunten" },
  clientes: { empresa: "Más", empresa_mas: "El doble", causa: "Menos", causa_menos: "Otro", causa_otro: "35", redes: "5000", campana: "Que me pregunten" },
};
const con = (cambios) => ({ ...R, ...cambios });

grupo("las preguntas", () => {
  es("son 46, en doce partes seguidas", [P.length, P.map((x) => x.parte).filter((x, i, t) => x !== t[i - 1])], [46, ["Tú", "Cómo tocas", "Con quién y dónde", "Fiestas y eventos", "Bares, hoteles y casinos", "Festivales y foros", "Empresas y gobierno", "Tus reglas", "Agenda y viajes", "El trato", "Papeles y avisos", "Tu página y tu música"]]);
  es("sin nombres repetidos", new Set(P.map((x) => x.id)).size, 46);
  es("ninguna pregunta repite el título de otra", new Set(P.map((x) => x.pregunta)).size, 46);
  es("las que usa el panel siguen ahí", ["trato", "trato_cancelas", "tabla", "permiso", "domicilio", "ocupado", "sin_preguntar"].every((id) => p(id)));
  es("las condicionales", P.filter((x) => x.si).map((x) => x.id), ["horas", "sonido", "precio_costa", "cortas", "hora_extra", "precio_mexico", "precio_europa", "noche", "precio_noche", "noches", "pago_noche", "festival", "festival_pide", "clientes", "espera", "europa", "derechos"]);
  es("las que se pueden saltar", P.filter((x) => !x.obligatoria).map((x) => x.id), ["presumir", "intereses", "algo_mas"]);
  es("las que dicen «Privado»", P.filter((x) => x.reservada).map((x) => x.id), ["precio_noche", "pago_noche", "festival", "clientes", "rebaja", "espera", "sin_preguntar", "europa", "contacto", "derechos"]);
  es("el domicilio se publica, y se dice al preguntarlo", P.filter((x) => x.id === "domicilio").map((x) => [Boolean(x.reservada), /a la vista de cualquiera en tu página y sale en cada cotización/.test(x.ayuda)]), [[false, true]]);
  es("su teléfono y su correo no se publican", /no se publica/.test(p("contacto").ayuda) && !p("contacto").puesto);
  es("ningún teléfono escrito en las preguntas, que cualquiera puede leer", /\+?\d[\d\s]{9,}\d/.test(JSON.stringify(P)), false);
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
  const con_ = (...ops) => ({ quien: { ops } }), de = (parte, r) => P.filter((x) => x.parte === parte && aplica(x, r)).length;
  es("quien solo hace fiestas contesta 36", suyas({ ...con_("Personas para su fiesta"), precio_europa: { op: "Por ahora no toco en Europa" } }).length, 36);
  es("y no ve nada de bares, festivales ni empresas", ["Bares, hoteles y casinos", "Festivales y foros", "Empresas y gobierno"].map((x) => de(x, con_("Personas para su fiesta"))), [0, 0, 0]);
  es("quien solo toca en bares no ve lo de fiestas", [de("Fiestas y eventos", con_("Bares y antros")), de("Bares, hoteles y casinos", con_("Bares y antros")), aplica(p("espera"), con_("Bares y antros"))], [0, 4, false]);
  es("quien contrata como empresa se compara con una fiesta, así que sus precios se preguntan", ["Empresas y marcas", "Gobiernos y ayuntamientos", "Causas sociales"].map((x) => suyas(con_(x)).filter((id) => ["horas", "sonido", "precio_costa", "cortas", "hora_extra", "precio_mexico", "precio_europa"].includes(id)).length), [6, 6, 6]);
  es("hotel y casino, sin lo del pago de un bar", ["Hoteles y restaurantes", "Casinos"].map((x) => suyas(con_(x)).filter((id) => /noche/.test(id))), [["noche", "precio_noche", "noches"], ["noche", "precio_noche", "noches"]]);
  es("festival", ["Festivales y foros", "Bares y antros"].map((x) => suyas(con_(x)).filter((id) => /festival/.test(id)).length), [2, 0]);
  es("empresa, gobierno y causa", ["Empresas y marcas", "Gobiernos y ayuntamientos", "Causas sociales", "Casinos"].map((x) => [aplica(p("clientes"), con_(x)), aplica(p("espera"), con_(x))]), [[true, true], [true, true], [true, false], [false, true]]);
  es("mientras no diga quién, se le pregunta de todos", P.filter((x) => !aplica(x, {})).map((x) => x.id), ["europa", "derechos"]);
  es("lo de Europa, menos si no toca allá", [undefined, "Por ahora no toco en Europa", "Que me pregunten cada vez"].map((op) => aplica(p("europa"), { precio_europa: { op } })), [false, false, true]);
  es("sin fiestas no se sabe si toca en Europa, así que se pregunta", aplica(p("europa"), con_("Festivales y foros")));
  es("de quién son sus canciones, si le interesa grabar, cine o disquera", [["Solo tocar en vivo"], ["Escribir canciones por encargo"], ["Cantar o tocar en la grabación de otro artista"], ["Poner mis canciones en cine, series o anuncios"], ["Firmar con una disquera o distribuidora"]].map((ops) => aplica(p("derechos"), { intereses: { ops } })), [false, false, true, true, true]);
  const campos = (id, r) => camposDe(p(id), r, r[id]).map((c) => c.id);
  es("precio solo de los formatos que ofrece", campos("precio_costa", R), ["solo", "duo", "banda"]);
  es("antes de decir cuáles, los cuatro", campos("precio_costa", {}), ["solo", "duo", "trio", "banda"]);
  es("precio en Europa solo si es fijo", [campos("precio_europa", R), campos("precio_europa", con({ precio_europa: { op: "Que me pregunten cada vez" } }))], [["solo", "duo", "banda", "sonido"], ["sonido"]]);
  es("todo de corrido no tiene descanso", campos("reparto", { reparto: { seguido: "Todo de corrido" } }), ["desde", "tope", "seguido", "llegada"]);
  es("en cada formato que marca dice qué tocan", campos("formatos", { formatos: { ops: ["Solo", "Banda"] } }), ["solo_lleva", "banda_lleva", "cuantos"]);
  es("el hotel y el casino se comparan con el bar, y sin bar el casino con el hotel", [campos("precio_noche", { ...R, precio_noche: {} }), campos("precio_noche", { formatos: { ops: ["Solo"] }, ...con_("Hoteles y restaurantes", "Casinos") }), campos("precio_noche", { formatos: { ops: ["Solo"] }, ...con_("Casinos") })], [["solo", "duo", "banda", "hotel", "casino", "mexico", "euros"], ["solo", "casino", "mexico", "euros"], ["solo", "mexico", "euros"]]);
  es("serenatas, sin banda y solo si las hace", [campos("cortas", con({ cortas: { ops: ["Serenata"] } })), campos("cortas", con({ cortas: { ops: ["Ceremonia de boda o misa"] } })).at(-1), campos("cortas", con({ cortas: { ops: ["No hago visitas cortas"] } }))], [["dura", "solo", "duo", "fuera", "conexion"], "ceremonia", []]);
  es("los lugares de la costa que no marcó", [campos("zona_costa", R), campos("zona_costa", { zona_costa: { ops: ["Solo Puerto Escondido"] } }), campos("zona_costa", { zona_costa: { ops: p("zona_costa").opciones.slice(1) } })], [["resto"], ["resto"], []]);
  es("una parte de las entradas", [campos("pago_noche", { pago_noche: { ops: ["Una cantidad fija"] } }), campos("pago_noche", { pago_noche: { ops: ["Una cantidad fija", "Solo una parte de las entradas"] } })], [["cuando"], ["parte", "minimo", "cuando"]]);
  es("lo que cuesta su sonido no se pregunta dos veces", [campos("noche", { quien: R.quien, noche: { sonido: "Yo, y se cobra aparte" } }), campos("noche", { quien: R.quien, sonido: { op: "Yo, y se cobra aparte" }, noche: { sonido: "Yo, y se cobra aparte" } })].map((l) => l.includes("costo")), [true, false]);
  es("si es gratis, qué le cubren", [{ causa: "Gratis" }, { causa: "Menos" }].map((clientes) => campos("clientes", { ...R, clientes }).includes("gratis")), [true, false]);
  es("si lleva sonido, se pregunta si también a otra parte de México", [R, con({ sonido: { op: "Quien me contrata" } })].map((r) => campos("precio_mexico", r).includes("sonido")), [true, false]);
  const fecha = { ops: ["10 de mayo"] };
  es("en qué cobra más las fechas altas, solo si hace más de una cosa", [con({ fechas_altas: fecha }), { ...con_("Personas para su fiesta"), precio_europa: { op: "Por ahora no toco en Europa" }, fechas_altas: fecha }].map((r) => campos("fechas_altas", r).includes("donde")), [true, false]);
  const donde = p("fechas_altas").campos.find((c) => c.id === "donde");
  es("y solo entre lo que hace", donde.opciones.filter((o) => !donde.sin({ ...con_("Bares y antros", "Festivales y foros") }, o)), ["Noches en bares, hoteles y casinos", "Festivales", "Lo que toco en Europa"]);
  const comoVa = p("festival").campos[0];
  es("a un festival va como ya dijo que toca", comoVa.opciones.filter((o) => !comoVa.sin(R, o)), ["Solo", "Dúo", "Banda"]);
  es("la otra forma de pago solo sale si la aceptó", [R, con({ espera: { op: "No, todo antes de tocar" } }), con({ espera: { op: "Sí, si me dan la mitad antes" } }), { ...con_("Bares y antros"), pago_noche: { ops: ["Una cantidad fija"], cuando: "Esa misma noche" } }, { ...con_("Personas para su fiesta"), espera: { op: "Sí, si me dan la mitad antes" } }].map((r) => p("trato").muestra(r).length), [5, 5, 6, 6, 5]);
  es("otro porcentaje", campos("clientes", { clientes: { empresa: "Más", empresa_mas: "Otro" } }).filter((x) => x.startsWith("empresa")), ["empresa", "empresa_mas", "empresa_otro"]);
  es("lo que dejó de aplicar no se lee ni falta", [dice("europa", { precio_europa: { op: "Por ahora no toco en Europa" }, europa: { papeles: "Prefiero hablarlo" } }), falta("europa", {})], ["", ""]);
  es("ni un precio de lo que ya no ofrece", dice("precio_costa", R), "Solo, $6,000\nDúo, $8,000\nBanda, que me pregunten");
});

grupo("qué falta", () => {
  es("nada contestado", falta("formatos", {}), "Sin contestar");
  es("cuántos son en la banda", [falta("formatos", { formatos: { ops: ["Banda"] } }), falta("formatos", { formatos: { ops: ["Solo"], solo_lleva: "voz y guitarra" } })], ["Falta decir qué tocan en banda y decir cuántos son en la banda.", ""]);
  es("un formato sin horas", falta("horas", { formatos: { ops: ["Solo", "Trío"] }, horas: { solo: "2 horas" } }), "Falta Trío.");
  es("«Otra» sin decir cuál", falta("horas", { formatos: { ops: ["Solo"] }, horas: { solo: "Otra" } }), "Falta decir cuántas horas en solo.");
  es("precio completo con «Que me pregunten»", falta("precio_costa", R), "");
  es("si agrega un formato, su precio falta", falta("precio_costa", con({ formatos: { ops: ["Solo", "Trío"] }, precio_costa: { solo: "6000" } })), "Falta Trío.");
  es("porcentaje de quien paga más", falta("clientes", { quien: { ops: ["Empresas y marcas"] }, clientes: { empresa: "Más" } }), "Falta decir cuánto más en empresa o marca.");
  es("ninguna fecha alta está completa", falta("fechas_altas", { fechas_altas: { ops: ["Ninguna"] } }), "");
  es("dijo que cambiaría algo y no dijo qué", [falta("trato", { trato: { ok: false } }), falta("trato", { trato: { ok: false, texto: "El anticipo" } }), falta("trato", { trato: { ok: true, dato: p("trato").muestra({}) } })], ["Falta decir qué cambiamos.", "", ""]);
  es("sin días ocupados también es respuesta", [falta("ocupado", {}), falta("ocupado", { ocupado: { filas: [] } }), falta("ocupado", { ocupado: { filas: [{ que: "Tocada privada" }] } })], ["Sin contestar", "", "Falta completar una fecha."]);
  es("las que se pueden saltar no faltan", falta("presumir", {}), "");
  es("lo que cobra por salir en campañas no estorba si no lo dice", falta("clientes", { quien: { ops: ["Empresas y marcas"] }, clientes: { empresa: "Igual" } }), "");
  es("contacto a medias", falta("contacto", { contacto: { whatsapp: "+52 954 000 0000", idiomas: ["Otro"] } }), "Falta el correo, decir a quién llaman el día del evento y decir qué otro idioma.");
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
  es("correo, teléfono y código postal", [duda("contacto", { correo: "vicente@", whatsapp: "954 125" }), duda("contacto", { correo: "vicente@ejemplo.mx", whatsapp: "+52 954 000 0000" }), duda("domicilio", { completo: "Calle 1" }), duda("domicilio", { completo: "Calle 1, Centro, 71980" })].map((x) => x.sort()), [["correo", "whatsapp"], [], ["completo"], []]);
  es("fechas", duda("ocupado", { filas: [{}, { que: "Tocada privada" }, { que: "Temporada en Europa", desde: "2027-07-20", hasta: "2027-05-03" }, { que: "Tocada privada", desde: "2027-02-30" }, { que: "Viaje o descanso", desde: "2027-05-03" }] }), ["que-0", "desde-1", "hasta-2", "desde-3"]);
  es("sin contestar no hay dudas", P.flatMap((x) => dudas(x, {})), []);
});

grupo("tabla de precios", () => {
  const g = (r, ir) => tabla(r).find((x) => (ir ? x.ir === ir : !x.ir))?.filas;
  es("hora extra, a la decena de arriba", [g(R, "hora_extra"), g(con({ hora_extra: { op: "Lo mismo que cada hora normal" } }), "hora_extra")], [["La mitad más", ["Solo", "$4,500"], ["Dúo", "$8,000"]], ["Lo mismo que cada hora normal", ["Solo", "$3,000"], ["Dúo", "$5,340"]]]);
  es("hora extra con su cantidad", g(con({ hora_extra: { op: "Otra cantidad", solo: "2500", duo: "3,000", banda: "7000" } }), "hora_extra"), [["Solo", "$2,500"], ["Dúo", "$3,000"], ["Banda", "$7,000"]]);
  es("la costa", g(R, "precio_costa"), [["Solo", "$6,000"], ["Dúo", "$8,000"], ["Banda", "Que te pregunten"]]);
  es("Europa en euros", g(R, "precio_europa")[1], ["Dúo", "€950"]);
  es("Europa con el viaje aparte", g(con({ precio_europa: { op: "Un precio fijo y el viaje aparte", solo: "600", duo: "950", banda: "Que me pregunten" } }), "precio_europa"), [["Solo", "€600"], ["Dúo", "€950"], ["Banda", "Que te pregunten"], "Más el viaje"]);
  es("empresas y causas, sin quien no marcó", g(R, "clientes"), [["Empresa o marca", "El doble"], ["Causa social", "35 % menos"]]);
  es("una causa puede ser gratis", g(con({ clientes: { empresa: "Igual", causa: "Gratis" } }), "clientes"), [["Empresa o marca", "Lo mismo"], ["Causa social", "Gratis"]]);
  es("una noche, con lo del hotel, el casino y Europa", [tabla(R).find((x) => x.ir === "precio_noche").titulo, g(R, "precio_noche")], ["Una noche en un bar, 3 horas", [["Solo", "$3,000"], ["Dúo", "$4,500"], ["Banda", "Que te pregunten"], ["Hotel o restaurante", "Lo mismo"], ["Casino", "25 % más"], ["En otra parte de México", "Lo mismo más el viaje"], ["En Europa, desde", "€350"]]]);
  es("varias noches", [g(R, "noches"), g(con({ noches: { op: "Sí", baja: "Nada" } }), "noches"), g(con({ noches: { op: "No" } }), "noches")], [["Cada noche baja 10 %"], ["Cada noche cuesta lo mismo"], ["No tocas así"]]);
  es("un festival dice con cuántos", [tabla(R).find((x) => x.ir === "festival").titulo, tabla(con({ festival: { pesos: "1" } })).find((x) => x.ir === "festival").titulo], ["En un festival, con banda, desde", "En un festival, desde"]);
  es("una empresa sola también ve el precio del que parte", tabla({ quien: { ops: ["Empresas y marcas"] } }).map((x) => x.ir), ["horas", "precio_costa", "hora_extra", "precio_mexico", "precio_europa", "clientes", "fechas_altas"]);
  const alta = (donde) => tabla(con({ fechas_altas: { ...R.fechas_altas, donde } })), notaDe = (t) => t.find((x) => x.ir === "fechas_altas").nota || "";
  es("en qué suben las fechas altas", [notaDe(alta(["Festivales"])), notaDe(alta(["Fiestas y eventos", "Noches en bares, hoteles y casinos", "Festivales", "Lo que toco en Europa"])), alta(["Festivales"]).some((x) => !x.ir)], ["Solo en festivales.", "", false]);
  es("un festival", g(R, "festival"), [["En pesos", "$20,000"], ["En euros", "Que te pregunten"]]);
  es("serenatas", [g(con({ cortas: { ops: ["Serenata"], solo: "1500", duo: "2200", fuera: "No voy" } }), "cortas"), g(con({ cortas: { ops: ["No hago visitas cortas"] } }), "cortas")], [[["Solo", "$1,500"], ["Dúo", "$2,200"], ["Fuera de la costa", "No vas"]], ["No haces"]]);
  es("quien solo hace fiestas no aprueba precios de bar", tabla({ quien: { ops: ["Personas para su fiesta"] } }).map((x) => x.ir), ["horas", "precio_costa", "hora_extra", "cortas", "precio_mexico", "precio_europa", "fechas_altas"]);
  es("cada renglón lleva a una pregunta que sí le toca", tabla(R).filter((x) => x.ir && !aplica(p(x.ir), R)), []);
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
  es("cuántos son en la banda solo si la ofrece", [dice("formatos", R), dice("formatos", { formatos: { ops: ["Solo"], cuantos: "5" } })], ["Solo, dúo, banda\nCuando vas solo tocas voz y guitarra\nEn dúo tocan voz, guitarra y cajón\nCon banda tocan voz, guitarra, bajo, batería y teclado\n¿Cuántos son en la banda, contándote? 5", "Solo"]);
  es("opciones con coma, una por renglón", dice("zona_costa", R), "Mazunte, San Agustinillo y Zipolite\nHuatulco");
  es("clientes", dice("clientes", R), "Empresa o marca, el doble\nCausa social, 35 % menos\nAnunciar su evento en tus redes, desde $5,000\nSalir en su campaña, desde que me pregunten");
  es("trato", [{ ok: true, boton: "Sí, de acuerdo", cuando: "2026-12-29T18:00:00.000Z" }, { ok: true }, { ok: false, texto: "La mitad me parece mucho" }, { ok: false }].map((trato) => dice("trato", { trato: { ...trato, dato: p("trato").muestra({}) } })), ["Sí, de acuerdo, el 29 de diciembre de 2026.", "Sí.", "Hay que cambiar algo. La mitad me parece mucho", "Hay que cambiar algo. Falta decir qué."]);
  es("días", dice("ocupado", { ocupado: { filas: [{ que: "Tocada abierta al público", desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag" }, { que: "Temporada en Europa", desde: "2026-12-20", hasta: "2027-01-04", ciudad: "Pollença" }, { que: "Viaje o descanso", desde: "2027-03-10", hasta: "2027-03-25", ciudad: "no se dice" }], semana: ["Lunes", "Martes"] } }),
    "18 de febrero de 2027, tocada abierta al público, Musicon, Den Haag\nDel 20 de diciembre de 2026 al 4 de enero de 2027, temporada en Europa, Pollença\nDel 10 al 25 de marzo de 2027, viaje o descanso\n¿Hay días de la semana en que no tocas? Lunes y martes");
  es("ningún día", dice("ocupado", { ocupado: { filas: [] } }), "Ningún día ocupado.");
  es("contacto", dice("contacto", { contacto: { whatsapp: "+52 954 000 0000", idiomas: ["Español", "Otro"], otro: "Alemán" } }), "WhatsApp +52 954 000 0000\n¿En qué idiomas hablas con quien te contrata? Español y alemán");
  es("un campo sin su opción no dice nada", [dice("sonido", { sonido: { costo: "1500" } }), dice("ambiente", { ambiente: { bajito: "Solo o a dúo" } })], ["", "Si piden bajarle al volumen, ¿puedes? Solo o a dúo"]);
  es("lo que se le mostró es una lista, como la lee el panel", P.filter((x) => x.dato && !Array.isArray(x.dato)).length, 0);
  es("el sonido siempre va en la lista de quien contrata, con lo que pidió", [{}, { tecnica: { ops: ["Micrófono para cantar", "Luces"] } }, { tecnica: { ops: ["Ya tengo mi lista técnica y se la mando a Emi"] } }].map((r) => p("trato_lugar").muestra(r)[4]), ["El sonido, cuando no lo llevas tú.", "El sonido, cuando no lo llevas tú, con micrófono para cantar y luces.", "El sonido, cuando no lo llevas tú, según tu lista técnica."]);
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
    "Empresa o marca, el doble.", "Causa social, 35 % menos.", "Anunciar un evento en sus redes, desde $5,000.",
    "Una noche en un bar, 3 horas, solo $3,000 y dúo $4,500. En otra parte de México, lo mismo más el viaje.", "Esa noche el sonido lo pone el lugar.", "Una noche en Europa, desde €350.", "Una noche en un hotel o restaurante, lo mismo.", "Una noche en un casino, 25 % más.",
    "Varias noches en un mismo lugar, solo por temporada, hasta 3 por semana, 10 % menos cada una.", "En un festival, con banda, 45 minutos, desde $20,000."]);
  const dondeSuena = VD_TARIFAS_DE(con({ sonido: { op: "Yo, y ya va en mi precio", con: ["Solo", "Dúo"], personas: "80" } }));
  es("si no lleva sonido en todos los formatos, no se promete en la página", [dondeSuena.sonido, dondeSuena.notas[1], t.sonido], ["", "Lleva su sonido solo en solo y dúo.", "incluido"]);
  es("serenatas en las notas", VD_TARIFAS_DE(con({ cortas: { ops: ["Serenata"], dura: "45 minutos", solo: "1500" } })).notas.find((n) => /Serenatas/.test(n)), "Serenatas y visitas cortas, 45 minutos, solo $1,500.");
  const nada = { solo: null, duo: null, trio: null, banda: null }, sinPortada = { costa: nada, mexico: nada, europa: nada };
  const deBar = VD_TARIFAS_DE(con({ quien: { ops: ["Bares y antros"] } })), deEmpresa = VD_TARIFAS_DE(con({ quien: { ops: ["Empresas y marcas"] } }));
  es("si no toca en fiestas, la portada queda sin precios y lo del bar va en notas", [deBar.precios, deBar.sonido, deBar.notas.some((x) => /^Una noche en un bar/.test(x)), deBar.notas.some((x) => /hora extra|que le pregunten\.$/i.test(x))], [sinPortada, "", true, false]);
  es("lo que cobra a una empresa va en notas, no en la portada", [deEmpresa.precios, deEmpresa.notas.includes("Un evento en la costa, solo $6,000 y dúo $8,000."), deEmpresa.notas.includes("Empresa o marca, el doble.")], [sinPortada, true, true]);
  const noViaja = VD_TARIFAS_DE(con({ precio_mexico: { ...R.precio_mexico, sonido: "No, lo pone quien me contrata" } }));
  es("si a otra parte de México no lleva sonido, no se promete", [noViaja.sonido, noViaja.notas.includes("No lleva su sonido a otra parte de México.")], ["", true]);
  es("gratis, con lo que le cubren", [["El viaje", "El sonido"], ["Nada"]].map((gratis) => VD_TARIFAS_DE(con({ clientes: { ...R.clientes, causa: "Gratis", gratis } })).notas.find((x) => /^Causa/.test(x))), ["Causa social, gratis, y le cubren el viaje y el sonido.", "Causa social, gratis, sin que le cubran nada."]);
  es("sin precios, null", [undefined, null, {}, { formatos: R.formatos, horas: R.horas }, { precio_costa: { solo: "Que me pregunten" } }, { precio_costa: { solo: "depende" } }].map(VD_TARIFAS_DE), [null, null, null, null, null, null]);
  const igual = VD_TARIFAS_DE(con({ precio_europa: { op: "Un precio fijo y el viaje aparte", solo: "600" }, precio_mexico: { op: "Mi precio de la costa más lo que cueste el viaje", solo: "9000" } }));
  es("con el viaje aparte no es un precio cerrado", [igual.precios.europa, igual.precios.mexico, igual.notas.filter((n) => /^En .*viaje/.test(n))], [{ solo: null, duo: null, trio: null, banda: null }, { solo: null, duo: null, trio: null, banda: null }, ["En otra parte de México cobra lo de la costa más el viaje.", "En Europa cobra solo €600, más el viaje."]]);
  es("no toca en Europa", VD_TARIFAS_DE(con({ precio_europa: { op: "Por ahora no toco en Europa", solo: "600" } })).notas.includes("Por ahora no toca en Europa."));
  es("solo una zona basta", VD_TARIFAS_DE({ precio_europa: { op: FIJO, duo: "950" } }), { formatos: { solo: null, duo: { horas: null, musicos: 2 }, trio: null, banda: null }, precios: { costa: { solo: null, duo: null, trio: null, banda: null }, mexico: { solo: null, duo: null, trio: null, banda: null }, europa: { solo: null, duo: 95000, trio: null, banda: null } }, notas: [], sonido: "" });
  es("un formato que ya no ofrece no se cuela", VD_TARIFAS_DE(con({ formatos: { ops: ["Dúo"] } })).precios.costa, { solo: null, duo: 800000, trio: null, banda: null });
  es("horas escritas", ["2.5", "2,5", "2½", "2 y media", "2 horas y media", "3", "media", "muchas"].map((banda_otra) => VD_TARIFAS_DE(con({ horas: { banda: "Otra", banda_otra } })).formatos.banda.horas), [2.5, 2.5, 2.5, 2.5, 2.5, 3, 0.5, null]);
  es("la rebaja y lo privado no salen en las notas", VD_TARIFAS_DE(con({ rebaja: { ops: ["De lunes a jueves"], cuanto: "20 %" }, pago_noche: { ops: ["Solo una parte de las entradas"], parte: "70 %" }, espera: { op: "Sí, aunque paguen todo después", dias: "30 días" }, domicilio: { completo: "Calle 1" } })).notas.some((n) => /lunes a jueves|entradas|30 días|Calle/.test(n)), false);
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

grupo("lo que le manda a Emi", () => {
  const pide = (r) => porMandar(r).map((x) => x[0].split(" ").slice(0, 3).join(" "));
  es("siempre", pide({}), ["Las canciones de", "De cinco a", "Un video en"]);
  es("constancia y lista técnica si las tiene", pide({ factura: { op: "Sí" }, tecnica: { ops: ["Ya tengo mi lista técnica y se la mando a Emi"] } }).slice(0, 2), ["Tu Constancia de", "Tu lista técnica"]);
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
  const peso = Buffer.byteLength(JSON.stringify(todo)), tope = Number(/MAXIMO = (\d+) \* 1024/.exec(readFileSync(join(RAIZ, "functions/api/cuestionario.js"), "utf8"))[1]);
  es(`con todo lleno pesa ${Math.round(peso / 1024)} KB de ${tope}`, peso < (tope - 4) * 1024);
});

console.log(fallos ? `RESULTADO: falló (${fallos} de ${bien + fallos})` : `RESULTADO: aprobado (${bien} comprobaciones)`);
process.exit(fallos ? 1 : 0);
