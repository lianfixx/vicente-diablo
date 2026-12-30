/*
 * Vicente Diablo · preguntas del cuestionario. Las usa /cuestionario/ para preguntar y /panel/ para leer las respuestas,
 * y de aquí salen los precios (VD_TARIFAS_DE) y los días ocupados (VD_DIAS_DE) que contestó.
 * El respaldo en papel, documentos/cuestionario-vicente, se hace con herramientas/cuestionario.mjs: si cambias una pregunta, vuelve a correrlo.
 *
 * Tipos y forma de la respuesta que se guarda con el «id» de cada pregunta:
 *   confirma → { ok, texto, pregunta, dato, boton, cuando }   guarda lo que se mostró, para saber qué se aceptó y cuándo
 *   tabla    → igual que confirma, con los precios ya calculados
 *   una      → { op, …campos }                                una opción
 *   varias   → { ops: [], …campos }                           varias opciones; las de «sola» no se combinan
 *   grupo    → { …campos }
 *   filas    → { filas: [{ que, desde, hasta, lugar, ciudad }], …campos }
 *   texto    → "texto"
 * Tipos de campo: texto, largo, correo, telefono, numero, horas, pesos, euros (con «libre» aceptan «Que me pregunten»),
 * una y varias (con «opciones»: "texto" o ["texto", "cómo se ve"]). Lo escrito se guarda tal cual y se interpreta al leerlo.
 * «si(r, v)» decide si algo aplica; r son todas las respuestas y v la de esa pregunta. Lo que deja de aplicar se conserva, pero no se usa.
 * «callado»: su valor ya lo dice otro campo. «suelto»: cuenta aunque no se haya elegido ninguna opción. «puesto»: respuesta que ya viene escrita.
 * «reservada» se marca como privada al preguntar.
 */
