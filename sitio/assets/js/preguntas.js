/*
 * Vicente Diablo · preguntas del cuestionario. Las usa /cuestionario/ para preguntar y /panel/ para leer las respuestas.
 *
 * Tipos y forma de la respuesta que se guarda con el «id» de cada pregunta:
 *   confirma → { ok: true|false, texto, dato, mas }   muestra «dato» y guarda junto lo que se mostró, para saber qué se aceptó
 *   una      → { op, mas }                            una opción
 *   varias   → { ops: [], mas }                       varias opciones
 *   grupo    → { campo: "texto", mas }
 *   texto    → "texto"
 * «mas» es una pregunta corta que acompaña a la principal. «si» decide si un campo, o «mas», aplica.
 */
(() => {
  "use strict";

  const FORMATOS = ["Solo", "Dúo", "Banda"];
  /* Un precio por cada formato que ofrece; si no contestó cuáles, se preguntan los tres. */
  const precios = FORMATOS.map((f) => ({ id: f, etiqueta: f, formato: "numero", si: (r) => !r.formatos?.ops?.length || r.formatos.ops.includes(f) }));

  const PREGUNTAS = [
    { id: "historia", tipo: "confirma", pregunta: "Esto dice tu página de ti. ¿Está bien?",
      dato: ["Te llamas Vicente García Torres y en el escenario eres Vicente Diablo.",
        "Llevas más de 25 años tocando. Empezaste a los 15 en el transporte público de la Ciudad de México y estudiaste en el Conservatorio Nacional de Música.",
        "Has cantado en México, España, Países Bajos, Italia, Francia, Marruecos, Malasia, Indonesia, Sri Lanka y Filipinas.",
        "Formaste Maíz d’Elvis en la costa de Oaxaca y tocas salsa con Diablo con Manteca en Mallorca. Allá y en Dahab, Egipto, has grabado videos.",
        "Estuviste en el programa de Música al carrer, en Pollença (2024), y en el del Amsterdam Dance Event (2026).",
        "Te contratan por WhatsApp al +52 954 125 7547."],
      corregir: "¿Qué cambiamos o quitamos?" },
    { id: "formatos", tipo: "varias", pregunta: "¿Vas solo, a dúo o con banda?", ayuda: "Marca todo lo que ofreces.", opciones: FORMATOS,
      mas: { etiqueta: "En la banda, ¿cuántos son contigo?", si: (v) => v?.ops?.includes("Banda") } },
    { id: "sonido", tipo: "una", pregunta: "¿Llevas tu sonido?", opciones: ["Sí", "Solo en eventos chicos", "No, lo pone el lugar"], mas: { etiqueta: "¿Qué más tiene que haber en el lugar para que toques?", largo: true } },
    { id: "precio_costa", tipo: "grupo", pregunta: "¿Cuánto cuesta contratarte en la costa de Oaxaca?", ayuda: "En pesos y con todo incluido: impuestos, traslado, hospedaje y comidas. Es el total que paga quien te contrata y el que va a salir en tu página.",
      unidad: "pesos", campos: precios, mas: { etiqueta: "¿Cuántas horas tocas por ese precio?", ayuda: "Si con la banda son otras, dilo aquí." } },
    { id: "precio_mexico", tipo: "grupo", pregunta: "¿Y en otras partes de México?", ayuda: "En pesos, por las mismas horas y ya con viaje, hospedaje y comidas. Si depende mucho del lugar, sáltalo y te preguntan por WhatsApp.", unidad: "pesos", campos: precios },
    { id: "precio_europa", tipo: "grupo", pregunta: "¿Y en Europa?", ayuda: "En euros, también con todo. Si depende, sáltalo.", unidad: "euros", campos: precios },
    { id: "ocupado", tipo: "texto", pregunta: "¿Qué días ya tienes ocupados?", ayuda: "Tocadas, viajes o descanso, aunque falte mucho. Los demás días te van a poder apartar desde tu página, con 15 días o más de anticipación." },
    { id: "trato", tipo: "confirma", pregunta: "Este es el trato con quien te contrata. ¿Estás de acuerdo?",
      dato: ["Paga la mitad para apartar tu fecha y el resto una semana antes.",
        "Tiene cinco días hábiles para arrepentirse y se le devuelve todo.",
        "Después, si cancela con más de 30 días, cambia la fecha o se le devuelve, menos gastos ya hechos con terceros. Con 30 o menos, pierde la mitad que pagó. En la última semana, paga completo.",
        "Si cancelas tú, se le devuelve todo y además le pagas: el 20 % del precio si faltan más de 30 días, la mitad si faltan 30 o menos y el precio completo en la última semana.",
        "Si es por algo que nadie puede evitar, como un huracán, nadie paga de más: se busca otra fecha o se le devuelve, menos gastos ya hechos con terceros."],
      enlace: ["/legal/terminos/", "Ver las condiciones completas"], botones: ["Sí, de acuerdo", "Cambiaría algo"], corregir: "¿Qué cambiarías?" },
    { id: "factura", tipo: "una", pregunta: "¿Das factura?", ayuda: "Las empresas casi siempre la piden.", opciones: ["Sí", "No, pero estoy dado de alta en el SAT", "No estoy dado de alta", "No sé"] },
    { id: "contacto", tipo: "grupo", privado: true, pregunta: "¿Cuáles son tu correo y tu domicilio?", campos: [
        { id: "correo", etiqueta: "Correo para contratarte", ayuda: "Se va a ver en tu página.", formato: "email", autocompletar: "email" },
        { id: "domicilio", etiqueta: "Tu domicilio completo, con código postal", ayuda: "No se publica. Se le da a quien te contrata y lo pide.", largo: true, autocompletar: "street-address" },
      ] },
    { id: "presumir", tipo: "texto", pregunta: "¿Dónde o con quién has tocado que quieras presumir?", ayuda: "Hoteles, festivales, marcas o artistas. Con dos o tres basta; los ponemos en tu página." },
    { id: "fotos", tipo: "texto", pregunta: "¿Quién te tomó estas fotos?", ayuda: "Para poner su nombre. Si alguna no se debe usar, dilo aquí.",
      fotos: [["/images/formato-solo.webp", "Vicente riendo con su guitarra en el escenario"], ["/images/parada-mexico.webp", "Vicente cantando con la mano en alto y luz amarilla"],
        ["/images/formato-duo.webp", "Vicente cantando junto a un guitarrista en la playa"], ["/images/parada-mallorca.webp", "Vicente cantando de blanco con su grupo al aire libre"]] },
  ];

  const limpio = (v) => (typeof v === "string" ? v.trim() : "");
  const junta = (etiqueta, valor) => `${etiqueta}${etiqueta.endsWith("?") ? "" : ":"} ${valor}`;
  /* La unidad solo se agrega a un número pelón: «6000» se lee «6000 pesos» y «depende» se queda igual. */
  const conUnidad = (valor, unidad) => (unidad && /^[\d.,\s]+$/.test(valor) ? `${valor} ${unidad}` : valor);

  /* Respuesta en palabras; cadena vacía si no contestó. «r» son todas las respuestas. */
  function enPalabras(p, v, r = {}) {
    if (v == null) return "";
    if (p.tipo === "texto") return limpio(v);
    const renglones = [];
    if (p.tipo === "confirma") {
      if (v.ok === true) renglones.push("Sí.");
      else if (limpio(v.texto)) renglones.push(`Cambiar: ${limpio(v.texto)}`);
      else if (v.ok === false) renglones.push("Quiere cambiar algo; no dijo qué.");
    }
    if (p.tipo === "una" && limpio(v.op)) renglones.push(v.op);
    if (p.tipo === "varias" && Array.isArray(v.ops) && v.ops.length) renglones.push(v.ops.join(", "));
    if (p.tipo === "grupo") for (const c of p.campos) if (limpio(v[c.id]) && (!c.si || c.si(r))) renglones.push(junta(c.etiqueta, conUnidad(limpio(v[c.id]), p.unidad)));
    if (p.mas && limpio(v.mas) && (!p.mas.si || p.mas.si(v))) renglones.push(junta(p.mas.etiqueta, limpio(v.mas)));
    return renglones.join("\n");
  }

  window.VD_PREGUNTAS = PREGUNTAS;
  window.VD_ENPALABRAS = enPalabras;
})();
