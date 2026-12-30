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
 *   filas    → { filas: [{ que, desde, hasta, lugar, ciudad, hora, enlace, antes, despues }], …campos }
 *   texto    → "texto"
 * Tipos de campo: texto, largo, correo, telefono, numero, horas, pesos, euros (con «libre» aceptan «Que me pregunten»),
 * una y varias (con «opciones»: "texto" o ["texto", "cómo se ve"]; «sin» quita las que no le tocan). Lo escrito se guarda tal cual y se interpreta al leerlo.
 * «si(r, v)» decide si algo aplica; r son todas las respuestas y v la de esa pregunta. Lo que deja de aplicar se conserva, pero no se usa.
 * «basta»: con escribir ahí ya contestó, aunque no toque ninguna opción.
 * «dice»: cómo se lee una opción que no se deja pegar a la etiqueta. «callado»: su valor ya lo dice otro campo. «suelto»: cuenta aunque no se haya elegido ninguna opción. «puesto»: respuesta que ya viene escrita.
 * «borra»: es personal. No aparece en el panel y se borra del servidor después de usarse (functions/_cuestionario.js tiene la lista de lo que se queda).
 * «publica» (sí, o según sus respuestas): se avisa en la misma pregunta que sale en la página. «arriba»: lo que ya está acordado, antes de las opciones.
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
  const YA_EN_MI_PRECIO = "Yo, y ya va en mi precio", APARTE = "Yo, y se cobra aparte", QUIEN_CONTRATA = "Quien me contrata", LLEVA = [YA_EN_MI_PRECIO, APARTE];
  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"], CAMBIA = "Cambia cada año", NO_VOY = "No voy";
  const LISTA_TECNICA = "Ya tengo mi lista técnica y se la mando a Emi";
  const FIJO = "Un precio fijo, ya con el viaje", FIJO_Y_VIAJE = "Un precio fijo y el viaje aparte", MAS_VIAJE = "Mi precio de la costa más lo que cueste el viaje", CADA_VEZ = "Que me pregunten cada vez";
  const EN_MEXICO = "En otras partes de México", EN_EUROPA = "En Europa", SOLO_COSTA = "Solo en la costa", NO_AHI = "No toco ahí", SOLO_YO = "Solo yo", COMO_MEXICO = "Cobro como en el resto de México", COMO_EUROPA = "Lo mismo que en Europa", COMO_COSTA = "Lo mismo que en la costa";
  const EXTRA = { "Lo mismo que cada hora normal": 1, "La mitad más": 1.5, "El doble": 2 };
  /* Quién lo contrata. De aquí depende qué preguntas le tocan. */
  const QUIENES = { personas: "Personas para su fiesta", bar: "Bares y antros", hotel: "Hoteles y restaurantes", casino: "Casinos", festival: "Festivales y foros", empresa: "Empresas y marcas", gobierno: "Gobiernos y ayuntamientos", causa: "Causas sociales" };
  const UNO = { bar: "un bar", hotel: "un hotel o restaurante", casino: "un casino" }, CLIENTES = { empresa: "Empresa o marca", gobierno: "Gobierno o ayuntamiento", causa: "Causa social" };
  const PUBLICA = "Tocada abierta al público", PRIVADA = "Tocada privada", EUROPA = "Temporada en Europa", DESCANSO = "Viaje o descanso";
  const QUE = { [PUBLICA]: "publico", [PRIVADA]: "privado", [EUROPA]: "europa", [DESCANSO]: "descanso" };
  const DADO_DE_ALTA = ["Sí", "No, pero estoy dado de alta en el SAT"];

  const NEGOCIOS = ["bar", "hotel", "casino", "festival", "empresa", "gobierno"], TODO_ANTES = "Todo antes de tocar";
  const CONOCIDAS = "Canciones conocidas de otros artistas", CONTADOR = "Mi contador o contadora", A_MUSICOS = "A los músicos", BAJAR = "Que sí se puede bajar un poco";
  const AGENCIA = "Una agencia o un representante", TODO_POR_AHI = "No, todo pasa por ahí";

  const op = (r, id) => r[id]?.op;
  const marco = (v, re) => Array.isArray(v?.ops) && v.ops.some((x) => re.test(x));
  /* Si todavía no dice cuáles ofrece, se le preguntan los cuatro. */
  const ofrece = (r, f) => !r.formatos?.ops?.length || r.formatos.ops.includes(FORMATOS[f]);
  const acompanado = (r) => ["duo", "trio", "banda"].some((f) => ofrece(r, f));
  /* Mientras no diga quién lo contrata, se le pregunta de todos. */
  const acepta = (r, ...quienes) => !r.quien?.ops?.length || quienes.some((q) => r.quien.ops.includes(QUIENES[q]));
  /* La costa va siempre. Mientras no diga a dónde más va, se le pregunta de todo. */
  const tambien = (r, donde) => !r.donde_tocas?.ops?.length || r.donde_tocas.ops.includes(donde);
  const enMexico = (r) => tambien(r, EN_MEXICO), enEuropa = (r) => tambien(r, EN_EUROPA);
  const viaja = (r) => enMexico(r) || enEuropa(r) || /más el viaje/.test(r.zona_costa?.resto);
  const portada = (r) => acepta(r, "personas"); // sus precios de fiesta salen en la página
  const deNoche = (r) => acepta(r, "bar", "hotel", "casino");
  const conNoches = (r, v) => !!v.op && v.op !== "No", conEntradas = (r, v) => acepta(r, "bar") && !!v.paga?.some((x) => /entradas/.test(x));
  const DOS_O_MAS = "Si contratan dos fiestas o eventos";
  const DE_LA_VENTA = "Una parte de lo que venda el bar", conVenta = (r, v) => acepta(r, "bar") && !!v.paga?.includes(DE_LA_VENTA);
  /* El lugar con el que se comparan los demás: el primero que acepta. */
  const lugarDe = (r) => Object.keys(UNO).find((x) => acepta(r, x));
  const NO_CORTAS = "No hago visitas cortas", conCortas = (r) => !!r.cortas?.ops?.length && !r.cortas.ops.includes(NO_CORTAS);
  const SIN_MI = "Van mis músicos sin mí", PREGUNTENME = "No, esperen siempre mi respuesta";
  /* Los precios de una fiesta también son la base de lo que cobra a empresas, gobiernos y causas. */
  const conFiesta = (r) => acepta(r, "personas", ...Object.keys(CLIENTES));
  const FUERA = ["Lo mismo más el viaje", PREGUNTEN, NO_VOY];
  /* Si en algún precio el viaje va aparte, hace falta saber cuánto es de comidas. */
  const conViajeAparte = (r) => (enMexico(r) && (op(r, "precio_mexico") === MAS_VIAJE || r.precio_noche?.mexico === FUERA[0])) || (enEuropa(r) && op(r, "precio_europa") === FIJO_Y_VIAJE) || /más el viaje/.test(r.zona_costa?.resto);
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
  /* Los doce meses, y al final lo que no se combina con ninguno. */
  const enMeses = (id, etiqueta, fin) => ({ id, etiqueta, tipo: "varias", columnas: 4, sola: fin, opciones: [...MESES.map((m) => [m, m.slice(0, 3)]), ...fin], lee: (v) => minuscula(unir(MESES.filter((m) => v[id].includes(m)).map(minuscula)) || v[id][0]) });
  const confirmar = (id, pregunta, dato, mas) => ({ id, tipo: "confirma", obligatoria: true, pregunta, dato, ...mas });

  /* A dónde lleva su sonido. Donde no lo lleva, lo pone quien contrata. Mientras no diga a dónde, vale para todo. */
  const EN_LA_COSTA = "Fiestas en la costa", EN_BARES = "Bares, hoteles y casinos";
  const A_DONDE_SI = { [EN_LA_COSTA]: conFiesta, [EN_BARES]: deNoche, "Otras partes de México": enMexico, Europa: enEuropa }, A_DONDE = Object.keys(A_DONDE_SI);
  const llevaA = (r, donde) => LLEVA.includes(op(r, "sonido")) && (!r.sonido.donde?.length || r.sonido.donde.includes(donde));

  /* Dónde sube el precio en fechas altas. Solo se le ofrece lo que hace. */
  const EN_QUE_SI = { "Fiestas y eventos": conFiesta, "Noches en bares, hoteles y casinos": deNoche, Festivales: (r) => acepta(r, "festival"), "Lo que toco en Europa": enEuropa }, EN_QUE = Object.keys(EN_QUE_SI);

  const PARTES = [
    ["Para conocerte", [
      { id: "apodo", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿De dónde sale «El Diablo»?", ayuda: "Cuéntalo como se lo contarías a alguien en la playa. Con esto escribimos tu página y te la enseñamos antes de publicarla.", campos: [
        { id: "cuento", tipo: "largo", etiqueta: "Cómo empezó", falta: "contar de dónde sale", pelon: true },
        { id: "dicen", tipo: "una", etiqueta: "¿Cómo te gusta que te digan?", falta: "decir cómo te gusta que te digan", columnas: 2, opciones: ["Vicente", "Vicente Diablo", "El Diablo", "Como sea"] }] },
      { id: "llegaste", tipo: "texto", borra: true, obligatoria: true, pregunta: "¿Cómo llegaste a Puerto Escondido y por qué te quedaste?", ayuda: "Dinos también de dónde eres y más o menos en qué año llegaste." },
      { id: "sientan", tipo: "varias", borra: true, obligatoria: true, pregunta: "¿Qué quieres que sienta la gente cuando tocas?", opciones: ["Que la pasen bien", "Que se paren a bailar", "Que canten conmigo", "Que se les olvide el trabajo", "Que se acuerden de alguien", "Que sientan que andan de viaje", "Que me escuchen con calma"],
        campos: [{ id: "suyo", tipo: "largo", opcional: true, suelto: true, basta: true, etiqueta: "Dilo como tú lo dirías", pelon: true }] },
      { id: "recuerdo", tipo: "texto", borra: true, pregunta: "¿Qué tocada no se te olvida?", ayuda: "Dónde fue y qué pasó. La que quieras, en un escenario, en la calle o en un camión." },
      confirmar("historia", "Esto cuenta tu página de ti. ¿Nos equivocamos en algo?", [
        "En el escenario eres Vicente Diablo.",
        "Llevas más de 25 años tocando. Empezaste a los 15 en el transporte público de la Ciudad de México y estudiaste en el Conservatorio Nacional de Música.",
        "Tocas cumbia, salsa, reggae y canción mexicana. Cantas en español y tienes canciones en inglés.",
        "Has cantado en México, España, Países Bajos, Italia, Francia, Marruecos, Malasia, Indonesia, Sri Lanka y Filipinas.",
        "Formaste Maíz d’Elvis en la costa de Oaxaca y tocas salsa con Diablo con Manteca en Mallorca.",
        "Estuviste en el programa de Música al carrer, en Pollença (2024), y en el del Amsterdam Dance Event (2026).",
        "Grabaste videos en Mallorca y en Dahab, Egipto. Cantas Chacahua con LaChilanBalam y Las Palabras de Argán con dbasser. En Zicatela has estado al frente de la banda de la casa del Foro Atemoztli.",
        "Tus álbumes son Jazzectro, de 2022, y Me dicen El Diablo, de 2024. Lo más nuevo es Loco por tu amor, de noviembre, y Dirt Surf en reggae, del 26 de diciembre de 2026."],
        { publica: true, ayuda: "Lo juntamos de tu música, tus redes y los programas donde has salido.", enlace: ["/#quien", "Ver tu página"], botones: ["Está bien", "Corregir"], corregir: "¿Qué cambiamos, qué falta o qué quitamos?" }),
      { id: "lugares", tipo: "texto", publica: true, pregunta: "¿En qué otros lugares has tocado y quieres presumir?", ayuda: "Dos o tres, con ciudad y año." },
    ]],

    ["Cómo tocas", [
      { id: "formatos", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿Cómo sales a tocar?", ayuda: "Marca todo lo que ofreces y escribe qué tocan. Por ejemplo, voz, guitarra y percusión.", opciones: Object.values(FORMATOS),
        campos: [...Object.entries({ solo: "Cuando vas solo tocas", duo: "En dúo tocan", trio: "En trío tocan", banda: "Con banda tocan" }).map(([f, etiqueta]) => ({ id: `${f}_lleva`, etiqueta, une: " ", falta: `decir qué tocan en ${minuscula(FORMATOS[f])}`, si: (r, v) => v.ops?.includes(FORMATOS[f]) })),
          { id: "cuantos", tipo: "numero", etiqueta: "¿Cuántos son en la banda, contándote?", falta: "decir cuántos son en la banda", rango: [4, 15], si: (r, v) => v.ops?.includes("Banda") },
          { id: "anuncia", tipo: "una", etiqueta: "Con banda te anunciamos como", falta: "decir con qué nombre se anuncia la banda", une: " ", columnas: 2, opciones: ["Vicente Diablo", "Maíz d’Elvis", "Diablo con Manteca", "Depende del lugar"], lee: (v) => (v.anuncia === "Depende del lugar" ? "depende del lugar" : v.anuncia), si: (r, v) => v.ops?.includes("Banda") }] },
      { id: "donde_tocas", tipo: "varias", obligatoria: true, pregunta: "Además de la costa de Oaxaca, ¿dónde tocas?", ayuda: "Marca también dónde te gustaría tocar. Solo te preguntamos de lo que marques.", opciones: [EN_MEXICO, EN_EUROPA, SOLO_COSTA], sola: [SOLO_COSTA] },
      { id: "armar", tipo: "grupo", obligatoria: true, si: acompanado, pregunta: "¿Qué puedes armar en cada lugar?", ayuda: "Con músicos que ya viven ahí, para saber si hay que pagar viajes. No hace falta poner nombres.", campos: [
        ...Object.entries({ costa: "En la costa de Oaxaca", cdmx: "En Ciudad de México", mallorca: "En Mallorca", holanda: "En Países Bajos" }).map(([id, etiqueta]) => ({ id, etiqueta, tipo: "varias", falta: `decir qué puedes armar ${minuscula(etiqueta)}`, columnas: 4, opciones: [...Object.values(FORMATOS).slice(1), SOLO_YO, ...(id === "costa" ? [] : [NO_AHI])], sola: [SOLO_YO, NO_AHI], sin: (r, o) => ![SOLO_YO, NO_AHI].includes(o) && !ofrece(r, Object.keys(FORMATOS).find((f) => FORMATOS[f] === o)), si: { cdmx: enMexico, mallorca: enEuropa, holanda: enEuropa }[id] })),
        { id: "llevas", tipo: "una", etiqueta: "¿Tus músicos de México van contigo a Europa?", falta: "decir si tus músicos van contigo a Europa", columnas: 1, opciones: ["Sí, si les pagan el viaje", "Solo a algunos", "No"], si: enEuropa }] },
      { id: "ambiente", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿Qué ambiente puedes poner?", ayuda: "Un hotel busca algo tranquilo y un antro quiere que la gente baile.", opciones: ["Tranquilo, para cenar o platicar", "Para bailar", "Concierto con mis canciones", CONOCIDAS],
        campos: [{ id: "bajito", tipo: "una", suelto: true, etiqueta: "Si piden bajarle al volumen, ¿puedes?", falta: "decir si puedes bajarle al volumen", opciones: ["Sí", "Solo o a dúo", "No"] }] },
      { id: "pedidos", tipo: "una", obligatoria: true, pregunta: "¿Te pueden pedir canciones?", opciones: ["Sí, de las que ya me sé", "Sí, y monto nuevas sin cobrar", "Sí, y las nuevas se cobran aparte", "Prefiero mi repertorio"], campos: [
        { id: "maximo", tipo: "una", etiqueta: "¿Cuántas nuevas, como máximo?", falta: "decir cuántas nuevas", opciones: ["1", "2", "3", "5"], si: (r, v) => /nuevas/.test(v.op) },
        { id: "dias", tipo: "una", etiqueta: "¿Cuántos días antes te las piden?", falta: "decir cuántos días antes te las piden", opciones: [["7 días", "7"], ["15 días", "15"], ["30 días", "30"]], si: (r, v) => /nuevas/.test(v.op) },
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto por canción?", ayuda: "En pesos.", falta: "decir cuánto por canción", rango: [100, 20000], si: (r, v) => /aparte/.test(v.op) },
        { id: "tocas", tipo: "largo", suelto: true, etiqueta: "¿Qué canciones de otros tocas más?", ayuda: "Con diez basta. Escribe o dicta la canción y de quién es.", falta: "decir qué canciones de otros tocas más", si: (r) => !!r.ambiente?.ops?.includes(CONOCIDAS) }] },
      { id: "reparto", tipo: "grupo", obligatoria: true, pregunta: "¿A qué horas tocas y cuánto aguantas?", campos: [
        { id: "desde", tipo: "una", etiqueta: "Lo más temprano que tocas", falta: "decir desde qué hora", columnas: 2, opciones: ["8 de la mañana", "10 de la mañana", "Mediodía", "En la tarde", "En la noche", "A cualquier hora"] },
        { id: "tope", tipo: "una", etiqueta: "Lo más tarde que terminas", falta: "decir hasta qué hora", opciones: [["11 de la noche o antes", "11"], ["12 de la noche", "12"], ["1 de la mañana", "1"], ["2 de la mañana", "2"], ["3 de la mañana", "3"], "Sin límite"] },
        { id: "seguido", tipo: "una", etiqueta: "¿Cuánto tocas sin parar?", falta: "decir cuánto tocas sin parar", columnas: 2, opciones: ["45 minutos", "1 hora", "1 hora y media", "Todo de corrido"] },
        { id: "descanso", tipo: "una", etiqueta: "Entre una tanda y otra descansas", falta: "decir cuánto descansas", une: " ", opciones: ["10 minutos", "15 minutos", "20 minutos", "30 minutos"].map((x) => [x, x.replace("utos", "")]), si: (r, v) => v.seguido !== "Todo de corrido" },
        { id: "maximo", tipo: "una", etiqueta: "Lo más que tocas en un día", falta: "decir cuántas horas tocas en un día", columnas: 4, opciones: ["2 horas", "3 horas", "4 horas", "5 horas", ["Más de 5 horas", "Más"]] },
        { id: "dos", tipo: "una", etiqueta: "¿Tocas en dos lugares el mismo día?", falta: "decir si tocas en dos lugares el mismo día", columnas: 2, opciones: ["Sí, si quedan cerca", "No"] },
        { id: "seguidos", tipo: "una", etiqueta: "¿Cuántos días seguidos tocas, como máximo?", falta: "decir cuántos días seguidos tocas", opciones: ["2", "3", "4", ["Más de 4", "Más"]] },
        { id: "llegada", tipo: "una", etiqueta: "Llegas antes para montar y probar", falta: "decir cuánto antes llegas", columnas: 2, opciones: ["1 hora", "1 hora y media", "2 horas", "3 horas"] }] },
      { id: "tecnica", tipo: "varias", obligatoria: true, pregunta: "Si el lugar pone el sonido, ¿qué debe tener listo?",
        opciones: ["Micrófono para cantar", "Conexión para la guitarra", "Monitores para oírnos", "Micrófonos para los instrumentos", "Batería", "Percusiones", "Amplificadores", "Alguien que maneje el sonido", "Luces", LISTA_TECNICA],
        campos: [{ id: "espacio", tipo: "una", suelto: true, etiqueta: "¿Qué espacio necesitan cuando van todos?", falta: "decir qué espacio necesitan", columnas: 4, opciones: ["2 × 2 m", "3 × 3 m", "4 × 3 m", "6 × 4 m", "Nos acomodamos"] }] },
      { id: "al_llegar", tipo: "varias", obligatoria: true, pregunta: "¿Qué te gusta encontrar cuando llegas a tocar?", ayuda: "Esto ya se lo pedimos a quien te contrata. Abajo marca qué más te hace falta.",
        arriba: (r) => ["Un lugar seguro, protegido de la lluvia, con buena corriente y acceso para el equipo.",
          "Los permisos del lugar, lo que cobre por dejar entrar a músicos de fuera y los derechos de autor por tocar música en público.",
          "Agua, sombra, baño y dónde estacionarse cerca.", elSonido(r)],
        opciones: ["Que alguien me reciba y me diga dónde", "Un rato tranquilo antes de salir", "Probar el sonido sin gente", "Que me presenten por mi nombre", "Dónde guardar el equipo", "Con eso me basta"], sola: ["Con eso me basta"],
        campos: [{ id: "mal", opcional: true, suelto: true, etiqueta: "¿Y qué es lo que más te molesta?" }] },
    ]],

    ["Con quién y dónde", [
      { id: "quien", tipo: "varias", obligatoria: true, pregunta: "¿Quién te puede contratar?", ayuda: "Marca todos con los que sí tocas. Solo te preguntamos de los que marques.", opciones: Object.values(QUIENES), campos: [
        { id: "gente", tipo: "una", etiqueta: "En una tocada abierta, ¿cuánta gente llega a verte a ti?", falta: "decir cuánta gente llega a verte", columnas: 2, opciones: ["Menos de 50", "De 50 a 150", "De 150 a 400", "Más de 400", "No sé"], si: (r, v) => Array.isArray(v.ops) && v.ops.some((x) => [QUIENES.bar, QUIENES.casino, QUIENES.festival].includes(x)) },
        { id: "no_vuelvo", opcional: true, etiqueta: "¿Hay algún lugar al que no quieras volver?", ayuda: "Con el nombre y la ciudad basta. Es para no confirmarles una fecha.", si: (r, v) => v.ops?.length > 0 }] },
      { id: "zona_costa", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿Hasta dónde vas sin cobrar el viaje?", ayuda: "Saliendo de Puerto Escondido. De aquí en adelante, la costa son los lugares que marques.",
        opciones: ["Solo Puerto Escondido", "Chacahua y Río Grande", "Mazunte, San Agustinillo y Zipolite", "Puerto Ángel y Pochutla", "Huatulco", "Pinotepa Nacional"], sola: ["Solo Puerto Escondido"],
        campos: [{ id: "resto", tipo: "una", etiqueta: "¿Y en los que no marcaste?", falta: "decir qué pasa con los que no marcaste", columnas: 1, opciones: ["Cobro lo mismo más el viaje", COMO_MEXICO, NO_VOY], sin: (r, o) => o === COMO_MEXICO && !enMexico(r), si: (r, v) => v.ops?.length > 0 && (v.ops.includes("Solo Puerto Escondido") || v.ops.length < 5) }] },
      { id: "sonido", tipo: "una", obligatoria: true, publica: portada, si: (r) => conFiesta(r) || deNoche(r), pregunta: "¿Quién pone el sonido?", opciones: [YA_EN_MI_PRECIO, APARTE, QUIEN_CONTRATA], campos: [
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto cuesta?", ayuda: "En pesos.", falta: "decir cuánto cuesta", rango: [300, 50000], si: (r, v) => v.op === APARTE },
        { id: "donde", tipo: "varias", etiqueta: "¿A dónde sí lo llevas?", falta: "decir a dónde lo llevas", columnas: 1, opciones: A_DONDE, sin: (r, o) => !A_DONDE_SI[o](r), si: (r, v) => LLEVA.includes(v.op) && A_DONDE.filter((o) => A_DONDE_SI[o](r)).length > 1, lee: (v, r) => minuscula(v.donde.filter((o) => A_DONDE_SI[o]?.(r)).join(", ")) },
        { id: "con", tipo: "varias", etiqueta: "¿En qué formatos lo llevas?", falta: "decir en qué formatos lo llevas", columnas: 4, opciones: Object.values(FORMATOS), sin: (r, o) => !ofrece(r, Object.keys(FORMATOS).find((f) => FORMATOS[f] === o)), si: (r, v) => LLEVA.includes(v.op) && r.formatos?.ops?.length !== 1 },
        { id: "personas", tipo: "numero", etiqueta: "¿Para cuántas personas alcanza?", ayuda: "Más o menos.", falta: "decir para cuántas personas alcanza", rango: [20, 3000], si: (r, v) => LLEVA.includes(v.op) },
        { id: "incluye", tipo: "varias", opcional: true, etiqueta: "También incluye", columnas: 1, opciones: ["Micrófono para el brindis", "Música en los descansos"], si: (r, v) => LLEVA.includes(v.op) }] },
      { id: "factura", tipo: "una", obligatoria: true, pregunta: "¿Puedes dar factura?", ayuda: "Las empresas y muchos hoteles la piden. Si no puedes o no sabes, no pasa nada.", opciones: [...DADO_DE_ALTA, "No estoy dado de alta", "No sé"], campos: [
        { id: "alta", tipo: "una", etiqueta: "¿Te darías de alta para tocar donde piden factura?", falta: "decir si te darías de alta", columnas: 1, opciones: ["Sí", "Primero quiero entenderlo", "Por ahora no"], si: (r, v) => !!v.op && !DADO_DE_ALTA.includes(v.op) },
        { id: "quien", tipo: "una", etiqueta: "¿Quién hace tus facturas?", falta: "decir quién hace tus facturas", columnas: 1, opciones: ["Yo", CONTADOR, "Nadie todavía"], si: (r, v) => DADO_DE_ALTA.includes(v.op) },
        { id: "correo", tipo: "correo", opcional: true, etiqueta: "¿A qué correo le mandamos los datos?", ayuda: "Pídele permiso antes de darnos su correo.", si: (r, v) => DADO_DE_ALTA.includes(v.op) && v.quien === CONTADOR },
        { id: "papeles", tipo: "varias", opcional: true, suelto: true, etiqueta: "¿Cuáles de estos papeles ya tienes?", ayuda: "Algunas empresas y gobiernos los piden antes de pagarte. Aquí solo dinos cuáles tienes, no los mandes.", si: (r) => acepta(r, "hotel", "casino", "festival", "empresa", "gobierno"), columnas: 1, sola: ["Ninguno todavía", "No sé qué son"],
          opciones: ["Constancia del SAT de que voy al corriente", "Firma electrónica del SAT vigente", "Estado de cuenta a mi nombre", "Comprobante de domicilio", "Seguro por daños a otras personas", "Registro REPSE", "Ninguno todavía", "No sé qué son"] }],
        aviso: { si: (r, v) => DADO_DE_ALTA.includes(v.op), texto: "El IVA va dentro de los precios que vas a poner. Si cobras $11,600, $10,000 son de tu trabajo y $1,600 de IVA." } },
    ]],

    ["Cómo te va hoy", [
      { id: "llegan", tipo: "varias", borra: true, obligatoria: true, pregunta: "¿Cómo te llegan hoy las tocadas?", ayuda: "Así sabemos dónde conviene poner el enlace de tu página.", opciones: ["Me recomiendan", "Me vuelven a llamar los mismos", "Me oyen tocar y me piden el número", "Me escriben por mis redes", "Voy yo a los lugares y me ofrezco", "Me invitan otros músicos", "Por una agencia o alguien que organiza eventos", "Casi no me llegan"], sola: ["Casi no me llegan"], campos: [
        { id: "mas", etiqueta: "¿Cuál te trae más?", falta: "decir cuál te trae más", si: (r, v) => v.ops?.length > 1 }] },
      { id: "conocen", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Dónde ya te conocen y te volverían a llamar?", ayuda: "Así sabemos por dónde empezar a buscarte fechas. Con el lugar y la ciudad basta, sin nombres ni teléfonos de nadie.", campos: [
        { id: "costa", tipo: "largo", etiqueta: "En la costa de Oaxaca", falta: "decir dónde te conocen en la costa" },
        { id: "mexico", tipo: "largo", opcional: true, etiqueta: "En el resto de México" },
        { id: "europa", tipo: "largo", opcional: true, etiqueta: "En Europa" },
        { id: "mejor", tipo: "largo", opcional: true, etiqueta: "¿En cuál te ha ido mejor y por qué?" }] },
      { id: "meses", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿En qué meses tienes más trabajo y en cuáles menos?", ayuda: "Piensa en un año normal. Así buscamos con tiempo para los meses flojos.", campos: [
        { ...enMeses("mas", "Más trabajo", [CAMBIA]), falta: "decir en qué meses tienes más" }, { ...enMeses("menos", "Menos trabajo", [CAMBIA]), falta: "decir en qué meses tienes menos" },
        { id: "bueno", tipo: "una", etiqueta: "En un mes bueno tocas", falta: "decir cuánto tocas en un mes bueno", une: " ", columnas: 2, opciones: ["De 1 a 4 veces", "De 5 a 10 veces", "De 11 a 20 veces", "Más de 20 veces"] },
        { id: "flojo", tipo: "una", etiqueta: "En un mes flojo tocas", falta: "decir cuánto tocas en un mes flojo", une: " ", columnas: 2, opciones: ["Casi nada", "De 1 a 4 veces", "De 5 a 10 veces", "Más de 10 veces"] }] },
      { id: "cobro_hoy", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Cómo te pagan hoy?", ayuda: "Contesta por lo que pasa casi siempre. Es para cuidarte de quien se tarda o no paga.", campos: [
        { id: "forma", tipo: "varias", etiqueta: "Te pagan", falta: "decir cómo te pagan", une: " ", columnas: 2, opciones: ["En efectivo", "Por transferencia", "Con tarjeta", ["Por PayPal, Wise o algo parecido", "Por PayPal o Wise"]] },
        { id: "antes", tipo: "una", etiqueta: "¿Pides una parte antes?", falta: "decir si pides una parte antes", opciones: ["Siempre", "A veces", "Casi nunca"] },
        { id: "acuerdo", tipo: "una", etiqueta: "¿Cómo quedan de acuerdo?", falta: "decir cómo quedan de acuerdo", opciones: ["De palabra", "Por mensaje", "Con contrato"] },
        { id: "deben", tipo: "una", etiqueta: "¿Te han quedado a deber?", falta: "decir si te han quedado a deber", columnas: 1, opciones: ["Nunca", "Se tardan, pero pagan", "Sí, y no pagaron"] },
        { id: "tardan", tipo: "varias", etiqueta: "¿Con quiénes te pasa más?", falta: "decir con quiénes te pasa más", columnas: 2, opciones: ["Personas en su fiesta", "Bares y antros", "Hoteles y restaurantes", "Empresas", "Festivales", "Gobierno"], si: (r, v) => !!v.deben && v.deben !== "Nunca" }] },
      { id: "cuentas", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Cómo decides cuánto cobrar?", ayuda: "Con esto revisamos que tus precios no te dejen perdiendo.", campos: [
        { id: "fijas", tipo: "varias", etiqueta: "Te fijas en", falta: "decir en qué te fijas", une: " ", columnas: 1, opciones: ["Cuánta gente va a ir", "Qué tan lejos queda", "Cuántos músicos llevo", "Si es empresa o persona", "La temporada", "Lo que me dicen que pueden pagar", "Siempre cobro lo mismo"], sola: ["Siempre cobro lo mismo"], dice: { "Siempre cobro lo mismo": "Siempre cobras lo mismo" } },
        { id: "pagas", tipo: "varias", etiqueta: "De lo que cobras, tú pagas", falta: "decir qué pagas tú", une: " ", columnas: 1, opciones: [A_MUSICOS, "A quien maneja el sonido", "Renta de equipo", "Gasolina o boletos", "Hospedaje y comidas", "Impuestos", "Nada de esto"], sola: ["Nada de esto"], dice: { "Nada de esto": "De lo que cobras, tú no pagas nada de esto" } },
        { id: "musico", tipo: "pesos", opcional: true, etiqueta: "¿Cuánto le das a cada músico en una tocada normal?", ayuda: "En pesos.", rango: [200, 30000], si: (r, v) => !!v.pagas?.includes(A_MUSICOS) },
        { id: "musico_euros", tipo: "euros", opcional: true, etiqueta: "¿Y a cada músico en Europa?", ayuda: "En euros.", rango: [30, 3000], si: (r, v) => enEuropa(r) && !!v.pagas?.includes(A_MUSICOS) }] },
    ]],

    ["Fiestas y eventos", [
      { id: "horas", tipo: "grupo", obligatoria: true, publica: portada, si: conFiesta, pregunta: "¿Cuántas horas tocas en una fiesta normal?", ayuda: "Una boda, un cumpleaños o el evento de una empresa. Cuenta solo el tiempo que tocas, sin descansos.",
        campos: porFormato({ tipo: "una", opciones: HORAS }).flatMap((c) => [
          { ...c, lee: (v, r) => (horasDe(r, c.id) ? enHoras(horasDe(r, c.id)) : limpio(v[`${c.id}_otra`])) },
          { id: `${c.id}_otra`, tipo: "horas", etiqueta: "¿Cuántas horas?", falta: `decir cuántas horas en ${minuscula(c.etiqueta)}`, rango: [0.5, 8], callado: true, si: (r, v) => c.si(r, v) && v[c.id] === "Otra" }]) },
      { id: "precio_costa", tipo: "grupo", obligatoria: true, publica: portada, si: conFiesta, pregunta: "¿Cuánto cobras por una fiesta en la costa?",
        ayuda: (r) => `En pesos y ya con todo. Cuenta a tus músicos, impuestos, traslado, hospedaje${llevaA(r, EN_LA_COSTA) && op(r, "sonido") === YA_EN_MI_PRECIO ? ", comidas y tu sonido" : " y comidas"}.`,
        nota: "Donde marques «Que me pregunten» no se podrá apartar en línea y te vamos a consultar cada vez.", campos: [...porFormato({ ...EN_PESOS, libre: true }),
          { id: "musico_mas", tipo: "pesos", libre: true, opcional: true, etiqueta: "Por cada músico de más en la banda", rango: [300, 30000], si: (r) => ofrece(r, "banda") }] },
      { id: "hora_extra", tipo: "una", obligatoria: true, si: conFiesta, pregunta: "¿Cuánto cobras por cada hora extra?", ayuda: "Queda escrito desde antes para que nadie lo discuta esa noche.", opciones: [...Object.keys(EXTRA), "Otra cantidad"],
        detalle: (r, o) => (EXTRA[o] ? mayuscula(unir(Object.keys(FORMATOS).filter((f) => extraDe(r, f, o)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f, o))}`))) : ""),
        campos: [...porFormato({ tipo: "pesos", rango: [300, 100000] }, (r, v) => v.op === "Otra cantidad"),
          { id: "europa", tipo: "una", etiqueta: "En Europa, cada hora extra", falta: "decir cuánto es la hora extra en Europa", columnas: 1, opciones: [...Object.keys(EXTRA), PREGUNTEN], si: (r, v) => v.op === "Otra cantidad" && enEuropa(r) },
          { id: "pago", tipo: "una", etiqueta: "¿Cuándo te la pagan?", falta: "decir cuándo te la pagan", columnas: 1, opciones: ["Antes de seguir tocando", "Al día siguiente"], si: (r, v) => !!v.op },
          { id: "mas", tipo: "una", etiqueta: "Si al contratarte piden más horas", falta: "decir qué pasa si piden más horas", columnas: 1, opciones: ["Se cobran como hora extra", "Se cobran como hora normal", PREGUNTEN], si: (r, v) => !!v.op && EXTRA[v.op] !== 1 },
          { id: "menos", tipo: "una", etiqueta: "Si al contratarte piden menos horas", falta: "decir qué pasa si piden menos horas", columnas: 1, opciones: ["Cuesta lo mismo", "Cada una se descuenta como una hora normal", PREGUNTEN], si: (r, v) => !!v.op }] },
      { id: "cortas", tipo: "varias", obligatoria: true, si: portada, pregunta: "¿Haces serenatas y visitas cortas?", ayuda: "Marca las que sí. Si es fuera de la costa, te preguntamos.", opciones: ["Serenata", "Mañanitas", "Pedida de mano", "Ceremonia de boda o misa", "Funeral", NO_CORTAS], sola: [NO_CORTAS], campos: [
        { id: "dura", tipo: "una", etiqueta: "¿Cuánto duran?", falta: "decir cuánto duran", opciones: [["30 minutos", "30 min"], ["45 minutos", "45 min"], "1 hora"], si: (r) => conCortas(r) },
        ...["solo", "duo", "trio"].map((f) => ({ id: f, tipo: "pesos", libre: true, etiqueta: `${FORMATOS[f]}, en la costa`, falta: `el precio en ${minuscula(FORMATOS[f])}`, rango: [300, 60000], si: (r) => conCortas(r) && ofrece(r, f) })),
        { id: "conexion", tipo: "una", etiqueta: "Si no hay dónde conectarse", falta: "decir qué haces si no hay dónde conectarse", columnas: 1, opciones: ["Canto sin bocina", "Llevo bocina de pila", "Necesito un contacto"], si: (r) => conCortas(r) },
        { id: "ceremonia", tipo: "una", etiqueta: "Si ya te contrataron la fiesta, tocar en la ceremonia", falta: "decir qué pasa con la ceremonia", columnas: 1, opciones: ["Va en el mismo precio", "Se cobra como visita corta"], si: (r, v) => conCortas(r) && v.ops.includes("Ceremonia de boda o misa") }] },
      { id: "precio_mexico", tipo: "una", obligatoria: true, publica: portada, si: (r) => conFiesta(r) && enMexico(r), pregunta: "¿Cómo cobras en otra parte de México?", ayuda: "La misma fiesta, por las mismas horas. El precio fijo lleva impuestos, viaje, hospedaje y comidas de todos.", opciones: [FIJO, MAS_VIAJE, CADA_VEZ],
        campos: porFormato({ ...EN_PESOS, libre: true }, (r, v) => v.op === FIJO) },
      { id: "precio_europa", tipo: "una", obligatoria: true, publica: portada, si: (r) => conFiesta(r) && enEuropa(r), pregunta: "¿Cómo cobras en Europa cuando ya estás allá?", ayuda: "La misma fiesta, en euros y con impuestos, hospedaje y comidas. Aquí el viaje es moverte dentro de Europa. Volar desde México se cotiza aparte.", opciones: [FIJO, FIJO_Y_VIAJE, CADA_VEZ],
        campos: porFormato({ ...EN_EUROS, libre: true }, (r, v) => [FIJO, FIJO_Y_VIAJE].includes(v.op)) },
    ]],

    ["Bares, hoteles y casinos", [
      { id: "noche", tipo: "grupo", obligatoria: true, si: deNoche, pregunta: "¿Cómo es una noche normal en un bar, un hotel o un casino?", ayuda: "Contesta por lo que haces más a menudo.", campos: [
        { id: "horas", tipo: "una", etiqueta: "¿Cuántas horas tocas?", falta: "decir cuántas horas tocas", pelon: true, opciones: HORAS.slice(0, 5) },
        { id: "mas", tipo: "una", etiqueta: "¿Cuánto cuesta cada hora de más?", falta: "decir cuánto cuesta cada hora de más", columnas: 1, opciones: [...Object.keys(EXTRA), PREGUNTEN] },
        { id: "pides", tipo: "varias", etiqueta: "Además del pago pides", falta: "decir qué pides además del pago", une: " ", columnas: 2, opciones: ["Cena", "Bebidas", "Entradas para invitados", "Hospedaje, si es lejos", "Nada más"], sola: ["Nada más"], dice: { "Nada más": "Además del pago no pides nada" } },
        { id: "paga", tipo: "varias", etiqueta: "¿Cómo aceptas que te pague un bar?", ayuda: "Marca todas las que te sirvan.", falta: "decir cómo aceptas que te pague un bar", columnas: 1, opciones: ["Una cantidad fija", "Una parte fija y otra de las entradas", "Solo una parte de las entradas", DE_LA_VENTA], si: (r) => acepta(r, "bar") },
        { id: "parte", tipo: "una", etiqueta: "¿Qué parte de las entradas pides?", falta: "decir qué parte de las entradas pides", opciones: ["50 %", "60 %", "70 %", "80 %", "Otro"], si: conEntradas, lee: (v) => (v.parte === "Otro" ? `${numero(v.parte_otro) || "Otro"}${numero(v.parte_otro) ? " %" : ""}` : v.parte) },
        { id: "parte_otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje de las entradas?", falta: "decir el porcentaje de las entradas", rango: [1, 100], callado: true, si: (r, v) => conEntradas(r, v) && v.parte === "Otro" },
        { id: "venta", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje de la venta pides?", falta: "decir qué porcentaje de la venta pides", rango: [1, 100], si: conVenta, lee: (v) => `${limpio(v.venta).replace(/\s*%$/, "")} %` },
        { id: "minimo", tipo: "una", etiqueta: "¿Y cuánto es lo menos que te llevas?", falta: "decir cuánto es lo menos que te llevas", columnas: 1, opciones: ["Mi precio de una noche", "La mitad de mi precio", "Sin mínimo"], si: (r, v) => conEntradas(r, v) || conVenta(r, v) }] },
      { id: "precio_noche", tipo: "grupo", obligatoria: true, si: deNoche, pregunta: "¿Cuánto cobras por una sola noche?", ayuda: (r) => `En pesos y en la costa. Es lo que te paga ${UNO[lugarDe(r)]}, ya con tus músicos, tu traslado y tus impuestos.`,
        campos: [...porFormato({ tipo: "pesos", rango: [500, 200000], libre: true, rotulo: (r, c) => [c.etiqueta, limpio(r.noche?.horas)].filter(Boolean).join(", ") }),
          ...comparado({ hotel: "En un hotel o restaurante", casino: "En un casino" }, (r, id) => acepta(r, id) && lugarDe(r) !== id),
          { id: "mexico", tipo: "una", etiqueta: "En otra parte de México", falta: "decir cómo cobras en otra parte de México", columnas: 1, opciones: FUERA, si: enMexico },
          { id: "euros", tipo: "euros", libre: true, etiqueta: "En Europa, desde", ayuda: "El total que pagan. Si allá te descuentan impuestos, salen de ahí.", une: " ", dice: { [PREGUNTEN]: "En Europa, que te pregunten" }, falta: "decir desde cuánto en Europa", rango: [50, 15000], si: enEuropa },
          { id: "euros_banda", tipo: "euros", libre: true, etiqueta: "En Europa con banda, desde", une: " ", dice: { [PREGUNTEN]: "En Europa con banda, que te pregunten" }, falta: "decir desde cuánto en Europa con banda", rango: [100, 30000], si: (r) => enEuropa(r) && ofrece(r, "banda") }] },
      { id: "noches", tipo: "una", obligatoria: true, si: deNoche, pregunta: "¿Tocas varias noches en un mismo lugar?", ayuda: "Por ejemplo, todos los viernes o una temporada completa.", opciones: ["Sí", "Solo por temporada", "No"], campos: [
        { id: "semana", tipo: "una", etiqueta: "¿Cuántas por semana, como máximo?", falta: "decir cuántas por semana", opciones: ["1", "2", "3", "4", "5"], si: conNoches },
        { id: "tiempo", tipo: "una", etiqueta: "¿Hasta cuánto tiempo?", falta: "decir hasta cuánto tiempo", columnas: 4, opciones: ["Un mes", ["Tres meses", "3 meses"], ["Seis meses", "6 meses"], ["Más de seis meses", "Más de 6"]], si: conNoches },
        { id: "baja", tipo: "una", etiqueta: "Si te contratan varias, ¿cuánto menos cobras por cada una?", falta: "decir cuánto menos cobras por cada una", opciones: ["Nada", "10 %", "20 %", "30 %", "Otro"], si: conNoches, lee: (v) => bajaDe(v) },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje?", falta: "decir el porcentaje", rango: [1, 90], callado: true, si: (r, v) => conNoches(r, v) && v.baja === "Otro" },
        { id: "cubre", tipo: "una", etiqueta: "Si una noche no puedes", falta: "decir qué pasa si una noche no puedes", columnas: 1, opciones: ["Va otro músico de confianza", "La repongo", "Se descuenta"], si: conNoches },
        { id: "lejos", tipo: "varias", etiqueta: "Para quedarte una temporada lejos necesitas", falta: "decir qué necesitas para quedarte lejos", une: " ", columnas: 1, opciones: ["Cuarto para mí solo", "Comidas", "Boletos de ida y vuelta", "Días libres", "Llevar a alguien conmigo", "No me quedo lejos"], sola: ["No me quedo lejos"], dice: { "No me quedo lejos": "No te quedas una temporada lejos" }, si: (r, v) => conNoches(r, v) && viaja(r) },
        { id: "cerca", tipo: "una", etiqueta: "Si te piden no tocar en otro lugar cercano", falta: "decir qué pasa si te piden no tocar cerca", columnas: 1, opciones: ["Acepto", "Acepto si pagan más", "No acepto"], si: conNoches }] },
    ]],

    ["Festivales, empresas y gobierno", [
      { id: "festival", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, "festival"), pregunta: "¿Cómo trabajas con un festival?", ayuda: "En los precios pon lo menos que cobrarías. De ahí se sube según el lugar y el viaje.", campos: [
        { id: "con", tipo: "una", etiqueta: "¿Cómo vas a un festival?", falta: "decir cómo vas a un festival", columnas: 4, pelon: true, opciones: Object.values(FORMATOS), sin: (r, o) => !ofrece(r, Object.keys(FORMATOS).find((f) => FORMATOS[f] === o)) },
        { id: "minutos", tipo: "una", etiqueta: "¿Cuántos minutos tocas?", falta: "decir cuántos minutos", opciones: [["30 minutos", "30"], ["45 minutos", "45"], ["60 minutos", "60"], ["90 minutos", "90"]], pelon: true },
        { id: "pesos", tipo: "pesos", libre: true, etiqueta: "Lo menos que cobras en pesos", falta: "decir desde cuánto en pesos", rango: [1000, 500000] },
        { id: "euros", tipo: "euros", libre: true, etiqueta: "Lo menos que cobras en euros", falta: "decir desde cuánto en euros", rango: [100, 30000], si: enEuropa },
        { id: "cubre", tipo: "varias", etiqueta: "Aparte te cubren", falta: "decir qué te cubren aparte", une: " ", columnas: 2, opciones: ["Viaje", "Hospedaje", "Comidas", "Traslados allá", "Ya va en lo que cobro"], sola: ["Ya va en lo que cobro"], dice: { "Ya va en lo que cobro": "El viaje, el hospedaje y las comidas ya van en lo que cobras" } },
        { id: "cerca", tipo: "una", etiqueta: "Si piden que no toques cerca antes ni después, ¿cuánto tiempo aceptas?", ayuda: "Cerca es la misma ciudad. Si piden más, te preguntamos. Lo que ya tenías cerrado no cuenta.", falta: "decir cuánto aceptas no tocar cerca", columnas: 2, opciones: ["Nada", "Hasta dos semanas", "Hasta un mes", "Hasta tres meses"] }] },
      { id: "clientes", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, ...Object.keys(CLIENTES)), pregunta: "¿Cobras igual a empresas, gobierno y causas sociales?", ayuda: "Piensa en una fiesta del mismo tamaño. Marca «Depende» si prefieres que te preguntemos.",
        campos: [...comparado(CLIENTES, (r, id) => acepta(r, id), (id) => ["Igual", "Más", "Menos", "Depende", ...(id === "causa" ? ["Gratis"] : [])]),
          { id: "gratis", tipo: "varias", etiqueta: "Si es gratis, ¿qué te cubren?", falta: "decir qué te cubren si es gratis", columnas: 2, opciones: ["El viaje", "El sonido", "El pago de mis músicos", "Nada"], sola: ["Nada"], si: (r, v) => acepta(r, "causa") && v.causa === "Gratis" },
          ...Object.entries({ redes: "¿Desde cuánto por anunciar su evento o su marca en tus redes?", campana: "¿Desde cuánto por salir tres meses en su publicidad?", grabar: "¿Desde cuánto por dejar que graben o transmitan todo el show?" }).map(([id, etiqueta]) => ({ id, etiqueta, tipo: "pesos", libre: true, opcional: true, ayuda: "En pesos.", rango: [500, 500000], si: (r) => acepta(r, "empresa") }))] },
    ]],

    ["Tus reglas", [
      { id: "fechas_altas", tipo: "varias", nombres: true, obligatoria: true, pregunta: "¿En qué fechas cobras más?", opciones: ["Ninguna", "14 de febrero", "Semana Santa", "10 de mayo", "Julio y agosto", "15 y 16 de septiembre", "Día de Muertos", "Posadas", "24 y 25 de diciembre", "31 de diciembre y 1 de enero"], sola: ["Ninguna"], campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto más?", falta: "decir cuánto más", opciones: ["25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => altasDe(v).length > 0, lee: (v) => masDe(v.cuanto, v.otro) },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje más?", falta: "decir el porcentaje", rango: [1, 300], callado: true, si: (r, v) => altasDe(v).length > 0 && v.cuanto === "Otro" },
        { id: "donde", tipo: "varias", etiqueta: "¿En qué lo cobras?", falta: "decir en qué lo cobras", columnas: 1, opciones: EN_QUE, sin: (r, o) => !EN_QUE_SI[o](r), si: (r, v) => altasDe(v).length > 0 && EN_QUE.filter((o) => EN_QUE_SI[o](r)).length > 1, lee: (v, r) => minuscula(v.donde.filter((o) => EN_QUE_SI[o]?.(r)).join(", ")) },
        { id: "distinta", opcional: true, suelto: true, etiqueta: "¿Falta alguna o alguna es distinta?", ayuda: "Dinos cuál y cuánto.", si: (r, v) => !v.ops?.includes("Ninguna") },
        { id: "adelante", tipo: "una", suelto: true, etiqueta: "Para fechas de 2028 cobras", falta: "decir cuánto cobras para 2028", une: " ", columnas: 2, opciones: ["Lo mismo", "5 % más", "10 % más", PREGUNTEN], dice: { [PREGUNTEN]: "Para fechas de 2028, que te pregunten" } }] },
      { id: "rebaja", tipo: "varias", obligatoria: true, pregunta: "¿Qué descuento das sin que te lo pidan?", ayuda: (r) => `Vale igual para todos los que cumplan. Los descuentos no se suman, cuenta el mayor. En tus fechas altas no hay.${deNoche(r) && conNoches(r, r.noches || {}) ? " Varias noches en un mismo lugar ya las contestaste y van aparte." : ""}`,
        opciones: ["Ninguno", "De lunes a jueves", DOS_O_MAS, "A quien ya me contrató antes"], sola: ["Ninguno"], sin: (r, o) => o === DOS_O_MAS && !conFiesta(r) && !acepta(r, "festival"), campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto?", falta: "decir cuánto", opciones: ["5 %", "10 %", "15 %", "20 %"], si: (r, v) => v.ops?.length > 0 && !v.ops.includes("Ninguno") }] },
      { id: "regateo", tipo: "varias", obligatoria: true, pregunta: "Si te ofrecen menos, ¿qué contestamos?", ayuda: "Quien te contrata nunca ve esto. Se queda guardado para contestar por ti.", opciones: ["Que puedo tocar menos tiempo", "Que puedo ir con menos músicos", "Que ellos pongan el sonido, la cena o el hospedaje", BAJAR, "Que ese es mi precio"], sola: ["Que ese es mi precio"], campos: [
        { id: "hasta", tipo: "una", etiqueta: "¿Cuánto podemos bajar sin preguntarte?", falta: "decir cuánto podemos bajar", opciones: ["5 %", "10 %", "20 %", "30 %"], si: (r, v) => !!v.ops?.includes(BAJAR) },
        { id: "minimo", tipo: "una", suelto: true, etiqueta: "¿De qué ofertas ni te avisamos?", falta: "decir de qué ofertas ni te avisamos", columnas: 1, opciones: ["Menos del 70 % de mi precio", "Menos de la mitad", "Avísenme de todas"] }] },
      { id: "espera", tipo: "varias", obligatoria: true, pregunta: "¿Cuándo te tiene que pagar un negocio?", ayuda: "Marca todas las que aceptes. Las personas siempre pagan antes de su fiesta.", si: (r) => acepta(r, ...NEGOCIOS), opciones: [TODO_ANTES, "La mitad antes y la mitad esa noche", "Todo esa misma noche", "La mitad antes y la mitad después", "Todo después"], campos: [
        { id: "dias", tipo: "una", etiqueta: "¿Cuántos días esperas, como máximo?", falta: "decir cuántos días esperas", opciones: [["15 días", "15"], ["30 días", "30"], ["60 días", "60"]], si: (r, v) => marco(v, /después/) },
        { id: "a_quien", tipo: "varias", etiqueta: "¿A quiénes les das ese tiempo?", falta: "decir a quiénes les das ese tiempo", columnas: 1, opciones: NEGOCIOS.map((x) => QUIENES[x]), sin: (r, o) => !NEGOCIOS.some((x) => QUIENES[x] === o && acepta(r, x)), si: (r, v) => marco(v, /después/) && NEGOCIOS.filter((x) => acepta(r, x)).length > 1, lee: (v, r) => minuscula(unir(NEGOCIOS.filter((x) => acepta(r, x) && v.a_quien.includes(QUIENES[x])).map((x) => minuscula(QUIENES[x])))) },
        { id: "aparta", tipo: "una", etiqueta: "Si no dan nada antes, tu día se aparta", ayuda: "La orden de compra la da una empresa y el oficio, un gobierno. Es su compromiso por escrito de pagarte.", falta: "decir con qué se aparta tu día", une: " ", columnas: 1, opciones: ["Con el contrato firmado", "Con una orden de compra o un oficio", "Con cualquiera de los dos"], si: (r, v) => marco(v, /^Todo (esa|después)/) },
        { id: "guarda", tipo: "una", etiqueta: "Mientras deciden, ¿cuánto les guardamos la fecha?", falta: "decir cuánto les guardamos la fecha", opciones: ["Nada", "3 días", "7 días", "15 días"], si: (r, v) => v.ops?.length > 0 }] },
      { id: "no_hago", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿A qué le dices que no, aunque paguen bien?", ayuda: "Va en tus condiciones, para que se sepa antes de apartar.", opciones: ["A nada de esto", "Fingir que canto con una pista", "Tocar música que no es lo mío", "Actos o campañas políticas, de cualquier partido", "Anunciar tabaco o vapeo", "Anunciar alcohol", "Anunciar apuestas, aunque sí toque en un casino"], sola: ["A nada de esto"],
        campos: [{ id: "mas", opcional: true, suelto: true, basta: true, etiqueta: "¿Algo más?" }] },
      { id: "tabla", tipo: "tabla", obligatoria: true, pregunta: "Así quedan tus precios. ¿Están bien?", ayuda: "Si algo no está bien, toca «Corregir» en esa parte y vuelves aquí.", muestra: (r) => tabla(r).map(enRenglon), botones: ["Sí, están bien"] },
    ]],

    ["Tus días y tus viajes", [
      { id: "agenda", tipo: "una", obligatoria: true, animo: "Ya pasó lo más largo. Faltan tus días, los acuerdos y lo que viene. Si quieres, cierra y sigue mañana.", pregunta: "¿Alguien más te consigue fechas?", ayuda: "Para que ninguna fecha se te cruce con otra.", opciones: ["No, solo yo", "Un amigo o un músico", AGENCIA], campos: [
        { id: "libre", tipo: "una", etiqueta: "¿Puedes tocar también por tu lado?", falta: "decir si puedes tocar también por tu lado", opciones: ["Sí", TODO_POR_AHI], si: (r, v) => v.op === AGENCIA }],
        aviso: { si: (r, v) => v.op === AGENCIA && v.libre === TODO_POR_AHI, texto: "Platícalo con Emi antes de enviar esto, para que no se te crucen los compromisos." } },
      { id: "temporada", tipo: "grupo", obligatoria: true, si: (r) => enMexico(r) || enEuropa(r), pregunta: "¿Por dónde andas durante el año?", ayuda: (r) => `Así te buscamos fechas donde ya vas a estar.${enEuropa(r) ? " Si no marcas un mes, contamos con que estás en México." : ""}`, campos: [
        { ...enMeses("mallorca", "En Mallorca", [CAMBIA, NO_VOY]), falta: "decir en qué meses estás en Mallorca", si: enEuropa }, { ...enMeses("holanda", "En Países Bajos", [CAMBIA, NO_VOY]), falta: "decir en qué meses estás en Países Bajos", si: enEuropa },
        { id: "otro", opcional: true, etiqueta: "¿Vas a otro lugar cada año?", ayuda: "Dinos cuál y en qué meses." },
        { id: "camino", tipo: "una", etiqueta: "Si ya vas de viaje, ¿te buscamos tocadas en el camino?", falta: "decir si te buscamos tocadas en el camino", columnas: 1, opciones: ["Sí, las que se puedan", "Solo cerca de donde voy a estar", "No, prefiero descansar"] },
        { id: "paises", tipo: "una", etiqueta: "¿Tocas en otros países si te pagan el viaje?", falta: "decir si tocas en otros países", columnas: 1, opciones: ["Sí", "Solo en algunos", "Por ahora no"] },
        { id: "cuales", etiqueta: "¿En cuáles?", falta: "decir en cuáles", si: (r, v) => v.paises === "Solo en algunos" },
        { id: "alla", tipo: "una", etiqueta: "¿Cuánto cobras allá, sin contar el viaje?", falta: "decir cuánto cobras en otros países", columnas: 1, opciones: [COMO_EUROPA, COMO_COSTA, PREGUNTEN], sin: (r, o) => o === COMO_EUROPA && !enEuropa(r), si: (r, v) => ["Sí", "Solo en algunos"].includes(v.paises) }] },
      { id: "ocupado", tipo: "filas", obligatoria: true, pregunta: "¿Qué días ya tienes ocupados?", ayuda: "Los que no pongas cuentan como libres, aunque ya hayas marcado el mes. Anota tocadas, viajes, descanso y tus temporadas en Europa. De las abiertas al público, tu página dice dónde y cuándo son. Los demás días solo salen tachados, sin decir por qué.",
        puesto: { filas: [{ que: PUBLICA, desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag" }] }, que: [[PUBLICA, "Tocada pública"], PRIVADA, EUROPA, DESCANSO],
        campos: [{ id: "fijas", tipo: "largo", opcional: true, etiqueta: "¿Tocas cada semana en algún lugar?", ayuda: "Dinos qué día, dónde, a qué hora y hasta cuándo." },
          { id: "semana", tipo: "varias", opcional: true, etiqueta: "¿Hay días de la semana en que no tocas?", columnas: 4, sola: ["Ninguno"], opciones: [...["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d) => [d, d.slice(0, 3)]), "Ninguno"], lee: (v) => minuscula(unir(v.semana.map((d, i) => (i ? minuscula(d) : d)))) }] },
      { id: "aviso", tipo: "grupo", obligatoria: true, pregunta: "¿Con cuántos días te tienen que avisar?", ayuda: "Cuenta el tiempo para juntar a tus músicos y llegar.", campos: [...porFormato({ tipo: "una", opciones: ["2 días", "1 semana", "15 días", "1 mes"] }),
        { id: "menos", tipo: "una", etiqueta: "Si avisan con menos", falta: "decir qué hacemos si avisan con menos", columnas: 1, opciones: ["Digan que no puedo", PREGUNTEN] }] },
      { id: "sin_preguntar", tipo: "una", obligatoria: true, pregunta: "Si el día está libre y pagan tu precio, ¿confirmamos la fecha?", ayuda: "Sin preguntarte. Lo gratis y lo que ocupe varias fechas siempre te lo preguntamos.", opciones: ["Sí, confírmenla", PREGUNTENME],
        campos: [{ id: "cuanto", tipo: "una", etiqueta: "Cuando haya que preguntarte algo, ¿cuánto te esperamos?", falta: "decir cuánto te esperamos", opciones: ["Unas horas", "Un día", "Dos días"], si: (r, v) => !!v.op },
          { id: "quien", opcional: true, etiqueta: "Si no te encontramos, ¿quién decide por ti?", ayuda: "Pídele permiso antes de darnos su número. Si no pones a nadie, contestamos que ese día no puedes.", si: (r, v) => !!v.op }, { id: "telefono", tipo: "telefono", opcional: true, etiqueta: "Su teléfono", une: " ", si: (r, v) => !!v.op && !!limpio(v.quien) }],
        aviso: { si: (r, v) => v.op === PREGUNTENME, texto: "Así nadie puede apartar en línea. Cada fecha espera hasta que contestes." } },
      { id: "viaje", tipo: "grupo", obligatoria: true, si: viaja, pregunta: "Cuando tocas lejos, ¿cómo viajas?", ayuda: "Con esto se calcula el viaje cuando se cobra aparte. Si van en coche, se suman gasolina y casetas.", puesto: { mexico: "Puerto Escondido" }, campos: [
        { id: "mexico", etiqueta: "En México sales de", falta: "decir de dónde sales en México", une: " " },
        { id: "europa", etiqueta: "En Europa sales de", falta: "decir de dónde sales en Europa", une: " ", si: enEuropa },
        { id: "mueves", tipo: "varias", etiqueta: "¿Cómo te mueves?", falta: "decir cómo te mueves", columnas: 2, opciones: ["Coche propio", "Camioneta", "Autobús", "Avión", "Tren o barco"] },
        { id: "boletos", tipo: "una", etiqueta: "Los boletos los compra", falta: "decir quién compra los boletos", une: " ", columnas: 1, opciones: ["Quien me contrata", "Yo, y me los pagan antes"] },
        { id: "comidas", tipo: "pesos", opcional: (r) => !conViajeAparte(r), etiqueta: "¿Cuánto es de comidas por persona al día?", ayuda: "En pesos, para cuando no les den de comer.", falta: "decir cuánto es de comidas por persona", rango: [100, 3000] },
        { id: "camino", tipo: "una", etiqueta: "¿Cobras el día de camino?", falta: "decir si cobras el día de camino", opciones: ["No", "Sí"] },
        { id: "costo_camino", tipo: "pesos", etiqueta: "¿Cuánto por persona al día?", ayuda: "En pesos.", falta: "decir cuánto por persona por el día de camino", rango: [100, 10000], si: (r, v) => v.camino === "Sí" }] },
      { id: "viajan", tipo: "grupo", obligatoria: true, si: viaja, pregunta: "¿Quién y qué viaja contigo?", ayuda: "Con esto se calculan boletos, cuartos y equipaje.", campos: [
        { id: "mas", tipo: "una", etiqueta: "Además de tus músicos, ¿viaja alguien más?", falta: "decir quién más viaja", opciones: ["Nadie más", "Una persona", "Dos personas"] },
        { id: "hace", etiqueta: "¿Qué hace?", falta: "decir qué hace quien viaja contigo", si: (r, v) => !!v.mas && v.mas !== "Nadie más" },
        { id: "llevan", tipo: "varias", etiqueta: "En avión llevan", falta: "decir qué llevan en avión", une: " ", columnas: 2, opciones: ["Guitarra", "Acordeón", "Bajo", "Percusiones", "Batería", "Nada, allá nos prestan"], sola: ["Nada, allá nos prestan"], dice: { "Nada, allá nos prestan": "En avión no llevan nada, allá les prestan" }, si: (r) => enEuropa(r) || !r.viaje?.mueves?.length || r.viaje.mueves.includes("Avión") },
        { id: "cuartos", tipo: "una", etiqueta: "Para dormir", falta: "decir cómo van los cuartos", columnas: 2, opciones: ["Un cuarto por persona", "Compartimos"] }] },
      { id: "europa", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo trabajas en Europa?", ayuda: "Sirve para avisar a tiempo si una fecha pide un trámite.", si: enEuropa, campos: [
        { id: "papeles", tipo: "una", etiqueta: "El permiso para tocar allá", falta: "decir quién arregla tu permiso para tocar allá", columnas: 1, opciones: ["Ya puedo trabajar allá", "Lo arregla quien me contrata", "Prefiero platicarlo"] },
        { id: "vuelo", tipo: "una", etiqueta: "Para volar a tocar allá necesitas", falta: "decir qué necesitas para volar a tocar allá", une: " ", columnas: 1, opciones: ["Una fecha que pague todo", "Dos o tres fechas juntas", "Más de tres fechas", "No voy solo por eso"], dice: { "No voy solo por eso": "No vuelas solo por una tocada" } },
        { id: "regreso", tipo: "una", etiqueta: "Si estás allá y te buscan en México", falta: "decir qué pasa si te buscan en México", columnas: 1, opciones: ["Regreso si pagan el vuelo", "Que esperen a que vuelva", PREGUNTEN] },
        { id: "factura", tipo: "una", etiqueta: "Si un negocio de allá te pide factura", falta: "decir cómo facturas allá", columnas: 1, opciones: ["La doy desde México", "Estoy dado de alta en un país de allá", "La da una agencia, cooperativa u otra persona", "Nunca me la han pedido", "No sé"], si: (r) => acepta(r, ...NEGOCIOS) },
        { id: "pais", etiqueta: "¿En cuál país?", opcional: true, si: (r, v) => /dado de alta/.test(v.factura) }] },
    ]],

    ["Los acuerdos", [
      confirmar("trato", "Este es el trato con quien te contrata. ¿Estás de acuerdo?", null, {
        muestra: (r) => ["Quien te contrata paga la mitad para apartar tu fecha y el resto una semana antes. Si no paga el resto, puedes no ir y cuenta como si cancelara.",
          "Tiene cinco días hábiles para arrepentirse y se le devuelve todo. Si pidió cotización para un evento en los siguientes diez días hábiles, ya no tiene esos cinco días.",
          "Después, si faltan más de 30 días, cambia la fecha o se le devuelve lo que pagó, menos lo que ya se haya pagado a otros, como boletos u hospedaje.",
          "Si faltan entre 30 y 8 días, pierde el anticipo. Si faltan 7 o menos, paga completo.",
          "Si lo impide algo que nadie puede evitar, como un huracán, o una enfermedad o un accidente comprobados, nadie paga de más. Se busca otra fecha o se le devuelve lo que pagó, menos lo ya pagado a otros.",
          ...(fia(r) ? ["Con negocios, festivales y gobiernos se puede acordar otra forma de pago, como ya contestaste."] : [])],
        enlace: ["/legal/terminos/", "Ver las condiciones completas"], botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      { id: "atrasos", tipo: "grupo", obligatoria: true, pregunta: "Si algo no sale según lo planeado, ¿qué hacemos?", ayuda: "Aquí tú decides.", campos: [
        { id: "paga", tipo: "una", etiqueta: "No paga el resto a tiempo", falta: "decir qué hacemos si no paga a tiempo", columnas: 1, opciones: ["Se cancela y se libera la fecha", "Se le dan tres días más", PREGUNTEN] },
        { id: "mueve", tipo: "una", etiqueta: "Quiere otro día y falta menos de un mes", falta: "decir qué hacemos si quiere otro día", columnas: 1, opciones: ["Sí, si ese otro día puedo", "Sí, y paga los gastos del cambio", "No, cuenta como cancelación", PREGUNTEN] },
        { id: "enfermo", tipo: "una", etiqueta: "Te enfermas el mismo día", ayuda: "Solo si quien contrata lo acepta.", falta: "decir qué hacemos si te enfermas", columnas: 1, opciones: ["Va otro músico de confianza", SIN_MI, "Otra fecha o su dinero"], sin: (r, o) => o === SIN_MI && !acompanado(r) }] },
      confirmar("trato_cancelas", "Esto pasa si cancelas tú. ¿Estás de acuerdo?", [
        "Si te enfermas o tienes un accidente y lo puedes comprobar, no pagas nada de más. Se busca otra fecha o se le devuelve su dinero.",
        "Si cancelas por otra causa tuya, se le devuelve todo lo que pagó y además le pagas una parte del precio, según cuánto falte.",
        "Con más de 30 días, el 20 %. Entre 30 y 8 días, la mitad. Con 7 días o menos, el precio completo.",
        "Por ejemplo, si el evento cuesta $10,000 y cancelas cinco días antes, se le devuelve lo que pagó y le pagas otros $10,000.",
        "Si la presentación sale mal por algo tuyo, se le regresa al menos el 20 % de lo que pagó. En los dos casos puede pedir también que le pagues otros daños."],
        { ayuda: "Quien te contrata también paga si cancela, según cuánto falte. La diferencia es con más de 30 días. A esa persona se le devuelve su dinero y a ti te cuesta el 20 %.", botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("trato_trabajo", "Así trabajamos desde ahora. ¿Estás de acuerdo?", [
        "Todo se cotiza, se aparta y se paga en tu página. Los pagos los recibe Sistemas Digitales, de Emi, que lleva tu página y los cobros por encargo tuyo, como dicen las condiciones. Si alguien te busca por fuera, le mandas el enlace.",
        "Si un bar te paga en persona esa noche, nos dices cuánto fue y queda anotado.",
        "Antes de decir que sí a otra cosa, le avisas a Emi para bloquear ese día. Lo que ya tenías cerrado sigue como lo acordaste.",
        "Tus precios valen hasta que avises. Un cambio no toca las fechas ya apartadas.",
        "En línea solo se aparta un evento por día. Si puedes con otro, lo vemos contigo. Si es en otra parte de México, tampoco se aparta en línea el día de antes ni el de después.",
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

    ["Dónde encontrarte", [
      { id: "contacto", tipo: "grupo", obligatoria: true, pregunta: "¿Dónde te encontramos?", ayuda: "No sale en tu página. A quien ya pagó, Emi le pasa un día antes el teléfono que digas para ese día.", campos: [
        { id: "whatsapp", tipo: "telefono", etiqueta: "WhatsApp", falta: "el WhatsApp", une: " ", autocompletar: "tel" },
        { id: "correo", tipo: "correo", etiqueta: "Correo", falta: "el correo", une: " ", autocompletar: "email" },
        { id: "dia", tipo: "una", etiqueta: "El día del evento, ¿a quién llaman?", falta: "decir a quién llaman el día del evento", opciones: ["A mí", "A alguien que va conmigo"] },
        { id: "acompana", etiqueta: "¿Quién y en qué número?", falta: "decir quién y en qué número", si: (r, v) => v.dia === "A alguien que va conmigo" },
        { id: "idiomas", tipo: "varias", etiqueta: "¿En qué idiomas hablas con quien te contrata?", falta: "decir en qué idiomas hablas", columnas: 3, opciones: ["Español", "Inglés", "Francés", "Neerlandés", "Italiano", "Otro"], lee: (v) => minuscula(unir(v.idiomas.map((x, i) => (x === "Otro" ? minuscula(limpio(v.otro)) || "otro" : i ? minuscula(x) : x)))) },
        { id: "otro", etiqueta: "¿Cuál otro?", falta: "decir qué otro idioma", callado: true, si: (r, v) => v.idiomas?.includes("Otro") }] },
      { id: "cuenta", tipo: "una", obligatoria: true, pregunta: "¿Dónde quieres recibir tu dinero?", ayuda: "Solo dinos dónde. El número de cuenta y los detalles de tus pagos los ves directo con Emi.", opciones: ["En una cuenta de México", "En una cuenta de Europa", "Según dónde toque", "De otra forma, lo platico con Emi", "Todavía no tengo cuenta a mi nombre"] },
      { id: "domicilio", tipo: "grupo", obligatoria: true, publica: true, pregunta: "¿Qué nombre y dirección ponemos en tu página?", ayuda: "La ley pide que quien contrata los vea antes de pagar, así que cualquiera los va a poder ver.", puesto: { nombre: "Vicente García Torres" }, campos: [
        { id: "nombre", etiqueta: "Tu nombre completo, como sale en tu INE", ayuda: "Con él se hacen tus contratos.", falta: "tu nombre completo", autocompletar: "name" },
        { id: "completo", tipo: "largo", etiqueta: "Calle y número, colonia, municipio, estado y código postal", ayuda: "No tiene que ser la de tu casa. Puede ser otra donde recibas avisos.", falta: "la dirección", autocompletar: "street-address", maximo: 300, lee: (v) => limpio(v.completo), pelon: true,
          revisa: (t) => (/\b\d{5}\b/.test(t) ? "" : "Falta el código postal.") }] },
    ]],

    ["Tu música y lo que viene", [
      { id: "metas", tipo: "varias", borra: true, obligatoria: true, pregunta: "¿Qué te gustaría lograr en uno o dos años?", ayuda: "Con esto decidimos qué buscarte primero.", opciones: ["Tocar en mejores lugares", "Más bodas y fiestas", "Más eventos de empresas", "Festivales grandes", "Una noche fija en un lugar que me guste", "Más temporadas en Europa", "Hacer una gira", "Sacar más música", "Tocar menos y vivir más tranquilo"], campos: [
        { id: "primero", etiqueta: "De lo que marcaste, ¿qué va primero?", falta: "decir qué va primero", si: (r, v) => v.ops?.length > 1 },
        { id: "otra", opcional: true, suelto: true, basta: true, etiqueta: "¿Algo que no esté aquí?" },
        { id: "veces", tipo: "una", etiqueta: "¿Cuántas veces quieres tocar al mes?", falta: "decir cuántas veces quieres tocar al mes", columnas: 4, opciones: ["Hasta 4", "Hasta 8", "Hasta 12", ["Más de 12", "Más"]], si: (r, v) => v.ops?.length > 0 },
        { id: "menos", opcional: true, suelto: true, etiqueta: "¿Y de qué quieres menos?" },
        { id: "con", opcional: true, suelto: true, etiqueta: "¿Con quién te encantaría tocar algún día?" }] },
      { id: "viene", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Qué viene en tu música?", ayuda: "Cuenta aunque todavía sea una idea.", campos: [
        { id: "canciones", tipo: "una", etiqueta: "¿Traes canciones por salir?", falta: "decir si traes canciones por salir", opciones: ["Sí, con fecha", "Sí, sin fecha", "Por ahora no"] },
        { id: "cuales", etiqueta: "¿Qué es y para cuándo?", falta: "decir qué sale y para cuándo", si: (r, v) => /^Sí/.test(v.canciones) },
        { id: "gira", tipo: "una", etiqueta: "¿Traes una gira en mente?", falta: "decir si traes una gira en mente", opciones: ["Sí, con fechas", "Es una idea", "Por ahora no"] },
        { id: "donde", etiqueta: "¿Por dónde y en qué meses?", falta: "decir por dónde va la gira", si: (r, v) => /^(Sí|Es)/.test(v.gira) },
        { id: "anuncia", tipo: "una", etiqueta: "¿Lo contamos en tu página?", falta: "decir si lo contamos en tu página", ayuda: "Si dices que sí, te enseñamos el texto antes de publicarlo.", opciones: ["Sí, ya", "Hasta que salga", "No"], si: (r, v) => /^Sí/.test(v.canciones) || /^(Sí|Es)/.test(v.gira) }] },
      { id: "intereses", tipo: "varias", obligatoria: true, publica: true, pregunta: "Además de tocar en vivo, ¿qué te interesa?", opciones: ["Cantar o tocar en la grabación de otro artista", "Escribir canciones por encargo", "Poner mis canciones en cine, series o anuncios", "Firmar con una disquera o distribuidora", "Abrir conciertos o salir de gira con otro artista", "Solo tocar en vivo"], sola: ["Solo tocar en vivo"] },
      { id: "derechos", tipo: "grupo", obligatoria: true, pregunta: "¿De quién son tus canciones?", ayuda: "Es lo primero que pregunta una disquera o quien quiere usar una.", si: (r) => marco(r.intereses, /grabación|cine|disquera/), campos: [
        { id: "letra", tipo: "una", etiqueta: "¿Quién las escribió?", falta: "decir quién las escribió", columnas: 1, opciones: ["Yo solo", "Algunas con alguien más", "Algunas son de otros"] },
        { id: "con", etiqueta: "¿Cuáles y quién las escribió?", falta: "decir cuáles y quién las escribió", si: (r, v) => /^Algunas/.test(v.letra) },
        { id: "sube", etiqueta: "¿Con qué empresa subes tu música y hasta cuándo?", ayuda: "Por ejemplo, DistroKid, CD Baby o una disquera. Si no te acuerdas, también dilo.", falta: "decir con qué empresa subes tu música" },
        { id: "cencalli", tipo: "una", etiqueta: "¿De quién es lo que salió con Cencalli Music?", falta: "decir de quién es lo de Cencalli Music", columnas: 2, opciones: ["Mío", "De ellos", "De los dos", "No sé"] },
        { id: "ajeno", tipo: "una", etiqueta: "¿Usas pedazos de grabaciones de otros?", falta: "decir si usas pedazos de grabaciones de otros", opciones: ["No", "En algunas", "No sé"] },
        { id: "firmado", tipo: "una", etiqueta: "¿Firmaste algo que siga vigente con una disquera o editora?", falta: "decir si firmaste algo que siga vigente", opciones: ["No", "Sí", "No sé"] },
        { id: "firmado_con", etiqueta: "¿Con quién y hasta cuándo?", falta: "decir con quién firmaste", si: (r, v) => v.firmado === "Sí" },
        { id: "sin_voz", tipo: "una", etiqueta: "¿Tienes versiones sin voz?", falta: "decir si tienes versiones sin voz", opciones: ["Sí, de casi todas", "De algunas", "No"] },
        { id: "sociedad", tipo: "una", etiqueta: "¿Estás en una sociedad de autores, como la SACM?", falta: "decir si estás en una sociedad de autores", columnas: 2, opciones: ["Sí, en la SACM", "Sí, en una de Europa", "No", "No sé"] }] },
      { id: "musica_desde", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo trabajas cuando no es tocar en vivo?", ayuda: "En los precios pon lo menos que cobrarías, en pesos. De ahí se sube según el uso.", si: (r) => marco(r.intereses, /grabación|encargo|cine|disquera/), campos: [
        ...Object.entries({ grabar: ["Cantar o tocar en la grabación de otro", /grabación/], escribir: ["Escribir una canción por encargo", /encargo/], serie: ["Una canción tuya en un corto, un video o una serie", /cine/], anuncio: ["Una canción tuya en un anuncio", /cine/] }).map(([id, [etiqueta, re]]) => ({ id, etiqueta, tipo: "pesos", libre: true, falta: `el precio de ${minuscula(etiqueta)}`, rango: [500, 1000000], si: (r) => marco(r.intereses, re) })),
        { id: "disquera", tipo: "varias", etiqueta: "Con una disquera, ¿qué no aceptarías?", falta: "decir qué no aceptarías de una disquera", columnas: 1, opciones: ["Dejar de ser dueño de mis canciones", "Publicar solo con ellos", "Que decidan qué canto", "Prefiero platicarlo"], sola: ["Prefiero platicarlo"], si: (r) => marco(r.intereses, /disquera/) }] },
      { id: "fotos", tipo: "grupo", obligatoria: true, publica: true, pregunta: "¿Quién te tomó estas fotos?", ayuda: "Son las de tus dos páginas. Dinos por número quién tomó cada una, para poner su nombre. Si no te acuerdas, también dilo.",
        fotos: [["formato-grupo-800", "Vicente con su banda en la playa al atardecer"], ["vicente-foro-760", "Vicente cantando en un escenario de luz verde"], ["formato-duo", "Vicente a dúo"], ["parada-mallorca-salsa", "Vicente en trío, en Mallorca"],
          ["vicente-traje-800", "Vicente de traje, con guitarra"], ["vicente-bajo-800", "Vicente con un bajo rojo"], ["vicente-retrato-800", "Retrato en blanco y negro"], ["vicente-mexico-canta-800", "Vicente en México Canta"],
          ["parada-puerto", "Vicente en Puerto Escondido"], ["parada-marruecos", "Vicente en Marruecos"], ["parada-dahab", "Vicente en Dahab"], ["parada-amsterdam-calle", "Vicente en una calle de casas de ladrillo"]].map(([x, alt]) => [`/images/${x}.webp`, alt]),
        campos: [{ id: "quien", tipo: "largo", etiqueta: "Quién tomó cada una", falta: "decir quién las tomó", pelon: true, lee: (v) => limpio(v.quien) },
          { id: "permiso", tipo: "una", etiqueta: "¿Podemos usarlas?", falta: "decir si podemos usarlas", opciones: ["Sí, todas", "Algunas no", "No sé"] },
          { id: "cuales", etiqueta: "¿Cuáles no?", falta: "decir cuáles no", si: (r, v) => v.permiso === "Algunas no" },
          { id: "calle", tipo: "una", etiqueta: "La calle de la foto 12, ¿está en Ámsterdam?", falta: "decir dónde es la foto 12", opciones: ["Sí", "No", "No me acuerdo"] },
          { id: "calle_donde", etiqueta: "¿Dónde es?", falta: "decir dónde es la foto 12", si: (r, v) => v.calle === "No" }] },
      { id: "gracias", tipo: "una", publica: true, pregunta: "¿Qué le decimos a quien te deja una propina?", opciones: ["Gracias. El Diablo te debe una", "Algo con mis palabras"], campos: [
        { id: "suyas", tipo: "largo", maximo: 140, etiqueta: "Dilo como se lo dirías en persona", falta: "escribir qué le decimos", pelon: true, si: (r, v) => v.op === "Algo con mis palabras" },
        { id: "usa", tipo: "varias", opcional: true, suelto: true, etiqueta: "¿Decimos en qué las usas?", ayuda: "Marca solo a lo que sí van.", columnas: 1, opciones: ["En grabar mi música", "En viajar para tocar", "En instrumentos y equipo", "Mejor no decirlo"], sola: ["Mejor no decirlo"] }] },
      { id: "algo_mas", tipo: "texto", borra: true, pregunta: "¿Qué se nos pasó preguntarte?", ayuda: "También dinos si hay algo que no quieras ver en tu página." },
    ]],
  ];
  const PREGUNTAS = PARTES.flatMap(([parte, lista]) => lista.map((p) => ({ parte, ...p })));

  /* ---------- Qué aplica y qué falta ---------- */
  /* Lo personal que ya se borró no se vuelve a preguntar. */
  const aplica = (p, r = {}) => !(p.borra && r._borrado) && (!p.si || !!p.si(r));
  /* Personal que ya contestó y el servidor no enseña aquí: porque ya lo envió o porque lo escribió en otro teléfono. «_medias» son las que no terminó. */
  const guardada = (p, r = {}) => !!p.borra && r[p.id] == null && !!r._guardadas?.includes(p.id);
  const aMedias = (p, r = {}) => !!r._medias?.includes(p.id);
  const camposDe = (p, r, v) => (p.campos || []).filter((c) => !c.si || c.si(r, v || {}));
  const puesto = (c, v) => (Array.isArray(v?.[c.id]) ? v[c.id].length > 0 : !!limpio(v?.[c.id]));
  /* Orden en que se guarda no importa: se compara lo que dice. */
  const vigente = (p, v, r) => !p.muestra || JSON.stringify(v.dato) === JSON.stringify(p.muestra(r));
  const FALTA_FECHA = (f) => !f.que || !esDia(f.desde);

  /* Qué le falta a una obligatoria, en palabras; vacío si está completa, no aplica o es opcional. */
  function leFalta(p, r = {}) {
    if (!p.obligatoria || !aplica(p, r)) return "";
    const v = r[p.id], nada = "Sin contestar";
    if (guardada(p, r)) return aMedias(p, r) ? "La empezaste y quedó a medias. Contéstala completa." : "";
    if (v == null) return nada;
    if (p.tipo === "texto") return limpio(v) ? "" : nada;
    if (p.tipo === "confirma" || p.tipo === "tabla") {
      if (v.ok === true) return vigente(p, v, r) ? "" : "Algo cambió después de que dijiste que sí. Revísalo otra vez.";
      return limpio(v.texto) ? "" : v.ok === false ? "Falta decir qué cambiamos." : nada;
    }
    const campos = camposDe(p, r, v), faltan = campos.filter((c) => !(typeof c.opcional === "function" ? c.opcional(r) : c.opcional) && !puesto(c, v));
    if (p.tipo === "una" ? !v.op : p.tipo === "varias" ? !v.ops?.length && !campos.some((c) => c.basta && puesto(c, v)) : p.tipo === "grupo" ? faltan.length === campos.length : !v.filas) return nada;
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
    if (!v || !conFiesta(r) || !ofrece(r, f) || (zona !== "costa" && (v.op !== FIJO || !(zona === "mexico" ? enMexico : enEuropa)(r)))) return null;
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
  const fia = (r) => acepta(r, ...NEGOCIOS) && !!r.espera?.ops?.some((x) => x !== TODO_ANTES);

  const enFormato = (f) => ({ Solo: ", solo", "Dúo": ", a dúo", "Trío": ", en trío", Banda: ", con banda" }[f] || "");

  /* La tabla que aprueba: grupos con la pregunta de donde sale cada uno. [etiqueta, valor]; un texto suelto es un renglón entero. */
  function tabla(r) {
    const suyos = Object.keys(FORMATOS).filter((f) => ofrece(r, f)), falta = "Falta contestar", grupos = [];
    const zona = (z, moneda) => suyos.map((f) => [FORMATOS[f], precioDe(r, z, f) ? dinero(precioDe(r, z, f) / 100, moneda) : limpio(r[`precio_${z}`]?.[f]) === PREGUNTEN ? "Que te pregunten" : falta]);
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : limpio(v) === PREGUNTEN ? "Que te pregunten" : falta);
    const lejos = (z, moneda) => ({ [FIJO]: () => zona(z, moneda), [FIJO_Y_VIAJE]: () => [...suyos.map((f) => [FORMATOS[f], monto(r[`precio_${z}`][f], moneda)]), "Más el viaje"], [MAS_VIAJE]: () => ["Lo de la costa más el viaje"], [CADA_VEZ]: () => ["Que te pregunten cada vez"] }[op(r, `precio_${z}`)]?.() || [falta]);
    const fuera = (x) => ({ [PREGUNTEN]: "Que te pregunten", [NO_VOY]: "No vas" }[x] || limpio(x) || falta);
    const altas = fechasAltas(r), v = r.clientes, masAltas = factor(r.fechas_altas?.cuanto, r.fechas_altas?.otro);
    if (conFiesta(r)) grupos.push(
      { titulo: "Cuánto tocas en una fiesta", ir: "horas", filas: suyos.map((f) => [FORMATOS[f], horasDe(r, f) ? enHoras(horasDe(r, f)) : falta]) },
      { titulo: "Una fiesta en la costa", ir: "precio_costa", filas: zona("costa", "mxn") },
      { titulo: "Cada hora extra", ir: "hora_extra", filas: !op(r, "hora_extra") ? [falta] : [...(EXTRA[op(r, "hora_extra")] ? [op(r, "hora_extra")] : []), ...suyos.filter((f) => extraDe(r, f)).map((f) => [FORMATOS[f], dinero(extraDe(r, f))])] },
      ...(acepta(r, "personas") ? [{ titulo: "Serenatas y visitas cortas", ir: "cortas", filas: !r.cortas?.ops?.length ? [falta] : conCortas(r) ? [...["solo", "duo", "trio"].filter((f) => ofrece(r, f)).map((f) => [FORMATOS[f], monto(r.cortas[f], "mxn")]), ["Fuera de la costa", "Que te pregunten"]] : ["No haces"] }] : []),
      ...(enMexico(r) ? [{ titulo: "Una fiesta en otra parte de México", ir: "precio_mexico", filas: lejos("mexico", "mxn") }] : []),
      ...(enEuropa(r) ? [{ titulo: "Una fiesta en Europa", ir: "precio_europa", filas: lejos("europa", "eur") }] : []));
    if (deNoche(r)) grupos.push(
      { titulo: `Una noche en ${UNO[lugarDe(r)]}${limpio(r.noche?.horas) ? `, ${r.noche.horas}` : ""}`, ir: "precio_noche", filas: [...suyos.map((f) => [FORMATOS[f], monto(r.precio_noche?.[f], "mxn")]),
        ...["hotel", "casino"].filter((x) => acepta(r, x) && lugarDe(r) !== x).map((x) => [mayuscula(UNO[x].replace(/^un /, "")), mayuscula(clienteEn(r.precio_noche, x)) || falta]), ...(enMexico(r) ? [["En otra parte de México", fuera(r.precio_noche?.mexico)]] : []), ...(enEuropa(r) ? [["En Europa, desde", monto(r.precio_noche?.euros, "eur")]] : []), ...(enEuropa(r) && ofrece(r, "banda") ? [["En Europa con banda, desde", monto(r.precio_noche?.euros_banda, "eur")]] : [])] },
      { titulo: "Varias noches en un mismo lugar", ir: "noches", filas: [!op(r, "noches") ? falta : op(r, "noches") === "No" ? "No tocas así" : bajaDe(r.noches) === "nada" ? "Cada una cuesta lo mismo" : bajaDe(r.noches) ? `Cada una cuesta ${bajaDe(r.noches)} menos` : falta] });
    // Lo que se suma al precio también lo aprueba.
    const suyo = op(r, "sonido"), aDonde = (Array.isArray(r.sonido?.donde) ? r.sonido.donde : []).filter((x) => A_DONDE_SI[x]?.(r));
    if (conFiesta(r) || deNoche(r)) grupos.push({ titulo: "Tu sonido", ir: "sonido", ...(LLEVA.includes(suyo) && aDonde.length && { nota: `Lo llevas a ${unir(aDonde.map((x) => (x === "Europa" ? x : minuscula(x))))}.` }),
      filas: [!suyo ? falta : suyo === APARTE ? ["Se cobra aparte", monto(r.sonido.costo, "mxn")] : suyo === QUIEN_CONTRATA ? "Lo pone quien te contrata" : "Ya va en tu precio"] });
    if (/aparte/.test(op(r, "pedidos"))) grupos.push({ titulo: "Canciones nuevas", ir: "pedidos", filas: [["Cada una", monto(r.pedidos.costo, "mxn")]] });
    if (acepta(r, "festival")) grupos.push({ titulo: `En un festival${enFormato(r.festival?.con)}, desde`, ir: "festival", filas: [["En pesos", monto(r.festival?.pesos, "mxn")], ...(enEuropa(r) ? [["En euros", monto(r.festival?.euros, "eur")]] : [])] });
    const otros = Object.keys(CLIENTES).filter((c) => acepta(r, c));
    if (otros.length) grupos.push({ titulo: "Comparado con una fiesta", ir: "clientes", filas: otros.map((c) => [CLIENTES[c], mayuscula(clienteEn(v, c)) || falta]) });
    grupos.push({ titulo: "Fechas en que cobras más", ir: "fechas_altas", ...(altas.length && soloEn(r).length && { nota: `Solo en ${unir(soloEn(r))}.` }), filas: altas.length ? altas.map((x) => [x, r.fechas_altas.cuanto ? mayuscula(masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)) : falta]) : [r.fechas_altas?.ops?.length ? "Ninguna" : falta] });
    const distinta = !r.fechas_altas?.ops?.includes("Ninguna") && limpio(r.fechas_altas?.distinta);
    if (distinta) ultimo(grupos).filas.push(["Lo que es distinto", distinta]);
    // Un caso con las dos reglas juntas, para que el total no sorprenda.
    const enFiestas = !soloEn(r).length || soloEn(r).includes("fiestas y eventos");
    const c = enFiestas && otros.find((x) => ![1, null].includes(factorCliente(v, x))), f = ["duo", "solo", "trio", "banda"].find((x) => precioDe(r, "costa", x));
    if (c && f && altas.length && masAltas && !distinta) grupos.push({ titulo: "Un ejemplo", nota: "Primero cuenta quién te contrata y luego la fecha.", filas: [[`${CLIENTES[c]}, ${minuscula(FORMATOS[f])}, ${ultimo(altas)}`, dinero(Math.round((precioDe(r, "costa", f) / 100) * factorCliente(v, c) * masAltas))]] });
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
    const hay = claves.some((f) => precios.costa[f] || precios.mexico[f] || precios.europa[f]), enPortada = portada(r);
    if (!hay && !(r.quien?.ops?.length && (claves.some((f) => nocheDe(r, f)) || cantidad(r.festival?.pesos)))) return null;
    const suyos = claves.filter((f) => (dijo ? ofrece(r, f) : precios.costa[f] || precios.mexico[f] || precios.europa[f]));
    const musicos = { solo: 1, duo: 2, trio: 3, banda: numero(r.formatos?.cuantos) };
    const formatos = Object.fromEntries(claves.map((f) => [f, suyos.includes(f) ? { horas: horasDe(r, f), musicos: musicos[f] } : null]));
    const nombres = (lista) => unir(lista.map((f) => minuscula(FORMATOS[f]))), notas = [];
    const lugares = (r.zona_costa?.ops || []).filter((x) => x !== "Solo Puerto Escondido");
    if (r.zona_costa?.ops?.length) notas.push(lugares.length ? `El precio de la costa también vale en ${lugares.join(", ")}.` : "El precio de la costa vale solo en Puerto Escondido.");
    if (limpio(r.zona_costa?.resto)) notas.push(r.zona_costa.resto === NO_VOY ? "A los demás lugares de la costa no va." : `En los demás lugares de la costa ${minuscula(r.zona_costa.resto).replace(/^cobro/, "cobra")}.`);
    const alcanza = limpio(r.sonido?.personas) ? ` Alcanza para ${limpio(r.sonido.personas)} personas.` : "", costo = cantidad(r.sonido?.costo);
    const enCosta = LLEVA.includes(op(r, "sonido")) && !llevaA(r, EN_LA_COSTA) ? QUIEN_CONTRATA : op(r, "sonido");
    // Con el sonido en unos formatos sí y en otros no, una sola respuesta para todos sería falsa.
    const llevan = LLEVA.includes(enCosta) && r.sonido.con?.length ? suyos.filter((f) => r.sonido.con.includes(FORMATOS[f])) : suyos;
    // Tampoco se promete si a otra parte de México o a Europa no lo lleva.
    const lejos = LLEVA.includes(enCosta) ? [["mexico", "a otra parte de México", "Otras partes de México"], ["europa", "a Europa", "Europa"]].filter(([z, , donde]) => !llevaA(r, donde) && claves.some((f) => precios[z][f])) : [];
    const parejo = llevan.length === suyos.length && !lejos.length;
    if (conFiesta(r) && op(r, "sonido") && llevan.length < suyos.length) notas.push(`Lleva su sonido solo en ${nombres(llevan) || "otros formatos"}.`);
    for (const [, donde] of conFiesta(r) ? lejos : []) notas.push(`No lleva su sonido ${donde}.`);
    if (conFiesta(r) && op(r, "sonido")) notas.push({ [YA_EN_MI_PRECIO]: `El precio incluye su sonido.${alcanza}`, [APARTE]: `Su sonido se cobra aparte${costo ? `, ${dinero(costo)}` : ""}.${alcanza}`, [QUIEN_CONTRATA]: "El sonido lo pone quien contrata." }[enCosta]);
    if (!enPortada) for (const [z, donde, moneda] of [["costa", "Un evento en la costa", "mxn"], ["mexico", "Un evento en otra parte de México", "mxn"], ["europa", "Un evento en Europa", "eur"]]) {
      const l = suyos.filter((f) => precios[z][f]).map((f) => `${minuscula(FORMATOS[f])} ${dinero(precios[z][f] / 100, moneda)}`);
      if (l.length) notas.push(`${donde}, ${unir(l)}.`);
    }
    const pregunten = (z) => suyos.filter((f) => limpio(r[`precio_${z}`]?.[f]) === PREGUNTEN);
    if (!enMexico(r) || !enEuropa(r)) notas.push(!enMexico(r) && !enEuropa(r) ? "Solo toca en la costa." : `Por ahora no toca en ${enMexico(r) ? "Europa" : "otras partes de México"}.`);
    for (const [z, donde] of [["costa", "en la costa"], ["mexico", "en otra parte de México"], ["europa", "en Europa"]]) {
      if (!conFiesta(r)) break;
      if ((z === "mexico" && !enMexico(r)) || (z === "europa" && !enEuropa(r))) continue;
      const o = op(r, `precio_${z}`);
      if ((z === "costa" || o === FIJO) && pregunten(z).length) notas.push(`${mayuscula(nombres(pregunten(z)))} ${donde}, que le pregunten.`);
      else if (o === CADA_VEZ) notas.push(`${mayuscula(donde)}, que le pregunten cada vez.`);
      else if (o === FIJO_Y_VIAJE) { const l = suyos.filter((f) => cantidad(r.precio_europa[f])).map((f) => `${minuscula(FORMATOS[f])} ${dinero(cantidad(r.precio_europa[f]), "eur")}`); notas.push(`En Europa cobra ${l.length ? `${unir(l)}, ` : "un precio fijo "}más el viaje.`); }
      else if (o && o !== FIJO) notas.push(`${mayuscula(donde)} cobra lo de la costa más el viaje.`);
    }
    const regla = conFiesta(r) && op(r, "hora_extra"), extras = suyos.filter((f) => extraDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f))}`);
    if (regla) notas.push(`Hora extra${EXTRA[regla] ? `, ${minuscula(regla)}` : ""}.${extras.length ? ` En la costa, ${unir(extras)}.` : ""}${!EXTRA[regla] && enEuropa(r) && limpio(r.hora_extra.europa) ? ` En Europa, ${r.hora_extra.europa === PREGUNTEN ? "que le pregunten" : minuscula(r.hora_extra.europa)}.` : ""}`);
    if (fechasAltas(r).length) notas.push(`Cobra ${masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)} en ${fechasAltas(r).join(", ")}.${soloEn(r).length ? ` Solo en ${unir(soloEn(r))}.` : ""}`);
    if (!r.fechas_altas?.ops?.includes("Ninguna") && limpio(r.fechas_altas?.distinta)) notas.push(`De sus fechas altas dijo «${limpio(r.fechas_altas.distinta)}».`);
    if (/más$/.test(r.fechas_altas?.adelante)) notas.push(`Para fechas de 2028 cobra ${r.fechas_altas.adelante}.`);
    if (r.fechas_altas?.adelante === PREGUNTEN) notas.push("Para fechas de 2028, que le pregunten.");
    const suyosClientes = Object.keys(CLIENTES).filter((c) => acepta(r, c)), iguales = suyosClientes.filter((c) => r.clientes?.[c] === "Igual").map((c) => minuscula(CLIENTES[c]));
    if (iguales.length) notas.push(`Al mismo precio que una fiesta, ${iguales.join(", ")}.`);
    for (const c of suyosClientes) if (r.clientes?.[c] && r.clientes[c] !== "Igual") notas.push(`${CLIENTES[c]}, ${clienteEn(r.clientes, c)}${c === "causa" && r.clientes.causa === "Gratis" && r.clientes.gratis?.length ? (r.clientes.gratis.includes("Nada") ? ", sin que le cubran nada" : `, y le cubren ${unir(r.clientes.gratis.map(minuscula))}`) : ""}.`);
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : "");
    const enOtro = (v, donde) => ({ [FUERA[0]]: ` ${donde}, lo mismo más el viaje.`, [PREGUNTEN]: ` ${donde}, que le pregunten.`, [NO_VOY]: ` ${donde} no va.` }[v] || "");
    if (acepta(r, "personas") && conCortas(r)) {
      const l = ["solo", "duo", "trio"].filter((f) => ofrece(r, f) && cantidad(r.cortas[f])).map((f) => `${minuscula(FORMATOS[f])} ${monto(r.cortas[f])}`);
      notas.push(`${["Serenatas y visitas cortas", limpio(r.cortas.dura), l.length ? unir(l) : "que le pregunten el precio"].filter(Boolean).join(", ")}. Fuera de la costa, que le pregunten.`);
    }
    if (acepta(r, "empresa")) for (const [id, que] of [["redes", "Anunciar un evento o una marca en sus redes"], ["campana", "Salir tres meses en una campaña"], ["grabar", "Que graben o transmitan todo el show"]]) if (monto(r.clientes?.[id])) notas.push(`${que}, desde ${monto(r.clientes[id])}.`);
    if (deNoche(r) && r.precio_noche) {
      const lista = suyos.filter((f) => nocheDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(nocheDe(r, f) / 100)}`);
      notas.push(`${[`Una noche en ${UNO[lugarDe(r)]}`, limpio(r.noche?.horas), lista.length ? unir(lista) : "que le pregunten el precio"].filter(Boolean).join(", ")}.${enMexico(r) ? enOtro(r.precio_noche.mexico, "En otra parte de México") : ""}`);
      if (limpio(r.noche?.mas)) notas.push(`Esa noche, cada hora de más ${r.noche.mas === PREGUNTEN ? "la consulta" : `cuesta ${minuscula(r.noche.mas)}`}.`);
      if (op(r, "sonido")) notas.push(`Esa noche ${!llevaA(r, EN_BARES) ? "el sonido lo pone el lugar" : op(r, "sonido") === YA_EN_MI_PRECIO ? "el sonido ya va en su precio" : `su sonido se cobra aparte${costo ? `, ${dinero(costo)}` : ""}`}.`);
      if (enEuropa(r) && monto(r.precio_noche.euros)) notas.push(`Una noche en Europa, desde ${monto(r.precio_noche.euros, "eur")}.`);
      if (enEuropa(r) && ofrece(r, "banda") && monto(r.precio_noche.euros_banda)) notas.push(`Una noche en Europa con banda, desde ${monto(r.precio_noche.euros_banda, "eur")}.`);
      for (const x of ["hotel", "casino"]) if (acepta(r, x) && lugarDe(r) !== x && clienteEn(r.precio_noche, x)) notas.push(`Una noche en ${UNO[x]}, ${clienteEn(r.precio_noche, x)}.`);
    }
    if (deNoche(r) && ["Sí", "Solo por temporada"].includes(op(r, "noches"))) notas.push(`${["Varias noches en un mismo lugar", op(r, "noches") !== "Sí" && minuscula(op(r, "noches")), limpio(r.noches.semana) && `hasta ${r.noches.semana} por semana`, bajaDe(r.noches) && (bajaDe(r.noches) === "nada" ? "al mismo precio" : `${bajaDe(r.noches)} menos cada una`)].filter(Boolean).join(", ")}.`);
    if (acepta(r, "festival") && r.festival) {
      const desde = unir([monto(r.festival.pesos), enEuropa(r) && monto(r.festival.euros, "eur")].filter(Boolean));
      notas.push(`${[`En un festival${enFormato(r.festival.con)}`, limpio(r.festival.minutos), desde ? `desde ${desde}` : "que le pregunten el precio"].filter(Boolean).join(", ")}.`);
    }
    const alla = (enMexico(r) || enEuropa(r)) && /^S/.test(r.temporada?.paises) && r.temporada.alla;
    if (alla) notas.push(alla === PREGUNTEN || (alla === COMO_EUROPA && !enEuropa(r)) ? "En otros países, que le pregunten." : `En otros países cobra ${minuscula(alla)}, más el viaje.`);
    const nada = Object.fromEntries(claves.map((f) => [f, null]));
    return { formatos, precios: enPortada ? precios : { costa: { ...nada }, mexico: { ...nada }, europa: { ...nada } }, notas, sonido: { [YA_EN_MI_PRECIO]: "incluido", [APARTE]: "aparte", [QUIEN_CONTRATA]: "cliente" }[parejo && enPortada && enCosta] || "" };
  }

  /* ---------- Días ocupados ---------- */
  /* Una tocada es un solo día; una temporada o un descanso pueden ser varios. */
  const variosDias = (f) => f.que === EUROPA || f.que === DESCANSO;
  /* [{ desde, hasta, que, lugar, ciudad, hora, enlace, antes, despues }] en orden, solo con fechas que existen. Sin decir qué es, cuenta como privado para que no se anuncie. */
  function diasDe(r) {
    return (Array.isArray(r?.ocupado?.filas) ? r.ocupado.filas : []).filter((f) => esDia(f?.desde)).map((f) => {
      const hasta = variosDias(f) && esDia(f.hasta) ? f.hasta : f.desde, [a, b] = [f.desde, hasta].sort();
      return { desde: a, hasta: b, que: QUE[f.que] || "privado", lugar: f.que === PUBLICA || f.que === PRIVADA ? limpio(f.lugar) : "", ciudad: f.que === DESCANSO ? "" : limpio(f.ciudad),
        hora: f.que === PUBLICA ? limpio(f.hora) : "", enlace: f.que === PUBLICA ? limpio(f.enlace) : "", antes: variosDias(f) ? 0 : numero(f.antes) || 0, despues: variosDias(f) ? 0 : numero(f.despues) || 0 };
    }).sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
  }
  /* [cuándo, qué es y dónde] */
  const filaEn = (f) => [esDia(f.desde) ? mayuscula(dias(f.desde, variosDias(f) && esDia(f.hasta) ? f.hasta : "")) : "Falta el día",
    [f.que || "Falta decir qué es", ...(f.que === EUROPA ? [limpio(f.ciudad)] : f.que === DESCANSO ? [] : [limpio(f.lugar), limpio(f.ciudad), limpio(f.hora) && `a las ${f.hora}`, camino(f.antes, "para llegar"), camino(f.despues, "para regresar"), limpio(f.enlace) && "con enlace de boletos"])].filter(Boolean).join(", ")];
  const camino = (n, a) => Number(n) > 0 && `${n} ${Number(n) === 1 ? "día" : "días"} ${a}`;

  /* ---------- En palabras ---------- */
  function campoEn(c, v, r) {
    if (c.callado || !puesto(c, v)) return "";
    const t = limpio(v[c.id]), frase = c.dice?.[Array.isArray(v[c.id]) ? v[c.id][0] : t];
    if (frase) return frase;
    const n = c.tipo === "pesos" || c.tipo === "euros" ? cantidad(t) : null;
    const valor = c.lee ? c.lee(v, r) : Array.isArray(v[c.id]) ? v[c.id].map(minuscula).join(", ") : n ? dinero(n, c.tipo === "euros" ? "eur" : "mxn") : c.opciones || t === PREGUNTEN ? minuscula(t) : t;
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
    DADO_DE_ALTA.includes(op(r, "factura")) && ["Tu Constancia de Situación Fiscal en PDF, para dejar listas tus facturas", "mi Constancia de Situación Fiscal en PDF"],
    r.tecnica?.ops?.includes(LISTA_TECNICA) && ["Tu lista técnica", "mi lista técnica"],
    ["De cinco a diez fotos recientes y nítidas, una con toda la banda, con el nombre de quien las tomó", "fotos recientes, una con toda la banda, con el nombre de quien las tomó"],
    ["Un video en vivo de dos o tres minutos que se oiga bien", "un video en vivo"],
  ].filter(Boolean);

  window.VD_PREGUNTAS = PREGUNTAS;
  window.VD_ENPALABRAS = enPalabras;
  window.VD_TARIFAS_DE = tarifasDe;
  window.VD_DIAS_DE = diasDe;
  /* Lo que se le promete antes de empezar. Lo cumplen functions/_cuestionario.js (qué se borra y cuándo) y functions/api/panel/datos.js (lo personal no llega al panel). */
  const DIAS_PERSONAL = 60;
  const SOLO_CLAUDE = "Solo la lee Claude y se borra";
  const CONFIANZA = [`Lo personal solo lo lee Claude, la inteligencia artificial que arma tu página. A Emi no le aparece, ni abriendo este mismo enlace, y se borra en cuanto se usa, a más tardar ${DIAS_PERSONAL} días después de que lo mandes. Esas preguntas dicen «${SOLO_CLAUDE}». Si con eso se escribe algo para tu página, lo ves antes y solo se publica si dices que sí.`,
    "Emi ve nada más lo que hace falta para contestar y armar tus contratos, como tus precios, tus días, tus reglas, tus facturas y los derechos de tus canciones. Eso se queda guardado. Si algo sale en tu página, te lo decimos en esa misma pregunta."];
  /* Qué pasa con una respuesta, dicho junto a la pregunta. */
  const marcaDe = (p, r = {}) => ((typeof p.publica === "function" ? p.publica(r) : p.publica) ? "Sale en tu página" : p.borra ? SOLO_CLAUDE : "");

  /* Solo para /cuestionario/, el panel y las pruebas. */
  window.VD_REGLAS = { aplica, guardada, aMedias, camposDe, leFalta, dudas, tabla, porMandar, variosDias, filaEn, dias, esDia, cantidad, dinero, unir, marcaDe, CONFIANZA, DIAS_PERSONAL, PREGUNTEN, PUBLICA, PRIVADA, EUROPA };
})();
