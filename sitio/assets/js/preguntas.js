/*
 * Vicente Diablo · preguntas del cuestionario. Las usa /cuestionario/ para preguntar y /panel/ para leer las respuestas.
 *
 * Tipos y forma de la respuesta que se guarda con el «id» de cada pregunta:
 *   confirma  → { ok: true|false, texto, mas }   muestra «dato» y se contesta con sí o con la corrección
 *   una       → { op, mas }                      una opción
 *   varias    → { ops: [], mas }                 varias opciones
 *   corto, texto → "texto"
 *   grupo     → { campo: "texto" }
 *   filas     → [ { campo: "texto" } ]
 * «mas» es una pregunta corta que acompaña a la principal. «si» decide si la pregunta aplica.
 */
(() => {
  "use strict";

  const PREGUNTAS = [
    /* Quién eres */
    { id: "nombre_artistico", tema: "Quién eres", tipo: "confirma", pregunta: "En tu página te llamas así. ¿Está bien?", dato: ["Vicente Diablo"], corregir: "¿Cómo te ponemos?" },
    { id: "historia", tema: "Quién eres", tipo: "confirma", pregunta: "Así contamos tu historia. ¿Es cierta?",
      dato: ["Llevas más de 25 años tocando y empezaste a los 15 en el transporte público de la Ciudad de México.", "Has cantado en México, España, Países Bajos, Italia, Francia, Marruecos, Malasia, Indonesia, Sri Lanka y Filipinas.", "Maíz d’Elvis se formó en la costa de Oaxaca.", "Tocas salsa con Diablo con Manteca, desde Pollença, Mallorca.", "En 2024 tocaste en Música al carrer, el ciclo de verano de Pollença, y en octubre de 2026 en el Amsterdam Dance Event."],
      corregir: "¿Qué cambiamos?", mas: { etiqueta: "¿Desde qué año estás en la costa?" } },
    { id: "formacion", tema: "Quién eres", tipo: "confirma", pregunta: "¿Estudiaste en estas escuelas?",
      dato: ["Conservatorio Nacional de Música", "Fermatta", "Escuela Autónoma de Música", "Escuela Superior de Música"], corregir: "¿Cuál falta o cuál sobra?" },
    { id: "proyectos", tema: "Quién eres", tipo: "varias", pregunta: "¿Con cuáles de estos proyectos quieres aparecer?",
      opciones: ["Maíz d’Elvis", "LaChilanBalam", "Atemoztli", "Los Irresistibles", "dbasser", "Amaya"],
      mas: { etiqueta: "¿Qué hacías en cada uno? ¿Falta alguno?", largo: true } },
    { id: "frase", tema: "Quién eres", tipo: "corto", pregunta: "Si alguien nunca te ha oído, ¿cómo le dices qué tocas?", ayuda: "Con una frase basta." },
    { id: "no_publicar", tema: "Quién eres", tipo: "texto", pregunta: "¿Hay algo que no quieras que salga en tu página?" },

    /* Tu música */
    { id: "canciones", tema: "Tu música", tipo: "varias", pregunta: "¿Qué canciones te representan más?", ayuda: "Elige unas tres. Son las primeras que va a oír la gente.",
      opciones: ["El Corrido del Pitufo", "Acompañándome", "El Corrido de Moncada", "La Envoltura", "Jazzectro", "Hijo"], mas: { etiqueta: "¿Otra que no esté aquí?" } },
    { id: "lanzamiento", tema: "Tu música", tipo: "corto", pregunta: "¿Viene alguna canción nueva?", ayuda: "Cómo se llama y cuándo sale." },
    { id: "videos", tema: "Tu música", tipo: "texto", pregunta: "¿Qué videos tuyos tocando en vivo ponemos?", ayuda: "Pega los enlaces de YouTube, Instagram o TikTok, uno por renglón." },

    /* Dónde te encuentran */
    { id: "redes", tema: "Dónde te encuentran", tipo: "confirma", pregunta: "¿Estas son tus cuentas?",
      dato: ["Instagram: @vicentediablo", "TikTok: @vicentediablooficial", "YouTube: @elshowdeldiablo4447"], corregir: "¿Cuál cambiamos?" },
    { id: "facebook", tema: "Dónde te encuentran", tipo: "una", pregunta: "En Facebook hay dos páginas tuyas. ¿Cuál usamos?", opciones: ["VicenteGarciaElDiablo", "VicenteElDiablo", "Ninguna de las dos"] },
    { id: "whatsapp", tema: "Dónde te encuentran", tipo: "confirma", pregunta: "¿A este WhatsApp te escriben para contratarte?", dato: ["+52 954 125 7547"], corregir: "¿Cuál ponemos?", mas: { etiqueta: "¿Quién contesta los mensajes?" } },
    { id: "correo", tema: "Dónde te encuentran", tipo: "corto", formato: "email", pregunta: "¿Qué correo ponemos para contratarte?", ayuda: "Se va a ver en tu página." },

    /* Cuando te contratan */
    { id: "formatos", tema: "Cuando te contratan", tipo: "varias", pregunta: "¿Cómo te presentas hoy?", opciones: ["Solo", "Dúo", "Banda"], mas: { etiqueta: "Si llevas banda, ¿cuántos son?" } },
    { id: "precios", tema: "Cuando te contratan", tipo: "filas", pregunta: "¿Cuánto cobras?", ayuda: "Tu precio sin contar el viaje, en la moneda que uses. Agrega otro si cambia según el formato o el lugar.",
      agregar: "Agregar otro precio", fila: "Precio", campos: [
        { id: "formato", etiqueta: "Formato", opciones: ["Solo", "Dúo", "Banda"] },
        { id: "region", etiqueta: "Dónde", opciones: ["En la costa", "Resto de México", "Europa", "Otro lugar"] },
        { id: "precio", etiqueta: "Precio", formato: "numero" },
        { id: "moneda", etiqueta: "Moneda", opciones: ["Pesos", "Dólares", "Euros"] },
        { id: "horas", etiqueta: "Horas que tocas", formato: "numero" },
        { id: "extra", etiqueta: "Hora extra", formato: "numero" },
      ] },
    { id: "traslados", tema: "Cuando te contratan", tipo: "grupo", pregunta: "¿Y cuando hay que viajar?", campos: [
        { id: "sale", etiqueta: "¿De qué ciudad sales?" },
        { id: "cobro", etiqueta: "¿Cómo cobras el traslado, el hospedaje y las comidas?", largo: true },
      ] },
    { id: "sonido", tema: "Cuando te contratan", tipo: "una", pregunta: "¿Llevas tu sonido?", opciones: ["Sí, llevo el mío", "No, lo pone el lugar", "Depende del lugar"],
      mas: { etiqueta: "¿Para cuánta gente alcanza, o qué tiene que poner el lugar?", largo: true } },
    { id: "necesitas", tema: "Cuando te contratan", tipo: "texto", pregunta: "¿Qué necesitas sí o sí cuando llegas a tocar?", ayuda: "Agua, comida, sombra, dónde cambiarte, dónde estacionarte." },
    { id: "cancelacion", tema: "Cuando te contratan", tipo: "confirma", pregunta: "Este es el trato con quien te contrata. ¿Te parece bien?",
      dato: ["Paga la mitad para apartar la fecha.", "Si cancela con más de 30 días, cambia la fecha o se le devuelve.", "Si cancela entre 30 y 8 días antes, te quedas el anticipo.", "Si cancela con 7 días o menos, te paga completo.",
        "En los cinco días hábiles después de pagar puede cancelar y se le devuelve todo, salvo que el evento sea muy pronto.", "Si cancelas tú, le devuelves lo que pagó y le pagas lo mismo que él te pagaría: al menos el 20 % del precio."],
      corregir: "¿Cómo lo prefieres?" },
    { id: "empresas", tema: "Cuando te contratan", tipo: "grupo", pregunta: "Si te contrata una marca o un festival, ¿qué cambia?",
      campos: [
        { id: "precio", etiqueta: "¿Les cobras lo mismo que a una fiesta?" },
        { id: "corto", etiqueta: "¿Harías una presentación corta? ¿De cuántos minutos?" },
        { id: "imagen", etiqueta: "¿Pueden grabarte o usar tu imagen en su publicidad? ¿Con qué condiciones?", largo: true },
        { id: "marcas", etiqueta: "¿Con qué marcas no trabajarías?" },
        { id: "clientes", etiqueta: "¿En qué hoteles, empresas o festivales has tocado, o con qué artistas? Por ejemplo, Los Tucanes de Tijuana en Ámsterdam. ¿Podemos decirlo?", largo: true },
        { id: "agencia", etiqueta: "¿Tienes agencia o exclusividad en algún país? TLX te anuncia en Países Bajos." },
      ] },
    { id: "factura", tema: "Cuando te contratan", tipo: "una", pregunta: "Si te piden factura, ¿la das?", opciones: ["Sí", "No", "Todavía no, pero me interesa"] },
    { id: "no_acepta", tema: "Cuando te contratan", tipo: "texto", pregunta: "¿Qué tocadas no aceptas?", ayuda: "Tipos de evento, horarios, distancias, lo que sea." },

    /* Tu agenda */
    { id: "proximas", tema: "Tu agenda", tipo: "filas", pregunta: "¿Dónde tocas próximamente?", ayuda: "Solo las que estén abiertas al público. Las anunciamos en tu página.", agregar: "Agregar otra fecha", fila: "Presentación", campos: [
        { id: "fecha", etiqueta: "Fecha", formato: "date" },
        { id: "hora", etiqueta: "Hora", formato: "time" },
        { id: "lugar", etiqueta: "Lugar" },
        { id: "ciudad", etiqueta: "Ciudad" },
      ] },
    { id: "fuera", tema: "Tu agenda", tipo: "texto", pregunta: "¿Cuándo vas a estar fuera o sin tocar?", ayuda: "Por ejemplo: del 3 de mayo al 20 de julio, en Países Bajos." },

    /* Fotos y video */
    { id: "creditos", tema: "Fotos y video", tipo: "texto", pregunta: "¿Quién tomó estas fotos?", ayuda: "Están en tu página y queremos poner su nombre. Si alguna no se debe usar, dilo aquí.",
      fotos: [["/images/vicente-live-celular.webp", "Vicente cantando con el micrófono en la mano"], ["/images/vicente-guitar.webp", "Vicente riendo con su guitarra en el escenario"]] },
    { id: "fotos_nuevas", tema: "Fotos y video", tipo: "una", pregunta: "¿Tienes fotos recientes?", ayuda: "Con 5 a 10 alcanza, tocando y de retrato. Mándalas por WhatsApp a quien te pasó este enlace, como documento para que no pierdan calidad.",
      opciones: ["Ya las mandé", "Las mando después", "No tengo"], mas: { etiqueta: "¿Quién las tomó?" } },
    { id: "video_gracias", tema: "Fotos y video", tipo: "una", pregunta: "¿Grabas un video corto para dar las gracias?", ayuda: "De 15 a 30 segundos, con el teléfono parado. Es para quien te deja una propina. También va por WhatsApp.",
      opciones: ["Ya lo mandé", "Lo mando después", "Prefiero que no"] },
    { id: "mensaje_gracias", tema: "Fotos y video", tipo: "texto", maximo: 280, pregunta: "¿Qué le dices a quien te deja una propina?", ayuda: "Un mensaje corto, con tus palabras." },

    /* Contrato */
    { id: "contrato", tema: "Para tu contrato", privado: true, tipo: "grupo", pregunta: "¿A nombre de quién va el contrato?", ayuda: "No sale en tu página. Va en tus contratos y se le da a quien lo pida para contratarte o para una aclaración.", campos: [
        { id: "nombre", etiqueta: "Tu nombre completo, como en tu identificación", autocompletar: "name" },
        { id: "domicilio", etiqueta: "Tu domicilio completo, con código postal", largo: true, autocompletar: "street-address" },
      ] },
    { id: "fiscales", tema: "Para tu contrato", privado: true, tipo: "grupo", si: (r) => r.factura?.op === "Sí", pregunta: "¿Con qué datos facturas?", ayuda: "Esto tampoco se publica.", campos: [
        { id: "rfc", etiqueta: "RFC" },
        { id: "regimen", etiqueta: "Régimen fiscal", ayuda: "Viene en tu constancia de situación fiscal." },
      ] },
  ];

  const limpio = (v) => (typeof v === "string" ? v.trim() : "");
  /* Si no es una fecha que exista, se muestra como llegó. */
  function fecha(v) {
    const d = new Date(`${v}T12:00:00Z`);
    return /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d) : v;
  }

  const junta = (etiqueta, valor) => `${etiqueta}${etiqueta.endsWith("?") ? "" : ":"} ${valor}`;

  /* Respuesta en palabras; cadena vacía si no contestó. */
  function enPalabras(p, v) {
    if (v == null) return "";
    const renglones = [];
    if (p.tipo === "corto" || p.tipo === "texto") return limpio(v);
    if (p.tipo === "confirma") {
      if (v.ok === true) renglones.push("Sí, está bien.");
      else if (limpio(v.texto)) renglones.push(`Corrige: ${limpio(v.texto)}`);
      else if (v.ok === false) renglones.push("Hay que corregirlo; no dijo cómo.");
    }
    if (p.tipo === "una" && limpio(v.op)) renglones.push(v.op);
    if (p.tipo === "varias" && Array.isArray(v.ops) && v.ops.length) renglones.push(v.ops.join(", "));
    if (p.tipo === "grupo") for (const c of p.campos) if (limpio(v[c.id])) renglones.push(junta(c.etiqueta, limpio(v[c.id])));
    if (p.tipo === "filas" && Array.isArray(v)) {
      for (const f of v) {
        const partes = p.campos.filter((c) => limpio(f?.[c.id])).map((c) => c.formato === "date" ? fecha(f[c.id]) : c.opciones || c.id === "lugar" || c.id === "ciudad" || c.id === "hora" ? limpio(f[c.id]) : `${c.etiqueta.toLowerCase()}: ${limpio(f[c.id])}`);
        // Una fila que solo trae listas ya elegidas (sin precio ni fecha) no es una respuesta.
        if (partes.length && p.campos.some((c) => !c.opciones && limpio(f?.[c.id]))) renglones.push(partes.join(", "));
      }
    }
    if (p.mas && limpio(v.mas)) renglones.push(junta(p.mas.etiqueta, limpio(v.mas)));
    return renglones.join("\n");
  }

  window.VD_PREGUNTAS = PREGUNTAS;
  window.VD_ENPALABRAS = enPalabras;
})();
