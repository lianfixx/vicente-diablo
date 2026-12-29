/*
 * Vicente Diablo · cotización del cliente (/cotizacion/?c=id).
 * Lee la cotización, la muestra en el idioma en que se hizo y abre el pago del anticipo en Stripe.
 * Todo dato entra como texto; nunca como HTML.
 */
(() => {
  "use strict";
  const WHATSAPP = "https://wa.me/529541257547";
  const LOCAL = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };

  const TEXTOS = {
    es: {
      saltar: "Saltar al contenido", foto: "Vicente Diablo ríe mientras toca la guitarra",
      titulo: "Cotización para {nombre}", pacto: "{nombre}, este es el trato", falta: "La fecha todavía no está apartada. Revisa los datos y paga aquí abajo para apartarla.",
      cambiar: "Cambiar el día, el lugar o la moneda", vale: "Este precio vale hasta el {fecha}.", cancelar5: "Si cancelas en los primeros cinco días hábiles, se te devuelve todo.", cancelar: "Con más de 30 días de anticipación cambias la fecha o se te devuelve lo pagado, menos gastos ya hechos con terceros; entre 30 y 8 días pierdes el anticipo; con 7 días o menos pagas todo.",
      fecha: "Fecha", lugar: "Lugar", hora: "Hora", incluye: "Incluye",
      total: "Total", hoy: "Pagas hoy", hoyParte: "Pagas hoy, {parte} %", saldo: "Saldo", saldoFecha: "Saldo, a más tardar el {fecha}",
      pagado: "Anticipo pagado", correo: "Tu correo", correoAyuda: "Aquí te llegan el recibo y el enlace para pagar el saldo. Si necesitas factura (CFDI), pídela antes de pagar.", correoAyudaTotal: "Aquí te llega el recibo. Si necesitas factura (CFDI), pídela antes de pagar.",
      datos: "Tus datos los cuida Vicente García Torres, en Puerto Escondido, Oaxaca, y se usan para tu contratación y tu pago. Para limitar su uso, escribe por {whatsapp}.",
      acepto: "Acepto las {terminos} y leí el {privacidad}.", terminos: "condiciones de contratación", privacidad: "aviso de privacidad",
      pagar: "Pagar anticipo de {monto}", pagarTotal: "Pagar {monto}", abriendo: "Abriendo el pago…",
      cobra: "Contratas a Vicente García Torres, con domicilio en {domicilio}. Cobra Sistemas Digitales por su encargo y el pago se hace en Stripe.",
      apartadaT: "La fecha está apartada", apartadaP: "Recibimos el anticipo de {monto}.", pagarSaldo: "Pagar el saldo de {monto}",
      saldoPorCorreo: "El enlace para pagar el saldo te llega por correo.",
      liquidadaT: "Todo está pagado", liquidadaP: "Vicente toca en tu evento el {fecha}.", liquidadaPaso: "Gracias por tener su música en tu evento.",
      pactoCancelado: "Esta presentación se canceló", devolverP: "Te corresponde una devolución de {monto}. Llega a la misma tarjeta o cuenta con la que pagaste.", compensarP: "Además te tocan {monto} porque canceló Vicente.", devueltoP: "Ya se te devolvieron {monto}. Tu banco puede tardar unos días en mostrarlos.", conservaP: "Habías pagado {monto}. Si tienes alguna duda sobre ese dinero, escríbenos.",
      canceladaT: "Esta cotización se canceló", debeP: "Queda por pagar un saldo de {monto}.", canceladaP: "Si todavía quieres que Vicente toque en tu evento, escríbenos y hacemos otra.",
      ocupadaT: "Esa fecha ya no está libre", ocupadaP: "No se te cobró nada. Escríbenos y buscamos otra.",
      confirmandoT: "Ya recibimos tu pago", confirmandoP: "Estamos confirmando la fecha. Vuelve a abrir este enlace en unos minutos.",
      conflictoT: "Recibimos tu pago, pero la fecha no quedó apartada", conflictoP: "Escríbenos para elegir otra fecha o para devolverte lo que pagaste.",
      cerradoT: "El pago en línea está cerrado por ahora", cerradoP: "Escríbenos por WhatsApp y te decimos cómo apartar la fecha.",
      caducadaT: "Esta reserva ya no se puede pagar aquí", caducadaP: "Cambió el precio o ya falta poco para la fecha. No se te cobró nada. Escríbenos y te decimos cómo apartarla.",
      vencidaT: "Esta cotización ya venció", vencidaP: "Se podía pagar hasta el {fecha}. No se te cobró nada. Escríbenos y hacemos otra.",
      pasadaT: "Esta fecha ya pasó", pasadaP: "Escríbenos si quieres otra.",
      noT: "No encontramos esta cotización", noP: "Revisa que el enlace esté completo. Si sigue sin abrir, escríbenos y te lo mandamos de nuevo.",
      errorT: "No se pudo abrir la cotización", errorP: "Puede ser la conexión. La cotización sigue en su lugar.", reintentar: "Intentar de nuevo",
      whatsapp: "Escribir por WhatsApp", mensaje: "Hola, Vicente. Te escribo por la contratación para el {fecha}, a nombre de {nombre}.", mensajeCorto: "Hola, Vicente. No puedo abrir mi cotización.",
      eCorreo: "Escribe un correo válido, como nombre@correo.com.", eAcepto: "Marca la casilla para poder pagar.",
      ePago: "No se pudo abrir el pago. No se te cobró nada. Intenta de nuevo o escríbenos por WhatsApp.", eRitmo: "Hubo varios intentos seguidos. Espera unos minutos y vuelve a intentar.", eDatos: "Revisa tu correo y vuelve a intentar.",
    },
    en: {
      saltar: "Skip to content", foto: "Vicente Diablo laughing as he plays guitar",
      titulo: "Quote for {nombre}", pacto: "{nombre}, here’s the deal", falta: "The date isn’t held yet. Check the details and pay below to hold it.",
      cambiar: "Change the day, the place or the currency", vale: "This price is good until {fecha}.", cancelar5: "Cancel within the first five business days and you get everything back.", cancelar: "With more than 30 days to go you can move the date or get back what you paid, minus costs already paid to third parties; from 30 to 8 days you lose the deposit; with 7 days or less you pay in full.",
      fecha: "Date", lugar: "Place", hora: "Time", incluye: "Includes",
      total: "Total", hoy: "You pay today", hoyParte: "You pay today, {parte}%", saldo: "Balance", saldoFecha: "Balance, due by {fecha}",
      pagado: "Deposit paid", correo: "Your email", correoAyuda: "Your receipt and the link to pay the balance go here. If you need a tax invoice, ask before you pay.", correoAyudaTotal: "Your receipt goes here. If you need a tax invoice, ask before you pay.",
      datos: "Vicente García Torres, in Puerto Escondido, Oaxaca, looks after your details. They are used for your booking and your payment. To limit how they are used, message him on {whatsapp}.",
      acepto: "I accept the {terminos} and have read the {privacidad} (both in Spanish).", terminos: "booking terms", privacidad: "privacy notice",
      pagar: "Pay the {monto} deposit", pagarTotal: "Pay {monto}", abriendo: "Opening the payment page…",
      cobra: "You’re booking Vicente García Torres, {domicilio}. Sistemas Digitales collects the payment on his behalf and you pay on Stripe.",
      apartadaT: "The date is yours", apartadaP: "We received your {monto} deposit.", pagarSaldo: "Pay the {monto} balance",
      saldoPorCorreo: "The link to pay the balance will reach you by email.",
      liquidadaT: "Everything is paid", liquidadaP: "Vicente plays for you on {fecha}.", liquidadaPaso: "Thank you for having his music at your event.",
      pactoCancelado: "This performance was canceled", devolverP: "You’re owed a refund of {monto}. It goes back to the card or account you paid with.", compensarP: "You’re also owed {monto} because Vicente canceled.", devueltoP: "{monto} has already been refunded. Your bank may take a few days to show it.", conservaP: "You had paid {monto}. If you have any questions about it, message us.",
      canceladaT: "This quote was canceled", debeP: "There’s still a balance of {monto} to pay.", canceladaP: "If you’d still like Vicente to play at your event, message us and we’ll make a new one.",
      ocupadaT: "That date is no longer free", ocupadaP: "You haven’t been charged. Message us and we’ll look for another one.",
      confirmandoT: "We’ve received your payment", confirmandoP: "We’re confirming the date. Open this link again in a few minutes.",
      conflictoT: "We received your payment, but the date couldn’t be held", conflictoP: "Message us to choose another date or to get your money back.",
      cerradoT: "Online payment is closed for now", cerradoP: "Message us on WhatsApp and we’ll tell you how to hold the date.",
      caducadaT: "This booking can no longer be paid here", caducadaP: "The price changed or the date is too close. You haven’t been charged. Message us and we’ll tell you how to hold it.",
      vencidaT: "This quote has expired", vencidaP: "It could be paid until {fecha}. You haven’t been charged. Message us and we’ll make a new one.",
      pasadaT: "This date has passed", pasadaP: "Message us if you’d like another one.",
      noT: "We couldn’t find this quote", noP: "Check that the link is complete. If it still doesn’t open, message us and we’ll send it again.",
      errorT: "The quote couldn’t be opened", errorP: "It may be your connection. Nothing has been lost.", reintentar: "Try again",
      whatsapp: "Message on WhatsApp", mensaje: "Hi Vicente. I’m writing about the booking for {fecha}, under the name {nombre}.", mensajeCorto: "Hi Vicente. I can’t open my quote.",
      eCorreo: "Enter a valid email, such as name@email.com.", eAcepto: "Check the box to continue to payment.",
      ePago: "The payment page couldn’t be opened. You haven’t been charged. Try again or message us on WhatsApp.", eRitmo: "There were several attempts in a row. Wait a few minutes and try again.", eDatos: "Check your email and try again.",
    },
    nl: {
      saltar: "Naar de inhoud", foto: "Vicente Diablo lacht terwijl hij gitaar speelt",
      titulo: "Offerte voor {nombre}", pacto: "{nombre}, dit is de afspraak", falta: "De datum ligt nog niet vast. Controleer de gegevens en betaal hieronder om hem vast te leggen.",
      cambiar: "De dag, de plaats of de valuta wijzigen", vale: "Deze prijs geldt tot en met {fecha}.", cancelar5: "Annuleer je binnen de eerste vijf werkdagen, dan krijg je alles terug.", cancelar: "Meer dan 30 dagen van tevoren verzet je de datum of krijg je je geld terug, min kosten die al aan derden zijn betaald; van 30 tot 8 dagen ben je de aanbetaling kwijt; bij 7 dagen of minder betaal je alles.",
      fecha: "Datum", lugar: "Plaats", hora: "Tijd", incluye: "Inclusief",
      total: "Totaal", hoy: "Je betaalt nu", hoyParte: "Je betaalt nu {parte}%", saldo: "Restbedrag", saldoFecha: "Restbedrag, uiterlijk {fecha}",
      pagado: "Aanbetaling voldaan", correo: "Je e-mailadres", correoAyuda: "Hier ontvang je het betaalbewijs en de link om het restbedrag te betalen. Heb je een factuur nodig, vraag erom voor je betaalt.", correoAyudaTotal: "Hier ontvang je het betaalbewijs. Heb je een factuur nodig, vraag erom voor je betaalt.",
      datos: "Vicente García Torres, in Puerto Escondido, Oaxaca, beheert je gegevens. Ze worden gebruikt voor je boeking en je betaling. Wil je het gebruik beperken? Schrijf via {whatsapp}.",
      acepto: "Ik ga akkoord met de {terminos} en heb de {privacidad} gelezen (beide in het Spaans).", terminos: "boekingsvoorwaarden", privacidad: "privacyverklaring",
      pagar: "Aanbetaling van {monto} betalen", pagarTotal: "{monto} betalen", abriendo: "Betaalpagina wordt geopend…",
      cobra: "Je boekt Vicente García Torres, {domicilio}. Sistemas Digitales int de betaling namens hem en je betaalt bij Stripe.",
      apartadaT: "De datum is van jou", apartadaP: "We hebben je aanbetaling van {monto} ontvangen.", pagarSaldo: "Restbedrag van {monto} betalen",
      saldoPorCorreo: "De link om het restbedrag te betalen krijg je per e-mail.",
      liquidadaT: "Alles is betaald", liquidadaP: "Vicente speelt bij jou op {fecha}.", liquidadaPaso: "Bedankt dat hij bij je mocht spelen.",
      pactoCancelado: "Dit optreden gaat niet door", devolverP: "Je krijgt {monto} terug, op de kaart of rekening waarmee je hebt betaald.", compensarP: "Je krijgt ook nog {monto} omdat Vicente heeft afgezegd.", devueltoP: "{monto} is al terugbetaald. Het kan een paar dagen duren voordat je bank het laat zien.", conservaP: "Je had {monto} betaald. Heb je daar een vraag over, schrijf ons dan.",
      canceladaT: "Deze offerte is geannuleerd", debeP: "Er staat nog een restbedrag van {monto} open.", canceladaP: "Wil je Vicente nog steeds laten spelen? Schrijf ons, dan maken we een nieuwe.",
      ocupadaT: "Deze datum is niet meer vrij", ocupadaP: "Er is niets afgeschreven. Schrijf ons, dan zoeken we een andere.",
      confirmandoT: "We hebben je betaling ontvangen", confirmandoP: "We bevestigen de datum. Open deze link over een paar minuten opnieuw.",
      conflictoT: "We hebben je betaling ontvangen, maar de datum kon niet worden vastgelegd", conflictoP: "Schrijf ons om een andere datum te kiezen of je geld terug te krijgen.",
      cerradoT: "Online betalen kan nu even niet", cerradoP: "Schrijf ons via WhatsApp, dan vertellen we hoe je de datum vastlegt.",
      caducadaT: "Deze boeking kun je hier niet meer betalen", caducadaP: "De prijs is veranderd of de datum is te dichtbij. Er is niets afgeschreven. Schrijf ons, dan vertellen we hoe je de datum vastlegt.",
      vencidaT: "Deze offerte is verlopen", vencidaP: "Je kon betalen tot en met {fecha}. Er is niets afgeschreven. Schrijf ons, dan maken we een nieuwe.",
      pasadaT: "Deze datum is voorbij", pasadaP: "Schrijf ons als je een andere wilt.",
      noT: "We kunnen deze offerte niet vinden", noP: "Controleer of de link compleet is. Werkt het nog niet, schrijf ons dan en we sturen hem opnieuw.",
      errorT: "De offerte kon niet worden geopend", errorP: "Misschien ligt het aan je verbinding. Er is niets verloren gegaan.", reintentar: "Opnieuw proberen",
      whatsapp: "Schrijf via WhatsApp", mensaje: "Hoi Vicente. Ik schrijf over de boeking voor {fecha}, op naam van {nombre}.", mensajeCorto: "Hoi Vicente. Ik kan mijn offerte niet openen.",
      eCorreo: "Vul een geldig e-mailadres in, zoals naam@email.com.", eAcepto: "Vink het vakje aan om te kunnen betalen.",
      ePago: "De betaalpagina kon niet worden geopend. Er is niets afgeschreven. Probeer het opnieuw of schrijf ons via WhatsApp.", eRitmo: "Er waren meerdere pogingen achter elkaar. Wacht een paar minuten en probeer het opnieuw.", eDatos: "Controleer je e-mailadres en probeer het opnieuw.",
    },
    fr: {
      saltar: "Aller au contenu", foto: "Vicente Diablo rit en jouant de la guitare",
      titulo: "Devis pour {nombre}", pacto: "{nombre}, voici le pacte", falta: "La date n’est pas encore réservée. Vérifie les informations et paie ci-dessous pour la réserver.",
      cambiar: "Changer le jour, le lieu ou la devise", vale: "Ce prix est valable jusqu’au {fecha}.", cancelar5: "Si tu annules dans les cinq premiers jours ouvrés, on te rend tout.", cancelar: "À plus de 30 jours, tu changes la date ou on te rembourse, moins les frais déjà payés à des tiers ; entre 30 et 8 jours, tu perds l’acompte ; à 7 jours ou moins, tu paies tout.",
      fecha: "Date", lugar: "Lieu", hora: "Heure", incluye: "Compris",
      total: "Total", hoy: "Tu paies aujourd’hui", hoyParte: "Tu paies aujourd’hui, {parte} %", saldo: "Solde", saldoFecha: "Solde, au plus tard le {fecha}",
      pagado: "Acompte payé", correo: "Ton e-mail", correoAyuda: "Tu y recevras le reçu et le lien pour payer le solde. S’il te faut une facture, demande-la avant de payer.", correoAyudaTotal: "Tu y recevras le reçu. S’il te faut une facture, demande-la avant de payer.",
      datos: "Tes données sont confiées à Vicente García Torres, à Puerto Escondido, Oaxaca, et servent à ta réservation et à ton paiement. Pour en limiter l’usage, écris sur {whatsapp}.",
      acepto: "J’accepte les {terminos} et j’ai lu la {privacidad} (en espagnol).", terminos: "conditions de réservation", privacidad: "politique de confidentialité",
      pagar: "Payer l’acompte de {monto}", pagarTotal: "Payer {monto}", abriendo: "Ouverture de la page de paiement…",
      cobra: "Tu réserves Vicente García Torres, {domicilio}. Sistemas Digitales encaisse le paiement pour son compte et tu paies sur Stripe.",
      apartadaT: "La date est réservée", apartadaP: "Nous avons reçu ton acompte de {monto}.", pagarSaldo: "Payer le solde de {monto}",
      saldoPorCorreo: "Le lien pour payer le solde t’arrivera par e-mail.",
      liquidadaT: "Tout est payé", liquidadaP: "Vicente joue pour toi le {fecha}.", liquidadaPaso: "Merci d’avoir accueilli sa musique.",
      pactoCancelado: "Ce concert est annulé", devolverP: "Tu as droit à un remboursement de {monto}, sur la carte ou le compte avec lequel tu as payé.", compensarP: "Tu as aussi droit à {monto} parce que c’est Vicente qui a annulé.", devueltoP: "{monto} t’ont déjà été remboursés. Ta banque peut mettre quelques jours à l’afficher.", conservaP: "Tu avais payé {monto}. Si tu as une question à ce sujet, écris-nous.",
      canceladaT: "Ce devis a été annulé", debeP: "Il reste un solde de {monto} à payer.", canceladaP: "Si tu veux toujours que Vicente joue chez toi, écris-nous et nous en ferons un autre.",
      ocupadaT: "Cette date n’est plus libre", ocupadaP: "Rien ne t’a été débité. Écris-nous et nous en chercherons une autre.",
      confirmandoT: "Nous avons reçu ton paiement", confirmandoP: "Nous confirmons la date. Rouvre ce lien dans quelques minutes.",
      conflictoT: "Nous avons reçu ton paiement, mais la date n’a pas pu être réservée", conflictoP: "Écris-nous pour choisir une autre date ou être remboursé.",
      cerradoT: "Le paiement en ligne est fermé pour le moment", cerradoP: "Écris-nous sur WhatsApp et nous te dirons comment réserver la date.",
      caducadaT: "Cette réservation ne peut plus être payée ici", caducadaP: "Le prix a changé ou la date est trop proche. Rien ne t’a été débité. Écris-nous et nous te dirons comment la réserver.",
      vencidaT: "Ce devis a expiré", vencidaP: "Il pouvait être payé jusqu’au {fecha}. Rien ne t’a été débité. Écris-nous et nous en ferons un autre.",
      pasadaT: "Cette date est passée", pasadaP: "Écris-nous si tu en veux une autre.",
      noT: "Nous ne trouvons pas ce devis", noP: "Vérifie que le lien est complet. S’il ne s’ouvre toujours pas, écris-nous et nous te le renverrons.",
      errorT: "Le devis n’a pas pu s’ouvrir", errorP: "C’est peut-être la connexion. Rien n’est perdu.", reintentar: "Réessayer",
      whatsapp: "Écrire sur WhatsApp", mensaje: "Salut Vicente. Je t’écris au sujet de la réservation pour le {fecha}, au nom de {nombre}.", mensajeCorto: "Salut Vicente. Je n’arrive pas à ouvrir mon devis.",
      eCorreo: "Écris un e-mail valide, comme nom@email.com.", eAcepto: "Coche la case pour pouvoir payer.",
      ePago: "La page de paiement n’a pas pu s’ouvrir. Rien ne t’a été débité. Réessaie ou écris-nous sur WhatsApp.", eRitmo: "Il y a eu plusieurs essais de suite. Attends quelques minutes et réessaie.", eDatos: "Vérifie ton e-mail et réessaie.",
    },
  };

  const hoja = document.getElementById("hoja");
  const id = new URLSearchParams(location.search).get("c") || "";
  // Mientras se lee la cotización (o si no se encuentra): el idioma elegido en el sitio, el del navegador o inglés.
  let elegido; try { elegido = localStorage.getItem("vd-idioma"); } catch { /* sin almacenamiento */ }
  let idioma = [elegido, ...(navigator.languages || [navigator.language || ""]).map((l) => l.slice(0, 2))].find((l) => Object.keys(TEXTOS).includes(l)) || "en";
  let c = null; // la cotización
  let intento = null; // al volver a mostrar el formulario: { correo, falla }
  let yaPago = false; // el servidor dijo que el anticipo ya está pagado, aunque la fecha siga sin confirmarse

  const t = (clave, valores = {}) => {
    const s = TEXTOS[idioma][clave].replace(/\{(\w+)\}/g, (_, k) => valores[k] ?? "");
    return idioma === "fr" ? s.replace(/ (?=[?!:;»%])/g, "\u00a0") : s;
  };

  function h(tag, atributos = {}, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(atributos)) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...hijos.flat(Infinity).filter((x) => x != null && x !== false && x !== ""));
    return n;
  }

  function dinero(centavos, moneda) {
    const n = new Intl.NumberFormat(LOCAL[idioma], { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centavos / 100);
    // El mismo símbolo y en el mismo lugar que en la portada.
    const s = moneda === "eur" ? "€" : moneda === "usd" ? (idioma === "fr" ? "$US" : "US$") : idioma === "es" ? "$" : idioma === "fr" ? "$MX" : "MX$";
    if (idioma === "fr") return `${n}\u00a0${s}`;
    if (idioma === "nl") return `${s}\u00a0${n}`;
    return `${s}${n}${moneda === "mxn" && idioma === "es" ? "\u00a0MXN" : ""}`;
  }
  const esFecha = (f) => /^\d{4}-\d\d-\d\d$/.test(f || "");
  const fechaLarga = (f, semana) => {
    if (!esFecha(f)) return f || "";
    const s = new Intl.DateTimeFormat(LOCAL[idioma], { ...(semana && { weekday: "long" }), day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`));
    return idioma === "fr" ? s.replace(/\b1 (?=\p{L})/u, "1er ") : s;
  };
  const conDia = (f) => { const s = fechaLarga(f, true); return idioma === "es" ? s.replace(",", "") : s; };
  const mayuscula = (s) => s.charAt(0).toLocaleUpperCase(LOCAL[idioma]) + s.slice(1);
  const horaTexto = (x) => (/^\d\d:\d\d$/.test(x || "") ? new Intl.DateTimeFormat(idioma === "en" ? "en-US" : LOCAL[idioma], { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2000-01-01T${x}:00Z`)) : x || "");
  const hoyMexico = () => new Date(Date.now() - 216e5).toISOString().slice(0, 10);

  const botonWhatsapp = (clase = "boton") => h("a", {
    class: clase, target: "_blank", rel: "noopener noreferrer",
    href: `${WHATSAPP}?text=${encodeURIComponent(c ? t("mensaje", { fecha: fechaLarga(c.fecha), nombre: c.nombre }) : t("mensajeCorto"))}`,
  }, t("whatsapp"));

  const aviso = (titulo, texto, ...acciones) => h("section", { class: "estado", "aria-live": "polite" }, h("h2", { tabindex: "-1" }, titulo), texto && h("p", {}, texto), acciones);

  /* Pantalla sin cotización que mostrar: no existe o no se pudo leer. */
  function solo(titulo, texto, ...acciones) {
    document.title = `${titulo} · Vicente Diablo`;
    hoja.replaceChildren(h("h1", {}, titulo), h("p", { class: "bajada" }, texto), h("div", { class: "estado" }, acciones));
  }

  function detalle() {
    const fila = (nombre, valor, clase) => valor && h("div", { class: clase }, h("dt", {}, nombre), h("dd", {}, valor));
    return h("dl", { class: "datos" },
      fila(t("fecha"), mayuscula(conDia(c.fecha)), "fecha"),
      fila(t("lugar"), c.lugar), fila(t("hora"), horaTexto(c.hora)), fila(t("incluye"), c.detalle));
  }

  function cuenta() {
    const fila = (nombre, valor, clase) => h("div", { class: clase }, h("dt", {}, nombre), h("dd", {}, valor));
    const parte = (c.anticipo * 100) / c.total;
    const porPagar = c.estado === "pendiente";
    const filas = [fila(t("total"), dinero(c.total, c.moneda))];
    if (porPagar) filas.push(fila(c.saldo > 0 && Number.isInteger(parte) ? t("hoyParte", { parte }) : t("hoy"), dinero(c.anticipo, c.moneda), "hoy"));
    else if (c.estado === "apartada") filas.push(fila(t("pagado"), dinero(c.anticipo, c.moneda)));
    if (c.saldo > 0 && (porPagar || c.estado === "apartada")) filas.push(fila(esFecha(c.vence) ? t("saldoFecha", { fecha: fechaLarga(c.vence) }) : t("saldo"), dinero(c.saldo, c.moneda), porPagar ? "" : "hoy"));
    return h("dl", { class: "cuenta" }, filas);
  }

  function formulario() {
    const correo = h("input", { id: "correo", name: "correo", type: "email", autocomplete: "email", inputmode: "email", maxlength: "200", required: true, "aria-describedby": "correo-ayuda correo-falla", value: intento?.correo });
    const fallaCorreo = h("p", { class: "falla", id: "correo-falla", hidden: true });
    const acepto = h("input", { id: "acepto", type: "checkbox", required: true, "aria-describedby": "acepto-falla" });
    const fallaAcepto = h("p", { class: "falla", id: "acepto-falla", hidden: true });
    const falla = h("p", { class: "falla", role: "alert", tabindex: "-1", hidden: !intento });
    const avisar = (texto, salida) => { falla.replaceChildren(texto, ...(salida ? [" ", botonWhatsapp(null)] : [])); falla.hidden = false; };
    if (intento) avisar(intento.falla, true);
    const etiqueta = t(c.saldo > 0 ? "pagar" : "pagarTotal", { monto: dinero(c.anticipo, c.moneda) });
    const boton = h("button", { class: "boton-dar", type: "submit" }, etiqueta);
    const enlaces = { terminos: ["/legal/terminos/", t("terminos")], privacidad: ["/legal/privacidad/", t("privacidad")], whatsapp: [WHATSAPP, "WhatsApp"] };
    // Los cinco días para arrepentirse no aplican a una cotización para dentro de diez días hábiles; ante la duda, lo dicen las condiciones.
    const conCinco = c.origen === "sitio" || (Date.parse(c.fecha) - Date.now()) / 864e5 > 16;
    const conEnlaces = (texto) => TEXTOS[idioma][texto].split(/(\{\w+\})/).map((p) => {
      const [href, nombre] = p.startsWith("{") ? enlaces[p.slice(1, -1)] : [];
      return href ? h("a", { href, target: "_blank", rel: "noopener", lang: idioma }, nombre) : p;
    });
    const marcar = (campo, nota, texto) => {
      nota.textContent = texto; nota.hidden = !texto;
      if (texto) campo.setAttribute("aria-invalid", "true"); else campo.removeAttribute("aria-invalid");
    };
    correo.addEventListener("input", () => marcar(correo, fallaCorreo, ""));
    acepto.addEventListener("change", () => marcar(acepto, fallaAcepto, ""));
    const listo = () => { boton.removeAttribute("aria-busy"); boton.textContent = etiqueta; };
    // Al volver de Stripe con «atrás», el navegador restaura la página como quedó.
    window.onpageshow = (e) => { if (e.persisted) listo(); };

    return h("form", {
      novalidate: true,
      async onsubmit(e) {
        e.preventDefault();
        if (boton.getAttribute("aria-busy")) return;
        falla.hidden = true;
        const mal = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim());
        marcar(correo, fallaCorreo, mal ? t("eCorreo") : "");
        marcar(acepto, fallaAcepto, acepto.checked ? "" : t("eAcepto"));
        if (mal) return correo.focus();
        if (!acepto.checked) return acepto.focus();
        boton.setAttribute("aria-busy", "true"); boton.textContent = t("abriendo");
        try {
          const r = await fetch("/api/cotizacion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ c: id, correo: correo.value.trim(), acepto: true }) });
          const datos = await r.json().catch(() => ({}));
          if (r.ok && /^https:\/\//.test(datos.url || "")) { location.assign(datos.url); return; }
          if (datos.error === "fecha_ocupada") return pintar("ocupada", true);
          if (r.status === 503) { c.abierto = false; return pintar(null, true); }
          if (datos.error === "pagada") { yaPago = true; return cargar(true); }
          if (/^(precio|fecha_fuera)$/.test(datos.error)) return cargar(true); // al leerla otra vez se explica
          // Si al leerla otra vez sigue por pagar (otra pestaña abrió el pago), se queda lo escrito y se avisa.
          if (datos.error === "estado" || r.status === 404) { intento = { correo: correo.value.trim(), falla: t("ePago") }; return cargar(true); }
          if (r.status === 422 && datos.campos?.includes("correo")) { listo(); marcar(correo, fallaCorreo, t("eDatos")); return correo.focus(); }
          avisar(t(r.status === 429 ? "eRitmo" : r.status === 422 ? "eDatos" : "ePago"), r.status !== 422);
        } catch { avisar(t("ePago"), true); }
        listo();
      },
    },
      h("div", { class: "campo" }, h("label", { for: "correo" }, t("correo")), correo, h("p", { class: "ayuda", id: "correo-ayuda" }, t(c.saldo > 0 ? "correoAyuda" : "correoAyudaTotal")), fallaCorreo, h("p", { class: "nota" }, conEnlaces("datos"))),
      h("div", {}, h("label", { class: "casilla" }, acepto, h("span", {}, conEnlaces("acepto"))), fallaAcepto,
        h("p", { class: "nota" }, `${conCinco ? `${t("cancelar5")} ` : ""}${t("cancelar")}`)),
      falla, boton);
  }

  function pintar(forzado, conFoco) {
    const pasada = esFecha(c.fecha) && c.fecha < hoyMexico();
    const estado = forzado || (c.estado === "pendiente" ? (yaPago ? "confirmando" : pasada ? "pasada" : c.ocupada ? "ocupada" : c.abierto ? "pagar" : c.caducada ? (c.origen === "sitio" ? "caducada" : "vencida") : "cerrado") : c.estado);
    const factura = /^\/api\/saldo\?/.test(c.factura_url || "") ? c.factura_url : ""; // lleva a la factura vigente en Stripe
    const porPagar = () => (c.saldo > 0 && factura ? h("a", { class: "boton-dar", href: factura }, t("pagarSaldo", { monto: dinero(c.saldo, c.moneda) })) : null);
    const cobra = h("p", { class: "nota pie" }, t("cobra", { domicilio: c.domicilio || "Puerto Escondido, Oaxaca, México" }));
    // Quien ya eligió o pagó ve un trato; «cotización» solo mientras no se puede pagar.
    const titulo = t(/^(pagar|apartada|liquidada)$/.test(estado) ? "pacto" : "titulo", { nombre: c.nombre });
    const partes = [h("h1", {}, titulo)];
    document.title = `${titulo} · Vicente Diablo`;

    // Quien reservó en el sitio y volvió de Stripe sin pagar llega aquí: lo primero que lee es que le falta el pago.
    if (estado === "pagar") partes.push(h("p", { class: "bajada" }, t("falta")), detalle(), cuenta(),
      esFecha(c.vale) && h("p", { class: "nota vale" }, t("vale", { fecha: fechaLarga(c.vale) })),
      c.origen === "sitio" && h("p", { class: "cambiar" }, h("a", { href: "/#contratar" }, t("cambiar"))), formulario(), cobra);
    else if (estado === "apartada") {
      partes.push(detalle(), cuenta(), aviso(t("apartadaT"), t("apartadaP", { monto: dinero(c.anticipo, c.moneda) }) + (c.saldo > 0 && !factura && !c.fuera ? ` ${t("saldoPorCorreo")}` : ""),
        porPagar(), botonWhatsapp("boton-claro")));
      if (porPagar()) partes.push(cobra);
    } else if (estado === "liquidada") partes.push(detalle(), cuenta(), aviso(t("liquidadaT"), pasada ? t("liquidadaPaso") : t("liquidadaP", { fecha: fechaLarga(c.fecha) }), botonWhatsapp("boton-claro")));
    // Se canceló a última hora y el resto todavía se debe.
    else if (estado === "cancelada" && porPagar()) partes.push(detalle(), aviso(t("pactoCancelado"), t("debeP", { monto: dinero(c.saldo, c.moneda) }), porPagar(), botonWhatsapp("boton-claro")), cobra);
    // Ya había pagado: lo que quiere saber es qué pasa con su dinero.
    else if (estado === "cancelada" && (c.pagado > 0 || c.devuelto > 0)) {
      const de = (clave, importe) => importe > 0 && t(clave, { monto: dinero(importe, c.moneda) });
      partes.push(detalle(), aviso(t("pactoCancelado"), [de("devueltoP", c.devuelto), de("devolverP", c.por_devolver), de("compensarP", c.compensar)].filter(Boolean).join(" ") || de("conservaP", c.pagado), botonWhatsapp("boton-claro")));
    } else partes.push(detalle(), aviso(t(`${estado}T`), t(`${estado}P`, { fecha: fechaLarga(c.vale) }), botonWhatsapp()));
    if (estado === "cerrado") partes.splice(2, 0, cuenta());

    hoja.replaceChildren(...partes.filter(Boolean)); intento = null;
    if (conFoco) { const a = hoja.querySelector(".estado h2, form > .falla:not([hidden])"); a?.focus({ preventScroll: true }); a?.scrollIntoView({ block: "center" }); }
  }

  function ponerIdioma(i) {
    idioma = TEXTOS[i] ? i : idioma;
    document.documentElement.lang = LOCAL[idioma];
    document.getElementById("foto").alt = t("foto");
    document.querySelector(".saltar").textContent = t("saltar");
  }

  async function cargar(conFoco) {
    hoja.setAttribute("aria-busy", "true");
    try {
      const r = id ? await fetch(`/api/cotizacion?c=${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } }) : { status: 404 };
      if (r.status === 404 || r.status === 422) { c = null; ponerIdioma(idioma); return solo(t("noT"), t("noP"), botonWhatsapp()); }
      if (!r.ok) throw new Error(String(r.status));
      c = await r.json();
      ponerIdioma(c.idioma);
      pintar(null, conFoco);
    } catch {
      ponerIdioma(idioma);
      solo(t("errorT"), t("errorP"), h("button", { class: "boton", type: "button", onclick: () => cargar() }, t("reintentar")), botonWhatsapp("boton-claro"));
    } finally { hoja.setAttribute("aria-busy", "false"); }
  }

  cargar();
})();
