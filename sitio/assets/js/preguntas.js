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
  const YA_EN_MI_PRECIO = "Yo, y ya va en mi precio", APARTE = "Yo, y se cobra aparte", QUIEN_CONTRATA = "Quien me contrata";
  const LISTA_TECNICA = "Ya tengo mi lista técnica y la mando por WhatsApp";
  const FIJO = "Un precio fijo, ya con el viaje", MAS_VIAJE = "Mi precio de la costa más lo que cueste el viaje", CADA_VEZ = "Que me pregunten cada vez", SIN_EUROPA = "Por ahora no toco en Europa";
  const EXTRA = { "Lo mismo que cada hora normal": 1, "La mitad más": 1.5, "El doble": 2 };
  const CLIENTES = { hotel: "Hotel o restaurante", bar: "Bar o antro", casino: "Casino", empresa: "Empresa o marca", festival: "Festival o foro", gobierno: "Gobierno o ayuntamiento", causa: "Causa social" };
  const PUBLICA = "Tocada abierta al público", PRIVADA = "Tocada privada", EUROPA = "Temporada en Europa", DESCANSO = "Viaje o descanso";
  const QUE = { [PUBLICA]: "publico", [PRIVADA]: "privado", [EUROPA]: "europa", [DESCANSO]: "descanso" };
  const DADO_DE_ALTA = ["Sí", "No, pero estoy dado de alta en el SAT"];

  const op = (r, id) => r[id]?.op;
  /* Si todavía no dice cuáles ofrece, se le preguntan los cuatro. */
  const ofrece = (r, f) => !r.formatos?.ops?.length || r.formatos.ops.includes(FORMATOS[f]);
  const enEuropa = (r) => !!op(r, "precio_europa") && op(r, "precio_europa") !== SIN_EUROPA;
  const acepta = (r, ...clientes) => clientes.some((c) => r.clientes?.[c] && r.clientes[c] !== "No");
  const horasDe = (r, f) => horas(r.horas?.[f] === "Otra" ? r.horas[`${f}_otra`] : r.horas?.[f]);
  /* Un campo por cada formato que ofrece. */
  const porFormato = (campo, si) => Object.entries(FORMATOS).map(([id, etiqueta]) => ({ id, etiqueta, ...campo, si: (r, v) => ofrece(r, id) && (!si || si(r, v)) }));
  const conHoras = { rotulo: (r, c) => [c.etiqueta, horasDe(r, c.id) && enHoras(horasDe(r, c.id))].filter(Boolean).join(", ") };
  const EN_PESOS = { tipo: "pesos", rango: [1000, 200000], ...conHoras }, EN_EUROS = { tipo: "euros", rango: [100, 15000], ...conHoras };
  const confirmar = (id, pregunta, dato, mas) => ({ id, tipo: "confirma", obligatoria: true, pregunta, dato, ...mas });

  const PARTES = [
    ["Tú", [
      confirmar("historia", "Esto dice tu página de ti. ¿Está bien?", [
        "En tu identificación te llamas Vicente García Torres y en el escenario, Vicente Diablo.",
        "Llevas más de 25 años tocando. Empezaste a los 15 en el transporte público de la Ciudad de México y estudiaste en el Conservatorio Nacional de Música.",
        "Has cantado en México, España, Países Bajos, Italia, Francia, Marruecos, Malasia, Indonesia, Sri Lanka y Filipinas.",
        "Formaste Maíz d’Elvis en la costa de Oaxaca y tocas salsa con Diablo con Manteca en Mallorca. Allá y en Dahab, Egipto, has grabado videos.",
        "Estuviste en el programa de Música al carrer, en Pollença (2024), y en el del Amsterdam Dance Event (2026).",
        "Tus cuentas son @vicentediablo en Instagram, @vicentediablooficial en TikTok, @elshowdeldiablo4447 en YouTube y VicenteGarciaElDiablo en Facebook."],
        { corregir: "¿Qué cambiamos o quitamos?" }),
    ]],

    ["Cómo tocas", [
      { id: "formatos", tipo: "varias", obligatoria: true, pregunta: "¿Cómo te pueden contratar?", ayuda: "Marca todo lo que ofreces.", opciones: Object.values(FORMATOS),
        campos: [{ id: "cuantos", tipo: "numero", etiqueta: "¿Cuántos son en la banda, contándote?", falta: "decir cuántos son en la banda", rango: [4, 15], si: (r, v) => v.ops?.includes("Banda") }] },
      { id: "horas", tipo: "grupo", obligatoria: true, pregunta: "¿Cuántas horas tocas en una contratación normal?", ayuda: "Puro tiempo tocando, sin contar descansos.",
        campos: porFormato({ tipo: "una", opciones: HORAS }).flatMap((c) => [
          { ...c, lee: (v, r) => (horasDe(r, c.id) ? enHoras(horasDe(r, c.id)) : limpio(v[`${c.id}_otra`])) },
          { id: `${c.id}_otra`, tipo: "horas", etiqueta: "¿Cuántas horas?", falta: `decir cuántas horas en ${minuscula(c.etiqueta)}`, rango: [0.5, 8], callado: true, si: (r, v) => c.si(r, v) && v[c.id] === "Otra" }]) },
      { id: "reparto", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo repartes la tocada?", campos: [
        { id: "seguido", tipo: "una", etiqueta: "Tocas seguido", columnas: 2, opciones: ["45 minutos", "1 hora", "1 hora y media", "Todo de corrido"] },
        { id: "descanso", tipo: "una", etiqueta: "Descansas", opciones: ["10 minutos", "15 minutos", "20 minutos", "30 minutos"].map((x) => [x, x.replace("utos", "")]), si: (r, v) => v.seguido !== "Todo de corrido" },
        { id: "llegada", tipo: "una", etiqueta: "Llegas antes para montar y probar", columnas: 2, opciones: ["1 hora", "1 hora y media", "2 horas", "3 horas"] }] },
      { id: "sonido", tipo: "una", obligatoria: true, pregunta: "¿Quién pone el sonido?", opciones: [YA_EN_MI_PRECIO, APARTE, QUIEN_CONTRATA], campos: [
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto cuesta?", ayuda: "En pesos.", falta: "decir cuánto cuesta", rango: [300, 50000], si: (r, v) => v.op === APARTE },
        { id: "personas", tipo: "numero", etiqueta: "¿Para cuántas personas alcanza?", ayuda: "Más o menos.", falta: "decir para cuántas personas alcanza", rango: [20, 3000], si: (r, v) => [YA_EN_MI_PRECIO, APARTE].includes(v.op) }] },
      { id: "tecnica", tipo: "varias", obligatoria: true, pregunta: "Cuando el sonido lo pone el lugar, ¿qué te tienen que tener listo?",
        opciones: ["Micrófono para voz", "Línea para guitarra", "Monitor de piso", "Micrófonos para los demás", "Batería o percusiones", "Amplificadores", "Alguien que opere el sonido", "Luces", LISTA_TECNICA],
        campos: [{ id: "espacio", tipo: "una", suelto: true, etiqueta: "¿Qué espacio necesitan en el formato más grande?", falta: "decir qué espacio necesitan", columnas: 4, opciones: ["2 × 2 m", "3 × 3 m", "4 × 3 m", "6 × 4 m", "Nos acomodamos"] }] },
    ]],

    ["Tus precios", [
      { id: "zona_costa", tipo: "varias", obligatoria: true, pregunta: "¿Hasta dónde llega tu precio de la costa?", ayuda: "Marca los lugares donde cobras lo mismo que en Puerto Escondido.",
        opciones: ["Solo Puerto Escondido", "Chacahua y Río Grande", "Mazunte, San Agustinillo y Zipolite", "Puerto Ángel y Pochutla", "Huatulco", "Pinotepa Nacional"], sola: ["Solo Puerto Escondido"] },
      { id: "precio_costa", tipo: "grupo", obligatoria: true, pregunta: "¿Cuánto cuesta una fiesta particular en la costa?",
        ayuda: (r) => `En pesos. Es el total que paga quien te contrata, con impuestos, traslado, hospedaje${op(r, "sonido") === YA_EN_MI_PRECIO ? ", comidas y tu sonido" : " y comidas"}. Aquí entran bodas, cumpleaños y reuniones.`,
        nota: "Pon precios que puedas sostener un buen rato. Se pueden cambiar después.", campos: porFormato({ ...EN_PESOS, libre: true }) },
      { id: "hora_extra", tipo: "una", obligatoria: true, pregunta: "¿Cuánto cuesta cada hora extra?", ayuda: "Se pide a media fiesta, cuando ya no hay tiempo de preguntarte.", opciones: [...Object.keys(EXTRA), "Otra cantidad"],
        detalle: (r, o) => (EXTRA[o] ? mayuscula(unir(Object.keys(FORMATOS).filter((f) => extraDe(r, f, o)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f, o))}`))) : ""),
        campos: porFormato({ tipo: "pesos", rango: [300, 100000] }, (r, v) => v.op === "Otra cantidad") },
      { id: "precio_mexico", tipo: "una", obligatoria: true, pregunta: "¿Cuánto cuesta en otra parte de México?", ayuda: "La misma fiesta, por las mismas horas.", opciones: [FIJO, MAS_VIAJE, CADA_VEZ],
        campos: porFormato({ ...EN_PESOS, libre: true }, (r, v) => v.op === FIJO) },
      { id: "precio_europa", tipo: "una", obligatoria: true, pregunta: "¿Cuánto cuesta en Europa?", ayuda: "En euros y cuando ya estás allá de temporada. Si hay que volar desde México, se cotiza aparte.", opciones: [FIJO, "Lo mismo que cobro en la costa, más el viaje", CADA_VEZ, SIN_EUROPA],
        campos: porFormato({ ...EN_EUROS, libre: true }, (r, v) => v.op === FIJO) },
      { id: "fechas_altas", tipo: "varias", nombres: true, obligatoria: true, pregunta: "¿Qué fechas cobras más?", opciones: ["Ninguna", "Semana Santa", "Julio y agosto", "15 y 16 de septiembre", "Día de Muertos", "24 y 25 de diciembre", "31 de diciembre y 1 de enero"], sola: ["Ninguna"], campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto más?", falta: "decir cuánto más", opciones: ["25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => v.ops?.length && !v.ops.includes("Ninguna"), lee: (v) => masDe(v.cuanto, v.otro) },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje más?", falta: "decir el porcentaje", rango: [1, 300], callado: true, si: (r, v) => v.ops?.length && !v.ops.includes("Ninguna") && v.cuanto === "Otro" }] },
      { id: "rebaja", tipo: "una", obligatoria: true, reservada: true, pregunta: "Si te piden una rebaja, ¿qué se contesta?", opciones: ["El precio es fijo", "Hasta 10 % menos", "Hasta 20 % menos", "Que hablen conmigo"] },
    ]],

    ["Con quién tocas", [
      { id: "clientes", tipo: "grupo", obligatoria: true, pregunta: "¿Con quién más tocas y cuánto cambia el precio?", ayuda: "Compáralo con una fiesta particular. Marca «Depende» si prefieres que te pregunten y «No» donde no tocas.",
        campos: Object.entries(CLIENTES).flatMap(([id, etiqueta]) => [
          { id, etiqueta, tipo: "una", opciones: ["Igual", "Más", "Menos", "Depende", "No"], lee: (v) => clienteEn(v, id) },
          { id: `${id}_mas`, tipo: "una", etiqueta: "¿Cuánto más?", falta: `decir cuánto más en ${minuscula(etiqueta)}`, callado: true, opciones: ["10 %", "25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => v[id] === "Más" },
          { id: `${id}_menos`, tipo: "una", etiqueta: "¿Cuánto menos?", falta: `decir cuánto menos en ${minuscula(etiqueta)}`, callado: true, opciones: ["10 %", "20 %", "30 %", "Otro"], si: (r, v) => v[id] === "Menos" },
          { id: `${id}_otro`, tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje?", falta: `decir el porcentaje en ${minuscula(etiqueta)}`, rango: [1, 300], callado: true, si: (r, v) => (v[id] === "Más" && v[`${id}_mas`] === "Otro") || (v[id] === "Menos" && v[`${id}_menos`] === "Otro") }]) },
      { id: "noches", tipo: "una", pregunta: "¿Tocas noches fijas en un mismo lugar?", ayuda: "Bares, hoteles y casinos contratan varias noches seguidas, a otro precio que una fiesta.", si: (r) => acepta(r, "hotel", "bar", "casino"), opciones: ["Sí", "Solo por temporada", "No"], campos: [
        { id: "formato", tipo: "una", etiqueta: "¿En qué formato?", opciones: Object.values(FORMATOS), si: (r, v) => v.op && v.op !== "No" },
        { id: "horas", tipo: "una", etiqueta: "¿Cuántas horas por noche?", opciones: HORAS.slice(0, 5), si: (r, v) => v.op && v.op !== "No" },
        { id: "precio", tipo: "pesos", libre: true, etiqueta: "¿Cuánto por noche?", ayuda: "En pesos.", rango: [500, 100000], si: (r, v) => v.op && v.op !== "No" }] },
      { id: "festival", tipo: "grupo", pregunta: "En un festival, ¿cuánto tocas y desde cuánto cobras?", ayuda: "En un festival se toca menos tiempo que en una fiesta.", si: (r) => acepta(r, "festival"), campos: [
        { id: "minutos", tipo: "una", etiqueta: "Minutos", opciones: [["30 minutos", "30"], ["45 minutos", "45"], ["60 minutos", "60"], ["90 minutos", "90"]], pelon: true },
        { id: "pesos", tipo: "pesos", libre: true, etiqueta: "Desde, en pesos", rango: [1000, 500000] },
        { id: "euros", tipo: "euros", libre: true, etiqueta: "Desde, en euros", rango: [100, 30000], si: enEuropa },
        { id: "exclusiva", tipo: "una", etiqueta: "Si te piden no tocar cerca unos días, ¿aceptas?", columnas: 2, opciones: ["Sí, si lo pagan", "Sí, si son pocos días", "No", PREGUNTEN] }] },
      { id: "tabla", tipo: "tabla", obligatoria: true, pregunta: "Así quedan tus precios. ¿Están bien?", ayuda: "Si algo no está bien, toca «Corregir» en esa parte y vuelves aquí.", muestra: (r) => tabla(r).map(enRenglon), botones: ["Sí, están bien"] },
      { id: "no_hago", tipo: "varias", pregunta: "¿Qué prefieres no hacer?", ayuda: "Se avisa antes de que alguien aparte.", opciones: ["Nada de esto me molesta", "Actos o campañas políticas, de cualquier partido", "Publicidad de tabaco o vapeo", "Publicidad de alcohol", "Publicidad de apuestas", "Viajar de noche por carretera"], sola: ["Nada de esto me molesta"],
        campos: [{ id: "tope", tipo: "una", suelto: true, etiqueta: "¿Hasta qué hora tocas, a más tardar?", opciones: [["12 de la noche", "12"], ["1 de la mañana", "1"], ["2 de la mañana", "2"], ["3 de la mañana", "3"], "Sin límite"] }] },
    ]],

    ["El trato", [
      confirmar("trato", "Este es el trato con quien te contrata. ¿Estás de acuerdo?", [
        "Paga la mitad para apartar tu fecha y el resto una semana antes. Si no paga el resto, puedes no ir y cuenta como si cancelara.",
        "Tiene cinco días hábiles para arrepentirse y se le devuelve todo, salvo en una cotización con el evento muy cerca.",
        "Después, si faltan más de 30 días, cambia la fecha o se le devuelve lo que pagó, menos gastos ya hechos con terceros.",
        "Si faltan entre 30 y 8 días, pierde el anticipo. Si faltan 7 o menos, paga completo.",
        "Si lo impide algo que nadie puede evitar, como un huracán, o una enfermedad o un accidente comprobados, nadie paga de más. Se busca otra fecha o se le devuelve, menos gastos ya hechos con terceros."],
        { enlace: ["/legal/terminos/", "Ver las condiciones completas"], botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("trato_cancelas", "Esto pasa si cancelas tú. ¿Estás de acuerdo?", [
        "Si la causa es tuya, se le devuelve todo lo que pagó y además le pagas una parte del precio.",
        "Con más de 30 días, el 20 %. Entre 30 y 8 días, la mitad. Con 7 días o menos, el precio completo.",
        "Por ejemplo, si el evento cuesta $10,000 y cancelas cinco días antes, se le devuelve lo que pagó y le pagas otros $10,000.",
        "Si el servicio sale mal por tu causa, le toca al menos el 20 % de lo que pagó. En los dos casos puede reclamar también los daños."],
        { botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("trato_lugar", "Esto lo pone quien te contrata. ¿Falta algo?", null, {
        muestra: (r) => ["Un lugar seguro, protegido de la lluvia, con buena corriente y acceso para el equipo.",
          "Los permisos del lugar y los derechos de autor por tocar música en público.",
          "Agua, y un espacio con sombra y baño para esperar.",
          "Dónde estacionarse cerca de la descarga.",
          ...(op(r, "sonido") === QUIEN_CONTRATA ? [elSonido(r)] : [])],
        botones: ["Está completo", "Agregar o quitar"], corregir: "¿Qué agregamos o quitamos?" }),
      confirmar("trato_trabajo", "Así trabajas. ¿Es correcto?", [
        "Tú les pagas a tus músicos. Quien te contrata trata solo contigo.",
        "Todos los que tocan contigo tienen 18 años o más.",
        "Si se empieza tarde por causa de quien organiza, terminas a la hora acordada o te paga la hora extra.",
        "Puedes parar la música si hay riesgo para la gente o para el equipo.",
        "Tocas en un solo evento por día.",
        "Nadie tiene la exclusiva para contratarte, ni en México ni en Europa."],
        { botones: ["Sí, es correcto", "Corregir"], corregir: "¿Qué cambiamos?" }),
    ]],

    ["Tu música", [
      { id: "pedidos", tipo: "una", obligatoria: true, pregunta: "¿Aceptas canciones a pedido?", opciones: ["Sí, de las que ya me sé", "Sí, y monto nuevas sin cobrar", "Sí, y las nuevas se cobran aparte", "Prefiero mi repertorio"], campos: [
        { id: "maximo", tipo: "una", etiqueta: "¿Cuántas nuevas, como máximo?", falta: "decir cuántas nuevas", opciones: ["1", "2", "3", "5"], si: (r, v) => /nuevas/.test(v.op) },
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto por canción?", ayuda: "En pesos.", falta: "decir cuánto por canción", rango: [100, 20000], si: (r, v) => /aparte/.test(v.op) }] },
      confirmar("imagen", "Así se cuidan tu imagen y tu música. ¿Está bien?", [
        "La gente puede grabarte con su teléfono para uso personal.",
        "Grabarte de forma profesional, transmitirte en vivo o usarte en publicidad se acuerda antes, por escrito, y se cobra aparte.",
        "Nadie puede imitar tu voz o tu imagen con inteligencia artificial sin tu permiso por escrito.",
        "Tú puedes publicar partes de tus presentaciones sin mostrar de cerca a los invitados."],
        { botones: ["Sí, está bien", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      { id: "intereses", tipo: "varias", pregunta: "¿Qué más te interesa hacer?", opciones: ["Cantar o tocar en la grabación de otro artista", "Escribir canciones por encargo", "Poner mis canciones en cine, series o anuncios", "Firmar con una disquera o distribuidora", "Abrir conciertos o salir de gira con otro artista", "Vender discos o playeras donde toco", "Solo tocar en vivo"], sola: ["Solo tocar en vivo"] },
      { id: "derechos", tipo: "una", reservada: true, pregunta: "¿De quién son tus canciones y grabaciones?", ayuda: "Si alguien más tiene derechos, también hay que pedirle permiso.", si: (r) => r.intereses?.ops?.some((x) => /cine|disquera/.test(x)),
        opciones: ["Todas son mías", "Algunas las comparto", "Firmé algo con una disquera, editorial o distribuidora", "No sé"], campos: [
          { id: "con", etiqueta: "¿Con quién?", si: (r, v) => /comparto|Firmé/.test(v.op) },
          { id: "sacm", tipo: "una", etiqueta: "¿Estás en la SACM?", opciones: ["Sí", "No", "No sé"], si: (r, v) => !!v.op }] },
    ]],

    ["Agenda y viajes", [
      { id: "ocupado", tipo: "filas", obligatoria: true, pregunta: "¿Qué días ya tienes ocupados?", ayuda: "Tocadas, temporadas fuera, viajes o descanso, aunque falte mucho. Los demás días se podrán apartar desde tu página con 15 días o más de anticipación.",
        puesto: { filas: [{ que: PUBLICA, desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag" }] }, que: [[PUBLICA, "Tocada pública"], PRIVADA, EUROPA, DESCANSO],
        campos: [{ id: "semana", tipo: "varias", opcional: true, etiqueta: "¿Hay días de la semana en que no tocas?", columnas: 4, sola: ["Ninguno"], opciones: [...["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d) => [d, d.slice(0, 3)]), "Ninguno"], lee: (v) => minuscula(unir(v.semana.map((d, i) => (i ? minuscula(d) : d)))) }] },
      { id: "viaje", tipo: "grupo", obligatoria: true, pregunta: "Cuando hay que viajar, ¿cómo le haces?", ayuda: "En lo que se aparta desde tu página, el hospedaje ya va en tu precio. En una cotización se pide si terminas después de las 10 de la noche o si hay más de dos horas de camino.", puesto: { mexico: "Puerto Escondido" }, campos: [
        { id: "mexico", etiqueta: "En México sales de", falta: "decir de dónde sales en México", une: " " },
        { id: "europa", etiqueta: "En Europa sales de", falta: "decir de dónde sales en Europa", une: " ", si: enEuropa },
        { id: "cuartos", tipo: "una", etiqueta: "Cuartos", falta: "decir cómo van los cuartos", columnas: 2, opciones: ["Uno por persona", "Compartidos"] }] },
      { id: "papeles_europa", tipo: "una", obligatoria: true, reservada: true, pregunta: "¿Con qué documentos trabajas en Europa?", ayuda: "Sirve para avisarle a tiempo a quien te contrata si le toca hacer un trámite.", si: enEuropa,
        opciones: ["Tengo nacionalidad de un país europeo", "Tengo residencia con permiso para trabajar", "Viajo con pasaporte mexicano y se ve en cada contrato", "Prefiero hablarlo"],
        campos: [{ id: "cual", etiqueta: "¿De qué país y hasta cuándo vale?", falta: "decir de qué país", si: (r, v) => /^Tengo/.test(v.op) }] },
      { id: "factura_europa", tipo: "una", reservada: true, pregunta: "Si en Europa te piden factura, ¿cómo cobras?", ayuda: "El país donde tocas puede cobrarte impuesto y hay que saberlo antes de dar un total.", si: enEuropa,
        opciones: ["Con factura de México", "Estoy dado de alta en un país de allá", "Por medio de una agencia, cooperativa u otra persona", "Nunca me la han pedido", "No sé"],
        campos: [{ id: "pais", etiqueta: "¿En cuál?", si: (r, v) => /dado de alta/.test(v.op) }] },
    ]],

    ["Papeles y contacto", [
      { id: "factura", tipo: "una", obligatoria: true, pregunta: "¿Das factura?", ayuda: "Si te piden factura, el IVA va dentro del total que pusiste.", opciones: [...DADO_DE_ALTA, "No estoy dado de alta", "No sé"],
        aviso: { si: (r, v) => DADO_DE_ALTA.includes(v.op), texto: "Al terminar, mándale a Emi por WhatsApp tu Constancia de Situación Fiscal en PDF. Trae tus datos completos y así no los escribes." } },
      { id: "papeles_empresa", tipo: "varias", reservada: true, pregunta: "Si una empresa te pide estos papeles, ¿cuáles puedes dar?", ayuda: "Algunos hoteles los piden para dejar entrar a un proveedor.", si: (r) => acepta(r, "hotel", "casino", "empresa", "festival", "gobierno"),
        opciones: ["Opinión de cumplimiento del SAT", "Cuenta de banco a mi nombre", "Seguro de responsabilidad civil", "Registro REPSE", "Ninguno todavía", "No sé qué son"], sola: ["Ninguno todavía", "No sé qué son"] },
      { id: "contacto", tipo: "grupo", obligatoria: true, pregunta: "¿Por dónde te contactan?", ayuda: "El WhatsApp y el correo sí se ven en tu página.", puesto: { whatsapp: "+52 954 125 7547" }, campos: [
        { id: "whatsapp", tipo: "telefono", etiqueta: "WhatsApp", falta: "el WhatsApp", une: " ", autocompletar: "tel" },
        { id: "correo", tipo: "correo", etiqueta: "Correo", falta: "el correo", une: " ", autocompletar: "email" },
        { id: "idiomas", tipo: "varias", etiqueta: "¿En qué idiomas contestas?", falta: "decir en qué idiomas contestas", columnas: 3, opciones: ["Español", "Inglés", "Francés", "Neerlandés", "Italiano", "Otro"], lee: (v) => minuscula(unir(v.idiomas.map((x, i) => (x === "Otro" ? minuscula(limpio(v.otro)) || "otro" : i ? minuscula(x) : x)))) },
        { id: "otro", etiqueta: "¿Cuál otro?", falta: "decir qué otro idioma", callado: true, si: (r, v) => v.idiomas?.includes("Otro") }] },
      { id: "domicilio", tipo: "grupo", obligatoria: true, pregunta: "¿Qué domicilio ponemos?", ayuda: "La ley pide que lo vea quien te contrata antes de pagar, así que sale en tu página. Si no quieres dar el de tu casa, pon uno donde puedas recibir avisos.", campos: [
        { id: "completo", tipo: "largo", etiqueta: "Calle y número, colonia, municipio, estado y código postal", autocompletar: "street-address", maximo: 300, lee: (v) => limpio(v.completo), pelon: true,
          revisa: (t) => (/\b\d{5}\b/.test(t) ? "" : "Falta el código postal.") }] },
      { id: "suplente", tipo: "grupo", reservada: true, pregunta: "Si no contestas en un día, ¿quién decide por ti?", ayuda: "Alguien que pueda confirmar una fecha o una hora. Avísale que diste su número.", campos: [
        { id: "nombre", etiqueta: "Nombre", une: " " }, { id: "whatsapp", tipo: "telefono", etiqueta: "WhatsApp", une: " " }] },
    ]],

    ["Tu página", [
      { id: "presumir", tipo: "texto", pregunta: "¿Dónde o con quién has tocado que quieras presumir?", ayuda: "Hoteles, festivales, marcas o artistas. Con dos o tres basta." },
      { id: "fotos", tipo: "grupo", obligatoria: true, pregunta: "¿Quién te tomó estas fotos?", ayuda: "Para poner su nombre. Si no te acuerdas o alguna no se debe usar, dilo aquí.",
        fotos: [["/images/formato-solo.webp", "Vicente riendo con su guitarra en el escenario"], ["/images/parada-mexico.webp", "Vicente cantando con la mano en alto y luz amarilla"],
          ["/images/formato-duo.webp", "Vicente cantando junto a un guitarrista en la playa"], ["/images/parada-mallorca.webp", "Vicente cantando de blanco con su grupo al aire libre"]],
        campos: [{ id: "quien", tipo: "largo", etiqueta: "Quién las tomó", falta: "decir quién las tomó", pelon: true, lee: (v) => limpio(v.quien) },
          { id: "permiso", tipo: "una", etiqueta: "¿Te dieron permiso de usarlas?", falta: "decir si te dieron permiso", opciones: ["Sí, todas", "No de todas", "No sé"] }] },
      confirmar("permiso", "¿Das permiso para usar esto?", [
        "Tu nombre, tu logotipo, tus fotos, tus videos y avances de tus canciones, en tu página y para anunciar tus presentaciones.",
        "Quien te contrata puede usar tu nombre, tu logotipo y una foto para anunciar esa fecha.",
        "Para cualquier otro uso se te pregunta antes. Si quieres retirar algo de tu página, avisas y se quita."],
        { botones: ["Sí, doy permiso", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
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
    if (!v || !ofrece(r, f) || (zona !== "costa" && v.op !== FIJO)) return null;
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
  function clienteEn(v, c, no = "no toco ahí", depende = "según el caso") {
    if (v?.[c] === "Más") return masDe(v[`${c}_mas`], v[`${c}_otro`]);
    if (v?.[c] === "Menos") return factorCliente(v, c) ? `${numero(v[`${c}_menos`] === "Otro" ? v[`${c}_otro`] : v[`${c}_menos`])} % menos` : "menos, sin decir cuánto";
    return { Igual: "lo mismo", Depende: depende, No: no }[v?.[c]] || "";
  }
  const fechasAltas = (r) => (r.fechas_altas?.ops || []).filter((x) => x !== "Ninguna");
  function elSonido(r) {
    const pide = (r.tecnica?.ops || []).filter((x) => x !== LISTA_TECNICA).map(minuscula), lista = r.tecnica?.ops?.includes(LISTA_TECNICA);
    return pide.length ? `El sonido, con ${unir(pide)}${lista ? ", y lo que diga tu lista técnica" : ""}.` : lista ? "El sonido, según tu lista técnica." : "El sonido.";
  }

  /* La tabla que aprueba: grupos con la pregunta de donde sale cada uno. [etiqueta, valor]; un texto suelto es un renglón entero. */
  function tabla(r) {
    const suyos = Object.keys(FORMATOS).filter((f) => ofrece(r, f)), falta = "Falta contestar";
    const zona = (z, moneda) => suyos.map((f) => [FORMATOS[f], precioDe(r, z, f) ? dinero(precioDe(r, z, f) / 100, moneda) : limpio(r[`precio_${z}`]?.[f]) === PREGUNTEN ? "Que te pregunten" : falta]);
    const lejos = (z, moneda) => ({ [FIJO]: () => zona(z, moneda), [MAS_VIAJE]: () => ["Lo de la costa más el viaje"], [CADA_VEZ]: () => ["Que te pregunten cada vez"], [SIN_EUROPA]: () => ["Por ahora no tocas allá"] }[op(r, `precio_${z}`)]?.()
      || [op(r, `precio_${z}`) ? "Lo de la costa, en euros, más el viaje" : falta]);
    const altas = fechasAltas(r), v = r.clientes, masAltas = factor(r.fechas_altas?.cuanto, r.fechas_altas?.otro);
    const grupos = [
      { titulo: "Cuánto tocas", ir: "horas", filas: suyos.map((f) => [FORMATOS[f], horasDe(r, f) ? enHoras(horasDe(r, f)) : falta]) },
      { titulo: "Fiesta particular en la costa", ir: "precio_costa", filas: zona("costa", "mxn") },
      { titulo: "Cada hora extra", ir: "hora_extra", filas: !op(r, "hora_extra") ? [falta] : [...(EXTRA[op(r, "hora_extra")] ? [op(r, "hora_extra")] : []), ...suyos.filter((f) => extraDe(r, f)).map((f) => [FORMATOS[f], dinero(extraDe(r, f))])] },
      { titulo: "En otra parte de México", ir: "precio_mexico", filas: lejos("mexico", "mxn") },
      { titulo: "En Europa", ir: "precio_europa", filas: lejos("europa", "eur") },
      { titulo: "Fechas que cobras más", ir: "fechas_altas", filas: altas.length ? altas.map((x) => [x, r.fechas_altas.cuanto ? mayuscula(masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)) : falta]) : [r.fechas_altas?.ops?.length ? "Ninguna" : falta] },
      { titulo: "Con quién más tocas", ir: "clientes", filas: Object.keys(CLIENTES).map((c) => [CLIENTES[c], mayuscula(clienteEn(v, c, "no tocas ahí")) || falta]) },
    ];
    // Un caso con las dos reglas juntas, para que el total no sorprenda.
    const c = Object.keys(CLIENTES).find((x) => ![1, null].includes(factorCliente(v, x))), f = ["duo", "solo", "trio", "banda"].find((x) => precioDe(r, "costa", x));
    if (c && f && altas.length && masAltas) grupos.push({ titulo: "Un ejemplo", nota: "Primero cuenta quién te contrata y luego la fecha.", filas: [[`${CLIENTES[c]}, ${minuscula(FORMATOS[f])}, ${minuscula(ultimo(altas))}`, dinero(Math.round((precioDe(r, "costa", f) / 100) * factorCliente(v, c) * masAltas))]] });
    return grupos;
  }
  const enRenglon = (g) => `${g.titulo}. ${g.filas.map((x) => (Array.isArray(x) ? `${x[0]} ${minuscula(x[1])}` : x)).join(", ")}.${g.nota ? ` ${g.nota}` : ""}`;

  /*
   * Precios que contestó, para el panel: { formatos: { solo: { horas, musicos } | null… }, precios: { costa: { solo: centavos | null… }, mexico, europa }, notas: [], sonido }.
   * Null si no puso ninguno. «horas» y «musicos» quedan en null si no los dijo. Europa va en euros. Lo que no es un precio fijo va en «notas».
   */
  function tarifasDe(r) {
    r ||= {};
    const claves = Object.keys(FORMATOS), dijo = r.formatos?.ops?.length > 0;
    const precios = Object.fromEntries(["costa", "mexico", "europa"].map((z) => [z, Object.fromEntries(claves.map((f) => [f, precioDe(r, z, f)]))]));
    if (!claves.some((f) => precios.costa[f] || precios.mexico[f] || precios.europa[f])) return null;
    const suyos = claves.filter((f) => (dijo ? ofrece(r, f) : precios.costa[f] || precios.mexico[f] || precios.europa[f]));
    const musicos = { solo: 1, duo: 2, trio: 3, banda: numero(r.formatos?.cuantos) };
    const formatos = Object.fromEntries(claves.map((f) => [f, suyos.includes(f) ? { horas: horasDe(r, f), musicos: musicos[f] } : null]));
    const nombres = (lista) => unir(lista.map((f) => minuscula(FORMATOS[f]))), notas = [];
    const lugares = (r.zona_costa?.ops || []).filter((x) => x !== "Solo Puerto Escondido");
    if (r.zona_costa?.ops?.length) notas.push(lugares.length ? `El precio de la costa también vale en ${lugares.join(", ")}.` : "El precio de la costa vale solo en Puerto Escondido.");
    const alcanza = limpio(r.sonido?.personas) ? ` Alcanza para ${limpio(r.sonido.personas)} personas.` : "", costo = cantidad(r.sonido?.costo);
    if (op(r, "sonido")) notas.push({ [YA_EN_MI_PRECIO]: `El precio incluye su sonido.${alcanza}`, [APARTE]: `Su sonido se cobra aparte${costo ? `, ${dinero(costo)}` : ""}.${alcanza}`, [QUIEN_CONTRATA]: "El sonido lo pone quien contrata." }[op(r, "sonido")]);
    const pregunten = (z) => suyos.filter((f) => limpio(r[`precio_${z}`]?.[f]) === PREGUNTEN);
    for (const [z, donde] of [["costa", "en la costa"], ["mexico", "en otra parte de México"], ["europa", "en Europa"]]) {
      const o = op(r, `precio_${z}`);
      if ((z === "costa" || o === FIJO) && pregunten(z).length) notas.push(`${mayuscula(nombres(pregunten(z)))} ${donde}, que le pregunten.`);
      else if (o === CADA_VEZ) notas.push(`${mayuscula(donde)}, que le pregunten cada vez.`);
      else if (o === SIN_EUROPA) notas.push("Por ahora no toca en Europa.");
      else if (o && o !== FIJO) notas.push(`${mayuscula(donde)} cobra lo de la costa más el viaje.`);
    }
    const regla = op(r, "hora_extra"), extras = suyos.filter((f) => extraDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f))}`);
    if (regla) notas.push(`Hora extra${EXTRA[regla] ? `, ${minuscula(regla)}` : ""}.${extras.length ? ` En la costa, ${unir(extras)}.` : ""}`);
    if (fechasAltas(r).length) notas.push(`Cobra ${masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)} en ${fechasAltas(r).join(", ")}.`);
    const iguales = Object.keys(CLIENTES).filter((c) => r.clientes?.[c] === "Igual").map((c) => minuscula(CLIENTES[c]));
    if (iguales.length) notas.push(`Al mismo precio que una fiesta, ${iguales.join(", ")}.`);
    for (const c of Object.keys(CLIENTES)) if (r.clientes?.[c] && r.clientes[c] !== "Igual") notas.push(`${CLIENTES[c]}, ${clienteEn(r.clientes, c, "no toca ahí")}.`);
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : "");
    if (aplica(PREGUNTAS.find((p) => p.id === "noches"), r) && ["Sí", "Solo por temporada"].includes(op(r, "noches"))) {
      const { op: si, formato, horas: rato, precio } = r.noches;
      notas.push(`${["Noches fijas", si !== "Sí" && minuscula(si), formato && minuscula(formato), rato, monto(precio) ? `${monto(precio)} por noche` : "que le pregunten el precio"].filter(Boolean).join(", ")}.`);
    }
    if (acepta(r, "festival") && r.festival) {
      const desde = unir([monto(r.festival.pesos), enEuropa(r) && monto(r.festival.euros, "eur")].filter(Boolean));
      notas.push(`${["En un festival", r.festival.minutos, desde ? `desde ${desde}` : "que le pregunten el precio"].filter(Boolean).join(", ")}.`);
    }
    return { formatos, precios, notas, sonido: { [YA_EN_MI_PRECIO]: "incluido", [APARTE]: "aparte", [QUIEN_CONTRATA]: "cliente" }[op(r, "sonido")] || "" };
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
    ["De cinco a diez fotos recientes, con el nombre de quien las tomó", "fotos recientes con el nombre de quien las tomó"],
    ["Un video en vivo que te guste", "un video en vivo"],
  ].filter(Boolean);

  window.VD_PREGUNTAS = PREGUNTAS;
  window.VD_ENPALABRAS = enPalabras;
  window.VD_TARIFAS_DE = tarifasDe;
  window.VD_DIAS_DE = diasDe;
  /* Solo para /cuestionario/ y las pruebas. */
  window.VD_REGLAS = { aplica, camposDe, leFalta, dudas, tabla, porMandar, variosDias, filaEn, dias, esDia, cantidad, dinero, unir, PREGUNTEN, PUBLICA, PRIVADA, EUROPA };
})();