(() => {
  "use strict";

  /* ---------- Leer lo escrito ---------- */
  const limpio = (v) => (typeof v === "string" ? v.trim() : "");
  const minuscula = (s) => s.charAt(0).toLowerCase() + s.slice(1), mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const ultimo = (lista) => lista[lista.length - 1]; // «at» no existe en teléfonos sin actualizar
  /* «solo, dúo y banda», «español e inglés» */
  const unir = (lista) => (lista.length > 1 ? `${lista.slice(0, -1).join(", ")} ${/^h?i/i.test(ultimo(lista)) ? "e" : "y"} ${ultimo(lista)}` : lista[0] || "");
  /* «6,000», «$6 000», «6.000», «6000 pesos», «6 mil» y «6 mil 500» son cantidades; «depende» es null. */
  function cantidad(v) {
    const s = limpio(v).toLowerCase().replace(/pesos|euros|mxn|eur|[$€\s]/g, "");
    const miles = /^(\d+(?:[.,]\d+)?)mil(\d{1,3})?$/.exec(s);
    if (miles) return Math.round(Number(miles[1].replace(",", ".")) * 1000) + Number(miles[2] || 0);
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) return Number(s.replace(/,/g, ""));
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
    return /^\d+([.,]\d{1,2})?$/.test(s) ? Number(s.replace(",", ".")) : null;
  }
  const numero = (v) => Number(/\d+([.,]\d+)?/.exec(limpio(v))?.[0].replace(",", ".")) || null;
  /* «2», «2.5», «2½» y «2 horas y media», de media en media. */
  function horas(v) {
    const n = (numero(v) || 0) + (/media|½/i.test(limpio(v)) ? 0.5 : 0);
    return n > 0 && n <= 24 ? Math.round(n * 2) / 2 : null;
  }
  const enHoras = (n) => (n === 0.5 ? "media hora" : `${Math.floor(n)} ${n < 2 ? "hora" : "horas"}${n % 1 ? " y media" : ""}`);
  const dinero = (n, moneda = "mxn") => `${moneda === "eur" ? "€" : "$"}${n.toLocaleString("es-MX", { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })}`;
  /* El 30 de febrero no existe, aunque Date lo lea como 2 de marzo. */
  const esDia = (v) => { const d = /^\d{4}-\d\d-\d\d$/.test(v || "") && new Date(`${v}T12:00:00Z`); return !!d && !Number.isNaN(+d) && d.toISOString().startsWith(v); };
  const dia = (v, partes = { day: "numeric", month: "long", year: "numeric" }) => new Intl.DateTimeFormat("es-MX", { ...partes, timeZone: "UTC" }).format(new Date(`${v}T12:00:00Z`));
  /* «18 de febrero de 2027» o «del 10 al 25 de marzo de 2027» */
  function dias(desde, hasta) {
    if (!hasta || hasta === desde) return dia(desde);
    const partes = desde.slice(0, 7) === hasta.slice(0, 7) ? { day: "numeric" } : desde.slice(0, 4) === hasta.slice(0, 4) ? { day: "numeric", month: "long" } : undefined;
    return `del ${dia(desde, partes)} al ${dia(hasta)}`;
  }

  /* ---------- Lo que se repite entre preguntas ---------- */
  const FORMATOS = { solo: "Solo", duo: "Dúo", trio: "Trío", banda: "Banda" };
  const PREGUNTEN = "Que me pregunten";
  const HORAS = [["1 hora", "1"], ["1 hora y media", "1½"], ["2 horas", "2"], ["3 horas", "3"], ["4 horas", "4"], "Otra"];
  const YA_EN_MI_PRECIO = "Yo, y ya va en mi precio", APARTE = "Yo, y se cobra aparte", QUIEN_CONTRATA = "Quien me contrata", LLEVA = [YA_EN_MI_PRECIO, APARTE], NO_LLEVO = "No, lo pone quien me contrata";
  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"], CAMBIA = "Cambia cada año";
  const LISTA_TECNICA = "Ya tengo mi lista técnica y se la mando a Emi";
  const FIJO = "Un precio fijo, ya con el viaje", FIJO_Y_VIAJE = "Un precio fijo y el viaje aparte", MAS_VIAJE = "Mi precio de la costa más lo que cueste el viaje", CADA_VEZ = "Que me pregunten cada vez", SIN_EUROPA = "Por ahora no toco en Europa";
  const EXTRA = { "Lo mismo que cada hora normal": 1, "La mitad más": 1.5, "El doble": 2 };
  /* Quién lo contrata. De aquí depende qué preguntas le tocan. */
  const QUIENES = { personas: "Personas para su fiesta", bar: "Bares y antros", hotel: "Hoteles y restaurantes", casino: "Casinos", festival: "Festivales y foros", empresa: "Empresas y marcas", gobierno: "Gobiernos y ayuntamientos", causa: "Causas sociales" };
  const UNO = { bar: "un bar", hotel: "un hotel o restaurante", casino: "un casino" }, CLIENTES = { empresa: "Empresa o marca", gobierno: "Gobierno o ayuntamiento", causa: "Causa social" };
  const PUBLICA = "Tocada abierta al público", PRIVADA = "Tocada privada", EUROPA = "Temporada en Europa", DESCANSO = "Viaje o descanso";
  const QUE = { [PUBLICA]: "publico", [PRIVADA]: "privado", [EUROPA]: "europa", [DESCANSO]: "descanso" };
  const DADO_DE_ALTA = ["Sí", "No, pero estoy dado de alta en el SAT"];

  /* A quiénes se les puede esperar el pago. */
  const FIADO = ["hotel", "casino", "festival", "empresa", "gobierno"];

  const op = (r, id) => r[id]?.op;
  const marco = (v, re) => Array.isArray(v?.ops) && v.ops.some((x) => re.test(x));
  /* Si todavía no dice cuáles ofrece, se le preguntan los cuatro. */
  const ofrece = (r, f) => !r.formatos?.ops?.length || r.formatos.ops.includes(FORMATOS[f]);
  /* Mientras no diga quién lo contrata, se le pregunta de todos. */
  const acepta = (r, ...quienes) => !r.quien?.ops?.length || quienes.some((q) => r.quien.ops.includes(QUIENES[q]));
  const enEuropa = (r) => (conFiesta(r) ? !!op(r, "precio_europa") && op(r, "precio_europa") !== SIN_EUROPA : true);
  const deNoche = (r) => acepta(r, "bar", "hotel", "casino");
  /* El lugar con el que se comparan los demás: el primero que acepta. */
  const lugarDe = (r) => Object.keys(UNO).find((x) => acepta(r, x));
  const NO_CORTAS = "No hago visitas cortas", conCortas = (r) => !!r.cortas?.ops?.length && !r.cortas.ops.includes(NO_CORTAS);
  const PREGUNTENME = "No, esperen siempre mi respuesta";
  /* Los precios de una fiesta también son la base de lo que cobra a empresas, gobiernos y causas. */
  const conFiesta = (r) => acepta(r, "personas", ...Object.keys(CLIENTES));
  const FUERA = ["Lo mismo más el viaje", PREGUNTEN, "No voy"];
  const altasDe = (v) => (Array.isArray(v?.ops) ? v.ops : []).filter((x) => x !== "Ninguna");
  const horasDe = (r, f) => horas(r.horas?.[f] === "Otra" ? r.horas[`${f}_otra`] : r.horas?.[f]);
  /* Un campo por cada formato que ofrece. */
  const porFormato = (campo, si) => Object.entries(FORMATOS).map(([id, etiqueta]) => ({ id, etiqueta, ...campo, si: (r, v) => ofrece(r, id) && (!si || si(r, v)) }));
  /* «Igual», «Más», «Menos» y cuánto, comparado con otro precio. */
  const comparado = (quienes, si, opciones = () => ["Igual", "Más", "Menos", "Depende"]) => Object.entries(quienes).flatMap(([id, etiqueta]) => [
    { id, etiqueta, tipo: "una", opciones: opciones(id), si: (r) => si(r, id), lee: (v) => clienteEn(v, id) },
    { id: `${id}_mas`, tipo: "una", etiqueta: "¿Cuánto más?", falta: `decir cuánto más en ${minuscula(etiqueta)}`, callado: true, opciones: ["10 %", "25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => si(r, id) && v[id] === "Más" },
    { id: `${id}_menos`, tipo: "una", etiqueta: "¿Cuánto menos?", falta: `decir cuánto menos en ${minuscula(etiqueta)}`, callado: true, opciones: ["10 %", "20 %", "30 %", "Otro"], si: (r, v) => si(r, id) && v[id] === "Menos" },
    { id: `${id}_otro`, tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje?", falta: `decir el porcentaje en ${minuscula(etiqueta)}`, rango: [1, 300], callado: true, si: (r, v) => si(r, id) && ((v[id] === "Más" && v[`${id}_mas`] === "Otro") || (v[id] === "Menos" && v[`${id}_menos`] === "Otro")) }]);
  const conHoras = { rotulo: (r, c) => [c.etiqueta, horasDe(r, c.id) && enHoras(horasDe(r, c.id))].filter(Boolean).join(", ") };
  const EN_PESOS = { tipo: "pesos", rango: [1000, 200000], ...conHoras }, EN_EUROS = { tipo: "euros", rango: [100, 15000], ...conHoras };
  const confirmar = (id, pregunta, dato, mas) => ({ id, tipo: "confirma", obligatoria: true, pregunta, dato, ...mas });

  /* Dónde sube el precio en fechas altas. Solo se le ofrece lo que hace. */
  const EN_QUE_SI = { "Fiestas y eventos": conFiesta, "Noches en bares, hoteles y casinos": deNoche, Festivales: (r) => acepta(r, "festival"), "Lo que toco en Europa": enEuropa }, EN_QUE = Object.keys(EN_QUE_SI);

  const PARTES = [
    ["Tú", [
      confirmar("historia", "Esto dice tu página de ti. ¿Está bien?", [
        "En tu identificación te llamas Vicente García Torres y en el escenario, Vicente Diablo.",
        "Llevas más de 25 años tocando. Empezaste a los 15 en el transporte público de la Ciudad de México y estudiaste en el Conservatorio Nacional de Música.",
        "Tocas cumbia, salsa, reggae y canción mexicana. Cantas en español y tienes canciones en inglés.",
        "Has cantado en México, España, Países Bajos, Italia, Francia, Marruecos, Malasia, Indonesia, Sri Lanka y Filipinas.",
        "Formaste Maíz d’Elvis en la costa de Oaxaca y tocas salsa con Diablo con Manteca en Mallorca. Allá y en Dahab, Egipto, has grabado videos.",
        "Estuviste en el programa de Música al carrer, en Pollença (2024), y en el del Amsterdam Dance Event (2026).",
        "Tus cuentas son @vicentediablo en Instagram, @vicentediablooficial en TikTok, @elshowdeldiablo4447 en YouTube y VicenteGarciaElDiablo en Facebook."],
        { corregir: "¿Qué cambiamos o quitamos?" }),
      confirmar("discos", "¿Estos son todos tus discos?", [
        "Tus álbumes son Jazzectro, de 2022, y Me dicen El Diablo, de 2024.",
        "Con Maíz d’Elvis sacaste un EP de cuatro canciones en 2022, y con LaChilanBalam, The Dream en 2023.",
        "Lo más nuevo es Dirt Surf en reggae, del 26 de diciembre de 2026, y Loco por tu amor, de noviembre.",
        "Con dbasser sacaste Las Palabras de Argán en 2023, La Llorona Cihuacóatl en 2025, también con Amaya, y Goza en 2026.",
        "En Spotify y Apple Music hay 33 lanzamientos tuyos. Salen como VicenteDiablo Records, menos los de dbasser, que salen como Cencalli Music."],
        { botones: ["Sí, son esos", "Corregir"], corregir: "¿Qué falta o qué cambia?" }),
    ]],

    ["Cómo tocas", [
      { id: "formatos", tipo: "varias", obligatoria: true, pregunta: "¿Cómo te pueden contratar?", ayuda: "Marca todo lo que ofreces y escribe qué tocan. Por ejemplo, voz, guitarra y percusión.", opciones: Object.values(FORMATOS),
        campos: [...Object.entries({ solo: "Cuando vas solo tocas", duo: "En dúo tocan", trio: "En trío tocan", banda: "Con banda tocan" }).map(([f, etiqueta]) => ({ id: `${f}_lleva`, etiqueta, une: " ", falta: `decir qué tocan en ${minuscula(FORMATOS[f])}`, si: (r, v) => v.ops?.includes(FORMATOS[f]) })),
          { id: "cuantos", tipo: "numero", etiqueta: "¿Cuántos son en la banda, contándote?", falta: "decir cuántos son en la banda", rango: [4, 15], si: (r, v) => v.ops?.includes("Banda") }] },
      { id: "ambiente", tipo: "varias", obligatoria: true, pregunta: "¿Qué ambiente puedes poner?", ayuda: "Un hotel busca algo tranquilo y un antro quiere que la gente baile.", opciones: ["Tranquilo, para cenar o platicar", "Para bailar", "Concierto con mis canciones", "Canciones conocidas de otros artistas"],
        campos: [{ id: "bajito", tipo: "una", suelto: true, etiqueta: "Si piden bajarle al volumen, ¿puedes?", falta: "decir si puedes bajarle al volumen", opciones: ["Sí", "Solo o a dúo", "No"] }] },
      { id: "reparto", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo te organizas cuando tocas?", campos: [
        { id: "desde", tipo: "una", etiqueta: "¿Desde qué hora tocas?", falta: "decir desde qué hora", columnas: 2, opciones: ["A cualquier hora", "8 de la mañana", "10 de la mañana", "Mediodía"] },
        { id: "tope", tipo: "una", etiqueta: "¿Hasta qué hora, a más tardar?", falta: "decir hasta qué hora", opciones: [["12 de la noche", "12"], ["1 de la mañana", "1"], ["2 de la mañana", "2"], ["3 de la mañana", "3"], "Sin límite"] },
        { id: "seguido", tipo: "una", etiqueta: "¿Cuánto tocas sin parar?", falta: "decir cuánto tocas sin parar", columnas: 2, opciones: ["45 minutos", "1 hora", "1 hora y media", "Todo de corrido"] },
        { id: "descanso", tipo: "una", etiqueta: "Entre una tanda y otra descansas", falta: "decir cuánto descansas", une: " ", opciones: ["10 minutos", "15 minutos", "20 minutos", "30 minutos"].map((x) => [x, x.replace("utos", "")]), si: (r, v) => v.seguido !== "Todo de corrido" },
        { id: "llegada", tipo: "una", etiqueta: "Llegas antes para montar y probar", columnas: 2, opciones: ["1 hora", "1 hora y media", "2 horas", "3 horas"] }] },
      { id: "tecnica", tipo: "varias", obligatoria: true, pregunta: "Si el lugar pone el sonido, ¿qué debe tener listo?",
        opciones: ["Micrófono para cantar", "Conexión para la guitarra", "Una bocina para oírnos", "Micrófonos para los instrumentos", "Batería", "Percusiones", "Amplificadores", "Alguien que maneje el sonido", "Luces", LISTA_TECNICA],
        campos: [{ id: "espacio", tipo: "una", suelto: true, etiqueta: "¿Qué espacio necesitan cuando van todos?", falta: "decir qué espacio necesitan", columnas: 4, opciones: ["2 × 2 m", "3 × 3 m", "4 × 3 m", "6 × 4 m", "Nos acomodamos"] }] },
      { id: "pedidos", tipo: "una", obligatoria: true, pregunta: "¿Te pueden pedir canciones?", opciones: ["Sí, de las que ya me sé", "Sí, y monto nuevas sin cobrar", "Sí, y las nuevas se cobran aparte", "Prefiero mi repertorio"], campos: [
        { id: "maximo", tipo: "una", etiqueta: "¿Cuántas nuevas, como máximo?", falta: "decir cuántas nuevas", opciones: ["1", "2", "3", "5"], si: (r, v) => /nuevas/.test(v.op) },
        { id: "dias", tipo: "una", etiqueta: "¿Cuántos días antes te las piden?", falta: "decir cuántos días antes te las piden", opciones: [["7 días", "7"], ["15 días", "15"], ["30 días", "30"]], si: (r, v) => /nuevas/.test(v.op) },
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto por canción?", ayuda: "En pesos.", falta: "decir cuánto por canción", rango: [100, 20000], si: (r, v) => /aparte/.test(v.op) }] },
    ]],

    ["Con quién y dónde", [
      { id: "quien", tipo: "varias", obligatoria: true, pregunta: "¿Quién te puede contratar?", ayuda: "Marca todos con los que sí tocas. Solo te preguntamos de los que marques.", opciones: Object.values(QUIENES) },
      { id: "zona_costa", tipo: "varias", obligatoria: true, pregunta: "¿En qué lugares cobras igual que en Puerto Escondido?", ayuda: "Marca a dónde vas sin cobrar aparte el viaje. De aquí en adelante, a esos lugares les decimos la costa.",
        opciones: ["Solo Puerto Escondido", "Chacahua y Río Grande", "Mazunte, San Agustinillo y Zipolite", "Puerto Ángel y Pochutla", "Huatulco", "Pinotepa Nacional"], sola: ["Solo Puerto Escondido"],
        campos: [{ id: "resto", tipo: "una", etiqueta: "¿Y en los que no marcaste?", falta: "decir qué pasa con los que no marcaste", columnas: 1, opciones: ["Lo de la costa más el viaje", "Como si fuera otra parte de México", "No voy"], si: (r, v) => v.ops?.length > 0 && (v.ops.includes("Solo Puerto Escondido") || v.ops.length < 5) }] },
    ]],

    ["Fiestas y eventos", [
      { id: "horas", tipo: "grupo", obligatoria: true, si: conFiesta, pregunta: "¿Cuántas horas tocas en una fiesta normal?", ayuda: "Una boda, un cumpleaños o el evento de una empresa. Cuenta solo el tiempo que tocas, sin descansos.",
        campos: porFormato({ tipo: "una", opciones: HORAS }).flatMap((c) => [
          { ...c, lee: (v, r) => (horasDe(r, c.id) ? enHoras(horasDe(r, c.id)) : limpio(v[`${c.id}_otra`])) },
          { id: `${c.id}_otra`, tipo: "horas", etiqueta: "¿Cuántas horas?", falta: `decir cuántas horas en ${minuscula(c.etiqueta)}`, rango: [0.5, 8], callado: true, si: (r, v) => c.si(r, v) && v[c.id] === "Otra" }]) },
      { id: "sonido", tipo: "una", obligatoria: true, si: conFiesta, pregunta: "En una fiesta, ¿quién pone el sonido?", opciones: [YA_EN_MI_PRECIO, APARTE, QUIEN_CONTRATA], campos: [
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto cuesta?", ayuda: "En pesos.", falta: "decir cuánto cuesta", rango: [300, 50000], si: (r, v) => v.op === APARTE },
        { id: "con", tipo: "varias", etiqueta: "¿En qué formatos lo llevas?", falta: "decir en qué formatos lo llevas", columnas: 4, opciones: Object.values(FORMATOS), si: (r, v) => LLEVA.includes(v.op) },
        { id: "personas", tipo: "numero", etiqueta: "¿Para cuántas personas alcanza?", ayuda: "Más o menos.", falta: "decir para cuántas personas alcanza", rango: [20, 3000], si: (r, v) => LLEVA.includes(v.op) },
        { id: "incluye", tipo: "varias", opcional: true, etiqueta: "También incluye", opciones: ["Micrófono para el brindis", "Música en los descansos"], si: (r, v) => LLEVA.includes(v.op) }] },
      { id: "precio_costa", tipo: "grupo", obligatoria: true, si: conFiesta, pregunta: "¿Cuánto cobras por una fiesta en la costa?",
        ayuda: (r) => `En pesos, todo lo que paga quien te contrata, con tus músicos, impuestos, traslado, hospedaje${op(r, "sonido") === YA_EN_MI_PRECIO ? ", comidas y tu sonido" : " y comidas"}.${acepta(r, "personas") ? " Este precio sí sale en tu página." : ""}`,
        nota: "Donde marques «Que me pregunten» no se podrá apartar en línea y te vamos a consultar cada vez.", campos: porFormato({ ...EN_PESOS, libre: true }) },
      { id: "cortas", tipo: "varias", obligatoria: true, si: (r) => acepta(r, "personas"), pregunta: "¿Haces serenatas y visitas cortas?", ayuda: "Marca las que sí.", opciones: ["Serenata", "Mañanitas", "Pedida de mano", "Ceremonia de boda o misa", "Funeral", NO_CORTAS], sola: [NO_CORTAS], campos: [
        { id: "dura", tipo: "una", etiqueta: "¿Cuánto duran?", falta: "decir cuánto duran", opciones: [["30 minutos", "30 min"], ["45 minutos", "45 min"], "1 hora"], si: (r) => conCortas(r) },
        ...["solo", "duo", "trio"].map((f) => ({ id: f, tipo: "pesos", libre: true, etiqueta: `${FORMATOS[f]}, en la costa`, falta: `el precio en ${minuscula(FORMATOS[f])}`, rango: [300, 60000], si: (r) => conCortas(r) && ofrece(r, f) })),
        { id: "fuera", tipo: "una", etiqueta: "Si es fuera de la costa", falta: "decir cómo cobras fuera de la costa", columnas: 1, opciones: FUERA, si: (r) => conCortas(r) },
        { id: "conexion", tipo: "una", etiqueta: "Si no hay dónde conectarse", columnas: 1, opciones: ["Canto sin bocina", "Llevo bocina de pila", "Necesito un contacto"], si: (r) => conCortas(r) },
        { id: "ceremonia", tipo: "una", etiqueta: "Si ya te contrataron la fiesta, tocar en la ceremonia", falta: "decir qué pasa con la ceremonia", opciones: ["Va en el mismo precio", "Se cobra como visita corta"], si: (r, v) => conCortas(r) && v.ops.includes("Ceremonia de boda o misa") }] },
      { id: "hora_extra", tipo: "una", obligatoria: true, si: conFiesta, pregunta: "¿Cuánto cobras por cada hora extra?", ayuda: "Queda escrito desde antes para que nadie lo discuta esa noche.", opciones: [...Object.keys(EXTRA), "Otra cantidad"],
        detalle: (r, o) => (EXTRA[o] ? mayuscula(unir(Object.keys(FORMATOS).filter((f) => extraDe(r, f, o)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f, o))}`))) : ""),
        campos: [...porFormato({ tipo: "pesos", rango: [300, 100000] }, (r, v) => v.op === "Otra cantidad"),
          { id: "pago", tipo: "una", etiqueta: "¿Cuándo te la pagan?", falta: "decir cuándo te la pagan", opciones: ["Antes de seguir tocando", "Al día siguiente"], si: (r, v) => !!v.op }] },
      { id: "precio_mexico", tipo: "una", obligatoria: true, si: conFiesta, pregunta: "¿Cómo cobras en otra parte de México?", ayuda: "La misma fiesta, por las mismas horas. El precio fijo lleva impuestos, viaje, hospedaje y comidas de todos.", opciones: [FIJO, MAS_VIAJE, CADA_VEZ],
        campos: [...porFormato({ ...EN_PESOS, libre: true }, (r, v) => v.op === FIJO),
          { id: "sonido", tipo: "una", etiqueta: "¿También llevas tu sonido?", falta: "decir si también llevas tu sonido", opciones: ["Sí", NO_LLEVO], si: (r, v) => !!v.op && LLEVA.includes(op(r, "sonido")) }] },
      { id: "precio_europa", tipo: "una", obligatoria: true, si: conFiesta, pregunta: "¿Cómo cobras en Europa cuando ya estás allá?", ayuda: "En euros. Si el precio ya lleva el viaje, cuenta también impuestos, hospedaje y comidas de todos. Volar desde México se cotiza aparte.", opciones: [FIJO, FIJO_Y_VIAJE, CADA_VEZ, SIN_EUROPA],
        campos: [...porFormato({ ...EN_EUROS, libre: true }, (r, v) => [FIJO, FIJO_Y_VIAJE].includes(v.op)),
          { id: "sonido", tipo: "una", etiqueta: "¿Llevas tu sonido allá?", falta: "decir si llevas tu sonido allá", opciones: ["Sí", NO_LLEVO], si: (r, v) => v.op && v.op !== SIN_EUROPA }] },
    ]],

    ["Bares, hoteles y casinos", [
      { id: "noche", tipo: "grupo", obligatoria: true, si: deNoche, pregunta: "¿Cómo es una noche normal en un bar, un hotel o un casino?", ayuda: "Contesta por lo que haces más a menudo.", campos: [
        { id: "horas", tipo: "una", etiqueta: "¿Cuánto tocas?", falta: "decir cuánto tocas", pelon: true, opciones: HORAS.slice(0, 5) },
        { id: "sonido", tipo: "una", etiqueta: "¿Quién pone el sonido?", falta: "decir quién pone el sonido", opciones: ["El lugar", ["Yo, y ya va en mi precio", "Yo, ya incluido"], ["Yo, y se cobra aparte", "Yo, aparte"]] },
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto cuesta tu sonido?", ayuda: "En pesos.", falta: "decir cuánto cuesta tu sonido", rango: [300, 50000], si: (r, v) => v.sonido === APARTE && !(conFiesta(r) && op(r, "sonido") === APARTE) },
        { id: "pides", tipo: "varias", etiqueta: "Además del pago pides", falta: "decir qué pides además del pago", columnas: 2, opciones: ["Cena", "Bebidas", "Entradas para invitados", "Hospedaje, si es lejos", "Nada más"], sola: ["Nada más"] }] },
      { id: "precio_noche", tipo: "grupo", obligatoria: true, reservada: true, si: deNoche, pregunta: "¿Cuánto cobras por una sola noche?", ayuda: (r) => `En pesos y en la costa. Es lo que te paga ${UNO[lugarDe(r)]}, ya con tus músicos, tu traslado y tus impuestos.`,
        campos: [...porFormato({ tipo: "pesos", rango: [500, 200000], libre: true, rotulo: (r, c) => [c.etiqueta, limpio(r.noche?.horas)].filter(Boolean).join(", ") }),
          ...comparado({ hotel: "En un hotel o restaurante", casino: "En un casino" }, (r, id) => acepta(r, id) && lugarDe(r) !== id),
          { id: "mexico", tipo: "una", etiqueta: "En otra parte de México", falta: "decir cómo cobras en otra parte de México", columnas: 1, opciones: FUERA },
          { id: "euros", tipo: "euros", libre: true, etiqueta: "En Europa, desde", falta: "decir desde cuánto en Europa", rango: [50, 15000], si: enEuropa }] },
      { id: "noches", tipo: "una", obligatoria: true, si: deNoche, pregunta: "¿Tocas varias noches en un mismo lugar?", ayuda: "Por ejemplo, todos los viernes o una temporada completa.", opciones: ["Sí", "Solo por temporada", "No"], campos: [
        { id: "semana", tipo: "una", etiqueta: "¿Cuántas por semana, como máximo?", falta: "decir cuántas por semana", opciones: ["1", "2", "3", "4", "5"], si: (r, v) => v.op && v.op !== "No" },
        { id: "tiempo", tipo: "una", etiqueta: "¿Hasta cuánto tiempo?", falta: "decir hasta cuánto tiempo", columnas: 4, opciones: ["Un mes", ["Tres meses", "3 meses"], ["Seis meses", "6 meses"], ["Más de seis meses", "Más de 6"]], si: (r, v) => v.op && v.op !== "No" },
        { id: "baja", tipo: "una", etiqueta: "¿Cuánto baja cada noche?", falta: "decir cuánto baja", opciones: ["Nada", "10 %", "20 %", "30 %", "Otro"], si: (r, v) => v.op && v.op !== "No", lee: (v) => bajaDe(v) },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje?", falta: "decir el porcentaje", rango: [1, 90], callado: true, si: (r, v) => v.op && v.op !== "No" && v.baja === "Otro" },
        { id: "cubre", tipo: "una", etiqueta: "Si una noche no puedes", falta: "decir qué pasa si una noche no puedes", opciones: ["Va otro músico de confianza", "La repongo", "Se descuenta"], si: (r, v) => v.op && v.op !== "No" }] },
      { id: "pago_noche", tipo: "varias", obligatoria: true, reservada: true, si: (r) => acepta(r, "bar"), pregunta: "¿Cómo aceptas que te pague un bar o un antro?", ayuda: "Marca todas las que te sirvan.", opciones: ["Una cantidad fija", "Una parte fija y otra de las entradas", "Solo una parte de las entradas"], campos: [
        { id: "parte", tipo: "una", etiqueta: "¿Qué parte de las entradas pides?", falta: "decir qué parte de las entradas pides", opciones: ["50 %", "60 %", "70 %", "80 %"], si: (r, v) => marco(v, /entradas/) },
        { id: "minimo", tipo: "una", etiqueta: "¿Cuánto es la parte fija, o lo menos que te llevas?", falta: "decir cuánto es la parte fija o lo menos que te llevas", opciones: ["Mi precio de una noche", "La mitad de mi precio", "Sin mínimo"], si: (r, v) => marco(v, /entradas/) },
        { id: "cuando", tipo: "una", etiqueta: "¿Cuándo te paga?", falta: "decir cuándo te paga", opciones: ["Antes de tocar", "Esa misma noche", "Cada semana, si son varias"], columnas: 1, si: (r, v) => v.ops?.length > 0 }] },
    ]],

    ["Festivales y foros", [
      { id: "festival", tipo: "grupo", obligatoria: true, reservada: true, si: (r) => acepta(r, "festival"), pregunta: "¿Cuánto tocas en un festival y desde cuánto cobras?", ayuda: "Lo menos que cobrarías. De ahí se sube según el lugar y el viaje.", campos: [
        { id: "con", tipo: "una", etiqueta: "¿Cómo vas a un festival?", falta: "decir cómo vas a un festival", columnas: 4, pelon: true, opciones: Object.values(FORMATOS), sin: (r, o) => !ofrece(r, Object.keys(FORMATOS).find((f) => FORMATOS[f] === o)) },
        { id: "minutos", tipo: "una", etiqueta: "Minutos", opciones: [["30 minutos", "30"], ["45 minutos", "45"], ["60 minutos", "60"], ["90 minutos", "90"]], pelon: true },
        { id: "pesos", tipo: "pesos", libre: true, etiqueta: "Desde, en pesos", rango: [1000, 500000] },
        { id: "euros", tipo: "euros", libre: true, etiqueta: "Desde, en euros", rango: [100, 30000], si: enEuropa }] },
      { id: "festival_pide", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, "festival"), pregunta: "¿Qué arreglas con un festival además del pago?", campos: [
        { id: "cubre", tipo: "varias", etiqueta: "Te tienen que cubrir", falta: "decir qué te tienen que cubrir", columnas: 2, opciones: ["Viaje", "Hospedaje", "Comidas", "Traslados allá", "Ya va en lo que cobro"], sola: ["Ya va en lo que cobro"] },
        { id: "cerca", tipo: "una", etiqueta: "Si piden que no toques cerca antes ni después, ¿cuánto aceptas?", ayuda: "Lo que ya tenías cerrado no cuenta.", falta: "decir cuánto aceptas no tocar cerca", columnas: 2, opciones: ["Nada", "Hasta dos semanas", "Hasta un mes", "Hasta tres meses"] },
        { id: "discos", tipo: "una", etiqueta: "¿Vendes discos o playeras donde tocas?", falta: "decir si vendes discos o playeras", opciones: ["Sí", "Todavía no"] }] },
    ]],

    ["Empresas y gobierno", [
      { id: "clientes", tipo: "grupo", obligatoria: true, reservada: true, si: (r) => acepta(r, ...Object.keys(CLIENTES)), pregunta: "¿Cuánto cobras a empresas, gobierno y causas sociales?", ayuda: "Compáralo con una fiesta igual. Marca «Depende» si prefieres que te pregunten.",
        campos: [...comparado(CLIENTES, (r, id) => acepta(r, id), (id) => ["Igual", "Más", "Menos", "Depende", ...(id === "causa" ? ["Gratis"] : [])]),
          { id: "gratis", tipo: "varias", etiqueta: "Si es gratis, ¿qué te cubren?", falta: "decir qué te cubren si es gratis", columnas: 2, opciones: ["El viaje", "El sonido", "El pago de mis músicos", "Nada"], sola: ["Nada"], si: (r, v) => acepta(r, "causa") && v.causa === "Gratis" },
          ...Object.entries({ redes: "Anunciar su evento en tus redes, desde", campana: "Salir en su campaña, desde", grabar: "Que graben o transmitan todo el show, desde" }).map(([id, etiqueta]) => ({ id, etiqueta, tipo: "pesos", libre: true, opcional: true, une: " ", rango: [500, 500000], si: (r) => acepta(r, "empresa") }))] },
    ]],

    ["Tus reglas", [
      { id: "fechas_altas", tipo: "varias", nombres: true, obligatoria: true, pregunta: "¿En qué fechas cobras más?", opciones: ["Ninguna", "14 de febrero", "Semana Santa", "10 de mayo", "Julio y agosto", "15 y 16 de septiembre", "Día de Muertos", "Posadas", "24 y 25 de diciembre", "31 de diciembre y 1 de enero"], sola: ["Ninguna"], campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto más?", falta: "decir cuánto más", opciones: ["25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => altasDe(v).length > 0, lee: (v) => masDe(v.cuanto, v.otro) },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje más?", falta: "decir el porcentaje", rango: [1, 300], callado: true, si: (r, v) => altasDe(v).length > 0 && v.cuanto === "Otro" },
        { id: "donde", tipo: "varias", etiqueta: "¿En qué lo cobras?", falta: "decir en qué lo cobras", columnas: 1, opciones: EN_QUE, sin: (r, o) => !EN_QUE_SI[o](r), si: (r, v) => altasDe(v).length > 0 && EN_QUE.filter((o) => EN_QUE_SI[o](r)).length > 1, lee: (v, r) => minuscula(v.donde.filter((o) => EN_QUE_SI[o]?.(r)).join(", ")) },
        { id: "distinta", opcional: true, etiqueta: "Si alguna es distinta, dinos cuál y cuánto", si: (r, v) => v.ops?.length > 1 }] },
      { id: "rebaja", tipo: "varias", obligatoria: true, reservada: true, pregunta: "¿Cuándo haces descuento?", ayuda: "Vale igual para todos los que cumplan. No se suman entre sí ni con lo que ya bajas por varias noches.", opciones: ["Nunca", "De lunes a jueves", "Si contratan dos fechas o más", "A quien ya me contrató antes"], sola: ["Nunca"], campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto?", falta: "decir cuánto", opciones: ["5 %", "10 %", "15 %", "20 %"], si: (r, v) => v.ops?.length > 0 && !v.ops.includes("Nunca") }] },
      { id: "espera", tipo: "una", obligatoria: true, reservada: true, pregunta: "¿Aceptas que te paguen después de tocar?", ayuda: "Lo piden sobre todo hoteles, empresas, festivales y gobiernos.", si: (r) => acepta(r, ...FIADO), opciones: ["No, todo antes de tocar", "Sí, si me dan la mitad antes", "Sí, aunque paguen todo después"], campos: [
        { id: "dias", tipo: "una", etiqueta: "¿Cuántos días esperas, como máximo?", falta: "decir cuántos días esperas", opciones: [["15 días", "15"], ["30 días", "30"], ["60 días", "60"]], si: (r, v) => /^Sí/.test(v.op) }] },
      { id: "no_hago", tipo: "varias", obligatoria: true, pregunta: "¿Qué prefieres no hacer?", ayuda: "Se avisa antes de que alguien aparte.", opciones: ["Nada de esto me molesta", "Actos o campañas políticas, de cualquier partido", "Anunciar tabaco o vapeo", "Anunciar alcohol", "Anunciar apuestas, aunque sí toque en un casino"], sola: ["Nada de esto me molesta"] },
      { id: "tabla", tipo: "tabla", obligatoria: true, pregunta: "Así quedan tus precios. ¿Están bien?", ayuda: "Si algo no está bien, toca «Corregir» en esa parte y vuelves aquí.", muestra: (r) => tabla(r).map(enRenglon), botones: ["Sí, están bien"] },
    ]],

    ["Agenda y viajes", [
      { id: "ocupado", tipo: "filas", obligatoria: true, pregunta: "¿Qué días ya tienes ocupados?", ayuda: "Los que no pongas aquí cuentan como libres. Anota tocadas, viajes, temporadas fuera y descanso, aunque falte mucho.",
        puesto: { filas: [{ que: PUBLICA, desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag" }] }, que: [[PUBLICA, "Tocada pública"], PRIVADA, EUROPA, DESCANSO],
        campos: [{ id: "semana", tipo: "varias", opcional: true, etiqueta: "¿Hay días de la semana en que no tocas?", columnas: 4, sola: ["Ninguno"], opciones: [...["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d) => [d, d.slice(0, 3)]), "Ninguno"], lee: (v) => minuscula(unir(v.semana.map((d, i) => (i ? minuscula(d) : d)))) }] },
      { id: "aviso", tipo: "grupo", obligatoria: true, pregunta: "¿Con cuántos días te tienen que avisar?", ayuda: "Cuenta el tiempo para juntar a tus músicos y llegar.", campos: porFormato({ tipo: "una", opciones: ["2 días", "1 semana", "15 días", "1 mes"] }) },
      { id: "sin_preguntar", tipo: "una", obligatoria: true, reservada: true, pregunta: "¿Confirmamos una fecha sin preguntarte?", ayuda: "Solo si ese día está libre y pagan el precio que pusiste aquí. Lo que sea gratis siempre se te pregunta.", opciones: ["Sí, confírmenla", PREGUNTENME],
        campos: [{ id: "quien", opcional: true, etiqueta: "Si no te encontramos, ¿quién decide por ti?", ayuda: "Pídele permiso antes de darnos su número.", si: (r, v) => !!v.op }, { id: "telefono", tipo: "telefono", opcional: true, etiqueta: "Su teléfono", une: " ", si: (r, v) => !!v.op && !!limpio(v.quien) }],
        aviso: { si: (r, v) => v.op === PREGUNTENME, texto: "Así nadie puede apartar en línea. Cada fecha espera hasta que contestes." } },
      { id: "viaje", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo viajas y qué se cobra?", ayuda: "Cuenta cuando el viaje se cobra aparte. Si diste un precio ya con el viaje, no se suma nada.", puesto: { mexico: "Puerto Escondido" }, campos: [
        { id: "mexico", etiqueta: "En México sales de", falta: "decir de dónde sales en México", une: " " },
        { id: "europa", etiqueta: "En Europa sales de", falta: "decir de dónde sales en Europa", une: " ", si: enEuropa },
        { id: "mueves", tipo: "varias", etiqueta: "¿Cómo te mueves?", falta: "decir cómo te mueves", columnas: 2, opciones: ["Coche propio", "Camioneta rentada", "Autobús", "Avión"] },
        { id: "boletos", tipo: "una", etiqueta: "Los boletos los compra", falta: "decir quién compra los boletos", une: " ", opciones: ["Quien me contrata", ["Yo, y me los pagan antes", "Yo, y me los pagan"]] },
        { id: "comidas", tipo: "pesos", opcional: true, etiqueta: "Si no les dan de comer, por persona al día", rango: [100, 3000] },
        { id: "camino", tipo: "una", etiqueta: "¿Cobras el día de camino?", falta: "decir si cobras el día de camino", opciones: ["No", "Sí"] },
        { id: "costo_camino", tipo: "pesos", etiqueta: "¿Cuánto por día?", falta: "decir cuánto por día de camino", rango: [200, 50000], si: (r, v) => v.camino === "Sí" },
        { id: "cuartos", tipo: "una", etiqueta: "Cuartos", falta: "decir cómo van los cuartos", columnas: 2, opciones: ["Uno por persona", "Compartidos"] }] },
      { id: "europa", tipo: "grupo", obligatoria: true, reservada: true, pregunta: "¿Cómo trabajas en Europa?", ayuda: "Sirve para avisar a tiempo si hay que hacer un trámite.", si: enEuropa, campos: [
        { id: "papeles", tipo: "una", etiqueta: "¿Con qué documentos?", falta: "decir con qué documentos", columnas: 1, opciones: ["Tengo nacionalidad de un país europeo", "Tengo residencia con permiso para trabajar", "Viajo con pasaporte mexicano y el permiso se arregla en cada contrato", "Prefiero hablarlo"] },
        { id: "cual", etiqueta: "¿De qué país y hasta cuándo vale?", falta: "decir de qué país", si: (r, v) => /^Tengo/.test(v.papeles) },
        { id: "con", tipo: "varias", etiqueta: "¿Con quién tocas allá?", falta: "decir con quién tocas allá", columnas: 1, opciones: ["Solo", "Con músicos que viven allá", "Con mis músicos de México"] },
        { id: "meses", tipo: "varias", etiqueta: "¿En qué meses sueles estar allá?", falta: "decir en qué meses estás allá", columnas: 4, sola: [CAMBIA], opciones: [...MESES.map((m) => [m, m.slice(0, 3)]), CAMBIA], lee: (v) => (v.meses.includes(CAMBIA) ? minuscula(CAMBIA) : minuscula(unir(MESES.filter((m) => v.meses.includes(m)).map((m, i) => (i ? minuscula(m) : m))))) },
        { id: "factura", tipo: "una", etiqueta: "Si un negocio de allá te pide factura", falta: "decir cómo facturas allá", columnas: 1, opciones: ["La doy desde México", "Estoy dado de alta en un país de allá", "La da una agencia, cooperativa u otra persona", "Nunca me la han pedido", "No sé"], si: (r) => acepta(r, "bar", "hotel", "casino", "festival", "empresa", "gobierno") },
        { id: "pais", etiqueta: "¿En cuál país?", opcional: true, si: (r, v) => /dado de alta/.test(v.factura) }] },
    ]],

    ["El trato", [
      confirmar("trato", "Este es el trato con quien te contrata. ¿Estás de acuerdo?", null, {
        muestra: (r) => ["Paga la mitad para apartar tu fecha y el resto una semana antes. Si no paga el resto, puedes no ir y cuenta como si cancelara.",
          "Tiene cinco días hábiles para arrepentirse y se le devuelve todo. La excepción es una cotización para un evento en los siguientes diez días hábiles.",
          "Después, si faltan más de 30 días, cambia la fecha o se le devuelve lo que pagó, menos lo que ya se haya pagado a otros, como boletos u hospedaje.",
          "Si faltan entre 30 y 8 días, pierde el anticipo. Si faltan 7 o menos, paga completo.",
          "Si lo impide algo que nadie puede evitar, como un huracán, o una enfermedad o un accidente comprobados, nadie paga de más. Se busca otra fecha o se le devuelve lo que pagó, menos lo ya pagado a otros.",
          ...(fia(r) ? ["Con negocios, festivales y gobiernos se puede acordar otra forma de pago, como ya contestaste."] : [])],
        enlace: ["/legal/terminos/", "Ver las condiciones completas"], botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("trato_cancelas", "Esto pasa si cancelas tú. ¿Estás de acuerdo?", [
        "Si te enfermas o tienes un accidente y lo puedes comprobar, no pagas nada de más. Se busca otra fecha o se le devuelve su dinero.",
        "Si cancelas por otra causa tuya, se le devuelve todo lo que pagó y además le pagas una parte del precio, la misma que pagaría esa persona por cancelar con ese tiempo y nunca menos del 20 %.",
        "Con más de 30 días, el 20 %. Entre 30 y 8 días, la mitad. Con 7 días o menos, el precio completo.",
        "Por ejemplo, si el evento cuesta $10,000 y cancelas cinco días antes, se le devuelve lo que pagó y le pagas otros $10,000.",
        "Si la presentación sale mal por algo tuyo, se le regresa al menos el 20 % de lo que pagó. En los dos casos puede pedir también que le pagues otros daños."],
        { botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("trato_lugar", "Esto lo pone quien te contrata. ¿Falta algo?", null, {
        muestra: (r) => ["Un lugar seguro, protegido de la lluvia, con buena corriente y acceso para el equipo.",
          "Los permisos del lugar, lo que cobre por dejar entrar a músicos de fuera y los derechos de autor por tocar música en público.",
          "Agua, y un espacio con sombra y baño para esperar.",
          "Dónde estacionarse cerca de la descarga.", elSonido(r)],
        botones: ["Está completo", "Agregar o quitar"], corregir: "¿Qué agregamos o quitamos?" }),
      confirmar("trato_trabajo", "Así funcionaría de ahora en adelante. ¿Estás de acuerdo?", [
        "Todo se cotiza, se aparta y se paga en tu página. Los pagos los recibe Sistemas Digitales por encargo tuyo, como dicen las condiciones. Si alguien te busca por fuera, le mandas el enlace.",
        "Antes de decir que sí a otra cosa, avisas para bloquear ese día. Lo que ya tenías cerrado sigue como lo acordaste.",
        "Tocas en un solo evento por día. Si es en otra parte de México, tampoco se aparta en línea el día de antes ni el de después.",
        "No tienes trato con nadie para que solo esa persona o agencia te pueda contratar, ni en México ni en Europa.",
        "Tú les pagas a tus músicos y todos tienen 18 años o más. Si te falta uno, llevas a otro que toque lo mismo.",
        "Si se empieza tarde por causa de quien organiza, terminas a la hora acordada o te paga la hora extra.",
        "Puedes parar la música si hay riesgo para la gente o para el equipo."],
        { enlace: ["/legal/terminos/", "Ver las condiciones completas"], botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("permiso", "Así se usan tu imagen y tu música. ¿Das permiso?", [
        "Tu página usa tu nombre, tu logotipo, tus fotos, tus videos y avances de tus canciones, también para anunciar tus presentaciones.",
        "Quien te contrata puede anunciar esa fecha con tu nombre, tu logotipo y una foto. La gente puede grabarte con su teléfono para uso personal.",
        "Grabarte de forma profesional, transmitirte en vivo o usarte en publicidad se acuerda antes, por escrito, y se cobra aparte.",
        "Nadie puede imitar tu voz o tu imagen con inteligencia artificial sin tu permiso por escrito.",
        "Tú puedes publicar partes de tus presentaciones sin mostrar de cerca a los invitados. Si en una fiesta te piden no publicar nada, no publicas.",
        "Si quieres retirar algo de tu página, avisas y se quita."],
        { botones: ["Sí, doy permiso", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
    ]],

    ["Papeles y avisos", [
      { id: "factura", tipo: "una", obligatoria: true, pregunta: "¿Das factura?", ayuda: "El IVA va dentro del precio que pusiste. Si son $11,600, $10,000 son de tu trabajo y $1,600 de IVA. El total no sube.", opciones: [...DADO_DE_ALTA, "No estoy dado de alta", "No sé"],
        campos: [{ id: "papeles", tipo: "varias", opcional: true, suelto: true, etiqueta: "¿Cuáles de estos papeles ya tienes?", ayuda: "Los piden empresas y algunos hoteles, aunque sea para una boda. No se publican y, si falta alguno, no pasa nada.", columnas: 1, sola: ["Ninguno todavía", "No sé qué son"],
          opciones: ["Constancia del SAT de que voy al corriente", "Estado de cuenta a mi nombre", "Comprobante de domicilio", "Seguro por daños a otras personas", "Registro REPSE", "Ninguno todavía", "No sé qué son"] }],
        aviso: { si: (r, v) => DADO_DE_ALTA.includes(v.op), texto: "Al terminar, mándale a Emi tu Constancia de Situación Fiscal en PDF. Trae tus datos completos y así no los escribes." } },
      { id: "contacto", tipo: "grupo", obligatoria: true, reservada: true, pregunta: "¿Dónde te avisamos a ti?", ayuda: "Esto no se publica. A quien ya pagó, Emi le pasa un día antes el teléfono que digas para ese día.", campos: [
        { id: "whatsapp", tipo: "telefono", etiqueta: "WhatsApp", falta: "el WhatsApp", une: " ", autocompletar: "tel" },
        { id: "correo", tipo: "correo", etiqueta: "Correo", falta: "el correo", une: " ", autocompletar: "email" },
        { id: "dia", tipo: "una", etiqueta: "El día del evento, ¿a quién llaman?", falta: "decir a quién llaman el día del evento", opciones: ["A mí", "A alguien que va conmigo"] },
        { id: "acompana", etiqueta: "¿Quién y en qué número?", falta: "decir quién y en qué número", si: (r, v) => v.dia === "A alguien que va conmigo" },
        { id: "idiomas", tipo: "varias", etiqueta: "¿En qué idiomas hablas con quien te contrata?", falta: "decir en qué idiomas hablas", columnas: 3, opciones: ["Español", "Inglés", "Francés", "Neerlandés", "Italiano", "Otro"], lee: (v) => minuscula(unir(v.idiomas.map((x, i) => (x === "Otro" ? minuscula(limpio(v.otro)) || "otro" : i ? minuscula(x) : x)))) },
        { id: "otro", etiqueta: "¿Cuál otro?", falta: "decir qué otro idioma", callado: true, si: (r, v) => v.idiomas?.includes("Otro") }] },
      { id: "domicilio", tipo: "grupo", obligatoria: true, pregunta: "¿Qué domicilio ponemos?", ayuda: "La ley pide que se vea antes de pagar, así que queda a la vista de cualquiera en tu página y sale en cada cotización. Si no quieres dar el de tu casa, pon otro donde puedas recibir avisos.", campos: [
        { id: "completo", tipo: "largo", etiqueta: "Calle y número, colonia, municipio, estado y código postal", autocompletar: "street-address", maximo: 300, lee: (v) => limpio(v.completo), pelon: true,
          revisa: (t) => (/\b\d{5}\b/.test(t) ? "" : "Falta el código postal.") }] },
    ]],

    ["Tu página y tu música", [
      { id: "fotos", tipo: "grupo", obligatoria: true, pregunta: "¿Quién te tomó estas fotos?", ayuda: "Para poner su nombre. Si no te acuerdas o alguna no se debe usar, dilo aquí.",
        fotos: [["/images/vicente-portada-760.webp", "Vicente riendo frente al micrófono con luz morada"], ["/images/vicente-foro-760.webp", "Vicente cantando en un escenario de luz verde"],
          ["/images/vicente-acordeon-800.webp", "Vicente cantando con acordeón bajo una carpa"], ["/images/formato-grupo-800.webp", "Vicente con su banda en la playa al atardecer"],
          ["/images/formato-solo.webp", "Vicente riendo con su guitarra en el escenario"], ["/images/parada-mallorca.webp", "Vicente cantando de blanco con su grupo al aire libre"]],
        campos: [{ id: "quien", tipo: "largo", etiqueta: "Quién las tomó", falta: "decir quién las tomó", pelon: true, lee: (v) => limpio(v.quien) },
          { id: "permiso", tipo: "una", etiqueta: "¿Te dieron permiso de usarlas?", falta: "decir si te dieron permiso", opciones: ["Sí, todas", "No de todas", "No sé"] }] },
      { id: "presumir", tipo: "texto", pregunta: "¿Qué dos o tres lugares quieres que mencionemos?", ayuda: "Donde ya hayas tocado, con nombre, ciudad y año." },
      { id: "intereses", tipo: "varias", pregunta: "Además de tocar en vivo, ¿qué te interesa?", opciones: ["Cantar o tocar en la grabación de otro artista", "Escribir canciones por encargo", "Poner mis canciones en cine, series o anuncios", "Firmar con una disquera o distribuidora", "Abrir conciertos o salir de gira con otro artista", "Solo tocar en vivo"], sola: ["Solo tocar en vivo"] },
      { id: "derechos", tipo: "grupo", obligatoria: true, reservada: true, pregunta: "¿Quién tiene derechos sobre tu música?", ayuda: "Es lo primero que revisa una disquera o quien quiere usar una canción.", si: (r) => marco(r.intereses, /grabación|cine|disquera/), campos: [
        { id: "letra", tipo: "una", etiqueta: "Tus canciones las escribiste", falta: "decir quién las escribió", columnas: 1, opciones: ["Yo solo", "Algunas con alguien más", "Algunas son de otros"] },
        { id: "con", opcional: true, etiqueta: "¿Cuáles y con quién?", si: (r, v) => /^Algunas/.test(v.letra) },
        { id: "sube", opcional: true, etiqueta: "¿Con qué empresa subes tu música y hasta cuándo?" },
        { id: "cencalli", tipo: "una", etiqueta: "¿De quién es lo que salió con Cencalli Music?", falta: "decir de quién es lo de Cencalli Music", columnas: 2, opciones: ["Mío", "De ellos", "De los dos", "No sé"] },
        { id: "sin_voz", tipo: "una", etiqueta: "¿Tienes versiones sin voz?", falta: "decir si tienes versiones sin voz", opciones: ["Sí, de casi todas", "De algunas", "No"] },
        { id: "sacm", tipo: "una", etiqueta: "¿Estás en la SACM?", falta: "decir si estás en la SACM", opciones: ["Sí", "No", "No sé"] }] },
      { id: "algo_mas", tipo: "texto", pregunta: "¿Hay algo que no preguntamos y debamos saber?", ayuda: "También dilo aquí si hay algo que no quieras que salga en tu página." },
    ]],
  ];
  const PREGUNTAS = PARTES.flatMap(([parte, lista]) => lista.map((p) => ({ parte, ...p })));

  /* ---------- Qué aplica y qué falta ---------- */
  const aplica = (p, r = {}) => !p.si || !!p.si(r);
  const camposDe = (p, r, v) => (p.campos || []).filter((c) => !c.si || c.si(r, v || {}));
  const puesto = (c, v) => (Array.isArray(v?.[c.id]) ? v[c.id].length > 0 : !!limpio(v?.[c.id]));
  /* Orden en que se guarda no importa: se compara lo que dice. */
  const vigente = (p, v, r) => !p.muestra || JSON.stringify(v.dato) === JSON.stringify(p.muestra(r));
  const FALTA_FECHA = (f) => !f.que || !esDia(f.desde);

  /* Qué le falta a una obligatoria, en palabras; vacío si está completa, no aplica o es opcional. */
  function leFalta(p, r = {}) {
    if (!p.obligatoria || !aplica(p, r)) return "";
    const v = r[p.id], nada = "Sin contestar";
    if (v == null) return nada;
    if (p.tipo === "texto") return limpio(v) ? "" : nada;
    if (p.tipo === "confirma" || p.tipo === "tabla") {
      if (v.ok === true) return vigente(p, v, r) ? "" : "Algo cambió después de que dijiste que sí. Revísalo otra vez.";
      return limpio(v.texto) ? "" : v.ok === false ? "Falta decir qué cambiamos." : nada;
    }
    const campos = camposDe(p, r, v), faltan = campos.filter((c) => !c.opcional && !puesto(c, v));
    if (p.tipo === "una" ? !v.op : p.tipo === "varias" ? !v.ops?.length : p.tipo === "grupo" ? faltan.length === campos.length : !v.filas) return nada;
    const partes = faltan.map((c) => c.falta || c.etiqueta);
    if (p.tipo === "filas" && v.filas.some(FALTA_FECHA)) partes.unshift("completar una fecha");
    return partes.length ? `Falta ${unir(partes)}.` : "";
  }

  /* ---------- Dudas: se preguntan una vez y no impiden seguir ---------- */
  const SIGUE = "Si está bien, sigue.";
  const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  /* Devuelve [{ campo, texto }]. El campo de una fila es «desde-0». */
  function dudas(p, r = {}) {
    const v = r[p.id], lista = [], hay = {};
    if (!v || typeof v !== "object") return lista;
    const di = (campo, texto) => { if (!lista.some((x) => x.campo === campo)) lista.push({ campo, texto }); };
    for (const c of camposDe(p, r, v)) {
      const t = limpio(v[c.id]);
      if (!t || t === PREGUNTEN || c.opciones) continue;
      if (c.revisa?.(t)) di(c.id, c.revisa(t));
      if (c.tipo === "correo" && !CORREO.test(t)) di(c.id, "Ese correo no está completo.");
      if (c.tipo === "telefono" && t.replace(/\D/g, "").length < 10) di(c.id, "A ese número le faltan dígitos.");
      if (!c.rango) continue;
      const [minimo, maximo] = c.rango, moneda = { pesos: "mxn", euros: "eur" }[c.tipo];
      const n = moneda ? cantidad(t) : c.tipo === "horas" ? horas(t) : numero(t);
      if (!n) di(c.id, moneda ? "Escribe solo la cantidad, por ejemplo 8000." : "Escribe solo el número.");
      else if (moneda && n < minimo) di(c.id, `¿${n === 1 ? "Es" : "Son"} ${dinero(n, moneda)}? Revisa que no falte un cero. ${SIGUE}`);
      else if (moneda && n > maximo) di(c.id, `¿Son ${dinero(n, moneda)}? Revisa que no sobre un cero. ${SIGUE}`);
      else if (n < minimo || n > maximo) di(c.id, `¿${n === 1 ? "Es" : "Son"} ${n}? ${SIGUE}`);
      else hay[c.id] = n;
    }
    /* Un cero de más o de menos también se nota al comparar un formato con otro, o con el mismo en la costa. */
    if (/^precio_|^hora_extra/.test(p.id)) {
      const van = Object.keys(FORMATOS).filter((f) => hay[f]), moneda = p.id === "precio_europa" ? "eur" : "mxn";
      van.forEach((a, i) => van.slice(i + 1).forEach((b) => {
        if (hay[a] >= 3 * hay[b]) di(a, `${FORMATOS[a]} sale más caro que ${minuscula(FORMATOS[b])}. Revisa los ceros. ${SIGUE}`);
        else if (hay[b] >= 12 * hay[a]) di(b, `De ${dinero(hay[a], moneda)} a ${dinero(hay[b], moneda)} hay mucha diferencia. Revisa los ceros. ${SIGUE}`);
      }));
      for (const f of van) {
        const costa = precioDe(r, "costa", f) / 100;
        if (!costa) continue;
        if (p.id === "precio_mexico" && (hay[f] >= 8 * costa || hay[f] < costa / 2)) di(f, `En la costa pusiste ${dinero(costa)}. Revisa los ceros. ${SIGUE}`);
        if (p.id === "hora_extra" && hay[f] > costa) di(f, `La hora extra sale más cara que toda la fiesta, que cuesta ${dinero(costa)}. ${SIGUE}`);
      }
    }
    if (p.tipo === "filas") (v.filas || []).forEach((f, i) => {
      if (!f.que) di(`que-${i}`, "Falta decir qué es.");
      else if (!esDia(f.desde)) di(`desde-${i}`, "Falta el día.");
      else if (variosDias(f) && esDia(f.hasta) && f.hasta < f.desde) di(`hasta-${i}`, "Termina antes de empezar. Revisa las fechas.");
    });
    return lista;
  }

  /* ---------- Precios ---------- */
  /* Centavos, o null si no lo ofrece, no lo contestó o prefiere que le pregunten. */
  function precioDe(r, zona, f) {
    const v = r[`precio_${zona}`];
    if (!v || !conFiesta(r) || !ofrece(r, f) || (zona !== "costa" && v.op !== FIJO)) return null;
    return Math.round((cantidad(v[f]) || 0) * 100) || null;
  }
  /* Pesos por hora extra en la costa. Los calculados suben a la siguiente decena. */
  function extraDe(r, f, regla = op(r, "hora_extra")) {
    if (!ofrece(r, f)) return null;
    if (!EXTRA[regla]) return regla ? cantidad(r.hora_extra?.[f]) || null : null;
    const precio = precioDe(r, "costa", f), h = horasDe(r, f);
    return precio && h ? Math.ceil(Math.round((precio / 100 / h) * EXTRA[regla] * 100) / 1000) * 10 : null;
  }
  /* Por cuánto se multiplica el precio: «25 %» más es 1.25 y 20 % menos es 0.8. Null si no se sabe. */
  function factor(cuanto, otro, menos) {
    const n = cuanto === "El doble" ? 100 : numero(cuanto === "Otro" ? otro : cuanto);
    return !n || (menos && n >= 100) ? null : 1 + (menos ? -n : n) / 100;
  }
  const masDe = (cuanto, otro) => (cuanto === "El doble" ? "el doble" : factor(cuanto, otro) ? `${numero(cuanto === "Otro" ? otro : cuanto)} % más` : "más, sin decir cuánto");
  const factorCliente = (v, c) => (v?.[c] === "Más" ? factor(v[`${c}_mas`], v[`${c}_otro`]) : v?.[c] === "Menos" ? factor(v[`${c}_menos`], v[`${c}_otro`], true) : v?.[c] === "Igual" ? 1 : null);
  function clienteEn(v, c) {
    if (v?.[c] === "Más") return masDe(v[`${c}_mas`], v[`${c}_otro`]);
    if (v?.[c] === "Menos") return factorCliente(v, c) ? `${numero(v[`${c}_menos`] === "Otro" ? v[`${c}_otro`] : v[`${c}_menos`])} % menos` : "menos, sin decir cuánto";
    return { Igual: "lo mismo", Depende: "según el caso", Gratis: "gratis" }[v?.[c]] || "";
  }
  const bajaDe = (v) => { const n = numero(v?.baja === "Otro" ? v.otro : v?.baja); return v?.baja === "Nada" ? "nada" : n ? `${n} %` : ""; };
  /* Centavos por una noche en un bar, un hotel o un casino. */
  const nocheDe = (r, f) => (deNoche(r) && ofrece(r, f) && Math.round((cantidad(r.precio_noche?.[f]) || 0) * 100)) || null;
  const fechasAltas = (r) => altasDe(r.fechas_altas);
  /* En qué cobra más esas fechas; vacío si es en todo lo que hace o no lo dijo. */
  const soloEn = (r) => { const hace = EN_QUE.filter((x) => EN_QUE_SI[x](r)), dijo = hace.filter((x) => Array.isArray(r.fechas_altas?.donde) && r.fechas_altas.donde.includes(x)); return dijo.length < hace.length ? dijo.map(minuscula) : []; };
  function elSonido(r) {
    const pide = (r.tecnica?.ops || []).filter((x) => x !== LISTA_TECNICA).map(minuscula), lista = r.tecnica?.ops?.includes(LISTA_TECNICA);
    return `El sonido, cuando no lo llevas tú${pide.length ? `, con ${unir(pide)}${lista ? ", y lo que diga tu lista técnica" : ""}` : lista ? ", según tu lista técnica" : ""}.`;
  }

  /* ¿Aceptó cobrarle a algún negocio después de tocar? */
  const fia = (r) => (acepta(r, ...FIADO) && /^Sí/.test(op(r, "espera") || "")) || (acepta(r, "bar") && !!r.pago_noche?.cuando && r.pago_noche.cuando !== "Antes de tocar");

  const enFormato = (f) => ({ Solo: ", solo", "Dúo": ", a dúo", "Trío": ", en trío", Banda: ", con banda" }[f] || "");

  /* La tabla que aprueba: grupos con la pregunta de donde sale cada uno. [etiqueta, valor]; un texto suelto es un renglón entero. */
  function tabla(r) {
    const suyos = Object.keys(FORMATOS).filter((f) => ofrece(r, f)), falta = "Falta contestar", grupos = [];
    const zona = (z, moneda) => suyos.map((f) => [FORMATOS[f], precioDe(r, z, f) ? dinero(precioDe(r, z, f) / 100, moneda) : limpio(r[`precio_${z}`]?.[f]) === PREGUNTEN ? "Que te pregunten" : falta]);
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : limpio(v) === PREGUNTEN ? "Que te pregunten" : falta);
    const lejos = (z, moneda) => ({ [FIJO]: () => zona(z, moneda), [FIJO_Y_VIAJE]: () => [...suyos.map((f) => [FORMATOS[f], monto(r[`precio_${z}`][f], moneda)]), "Más el viaje"], [MAS_VIAJE]: () => ["Lo de la costa más el viaje"], [CADA_VEZ]: () => ["Que te pregunten cada vez"], [SIN_EUROPA]: () => ["Por ahora no tocas allá"] }[op(r, `precio_${z}`)]?.() || [falta]);
    const fuera = (x) => ({ [PREGUNTEN]: "Que te pregunten", "No voy": "No vas" }[x] || limpio(x) || falta);
    const altas = fechasAltas(r), v = r.clientes, masAltas = factor(r.fechas_altas?.cuanto, r.fechas_altas?.otro);
    if (conFiesta(r)) grupos.push(
      { titulo: "Cuánto tocas en una fiesta", ir: "horas", filas: suyos.map((f) => [FORMATOS[f], horasDe(r, f) ? enHoras(horasDe(r, f)) : falta]) },
      { titulo: "Una fiesta en la costa", ir: "precio_costa", filas: zona("costa", "mxn") },
      { titulo: "Cada hora extra", ir: "hora_extra", filas: !op(r, "hora_extra") ? [falta] : [...(EXTRA[op(r, "hora_extra")] ? [op(r, "hora_extra")] : []), ...suyos.filter((f) => extraDe(r, f)).map((f) => [FORMATOS[f], dinero(extraDe(r, f))])] },
      ...(acepta(r, "personas") ? [{ titulo: "Serenatas y visitas cortas", ir: "cortas", filas: !r.cortas?.ops?.length ? [falta] : conCortas(r) ? [...["solo", "duo", "trio"].filter((f) => ofrece(r, f)).map((f) => [FORMATOS[f], monto(r.cortas[f], "mxn")]), ["Fuera de la costa", fuera(r.cortas.fuera)]] : ["No haces"] }] : []),
      { titulo: "Una fiesta en otra parte de México", ir: "precio_mexico", filas: lejos("mexico", "mxn") },
      { titulo: "Una fiesta en Europa", ir: "precio_europa", filas: lejos("europa", "eur") });
    if (deNoche(r)) grupos.push(
      { titulo: `Una noche en ${UNO[lugarDe(r)]}${limpio(r.noche?.horas) ? `, ${r.noche.horas}` : ""}`, ir: "precio_noche", filas: [...suyos.map((f) => [FORMATOS[f], monto(r.precio_noche?.[f], "mxn")]),
        ...["hotel", "casino"].filter((x) => acepta(r, x) && lugarDe(r) !== x).map((x) => [mayuscula(UNO[x].replace(/^un /, "")), mayuscula(clienteEn(r.precio_noche, x)) || falta]), ["En otra parte de México", fuera(r.precio_noche?.mexico)], ...(enEuropa(r) ? [["En Europa, desde", monto(r.precio_noche?.euros, "eur")]] : [])] },
      { titulo: "Varias noches en un mismo lugar", ir: "noches", filas: [!op(r, "noches") ? falta : op(r, "noches") === "No" ? "No tocas así" : bajaDe(r.noches) === "nada" ? "Cada noche cuesta lo mismo" : bajaDe(r.noches) ? `Cada noche baja ${bajaDe(r.noches)}` : falta] });
    if (acepta(r, "festival")) grupos.push({ titulo: `En un festival${enFormato(r.festival?.con)}, desde`, ir: "festival", filas: [["En pesos", monto(r.festival?.pesos, "mxn")], ...(enEuropa(r) ? [["En euros", monto(r.festival?.euros, "eur")]] : [])] });
    const otros = Object.keys(CLIENTES).filter((c) => acepta(r, c));
    if (otros.length) grupos.push({ titulo: "Comparado con una fiesta", ir: "clientes", filas: otros.map((c) => [CLIENTES[c], mayuscula(clienteEn(v, c)) || falta]) });
    grupos.push({ titulo: "Fechas en que cobras más", ir: "fechas_altas", ...(altas.length && soloEn(r).length && { nota: `Solo en ${unir(soloEn(r))}.` }), filas: altas.length ? altas.map((x) => [x, r.fechas_altas.cuanto ? mayuscula(masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)) : falta]) : [r.fechas_altas?.ops?.length ? "Ninguna" : falta] });
    // Un caso con las dos reglas juntas, para que el total no sorprenda.
    const enFiestas = !soloEn(r).length || soloEn(r).includes("fiestas y eventos");
    const c = enFiestas && otros.find((x) => ![1, null].includes(factorCliente(v, x))), f = ["duo", "solo", "trio", "banda"].find((x) => precioDe(r, "costa", x));
    if (c && f && altas.length && masAltas) grupos.push({ titulo: "Un ejemplo", nota: "Primero cuenta quién te contrata y luego la fecha.", filas: [[`${CLIENTES[c]}, ${minuscula(FORMATOS[f])}, ${minuscula(ultimo(altas))}`, dinero(Math.round((precioDe(r, "costa", f) / 100) * factorCliente(v, c) * masAltas))]] });
    return grupos;
  }
  const enRenglon = (g) => `${g.titulo}. ${g.filas.map((x) => (Array.isArray(x) ? `${x[0]} ${minuscula(x[1])}` : x)).join(", ")}.${g.nota ? ` ${g.nota}` : ""}`;

  /*
   * Precios que contestó, para el panel: { formatos: { solo: { horas, musicos } | null… }, precios: { costa: { solo: centavos | null… }, mexico, europa }, notas: [], sonido }.
   * Null si no puso ninguno ni hay nada que anotar. Si no toca en fiestas de personas, sus precios van solo en «notas»: la portada es para ellas. «horas» y «musicos» quedan en null si no los dijo. Europa va en euros. Lo que no es un precio fijo va en «notas».
   */
  function tarifasDe(r) {
    r ||= {};
    const claves = Object.keys(FORMATOS), dijo = r.formatos?.ops?.length > 0;
    const precios = Object.fromEntries(["costa", "mexico", "europa"].map((z) => [z, Object.fromEntries(claves.map((f) => [f, precioDe(r, z, f)]))]));
    const hay = claves.some((f) => precios.costa[f] || precios.mexico[f] || precios.europa[f]), portada = acepta(r, "personas");
    if (!hay && !(r.quien?.ops?.length && (claves.some((f) => nocheDe(r, f)) || cantidad(r.festival?.pesos)))) return null;
    const suyos = claves.filter((f) => (dijo ? ofrece(r, f) : precios.costa[f] || precios.mexico[f] || precios.europa[f]));
    const musicos = { solo: 1, duo: 2, trio: 3, banda: numero(r.formatos?.cuantos) };
    const formatos = Object.fromEntries(claves.map((f) => [f, suyos.includes(f) ? { horas: horasDe(r, f), musicos: musicos[f] } : null]));
    const nombres = (lista) => unir(lista.map((f) => minuscula(FORMATOS[f]))), notas = [];
    const lugares = (r.zona_costa?.ops || []).filter((x) => x !== "Solo Puerto Escondido");
    if (r.zona_costa?.ops?.length) notas.push(lugares.length ? `El precio de la costa también vale en ${lugares.join(", ")}.` : "El precio de la costa vale solo en Puerto Escondido.");
    if (limpio(r.zona_costa?.resto)) notas.push(r.zona_costa.resto === "No voy" ? "A los demás lugares de la costa no va." : `En los demás lugares de la costa cobra ${minuscula(r.zona_costa.resto)}.`);
    const alcanza = limpio(r.sonido?.personas) ? ` Alcanza para ${limpio(r.sonido.personas)} personas.` : "", costo = cantidad(r.sonido?.costo);
    // Con el sonido en unos formatos sí y en otros no, una sola respuesta para todos sería falsa.
    const llevan = LLEVA.includes(op(r, "sonido")) && r.sonido.con?.length ? suyos.filter((f) => r.sonido.con.includes(FORMATOS[f])) : suyos;
    // Tampoco se promete si a otra parte de México o a Europa no lo lleva.
    const lejos = LLEVA.includes(op(r, "sonido")) ? [["mexico", "a otra parte de México"], ["europa", "a Europa"]].filter(([z]) => r[`precio_${z}`]?.sonido === NO_LLEVO && claves.some((f) => precios[z][f])) : [];
    const parejo = llevan.length === suyos.length && !lejos.length;
    if (conFiesta(r) && op(r, "sonido") && llevan.length < suyos.length) notas.push(`Lleva su sonido solo en ${nombres(llevan) || "otros formatos"}.`);
    for (const [, donde] of conFiesta(r) ? lejos : []) notas.push(`No lleva su sonido ${donde}.`);
    if (conFiesta(r) && op(r, "sonido")) notas.push({ [YA_EN_MI_PRECIO]: `El precio incluye su sonido.${alcanza}`, [APARTE]: `Su sonido se cobra aparte${costo ? `, ${dinero(costo)}` : ""}.${alcanza}`, [QUIEN_CONTRATA]: "El sonido lo pone quien contrata." }[op(r, "sonido")]);
    if (!portada) for (const [z, donde, moneda] of [["costa", "Un evento en la costa", "mxn"], ["mexico", "Un evento en otra parte de México", "mxn"], ["europa", "Un evento en Europa", "eur"]]) {
      const l = suyos.filter((f) => precios[z][f]).map((f) => `${minuscula(FORMATOS[f])} ${dinero(precios[z][f] / 100, moneda)}`);
      if (l.length) notas.push(`${donde}, ${unir(l)}.`);
    }
    const pregunten = (z) => suyos.filter((f) => limpio(r[`precio_${z}`]?.[f]) === PREGUNTEN);
    for (const [z, donde] of [["costa", "en la costa"], ["mexico", "en otra parte de México"], ["europa", "en Europa"]]) {
      if (!conFiesta(r)) break;
      const o = op(r, `precio_${z}`);
      if ((z === "costa" || o === FIJO) && pregunten(z).length) notas.push(`${mayuscula(nombres(pregunten(z)))} ${donde}, que le pregunten.`);
      else if (o === CADA_VEZ) notas.push(`${mayuscula(donde)}, que le pregunten cada vez.`);
      else if (o === SIN_EUROPA) notas.push("Por ahora no toca en Europa.");
      else if (o === FIJO_Y_VIAJE) { const l = suyos.filter((f) => cantidad(r.precio_europa[f])).map((f) => `${minuscula(FORMATOS[f])} ${dinero(cantidad(r.precio_europa[f]), "eur")}`); notas.push(`En Europa cobra ${l.length ? `${unir(l)}, ` : "un precio fijo "}más el viaje.`); }
      else if (o && o !== FIJO) notas.push(`${mayuscula(donde)} cobra lo de la costa más el viaje.`);
    }
    const regla = conFiesta(r) && op(r, "hora_extra"), extras = suyos.filter((f) => extraDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f))}`);
    if (regla) notas.push(`Hora extra${EXTRA[regla] ? `, ${minuscula(regla)}` : ""}.${extras.length ? ` En la costa, ${unir(extras)}.` : ""}`);
    if (fechasAltas(r).length) notas.push(`Cobra ${masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)} en ${fechasAltas(r).join(", ")}.${soloEn(r).length ? ` Solo en ${unir(soloEn(r))}.` : ""}`);
    const suyosClientes = Object.keys(CLIENTES).filter((c) => acepta(r, c)), iguales = suyosClientes.filter((c) => r.clientes?.[c] === "Igual").map((c) => minuscula(CLIENTES[c]));
    if (iguales.length) notas.push(`Al mismo precio que una fiesta, ${iguales.join(", ")}.`);
    for (const c of suyosClientes) if (r.clientes?.[c] && r.clientes[c] !== "Igual") notas.push(`${CLIENTES[c]}, ${clienteEn(r.clientes, c)}${c === "causa" && r.clientes.causa === "Gratis" && r.clientes.gratis?.length ? (r.clientes.gratis.includes("Nada") ? ", sin que le cubran nada" : `, y le cubren ${unir(r.clientes.gratis.map(minuscula))}`) : ""}.`);
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : "");
    const enOtro = (v, donde) => ({ [FUERA[0]]: ` ${donde}, lo mismo más el viaje.`, [PREGUNTEN]: ` ${donde}, que le pregunten.`, "No voy": ` ${donde} no va.` }[v] || "");
    if (acepta(r, "personas") && conCortas(r)) {
      const l = ["solo", "duo", "trio"].filter((f) => ofrece(r, f) && cantidad(r.cortas[f])).map((f) => `${minuscula(FORMATOS[f])} ${monto(r.cortas[f])}`);
      notas.push(`${["Serenatas y visitas cortas", limpio(r.cortas.dura), l.length ? unir(l) : "que le pregunten el precio"].filter(Boolean).join(", ")}.${enOtro(r.cortas.fuera, "Fuera de la costa")}`);
    }
    if (acepta(r, "empresa")) for (const [id, que] of [["redes", "Anunciar un evento en sus redes"], ["campana", "Salir en una campaña"], ["grabar", "Que graben o transmitan todo el show"]]) if (monto(r.clientes?.[id])) notas.push(`${que}, desde ${monto(r.clientes[id])}.`);
    if (deNoche(r) && r.precio_noche) {
      const lista = suyos.filter((f) => nocheDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(nocheDe(r, f) / 100)}`);
      notas.push(`${[`Una noche en ${UNO[lugarDe(r)]}`, limpio(r.noche?.horas), lista.length ? unir(lista) : "que le pregunten el precio"].filter(Boolean).join(", ")}.${enOtro(r.precio_noche.mexico, "En otra parte de México")}`);
      if (r.noche?.sonido) notas.push(`Esa noche ${{ "El lugar": "el sonido lo pone el lugar", [YA_EN_MI_PRECIO]: "el sonido ya va en su precio", [APARTE]: `su sonido se cobra aparte${cantidad(r.noche.costo) || costo ? `, ${dinero(cantidad(r.noche.costo) || costo)}` : ""}` }[r.noche.sonido]}.`);
      if (enEuropa(r) && monto(r.precio_noche.euros)) notas.push(`Una noche en Europa, desde ${monto(r.precio_noche.euros, "eur")}.`);
      for (const x of ["hotel", "casino"]) if (acepta(r, x) && lugarDe(r) !== x && clienteEn(r.precio_noche, x)) notas.push(`Una noche en ${UNO[x]}, ${clienteEn(r.precio_noche, x)}.`);
    }
    if (deNoche(r) && ["Sí", "Solo por temporada"].includes(op(r, "noches"))) notas.push(`${["Varias noches en un mismo lugar", op(r, "noches") !== "Sí" && minuscula(op(r, "noches")), limpio(r.noches.semana) && `hasta ${r.noches.semana} por semana`, bajaDe(r.noches) && (bajaDe(r.noches) === "nada" ? "al mismo precio" : `${bajaDe(r.noches)} menos cada una`)].filter(Boolean).join(", ")}.`);
    if (acepta(r, "festival") && r.festival) {
      const desde = unir([monto(r.festival.pesos), enEuropa(r) && monto(r.festival.euros, "eur")].filter(Boolean));
      notas.push(`${[`En un festival${enFormato(r.festival.con)}`, limpio(r.festival.minutos), desde ? `desde ${desde}` : "que le pregunten el precio"].filter(Boolean).join(", ")}.`);
    }
    const nada = Object.fromEntries(claves.map((f) => [f, null]));
    return { formatos, precios: portada ? precios : { costa: { ...nada }, mexico: { ...nada }, europa: { ...nada } }, notas, sonido: { [YA_EN_MI_PRECIO]: "incluido", [APARTE]: "aparte", [QUIEN_CONTRATA]: "cliente" }[parejo && portada && op(r, "sonido")] || "" };
  }

  /* ---------- Días ocupados ---------- */
  /* Una tocada es un solo día; una temporada o un descanso pueden ser varios. */
  const variosDias = (f) => f.que === EUROPA || f.que === DESCANSO;
  /* [{ desde, hasta, que, lugar, ciudad }] en orden, solo con fechas que existen. Sin decir qué es, cuenta como privado para que no se anuncie. */
  function diasDe(r) {
    return (Array.isArray(r?.ocupado?.filas) ? r.ocupado.filas : []).filter((f) => esDia(f?.desde)).map((f) => {
      const hasta = variosDias(f) && esDia(f.hasta) ? f.hasta : f.desde, [a, b] = [f.desde, hasta].sort();
      return { desde: a, hasta: b, que: QUE[f.que] || "privado", lugar: f.que === PUBLICA || f.que === PRIVADA ? limpio(f.lugar) : "", ciudad: f.que === DESCANSO ? "" : limpio(f.ciudad) };
    }).sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
  }
  /* [cuándo, qué es y dónde] */
  const filaEn = (f) => [esDia(f.desde) ? mayuscula(dias(f.desde, variosDias(f) && esDia(f.hasta) ? f.hasta : "")) : "Falta el día",
    [f.que || "Falta decir qué es", ...(f.que === EUROPA ? [limpio(f.ciudad)] : f.que === DESCANSO ? [] : [limpio(f.lugar), limpio(f.ciudad)])].filter(Boolean).join(", ")];

  /* ---------- En palabras ---------- */
  function campoEn(c, v, r) {
    if (c.callado || !puesto(c, v)) return "";
    const t = limpio(v[c.id]), n = c.tipo === "pesos" || c.tipo === "euros" ? cantidad(t) : null;
    const valor = c.lee ? c.lee(v, r) : Array.isArray(v[c.id]) ? minuscula(v[c.id].join(", ")) : n ? dinero(n, c.tipo === "euros" ? "eur" : "mxn") : c.opciones || t === PREGUNTEN ? minuscula(t) : t;
    return c.pelon ? valor : c.etiqueta.endsWith("?") ? `${c.etiqueta} ${mayuscula(valor)}` : `${c.etiqueta}${c.une || ", "}${valor}`;
  }
  /* Respuesta en palabras; cadena vacía si no contestó o si ya no aplica. «r» son todas las respuestas. */
  function enPalabras(p, v, r = {}) {
    if (v == null || !aplica(p, r)) return "";
    if (p.tipo === "texto") return limpio(v);
    const renglones = [];
    if (p.tipo === "confirma" || p.tipo === "tabla") {
      const cuando = esDia(v.cuando?.slice?.(0, 10)) ? `, el ${dia(new Date(Date.parse(v.cuando) - 216e5).toISOString().slice(0, 10))}` : ""; // día en México
      if (v.ok === true) renglones.push(`${limpio(v.boton) || "Sí"}${cuando}.`, vigente(p, v, r) ? "" : "Después cambió algo y falta que lo vuelva a revisar.");
      else if (limpio(v.texto)) renglones.push(`Hay que cambiar algo. ${limpio(v.texto)}`);
      else if (v.ok === false) renglones.push("Hay que cambiar algo. Falta decir qué.");
    }
    if (p.tipo === "una") renglones.push(limpio(v.op));
    // Si alguna opción lleva coma, van una por renglón para que no se confundan.
    if (p.tipo === "varias" && Array.isArray(v.ops)) renglones.push(...(p.opciones.some((x) => x.includes(",")) ? v.ops : [v.ops.map((x, i) => (i && !p.nombres ? minuscula(x) : x)).join(", ")]));
    if (p.tipo === "filas" && Array.isArray(v.filas)) renglones.push(...(v.filas.length ? v.filas.map((f) => `${filaEn(f)[0]}, ${minuscula(filaEn(f)[1])}`) : ["Ningún día ocupado."]));
    // Un campo acompaña a su opción: sin ella no dice nada, salvo que sea «suelto».
    const elegida = p.tipo === "una" ? !!limpio(v.op) : p.tipo !== "varias" || !!v.ops?.length;
    renglones.push(...camposDe(p, r, v).filter((c) => elegida || c.suelto).map((c) => campoEn(c, v, r)));
    return renglones.filter(Boolean).join("\n");
  }

  /* Lo que va por WhatsApp al terminar: [cómo se le pide, cómo lo dice su mensaje]. */
  const porMandar = (r = {}) => [
    DADO_DE_ALTA.includes(op(r, "factura")) && ["Tu Constancia de Situación Fiscal en PDF", "mi Constancia de Situación Fiscal en PDF"],
    r.tecnica?.ops?.includes(LISTA_TECNICA) && ["Tu lista técnica", "mi lista técnica"],
    ["Las canciones de otros que más tocas. Con diez basta", "las canciones de otros que más toco"],
    ["De cinco a diez fotos recientes y nítidas, una con toda la banda, con el nombre de quien las tomó", "fotos recientes, una con toda la banda, con el nombre de quien las tomó"],
    ["Un video en vivo de dos o tres minutos que se oiga bien", "un video en vivo"],
  ].filter(Boolean);

  window.VD_PREGUNTAS = PREGUNTAS;
  window.VD_ENPALABRAS = enPalabras;
  window.VD_TARIFAS_DE = tarifasDe;
  window.VD_DIAS_DE = diasDe;
  /* Solo para /cuestionario/ y las pruebas. */
  window.VD_REGLAS = { aplica, camposDe, leFalta, dudas, tabla, porMandar, variosDias, filaEn, dias, esDia, cantidad, dinero, unir, PREGUNTEN, PUBLICA, PRIVADA, EUROPA };
})();
