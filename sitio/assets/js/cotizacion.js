/*
 * Vicente Diablo · cotización del cliente (/cotizacion/?c=id).
 * Lee la cotización, la muestra en el idioma en que se hizo y abre el pago del anticipo en Stripe.
 * Todo dato entra como texto; nunca como HTML.
 */
(() => {
  "use strict";
  const LOCAL = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };

  const TEXTOS = {
    es: {
      saltar: "Saltar al contenido",
      titulo: "Cotización para {nombre}", pacto: "{nombre}, este es el trato", falta: "La fecha todavía no está apartada. Revisa los datos y paga aquí abajo para apartarla.", faltaV: "Las fechas todavía no están apartadas. Revisa los datos y paga aquí abajo para apartarlas todas.",
      cambiar: "Cambiar el día, el lugar o la moneda", vale: "Este precio vale hasta el {fecha}.", cancelar5: "Si cancelas en los primeros cinco días hábiles, se te devuelve todo.", cancelar: "Con más de 30 días de anticipación cambias la fecha o se te devuelve lo pagado, menos gastos ya hechos con terceros; entre 30 y 8 días pierdes el anticipo; con 7 días o menos pagas todo.", cancelarTotal: "Con más de 30 días de anticipación cambias la fecha o se te devuelve lo pagado, menos gastos ya hechos con terceros; con 30 días o menos no se devuelve nada.", primero: "Los plazos se cuentan hasta el primer día.",
      fecha: "Fecha", fechaV: "Fechas", todas: "Ver todas las fechas", lugar: "Lugar", hora: "Hora", incluye: "Incluye",
      total: "Total", hoy: "Pagas hoy", hoyParte: "Pagas hoy, {parte} %", saldo: "Saldo", saldoFecha: "Saldo, a más tardar el {fecha}",
      pagado: "Anticipo pagado", correo: "Tu correo", correoAyuda: "Aquí te llegan el recibo y el enlace para pagar el saldo.", correoAyudaTotal: "Aquí te llega el recibo.", pesos: "Son {monto} si pagas en pesos.",
      factura: "Si necesitas factura (CFDI), pídela antes de pagar.", facturaLista: "Pediste factura y ya tenemos tus datos.", facturaFalta: "Pediste factura. Para hacerla falta {lista}. Mándalo en {dudas}.",
      f_rfc: "tu RFC", f_razon: "la razón social", f_regimen: "el régimen fiscal", f_cp: "el código postal fiscal", f_cfdi: "el uso del CFDI",
      datos: "Tus datos los cuida Vicente García Torres, en Puerto Escondido, Oaxaca, y se usan para tu contratación y tu pago. Para limitar su uso, escribe en {dudas}.",
      acepto: "Acepto las {terminos} y leí el {privacidad}.", terminos: "condiciones de contratación", privacidad: "aviso de privacidad",
      pagar: "Pagar anticipo de {monto}", pagarTotal: "Pagar {monto}", abriendo: "Abriendo el pago…",
      cobra: "Contratas a Vicente García Torres, con domicilio en {domicilio}. Cobra Sistemas Digitales por su encargo y el pago se hace en Stripe.",
      apartadaT: "La fecha está apartada", apartadaTV: "Las fechas están apartadas", apartadaP: "Recibimos el anticipo de {monto}.", pagarSaldo: "Pagar el saldo de {monto}",
      saldoPorCorreo: "El enlace para pagar el saldo te llega por correo.",
      liquidadaT: "Todo está pagado", liquidadaP: "Vicente toca en tu evento el {fecha}.", liquidadaPaso: "Gracias por tener su música en tu evento.",
      pactoCancelado: "Esta presentación se canceló", devolverP: "Te corresponde una devolución de {monto}. Llega a la misma tarjeta o cuenta con la que pagaste.", compensarP: "Además te tocan {monto} porque canceló Vicente.", devueltoP: "Ya se te devolvieron {monto}. Tu banco puede tardar unos días en mostrarlos.", conservaP: "Habías pagado {monto}. Si tienes alguna duda sobre ese dinero, escríbenos.",
      canceladaT: "Esta cotización se canceló", debeP: "Queda por pagar un saldo de {monto}.", canceladaP: "Si todavía quieres que Vicente toque en tu evento, escríbenos y hacemos otra.",
      ocupadaT: "Esa fecha ya no está libre", ocupadaP: "No se te cobró nada. Escríbenos y buscamos otra.", ocupadaTV: "Uno de esos días ya no está libre", ocupadaPV: "No se te cobró nada. Escríbenos y lo cambiamos.", ocupadaAqui: "No se te cobró nada. Elige otro día en la página.", otroDia: "Elegir otro día",
      confirmandoT: "Ya recibimos tu pago", confirmandoP: "Estamos confirmando la fecha. Vuelve a abrir este enlace en unos minutos.",
      conflictoT: "Recibimos tu pago, pero la fecha no quedó apartada", conflictoTV: "Recibimos tu pago, pero las fechas no quedaron apartadas", conflictoP: "Escríbenos para elegir otra fecha o para devolverte lo que pagaste.",
      cerradoT: "El pago en línea está cerrado por ahora", cerradoP: "Escríbenos y te decimos cómo apartar la fecha.",
      caducadaT: "Esta reserva ya no se puede pagar aquí", caducadaP: "Cambió el precio o ya falta poco para la fecha. No se te cobró nada. En la página ves el precio de hoy y los días libres.", precioHoy: "Ver el precio de hoy",
      vencidaT: "Esta cotización ya venció", vencidaP: "Se podía pagar hasta el {fecha}. No se te cobró nada. Escríbenos y hacemos otra.",
      pasadaT: "Esta fecha ya pasó", pasadaP: "Escríbenos si quieres otra.", pasadaAqui: "Elige otro día en la página.",
      noT: "No encontramos esta cotización", noP: "Revisa que el enlace esté completo. Si sigue sin abrir, escríbenos y te lo mandamos de nuevo.",
      errorT: "No se pudo abrir la cotización", errorP: "Puede ser la conexión. La cotización sigue en su lugar.", reintentar: "Intentar de nuevo",
      dudas: "Dudas y aclaraciones", telefono: "Teléfono para aclaraciones {telefono}.",
      eCorreo: "Escribe un correo válido, como nombre@correo.com.", eAcepto: "Marca la casilla para poder pagar.",
      ePago: "No se pudo abrir el pago. No se te cobró nada. Intenta de nuevo o escríbenos.", eRitmo: "Hubo varios intentos seguidos. Espera unos minutos y vuelve a intentar.", eDatos: "Revisa tu correo y vuelve a intentar.",
    },
    en: {
      saltar: "Skip to content",
      titulo: "Quote for {nombre}", pacto: "{nombre}, here’s the deal", falta: "The date isn’t held yet. Check the details and pay below to hold it.", faltaV: "The dates aren’t held yet. Check the details and pay below to hold them all.",
      cambiar: "Change the day, the place or the currency", vale: "This price is good until {fecha}.", cancelar5: "Cancel within the first five business days and you get everything back.", cancelar: "With more than 30 days to go you can move the date or get back what you paid, minus costs already paid to third parties; from 30 to 8 days you lose the deposit; with 7 days or less you pay in full.", cancelarTotal: "With more than 30 days to go you can move the date or get back what you paid, minus costs already paid to third parties; with 30 days or less nothing is refunded.", primero: "The days are counted up to the first date.",
      fecha: "Date", fechaV: "Dates", todas: "See all the dates", lugar: "Place", hora: "Time", incluye: "Includes",
      total: "Total", hoy: "You pay today", hoyParte: "You pay today, {parte}%", saldo: "Balance", saldoFecha: "Balance, due by {fecha}",
      pagado: "Deposit paid", correo: "Your email", correoAyuda: "Your receipt and the link to pay the balance go here.", correoAyudaTotal: "Your receipt goes here.", pesos: "That’s {monto} if you pay in pesos.",
      factura: "If you need a tax invoice, ask before you pay.", facturaLista: "You asked for a tax invoice and we have your details.", facturaFalta: "You asked for a tax invoice. To issue it we still need {lista}. Send it under {dudas}.",
      f_rfc: "your tax ID", f_razon: "the legal name", f_regimen: "the tax regime", f_cp: "the billing postal code", f_cfdi: "the use of the CFDI",
      datos: "Vicente García Torres, in Puerto Escondido, Oaxaca, looks after your details. They are used for your booking and your payment. To limit how they are used, write to us under {dudas}.",
      acepto: "I accept the {terminos} and have read the {privacidad} (both in Spanish).", terminos: "booking terms", privacidad: "privacy notice",
      pagar: "Pay the {monto} deposit", pagarTotal: "Pay {monto}", abriendo: "Opening the payment page…",
      cobra: "You’re booking Vicente García Torres, {domicilio}. Sistemas Digitales collects the payment on his behalf and you pay on Stripe.",
      apartadaT: "The date is yours", apartadaTV: "The dates are yours", apartadaP: "We received your {monto} deposit.", pagarSaldo: "Pay the {monto} balance",
      saldoPorCorreo: "The link to pay the balance will reach you by email.",
      liquidadaT: "Everything is paid", liquidadaP: "Vicente plays for you on {fecha}.", liquidadaPaso: "Thank you for having his music at your event.",
      pactoCancelado: "This performance was canceled", devolverP: "You’re owed a refund of {monto}. It goes back to the card or account you paid with.", compensarP: "You’re also owed {monto} because Vicente canceled.", devueltoP: "{monto} has already been refunded. Your bank may take a few days to show it.", conservaP: "You had paid {monto}. If you have any questions about it, message us.",
      canceladaT: "This quote was canceled", debeP: "There’s still a balance of {monto} to pay.", canceladaP: "If you’d still like Vicente to play at your event, message us and we’ll make a new one.",
      ocupadaT: "That date is no longer free", ocupadaP: "You haven’t been charged. Message us and we’ll look for another one.", ocupadaTV: "One of those days is no longer free", ocupadaPV: "You haven’t been charged. Message us and we’ll change it.", ocupadaAqui: "You haven’t been charged. Pick another day on the site.", otroDia: "Pick another day",
      confirmandoT: "We’ve received your payment", confirmandoP: "We’re confirming the date. Open this link again in a few minutes.",
      conflictoT: "We received your payment, but the date couldn’t be held", conflictoTV: "We received your payment, but the dates couldn’t be held", conflictoP: "Message us to choose another date or to get your money back.",
      cerradoT: "Online payment is closed for now", cerradoP: "Write to us and we’ll tell you how to hold the date.",
      caducadaT: "This booking can no longer be paid here", caducadaP: "The price changed or the date is too close. You haven’t been charged. The site shows today’s price and the free days.", precioHoy: "See today’s price",
      vencidaT: "This quote has expired", vencidaP: "It could be paid until {fecha}. You haven’t been charged. Message us and we’ll make a new one.",
      pasadaT: "This date has passed", pasadaP: "Message us if you’d like another one.", pasadaAqui: "Pick another day on the site.",
      noT: "We couldn’t find this quote", noP: "Check that the link is complete. If it still doesn’t open, message us and we’ll send it again.",
      errorT: "The quote couldn’t be opened", errorP: "It may be your connection. Nothing has been lost.", reintentar: "Try again",
      dudas: "Questions and help", telefono: "Phone for questions and complaints {telefono}.",
      eCorreo: "Enter a valid email, such as name@email.com.", eAcepto: "Check the box to continue to payment.",
      ePago: "The payment page couldn’t be opened. You haven’t been charged. Try again or write to us.", eRitmo: "There were several attempts in a row. Wait a few minutes and try again.", eDatos: "Check your email and try again.",
    },
    nl: {
      saltar: "Naar de inhoud",
      titulo: "Offerte voor {nombre}", pacto: "{nombre}, dit is de afspraak", falta: "De datum ligt nog niet vast. Controleer de gegevens en betaal hieronder om hem vast te leggen.", faltaV: "De data liggen nog niet vast. Controleer de gegevens en betaal hieronder om ze allemaal vast te leggen.",
      cambiar: "De dag, de plaats of de valuta wijzigen", vale: "Deze prijs geldt tot en met {fecha}.", cancelar5: "Annuleer je binnen de eerste vijf werkdagen, dan krijg je alles terug.", cancelar: "Meer dan 30 dagen van tevoren verzet je de datum of krijg je je geld terug, min kosten die al aan derden zijn betaald; van 30 tot 8 dagen ben je de aanbetaling kwijt; bij 7 dagen of minder betaal je alles.", cancelarTotal: "Meer dan 30 dagen van tevoren verzet je de datum of krijg je je geld terug, min kosten die al aan derden zijn betaald; bij 30 dagen of minder krijg je niets terug.", primero: "De termijnen tellen tot de eerste dag.",
      fecha: "Datum", fechaV: "Data", todas: "Alle data bekijken", lugar: "Plaats", hora: "Tijd", incluye: "Inclusief",
      total: "Totaal", hoy: "Je betaalt nu", hoyParte: "Je betaalt nu {parte}%", saldo: "Restbedrag", saldoFecha: "Restbedrag, uiterlijk {fecha}",
      pagado: "Aanbetaling voldaan", correo: "Je e-mailadres", correoAyuda: "Hier ontvang je het betaalbewijs en de link om het restbedrag te betalen.", correoAyudaTotal: "Hier ontvang je het betaalbewijs.", pesos: "Betaal je in peso’s, dan is het {monto}.",
      factura: "Heb je een factuur nodig, vraag erom voor je betaalt.", facturaLista: "Je hebt om een factuur gevraagd en we hebben je gegevens.", facturaFalta: "Je hebt om een factuur gevraagd. Daarvoor hebben we nog {lista} nodig. Stuur het via {dudas}.",
      f_rfc: "je btw-nummer", f_razon: "de bedrijfsnaam", f_regimen: "het belastingregime", f_cp: "de postcode voor de factuur", f_cfdi: "het gebruik van de CFDI",
      datos: "Vicente García Torres, in Puerto Escondido, Oaxaca, beheert je gegevens. Ze worden gebruikt voor je boeking en je betaling. Wil je het gebruik beperken? Schrijf ons via {dudas}.",
      acepto: "Ik ga akkoord met de {terminos} en heb de {privacidad} gelezen (beide in het Spaans).", terminos: "boekingsvoorwaarden", privacidad: "privacyverklaring",
      pagar: "Aanbetaling van {monto} betalen", pagarTotal: "{monto} betalen", abriendo: "Betaalpagina wordt geopend…",
      cobra: "Je boekt Vicente García Torres, {domicilio}. Sistemas Digitales int de betaling namens hem en je betaalt bij Stripe.",
      apartadaT: "De datum is van jou", apartadaTV: "De data zijn van jou", apartadaP: "We hebben je aanbetaling van {monto} ontvangen.", pagarSaldo: "Restbedrag van {monto} betalen",
      saldoPorCorreo: "De link om het restbedrag te betalen krijg je per e-mail.",
      liquidadaT: "Alles is betaald", liquidadaP: "Vicente speelt bij jou op {fecha}.", liquidadaPaso: "Bedankt dat hij bij je mocht spelen.",
      pactoCancelado: "Dit optreden gaat niet door", devolverP: "Je krijgt {monto} terug, op de kaart of rekening waarmee je hebt betaald.", compensarP: "Je krijgt ook nog {monto} omdat Vicente heeft afgezegd.", devueltoP: "{monto} is al terugbetaald. Het kan een paar dagen duren voordat je bank het laat zien.", conservaP: "Je had {monto} betaald. Heb je daar een vraag over, schrijf ons dan.",
      canceladaT: "Deze offerte is geannuleerd", debeP: "Er staat nog een restbedrag van {monto} open.", canceladaP: "Wil je Vicente nog steeds laten spelen? Schrijf ons, dan maken we een nieuwe.",
      ocupadaT: "Deze datum is niet meer vrij", ocupadaP: "Er is niets afgeschreven. Schrijf ons, dan zoeken we een andere.", ocupadaTV: "Een van die dagen is niet meer vrij", ocupadaPV: "Er is niets afgeschreven. Schrijf ons, dan passen we het aan.", ocupadaAqui: "Er is niets afgeschreven. Kies een andere dag op de site.", otroDia: "Een andere dag kiezen",
      confirmandoT: "We hebben je betaling ontvangen", confirmandoP: "We bevestigen de datum. Open deze link over een paar minuten opnieuw.",
      conflictoT: "We hebben je betaling ontvangen, maar de datum kon niet worden vastgelegd", conflictoTV: "We hebben je betaling ontvangen, maar de data konden niet worden vastgelegd", conflictoP: "Schrijf ons om een andere datum te kiezen of je geld terug te krijgen.",
      cerradoT: "Online betalen kan nu even niet", cerradoP: "Schrijf ons, dan vertellen we hoe je de datum vastlegt.",
      caducadaT: "Deze boeking kun je hier niet meer betalen", caducadaP: "De prijs is veranderd of de datum is te dichtbij. Er is niets afgeschreven. Op de site zie je de prijs van vandaag en de vrije dagen.", precioHoy: "De prijs van vandaag bekijken",
      vencidaT: "Deze offerte is verlopen", vencidaP: "Je kon betalen tot en met {fecha}. Er is niets afgeschreven. Schrijf ons, dan maken we een nieuwe.",
      pasadaT: "Deze datum is voorbij", pasadaP: "Schrijf ons als je een andere wilt.", pasadaAqui: "Kies een andere dag op de site.",
      noT: "We kunnen deze offerte niet vinden", noP: "Controleer of de link compleet is. Werkt het nog niet, schrijf ons dan en we sturen hem opnieuw.",
      errorT: "De offerte kon niet worden geopend", errorP: "Misschien ligt het aan je verbinding. Er is niets verloren gegaan.", reintentar: "Opnieuw proberen",
      dudas: "Vragen en hulp", telefono: "Telefoon voor vragen en klachten {telefono}.",
      eCorreo: "Vul een geldig e-mailadres in, zoals naam@email.com.", eAcepto: "Vink het vakje aan om te kunnen betalen.",
      ePago: "De betaalpagina kon niet worden geopend. Er is niets afgeschreven. Probeer het opnieuw of schrijf ons.", eRitmo: "Er waren meerdere pogingen achter elkaar. Wacht een paar minuten en probeer het opnieuw.", eDatos: "Controleer je e-mailadres en probeer het opnieuw.",
    },
    fr: {
      saltar: "Aller au contenu",
      titulo: "Devis pour {nombre}", pacto: "{nombre}, voici le détail", falta: "La date n’est pas encore réservée. Vérifiez les informations et payez ci-dessous pour la réserver.", faltaV: "Les dates ne sont pas encore réservées. Vérifiez les informations et payez ci-dessous pour les réserver toutes.",
      cambiar: "Changer le jour, le lieu ou la devise", vale: "Ce prix est valable jusqu’au {fecha}.", cancelar5: "Si vous annulez dans les cinq premiers jours ouvrés, tout vous est remboursé.", cancelar: "À plus de 30 jours, vous changez la date ou vous êtes remboursé, moins les frais déjà payés à des tiers ; entre 30 et 8 jours, vous perdez l’acompte ; à 7 jours ou moins, vous payez tout.", cancelarTotal: "À plus de 30 jours, vous changez la date ou vous êtes remboursé, moins les frais déjà payés à des tiers ; à 30 jours ou moins, rien n’est remboursé.", primero: "Les délais se comptent jusqu’au premier jour.",
      fecha: "Date", fechaV: "Dates", todas: "Voir toutes les dates", lugar: "Lieu", hora: "Heure", incluye: "Compris",
      total: "Total", hoy: "Vous payez aujourd’hui", hoyParte: "Vous payez aujourd’hui, {parte} %", saldo: "Solde", saldoFecha: "Solde, au plus tard le {fecha}",
      pagado: "Acompte payé", correo: "Votre e-mail", correoAyuda: "Vous y recevrez le reçu et le lien pour payer le solde.", correoAyudaTotal: "Vous y recevrez le reçu.", pesos: "Cela fait {monto} si vous payez en pesos.",
      factura: "S’il vous faut une facture, demandez-la avant de payer.", facturaLista: "Vous avez demandé une facture et nous avons vos informations.", facturaFalta: "Vous avez demandé une facture. Il nous manque encore {lista}. Envoyez-le dans {dudas}.",
      f_rfc: "votre numéro fiscal", f_razon: "la raison sociale", f_regimen: "le régime fiscal", f_cp: "le code postal de facturation", f_cfdi: "l’usage du CFDI",
      datos: "Vos données sont confiées à Vicente García Torres, à Puerto Escondido, Oaxaca, et servent à votre réservation et à votre paiement. Pour en limiter l’usage, écrivez-nous dans {dudas}.",
      acepto: "J’accepte les {terminos} et j’ai lu la {privacidad} (en espagnol).", terminos: "conditions de réservation", privacidad: "politique de confidentialité",
      pagar: "Payer l’acompte de {monto}", pagarTotal: "Payer {monto}", abriendo: "Ouverture de la page de paiement…",
      cobra: "Vous réservez Vicente García Torres, {domicilio}. Sistemas Digitales encaisse le paiement pour son compte et vous payez sur Stripe.",
      apartadaT: "La date est réservée", apartadaTV: "Les dates sont réservées", apartadaP: "Nous avons reçu votre acompte de {monto}.", pagarSaldo: "Payer le solde de {monto}",
      saldoPorCorreo: "Le lien pour payer le solde vous arrivera par e-mail.",
      liquidadaT: "Tout est payé", liquidadaP: "Vicente joue pour vous le {fecha}.", liquidadaPaso: "Merci d’avoir accueilli sa musique.",
      pactoCancelado: "Ce concert est annulé", devolverP: "Vous avez droit à un remboursement de {monto}, sur la carte ou le compte avec lequel vous avez payé.", compensarP: "Vous avez aussi droit à {monto} parce que c’est Vicente qui a annulé.", devueltoP: "{monto} vous ont déjà été remboursés. Votre banque peut mettre quelques jours à l’afficher.", conservaP: "Vous aviez payé {monto}. Si vous avez une question à ce sujet, écrivez-nous.",
      canceladaT: "Ce devis a été annulé", debeP: "Il reste un solde de {monto} à payer.", canceladaP: "Si vous voulez toujours que Vicente joue chez vous, écrivez-nous et nous en ferons un autre.",
      ocupadaT: "Cette date n’est plus libre", ocupadaP: "Rien ne vous a été débité. Écrivez-nous et nous en chercherons une autre.", ocupadaTV: "L’un de ces jours n’est plus libre", ocupadaPV: "Rien ne vous a été débité. Écrivez-nous et nous le changerons.", ocupadaAqui: "Rien ne vous a été débité. Choisissez un autre jour sur le site.", otroDia: "Choisir un autre jour",
      confirmandoT: "Nous avons reçu votre paiement", confirmandoP: "Nous confirmons la date. Rouvrez ce lien dans quelques minutes.",
      conflictoT: "Nous avons reçu votre paiement, mais la date n’a pas pu être réservée", conflictoTV: "Nous avons reçu votre paiement, mais les dates n’ont pas pu être réservées", conflictoP: "Écrivez-nous pour choisir une autre date ou être remboursé.",
      cerradoT: "Le paiement en ligne est fermé pour le moment", cerradoP: "Écrivez-nous et nous vous dirons comment réserver la date.",
      caducadaT: "Cette réservation ne peut plus être payée ici", caducadaP: "Le prix a changé ou la date est trop proche. Rien ne vous a été débité. Le site indique le prix du jour et les jours libres.", precioHoy: "Voir le prix du jour",
      vencidaT: "Ce devis a expiré", vencidaP: "Il pouvait être payé jusqu’au {fecha}. Rien ne vous a été débité. Écrivez-nous et nous en ferons un autre.",
      pasadaT: "Cette date est passée", pasadaP: "Écrivez-nous si vous en voulez une autre.", pasadaAqui: "Choisissez un autre jour sur le site.",
      noT: "Nous ne trouvons pas ce devis", noP: "Vérifiez que le lien est complet. S’il ne s’ouvre toujours pas, écrivez-nous et nous vous le renverrons.",
      errorT: "Le devis n’a pas pu s’ouvrir", errorP: "C’est peut-être la connexion. Rien n’est perdu.", reintentar: "Réessayer",
      dudas: "Questions et aide", telefono: "Téléphone pour toute question ou réclamation {telefono}.",
      eCorreo: "Écrivez un e-mail valide, comme nom@email.com.", eAcepto: "Cochez la case pour pouvoir payer.",
      ePago: "La page de paiement n’a pas pu s’ouvrir. Rien ne vous a été débité. Réessayez ou écrivez-nous.", eRitmo: "Il y a eu plusieurs essais de suite. Attendez quelques minutes et réessayez.", eDatos: "Vérifiez votre e-mail et réessayez.",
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

  const dias = () => c?.fechas || (c ? [c.fecha] : []); // una respuesta guardada de antes trae solo el primero
  const varios = () => dias().length > 1;
  /** El texto de esa clave. Si son varios días y tiene su versión en plural, terminada en V, usa esa. */
  const claveDe = (clave) => (varios() && TEXTOS[idioma][`${clave}V`] ? `${clave}V` : clave);
  const t = (clave, valores = {}) => {
    const s = TEXTOS[idioma][claveDe(clave)].replace(/\{(\w+)\}/g, (_, k) => valores[k] ?? "");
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
  /** Los días dentro de una frase, después de «el». */
  const enFrase = () => (varios() ? c.dicho : fechaLarga(c.fecha));
  const lista = (partes) => { try { return new Intl.ListFormat(LOCAL[idioma]).format(partes); } catch { return partes.join(", "); } };
  const horaTexto = (x) => (/^\d\d:\d\d$/.test(x || "") ? new Intl.DateTimeFormat(idioma === "en" ? "en-US" : LOCAL[idioma], { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2000-01-01T${x}:00Z`)) : x || "");
  const hoyMexico = () => new Date(Date.now() - 216e5).toISOString().slice(0, 10);

  /** Las dudas van por el formulario del sitio, ligadas a esta contratación. */
  const direccion = () => `/contacto/?motivo=2${c ? `&c=${encodeURIComponent(id)}` : ""}`;
  const botonDudas = (clase = "boton") => h("a", { class: clase, href: direccion() }, t("dudas"));
  /* Lo que se reserva en el sitio se vuelve a elegir ahí mismo: el calendario enseña los días libres y el precio de hoy. */
  const AQUI = { ocupada: ["ocupadaAqui", "otroDia"], pasada: ["pasadaAqui", "otroDia"], caducada: ["caducadaP", "precioHoy"] };

  const aviso = (titulo, texto, ...acciones) => h("section", { class: "estado", "aria-live": "polite" }, h("h2", { tabindex: "-1" }, titulo), texto && h("p", {}, texto), acciones);

  /* Pantalla sin cotización que mostrar: no existe o no se pudo leer. */
  function solo(titulo, texto, ...acciones) {
    document.title = `${titulo} · Vicente Diablo`;
    hoja.replaceChildren(h("h1", {}, titulo), h("p", { class: "bajada" }, texto), h("div", { class: "estado" }, acciones));
  }

  function detalle() {
    const fila = (nombre, valor, clase) => valor && h("div", { class: clase }, h("dt", {}, nombre), h("dd", {}, valor));
    // Con muchos días se dice de cuándo a cuándo, y la lista completa queda a un toque.
    const cuando = varios() ? [h("span", {}, c.cuando), dias().length > 4 && h("details", {}, h("summary", {}, t("todas")), h("ul", {}, dias().map((f) => h("li", {}, mayuscula(conDia(f))))))] : mayuscula(conDia(c.fecha));
    return h("dl", { class: "datos" },
      fila(t("fecha"), cuando, "fecha"),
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
    // En México también se dice el total en pesos: es la moneda en que cobra un banco de aquí.
    return [h("dl", { class: "cuenta" }, filas), c.total_mxn > 0 && h("p", { class: "nota pesos" }, t("pesos", { monto: dinero(c.total_mxn, "mxn") }))];
  }

  /* Si pidió factura, se le dice que sus datos ya están o cuáles faltan; si no, que la pida a tiempo. */
  function notaFactura() {
    const falta = c.factura?.falta || [];
    const texto = !c.factura ? [t("factura")] : !falta.length ? [t("facturaLista")]
      : t("facturaFalta", { lista: lista(falta.map((k) => t(`f_${k}`))), dudas: "{dudas}" }).split(/(\{dudas\})/).map((p) => (p === "{dudas}" ? h("a", { href: direccion(), target: "_blank", rel: "noopener" }, t("dudas")) : p));
    return h("p", { class: "nota" }, texto);
  }

  function formulario() {
    const correo = h("input", { id: "correo", name: "correo", type: "email", autocomplete: "email", inputmode: "email", maxlength: "200", required: true, "aria-describedby": "correo-ayuda correo-falla", value: intento?.correo });
    const fallaCorreo = h("p", { class: "falla", id: "correo-falla", hidden: true });
    const acepto = h("input", { id: "acepto", type: "checkbox", required: true, "aria-describedby": "acepto-falla" });
    const fallaAcepto = h("p", { class: "falla", id: "acepto-falla", hidden: true });
    const falla = h("p", { class: "falla", role: "alert", tabindex: "-1", hidden: !intento });
    const avisar = (texto, salida) => { falla.replaceChildren(texto, ...(salida ? [" ", botonDudas(null)] : [])); falla.hidden = false; };
    if (intento) avisar(intento.falla, true);
    const etiqueta = t(c.saldo > 0 ? "pagar" : "pagarTotal", { monto: dinero(c.anticipo, c.moneda) });
    const boton = h("button", { class: "boton-dar", type: "submit" }, etiqueta);
    const enlaces = { terminos: ["/legal/terminos/", t("terminos")], privacidad: ["/legal/privacidad/", t("privacidad")], dudas: [direccion(), t("dudas")] };
    // Los cinco días para arrepentirse no aplican a una cotización para dentro de diez días hábiles; ante la duda, lo dicen las condiciones.
    const conCinco = c.origen === "sitio" || (Date.parse(c.fecha) - Date.now()) / 864e5 > 16;
    const conEnlaces = (texto) => TEXTOS[idioma][claveDe(texto)].split(/(\{\w+\})/).map((p) => {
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
      h("div", { class: "campo" }, h("label", { for: "correo" }, t("correo")), correo, h("p", { class: "ayuda", id: "correo-ayuda" }, t(c.saldo > 0 ? "correoAyuda" : "correoAyudaTotal")), fallaCorreo, notaFactura(), h("p", { class: "nota" }, conEnlaces("datos"))),
      h("div", {}, h("label", { class: "casilla" }, acepto, h("span", {}, conEnlaces("acepto"))), fallaAcepto,
        // Si hoy se paga todo, no hay un anticipo que perder: se pierde lo pagado.
        h("p", { class: "nota" }, [conCinco && t("cancelar5"), t(c.saldo > 0 ? "cancelar" : "cancelarTotal"), varios() && t("primero")].filter(Boolean).join(" "))),
      falla, boton);
  }

  function pintar(forzado, conFoco) {
    // Se paga antes del primer día; ya pagada, pasa cuando pasa el último.
    const cual = c.estado === "pendiente" ? c.fecha : dias()[dias().length - 1], pasada = esFecha(cual) && cual < hoyMexico();
    const estado = forzado || (c.estado === "pendiente" ? (yaPago ? "confirmando" : pasada ? "pasada" : c.ocupada ? "ocupada" : c.abierto ? "pagar" : c.caducada ? (c.origen === "sitio" ? "caducada" : "vencida") : "cerrado") : c.estado);
    const factura = /^\/api\/saldo\?/.test(c.factura_url || "") ? c.factura_url : ""; // lleva a la factura vigente en Stripe
    const porPagar = () => (c.saldo > 0 && factura ? h("a", { class: "boton-dar", href: factura }, t("pagarSaldo", { monto: dinero(c.saldo, c.moneda) })) : null);
    const cobra = h("p", { class: "nota pie" }, [t("cobra", { domicilio: c.domicilio || "Puerto Escondido, Oaxaca, México" }), c.telefono && t("telefono", { telefono: c.telefono })].filter(Boolean).join(" "));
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
        c.factura?.falta.length > 0 && notaFactura(), porPagar(), botonDudas("boton-claro")));
      if (porPagar()) partes.push(cobra);
    } else if (estado === "liquidada") partes.push(detalle(), cuenta(), aviso(t("liquidadaT"), pasada ? t("liquidadaPaso") : t("liquidadaP", { fecha: enFrase() }), c.factura?.falta.length > 0 && notaFactura(), botonDudas("boton-claro")));
    // Se canceló a última hora y el resto todavía se debe.
    else if (estado === "cancelada" && porPagar()) partes.push(detalle(), aviso(t("pactoCancelado"), t("debeP", { monto: dinero(c.saldo, c.moneda) }), porPagar(), botonDudas("boton-claro")), cobra);
    // Ya había pagado: lo que quiere saber es qué pasa con su dinero.
    else if (estado === "cancelada" && (c.pagado > 0 || c.devuelto > 0)) {
      const de = (clave, importe) => importe > 0 && t(clave, { monto: dinero(importe, c.moneda) });
      partes.push(detalle(), aviso(t("pactoCancelado"), [de("devueltoP", c.devuelto), de("devolverP", c.por_devolver), de("compensarP", c.compensar)].filter(Boolean).join(" ") || de("conservaP", c.pagado), botonDudas("boton-claro")));
    } else if (c.origen === "sitio" && AQUI[estado]) {
      const [texto, boton] = AQUI[estado];
      partes.push(detalle(), aviso(t(`${estado}T`), t(texto), h("a", { class: "boton", href: "/#contratar" }, t(boton)), botonDudas("boton-claro")));
    } else partes.push(detalle(), aviso(t(`${estado}T`), t(`${estado}P`, { fecha: fechaLarga(c.vale) }), botonDudas()));
    if (estado === "cerrado") partes.splice(2, 0, cuenta());

    hoja.replaceChildren(...partes.flat().filter(Boolean)); intento = null;
    if (conFoco) { const a = hoja.querySelector(".estado h2, form > .falla:not([hidden])"); a?.focus({ preventScroll: true }); a?.scrollIntoView({ block: "center" }); }
  }

  function ponerIdioma(i) {
    idioma = TEXTOS[i] ? i : idioma;
    document.documentElement.lang = LOCAL[idioma];
    document.querySelector(".saltar").textContent = t("saltar");
  }

  async function cargar(conFoco) {
    hoja.setAttribute("aria-busy", "true");
    try {
      const r = id ? await fetch(`/api/cotizacion?c=${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } }) : { status: 404 };
      if (r.status === 404 || r.status === 422) { c = null; ponerIdioma(idioma); return solo(t("noT"), t("noP"), botonDudas()); }
      if (!r.ok) throw new Error(String(r.status));
      c = await r.json();
      ponerIdioma(c.idioma);
      pintar(null, conFoco);
    } catch {
      ponerIdioma(idioma);
      solo(t("errorT"), t("errorP"), h("button", { class: "boton", type: "button", onclick: (e) => { const b = e.currentTarget; if (b.getAttribute("aria-busy")) return; b.setAttribute("aria-busy", "true"); cargar(); } }, t("reintentar")), botonDudas("boton-claro"));
    } finally { hoja.setAttribute("aria-busy", "false"); }
  }

  cargar();
})();
