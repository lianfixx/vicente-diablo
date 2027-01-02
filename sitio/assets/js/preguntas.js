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
 * Todas aceptan además «comentario», lo que quiera agregar. Nunca hace falta y nunca se publica.
 * Tipos de campo: texto, largo, correo, telefono, numero, horas, pesos, euros,
 * una y varias (con «opciones»: "texto" o ["texto", "cómo se ve"]; «sin» quita las que no le tocan). Lo escrito se guarda tal cual y se interpreta al leerlo.
 * Ninguna opción deja el trato abierto, porque todo se cierra en la página. «uno»: basta con llenar uno de esos campos; el que queda vacío es que no lo ofrece.
 * «vivo(r, v)»: la cuenta que se ve debajo mientras contesta. Solo está en su pantalla.
 * «si(r, v)» decide si algo aplica; r son todas las respuestas y v la de esa pregunta. Lo que deja de aplicar se conserva, pero no se usa.
 * «basta»: con escribir ahí ya contestó, aunque no toque ninguna opción. «tope»: cuántas se pueden marcar. «cero»: ahí un 0 también es respuesta, «sin costo».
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
  /* «6,000», «$6 000», «6.000», «6.000,00», «6000 pesos», «6 mil» y «6 mil 500» son cantidades; «depende» es null. */
  function cantidad(v) {
    const s = limpio(v).toLowerCase().replace(/pesos|euros|mxn|eur|[$€\s]/g, "");
    const miles = /^(\d+(?:[.,]\d+)?)mil(\d{1,3})?$/.exec(s);
    if (miles) return Math.round(Number(miles[1].replace(",", ".")) * 1000) + Number(miles[2] || 0);
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) return Number(s.replace(/,/g, ""));
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
    return /^\d+([.,]\d{1,2})?$/.test(s) ? Number(s.replace(",", ".")) : null;
  }
  const numero = (v) => Number(/\d+([.,]\d+)?/.exec(limpio(v))?.[0].replace(",", ".")) || null;
  /* «2», «2.5», «2½», «2 horas y media», «hora y media», «2:30» y «90 minutos», de media en media. «De 3 a 4» no dice cuánto y es null. */
  function horas(v) {
    const t = limpio(v).toLowerCase(), reloj = /^(\d{1,2}):([0-5]\d)/.exec(t), minutos = /^(\d+)\s*min/.exec(t);
    if (/\d\s*(a|o|-|–)\s*\d/.test(t)) return null;
    const n = reloj ? Number(reloj[1]) + reloj[2] / 60 : minutos ? minutos[1] / 60 : (numero(t) || (/^(una )?hora y media/.test(t) ? 1 : 0)) + (/media|½|1\/2/.test(t) ? 0.5 : 0);
    return n > 0 && n <= 24 ? Math.round(n * 2) / 2 || null : null;
  }
  const enHoras = (n) => (n === 0.5 ? "media hora" : `${Math.floor(n)} ${n < 2 ? "hora" : "horas"}${n % 1 ? " y media" : ""}`);
  const dinero = (n, moneda = "mxn") => `${moneda === "eur" ? "€" : "$"}${n.toLocaleString("es-MX", { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })}`;
  /* El 30 de febrero no existe, aunque Date lo lea como 2 de marzo. */
  const esDia = (v) => { const d = /^\d{4}-\d\d-\d\d$/.test(v || "") && new Date(`${v}T12:00:00Z`); return !!d && !Number.isNaN(+d) && d.toISOString().startsWith(v); };
  const hoy = () => new Date(Date.now() - 216e5).toISOString().slice(0, 10); // en México
  const dia = (v, partes = { day: "numeric", month: "long", year: "numeric" }) => new Intl.DateTimeFormat("es-MX", { ...partes, timeZone: "UTC" }).format(new Date(`${v}T12:00:00Z`));
  /* «18 de febrero de 2027» o «del 10 al 25 de marzo de 2027» */
  function dias(desde, hasta) {
    if (!hasta || hasta === desde) return dia(desde);
    const partes = desde.slice(0, 7) === hasta.slice(0, 7) ? { day: "numeric" } : desde.slice(0, 4) === hasta.slice(0, 4) ? { day: "numeric", month: "long" } : undefined;
    return `del ${dia(desde, partes)} al ${dia(hasta)}`;
  }

  /* ---------- Lo que se repite entre preguntas ---------- */
  const FORMATOS = { solo: "Solo", duo: "Dúo", trio: "Trío", banda: "Banda" };
  const HORAS = [["1 hora", "1"], ["1 hora y media", "1½"], ["2 horas", "2"], ["3 horas", "3"], ["4 horas", "4"], "Otra"];
  const YA_EN_MI_PRECIO = "Yo, y ya va en mi precio", APARTE = "Yo, y se cobra aparte", QUIEN_CONTRATA = "Quien me contrata", LLEVA = [YA_EN_MI_PRECIO, APARTE], SIN_LUCES = "No", LUCES_YA = "Sí, y ya van en mi precio", LUCES_APARTE = "Sí, y se cobran aparte";
  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"], CAMBIA = "Cambia cada año", NO_VOY = "No voy";
  const LISTA_TECNICA = "Ya tengo mi lista técnica y se la mando a Emi";
  const FIJO = "Un precio fijo, ya con el viaje", FIJO_Y_VIAJE = "Un precio fijo más el viaje", MAS_VIAJE = "Mi precio de la costa más el viaje";
  const EN_MEXICO = "En otras partes de México", EN_EUROPA = "En Europa", SOLO_COSTA = "Solo en la costa", NO_AHI = "No toco ahí", SOLO_YO = "Solo yo", AL_DE_EUROPA = "Sí, al precio de Europa", AL_DE_LA_COSTA = "Sí, al precio de la costa";
  const MENOS_HORAS = ["Cuesta lo mismo", "Se descuentan, pero cobro por lo menos la mitad"], VACIO = "Deja vacío lo que no ofrezcas.", CUANTO_MAS = ["Lo mismo", "25 % más", "50 % más", ["El doble", "Doble"]];
  const EXTRA = { "Lo mismo que cada hora normal": 1, "La mitad más": 1.5, "El doble": 2 };
  /* Quién lo contrata. De aquí depende qué preguntas le tocan. */
  const QUIENES = { personas: "Personas para su fiesta", bar: "Bares y antros", hotel: "Hoteles y restaurantes", casino: "Casinos", festival: "Festivales y foros", empresa: "Empresas y marcas", gobierno: "Gobiernos y ayuntamientos", causa: "Causas sociales" };
  const UNO = { bar: "un bar", hotel: "un hotel o restaurante", casino: "un casino" }, CLIENTES = { empresa: "Empresa o marca", gobierno: "Gobierno o ayuntamiento", causa: "Causa social" };
  /* Lo que un negocio puede hacer con él además de contratarlo: [lo que acepta, cómo se llama su precio]. */
  const NADA_DE_ESO = "Nada de eso", IMAGEN = { pedazos: ["Subir pedazos del show a sus redes", "Pedazos en sus redes"], grabar: ["Grabar o transmitir el show completo", "El show completo"], campana: ["Usarte en anuncios pagados", "Tres meses de anuncios"], redes: ["Que anuncies su marca en tus redes", "Cada anuncio en tus redes"] };
  const PUBLICA = "Tocada abierta al público", PRIVADA = "Tocada privada", EUROPA = "Temporada en Europa", DESCANSO = "Viaje o descanso";
  const QUE = { [PUBLICA]: "publico", [PRIVADA]: "privado", [EUROPA]: "europa", [DESCANSO]: "descanso" };
  const DADO_DE_ALTA = ["Sí", "No, pero estoy dado de alta en el SAT"];

  const NEGOCIOS = ["bar", "hotel", "casino", "festival", "empresa", "gobierno"], TODO_ANTES = "Todo antes de tocar";
  const CONOCIDAS = "Canciones conocidas de otros artistas", CONTADOR = "Mi contador o contadora", A_MUSICOS = "A los músicos", BAJAR = "Que sí se puede bajar un poco";
  const OCHO_O_MAS = "8 o más", enBanda = (r) => numero(r.formatos?.cuantos === OCHO_O_MAS ? r.formatos.cuantos_otro : r.formatos?.cuantos); // el viaje se cobra por persona: «más de 8» no alcanza para hacer la cuenta
  const FESTIVALES = "Festivales", FIN = "31 de diciembre y 1 de enero", LOS_DOS = "Se suman los dos", EL_MAS_ALTO = "Solo el más alto";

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
  const DOS_O_MAS = "Si contratan dos fechas o más, en todas", sinDos = (r, o) => o === DOS_O_MAS && !conFiesta(r) && !acepta(r, "festival");
  /* Lo marcado que todavía le toca. */
  const opsDe = (p, v, r) => (Array.isArray(v?.ops) ? v.ops.filter((x) => p.opciones.some((o) => [].concat(o)[0] === x) && !p.sin?.(r, x)) : []);
  /* «10» y «10 por ciento» son «10 %»; lo demás se deja como lo escribió. */
  const enPorciento = (x) => (/^\d+([.,]\d+)?\s*(%|por ?ciento)?$/i.test(limpio(x)) ? `${numero(x)} %` : limpio(x));
  const MITAD_Y_ENTRADAS = "La mitad de mi precio y una parte de las entradas", SOLO_ENTRADAS = "Solo una parte de las entradas", DE_LA_VENTA = "Una parte de lo que venda el bar", conVenta = (r, v) => acepta(r, "bar") && !!v.paga?.includes(DE_LA_VENTA);
  /* Lo mismo, en un festival. */
  const SOLO_PRECIO = "No, solo mi precio", MITAD_Y_PARTE = "Sí, con la mitad de mi precio", SOLO_PARTE = "Sí, en lugar de mi precio", pideParte = (v) => [MITAD_Y_PARTE, SOLO_PARTE].includes(v.entradas);
  /* El lugar con el que se comparan los demás: el primero que acepta. */
  const lugarDe = (r) => Object.keys(UNO).find((x) => acepta(r, x));
  const NO_CORTAS = "No hago visitas cortas", conCortas = (r) => !!r.cortas?.ops?.length && !r.cortas.ops.includes(NO_CORTAS);
  const SIN_MI = "Van mis músicos sin mí";
  /* Los precios de una fiesta también son la base de lo que cobra a empresas, gobiernos y causas. */
  const conFiesta = (r) => acepta(r, "personas", ...Object.keys(CLIENTES));
  const FUERA = ["Lo mismo más el viaje", NO_VOY];
  /* Dónde se cobra el viaje aparte. De ahí sale qué se le pregunta del viaje. */
  const cortasLejos = (r) => acepta(r, "personas") && conCortas(r) && viaja(r) && r.cortas.lejos === FUERA[0];
  /* Si un festival le paga el viaje, hace falta saber cuánto es por si piden que vaya en el precio. */
  const viajeFestival = (r) => acepta(r, "festival") && !!r.festival?.cubre?.includes("Viaje");
  const aparteMexico = (r) => enMexico(r) && (viajeFestival(r) || (conFiesta(r) && op(r, "precio_mexico") === MAS_VIAJE) || (deNoche(r) && r.precio_noche?.mexico === FUERA[0]) || cortasLejos(r));
  const aparteCosta = (r) => /más el viaje/.test(r.zona_costa?.resto) || cortasLejos(r) || aparteMexico(r) || (viajeFestival(r) && !enEuropa(r)), masViajeEuropa = (r) => conFiesta(r) && enEuropa(r) && op(r, "precio_europa") === FIJO_Y_VIAJE, aparteEuropa = (r) => masViajeEuropa(r) || (enEuropa(r) && viajeFestival(r));
  /* Cómo se dice «lejos» a quien no sale de la costa. */
  const fueraDe = (r) => (enMexico(r) || enEuropa(r) ? "Fuera de la costa" : "En los lugares que no marcaste");
  const conViajeAparte = (r) => aparteCosta(r) || aparteEuropa(r);
  const altasDe = (v) => (Array.isArray(v?.ops) ? v.ops : []).filter((x) => x !== "Ninguna");
  const horasDe = (r, f) => horas(r.horas?.[f] === "Otra" ? r.horas[`${f}_otra`] : r.horas?.[f]);
  /* Un campo por cada formato que ofrece. */
  const porFormato = (campo, si) => Object.entries(FORMATOS).map(([id, etiqueta]) => ({ id, etiqueta, ...campo, si: (r, v) => ofrece(r, id) && (!si || si(r, v)) }));
  /* «Igual», «Más», «Menos» y cuánto, comparado con otro precio. */
  const comparado = (quienes, si, opciones = () => ["Igual", "Más", "Menos"], base) => Object.entries(quienes).flatMap(([id, etiqueta]) => [
    { id, etiqueta, tipo: "una", opciones: opciones(id), si: (r) => si(r, id), lee: (v) => clienteEn(v, id) },
    { id: `${id}_mas`, tipo: "una", etiqueta: "¿Cuánto más?", falta: `decir cuánto más en ${minuscula(etiqueta)}`, callado: true, opciones: ["10 %", "25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => si(r, id) && v[id] === "Más", vivo: (r, v) => comoQueda(r, factorCliente(v, id), base) },
    { id: `${id}_menos`, tipo: "una", etiqueta: "¿Cuánto menos?", falta: `decir cuánto menos en ${minuscula(etiqueta)}`, callado: true, opciones: ["10 %", "20 %", "30 %", "Otro"], si: (r, v) => si(r, id) && v[id] === "Menos", vivo: (r, v) => comoQueda(r, factorCliente(v, id), base) },
    { id: `${id}_otro`, tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje?", falta: `decir el porcentaje en ${minuscula(etiqueta)}`, rango: (r, v) => (v[id] === "Menos" ? [1, 90] : [1, 300]), callado: true, si: (r, v) => si(r, id) && ((v[id] === "Más" && v[`${id}_mas`] === "Otro") || (v[id] === "Menos" && v[`${id}_menos`] === "Otro")) }]);
  const conHoras = { rotulo: (r, c) => [c.etiqueta, horasDe(r, c.id) && enHoras(horasDe(r, c.id))].filter(Boolean).join(", ") };
  /* Debajo de cada precio, a cuánto sale la hora y cuánto paga a sus músicos. No dice cuánto le queda a él: de ahí salen también sus impuestos, el camino y lo demás. */
  const porHora = (moneda, cuantas) => (r, v, c) => {
    const n = cantidad(v[c.id]), f = c.id.split("_")[0], h = cuantas?.(r, f), m = pagaDe(r, f, moneda);
    return n ? [h && `${dinero(Math.round(n / h), moneda)} por hora`, m && `Pagas ${dinero(m, moneda)} a ${musicosDe(r, f) > 2 ? "tus músicos" : "tu músico"}`].filter(Boolean).join("\n") : "";
  };
  const horasNoche = (r) => horas(r.noche?.horas), enLaNoche = (r, c) => [c.etiqueta, limpio(r.noche?.horas)].filter(Boolean).join(", ");
  const EN_PESOS = { tipo: "pesos", uno: true, rango: [1000, 200000], ...conHoras }, EN_EUROS = { tipo: "euros", uno: true, rango: [100, 15000], ...conHoras, vivo: porHora("eur", horasDe) };
  /* Los doce meses, y al final lo que no se combina con ninguno. */
  const enMeses = (id, etiqueta, fin) => ({ id, etiqueta, tipo: "varias", columnas: 4, sola: fin, opciones: [...MESES.map((m) => [m, m.slice(0, 3)]), ...fin], lee: (v) => minuscula(unir(MESES.filter((m) => v[id].includes(m)).map(minuscula)) || v[id][0]) });
  const confirmar = (id, pregunta, dato, mas) => ({ id, tipo: "confirma", obligatoria: true, pregunta, dato, ...mas });

  /* A dónde lleva su sonido. Donde no lo lleva, lo pone quien contrata. Mientras no diga a dónde, vale para todo. */
  const EN_LA_COSTA = "Fiestas en la costa", EN_BARES = "Bares, hoteles y casinos";
  const A_DONDE_SI = { [EN_LA_COSTA]: conFiesta, [EN_BARES]: deNoche, [FESTIVALES]: (r) => acepta(r, "festival"), "Otras partes de México": enMexico, Europa: enEuropa }, A_DONDE = Object.keys(A_DONDE_SI);
  const llevaA = (r, donde) => LLEVA.includes(op(r, "sonido")) && (!r.sonido.donde?.length || r.sonido.donde.includes(donde));

  /* Dónde sube el precio en fechas altas. Solo se le ofrece lo que hace. */
  const EN_QUE_SI = { "Fiestas y eventos": conFiesta, "Serenatas y visitas cortas": (r) => acepta(r, "personas") && conCortas(r), "Noches en bares, hoteles y casinos": deNoche, [FESTIVALES]: (r) => acepta(r, "festival"), "Lo que toco en Europa": enEuropa }, EN_QUE = Object.keys(EN_QUE_SI);

  const enAvion = (r, v) => enEuropa(r) || !v.mueves?.length || v.mueves.includes("Avión");
  const NO_VUELO = "No voy solo por eso", vuela = (r, v) => !!v.vuelo && v.vuelo !== NO_VUELO;
  const VIAJA_MAS = { id: "mas", tipo: "una", etiqueta: "Además de los músicos, ¿viaja alguien más?", falta: "decir si viaja alguien más", opciones: ["Nadie más", "Una persona", "Dos personas"] };

  const PARTES = [
    ["Para conocerte", [
      { id: "sientan", tipo: "varias", borra: true, obligatoria: true, pregunta: "¿Qué quieres que sienta la gente cuando tocas?", opciones: ["Que la pasen bien", "Que se paren a bailar", "Que canten conmigo", "Que se les olvide el trabajo", "Que se acuerden de alguien", "Que sientan que andan de viaje", "Que me escuchen con calma"] },
      { id: "apodo", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿De dónde sale «El Diablo»?", ayuda: "Como se lo contarías a alguien en la playa.", campos: [
        { id: "cuento", tipo: "largo", etiqueta: "Cómo empezó", falta: "contar de dónde sale", pelon: true },
        { id: "dicen", tipo: "una", etiqueta: "¿Cómo te gusta que te digan?", falta: "decir cómo te gusta que te digan", columnas: 2, opciones: ["Vicente", "Vicente Diablo", "El Diablo", "Como sea"] }] },
      { id: "llegaste", tipo: "texto", borra: true, obligatoria: true, pregunta: "¿Cómo llegaste a Puerto Escondido y por qué te quedaste?", ayuda: "Dinos también de dónde eres y más o menos en qué año llegaste." },
      { id: "recuerdo", tipo: "texto", borra: true, pregunta: "¿Qué tocada no se te olvida?", ayuda: "Dónde fue y qué pasó." },
      confirmar("historia", "Esto cuenta tu página de ti. ¿Nos equivocamos en algo?", [
        "Llevas más de 25 años tocando. Empezaste a los 15 en el transporte público de la Ciudad de México y estudiaste en el Conservatorio Nacional de Música.",
        "Tocas cumbia, salsa, reggae y canción mexicana, en español y con canciones en inglés.",
        "Has cantado en México, España, Países Bajos, Italia, Francia, Marruecos, Malasia, Indonesia, Sri Lanka y Filipinas.",
        "Formaste Maíz d’Elvis en la costa de Oaxaca y tocas con Diablo con Manteca en Mallorca.",
        "Estuviste en Música al carrer, en Pollença (2024), y en el Amsterdam Dance Event (2026).",
        "Cantas Chacahua con LaChilanBalam y Las Palabras de Argán con dbasser. Has estado al frente de la banda de la casa del Foro Atemoztli.",
        "Tus discos son Jazzectro (2022) y Me dicen El Diablo (2024). Lo más nuevo es Loco por tu amor y Dirt Surf."],
        { publica: true, enlace: ["/#el", "Ver tu página"], botones: ["Está bien", "Corregir"], corregir: "¿Qué cambiamos o qué lugar falta presumir?" }),
    ]],

    ["Cómo tocas", [
      { id: "formatos", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿Cómo sales a tocar?", ayuda: "Marca todo lo que ofreces.", opciones: Object.values(FORMATOS),
        campos: [...Object.entries({ solo: "Cuando vas solo", duo: "En dúo", trio: "En trío", banda: "Con banda" }).map(([f, etiqueta]) => ({ id: `${f}_lleva`, etiqueta, tipo: "varias", columnas: 4, opciones: ["Voz", "Guitarra", "Bajo", ["Percusiones", "Percusión"], "Batería", "Acordeón", "Teclado", "Metales"], falta: `decir qué tocan en ${minuscula(FORMATOS[f])}`, si: (r, v) => v.ops?.includes(FORMATOS[f]) })),
          { id: "cuantos", tipo: "una", etiqueta: "¿Cuántos son en la banda, contándote?", falta: "decir cuántos son en la banda", opciones: ["4", "5", "6", "7", [OCHO_O_MAS, "Más"]], si: (r, v) => v.ops?.includes("Banda"), lee: (v) => (v.cuantos === OCHO_O_MAS && numero(v.cuantos_otro) ? String(numero(v.cuantos_otro)) : minuscula(v.cuantos)) },
          { id: "cuantos_otro", tipo: "numero", etiqueta: "¿Cuántos son?", falta: "decir cuántos son en la banda", rango: [8, 20], callado: true, si: (r, v) => v.ops?.includes("Banda") && v.cuantos === OCHO_O_MAS },
          { id: "anuncia", tipo: "una", etiqueta: "Con banda te anunciamos como", falta: "decir con qué nombre se anuncia la banda", une: " ", columnas: 1, opciones: ["Vicente Diablo", "Maíz d’Elvis", "Diablo con Manteca", "Maíz d’Elvis en la costa y Diablo con Manteca en Mallorca"], lee: (v) => v.anuncia, si: (r, v) => v.ops?.includes("Banda") }] },
      { id: "donde_tocas", tipo: "varias", obligatoria: true, pregunta: "Además de la costa de Oaxaca, ¿dónde tocas?", ayuda: "Marca también dónde te gustaría.", opciones: [EN_MEXICO, EN_EUROPA, SOLO_COSTA], sola: [SOLO_COSTA] },
      { id: "armar", tipo: "grupo", obligatoria: true, si: (r) => acompanado(r) && (enMexico(r) || enEuropa(r)), pregunta: "¿Qué puedes armar en cada lugar?", ayuda: "Con músicos que ya viven ahí.", campos: [
        ...Object.entries({ costa: "En la costa de Oaxaca", cdmx: "En Ciudad de México", mallorca: "En Mallorca", holanda: "En Países Bajos" }).map(([id, etiqueta]) => ({ id, etiqueta, tipo: "varias", falta: `decir qué puedes armar ${minuscula(etiqueta)}`, columnas: 4, opciones: [...Object.values(FORMATOS).slice(1), SOLO_YO, ...(id === "costa" ? [] : [NO_AHI])], sola: [SOLO_YO, NO_AHI], sin: (r, o) => ![SOLO_YO, NO_AHI].includes(o) && !ofrece(r, Object.keys(FORMATOS).find((f) => FORMATOS[f] === o)), si: { cdmx: enMexico, mallorca: enEuropa, holanda: enEuropa }[id] })),
        { id: "llevas", tipo: "una", etiqueta: "¿Cuántos músicos de México van contigo a Europa?", falta: "decir cuántos músicos van contigo a Europa", columnas: 4, opciones: ["Ninguno", "Uno", "Dos", "Todos"], si: enEuropa }] },
      { id: "ambiente", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿Qué ambiente puedes poner?", ayuda: "Un hotel busca algo tranquilo y un antro quiere que la gente baile.", opciones: ["Tranquilo, para cenar o platicar", "Para bailar", "Concierto con mis canciones", CONOCIDAS],
        campos: [{ id: "bajito", tipo: "una", suelto: true, etiqueta: "Si piden bajarle al volumen, ¿puedes?", falta: "decir si puedes bajarle al volumen", opciones: ["Sí", "Solo o a dúo", "No"] }] },
      { id: "pedidos", tipo: "una", obligatoria: true, pregunta: "¿Te pueden pedir canciones?", opciones: ["Sí, de las que ya me sé", "Sí, y monto nuevas sin cobrar", "Sí, y las nuevas se cobran aparte", "Prefiero mi repertorio"], campos: [
        { id: "maximo", tipo: "una", etiqueta: "¿Cuántas nuevas, como máximo?", falta: "decir cuántas nuevas", opciones: ["1", "2", "3", "5"], si: (r, v) => /nuevas/.test(v.op) },
        { id: "dias", tipo: "una", etiqueta: "¿Cuántos días antes te las piden?", falta: "decir cuántos días antes te las piden", opciones: [["7 días", "7"], ["15 días", "15"], ["30 días", "30"]], si: (r, v) => /nuevas/.test(v.op) },
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto por canción?", falta: "decir cuánto por canción", rango: [100, 20000], si: (r, v) => /aparte/.test(v.op) },
        { id: "tocas", tipo: "largo", suelto: true, etiqueta: "¿Qué cinco canciones de otros nunca te fallan?", ayuda: "Dicta la canción y de quién es.", falta: "decir qué canciones nunca te fallan", si: (r) => !!r.ambiente?.ops?.includes(CONOCIDAS) }] },
      { id: "reparto", tipo: "grupo", obligatoria: true, pregunta: "¿A qué horas tocas y cuánto aguantas?", campos: [
        { id: "desde", tipo: "una", etiqueta: "Lo más temprano que tocas", falta: "decir desde qué hora", columnas: 3, opciones: [["8 de la mañana", "8 am"], ["10 de la mañana", "10 am"], "Mediodía", "En la tarde", "En la noche", ["A cualquier hora", "Cualquiera"]] },
        { id: "tope", tipo: "una", etiqueta: "Lo más tarde que terminas", falta: "decir hasta qué hora", opciones: [["11 de la noche o antes", "11 pm"], ["12 de la noche", "12 am"], ["1 de la mañana", "1 am"], ["2 de la mañana", "2 am"], ["3 de la mañana", "3 am"], "Sin límite"], columnas: 3 },
        { id: "seguido", tipo: "una", etiqueta: "¿Cuánto tocas sin parar?", falta: "decir cuánto tocas sin parar", columnas: 4, opciones: [["45 minutos", "45 min"], "1 hora", ["1 hora y media", "1½ horas"], ["Todo de corrido", "Todo"]] },
        { id: "descanso", tipo: "una", etiqueta: "Entre una tanda y otra descansas", falta: "decir cuánto descansas", une: " ", opciones: ["10 minutos", "15 minutos", "20 minutos", "30 minutos"].map((x) => [x, x.replace("utos", "")]), si: (r, v) => v.seguido !== "Todo de corrido" },
        { id: "maximo", tipo: "una", etiqueta: "Lo más que tocas en un día", falta: "decir cuántas horas tocas en un día", columnas: 4, opciones: ["2 horas", "3 horas", "4 horas", "5 horas", ["Más de 5 horas", "Más"]] }] },
    ]],

    ["Con quién y dónde", [
      { id: "quien", tipo: "varias", obligatoria: true, pregunta: "¿Quién te puede contratar?", ayuda: "Marca todos con los que sí tocas. Solo te preguntamos de los que marques.", opciones: Object.values(QUIENES), campos: [
        { id: "gente", tipo: "una", etiqueta: "Cuando tocas, ¿cuánta gente va por ti?", falta: "decir cuánta gente llega a verte", columnas: 3, opciones: ["Menos de 50", "De 50 a 150", "De 150 a 400", "Más de 400", "No sé"], si: (r, v) => Array.isArray(v.ops) && v.ops.some((x) => [QUIENES.bar, QUIENES.casino, QUIENES.festival].includes(x)) },
        { id: "no_vuelvo", opcional: true, etiqueta: "¿Hay algún lugar al que no quieras volver?", ayuda: "Nombre y ciudad, para no darles fechas.", si: (r, v) => v.ops?.length > 0 }] },
      { id: "zona_costa", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿Hasta dónde vas sin cobrar el viaje?", ayuda: "Saliendo de Puerto Escondido. Ahí vale tu precio de la costa.",
        opciones: ["Solo Puerto Escondido", "Chacahua y Río Grande", "Mazunte, San Agustinillo y Zipolite", "Puerto Ángel y Pochutla", "Huatulco", "Pinotepa Nacional", "Oaxaca de Juárez"], sola: ["Solo Puerto Escondido"],
        campos: [{ id: "resto", tipo: "una", etiqueta: "¿Y en los que no marcaste?", falta: "decir qué pasa con los que no marcaste", columnas: 1, opciones: ["Cobro lo mismo más el viaje", NO_VOY], si: (r, v) => v.ops?.length > 0 && (v.ops.includes("Solo Puerto Escondido") || v.ops.length < 6) }] },
      { id: "sonido", tipo: "una", obligatoria: true, publica: portada, pregunta: "¿Quién pone el sonido?", opciones: [YA_EN_MI_PRECIO, APARTE, QUIEN_CONTRATA], campos: [
        { id: "costo", tipo: "pesos", etiqueta: "¿Cuánto cuesta por fecha?", falta: "decir cuánto cuesta", rango: [300, 50000], si: (r, v) => v.op === APARTE },
        { id: "donde", tipo: "varias", etiqueta: "¿A dónde sí lo llevas?", falta: "decir a dónde lo llevas", columnas: 2, opciones: A_DONDE, sin: (r, o) => !A_DONDE_SI[o](r), si: (r, v) => LLEVA.includes(v.op) && A_DONDE.filter((o) => A_DONDE_SI[o](r)).length > 1, lee: (v, r) => minuscula(v.donde.filter((o) => A_DONDE_SI[o]?.(r)).join(", ")) },
        { id: "con", tipo: "varias", etiqueta: "¿Con cuáles lo llevas?", falta: "decir en qué formatos lo llevas", columnas: 4, opciones: Object.values(FORMATOS), sin: (r, o) => !ofrece(r, Object.keys(FORMATOS).find((f) => FORMATOS[f] === o)), si: (r, v) => LLEVA.includes(v.op) && r.formatos?.ops?.length !== 1 },
        { id: "personas", tipo: "una", etiqueta: "¿Para cuántas personas alcanza?", ayuda: "Si va más gente, el sonido lo pone quien te contrata.", falta: "decir para cuántas personas alcanza", opciones: ["50", "100", "200", "300", ["Más de 300", "Más"]], si: (r, v) => LLEVA.includes(v.op) },
        { id: "incluye", tipo: "varias", opcional: true, etiqueta: "También incluye", columnas: 2, opciones: [["Micrófono para el brindis", "Micrófono del brindis"], ["Música en los descansos", "Música en descansos"]], si: (r, v) => LLEVA.includes(v.op) },
        { id: "luces", tipo: "una", etiqueta: "¿Llevas luces?", falta: "decir si llevas luces", columnas: 1, opciones: [SIN_LUCES, LUCES_YA, LUCES_APARTE], si: (r, v) => !!v.op && acepta(r, ...NEGOCIOS) },
        { id: "luces_costo", tipo: "pesos", etiqueta: "¿Cuánto cuestan por fecha?", falta: "decir cuánto cuestan las luces", rango: [300, 50000], si: (r, v) => acepta(r, ...NEGOCIOS) && v.luces === LUCES_APARTE }] },
      { id: "tecnica", tipo: "varias", obligatoria: true, pregunta: "Si el lugar pone el sonido, ¿qué debe tener listo?",
        opciones: ["Micrófono para cantar", "Conexión para la guitarra", "Monitores para oírnos", "Micrófonos para los instrumentos", "Batería", "Percusiones", "Amplificadores", "Alguien que maneje el sonido", "Luces", LISTA_TECNICA],
        campos: [{ id: "espacio", tipo: "una", suelto: true, etiqueta: "¿Cuánto espacio necesitas para tocar?", falta: "decir qué espacio necesitan", columnas: 4, opciones: ["2 × 2 m", "3 × 3 m", "4 × 3 m", "6 × 4 m", "Nos acomodamos"] }] },
      { id: "al_llegar", tipo: "varias", obligatoria: true, pregunta: "¿Qué te gusta encontrar cuando llegas a tocar?", ayuda: "Ya pedimos sombra, agua, baño, buena corriente, permisos y dónde estacionarse.",
        opciones: ["Que alguien me reciba y me diga dónde", "Un rato tranquilo antes de salir", "Probar el sonido sin gente", "Que me presenten por mi nombre", "Dónde guardar el equipo", "Con eso me basta"], sola: ["Con eso me basta"],
        campos: [{ id: "llegada", tipo: "una", suelto: true, etiqueta: "Llegas antes para montar y probar", falta: "decir cuánto antes llegas", columnas: 4, opciones: ["1 hora", ["1 hora y media", "1½ horas"], "2 horas", "3 horas"] },
          { id: "ropa", tipo: "una", suelto: true, etiqueta: "Si piden ir de blanco o de gala, ¿van así?", falta: "decir si van con cierta ropa", opciones: ["Sí", "Si nos la dan", "No"] }, { id: "mal", opcional: true, suelto: true, etiqueta: "¿Y qué es lo que más te molesta?" }] },
      { id: "factura", tipo: "una", obligatoria: true, pregunta: "¿Puedes dar factura?", ayuda: "Si no puedes o no sabes, no pasa nada.", opciones: [...DADO_DE_ALTA, "No estoy dado de alta", "No sé"], campos: [
        { id: "alta", tipo: "una", etiqueta: "¿Te darías de alta para tocar donde piden factura?", falta: "decir si te darías de alta", columnas: 1, opciones: ["Sí", "Primero quiero entenderlo", "Por ahora no"], si: (r, v) => !!v.op && !DADO_DE_ALTA.includes(v.op) },
        { id: "quien", tipo: "una", etiqueta: "¿Quién hace tus facturas?", falta: "decir quién hace tus facturas", columnas: 3, opciones: ["Yo", [CONTADOR, "Mi contador"], ["Nadie todavía", "Nadie"]], si: (r, v) => DADO_DE_ALTA.includes(v.op) },
        { id: "correo", tipo: "correo", opcional: true, etiqueta: "¿A qué correo le mandamos los datos?", ayuda: "Pídele permiso antes de darnos su correo.", si: (r, v) => DADO_DE_ALTA.includes(v.op) && v.quien === CONTADOR },
        { id: "papeles", tipo: "varias", opcional: true, suelto: true, etiqueta: "¿Cuáles de estos papeles ya tienes?", ayuda: "Solo dinos cuáles, no los mandes.", si: (r) => acepta(r, "empresa", "gobierno"), columnas: 2, sola: ["Ninguno", "No sé qué son"],
          opciones: ["Al corriente en el SAT", "Firma electrónica", "Seguro por daños", "Registro REPSE", "Ninguno", "No sé qué son"] }],
        aviso: { si: (r, v) => DADO_DE_ALTA.includes(v.op), texto: "El IVA va dentro de los precios que vas a poner. Si cobras $11,600, $10,000 son de tu trabajo y $1,600 de IVA." } },
    ]],

    ["Cómo te va hoy", [
      { id: "llegan", tipo: "varias", borra: true, obligatoria: true, pregunta: "¿Cómo te llegan hoy las tocadas?", ayuda: "Marca las tres que más.", tope: 3, opciones: ["Me recomiendan", "Me vuelven a llamar los mismos", "Me oyen tocar y me piden el número", "Me escriben por mis redes", "Voy yo a los lugares y me ofrezco", "Me invitan otros músicos", "Por una agencia o alguien que organiza eventos", "Casi no me llegan"], sola: ["Casi no me llegan"] },
      { id: "conocen", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Dónde ya te conocen y te volverían a llamar?", ayuda: "Basta el lugar y la ciudad.", campos: [
        { id: "costa", etiqueta: "En la costa de Oaxaca", falta: "decir dónde te conocen en la costa" },
        { id: "mexico", opcional: true, etiqueta: "En el resto de México", si: enMexico },
        { id: "europa", opcional: true, etiqueta: "En Europa", si: enEuropa },
        { id: "mejor", tipo: "una", etiqueta: "¿Dónde te ha ido mejor?", falta: "decir dónde te ha ido mejor", opciones: ["En la costa", "En México", "En Europa"], si: (r) => enMexico(r) || enEuropa(r) }] },
      { id: "meses", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿En qué meses tienes más trabajo y en cuáles menos?", ayuda: "Para buscarte fechas antes de los meses flojos.", campos: [
        { ...enMeses("mas", "Más trabajo", [CAMBIA]), falta: "decir en qué meses tienes más" }, { ...enMeses("menos", "Menos trabajo", [CAMBIA]), falta: "decir en qué meses tienes menos" },
        { id: "bueno", tipo: "una", etiqueta: "¿Cuántas veces tocas en un mes bueno?", falta: "decir cuánto tocas en un mes bueno", columnas: 4, opciones: ["1 a 4", "5 a 10", "11 a 20", "Más de 20"] },
        { id: "flojo", tipo: "una", etiqueta: "¿Y en uno flojo?", falta: "decir cuánto tocas en un mes flojo", columnas: 4, opciones: ["Ninguna", "1 a 4", "5 a 10", "Más de 10"] }] },
      { id: "cobro_hoy", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Cómo te pagan hoy?", ayuda: "Para cuidarte de quien se tarda o no paga.", campos: [
        { id: "forma", tipo: "varias", etiqueta: "Te pagan", falta: "decir cómo te pagan", une: " ", columnas: 2, opciones: ["En efectivo", "Por transferencia", "Con tarjeta", ["Por PayPal, Wise o algo parecido", "Por PayPal o Wise"]] },
        { id: "antes", tipo: "una", etiqueta: "¿Pides una parte antes?", falta: "decir si pides una parte antes", opciones: ["Siempre", "A veces", "Casi nunca"] },
        { id: "acuerdo", tipo: "una", etiqueta: "¿Cómo quedan de acuerdo?", falta: "decir cómo quedan de acuerdo", opciones: ["De palabra", "Por mensaje", "Con contrato"] },
        { id: "deben", tipo: "una", etiqueta: "¿Te han quedado a deber?", falta: "decir si te han quedado a deber", columnas: 1, opciones: ["Nunca", "Se tardan, pero pagan", "Sí, y no pagaron"] },
        { id: "tardan", tipo: "varias", etiqueta: "¿Con quiénes te pasa más?", falta: "decir con quiénes te pasa más", columnas: 2, opciones: ["Personas en su fiesta", "Bares y antros", "Hoteles y restaurantes", "Empresas", "Festivales", "Gobierno"], si: (r, v) => !!v.deben && v.deben !== "Nunca" }] },
      { id: "cuentas", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Cómo decides cuánto cobrar?", ayuda: "Con esto revisamos que no salgas perdiendo.", campos: [
        { id: "fijas", tipo: "varias", etiqueta: "Te fijas en", falta: "decir en qué te fijas", une: " ", columnas: 2, opciones: ["Cuánta gente va", "Qué tan lejos es", "Cuántos músicos llevo", "Quién me contrata", "La temporada", "Lo que pueden pagar", "Siempre cobro lo mismo"], sola: ["Siempre cobro lo mismo"], dice: { "Siempre cobro lo mismo": "Siempre cobras lo mismo" } },
        { id: "pagas", tipo: "varias", etiqueta: "De lo que cobras, tú pagas", falta: "decir qué pagas tú", une: " ", columnas: 2, opciones: [A_MUSICOS, "Al del sonido", "Renta de equipo", "Gasolina o boletos", "Hospedaje y comidas", "Impuestos", "Nada de esto"], sola: ["Nada de esto"], dice: { "Nada de esto": "De lo que cobras, tú no pagas nada de esto" } },
        { id: "musico", tipo: "pesos", opcional: true, etiqueta: "¿Cuánto le das a cada músico por tocada?", ayuda: "Junto a cada precio vas a ver cuánto les pagas.", rango: [200, 30000], si: (r, v) => !!v.pagas?.includes(A_MUSICOS) },
        { id: "musico_euros", tipo: "euros", opcional: true, etiqueta: "¿Y a cada músico en Europa?", rango: [30, 3000], si: (r, v) => enEuropa(r) && !!v.pagas?.includes(A_MUSICOS) }] },
    ]],

    ["Fiestas y eventos", [
      { id: "horas", tipo: "grupo", obligatoria: true, publica: portada, si: conFiesta, pregunta: "¿Cuántas horas tocas en una fiesta normal?", ayuda: "Solo el tiempo que tocas, sin descansos.",
        campos: porFormato({ tipo: "una", opciones: HORAS }).flatMap((c) => [
          { ...c, lee: (v, r) => (horasDe(r, c.id) ? enHoras(horasDe(r, c.id)) : limpio(v[`${c.id}_otra`])) },
          { id: `${c.id}_otra`, tipo: "horas", etiqueta: "¿Cuántas horas?", falta: `decir cuántas horas en ${minuscula(c.etiqueta)}`, rango: [0.5, 8], callado: true, si: (r, v) => c.si(r, v) && v[c.id] === "Otra" }]) },
      { id: "precio_costa", tipo: "grupo", obligatoria: true, publica: portada, si: conFiesta, pregunta: "¿Cuánto cobras por una fiesta en la costa?",
        ayuda: (r) => `Ya con tus músicos, impuestos, traslado, comidas${llevaA(r, EN_LA_COSTA) && op(r, "sonido") === YA_EN_MI_PRECIO ? ", sonido" : ""} y hospedaje si hace falta. ${VACIO}`,
        campos: [...porFormato({ ...EN_PESOS, vivo: porHora("mxn", horasDe) }),
          { id: "musico_mas", tipo: "pesos", opcional: true, etiqueta: "Cada músico de más en la banda", rango: [300, 30000], si: (r) => ofrece(r, "banda") },
          { id: "gente", tipo: "una", etiqueta: "Si van más de 150 personas", falta: "decir cuánto cobras si van más de 150", columnas: 4, opciones: CUANTO_MAS, vivo: (r, v) => comoQueda(r, 1 + porciento(v.gente) / 100, costaDe) }] },
      { id: "hora_extra", tipo: "una", obligatoria: true, si: conFiesta, pregunta: "¿Cuánto cobras por cada hora extra?", ayuda: (r) => `Así nadie lo discute esa noche.${enMexico(r) ? " En todo México cuesta lo mismo." : ""}`, opciones: [...Object.keys(EXTRA), "Otra cantidad"],
        detalle: (r, o) => (EXTRA[o] ? mayuscula(unir(Object.keys(FORMATOS).filter((f) => extraDe(r, f, o)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f, o))}`))) : ""),
        campos: [...Object.keys(FORMATOS).map((f) => ({ id: f, tipo: "pesos", etiqueta: FORMATOS[f], falta: `la hora extra en ${minuscula(FORMATOS[f])}`, rango: [300, 100000], si: (r, v) => v.op === "Otra cantidad" && ofrece(r, f) && (enPesos(r, f) || !alguno(r, "precio_costa")) })),
          { id: "europa", tipo: "una", etiqueta: "En Europa, cada hora extra", falta: "decir cuánto es la hora extra en Europa", columnas: 1, opciones: Object.keys(EXTRA), si: (r, v) => v.op === "Otra cantidad" && enEuropa(r) },
          { id: "pago", tipo: "una", etiqueta: "¿Cuándo te la pagan?", falta: "decir cuándo te la pagan", columnas: 2, opciones: [["Antes de seguir tocando", "Antes de tocarla"], "Al día siguiente"], si: (r, v) => !!v.op },
          { id: "mas", tipo: "una", etiqueta: "Si desde el principio piden más horas", falta: "decir qué pasa si piden más horas", columnas: 2, opciones: [["Se cobran como hora extra", "Como hora extra"], ["Se cobran como hora normal", "Como hora normal"]], si: (r, v) => !!v.op && EXTRA[v.op] !== 1 },
          { id: "menos", tipo: "una", etiqueta: "Si piden menos horas", falta: "decir qué pasa si piden menos horas", columnas: 1, opciones: MENOS_HORAS, si: (r, v) => !!v.op }] },
      { id: "cortas", tipo: "varias", obligatoria: true, si: portada, pregunta: "¿Haces serenatas y visitas cortas?", opciones: ["Serenata", "Mañanitas", "Pedida de mano", "Cena romántica", "Ceremonia de boda o misa", "Funeral", NO_CORTAS], sola: [NO_CORTAS], campos: [
        { id: "dura", tipo: "una", etiqueta: "¿Cuánto duran?", falta: "decir cuánto duran", opciones: [["30 minutos", "30 min"], ["45 minutos", "45 min"], "1 hora"], si: (r) => conCortas(r) },
        ...["solo", "duo", "trio"].map((f) => ({ id: f, tipo: "pesos", uno: true, etiqueta: `${FORMATOS[f]}, en la costa`, falta: `el precio en ${minuscula(FORMATOS[f])}`, rango: [300, 60000], si: (r) => conCortas(r) && ofrece(r, f), ...(f === "solo" && { ayuda: VACIO }) })),
        { id: "conexion", tipo: "una", etiqueta: "Si no hay dónde conectarse", falta: "decir qué haces si no hay dónde conectarse", columnas: 3, opciones: [["Canto sin bocina", "Sin bocina"], ["Llevo bocina de pila", "Bocina de pila"], ["Necesito un contacto", "Con contacto"]], si: (r) => conCortas(r) },
        { id: "ceremonia", tipo: "una", etiqueta: "La ceremonia, si también tocas en la fiesta", falta: "decir qué pasa con la ceremonia", columnas: 2, opciones: ["Va incluida", "Se cobra aparte"], si: (r, v) => conCortas(r) && v.ops.includes("Ceremonia de boda o misa") },
        { id: "lejos", tipo: "una", etiqueta: "Fuera de la costa", rotulo: fueraDe, falta: "decir si vas más lejos", columnas: 2, opciones: FUERA, pelon: true, lee: (v, r) => `${fueraDe(r)}, ${minuscula(v.lejos)}`, si: (r) => conCortas(r) && viaja(r) }] },
      { id: "precio_mexico", tipo: "una", obligatoria: true, publica: portada, si: (r) => conFiesta(r) && enMexico(r), pregunta: "¿Cuánto cobras en otra parte de México?", ayuda: "La misma fiesta, ya con músicos, impuestos, viaje, hospedaje y comidas. El precio fijo vale igual cerca que lejos.", opciones: [FIJO, MAS_VIAJE],
        campos: porFormato({ ...EN_PESOS, vivo: porHora("mxn", horasDe) }, (r, v) => v.op === FIJO), nota: (r, v) => (v.op === FIJO ? VACIO : "") },
      { id: "precio_europa", tipo: "una", obligatoria: true, publica: portada, si: (r) => conFiesta(r) && enEuropa(r), pregunta: "¿Cuánto cobras en Europa cuando ya estás allá?", ayuda: "La misma fiesta, ya con músicos, impuestos, hospedaje y comidas. Aquí el viaje es moverte dentro de Europa.", opciones: [FIJO, FIJO_Y_VIAJE],
        campos: porFormato(EN_EUROS, (r, v) => [FIJO, FIJO_Y_VIAJE].includes(v.op)), nota: (r, v) => (v.op ? VACIO : "") },
    ]],

    ["Bares, hoteles y casinos", [
      { id: "noche", tipo: "grupo", obligatoria: true, si: deNoche, pregunta: "¿Cómo es una noche normal en un bar, un hotel o un casino?", campos: [
        { id: "horas", tipo: "una", etiqueta: "¿Cuántas horas tocas?", falta: "decir cuántas horas tocas", pelon: true, opciones: HORAS.slice(0, 5) },
        { id: "mas", tipo: "una", etiqueta: "¿Cuánto cuesta cada hora de más?", falta: "decir cuánto cuesta cada hora de más", columnas: 1, opciones: Object.keys(EXTRA) },
        { id: "menos", tipo: "una", etiqueta: "Si piden menos horas", falta: "decir qué pasa si piden menos horas", columnas: 1, opciones: MENOS_HORAS },
        { id: "pides", tipo: "varias", etiqueta: "Además del pago pides", falta: "decir qué pides además del pago", une: " ", columnas: 2, opciones: ["Cena", "Bebidas", ["Entradas para invitados", "Entradas"], ["Hospedaje, si es lejos", "Hospedaje"], "Nada más"], sola: ["Nada más"], dice: { "Nada más": "Además del pago no pides nada" } },
      ] },
      { id: "pago_bar", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, "bar"), pregunta: "¿Cómo te puede pagar un bar?", campos: [
        { id: "paga", tipo: "varias", etiqueta: "Marca todas las que aceptes", falta: "decir cómo aceptas que te pague un bar", pelon: true, columnas: 1, opciones: ["Una cantidad fija", MITAD_Y_ENTRADAS, SOLO_ENTRADAS, DE_LA_VENTA], si: (r) => acepta(r, "bar") },
        { id: "parte", tipo: "una", etiqueta: "¿Qué parte de las entradas pides?", falta: "decir qué parte de las entradas pides", opciones: ["50 %", "60 %", "70 %", "80 %", "Otro"], si: conEntradas, lee: (v) => (v.parte === "Otro" ? enPorciento(v.parte_otro) || "Otro" : v.parte) },
        { id: "parte_otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje de las entradas?", falta: "decir el porcentaje de las entradas", rango: [1, 100], callado: true, si: (r, v) => conEntradas(r, v) && v.parte === "Otro" },
        { id: "venta", tipo: "una", etiqueta: "¿Qué parte de la venta pides?", falta: "decir qué parte de la venta pides", opciones: ["5 %", "10 %", "15 %", "20 %", "30 %"], si: conVenta },
        { id: "minimo", tipo: "una", etiqueta: "Si esa parte sale baja, ¿cuánto te llevas por lo menos?", falta: "decir cuánto te llevas por lo menos", columnas: 4, opciones: ["100 %", "75 %", "50 %", "Nada"], ayuda: "De tu precio de una noche.", si: (r, v) => conVenta(r, v) || (acepta(r, "bar") && !!v.paga?.includes(SOLO_ENTRADAS)) }] },
      { id: "precio_noche", tipo: "grupo", obligatoria: true, si: deNoche, pregunta: "¿Cuánto cobras por una sola noche?", ayuda: (r) => `En la costa, lo que te paga ${UNO[lugarDe(r)]}. Ya con músicos, traslado e impuestos. ${VACIO}`,
        campos: [...porFormato({ tipo: "pesos", uno: true, rango: [500, 200000], rotulo: enLaNoche, vivo: porHora("mxn", horasNoche) }),
          ...comparado({ hotel: "En un hotel o restaurante", casino: "En un casino" }, (r, id) => acepta(r, id) && lugarDe(r) !== id, undefined, nocheDe),
          { id: "mexico", tipo: "una", etiqueta: "En otra parte de México", falta: "decir cómo cobras en otra parte de México", columnas: 2, opciones: FUERA, si: enMexico }] },
      { id: "noche_europa", tipo: "grupo", obligatoria: true, si: (r) => deNoche(r) && enEuropa(r), pregunta: "¿Cuánto cobras por una noche en Europa?", ayuda: `Cuando ya estás allá. Es el total que paga el lugar, por las mismas horas. ${VACIO}`, campos: porFormato({ tipo: "euros", uno: true, rango: [50, 30000], rotulo: enLaNoche, vivo: porHora("eur", horasNoche) }) },
      { id: "noches", tipo: "una", obligatoria: true, si: deNoche, pregunta: "¿Tocas varias noches en un mismo lugar?", ayuda: "Todos los viernes o una temporada completa.", opciones: ["Sí", "Solo por temporada", "No"], campos: [
        { id: "semana", tipo: "una", etiqueta: "¿Cuántas por semana, como máximo?", falta: "decir cuántas por semana", opciones: ["1", "2", "3", "4", "5"], si: conNoches },
        { id: "tiempo", tipo: "una", etiqueta: "¿Hasta cuánto tiempo?", falta: "decir hasta cuánto tiempo", columnas: 4, opciones: ["Un mes", ["Tres meses", "3 meses"], ["Seis meses", "6 meses"], ["Más de seis meses", "Más de 6"]], si: conNoches },
        { id: "baja", tipo: "una", etiqueta: "¿Cuánto menos cobras por cada una?", falta: "decir cuánto menos cobras por cada una", opciones: ["Nada", "10 %", "20 %", "30 %", "Otro"], si: conNoches, lee: (v) => bajaDe(v), vivo: (r, v) => comoQueda(r, 1 - (numero(bajaDe(v)) || 0) / 100, nocheDe, " por noche") },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje?", falta: "decir el porcentaje", rango: [1, 90], callado: true, si: (r, v) => conNoches(r, v) && v.baja === "Otro" },
        { id: "desde", tipo: "una", etiqueta: "¿Desde cuántas noches baja?", falta: "decir desde cuántas noches baja", opciones: ["2", "4", "8", "12"], si: (r, v) => conNoches(r, v) && !!v.baja && v.baja !== "Nada" },
        { id: "cubre", tipo: "una", etiqueta: "Si una noche no puedes", falta: "decir qué pasa si una noche no puedes", columnas: 3, opciones: [["Va otro músico de confianza", "Va otro músico"], "La repongo", "Se descuenta"], si: conNoches },
        { id: "lejos", tipo: "varias", etiqueta: "Para quedarte una temporada lejos necesitas", falta: "decir qué necesitas para quedarte lejos", une: " ", columnas: 2, opciones: ["Cuarto para mí solo", "Comidas", "Boletos", "Días libres", "Llevar a alguien", "No me quedo lejos"], sola: ["No me quedo lejos"], dice: { "No me quedo lejos": "No te quedas una temporada lejos" }, si: (r, v) => conNoches(r, v) && viaja(r) },
        { id: "termina", tipo: "una", etiqueta: "Para terminar antes, avisan con", falta: "decir con cuánto tiempo avisan", une: " ", opciones: ["15 días", "30 días", "60 días"], si: conNoches },
        { id: "cerca", tipo: "una", etiqueta: "¿Cuánto más por no tocar en otro lugar cerca?", falta: "decir cuánto más por no tocar cerca", columnas: 4, opciones: ["Nada", "25 %", "50 %", "No acepto"], si: (r, v) => !!v.op },
        { id: "cerca_tiempo", tipo: "una", etiqueta: "¿Por cuánto tiempo, como máximo?", falta: "decir por cuánto tiempo no tocas cerca", columnas: 3, opciones: [["Dos semanas", "2 semanas"], ["Un mes", "1 mes"], ["Tres meses", "3 meses"]], si: (r, v) => !!v.op && !!v.cerca && v.cerca !== "No acepto" }] },
    ]],

    ["Festivales y empresas", [
      { id: "festival", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, "festival"), pregunta: "¿Cuánto cobras en un festival?", ayuda: (r) => `${enEuropa(r) ? "En México. " : ""}Tu precio para hasta 1,000 personas, ya con músicos e impuestos. Con menos minutos cuesta lo mismo. ${VACIO}`, campos: [
        { id: "minutos", tipo: "una", etiqueta: "¿Cuántos minutos tocas?", falta: "decir cuántos minutos", opciones: [["30 minutos", "30"], ["45 minutos", "45"], ["60 minutos", "60"], ["90 minutos", "90"]] },
        ...porFormato({ tipo: "pesos", uno: true, rango: [1000, 500000], vivo: porHora("mxn") }),
        { id: "media", tipo: "una", etiqueta: "Por cada media hora más", falta: "decir cuánto sumas por cada media hora más", columnas: 4, opciones: ["Lo mismo", "10 % más", "25 % más", "50 % más"], vivo: (r, v) => { const e = ejemplo(r, festivalDe), n = numero(v.minutos); return e && n && porciento(v.media) ? `${mayuscula(EN_UNA[e.f])}, ${n + 30} minutos serían ${dinero(decena(e.precio * (1 + porciento(v.media) / 100)))}` : ""; } },
        { id: "grande", tipo: "una", etiqueta: "Si van más de 1,000 personas", falta: "decir cuánto cobras si van más de 1,000", columnas: 4, opciones: CUANTO_MAS, vivo: (r, v) => comoQueda(r, 1 + porciento(v.grande) / 100, festivalDe) },
        { id: "entradas", tipo: "una", etiqueta: "¿Aceptas una parte de las entradas?", falta: "decir si aceptas una parte de las entradas", columnas: 1, opciones: [SOLO_PRECIO, MITAD_Y_PARTE, SOLO_PARTE] },
        { id: "parte", tipo: "una", etiqueta: "¿Qué parte pides?", falta: "decir qué parte de las entradas pides", opciones: ["10 %", "25 %", "50 %", "70 %", "Otro"], si: (r, v) => pideParte(v), lee: (v) => (v.parte === "Otro" ? enPorciento(v.parte_otro) || "Otro" : v.parte) },
        { id: "parte_otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje de las entradas?", falta: "decir el porcentaje de las entradas", rango: [1, 100], callado: true, si: (r, v) => pideParte(v) && v.parte === "Otro" },
        { id: "minimo", tipo: "una", etiqueta: "Si esa parte sale baja, ¿cuánto te llevas por lo menos?", falta: "decir cuánto te llevas por lo menos", columnas: 4, opciones: ["100 %", "75 %", "50 %", "Nada"], ayuda: "De tu precio de festival.", si: (r, v) => v.entradas === SOLO_PARTE },
        { id: "cubre", tipo: "varias", etiqueta: "Aparte te cubren", falta: "decir qué te cubren aparte", une: " ", columnas: 2, opciones: ["Viaje", "Hospedaje", "Comidas", "Traslados allá", "Ya va en lo que cobro"], sola: ["Ya va en lo que cobro"], dice: { "Ya va en lo que cobro": "El viaje, el hospedaje y las comidas ya van en lo que cobras" } },
        { id: "cerca", tipo: "una", etiqueta: "¿Cuánto tiempo aceptas no tocar en la misma ciudad?", ayuda: "Si piden más, contestamos que no.", falta: "decir cuánto aceptas no tocar cerca", columnas: 4, opciones: ["Nada", ["Hasta dos semanas", "2 semanas"], ["Hasta un mes", "1 mes"], ["Hasta tres meses", "3 meses"]] }] },
      { id: "festival_europa", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, "festival") && enEuropa(r), pregunta: "¿Y en un festival de Europa?", ayuda: `Cuando ya estás allá, por los mismos minutos. ${VACIO}`, campos: porFormato({ tipo: "euros", uno: true, rango: [100, 30000], vivo: porHora("eur") }) },
      { id: "clientes", tipo: "grupo", obligatoria: true, si: (r) => acepta(r, ...Object.keys(CLIENTES)), pregunta: "¿Cobras igual a empresas, gobierno y causas sociales?", ayuda: "Comparado con una fiesta del mismo tamaño. El porcentaje va sobre la música, no sobre el viaje ni el sonido.",
        campos: [...comparado(CLIENTES, (r, id) => acepta(r, id), (id) => ["Igual", "Más", "Menos", ...(id === "causa" ? ["Gratis"] : [])], costaDe),
          { id: "gratis", tipo: "varias", etiqueta: "Si es gratis, ¿qué te cubren?", falta: "decir qué te cubren si es gratis", columnas: 2, opciones: ["El viaje", "El sonido", "El pago de mis músicos", "Nada"], sola: ["Nada"], si: (r, v) => acepta(r, "causa") && v.causa === "Gratis" },
          { id: "gratis_musico", tipo: "pesos", etiqueta: "¿Cuánto por cada músico?", falta: "decir cuánto por cada músico", rango: [200, 30000], si: (r, v) => acepta(r, "causa") && v.causa === "Gratis" && !!v.gratis?.includes("El pago de mis músicos") },
          { id: "gratis_cuantas", tipo: "una", etiqueta: "¿Cuántas gratis al año, como máximo?", falta: "decir cuántas gratis al año", opciones: ["1", "2", "3", "6"], si: (r, v) => acepta(r, "causa") && v.causa === "Gratis" }] },
      { id: "imagen", tipo: "varias", obligatoria: true, si: (r) => acepta(r, ...NEGOCIOS), pregunta: "Si un negocio te graba o usa tu imagen, ¿qué aceptas?", ayuda: "Se cobra además de tu precio. Pon 0 si no cobras.", opciones: [...Object.values(IMAGEN).map(([o]) => o), NADA_DE_ESO], sola: [NADA_DE_ESO], sin: (r, o) => o === IMAGEN.redes[0] && !acepta(r, "empresa"),
        campos: Object.entries(IMAGEN).map(([id, [o, etiqueta]]) => ({ id, etiqueta, tipo: "pesos", cero: true, falta: `decir cuánto cobras por ${minuscula(etiqueta)}`, rango: [200, 500000], si: (r, v) => !!v.ops?.includes(o) && (id !== "redes" || acepta(r, "empresa")) })) },
    ]],

    ["Tus reglas", [
      { id: "fechas_altas", tipo: "varias", nombres: true, obligatoria: true, pregunta: "¿En qué fechas cobras más?", opciones: ["Ninguna", "14 de febrero", "Semana Santa, de Ramos a Pascua", "10 de mayo", "Julio y agosto", "15 y 16 de septiembre", "Día de Muertos, 1 y 2 de noviembre", "Posadas, del 16 al 23 de diciembre", "24 y 25 de diciembre", "Del 26 al 30 de diciembre", FIN], sola: ["Ninguna"], campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto más?", falta: "decir cuánto más", opciones: ["25 %", "50 %", ["El doble", "Doble"], "Otro"], si: (r, v) => altasDe(v).length > 0, lee: (v) => masDe(v.cuanto, v.otro), vivo: (r, v) => comoQueda(r, factor(v.cuanto, v.otro)) },
        { id: "otro", tipo: "numero", signo: "%", etiqueta: "¿Qué porcentaje más?", falta: "decir el porcentaje", rango: [1, 300], callado: true, si: (r, v) => altasDe(v).length > 0 && v.cuanto === "Otro" },
        { id: "fin", tipo: "una", etiqueta: "¿Y el 31 de diciembre?", falta: "decir cuánto más el 31 de diciembre", opciones: ["Igual", ["El doble", "Doble"], ["El triple", "Triple"]], si: (r, v) => altasDe(v).length > 1 && v.ops.includes(FIN) },
        { id: "donde", tipo: "varias", etiqueta: "¿En qué lo cobras?", falta: "decir en qué lo cobras", columnas: 2, opciones: EN_QUE.map((x) => [x, x.replace("Noches en bares, hoteles y casinos", "Bares y hoteles").replace("Serenatas y visitas cortas", "Serenatas").replace("Lo que toco en ", "")]), sin: (r, o) => !EN_QUE_SI[o](r), si: (r, v) => altasDe(v).length > 0 && EN_QUE.filter((o) => EN_QUE_SI[o](r)).length > 1, lee: (v, r) => minuscula(v.donde.filter((o) => EN_QUE_SI[o]?.(r)).join(", ")) },
        { id: "junta", tipo: "una", etiqueta: "Si se juntan dos aumentos", ayuda: "Por ejemplo, una empresa en Semana Santa. Sumados, 25 % y 50 % son 75 %.", falta: "decir qué pasa si se juntan dos aumentos", columnas: 2, opciones: [LOS_DOS, EL_MAS_ALTO], si: (r, v) => altasDe(v).length > 0 },
        { id: "adelante", tipo: "una", suelto: true, etiqueta: "Para fechas de 2028 cobras", falta: "decir cuánto cobras para 2028", une: " ", columnas: 4, opciones: ["Lo mismo", "5 % más", "10 % más", "15 % más"] }] },
      { id: "rebaja", tipo: "varias", obligatoria: true, pregunta: "¿Qué descuento das sin que te lo pidan?", ayuda: "El mismo para todo lo que marques, aunque se junten. En tus fechas altas no hay.",
        opciones: ["Ninguno", "De lunes a jueves", DOS_O_MAS, "Si pagan todo al apartar", "A quien ya me contrató antes"], sola: ["Ninguno"], sin: sinDos, campos: [
        { id: "cuanto", tipo: "una", etiqueta: "¿Cuánto?", falta: "decir cuánto", opciones: ["5 %", "10 %", "15 %", "20 %"], si: (r, v) => Array.isArray(v.ops) && v.ops.some((x) => x !== "Ninguno" && !sinDos(r, x)), vivo: (r, v) => comoQueda(r, 1 - (numero(v.cuanto) || 0) / 100) }] },
      { id: "regateo", tipo: "varias", obligatoria: true, pregunta: "Si te ofrecen menos, ¿qué contestamos?", ayuda: "Quien te contrata nunca ve esto.", opciones: ["Que puedo tocar menos tiempo", "Que puedo ir con menos músicos", "Que ellos pongan el sonido, la cena o el hospedaje", BAJAR, "Que ese es mi precio"], sola: ["Que ese es mi precio"], sin: (r, o) => o === "Que puedo ir con menos músicos" && !acompanado(r), campos: [
        { id: "cambio", tipo: "una", etiqueta: "¿Cuánto bajas si ellos ponen algo de eso?", falta: "decir cuánto bajas si ellos ponen algo", opciones: ["5 %", "10 %", "15 %", "20 %"], si: (r, v) => marco(v, /^Que ellos/) },
        { id: "hasta", tipo: "una", etiqueta: "¿Cuánto bajas, como máximo?", ayuda: "Ya cuenta cualquier otro descuento. Si ofrecen menos, contestamos que no.", falta: "decir cuánto bajas, como máximo", opciones: ["5 %", "10 %", "20 %", "30 %"], si: (r, v) => !!v.ops?.includes(BAJAR), vivo: (r, v) => { const e = ejemplo(r, costaDe) || ejemplo(r, nocheDe), n = numero(v.hasta); return e && n ? `Lo menos ${EN_UNA[e.f]} sería ${dinero(decena(e.precio * (1 - n / 100)))}` : ""; } }] },
      { id: "espera", tipo: "varias", obligatoria: true, pregunta: "¿Cuándo te tiene que pagar un negocio?", ayuda: "Marca todas las que aceptes.", si: (r) => acepta(r, ...NEGOCIOS), opciones: [TODO_ANTES, "La mitad antes y la mitad esa noche", "Todo esa misma noche", "La mitad antes y la mitad después", "Todo después"], campos: [
        { id: "dias", tipo: "una", etiqueta: "¿Cuántos días esperas, como máximo?", falta: "decir cuántos días esperas", opciones: [["15 días", "15"], ["30 días", "30"], ["60 días", "60"]], si: (r, v) => marco(v, /después/) },
        { id: "a_quien", tipo: "varias", etiqueta: "¿A quiénes les das ese tiempo?", falta: "decir a quiénes les das ese tiempo", columnas: 2, opciones: NEGOCIOS.map((x) => [QUIENES[x], QUIENES[x].replace(/ y ayuntamientos| y foros| y marcas/, "")]), sin: (r, o) => !NEGOCIOS.some((x) => QUIENES[x] === o && acepta(r, x)), si: (r, v) => marco(v, /después/) && NEGOCIOS.filter((x) => acepta(r, x)).length > 1, lee: (v, r) => minuscula(unir(NEGOCIOS.filter((x) => acepta(r, x) && v.a_quien.includes(QUIENES[x])).map((x) => minuscula(QUIENES[x])))) },
        { id: "tarde", tipo: "una", etiqueta: "Si se pasan de esos días", falta: "decir qué hacemos si se pasan de esos días", columnas: 1, opciones: ["Pagan 2 % más por cada mes", "Pagan 3 % más por cada mes", "No cobro más, pero no vuelvo hasta que paguen"], si: (r, v) => marco(v, /después/) },
        { id: "guarda", tipo: "una", etiqueta: "Mientras deciden, les guardamos la fecha", falta: "decir cuánto les guardamos la fecha", opciones: ["Nada", "3 días", "7 días", "15 días"], si: (r, v) => v.ops?.length > 0 }] },
      { id: "no_hago", tipo: "varias", obligatoria: true, publica: true, pregunta: "¿A qué le dices que no, aunque paguen bien?", opciones: ["A nada, le entro a todo", "Fingir que canto con una pista", "Tocar música que no es lo mío", "Actos o campañas políticas", "Anunciar tabaco o vapeo", "Anunciar alcohol", "Anunciar apuestas"], sola: ["A nada, le entro a todo"] },
      { id: "cuanto_viaje", tipo: "grupo", obligatoria: true, si: conViajeAparte, pregunta: "¿Cuánto sumamos por el viaje de cada persona?", ayuda: "Ida y vuelta, con hospedaje y comidas. Cuéntate a ti.", campos: [
        ...[["cerca", "Hasta 3 horas de camino", [100, 10000], aparteCosta], ["medio", "De 3 a 6 horas", [200, 15000], aparteMexico], ["lejos", "Más de 6 horas o en avión", [300, 25000], aparteMexico]].map(([id, etiqueta, rango, si]) => ({ id, tipo: "pesos", etiqueta, falta: `decir cuánto ${minuscula(etiqueta)}`, rango, si, vivo: (r, v) => conTodos(r, v, id, "mxn") })),
        { id: "europa", tipo: "euros", etiqueta: "En Europa, a otra ciudad", falta: "decir cuánto en Europa", rango: [20, 2000], si: aparteEuropa, vivo: (r, v) => conTodos(r, v, "europa", "eur") },
        VIAJA_MAS] },
      { id: "tabla", tipo: "tabla", obligatoria: true, pregunta: "Así quedan tus precios. ¿Están bien?", ayuda: "Toca «Corregir» en lo que quieras cambiar y vuelves aquí.", muestra: (r) => tabla(r).map(enRenglon), botones: ["Sí, están bien"] },
    ]],

    ["Tus días y tus viajes", [
      { id: "ocupado", tipo: "filas", obligatoria: true, animo: "Ya pasó lo más largo. Lo que falta puede ser mañana.", pregunta: "¿Qué días ya tienes ocupados?", ayuda: "Lo que no anotes se puede apartar. Incluye viajes y descansos. Los días privados solo salen tachados.",
        puesto: { filas: [{ que: PUBLICA, desde: "2027-02-18", lugar: "Musicon", ciudad: "Den Haag" }] }, que: [[PUBLICA, "Tocada pública"], PRIVADA, EUROPA, DESCANSO] },
      { id: "ritmo", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo es tu semana?", campos: [
        ...[["fijas", "Días en que ya tocas fijo"], ["semana", "Días en que no tocas"]].map(([id, etiqueta]) => ({ id, etiqueta, tipo: "varias", falta: `decir los ${minuscula(etiqueta)}`, columnas: 4, sola: ["Ninguno"], opciones: [...["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d) => [d, d.slice(0, 3)]), "Ninguno"] })),
        { id: "donde", etiqueta: "¿Dónde tocas fijo y hasta cuándo?", falta: "decir dónde tocas fijo", si: (r, v) => v.fijas?.length > 0 && !v.fijas.includes("Ninguno") },
        { id: "seguidos", tipo: "una", etiqueta: "¿Cuántos días seguidos tocas, como máximo?", falta: "decir cuántos días seguidos tocas", opciones: ["2", "3", "4", ["Más de 4", "Más"]] },
        { id: "dos", tipo: "una", etiqueta: "¿Tocas en dos lugares el mismo día?", falta: "decir si tocas en dos lugares el mismo día", columnas: 2, opciones: ["Sí, si quedan cerca", "No"] },
        { id: "otros", tipo: "una", etiqueta: "¿Alguien más te consigue fechas?", ayuda: "Para que ninguna se te cruce.", falta: "decir si alguien más te consigue fechas", columnas: 2, opciones: ["No, solo yo", "Sí"] },
        { id: "otros_quien", etiqueta: "¿Quién y dónde?", falta: "decir quién te consigue fechas", si: (r, v) => v.otros === "Sí" }] },
      { id: "aviso", tipo: "grupo", obligatoria: true, pregunta: "¿Con cuántos días te tienen que avisar?", campos: [...porFormato({ tipo: "una", opciones: ["2 días", "1 semana", "15 días", "1 mes"] }),
        { id: "corta", tipo: "una", etiqueta: "Serenata o visita corta", falta: "decir con cuántos días una serenata", columnas: 3, opciones: ["Ese mismo día", "2 días", "1 semana"], si: (r) => portada(r) && conCortas(r) },
        { id: "menos", tipo: "una", etiqueta: "Si avisan con menos y estás libre", falta: "decir qué hacemos si avisan con menos", columnas: 4, opciones: ["No voy", "Lo mismo", "25 % más", "50 % más"] }] },
      { id: "temporada", tipo: "grupo", obligatoria: true, si: (r) => enMexico(r) || enEuropa(r), pregunta: "¿Por dónde andas durante el año?", ayuda: "Para buscarte fechas donde ya vas a estar.", campos: [
        { ...enMeses("mallorca", "En Mallorca", [CAMBIA, NO_VOY]), falta: "decir en qué meses estás en Mallorca", si: enEuropa }, { ...enMeses("holanda", "En Países Bajos", [CAMBIA, NO_VOY]), falta: "decir en qué meses estás en Países Bajos", si: enEuropa },
        { id: "otro", opcional: true, etiqueta: "¿Vas a otro lugar cada año?", ayuda: "Dinos cuál y en qué meses." },
        { id: "camino", tipo: "una", etiqueta: "¿Te buscamos tocadas en el camino?", falta: "decir si te buscamos tocadas en el camino", columnas: 3, opciones: [["Sí, las que se puedan", "Sí"], ["Solo cerca de donde voy a estar", "Solo cerca"], ["No, prefiero descansar", "No"]] },
        { id: "paises", tipo: "una", etiqueta: "¿Tocas en otros países si te pagan el viaje?", falta: "decir si tocas en otros países", columnas: 1, opciones: [AL_DE_EUROPA, AL_DE_LA_COSTA, "Por ahora no"], sin: (r, o) => o === AL_DE_EUROPA && !enEuropa(r) }] },
      { id: "viaje", tipo: "grupo", obligatoria: true, si: viaja, pregunta: "Cuando tocas lejos, ¿cómo viajas?", puesto: { mexico: "Puerto Escondido" }, campos: [
        { id: "mexico", etiqueta: "En México sales de", falta: "decir de dónde sales en México", une: " " },
        { id: "europa", etiqueta: "En Europa sales de", falta: "decir de dónde sales en Europa", une: " ", si: enEuropa },
        { id: "mueves", tipo: "varias", etiqueta: "¿Cómo te mueves?", falta: "decir cómo te mueves", columnas: 2, opciones: ["Coche o camioneta propia", "Camioneta rentada", "Autobús", "Avión", "Tren o barco"] },
        { id: "llegas", tipo: "una", etiqueta: "Si es lejos, llegas", falta: "decir cuándo llegas si es lejos", une: " ", columnas: 2, opciones: ["Un día antes", "El mismo día"] },
        { id: "boletos", tipo: "una", etiqueta: "Los boletos de avión los compra", falta: "decir quién compra los boletos", une: " ", columnas: 2, opciones: ["Quien me contrata", ["Yo, y me los pagan antes", "Yo, si pagan antes"]], si: enAvion },
        { id: "llevan", tipo: "varias", etiqueta: "En avión llevan", falta: "decir qué llevan en avión", une: " ", columnas: 2, opciones: ["Guitarra", "Acordeón", "Bajo", "Percusiones", "Batería", "Nada, allá nos prestan"], sola: ["Nada, allá nos prestan"], dice: { "Nada, allá nos prestan": "En avión no llevan nada, allá les prestan" }, si: enAvion },
        { ...VIAJA_MAS, si: (r) => !conViajeAparte(r) },
        { id: "cuartos", tipo: "una", etiqueta: "Para dormir", falta: "decir cómo van los cuartos", columnas: 2, opciones: ["Un cuarto por persona", "Compartimos"] }] },
      { id: "europa", tipo: "grupo", obligatoria: true, pregunta: "¿Cómo trabajas en Europa?", si: enEuropa, campos: [
        { id: "papeles", tipo: "una", etiqueta: "El permiso para tocar allá", falta: "decir quién arregla tu permiso para tocar allá", columnas: 1, opciones: ["Ya puedo trabajar allá", "Lo arregla quien me contrata", "Falta arreglarlo"] },
        { id: "vuelo", tipo: "una", etiqueta: "Para volar a tocar allá necesitas", falta: "decir qué necesitas para volar a tocar allá", une: " ", columnas: 2, opciones: [["Una fecha que pague todo", "1 fecha"], ["Dos o tres fechas juntas", "2 o 3 fechas"], ["Más de tres fechas", "Más de 3"], [NO_VUELO, "No voy por eso"]], dice: { [NO_VUELO]: "No vuelas solo por una tocada" } },
        { id: "cruzar", tipo: "euros", etiqueta: "¿Cuánto deben juntar para que vueles?", ayuda: "Tú solo, ya con vuelo, hospedaje y comidas.", falta: "decir cuánto deben juntar para que vueles", rango: [500, 30000], si: vuela },
        { id: "cruzar_mas", tipo: "euros", etiqueta: "¿Y por cada músico que vuele contigo?", falta: "decir cuánto más por cada músico que vuele", rango: [300, 15000], si: (r, v) => vuela(r, v) && acompanado(r) && r.armar?.llevas !== "Ninguno" },
        { id: "regreso", tipo: "una", etiqueta: "Si estás allá y te buscan en México", falta: "decir qué pasa si te buscan en México", columnas: 1, opciones: ["Regreso si pagan el vuelo", "Que esperen a que vuelva"] },
        { id: "regreso_total", tipo: "pesos", etiqueta: "¿Cuánto deben pagar para que regreses?", ayuda: "En total, ya con tu vuelo.", falta: "decir cuánto deben pagar para que regreses", rango: [10000, 500000], si: (r, v) => /^Regreso/.test(v.regreso) },
        { id: "factura", tipo: "una", etiqueta: "Si un negocio de allá te pide factura", falta: "decir cómo facturas allá", columnas: 1, opciones: ["La doy desde México", "Estoy dado de alta en un país de allá", "La da alguien más por mí", "Nunca me la han pedido", "No sé"], si: (r) => acepta(r, ...NEGOCIOS) },
        { id: "pais", etiqueta: "¿En cuál país?", opcional: true, si: (r, v) => /dado de alta/.test(v.factura) }] },
    ]],

    ["Los acuerdos", [
      confirmar("trato", "Este es el trato con quien te contrata. ¿Estás de acuerdo?", null, {
        muestra: (r) => ["En cuanto alguien paga la mitad por un día libre, esa fecha queda apartada, sin esperar otra respuesta. El resto lo paga una semana antes. Si no lo paga, puedes no ir y cuenta como si cancelara.",
          "Tiene cinco días hábiles para arrepentirse con todo su dinero de vuelta. No los tiene si pagó una cotización y el evento es en diez días hábiles o menos.",
          "Después, con más de 30 días, cambia la fecha o se le devuelve lo pagado, menos gastos ya hechos, como boletos.",
          "Entre 30 y 8 días pierde el anticipo. Con 7 o menos paga todo.",
          "Por huracán, enfermedad o accidente comprobados, se busca otra fecha o se le devuelve lo pagado, menos esos gastos.",
          ...(fia(r) ? ["Con negocios, festivales y gobiernos vale la forma de pago que ya contestaste, y queda escrita en su cotización."] : [])],
        enlace: ["/legal/terminos/", "Ver las condiciones completas"], botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      { id: "atrasos", tipo: "grupo", obligatoria: true, pregunta: "Si algo no sale según lo planeado, ¿qué hacemos?", campos: [
        { id: "tarde", tipo: "una", etiqueta: "Empiezan tarde por culpa de ellos", falta: "decir qué hacemos si empiezan tarde", columnas: 1, opciones: ["Termino a la hora acordada", "Toco completo si es media hora o menos", "Toco completo y se cobra como hora extra"] },
        { id: "paga", tipo: "una", etiqueta: "No paga el resto a tiempo", falta: "decir qué hacemos si no paga a tiempo", columnas: 2, opciones: ["Se cancela", "Tres días más"] },
        { id: "mueve", tipo: "una", etiqueta: "Quiere otro día y falta menos de un mes", falta: "decir qué hacemos si quiere otro día", columnas: 1, opciones: ["Sí, si ese otro día puedo", "Sí, y paga 20 % más", "No, cuenta como cancelación"] },
        { id: "enfermo", tipo: "una", etiqueta: "Te enfermas el mismo día", ayuda: "Solo si quien contrata lo acepta.", falta: "decir qué hacemos si te enfermas", columnas: 1, opciones: ["Va otro músico de confianza", SIN_MI, "Otra fecha o su dinero"], sin: (r, o) => o === SIN_MI && !acompanado(r) }] },
      confirmar("trato_cancelas", "Esto pasa si cancelas tú. ¿Estás de acuerdo?", [
        "Por enfermedad o accidente comprobados, no pagas nada. Se busca otra fecha o se le devuelve su dinero.",
        "Por otra causa tuya, se le devuelve lo que pagó y además le pagas una parte del precio. Con más de 30 días, el 20 %. Entre 30 y 8 días, la mitad. Con 7 o menos, todo.",
        "Por ejemplo, si cuesta $10,000 y cancelas cinco días antes, se le devuelve lo que pagó y le pagas otros $10,000.",
        "Si la presentación sale mal por algo tuyo, se le regresa al menos el 20 %. En los dos casos puede pedir que le pagues otros daños."],
        { botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
      confirmar("permiso", "Así usamos tu nombre, tu imagen y tu música. ¿Das permiso?", [
        "Podemos escribir en tu nombre a lugares, festivales y empresas para ofrecerte, siempre con tus precios y tus reglas.",
        "Tu página usa tu nombre, tu logotipo, tus fotos, tus videos y avances de tus canciones, también para anunciar tus presentaciones.",
        "Quien te contrata puede anunciar esa fecha con tu nombre, tu logotipo y una foto. La gente puede grabarte con su teléfono para uso personal.",
        "Grabarte de forma profesional, transmitirte en vivo o usarte en publicidad se acuerda antes, por escrito, y se cobra aparte.",
        "Nadie puede imitar tu voz o tu imagen con inteligencia artificial sin tu permiso por escrito.",
        "Tú puedes publicar partes de tus presentaciones sin mostrar de cerca a los invitados. Si en una fiesta te piden no publicar nada, no publicas.",
        "Si quieres retirar algo de tu página, avisas y se quita."],
        { botones: ["Sí, doy permiso", "Cambiaría algo"], corregir: "¿Qué cambiarías?" }),
    ]],

    ["Dónde encontrarte", [
      { id: "contacto", tipo: "grupo", obligatoria: true, pregunta: "¿Dónde te encontramos?", ayuda: "No sale en tu página.", campos: [
        { id: "whatsapp", tipo: "telefono", etiqueta: "WhatsApp", falta: "el WhatsApp", une: " ", autocompletar: "tel" },
        { id: "correo", tipo: "correo", etiqueta: "Correo", falta: "el correo", une: " ", autocompletar: "email" },
        { id: "dia", tipo: "una", etiqueta: "El día del evento, ¿a quién llaman?", falta: "decir a quién llaman el día del evento", opciones: ["A mí", "A alguien que va conmigo"] },
        { id: "acompana", etiqueta: "¿Quién y en qué número?", falta: "decir quién y en qué número", si: (r, v) => v.dia === "A alguien que va conmigo" },
        { id: "idiomas", tipo: "varias", etiqueta: "¿En qué idiomas hablas con quien te contrata?", falta: "decir en qué idiomas hablas", columnas: 3, opciones: ["Español", "Inglés", "Francés", "Neerlandés", "Italiano", "Otro"], lee: (v) => minuscula(unir(v.idiomas.map((x, i) => (x === "Otro" ? minuscula(limpio(v.otro)) || "otro" : i ? minuscula(x) : x)))) },
        { id: "otro", etiqueta: "¿Cuál otro?", falta: "decir qué otro idioma", callado: true, si: (r, v) => v.idiomas?.includes("Otro") },
        { id: "contestas", tipo: "una", etiqueta: "Si falta algo que solo tú sabes, ¿cuánto te esperamos?", ayuda: "Si no contestas a tiempo, decimos que no puedes.", falta: "decir cuánto te esperamos", columnas: 4, opciones: ["3 horas", "12 horas", "Un día", "Dos días"] },
        { id: "decide", opcional: true, etiqueta: "Si no te encontramos, ¿quién decide?", ayuda: "Su nombre y su número, con su permiso." }] },
      { id: "domicilio", tipo: "grupo", obligatoria: true, publica: true, pregunta: "¿Qué nombre y dirección ponemos en tu página?", ayuda: "La ley pide que quien contrata los vea antes de pagar, así que cualquiera los va a poder ver.", puesto: { nombre: "Vicente García Torres" }, campos: [
        { id: "nombre", etiqueta: "Tu nombre completo, como sale en tu INE", ayuda: "Con él se hacen tus contratos.", falta: "tu nombre completo", autocompletar: "name" },
        { id: "completo", tipo: "largo", etiqueta: "Calle y número, colonia, municipio, estado y código postal", ayuda: "No tiene que ser la de tu casa. Puede ser otra donde recibas avisos.", falta: "la dirección", autocompletar: "street-address", maximo: 300, lee: (v) => limpio(v.completo), pelon: true,
          revisa: (t) => (/\b\d{5}\b/.test(t) ? "" : "Falta el código postal.") }] },
    ]],

    ["Tu música y lo que viene", [
      { id: "metas", tipo: "varias", borra: true, obligatoria: true, pregunta: "¿Qué te gustaría lograr en uno o dos años?", ayuda: "Marca las tres que más quieres.", tope: 3, opciones: ["Tocar en mejores lugares", "Más bodas y fiestas", "Más eventos de empresas", "Festivales grandes", "Una noche fija en un lugar que me guste", "Más temporadas en Europa", "Hacer una gira", "Sacar más música", "Tocar menos y vivir más tranquilo"], campos: [
        { id: "veces", tipo: "una", etiqueta: "¿Cuántas veces quieres tocar al mes?", falta: "decir cuántas veces quieres tocar al mes", columnas: 4, opciones: ["Hasta 4", "Hasta 8", "Hasta 12", ["Más de 12", "Más"]], si: (r, v) => v.ops?.length > 0 },
        { id: "lugar", opcional: true, suelto: true, etiqueta: "¿En qué lugar o festival te encantaría tocar?", ayuda: "Por ahí empezamos a buscarte." }] },
      { id: "viene", tipo: "grupo", borra: true, obligatoria: true, pregunta: "¿Qué viene en tu música?", campos: [
        { id: "canciones", tipo: "una", etiqueta: "¿Traes canciones por salir?", falta: "decir si traes canciones por salir", opciones: ["Sí, con fecha", "Sí, sin fecha", "Por ahora no"] },
        { id: "cuales", etiqueta: "¿Qué es y para cuándo?", falta: "decir qué sale y para cuándo", si: (r, v) => /^Sí/.test(v.canciones) },
        { id: "gira", tipo: "una", etiqueta: "¿Traes una gira en mente?", falta: "decir si traes una gira en mente", opciones: ["Sí, con fechas", "Es una idea", "Por ahora no"] },
        { id: "donde", etiqueta: "¿Por dónde y en qué meses?", falta: "decir por dónde va la gira", si: (r, v) => /^(Sí|Es)/.test(v.gira) },
        { id: "anuncia", tipo: "una", etiqueta: "¿Lo contamos en tu página?", falta: "decir si lo contamos en tu página", ayuda: "Si dices que sí, te enseñamos el texto antes de publicarlo.", opciones: ["Sí, ya", "Hasta que salga", "No"], si: (r, v) => /^Sí/.test(v.canciones) || /^(Sí|Es)/.test(v.gira) }] },
      { id: "intereses", tipo: "varias", obligatoria: true, publica: true, pregunta: "Además de tocar en vivo, ¿qué te interesa?", opciones: ["Cantar o tocar en la grabación de otro artista", "Escribir canciones por encargo", "Poner mis canciones en cine, series o anuncios", "Firmar con una disquera o distribuidora", "Abrir conciertos o salir de gira con otro artista", "Solo tocar en vivo"], sola: ["Solo tocar en vivo"] },
      { id: "derechos", tipo: "grupo", obligatoria: true, pregunta: "¿De quién son tus canciones?", ayuda: "Es lo primero que pregunta una disquera o quien quiere usar una.", si: (r) => marco(r.intereses, /grabación|cine|disquera/), campos: [
        { id: "letra", tipo: "una", etiqueta: "¿Quién las escribió?", falta: "decir quién las escribió", columnas: 1, opciones: ["Yo solo", "Algunas con alguien más", "Algunas son de otros"] },
        { id: "con", etiqueta: "¿Cuáles y quién las escribió?", falta: "decir cuáles y quién las escribió", si: (r, v) => /^Algunas/.test(v.letra) },
        { id: "sube", tipo: "una", columnas: 3, opciones: ["DistroKid", "CD Baby", "TuneCore", "Una disquera", "Otra", "No sé"], etiqueta: "¿Con quién subes tu música?", falta: "decir con qué empresa subes tu música" },
        { id: "cencalli", tipo: "una", etiqueta: "¿De quién es lo que salió con Cencalli Music?", falta: "decir de quién es lo de Cencalli Music", columnas: 2, opciones: ["Mío", "De ellos", "De los dos", "No sé"] },
        { id: "ajeno", tipo: "una", etiqueta: "¿Usas pedazos de grabaciones de otros?", falta: "decir si usas pedazos de grabaciones de otros", opciones: ["No", "En algunas", "No sé"] },
        { id: "firmado", tipo: "una", etiqueta: "¿Tienes un contrato vigente con una disquera?", falta: "decir si firmaste algo que siga vigente", opciones: ["No", "Sí", "No sé"] },
        { id: "firmado_con", etiqueta: "¿Con quién y hasta cuándo?", falta: "decir con quién firmaste", si: (r, v) => v.firmado === "Sí" },
        { id: "editora", tipo: "una", etiqueta: "¿Una editora cobra por ti cuando usan tus canciones?", falta: "decir si tienes editora", opciones: ["No", "Sí", "No sé"] },
        { id: "editora_cual", etiqueta: "¿Cuál y hasta cuándo?", falta: "decir cuál editora", si: (r, v) => v.editora === "Sí" },
        { id: "sin_voz", tipo: "una", etiqueta: "¿Tienes versiones sin voz?", falta: "decir si tienes versiones sin voz", opciones: ["Sí, de casi todas", "De algunas", "No"] },
        { id: "sociedad", tipo: "una", etiqueta: "¿Estás en una sociedad de autores, como la SACM?", falta: "decir si estás en una sociedad de autores", columnas: 2, opciones: ["Sí, en la SACM", "Sí, en una de Europa", "No", "No sé"] }] },
      { id: "musica_desde", tipo: "grupo", obligatoria: true, pregunta: "¿Cuánto cobras cuando no es tocar en vivo?", ayuda: (r) => (!r.intereses || marco(r.intereses, /grabación|encargo|cine|gira/) ? `Por cuánto dirías que sí. ${VACIO}` : ""), si: (r) => marco(r.intereses, /grabación|encargo|cine|disquera|gira/), campos: [
        ...Object.entries({ grabar: ["Cantar o tocar en la canción de otro", /grabación/], escribir: ["Escribir una canción por encargo", /encargo/], corto: ["Tu canción en un corto o un video, un año", /cine/], serie: ["Tu canción en una película o serie, cinco años", /cine/], anuncio: ["Tu canción en un anuncio, tres meses", /cine/], abrir: ["Abrir el concierto de otro artista", /gira/] }).map(([id, [etiqueta, re]]) => ({ id, etiqueta, tipo: "pesos", uno: true, falta: `el precio de ${minuscula(etiqueta)}`, rango: [500, 1000000], si: (r) => marco(r.intereses, re) })),
        { id: "mundo", tipo: "una", etiqueta: "Si la usan en otros países o más tiempo", falta: "decir cuánto es para otros países o más tiempo", columnas: 3, opciones: ["50 % más", "El doble", "El triple"], si: (r) => marco(r.intereses, /cine/) },
        { id: "parte", tipo: "una", etiqueta: "Además del pago, ¿qué parte de lo que gane pides?", falta: "decir qué parte pides además del pago", opciones: ["Nada", "10 %", "25 %", "50 %"], si: (r) => marco(r.intereses, /grabación|encargo/) },
        { id: "disquera", tipo: "varias", etiqueta: "Con una disquera, ¿qué no aceptarías?", falta: "decir qué no aceptarías de una disquera", columnas: 1, opciones: ["Dejar de ser dueño de mis canciones", "Publicar solo con ellos", "Que decidan qué canto", "Le entro a todo"], sola: ["Le entro a todo"], si: (r) => marco(r.intereses, /disquera/) },
        { id: "gana", tipo: "una", etiqueta: "De lo que gane tu música, ¿cuánto es lo menos que aceptas?", falta: "decir qué parte es lo menos que aceptas", opciones: ["50 %", "60 %", "70 %", "80 %"], si: (r) => marco(r.intereses, /disquera/) },
        { id: "edita", tipo: "una", etiqueta: "Si una editora quiere tus canciones, ¿cuánto es lo menos que aceptas?", ayuda: "De lo que cobre por ellas.", falta: "decir cuánto es lo menos con una editora", columnas: 3, opciones: ["60 %", "70 %", "80 %", "90 %", "No me interesa"], si: (r) => marco(r.intereses, /disquera/) },
        { id: "anos", tipo: "una", etiqueta: "¿Cuántos años firmas, como máximo?", falta: "decir cuántos años firmas", opciones: ["1", "2", "3", "5"], si: (r) => marco(r.intereses, /disquera/) }] },
      { id: "fotos", tipo: "grupo", obligatoria: true, publica: true, pregunta: "¿Quién te tomó estas fotos?", ayuda: "Por número, para poner su nombre. Las que no recuerdes, sáltalas.",
        fotos: [["formato-grupo-800", "Vicente con su banda en la playa al atardecer"], ["vicente-foro-760", "Vicente cantando en un escenario de luz verde"], ["formato-duo", "Vicente a dúo"], ["parada-mallorca-salsa", "Vicente en trío, en Mallorca"],
          ["vicente-traje-800", "Vicente de traje, con guitarra"], ["vicente-bajo-800", "Vicente con un bajo rojo"], ["vicente-retrato-800", "Retrato en blanco y negro"], ["vicente-mexico-canta-800", "Vicente en México Canta"],
          ["parada-puerto", "Vicente en Puerto Escondido"], ["parada-marruecos", "Vicente en Marruecos"], ["parada-dahab", "Vicente en Dahab"], ["parada-amsterdam-calle", "Vicente en una calle de casas de ladrillo"]].map(([x, alt]) => [`/images/${x}.webp`, alt]),
        campos: [{ id: "quien", tipo: "largo", opcional: true, etiqueta: "Quién tomó cada una", pelon: true, lee: (v) => limpio(v.quien) },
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
  /* Lo personal que contestó y ya se borró no se vuelve a preguntar. Lo que nunca contestó, sí. */
  const aplica = (p, r = {}) => !(p.borra && r._borradas?.includes(p.id)) && (!p.si || !!p.si(r));
  /* Personal que ya contestó y el servidor no enseña aquí: porque ya lo envió o porque lo escribió en otro teléfono. «_medias» son las que no terminó. */
  const guardada = (p, r = {}) => !!p.borra && r[p.id] == null && !!r._guardadas?.includes(p.id);
  const aMedias = (p, r = {}) => !!r._medias?.includes(p.id);
  const camposDe = (p, r, v) => (p.campos || []).filter((c) => !c.si || c.si(r, v || {}));
  /* Lo elegido solo cuenta si esa opción sigue en la lista y le toca. */
  const valores = (x) => x.opciones.map((o) => [].concat(o)[0]), alguno = (r, id) => Object.keys(FORMATOS).some((f) => ofrece(r, f) && cantidad(r[id]?.[f]));
  const puesto = (c, v, r = {}) => { const x = v?.[c.id], sirve = (o) => valores(c).includes(o) && !c.sin?.(r, o); return Array.isArray(x) ? x.some((o) => !c.opciones || sirve(o)) : !!limpio(x) && (!c.opciones || sirve(x)); };
  /* Lo escrito donde va una cifra tiene que leerse como cifra: «depende» se conserva, pero no contesta cuánto cobra. */
  const seLee = (c, v) => { const t = limpio(v?.[c.id]), n = { pesos: cantidad, euros: cantidad, horas, numero }[c.tipo]; return !t || !n || n(t) !== null; };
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
    const campos = camposDe(p, r, v), faltan = campos.filter((c) => !(typeof c.opcional === "function" ? c.opcional(r) : c.opcional) && !(puesto(c, v, r) && seLee(c, v))), hayUno = campos.some((c) => c.uno && (cantidad(v[c.id]) || 0) > 0);
    if (p.tipo === "una" ? !valores(p).includes(v.op) : p.tipo === "varias" ? !opsDe(p, v, r).length && !campos.some((c) => c.basta && puesto(c, v, r)) : p.tipo === "grupo" ? !campos.some((c) => puesto(c, v, r)) : !v.filas) return nada;
    const partes = [...new Set(faltan.filter((c) => !c.uno || !seLee(c, v) || (!hayUno && !faltan.some((x) => x.uno && !seLee(x, v)))).map((c) => (!c.uno ? c.falta || c.etiqueta : seLee(c, v) ? "poner al menos un precio" : `escribir solo la cantidad en ${minuscula(c.etiqueta)}`)))]; // con un precio basta; el que quede vacío no lo ofrece
    if (p.tipo === "filas" && v.filas.some(FALTA_FECHA)) partes.unshift("completar una fecha");
    // «Falta decir» una sola vez, aunque falten varias cosas.
    const [dice, otras] = [partes.filter((x) => x.startsWith("decir ")), partes.filter((x) => !x.startsWith("decir "))];
    const varias = !dice.length && otras.length > 1 && !otras.some((x) => /^[a-záéíóú]+[aei]r /.test(x));
    return partes.length ? `Falta${varias ? "n" : ""} ${unir([...otras, ...dice.map((x, i) => (i ? x.slice(6) : x))])}.` : "";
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
      if (!t || c.opciones) continue;
      if (c.revisa?.(t)) di(c.id, c.revisa(t));
      if (c.tipo === "correo" && !CORREO.test(t)) di(c.id, "Ese correo no está completo.");
      if (c.tipo === "telefono" && t.replace(/\D/g, "").length < 10) di(c.id, "A ese número le faltan dígitos.");
      if (!c.rango) continue;
      const [minimo, maximo] = typeof c.rango === "function" ? c.rango(r, v) : c.rango, moneda = { pesos: "mxn", euros: "eur" }[c.tipo];
      const n = moneda ? cantidad(t) : c.tipo === "horas" ? horas(t) : numero(t);
      if (c.cero && n === 0) continue;
      if (!n) di(c.id, moneda ? "Escribe solo la cantidad, por ejemplo 8000." : "Escribe solo el número.");
      else if (moneda && n < minimo) di(c.id, `¿${n === 1 ? "Es" : "Son"} ${dinero(n, moneda)}? Revisa que no falte un cero. ${SIGUE}`);
      else if (moneda && n > maximo) di(c.id, `¿Son ${dinero(n, moneda)}? Revisa que no sobre un cero. ${SIGUE}`);
      else if (n < minimo || n > maximo) di(c.id, `¿${n === 1 ? "Es" : "Son"} ${n}? ${SIGUE}`);
      else hay[c.id] = n;
    }
    /* Un cero de más o de menos también se nota al comparar un formato con otro, o con el mismo en la costa. */
    if (/^precio_|^hora_extra|^noche_europa|^cortas|^festival/.test(p.id)) {
      const van = Object.keys(FORMATOS).filter((f) => hay[f]), moneda = /europa/.test(p.id) ? "eur" : "mxn";
      van.forEach((a, i) => van.slice(i + 1).forEach((b) => {
        if (hay[a] >= hay[b]) di(a, `Ir ${EN_UNA[a]} cuesta ${hay[a] === hay[b] ? "lo mismo" : "más"} que ${EN_UNA[b]}. ${SIGUE}`);
        else if (hay[b] >= 12 * hay[a]) di(b, `De ${dinero(hay[a], moneda)} a ${dinero(hay[b], moneda)} hay mucha diferencia. Revisa los ceros. ${SIGUE}`);
      }));
      for (const f of van) {
        const costa = precioDe(r, "costa", f) / 100;
        if (!costa) continue;
        const normal = horasDe(r, f) && Math.round(costa / horasDe(r, f));
        if (p.id === "precio_mexico" && hay[f] >= 8 * costa) di(f, `En la costa pusiste ${dinero(costa)}. Revisa que no sobre un cero. ${SIGUE}`);
        if (p.id === "precio_mexico" && hay[f] <= costa) di(f, `En la costa pusiste ${dinero(costa)}, y aquí ya va el viaje. ${SIGUE}`);
        if (p.id === "hora_extra" && hay[f] > costa) di(f, `La hora extra sale más cara que toda la fiesta, que cuesta ${dinero(costa)}. ${SIGUE}`);
        if (p.id === "hora_extra" && normal && (hay[f] < normal || hay[f] > 2 * normal)) di(f, `Tu hora normal sale en ${dinero(normal)}. ${SIGUE}`);
        if (p.id === "cortas" && hay[f] >= costa) di(f, `La fiesta completa cuesta ${dinero(costa)}. ${SIGUE}`);
      }
    }
    /* En cualquier precio, lo que paga a sus músicos no puede ser todo lo que cobra. */
    if (/^precio_|^noche_europa|^festival/.test(p.id)) for (const c of camposDe(p, r, v)) if (c.uno && hay[c.id]) {
      const pago = pagaDe(r, c.id.split("_")[0], c.tipo === "euros" ? "eur" : "mxn");
      if (pago >= hay[c.id]) di(c.id, `Con lo que pagas a tus músicos, aquí no te queda nada. ${SIGUE}`);
    }
    /* Lo mismo en dos listas que se contradicen. */
    const enLasDos = (a, b) => (Array.isArray(v[a]) && Array.isArray(v[b]) ? v[a].filter((x) => v[b].includes(x) && x !== CAMBIA && x !== "Ninguno") : []);
    for (const [id, a, b, que] of [["meses", "mas", "menos", "de más y de menos trabajo"], ["ritmo", "fijas", "semana", "en que tocas fijo y en que no tocas"]]) if (p.id === id && enLasDos(a, b).length) di(b, `${mayuscula(unir(enLasDos(a, b).map(minuscula)))} ${enLasDos(a, b).length > 1 ? "están" : "está"} en las dos listas, ${que}. Deja ${enLasDos(a, b).length > 1 ? "cada uno" : "el que va"} en una.`);
    const tope = numero(r.reparto?.maximo), pasa = (h) => /^\d/.test(r.reparto?.maximo || "") && h > tope && `Dijiste que en un día tocas hasta ${tope} horas. ${SIGUE}`;
    if (p.id === "horas") for (const f of Object.keys(FORMATOS)) if (ofrece(r, f) && pasa(horasDe(r, f))) di(f, pasa(horasDe(r, f)));
    if (p.id === "noche" && pasa(horasNoche(r))) di("horas", pasa(horasNoche(r)));
    if (p.id === "cuanto_viaje") for (const [a, b] of [["cerca", "medio"], ["medio", "lejos"], ["cerca", "lejos"]]) if (hay[a] && hay[b] && hay[b] < hay[a]) di(b, `Más lejos sale más barato. ${SIGUE}`);
    if (p.id === "fechas_altas" && altasDe(v).length > 1 && porciento(v.fin) && v.ops.includes(FIN) && porciento(v.fin) < masAltas(r)) di("fin", `El 31 sale más barato que tus otras fechas. ${SIGUE}`);
    if (p.id === "regateo" && v.ops?.includes(BAJAR) && numero(v.hasta)) {
      const ya = Math.max(descuento(r), deNoche(r) && conNoches(r, r.noches || {}) ? numero(bajaDe(r.noches)) || 0 : 0, marco(v, /^Que ellos/) ? numero(v.cambio) || 0 : 0);
      if (ya > numero(v.hasta)) di("hasta", `En otra parte ya bajas ${ya} %. ${SIGUE}`);
    }
    if (p.tipo === "filas") (v.filas || []).forEach((f, i) => {
      if (!f.que) di(`que-${i}`, "Falta decir qué es.");
      else if (!esDia(f.desde)) di(`desde-${i}`, "Falta el día.");
      else if ((variosDias(f) && esDia(f.hasta) ? f.hasta : f.desde) < hoy()) di(`desde-${i}`, "Esa fecha ya pasó. Revisa el año.");
      else if (variosDias(f) && esDia(f.hasta) && f.hasta < f.desde) di(`hasta-${i}`, "Termina antes de empezar. Revisa las fechas.");
    });
    return lista;
  }

  /* ---------- Precios ---------- */
  /* Todo total que sale de una cuenta sube a la siguiente decena. */
  const decena = (n) => Math.ceil(Math.round(n * 100) / 1000) * 10;
  /* «25 % más» es 25, «El doble» es 100 y «El triple» es 200. */
  const porciento = (x) => ({ "El doble": 100, "El triple": 200 }[x] || numero(x) || 0);
  const EN_UNA = { solo: "solo", duo: "a dúo", trio: "en trío", banda: "con banda" };
  /* Cuántos viajan en cada formato, con quien los acompañe. */
  const musicosDe = (r, f) => ({ solo: 1, duo: 2, trio: 3, banda: enBanda(r) }[f] || null);
  const cuantosVan = (r, f) => musicosDe(r, f) && musicosDe(r, f) + ({ "Una persona": 1, "Dos personas": 2 }[(conViajeAparte(r) ? r.cuanto_viaje : r.viaje)?.mas] || 0);
  /* Centavos del total, ya con el viaje. Null si no lo ofrece o falta algo. En otra parte de México se cuenta el viaje más largo, para que ninguno lo deje perdiendo. */
  function precioDe(r, zona, f) {
    const v = r[`precio_${zona}`], van = cuantosVan(r, f), base = cantidad(v?.[f]);
    if (!v || !conFiesta(r) || !ofrece(r, f) || (zona === "mexico" && !enMexico(r)) || (zona === "europa" && !enEuropa(r))) return null;
    if (zona === "mexico" && v.op === MAS_VIAJE) { const costa = precioDe(r, "costa", f), viaje = cantidad(r.cuanto_viaje?.lejos); return costa && viaje && van ? costa + Math.round(van * viaje * 100) : null; }
    if (zona === "europa" && v.op === FIJO_Y_VIAJE) { const viaje = cantidad(r.cuanto_viaje?.europa); return base && viaje && van ? Math.round((base + van * viaje) * 100) : null; }
    return (zona === "costa" || v.op === FIJO) && base ? Math.round(base * 100) : null;
  }
  function costaDe(r, f) { return precioDe(r, "costa", f); }
  /* El de la costa, o el de otra parte de México si en la costa no lo ofrece. */
  function enPesos(r, f) { return precioDe(r, "costa", f) || precioDe(r, "mexico", f); }
  /* Centavos por una noche en un bar, un hotel o un casino. */
  function nocheDe(r, f) { return (deNoche(r) && ofrece(r, f) && Math.round((cantidad(r.precio_noche?.[f]) || 0) * 100)) || null; }
  /* Centavos por tocar en un festival en México. */
  function festivalDe(r, f) { return (acepta(r, "festival") && ofrece(r, f) && Math.round((cantidad(r.festival?.[f]) || 0) * 100)) || null; }
  /* El precio con el que se le enseñan las cuentas: { f, precio } en pesos. */
  function ejemplo(r, base) { const f = ["duo", "solo", "trio", "banda"].find((x) => base(r, x)); return f && { f, precio: base(r, f) / 100 }; }
  /* «A dúo, $10,000 en vez de $8,000» */
  function comoQueda(r, por, base, cola = "") {
    const e = base ? ejemplo(r, base) : ejemplo(r, costaDe) || ejemplo(r, nocheDe);
    return e && por && por !== 1 ? `${mayuscula(EN_UNA[e.f])}, ${dinero(decena(e.precio * por))}${cola} en vez de ${dinero(e.precio)}` : "";
  }
  /* «5 personas, $12,500», con el formato más grande que ofrece. */
  function conTodos(r, v, id, moneda) {
    const n = cantidad(v[id]), van = ["banda", "trio", "duo", "solo"].filter((f) => ofrece(r, f)).map((f) => cuantosVan(r, f)).find(Boolean);
    return n && van > 1 ? `${van} personas, ${dinero(n * van, moneda)}` : "";
  }
  /* Lo que paga a sus músicos en ese formato. Null si va solo o no dijo cuánto les da. */
  function pagaDe(r, f, moneda = "mxn") { const cada = r.cuentas?.pagas?.includes(A_MUSICOS) && cantidad(r.cuentas[moneda === "eur" ? "musico_euros" : "musico"]), otros = musicosDe(r, f) - 1; return cada && otros > 0 ? otros * cada : null; }
  /* Lo que descuenta sin que se lo pidan. No se suman, así que es uno solo. */
  const descuento = (r) => (marco(r.rebaja, /^(?!Ninguno)/) ? numero(r.rebaja.cuanto) || 0 : 0);
  /* Pesos por hora extra en México. Los calculados suben a la siguiente decena. */
  function extraDe(r, f, regla = op(r, "hora_extra")) {
    if (!ofrece(r, f)) return null;
    if (!EXTRA[regla]) return regla ? cantidad(r.hora_extra?.[f]) || null : null;
    const precio = enPesos(r, f), h = horasDe(r, f);
    return precio && h ? decena((precio / 100 / h) * EXTRA[regla]) : null;
  }
  /* Lo mismo, en una noche de bar, hotel o casino. */
  function deMas(r, f) { const precio = nocheDe(r, f), h = horasNoche(r), por = EXTRA[r.noche?.mas]; return precio && h && por ? decena((precio / 100 / h) * por) : null; }
  const deTuPrecio = (x) => ({ "100 %": "Tu precio completo", Nada: "Nada fijo" }[x] || (limpio(x) && `El ${x} de tu precio`));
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
    return { Igual: "lo mismo", Gratis: "gratis" }[v?.[c]] || "";
  }
  const bajaDe = (v) => { const n = numero(v?.baja === "Otro" ? v.otro : v?.baja); return v?.baja === "Nada" ? "nada" : n ? `${n} %` : ""; };
  const fechasAltas = (r) => altasDe(r.fechas_altas), corta = (x) => (x === FIN ? "Año Nuevo" : /^(Del|Julio|Posadas)/.test(x) ? minuscula(x.split(",")[0]) : x.split(",")[0]); // «Semana Santa», sin decir qué días son
  const masAltas = (r) => (fechasAltas(r).length ? Math.round(((factor(r.fechas_altas.cuanto, r.fechas_altas.otro) || 1) - 1) * 100) : 0);
  const masFin = (r) => (!r.fechas_altas?.ops?.includes(FIN) ? 0 : fechasAltas(r).length > 1 && porciento(r.fechas_altas.fin) ? porciento(r.fechas_altas.fin) : masAltas(r));
  /* Dos aumentos se suman, nunca se multiplican, o cuenta solo el más alto, según lo que dijo. */
  const juntos = (r, a, b) => (a > 0 && b > 0 && r.fechas_altas?.junta === EL_MAS_ALTO ? Math.max(a, b) : a + b);
  /* En qué cobra más esas fechas; vacío si es en todo lo que hace o no lo dijo. */
  const soloEn = (r) => { const hace = EN_QUE.filter((x) => EN_QUE_SI[x](r)), dijo = hace.filter((x) => Array.isArray(r.fechas_altas?.donde) && r.fechas_altas.donde.includes(x)); return dijo.length < hace.length ? dijo.map(minuscula) : []; };

  /* ¿Aceptó cobrarle a algún negocio después de tocar? */
  const fia = (r) => acepta(r, ...NEGOCIOS) && !!r.espera?.ops?.some((x) => x !== TODO_ANTES);

  /* «Se descuentan, pero cobro…», dicho de él. */
  const deEl = (x) => minuscula(x).replace("cobro", "cobra");

  /* La tabla que aprueba: grupos con la pregunta de donde sale cada uno. [etiqueta, valor]; un texto suelto es un renglón entero. */
  function tabla(r) {
    const suyos = Object.keys(FORMATOS).filter((f) => ofrece(r, f)), falta = "Falta contestar", NO = "No lo ofreces", grupos = [];
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : falta);
    /* Con un precio puesto, el que quedó vacío es que no lo ofrece. */
    const cada = (id, moneda, cuales = suyos) => cuales.map((f) => [FORMATOS[f], cantidad(r[id]?.[f]) ? dinero(cantidad(r[id][f]), moneda) : alguno(r, id) ? NO : falta]);
    const zona = (z, moneda) => { const id = op(r, `precio_${z}`) === MAS_VIAJE ? "precio_costa" : `precio_${z}`; return !op(r, `precio_${z}`) ? [falta] : suyos.map((f) => [FORMATOS[f], precioDe(r, z, f) ? dinero(precioDe(r, z, f) / 100, moneda) : alguno(r, id) && !cantidad(r[id][f]) ? NO : falta]); };
    const fuera = (x) => ({ [NO_VOY]: "No vas" }[x] || limpio(x) || falta);
    const altas = fechasAltas(r), v = r.clientes, regla = op(r, "hora_extra"), viaje = r.cuanto_viaje;
    if (conFiesta(r)) grupos.push(
      { titulo: "Cuánto tocas en una fiesta", ir: "horas", filas: suyos.map((f) => [FORMATOS[f], horasDe(r, f) ? enHoras(horasDe(r, f)) : falta]) },
      { titulo: "Una fiesta en la costa", ir: "precio_costa", filas: [...cada("precio_costa", "mxn"), ...(ofrece(r, "banda") && cantidad(r.precio_costa?.musico_mas) ? [["Cada músico de más", monto(r.precio_costa.musico_mas)]] : []), ["Con más de 150 personas", limpio(r.precio_costa?.gente) || falta]] },
      { titulo: "Cada hora extra", ir: "hora_extra", filas: !regla ? [falta] : [...(EXTRA[regla] ? [regla] : []), ...suyos.filter((f) => extraDe(r, f)).map((f) => [FORMATOS[f], dinero(extraDe(r, f))]), ...(!EXTRA[regla] && enEuropa(r) ? [["En Europa", fuera(r.hora_extra.europa)]] : [])] },
      ...(acepta(r, "personas") ? [{ titulo: "Serenatas y visitas cortas", ir: "cortas", filas: !r.cortas?.ops?.length ? [falta] : conCortas(r) ? [...cada("cortas", "mxn", suyos.filter((f) => f !== "banda")), ...(viaja(r) ? [[fueraDe(r), fuera(r.cortas.lejos)]] : [])] : ["No haces"] }] : []),
      ...(enMexico(r) ? [{ titulo: "Una fiesta en otra parte de México", ir: "precio_mexico", ...(op(r, "precio_mexico") === MAS_VIAJE && { nota: "Ya con el viaje más largo. Es lo que se cobra si apartan en línea." }), filas: zona("mexico", "mxn") }] : []),
      ...(enEuropa(r) ? [{ titulo: "Una fiesta en Europa", ir: "precio_europa", ...(op(r, "precio_europa") === FIJO_Y_VIAJE && { nota: "Ya con el viaje a otra ciudad." }), filas: zona("europa", "eur") }] : []));
    if (deNoche(r)) {
      const n = r.noches, baja = bajaDe(n), mas = limpio(r.noche?.mas), dePago = (Array.isArray(r.pago_bar?.paga) ? r.pago_bar.paga : []).filter((x) => x !== "Una cantidad fija"), parte = r.pago_bar?.parte === "Otro" ? enPorciento(r.pago_bar.parte_otro) : limpio(r.pago_bar?.parte);
      grupos.push(
        { titulo: `Una noche en ${UNO[lugarDe(r)]}${limpio(r.noche?.horas) ? `, ${r.noche.horas}` : ""}`, ir: "precio_noche", filas: [...cada("precio_noche", "mxn"),
          ...["hotel", "casino"].filter((x) => acepta(r, x) && lugarDe(r) !== x).map((x) => [mayuscula(UNO[x].replace(/^un /, "")), mayuscula(clienteEn(r.precio_noche, x)) || falta]), ...(enMexico(r) ? [["En otra parte de México", fuera(r.precio_noche?.mexico)]] : [])] },
        { titulo: "Cada hora de más esa noche", ir: "noche", filas: !mas ? [falta] : [mas, ...suyos.filter((f) => deMas(r, f)).map((f) => [FORMATOS[f], dinero(deMas(r, f))])] },
        // Lo que se lleva si un bar le paga de otra forma.
        ...(acepta(r, "bar") && dePago.length ? [{ titulo: "Si un bar te paga una parte", ir: "pago_bar", filas: dePago.map((x) => (x === DE_LA_VENTA ? ["De lo que venda el bar", limpio(r.pago_bar.venta) || falta] : x === SOLO_ENTRADAS ? ["Solo de las entradas", parte || falta] : ["La mitad de tu precio, más una parte de las entradas", parte || falta]))
          .concat(dePago.some((x) => x !== MITAD_Y_ENTRADAS) ? [["Por lo menos te llevas", deTuPrecio(r.pago_bar.minimo) || falta]] : []) }] : []),
        ...(enEuropa(r) ? [{ titulo: "Una noche en Europa", ir: "noche_europa", filas: cada("noche_europa", "eur") }] : []),
        { titulo: "Varias noches en un mismo lugar", ir: "noches", filas: !op(r, "noches") ? [falta] : [op(r, "noches") === "No" ? "No tocas así" : baja === "nada" ? "Cada una cuesta lo mismo" : baja && limpio(n.desde) ? `Desde ${n.desde} noches, cada una cuesta ${baja} menos` : falta, ["Por no tocar cerca", !limpio(n.cerca) ? falta : n.cerca === "Nada" ? "Lo mismo" : n.cerca === "No acepto" ? "No aceptas" : `${n.cerca} más`]] });
    }
    if (conViajeAparte(r)) grupos.push({ titulo: "El viaje, por persona", ir: "cuanto_viaje", filas: [...[["cerca", "Hasta 3 horas"], ["medio", "De 3 a 6 horas"], ["lejos", "Más de 6 horas o en avión"]].filter(([id]) => (id === "cerca" ? aparteCosta : aparteMexico)(r)).map(([id, que]) => [que, monto(viaje?.[id])]), ...(aparteEuropa(r) ? [["En Europa, a otra ciudad", monto(viaje?.europa, "eur")]] : [])] });
    // Lo que se suma al precio también lo aprueba.
    const suyo = op(r, "sonido"), aDonde = (Array.isArray(r.sonido?.donde) ? r.sonido.donde : []).filter((x) => A_DONDE_SI[x]?.(r));
    grupos.push({ titulo: acepta(r, ...NEGOCIOS) ? "Tu sonido y tus luces" : "Tu sonido", ir: "sonido", ...(LLEVA.includes(suyo) && aDonde.length && { nota: `Lo llevas a ${unir(aDonde.map((x) => (x === "Europa" ? x : minuscula(x))))}.` }),
      filas: [!suyo ? falta : suyo === APARTE ? ["Se cobra aparte", monto(r.sonido.costo)] : suyo === QUIEN_CONTRATA ? "Lo pone quien te contrata" : "Ya va en tu precio", ...(LLEVA.includes(suyo) && r.sonido.con?.length ? suyos.filter((f) => !r.sonido.con.includes(FORMATOS[f])).map((f) => [FORMATOS[f], "Lo pone quien te contrata"]) : []), ...(suyo && acepta(r, ...NEGOCIOS) ? [["Luces", { [SIN_LUCES]: "No llevas", [LUCES_YA]: "Ya van en tu precio", [LUCES_APARTE]: monto(r.sonido.luces_costo) }[r.sonido.luces] || falta]] : [])] });
    if (/aparte/.test(op(r, "pedidos"))) grupos.push({ titulo: "Canciones nuevas", ir: "pedidos", filas: [["Cada una", monto(r.pedidos.costo)]] });
    if (acepta(r, "festival")) {
      const x = r.festival, parte = x?.parte === "Otro" ? enPorciento(x.parte_otro) : limpio(x?.parte);
      grupos.push({ titulo: `Un festival${enEuropa(r) ? " en México" : ""}${limpio(x?.minutos) ? `, ${x.minutos}` : ""}`, ir: "festival", filas: [...cada("festival", "mxn"), ["Cada media hora más", limpio(x?.media) || falta], ["Con más de 1,000 personas", limpio(x?.grande) || falta],
        ["Parte de las entradas", x?.entradas === SOLO_PRECIO ? "No aceptas" : !pideParte(x || {}) || !parte ? falta : x.entradas === MITAD_Y_PARTE ? `${parte}, con la mitad de tu precio` : limpio(x.minimo) ? `${parte}, y por lo menos ${minuscula(deTuPrecio(x.minimo))}` : falta]] },
        ...(enEuropa(r) ? [{ titulo: "Un festival en Europa", ir: "festival_europa", filas: cada("festival_europa", "eur") }] : []));
    }
    const otros = Object.keys(CLIENTES).filter((c) => acepta(r, c));
    if (otros.length) grupos.push({ titulo: "Comparado con una fiesta", ir: "clientes", filas: otros.map((c) => [CLIENTES[c], c === "causa" && v?.causa === "Gratis" ? (limpio(v.gratis_cuantas) ? `Gratis, hasta ${v.gratis_cuantas} al año` : falta) : mayuscula(clienteEn(v, c)) || falta]) });
    const deja = opsDe(PREGUNTAS.find((p) => p.id === "imagen"), r.imagen, r);
    if (acepta(r, ...NEGOCIOS)) grupos.push({ titulo: "Si te graban o usan tu imagen", ir: "imagen", filas: !deja.length ? [falta] : deja.includes(NADA_DE_ESO) ? ["No aceptas"] : Object.entries(IMAGEN).filter(([, [o]]) => deja.includes(o)).map(([id, [, que]]) => [que, cantidad(r.imagen[id]) === 0 ? "Sin costo" : monto(r.imagen[id])]) });
    grupos.push({ titulo: "Fechas en que cobras más", ir: "fechas_altas", ...(altas.length && soloEn(r).length && { nota: `Solo en ${unir(soloEn(r))}.` }),
      filas: (!r.fechas_altas?.ops?.length ? [falta] : !altas.length ? ["Ninguna"] : [["Cuánto más", masAltas(r) ? mayuscula(masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)) : falta], ...(porciento(r.fechas_altas.fin) && masFin(r) !== masAltas(r) ? [["El 31 de diciembre", r.fechas_altas.fin]] : []), ["Si se juntan dos aumentos", limpio(r.fechas_altas.junta) || falta], mayuscula(unir(altas.map((x) => corta(x))))]).concat(limpio(r.fechas_altas?.adelante) ? [["Para fechas de 2028", r.fechas_altas.adelante]] : []) });
    const baja = opsDe(PREGUNTAS.find((p) => p.id === "rebaja"), r.rebaja, r);
    grupos.push({ titulo: "Lo que descuentas", ir: "rebaja", filas: !baja.length ? [falta] : baja.includes("Ninguno") ? ["Nada"] : baja.map((x) => [x, limpio(r.rebaja.cuanto) || falta]) });
    if (r.regateo?.ops?.includes(BAJAR)) grupos.push({ titulo: "Si te ofrecen menos", ir: "regateo", filas: [["Bajas, como máximo", limpio(r.regateo.hasta) || falta]] });
    // Casos ya sumados, para que ningún total lo sorprenda.
    const e = ejemplo(r, costaDe), enFiestas = !soloEn(r).length || soloEn(r).includes("fiestas y eventos"), casos = [];
    if (e) {
      const c = otros.find((x) => ![1, null].includes(factorCliente(v, x))), mas = c ? Math.round((factorCliente(v, c) - 1) * 100) : 0, alta = enFiestas ? masAltas(r) : 0, como = EN_UNA[e.f];
      const total = (n) => dinero(decena(e.precio * (1 + n / 100))), fecha = altas.find((x) => x !== FIN);
      if (c) casos.push([`${CLIENTES[c]}, ${como}${alta && fecha ? `, ${corta(fecha)}` : ""}`, total(alta && fecha ? juntos(r, mas, alta) : mas)]);
      else if (alta && fecha) casos.push([`Una fiesta ${como}, ${corta(fecha)}`, total(alta)]);
      if (alta && masFin(r)) casos.push([`Una fiesta ${como}, 31 de diciembre`, total(masFin(r))]);
      if (descuento(r) && baja.length) casos.push([`Una fiesta ${como}, ${minuscula(baja[0])}`, total(-descuento(r))]);
      if (r.regateo?.ops?.includes(BAJAR) && numero(r.regateo.hasta)) casos.push([`Lo menos que aceptas ${como}`, total(-numero(r.regateo.hasta))]);
    }
    if (casos.length) grupos.push({ titulo: "Ejemplos ya sumados", nota: "En la costa, sin viaje ni sonido aparte. Cada total sube a la siguiente decena.", filas: casos });
    return grupos;
  }
  const enRenglon = (g) => `${g.titulo}. ${g.filas.map((x) => (Array.isArray(x) ? `${x[0]} ${minuscula(x[1])}` : x)).join(", ")}.${g.nota ? ` ${g.nota}` : ""}`;

  /*
   * Precios que contestó, para el panel: { formatos: { solo: { horas, musicos } | null… }, precios: { costa: { solo: centavos | null… }, mexico, europa }, notas: [], sonido }.
   * Los totales ya llevan el viaje. Null si no puso ninguno ni hay nada que anotar. Si no toca en fiestas de personas, sus precios van solo en «notas»: la portada es para ellas. «horas» y «musicos» quedan en null si no los dijo. Europa va en euros. Lo que no es un precio va en «notas».
   */
  function tarifasDe(r) {
    r ||= {};
    const claves = Object.keys(FORMATOS), dijo = r.formatos?.ops?.length > 0;
    const precios = Object.fromEntries(["costa", "mexico", "europa"].map((z) => [z, Object.fromEntries(claves.map((f) => [f, precioDe(r, z, f)]))]));
    const hay = claves.some((f) => precios.costa[f] || precios.mexico[f] || precios.europa[f]), enPortada = portada(r);
    if (!hay && !(r.quien?.ops?.length && (claves.some((f) => nocheDe(r, f)) || claves.some((f) => festivalDe(r, f) || cantidad(r.festival_europa?.[f]))))) return null;
    const suyos = claves.filter((f) => (dijo ? ofrece(r, f) : precios.costa[f] || precios.mexico[f] || precios.europa[f]));
    const musicos = { solo: 1, duo: 2, trio: 3, banda: enBanda(r) };
    const formatos = Object.fromEntries(claves.map((f) => [f, suyos.includes(f) ? { horas: horasDe(r, f), musicos: musicos[f] } : null]));
    const nombres = (lista) => unir(lista.map((f) => minuscula(FORMATOS[f]))), notas = [];
    const lugares = (r.zona_costa?.ops || []).filter((x) => x !== "Solo Puerto Escondido");
    if (r.zona_costa?.ops?.length) notas.push(lugares.length ? `El precio de la costa también vale en ${lugares.join(", ")}.` : "El precio de la costa vale solo en Puerto Escondido.");
    if (limpio(r.zona_costa?.resto)) notas.push(r.zona_costa.resto === NO_VOY ? "A los demás lugares de la costa no va." : `En los demás lugares de la costa ${minuscula(r.zona_costa.resto).replace(/^cobro/, "cobra")}.`);
    const alcanza = limpio(r.sonido?.personas) ? ` Alcanza para ${minuscula(limpio(r.sonido.personas))} personas.` : "", costo = cantidad(r.sonido?.costo);
    const enCosta = LLEVA.includes(op(r, "sonido")) && !llevaA(r, EN_LA_COSTA) ? QUIEN_CONTRATA : op(r, "sonido");
    // Con el sonido en unos formatos sí y en otros no, una sola respuesta para todos sería falsa.
    const llevan = LLEVA.includes(enCosta) && r.sonido.con?.length ? suyos.filter((f) => r.sonido.con.includes(FORMATOS[f])) : suyos;
    // Tampoco se promete si a otra parte de México o a Europa no lo lleva.
    const lejos = LLEVA.includes(enCosta) ? [["mexico", "a otra parte de México", "Otras partes de México"], ["europa", "a Europa", "Europa"]].filter(([z, , donde]) => !llevaA(r, donde) && claves.some((f) => precios[z][f])) : [];
    const parejo = llevan.length === suyos.length && !lejos.length;
    if (conFiesta(r) && op(r, "sonido") && llevan.length < suyos.length) notas.push(llevan.length ? `Lleva su sonido nada más cuando va ${unir(llevan.map((f) => EN_UNA[f]))}.` : "No lleva su sonido en los formatos que ofrece.");
    for (const [, donde] of conFiesta(r) ? lejos : []) notas.push(`No lleva su sonido ${donde}.`);
    if (conFiesta(r) && op(r, "sonido")) notas.push({ [YA_EN_MI_PRECIO]: `El precio incluye su sonido.${alcanza}`, [APARTE]: `Su sonido se cobra aparte${costo ? `, ${dinero(costo)}` : ""}.${alcanza}`, [QUIEN_CONTRATA]: "El sonido lo pone quien contrata." }[enCosta]);
    if (!enPortada) for (const [z, donde, moneda] of [["costa", "Un evento en la costa", "mxn"], ["mexico", "Un evento en otra parte de México", "mxn"], ["europa", "Un evento en Europa", "eur"]]) {
      const l = suyos.filter((f) => precios[z][f]).map((f) => `${minuscula(FORMATOS[f])} ${dinero(precios[z][f] / 100, moneda)}`);
      if (l.length) notas.push(`${donde}, ${unir(l)}.`);
    }
    if (!enMexico(r) || !enEuropa(r)) notas.push(!enMexico(r) && !enEuropa(r) ? "Solo toca en la costa." : `Por ahora no toca en ${enMexico(r) ? "Europa" : "otras partes de México"}.`);
    /* Lo que dejó vacío donde sí puso algún precio es que no lo ofrece. */
    const sinPrecio = (id, donde) => { const l = alguno(r, id) ? suyos.filter((f) => !cantidad(r[id][f])) : []; if (l.length) notas.push(`${mayuscula(donde)} no ofrece ${nombres(l)}.`); };
    const porPersona = (l) => unir(l.filter(([id]) => cantidad(r.cuanto_viaje?.[id])).map(([id, que, moneda]) => `${dinero(cantidad(r.cuanto_viaje[id]), moneda)} ${que}`));
    if (conFiesta(r)) {
      sinPrecio("precio_costa", "en la costa");
      if (/más|doble/.test(r.precio_costa?.gente)) notas.push(`Con más de 150 personas cobra ${minuscula(r.precio_costa.gente)}. La reserva en línea todavía no lo suma.`);
      if (ofrece(r, "banda") && cantidad(r.precio_costa?.musico_mas)) notas.push(`Cada músico de más en la banda, ${dinero(cantidad(r.precio_costa.musico_mas))}.`);
      if (enMexico(r) && op(r, "precio_mexico") === FIJO) sinPrecio("precio_mexico", "en otra parte de México");
      if (enMexico(r) && op(r, "precio_mexico") === MAS_VIAJE) notas.push("En otra parte de México cobra lo de la costa más el viaje. En estos precios ya va el más largo.");
      if (enEuropa(r) && op(r, "precio_europa")) sinPrecio("precio_europa", "en Europa");
      if (masViajeEuropa(r)) notas.push(`En Europa cobra un precio fijo más el viaje a otra ciudad${cantidad(r.cuanto_viaje?.europa) ? `, ${dinero(cantidad(r.cuanto_viaje.europa), "eur")} por persona, que en estos precios ya va sumado` : ""}.`);
    }
    const viaje = conViajeAparte(r) && porPersona([["cerca", "hasta 3 horas"], ["medio", "de 3 a 6 horas"], ["lejos", "más lejos o en avión"]]);
    if (viaje) notas.push(`Viaje por persona, ida y vuelta con hospedaje y comidas, ${viaje}.${{ "Una persona": " Viaja una persona más con los músicos.", "Dos personas": " Viajan dos personas más con los músicos." }[r.cuanto_viaje.mas] || ""}`);
    const regla = conFiesta(r) && op(r, "hora_extra"), extras = suyos.filter((f) => extraDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(extraDe(r, f))}`);
    if (regla) notas.push(`Hora extra${EXTRA[regla] ? `, ${minuscula(regla)}` : ""}.${extras.length ? ` En ${enMexico(r) ? "México" : "la costa"}, ${unir(extras)}.` : ""}${!EXTRA[regla] && enEuropa(r) && limpio(r.hora_extra.europa) ? ` En Europa, ${minuscula(r.hora_extra.europa)}.` : ""}${limpio(r.hora_extra.menos) ? ` Si piden menos horas, ${deEl(r.hora_extra.menos)}.` : ""}`);
    if (fechasAltas(r).length) notas.push(`Cobra ${masDe(r.fechas_altas.cuanto, r.fechas_altas.otro)} en ${unir(fechasAltas(r).map((x) => corta(x)))}.${porciento(r.fechas_altas.fin) && masFin(r) !== masAltas(r) ? ` El 31 de diciembre, ${minuscula(r.fechas_altas.fin)}.` : ""}${r.fechas_altas.junta ? ` Si se juntan dos aumentos, ${minuscula(r.fechas_altas.junta)}.` : ""}${soloEn(r).length ? ` Solo en ${unir(soloEn(r))}.` : ""}`);
    if (/más$/.test(r.fechas_altas?.adelante)) notas.push(`Para fechas de 2028 cobra ${r.fechas_altas.adelante}.`);
    const suyosClientes = Object.keys(CLIENTES).filter((c) => acepta(r, c)), iguales = suyosClientes.filter((c) => r.clientes?.[c] === "Igual").map((c) => minuscula(CLIENTES[c]));
    if (iguales.length) notas.push(`Al mismo precio que una fiesta, ${iguales.join(", ")}.`);
    for (const c of suyosClientes) if (r.clientes?.[c] && r.clientes[c] !== "Igual") notas.push(`${CLIENTES[c]}, ${clienteEn(r.clientes, c)}${c === "causa" && r.clientes.causa === "Gratis" && r.clientes.gratis?.length ? (r.clientes.gratis.includes("Nada") ? ", sin que le cubran nada" : `, y le cubren ${unir(r.clientes.gratis.map((x) => minuscula(x).replace("mis", "sus")))}${cantidad(r.clientes.gratis_musico) && r.clientes.gratis.includes("El pago de mis músicos") ? `, ${dinero(cantidad(r.clientes.gratis_musico))} cada uno` : ""}`) : ""}${c === "causa" && r.clientes.causa === "Gratis" && numero(r.clientes.gratis_cuantas) ? `. Hasta ${r.clientes.gratis_cuantas} al año` : ""}.`);
    const monto = (v, moneda) => (cantidad(v) ? dinero(cantidad(v), moneda) : "");
    const enOtro = (v, donde) => ({ [FUERA[0]]: ` ${donde}, lo mismo más el viaje.`, [NO_VOY]: ` ${donde} no va.` }[v] || "");
    if (acepta(r, "personas") && conCortas(r)) {
      const l = ["solo", "duo", "trio"].filter((f) => ofrece(r, f) && cantidad(r.cortas[f])).map((f) => `${minuscula(FORMATOS[f])} ${monto(r.cortas[f])}`);
      notas.push(`${["Serenatas y visitas cortas", limpio(r.cortas.dura), unir(l)].filter(Boolean).join(", ")}.${viaja(r) ? enOtro(r.cortas.lejos, "Fuera de la costa") : ""}`);
    }
    const deja = acepta(r, ...NEGOCIOS) ? opsDe(PREGUNTAS.find((p) => p.id === "imagen"), r.imagen, r) : [];
    if (deja.includes(NADA_DE_ESO)) notas.push("No acepta que un negocio lo grabe ni use su imagen.");
    else if (deja.length) notas.push(`Si un negocio lo graba o usa su imagen, ${unir(Object.entries(IMAGEN).filter(([, [o]]) => deja.includes(o)).map(([id, [, que]]) => `${minuscula(que).replace("tus redes", "las redes de Vicente").replace("sus redes", "las redes del negocio")} ${cantidad(r.imagen[id]) === 0 ? "sin costo" : monto(r.imagen[id]) || "sin decir cuánto"}`))}.`);
    if (acepta(r, ...NEGOCIOS) && [LUCES_YA, LUCES_APARTE].includes(r.sonido?.luces)) notas.push(r.sonido.luces === LUCES_YA ? "Lleva luces y ya van en su precio." : `Lleva luces y se cobran aparte${monto(r.sonido.luces_costo) ? `, ${monto(r.sonido.luces_costo)}` : ""}.`);
    if (deNoche(r) && r.precio_noche) {
      const lista = suyos.filter((f) => nocheDe(r, f)).map((f) => `${minuscula(FORMATOS[f])} ${dinero(nocheDe(r, f) / 100)}`);
      notas.push(`${[`Una noche en ${UNO[lugarDe(r)]}`, limpio(r.noche?.horas), unir(lista)].filter(Boolean).join(", ")}.${enMexico(r) ? enOtro(r.precio_noche.mexico, "En otra parte de México") : ""}`);
      if (limpio(r.noche?.mas)) notas.push(`Esa noche, cada hora de más cuesta ${minuscula(r.noche.mas)}.${limpio(r.noche.menos) ? ` Si piden menos horas, ${deEl(r.noche.menos)}.` : ""}`);
      sinPrecio("precio_noche", "de noche");
      if (op(r, "sonido")) notas.push(`Esa noche ${!llevaA(r, EN_BARES) ? "el sonido lo pone el lugar" : op(r, "sonido") === YA_EN_MI_PRECIO ? "el sonido ya va en su precio" : `su sonido se cobra aparte${costo ? `, ${dinero(costo)}` : ""}`}.`);
      const alla = enEuropa(r) ? suyos.filter((f) => cantidad(r.noche_europa?.[f])).map((f) => `${minuscula(FORMATOS[f])} ${monto(r.noche_europa[f], "eur")}`) : [];
      if (alla.length) notas.push(`Una noche en Europa, ${unir(alla)}.`);
      for (const x of ["hotel", "casino"]) if (acepta(r, x) && lugarDe(r) !== x && clienteEn(r.precio_noche, x)) notas.push(`Una noche en ${UNO[x]}, ${clienteEn(r.precio_noche, x)}.`);
    }
    if (deNoche(r) && ["Sí", "Solo por temporada"].includes(op(r, "noches"))) notas.push(`${["Varias noches en un mismo lugar", op(r, "noches") !== "Sí" && minuscula(op(r, "noches")), limpio(r.noches.semana) && `hasta ${r.noches.semana} por semana`, bajaDe(r.noches) && (bajaDe(r.noches) === "nada" ? "al mismo precio" : `${bajaDe(r.noches)} menos cada una${limpio(r.noches.desde) ? ` desde ${r.noches.desde} noches` : ""}`)].filter(Boolean).join(", ")}.`);
    if (deNoche(r) && limpio(r.noches?.cerca)) notas.push(r.noches.cerca === "No acepto" ? "No acepta dejar de tocar en otros lugares cerca." : `Por no tocar en otro lugar cerca cobra ${r.noches.cerca === "Nada" ? "lo mismo" : `${r.noches.cerca} más`}${limpio(r.noches.cerca_tiempo) ? `, hasta ${minuscula(r.noches.cerca_tiempo)}` : ""}.`);
    if (acepta(r, "festival") && r.festival) {
      const x = r.festival, lista = (id, moneda) => unir(suyos.filter((f) => cantidad(r[id]?.[f])).map((f) => `${minuscula(FORMATOS[f])} ${monto(r[id][f], moneda)}`));
      notas.push(`${["En un festival", limpio(x.minutos), lista("festival", "mxn")].filter(Boolean).join(", ")}.${limpio(x.media) ? ` Cada media hora más, ${minuscula(x.media)}.` : ""}${limpio(x.grande) ? ` Con más de 1,000 personas, ${minuscula(x.grande)}.` : ""}`);
      if (enEuropa(r) && lista("festival_europa", "eur")) notas.push(`En un festival de Europa, ${lista("festival_europa", "eur")}.`);
      if (x.cubre?.length && !x.cubre.includes("Ya va en lo que cobro")) notas.push(`Un festival le cubre aparte ${unir(x.cubre.map(minuscula))}.`);
    }
    const paises = (enMexico(r) || enEuropa(r)) && { [AL_DE_EUROPA]: enEuropa(r) && "el precio de Europa", [AL_DE_LA_COSTA]: "el precio de la costa" }[r.temporada?.paises];
    if (paises) notas.push(`En otros países cobra ${paises}, más el viaje.`);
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
    if (c.callado || !puesto(c, v, r)) return "";
    const t = limpio(v[c.id]), frase = c.dice?.[Array.isArray(v[c.id]) ? v[c.id][0] : t];
    if (frase) return frase;
    const n = c.tipo === "pesos" || c.tipo === "euros" ? cantidad(t) : null;
    const valor = c.cero && n === 0 ? "sin costo" : c.lee ? c.lee(v, r) : Array.isArray(v[c.id]) ? v[c.id].filter((o) => valores(c).includes(o)).map(minuscula).join(", ") : n ? dinero(n, c.tipo === "euros" ? "eur" : "mxn") : c.opciones ? minuscula(t) : t;
    return c.pelon ? mayuscula(valor) : c.etiqueta.endsWith("?") ? `${c.etiqueta} ${c.tipo === "correo" ? valor : mayuscula(valor)}` : `${c.etiqueta}${c.une || ", "}${valor}`;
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
    if (p.tipo === "varias") renglones.push(...(p.opciones.some((x) => x.includes(",")) ? opsDe(p, v, r) : [opsDe(p, v, r).map((x, i) => (i && !p.nombres ? minuscula(x) : x)).join(", ")]));
    if (p.tipo === "filas" && Array.isArray(v.filas)) renglones.push(...(v.filas.length ? v.filas.map((f) => `${filaEn(f)[0]}, ${minuscula(filaEn(f)[1])}`) : ["Ningún día ocupado."]));
    // Un campo acompaña a su opción: sin ella no dice nada, salvo que sea «suelto».
    const elegida = p.tipo === "una" ? !!limpio(v.op) : p.tipo !== "varias" || opsDe(p, v, r).length > 0;
    renglones.push(...camposDe(p, r, v).filter((c) => elegida || c.suelto).map((c) => campoEn(c, v, r)));
    if (limpio(v.comentario)) renglones.push(`Comentario. ${limpio(v.comentario)}`);
    return renglones.filter(Boolean).join("\n");
  }

  /* Lo que va por WhatsApp al terminar: [cómo se le pide, cómo lo dice su mensaje]. */
  const porMandar = (r = {}) => [
    DADO_DE_ALTA.includes(op(r, "factura")) && ["Tu Constancia de Situación Fiscal en PDF, para dejar listas tus facturas", "mi Constancia de Situación Fiscal en PDF"],
    r.tecnica?.ops?.includes(LISTA_TECNICA) && ["Tu lista técnica", "mi lista técnica"],
    r.formatos?.ops?.includes(FORMATOS.banda) ? ["De cinco a diez fotos recientes y nítidas, una con toda la banda, con el nombre de quien las tomó", "fotos recientes, una con toda la banda, con el nombre de quien las tomó"] : ["De cinco a diez fotos recientes y nítidas, con el nombre de quien las tomó", "fotos recientes, con el nombre de quien las tomó"],
    ["Un video en vivo de dos o tres minutos que se oiga bien", "un video en vivo"],
  ].filter(Boolean);

  window.VD_PREGUNTAS = PREGUNTAS;
  window.VD_ENPALABRAS = enPalabras;
  window.VD_TARIFAS_DE = tarifasDe;
  window.VD_DIAS_DE = diasDe;
  /* Lo que se le promete en cada personal, al tocar el candado. Lo cumplen functions/_cuestionario.js (qué se borra y cuándo) y functions/api/panel/datos.js (lo personal no llega al panel). */
  const DIAS_PERSONAL = 60;
  const CONFIANZA = `Esta es personal. La lee Claude, la inteligencia artificial que arma tu página. Se guarda en la cuenta de Emi, no le sale en su panel, no se publica tal cual y se borra de ahí a más tardar ${DIAS_PERSONAL} días después de mandarla.`;
  /* Qué pasa con una respuesta, dicho junto a la pregunta. */
  const marcaDe = (p, r = {}) => ((typeof p.publica === "function" ? p.publica(r) : p.publica) ? "Sale en tu página" : p.borra ? "Personal" : "");

  /* Solo para /cuestionario/, el panel y las pruebas. */
  window.VD_REGLAS = { aplica, guardada, aMedias, camposDe, leFalta, dudas, tabla, porMandar, variosDias, filaEn, dias, esDia, cantidad, dinero, unir, marcaDe, CONFIANZA, DIAS_PERSONAL, PUBLICA, PRIVADA, EUROPA };
})();
