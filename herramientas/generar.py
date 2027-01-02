#!/usr/bin/env python3
"""Genera las páginas interiores de sitio/ y copia al HTML los textos en español.

Uso: python3 herramientas/generar.py

1. Lee sitio/assets/js/textos.js y textos-contrataciones.js y pone el texto en español dentro de cada elemento con
   data-t="clave" de las páginas (así el sitio se lee sin JavaScript y los buscadores lo ven).
2. Escribe las páginas interiores (aviso de privacidad, condiciones, propinas, gracias,
   contrataciones, 404) con la cabecera y el pie de index.html.
3. Escribe la portada en cada idioma (/es/, /en/, /nl/, /fr/) y el sitemap. No se editan a mano.
Solo biblioteca estándar. Después: python3 pruebas/verificar.py
"""
import html
import json
import pathlib
import re

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SITIO = RAIZ / "sitio"
DOMINIO = "https://vicente-diablo.pages.dev"
# La versión de las condiciones va igual en CONDICIONES (functions/_pago.js): es la que acepta quien contrata.
VERSION = {"privacidad": "1 de enero de 2027", "terminos": "1 de enero de 2027", "propinas": "1 de enero de 2027"}
MODIFICADO = "2026-12-31"
LOCAL = {"es": "es-MX", "en": "en-US", "nl": "nl-NL", "fr": "fr-FR"}


def textos(lengua):
    bloque = "".join(re.search(rf"\n  {lengua}: \{{(.*?)\n  \}},", (SITIO / "assets/js" / f).read_text(encoding="utf-8"), re.S).group(1)
                     for f in ("textos.js", "textos-contrataciones.js"))
    pares = re.findall(r'"([^"]+)":\s*"((?:[^"\\]|\\.)*)"', bloque)
    valores = {k: json.loads(f'"{v}"') for k, v in pares}
    if lengua == "fr":  # espacio que no se parte antes de ? ! : ; » %, igual que en app.js
        valores = {k: re.sub(r" (?=[?!:;»%])", "\u00a0", v) for k, v in valores.items()}
    return valores


TEXTOS = {lengua: textos(lengua) for lengua in LOCAL}
ES = TEXTOS["es"]


def rellenar(doc, valores=ES):
    """Pone el texto en cada data-t que no tenga marcadores {x}."""
    def poner(m):
        etiqueta, clave, resto, contenido, cierre = m.groups()
        texto = valores.get(clave)
        if texto is None or "{" in texto:
            return m.group(0)
        return f"{etiqueta}{clave}{resto}{html.escape(texto, quote=False)}{cierre}"
    doc = re.sub(r'(<(?:[a-z0-9]+)[^>]*?data-t=")([^"]+)("[^>]*>)([^<]*)(</[a-z0-9]+>)', poner, doc)

    # También los textos que se escuchan: alt y aria-label.
    def atributo(m):
        etiqueta = m.group(0)
        for origen, destino in (("data-t-alt", "alt"), ("data-t-aria", "aria-label")):
            clave = re.search(rf'{origen}="([^"]+)"', etiqueta)
            if clave and clave.group(1) in valores:
                etiqueta = re.sub(rf'(\s{destino}=")[^"]*(")', lambda a: a.group(1) + html.escape(valores[clave.group(1)]) + a.group(2), etiqueta)
        return etiqueta
    return re.sub(r'<[a-z0-9]+[^>]*data-t-(?:alt|aria)="[^>]*>', atributo, doc)


INDEX = (SITIO / "index.html").read_text(encoding="utf-8")
CABECERA = re.search(r"<a class=\"saltar\".*?</header>", INDEX, re.S).group(0)
PIE = re.search(r"<footer class=\"pie\">.*?</footer>", INDEX, re.S).group(0)
VENTANA = re.search(r'<dialog class="video".*?</dialog>', INDEX, re.S).group(0)
# En páginas interiores el menú apunta a la portada.
CABECERA_INT = re.sub(r'href="#(?!contenido)', 'href="/#', CABECERA)


def pagina(ruta, titulo, descripcion, cuerpo, indexar=True, roja=False, clase="", cabeza="", guiones=(), final="", imagen=("og", ES["foto.donar"]), cielo=None):
    """`cielo` es el número del cielo de papel (cielo.js) con el que abre una página que lo lleva, como la portada."""
    robots = "" if indexar else '\n<meta name="robots" content="noindex">'
    canon = f"""
<meta property="og:title" content="{html.escape(titulo)}">
<meta property="og:description" content="{html.escape(descripcion)}">
<meta property="og:url" content="{DOMINIO}{ruta}">
<meta property="og:site_name" content="Vicente Diablo">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_MX">
<meta property="og:image" content="{DOMINIO}/{imagen[0]}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{html.escape(imagen[1])}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="{DOMINIO}{ruta}">""" if indexar else ""
    return f"""<!doctype html>
<html lang="es-MX"{f' data-nivel="{cielo}"' if cielo else ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{html.escape(titulo)}</title>
<meta name="description" content="{html.escape(descripcion)}">{robots}
<meta name="theme-color" content="{"#CC0033" if roja else "#FCE49A" if cielo else "#FFFFFF"}">{canon}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/diablo-titular.woff2" as="font" type="font/woff2" crossorigin>{cabeza}
<link rel="stylesheet" href="/assets/css/base.css">
<link rel="stylesheet" href="/assets/css/sitio.css">
<script src="/assets/js/telon.js"></script>
{"".join(f'<script src="/assets/js/{g}.js" defer></script>' + chr(10) for g in ("textos", *(g for g in guiones if g.startswith("textos")), "datos", "app", *(g for g in guiones if not g.startswith("textos"))))}</head>
<body class="{clase if cielo else "interna" + (" roja" if roja else "") + (f" {clase}" if clase else "")}">
{CABECERA_INT}
<main id="contenido"{"" if clase else ' class="interior"'}>
{cuerpo}
</main>
{PIE}{final}
</body>
</html>
"""


R = "Vicente García Torres"
DOM = "Puerto Escondido, Oaxaca, México"
# Todo se pide y se contesta por la página: no se publica el teléfono personal de Vicente. El de trabajo sale del panel.
OPCIONAL = ' <span class="opcional" data-t="opcional"></span>'
CONTACTO = '<a href="/contacto/">Dudas y aclaraciones</a>'
LLAMAR = '<span data-con-telefono hidden> o llama al <a data-telefono href="tel:"></a></span>'

LEGAL = {
    "privacidad": dict(
        titulo="Aviso de privacidad",
        entrada="Qué datos tuyos recibe este sitio, para qué se usan y cómo pedir que se corrijan o se borren.",
        secciones=[
            ("Quién responde por tus datos", [
                f"{R}, conocido como Vicente Diablo, con domicilio en <span data-domicilio>{DOM}</span>. Para cualquier duda<span data-sin-domicilio>, o si necesitas el domicilio completo</span>, escribe en {CONTACTO}{LLAMAR}. El enlace está también al pie de cada página.",
            ]),
            ("Qué datos se reciben", [
                "<strong>Si pides un precio, preguntas algo o haces una aclaración</strong>, se guarda lo que escribas en el formulario, como tu nombre, tu correo, tu teléfono si lo pones y los datos de tu evento. Si te contestamos por WhatsApp, también se ven tu número y el nombre de tu perfil.",
                "<strong>Si reservas en línea o recibes una cotización</strong>, se guardan tu nombre, tu correo, tu teléfono, la fecha, la hora y el lugar del evento, lo acordado, los pagos y, si pides factura, los datos fiscales que pongas. Tu contratación se abre con una dirección privada; compártela solo con quien quieras que la vea.",
                "<strong>Si mandas una propuesta para un negocio o un festival</strong>, se guarda lo que escribas en el formulario, como el nombre de la empresa, tu nombre y tu puesto, tu correo, tu teléfono, los datos del evento y, si pides factura, los datos fiscales que pongas. La leen Vicente y quien administra el sitio.",
                "<strong>Si dejas una propina</strong>, se guardan el importe, la moneda, la fecha y, si quieres, tu nombre y un mensaje. Los leen Vicente y quien administra el sitio; no se publican. Si las propinas en línea están cerradas y dejas tu correo, solo se usa para mandarte el enlace.",
                "<strong>Al pagar</strong>, los datos de tu tarjeta se escriben en la página de Stripe y este sitio nunca los ve. Stripe nos informa tu nombre, tu correo y el estado del pago.",
                "<strong>Al navegar</strong>, no hay cookies de publicidad ni herramientas que midan tus visitas. Tu navegador recuerda el idioma y la moneda que elijas y, mientras no cierres la pestaña, lo que llevas escrito en un formulario. También se usan datos técnicos, como tu dirección IP, para entregar el sitio y frenar abusos. El sonido de los discos viene de Apple y los videos, de YouTube. Esas empresas reciben tu dirección IP solo si pulsas reproducir.",
                "No necesitamos datos sensibles, por ejemplo de salud o creencias. Por favor, no los incluyas en tus mensajes.",
            ]),
            ("Para qué se usan", [
                "Para responderte, revisar tu propuesta, preparar tu reserva o tu cotización, cobrar, organizar la presentación, recibir tu propina, resolver aclaraciones y devoluciones y cumplir la ley. Todo eso es necesario para lo que tú pides.",
                "No se manda publicidad. Si algún día quisiéramos avisarte de próximas fechas, te pediríamos permiso antes.",
            ]),
            ("Con quién se comparten", [
                "Tres empresas usan los datos solo para que el sitio funcione. Son Sistemas Digitales, que administra el sitio y los cobros; Cloudflare, que aloja el sitio y su base de datos, y Stripe, que procesa los pagos y envía las facturas. Una parte puede guardarse fuera de México.",
                "Con los músicos, los técnicos y el lugar de tu evento se comparte solo lo necesario para organizarlo y, con las autoridades, lo que la ley obligue. Para eso la ley no exige pedirte permiso. Si hiciera falta compartirlos con alguien más, te lo preguntaríamos primero. Tus datos no se venden.",
            ]),
            ("Cuánto tiempo se guardan", [
                "Los de pagos, reservas y cotizaciones, el tiempo que piden las leyes fiscales y mercantiles. Las conversaciones y los mensajes, mientras hagan falta o hasta que pidas borrarlos.",
                "Si empiezas una reserva y no la pagas, tus datos se borran a los 30 días. Lo que mandas por los formularios, como solicitudes de precio, propuestas, dudas y avisos de propina, y las cotizaciones que nadie pagó, se borran a los 12 meses.",
            ]),
            ("Tus derechos", [
                "Puedes ver tus datos, corregirlos, borrarlos, oponerte a que se usen, limitar su uso o retirar un permiso que hayas dado. Es gratis; solo podrían cobrarse copias o envíos.",
                f"Escribe en {CONTACTO} con tu nombre, qué datos son y qué necesitas. Te pediremos un documento que confirme tu identidad o la de quien te represente y, si es una corrección, algo que la respalde.",
                "La respuesta llega en un máximo de 20 días hábiles y, si procede, se cumple en los 15 siguientes. Cada plazo puede ampliarse una vez si el caso lo justifica. Si no te convence, puedes acudir a la Secretaría Anticorrupción y Buen Gobierno.",
            ]),
            ("Si estás en la Unión Europea", [
                "Tus datos se usan para responder lo que pides antes de contratar, para cumplir lo que contratas o pagas, para cumplir la ley, por el interés legítimo de proteger el sitio o con tu permiso. También puedes pedir una copia para llevarla a otro servicio y reclamar ante la autoridad de protección de datos de tu país.",
            ]),
            ("Si este aviso cambia", [
                "La versión nueva se publica aquí con su fecha. Si tus datos se fueran a usar para algo distinto, te avisaríamos antes.",
                "Este aviso sigue la Ley Federal de Protección de Datos Personales en Posesión de los Particulares, publicada el 20 de marzo de 2025.",
            ]),
        ],
        resumen=[
            ("en", "Summary in English", f"Vicente García Torres (Vicente Diablo), in <span data-domicilio>Puerto Escondido, Oaxaca, Mexico</span>, is responsible for your data. We keep what you send when you book, ask for a price, write to us, make a proposal or leave a tip, and we use it only to reply, organize the performance, take the payment and meet our legal duties. Sistemas Digitales (which runs the site and the payments), Cloudflare (hosting) and Stripe (payments) handle it for us, partly outside the European Union. Unpaid bookings are deleted after 30 days, and requests, questions, proposals and unpaid quotes after 12 months. Payment records are kept for as long as tax and commercial law requires. We don’t sell your data, send ads or use tracking cookies. To see, correct, delete or take your data with you, write to us under <a href='/contacto/'>Questions and help</a>. You can also complain to the data protection authority in your country."),
            ("nl", "Samenvatting in het Nederlands", f"Vicente García Torres (Vicente Diablo), in <span data-domicilio>Puerto Escondido, Oaxaca, Mexico</span>, is verantwoordelijk voor je gegevens. We bewaren wat je stuurt als je boekt, een prijs vraagt, ons schrijft, een voorstel doet of een fooi geeft, en gebruiken het alleen om je te antwoorden, het optreden te regelen, de betaling te innen en aan de wet te voldoen. Sistemas Digitales (beheert de site en de betalingen), Cloudflare (hosting) en Stripe (betalingen) verwerken de gegevens voor ons, deels buiten de Europese Unie. Onbetaalde boekingen worden na 30 dagen gewist, aanvragen, vragen, voorstellen en onbetaalde offertes na 12 maanden. Betaalgegevens bewaren we zolang de belasting- en handelswetgeving dat vraagt. We verkopen je gegevens niet, sturen geen reclame en gebruiken geen trackingcookies. Wil je je gegevens inzien, verbeteren, wissen of meenemen, schrijf ons dan via <a href='/contacto/'>Vragen en hulp</a>. Je kunt ook een klacht indienen bij de Autoriteit Persoonsgegevens of de toezichthouder in jouw land."),
            ("fr", "Résumé en français", f"Vicente García Torres (Vicente Diablo), à <span data-domicilio>Puerto Escondido, Oaxaca, Mexique</span>, est responsable de tes données. On garde ce que tu envoies quand tu réserves, demandes un prix, nous écris, fais une proposition ou laisses un pourboire, et on s’en sert seulement pour te répondre, organiser le concert, encaisser le paiement et respecter la loi. Sistemas Digitales (qui gère le site et les paiements), Cloudflare (hébergement) et Stripe (paiements) les traitent pour nous, en partie hors de l’Union européenne. Les réservations non payées sont effacées au bout de 30 jours, les demandes, les questions, les propositions et les devis non payés au bout de 12 mois. Les données de paiement sont conservées le temps qu’exigent les lois fiscales et commerciales. On ne vend pas tes données, on n’envoie pas de publicité et on n’utilise pas de cookies de suivi. Pour voir, corriger, effacer ou récupérer tes données, écris-nous dans <a href='/contacto/'>Questions et aide</a>. Tu peux aussi saisir l’autorité de protection des données de ton pays."),
        ]),
    "terminos": dict(
        titulo="Condiciones de contratación",
        entrada="Cómo apartar una fecha con Vicente, cómo se paga y qué pasa si algo cambia.",
        secciones=[
            ("Quién toca y quién cobra", [
                f"Quien toca es {R}, conocido como Vicente Diablo, con domicilio en <span data-domicilio>{DOM}</span>. Para cualquier duda o queja<span data-sin-domicilio>, o si necesitas el domicilio completo</span>, escribe en {CONTACTO}{LLAMAR}. El enlace está también al pie de cada página.",
                "Quien cobra es Sistemas Digitales, que administra el sitio y los cobros por encargo de Vicente. Verás ese nombre en la página donde pagas. En tu estado de cuenta el cargo aparece como SISDIG VICENTE DIABLO.",
            ]),
            ("Cómo se aparta una fecha", [
                "En la portada eliges la zona, cuántos músicos quieres y el día; ves el precio total y pagas la mitad en ese momento. Si necesitas factura o algo distinto, falta poco para el evento o es en otro país, mandas tus datos en ese mismo formulario y recibes una cotización en línea con todo el detalle.",
                "La fecha queda apartada cuando se confirma el pago del anticipo. Si alguien la aparta mientras pagas, se te devuelve todo.",
                "El precio en línea es para fiestas y reuniones particulares, y vale para la zona, los músicos y las horas que se muestran al elegir. Bares, hoteles, casinos, festivales y marcas piden su cotización en la <a href=\"/contrataciones/\">página de empresas y festivales</a>. Si el lugar que escribes queda en otra zona o el evento es de un negocio, te escribimos para corregirlo; si el nuevo precio no te convence, se te devuelve todo.",
            ]),
            ("Precio y pagos", [
                "El precio que ves antes de pagar es el total, con impuestos. Si reservas en la portada, incluye además el traslado, el hospedaje y las comidas de Vicente y de sus músicos; en una cotización, vale lo que ahí se diga. Antes de pagar se dice también quién pone el sonido. El lugar, la corriente eléctrica y los permisos van por cuenta de quien organiza. Si quieres agregar algo, como más tiempo o músicos, se acuerda antes por escrito; basta con un mensaje en Dudas y aclaraciones y nuestra respuesta. Si contratas como empresa o institución y tu ley te obliga a retener impuestos, dilo antes de pagar y queda escrito en la cotización.",
                "El anticipo es del 50 % al reservar en línea; en una cotización puede ser otro y ahí se dice la cantidad exacta. El saldo se paga con el enlace que te llega por correo, a más tardar 7 días antes del evento o, si ya falta menos, al día siguiente de pagar el anticipo. Te lo recordamos por correo antes de que venza y, si no llega a tiempo, por WhatsApp. Mientras no se pague, Vicente puede no presentarse, y si por eso no se hace el evento cuenta como una cancelación tuya.",
                "El documento que manda Stripe es una solicitud de pago, no un CFDI; si necesitas comprobante fiscal, pídelo antes de pagar. Si tu tarjeta es de un banco mexicano, elige pesos. Si tu evento es en México y eliges pagar en dólares o euros, junto al precio ves también el total en pesos.",
            ]),
            ("Cinco días para arrepentirte", [
                f"Durante los cinco días hábiles siguientes al pago del anticipo puedes cancelar sin costo y sin explicar por qué. Avisa en {CONTACTO} y se te devuelve todo. La excepción son las cotizaciones para eventos que ocurren dentro de los diez días hábiles siguientes a la contratación. Lo que reservas en la portada siempre tiene estos cinco días.",
            ]),
            ("Si cambias de fecha o cancelas", [
                "Mover la fecha no cuesta si avisas con más de 30 días naturales de anticipación y Vicente está disponible. Si pasados los cinco días decides cancelar, lo que pagas depende de cuánto falte para el evento. Si contratas varios días, todos los plazos se cuentan hasta el primero.",
                "<strong>Con más de 30 días</strong>, lo pagado se usa para otra fecha dentro de los seis meses siguientes o, si prefieres, se te devuelve. Solo se descuentan gastos ya hechos con terceros y comprobados.",
                "<strong>Entre 30 y 8 días</strong>, Vicente se queda con el anticipo y ya no debes el resto.",
                "<strong>Con 7 días o menos</strong>, pagas el precio total, aunque el evento no se haga.",
            ]),
            ("Si Vicente no puede tocar", [
                "Si la causa es suya, se te devuelve lo pagado y recibes además lo mismo que tú pagarías por cancelar con esa anticipación, nunca menos del 20 % del precio. Si el servicio fue deficiente, te corresponde una bonificación de al menos el 20 % de lo pagado. En ambos casos puedes reclamar también los daños, y lo que ya recibiste se toma en cuenta.",
                "Si es por algo que nadie puede evitar, como un huracán, o por una enfermedad o un accidente comprobados, nadie paga penas. Se busca otra fecha dentro de los seis meses siguientes o, si prefieres, se te devuelve lo pagado, menos gastos ya hechos con terceros y comprobados. Si ya se tocó más de la mitad del tiempo, la presentación se considera cumplida.",
            ]),
            ("El día del evento", [
                "Quien organiza pone un espacio seguro y protegido de la lluvia, corriente eléctrica adecuada, acceso para el equipo y los permisos del lugar. También pone agua, un espacio con sombra y baño para esperar y dónde estacionarse cerca para descargar. Cubre además los derechos de autor por tocar música en público y lo que el lugar cobre por recibir proveedores de fuera, como hacen algunos hoteles, salvo que se acuerde otra cosa.",
                "Si se empieza tarde por causa de quien organiza, la presentación termina a la hora acordada, salvo que se acuerde pagar tiempo extra.",
                "La música puede detenerse si hay riesgo para las personas o el equipo. Si el riesgo es responsabilidad de quien organiza, el precio se mantiene.",
                "Puedes grabar con tu teléfono para uso personal. Una grabación profesional, una transmisión en vivo o un uso en publicidad se acuerdan antes, por escrito, y se cobran aparte. Nadie puede imitar su voz o su imagen con inteligencia artificial sin su permiso por escrito. Vicente puede publicar partes de su presentación sin mostrar de cerca a tus invitados; si prefieres que no se publique nada, dilo antes.",
            ]),
            ("Si algo no sale bien", [
                f"Escribe en {CONTACTO}{LLAMAR} y se busca una solución. También puedes acudir a la Procuraduría Federal del Consumidor (Profeco) o a los tribunales que te correspondan. Se aplican las leyes mexicanas y, en lo no previsto aquí, el Código Civil para el Estado de Oaxaca. Si tu evento es en otro país, conservas la protección que su ley da a los consumidores.",
                'Tus datos se cuidan como explica el <a href="/legal/privacidad/">aviso de privacidad</a>.',
            ]),
        ],
        resumen=[
            ("en", "Summary in English", "Vicente García Torres (Vicente Diablo) performs. Sistemas Digitales collects the payment on his behalf. You pay half today, and that’s when the date is yours. You pay the rest 7 days before the event, or the day after your deposit if the event is closer than that. If the rest isn’t paid, Vicente may not perform, and it counts as you canceling. You can cancel for free within the first five business days after paying, except on a quote for an event in the next ten business days. After that, with more than 30 days to go you can move the date or get your money back, minus costs already paid to third parties. From 30 to 8 days you lose the deposit. With 7 days or less you owe the full price. If you book several days, every deadline runs to the first one. If Vicente cancels, you get your money back plus what you would have paid for canceling that late, never less than 20% of the price. If something nobody can prevent happens, nobody pays a penalty. You provide a safe place covered from rain, suitable power, the permits and the music licensing fees. The Spanish text is the one that applies."),
            ("nl", "Samenvatting in het Nederlands", "Vicente García Torres (Vicente Diablo) treedt op. Sistemas Digitales int de betaling namens hem. Je betaalt vandaag de helft en dan is de datum van jou. De rest betaal je 7 dagen voor het evenement, of de dag na je aanbetaling als het eerder is. Betaal je de rest niet, dan hoeft Vicente niet te komen en geldt dat als jouw annulering. In de eerste vijf werkdagen na je betaling annuleer je gratis, behalve bij een offerte voor een evenement binnen tien werkdagen. Daarna geldt het volgende. Meer dan 30 dagen van tevoren kies je een andere datum of krijg je je geld terug, min kosten die al aan derden zijn betaald. Van 30 tot 8 dagen ben je de aanbetaling kwijt. Met 7 dagen of minder betaal je de volle prijs. Boek je meerdere dagen, dan tellen alle termijnen tot de eerste dag. Als Vicente afzegt, krijg je je geld terug plus wat jij op dat moment voor annuleren had betaald, nooit minder dan 20% van de prijs. Bij overmacht betaalt niemand een boete. Jij zorgt voor een veilige plek die droog blijft, goede stroom, de vergunningen en de muziekrechten. De Spaanse tekst is bepalend."),
            ("fr", "Résumé en français", "Vicente García Torres (Vicente Diablo) joue. Sistemas Digitales encaisse le paiement pour lui. Tu paies la moitié aujourd’hui et la date est à toi. Tu paies le reste 7 jours avant l’événement, ou le lendemain de l’acompte s’il a lieu plus tôt. Si le reste n’est pas payé, Vicente peut ne pas venir et cela compte comme une annulation de ta part. Tu peux annuler sans frais pendant les cinq premiers jours ouvrés après le paiement, sauf pour un devis dont l’événement a lieu dans les dix jours ouvrés. Ensuite, à plus de 30 jours, tu changes de date ou tu es remboursé, moins les frais déjà payés à des tiers. De 30 à 8 jours, tu perds l’acompte. À 7 jours ou moins, tu dois le prix total. Si tu réserves plusieurs jours, tous les délais se comptent jusqu’au premier. Si c’est Vicente qui annule, tu es remboursé et tu reçois en plus ce que tu aurais payé pour annuler à ce moment-là, jamais moins de 20 % du prix. En cas de force majeure, personne ne paie de pénalité. Tu fournis un lieu sûr et à l’abri de la pluie, une alimentation électrique adaptée, les autorisations et les droits d’auteur. C’est le texte en espagnol qui fait foi."),
        ]),
    "propinas": dict(
        titulo="Condiciones de las propinas",
        entrada="Una propina es una forma de agradecer la música que Vicente ya compartió. Das lo que quieras, una sola vez.",
        secciones=[
            ("Para quién es", [
                f"Es para {R}, conocido como Vicente Diablo, con domicilio en <span data-domicilio>{DOM}</span>. La cobra por su encargo Sistemas Digitales, que administra el sitio y los cobros; verás ese nombre en la página donde pagas. En tu estado de cuenta el cargo aparece como SISDIG VICENTE DIABLO.",
                "Una propina no aparta fechas ni es un donativo deducible de impuestos.",
            ]),
            ("Cuánto y cómo", [
                "Puedes dar entre 60 y 10,000 pesos mexicanos, o entre 3 y 500 dólares estadounidenses o euros. Tú escribes la cantidad; las que aparecen debajo son sugerencias.",
                "Es un solo pago, sin suscripción. Se hace en la página de Stripe y este sitio nunca ve los datos de tu tarjeta. Si tu tarjeta es de un banco mexicano, elige pesos. Si es de otro país, tu banco hace la conversión y puede cobrarte por ella.",
            ]),
            ("Si fue un error", [
                f"Si pagaste dos veces o te equivocaste de cantidad, escribe en {CONTACTO} dentro de los 30 días siguientes con la fecha y el importe. Se te devuelve al mismo medio de pago. No mandes el número de tu tarjeta.",
            ]),
            ("Tus datos", [
                'Se cuidan como explica el <a href="/legal/privacidad/">aviso de privacidad</a>. Dar una propina no te suscribe a nada.',
            ]),
        ]),
}


def legal(clave):
    d = LEGAL[clave]
    secciones = "\n".join(
        f"<section><h2>{t}</h2>" + "".join(f"<p>{p}</p>" for p in ps) + "</section>" for t, ps in d["secciones"]
    )
    resumen = "".join(f'<section lang="{i}"{" id=" + chr(34) + "resumen" + chr(34) if n == 0 else ""}><h2>{t}</h2><p>{p}</p></section>' for n, (i, t, p) in enumerate(d.get("resumen", [])))
    idioma = ('<span data-t="legal.idioma.resumen">Este documento se publica en español. Al final hay un resumen en inglés, neerlandés y francés.</span>' if resumen
              else '<span data-t="legal.idioma">Este documento se publica en español.</span>')
    cuerpo = f"""<article class="legal angosto" lang="es">
<h1>{d['titulo']}</h1>
<p class="entrada">{d['entrada']}</p>
<p class="estado">Versión del {VERSION[clave]}. {idioma}</p>
{secciones}
{resumen}
</article>"""
    ruta = f"/legal/{clave}/"
    destino = SITIO / "legal" / clave / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina(ruta, f"{d['titulo']} · Vicente Diablo", d["entrada"], cuerpo)), encoding="utf-8")


def gracias():
    cuerpo = """<section class="gracias" data-gracias>
<div aria-live="polite">
<h1 id="g-titulo" data-t="gracias.titulo">Gracias</h1>
<p class="entrada" id="g-texto"></p>
</div>
<form id="mensaje" novalidate hidden>
<h2 data-t="gracias.mensaje.t">¿Quieres decirle algo a Vicente?</h2>
<div class="campo"><label for="m-texto" data-t="gracias.mensaje.texto">Tu mensaje</label><textarea id="m-texto" maxlength="280" rows="3" aria-describedby="m-falla m-privado"></textarea></div>
<div class="campo"><label for="m-nombre"><span data-t="gracias.mensaje.nombre">Tu nombre</span> <span class="opcional" data-t="opcional"></span></label><input id="m-nombre" type="text" maxlength="60" autocomplete="given-name"></div>
<p class="falla" id="m-falla" role="alert" hidden></p>
<button class="boton" type="submit" data-t="gracias.mensaje.enviar">Mandar mensaje</button>
<p class="nota" id="m-privado"><span data-t="gracias.mensaje.nota">Solo lo leen él y quien le ayuda con el sitio. No se publica. Si quieres que se borre, pídelo en Dudas y aclaraciones.</span> <a href="/legal/privacidad/" data-t="pie.privacidad">Privacidad</a></p>
</form>
<p class="entrada" id="m-nota" role="status" tabindex="-1" hidden></p>
<p class="acciones"><a class="boton" id="g-escribir" href="/contacto/?motivo=2" data-t="gracias.escribir" hidden>Decirnos qué prefieres</a><a class="boton" id="g-cotizacion" href="/" data-t="gracias.cotizacion" hidden>Ver tu contratación</a><a class="boton-claro" href="/#musica" data-t="gracias.volver">Seguir escuchando</a></p>
</section>
<svg class="figura cara" viewBox="0 0 107 126.5" aria-hidden="true"><use href="/assets/img/papel.svg#cara"/></svg>"""
    destino = SITIO / "gracias" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina("/gracias/", "Gracias · Vicente Diablo", "Confirmación de pago.", cuerpo, indexar=False, roja=True)), encoding="utf-8")


# Régimen fiscal y uso del CFDI, con la clave del SAT (catálogos c_RegimenFiscal y c_UsoCFDI): los que puede tener un negocio que contrata un show.
REGIMENES = ("601 General de Ley Personas Morales", "603 Personas Morales con Fines no Lucrativos", "626 Régimen Simplificado de Confianza",
             "612 Personas Físicas con Actividades Empresariales y Profesionales", "606 Arrendamiento", "620 Sociedades Cooperativas de Producción",
             "621 Incorporación Fiscal", "622 Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras", "623 Opcional para Grupos de Sociedades",
             "624 Coordinados", "625 Plataformas Tecnológicas")
USOS = ("G03 Gastos en general", "G01 Adquisición de mercancías", "S01 Sin efectos fiscales")


def contrataciones():
    """La página para festivales, casinos, bares, empresas, gobiernos y disqueras. Cada dato sale de fuentes públicas (enlazadas aquí y en CHANGELOG.md)."""
    afuera = 'target="_blank" rel="noopener"'
    quienes = ("festival", "casino", "bar", "marca", "gobierno", "disquera")
    todos = " ".join(quienes[:-1])
    spotify = "https://open.spotify.com/artist/228vnYCdTy8uNa6FX5soOM"

    def para(q):
        """Quién ve cada cosa. Sin JavaScript se queda como la ve un festival."""
        return f' data-para="{q}"{"" if "festival" in q.split() else " hidden"}' if q else ""

    def campo(n, control, q="", clase="", opcional=False):
        """Un dato de la solicitud: su nombre, dónde se escribe y qué le falta."""
        falla = f'<p class="falla" id="p-{n}-f" hidden></p>' if f'"p-{n}-f"' in control else ""
        extra = f' <span class="opcional" data-t="sol.opcional"{" hidden" if opcional == "a veces" else ""}></span>' if opcional else ""
        return f'<div class="campo{clase}"{para(q)}><label for="p-{n}"><span id="p-{n}-d" data-t="sol.{n}"></span>{extra}</label>{control}{falla}</div>'

    def escribir(n, largo=0, extra='autocomplete="off"', obligatorio=False, tipo="text", revisa=False, **mas):
        requerido = ' aria-required="true"' if obligatorio else ""
        describe = f' aria-describedby="p-{n}-f"' if obligatorio or revisa else ""
        return campo(n, f'<input id="p-{n}" name="{n}" type="{tipo}"{f" maxlength={chr(34)}{largo}{chr(34)}" if largo else ""} {extra}{requerido}{describe}>', **mas)

    def elegir(n, valores, obligatorio=False, vacio="sol.sin", **mas):
        """Lo que se manda va en español, porque lo lee Vicente; lo que se ve, en el idioma de la página."""
        requerido = f' aria-required="true" aria-describedby="p-{n}-f"' if obligatorio else ""
        opciones = "".join(f'<option value="{html.escape(v)}" data-t="{k}"></option>' for v, k in (("", "sol.elegir" if obligatorio else vacio), *((v, f"sol.{n}.{i}") for i, v in enumerate(valores, 1))))
        return campo(n, f'<select id="p-{n}" name="{n}"{requerido}>{opciones}</select>', **mas)

    def catalogo(n, valores, **mas):
        """Una lista del SAT, con la clave primero. No se traduce: así la busca quien tiene su constancia."""
        opciones = "".join(f'<option lang="es">{v}</option>' for v in valores)
        return campo(n, f'<select id="p-{n}" name="{n}"><option value="" data-t="sol.sin"></option>{opciones}</select>', opcional=True, **mas)

    def casilla(n):
        return f'<label class="casilla campo-ancho" id="p-{n}-c"><input type="checkbox" id="p-{n}" name="{n}"><span data-t="sol.{n}"></span></label>'

    def botones(n, valores, q="", tipo="radio", nombre=""):
        """Pocas opciones y cortas: todas a la vista, un toque."""
        falla, describe = (f'<p class="falla" id="p-{n}-f" hidden></p>', f' aria-describedby="p-{n}-f"') if tipo == "checkbox" else ("", "")
        opciones = "".join(f'<label><input type="{tipo}" name="{nombre or n}" value="{html.escape(v)}"{" checked" if tipo == "radio" and not i else ""}><span{f" data-t={chr(34)}{k}{chr(34)}" if k else ""}>{"" if k else v}</span></label>' for i, (v, k) in enumerate(valores))
        return f'<fieldset class="campo campo-ancho opciones" id="p-{n}"{para(q)}{describe}><legend data-t="sol.{n}"></legend><div class="zonas">{opciones}</div>{falla}</fieldset>'

    def grupo(n, *campos, q=""):
        return f'<fieldset class="grupo"{para(q)}><legend id="g-{n}" data-t="sol.{n}"></legend><div class="datos">\n' + "\n".join(campos) + "\n</div></fieldset>"

    puas = "".join(f'<label><input type="radio" name="para" value="{q}" form="propuesta-forma"{" checked" if q == "festival" else ""}><span class="pua" data-t="pua.{q}"></span></label>' for q in quienes)
    monedas = "".join(f'<option value="{m.upper()}" data-t="sol.moneda.{m}"></option>' for m in ("mxn", "usd", "eur"))
    solicitud = "\n".join((
        grupo("evento",
              campo("quien", f'<select id="p-quien" autocomplete="off">{"".join(f"""<option value="{q}" data-t="sol.quien.{q}"></option>""" for q in quienes)}</select>'),
              escribir("empresa", 80, 'autocomplete="organization"', True).replace('data-t="sol.empresa"', 'data-t="sol.empresa.festival"'),
              elegir("interes", ("Publicar música con él", "Usar una canción", "Grabar una colaboración", "Editar sus canciones", "Otra cosa"), True, q="disquera"),
              escribir("cancion", 100, q="disquera", opcional=True),
              escribir("uso", 120, q="disquera", opcional=True),
              escribir("ciudad", 80, obligatorio=True, q=todos),
              escribir("espacio", 60, q=todos, opcional=True),
              elegir("aforo", ("Hasta 100", "De 101 a 300", "De 301 a 1,000", "De 1,001 a 5,000", "Más de 5,000"), q=todos),
              elegir("entrada", ("Con boleto", "Libre", "Solo con invitación"), q="festival bar marca gobierno")),
        grupo("fechas",
              botones("modo", (("uno", "sol.modo.uno"), ("varios", "sol.modo.varios"), ("semana", "sol.modo.semana"), ("sin", "sol.modo.sin")), q=todos),
              botones("dias", tuple((d, "") for d in ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")), tipo="checkbox", nombre="dia"),
              escribir("desde", obligatorio=True, tipo="date"),
              escribir("hasta", obligatorio=True, tipo="date", opcional="a veces"),
              escribir("cuando", 60, obligatorio=True, opcional="a veces"),
              escribir("hora", tipo="time", revisa=True, q=todos, opcional=True),
              '<p class="nota campo-ancho" id="p-ocupado" role="status" hidden></p>'),
        grupo("show",
              botones("formato", (("Que él proponga", "sol.formato.0"), ("Solo", "sol.formato.1"), ("Dúo", "sol.formato.2"), ("Trío", "sol.formato.3"), ("Banda", "sol.formato.4"))),
              elegir("duracion", ("30 minutos", "45 minutos", "1 hora", "1 hora y media", "2 horas", "3 horas", "Más de 3 horas")),
              elegir("sonido", ("Los ponen ellos", "Ponen una parte", "Que los lleve Vicente")),
              elegir("hospedaje", ("Los cubren ellos", "Cubren una parte", "Que vayan en el precio")),
              elegir("imagen", ("Sin grabar", "Fragmentos en redes", "Todo el show, grabado o en vivo", "En anuncios pagados")),
              elegir("exclusividad", ("Dos semanas", "Un mes", "Tres meses"), vacio="sol.exclusividad.0", q="festival casino"), q=todos),
        grupo("pago",
              elegir("trato", ("Cantidad fija", "Porcentaje de la entrada", "Cantidad fija y porcentaje", "Porcentaje de la venta"), q="festival bar"),
              elegir("plazo", ("Mitad al apartar, resto 7 días antes", "Todo antes", "Mitad antes y mitad ese día", "Mitad antes y mitad después", "A 15 días", "A 30 días", "A 60 días"), q=todos),
              '<p class="nota campo-ancho" id="p-plazo-nota" data-t="sol.plazo.nota" hidden></p>',
              escribir("porciento", 5, 'inputmode="numeric" autocomplete="off"', True, clase=" sola"),
              escribir("boleto", 14, 'inputmode="decimal" autocomplete="off"', revisa=True, opcional=True),
              escribir("presupuesto", 14, 'inputmode="decimal" autocomplete="off"', revisa=True, opcional=True),
              campo("moneda", f'<select id="p-moneda">{monedas}</select>'),
              casilla("orden"),
              casilla("factura"),
              '<div class="datos campo-ancho" id="p-fiscal" hidden>',
              escribir("razon", 120, 'autocomplete="organization"', opcional=True),
              escribir("rfc", 20, 'autocomplete="off" autocapitalize="characters" spellcheck="false"', revisa=True, opcional=True),
              catalogo("regimen", REGIMENES, clase=" campo-ancho"),
              escribir("cp", 10, 'autocomplete="postal-code"', revisa=True, opcional=True),
              catalogo("cfdi", USOS) + "</div>"),
        grupo("contacto",
              escribir("nombre", 80, 'autocomplete="name"', True),
              escribir("puesto", 60, 'autocomplete="organization-title"', opcional=True),
              escribir("correo", 120, 'autocomplete="email" spellcheck="false"', True, "email"),
              escribir("telefono", 30, 'autocomplete="tel"', tipo="tel", revisa=True, opcional=True),
              campo("mas", '<textarea id="p-mas" name="mas" maxlength="600" rows="3"></textarea>', clase=" campo-ancho", opcional=True))))
    donde = "".join(f'<li{f" data-fecha={chr(34)}{f}{chr(34)}" if f else ""}><a href="{u}" {afuera}><b{t}</b><span><span data-t="{p}"></span>{mas}</span></a></li>' for f, u, t, p, mas in (
        ("2027-02-18", "https://musicon.nl/event/latin-night-live-vicente-diablo/", ' data-t="neg.musicon">', "neg.musicon.p", '<u data-t="fechas.enlace"></u>'),
        ("", "https://www.amsterdam-dance-event.nl/en/artists-speakers/vicente-diablo/2922603/", ">Amsterdam Dance Event", "neg.ade.p", ""),
        ("", "https://uepmallorca.app/ajuntament-de-pollenca-i-amp-impulsen-agenda-musical-estiuenca/", ' data-t="neg.pollenca">', "neg.pollenca.p", ""),
        ("", "https://www.fodors.com/world/mexico-and-central-america/mexico/oaxaca/places/puerto-escondido/things-to-do/nightlife", ' data-t="neg.atemoztli">', "neg.cita", "<u>Fodor’s Travel</u>"),
    ))
    discos = "".join(f'<li><img src="/images/disco-{d}.webp" width="640" height="640" alt="" loading="lazy"><b>{t}</b><span>{a}</span></li>' for d, t, a in (
        ("dirt-surf", "Dirt Surf", 2026), ("loco-por-tu-amor", "Loco por tu amor", 2026), ("me-dicen-el-diablo", "Me dicen El Diablo", 2024), ("jazzectro", "Jazzectro", 2022)))
    triangulo = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>'
    cuerpo = f"""<section class="donar" id="portada" aria-labelledby="frase">
<div class="arriba">
<canvas class="cielo" id="cielo" aria-hidden="true"></canvas>
<h1 id="frase"><span data-t="frase.fija"></span> <span class="palabra" id="palabra"><span data-t="frase.festival"></span></span></h1>
<svg class="olas olas-anchas" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
<path class="ola-1" d="M-80 304C120 230 440 222 684 336S980 700 1200 724 1450 660 1680 700V960H-80Z"/>
<path class="ola-2" d="M-80 338C110 262 420 258 664 374S960 738 1180 764 1460 712 1680 740V960H-80Z"/>
<path class="ola-3" d="M-80 368C100 296 400 290 644 408S940 776 1160 802 1470 760 1680 784V960H-80Z"/>
<path class="ola-4" d="M-80 386C96 316 392 310 632 428S930 798 1150 826 1474 788 1680 812V960H-80Z"/>
</svg>
<svg class="olas olas-chicas" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
<path class="ola-1" d="M-40 34C20 6 70 8 120 34S230 60 280 34 380 10 440 32V110H-40Z"/>
<path class="ola-2" d="M-40 48C10 66 60 66 110 46S210 18 270 44 390 64 440 44V110H-40Z"/>
<path class="ola-3" d="M-40 66C20 42 80 44 130 64S240 84 300 62 400 48 440 62V110H-40Z"/>
<path class="ola-4" d="M-40 78C20 56 80 58 130 76S240 94 300 74 400 60 440 74V110H-40Z"/>
</svg>
<div class="escena"><div class="sala"><div class="marco" id="sol" data-foto="festival">
<img srcset="/images/vicente-foro-760.webp 760w, /images/vicente-foro-1200.webp 1200w, /images/vicente-foro.webp 2200w" sizes="(min-width: 60rem) 60vw, 92vw" src="/images/vicente-foro-1200.webp" width="1200" height="800" alt="" data-t-alt="foto.solo" data-de="festival" fetchpriority="high">
<a class="ver" id="ver" href="https://www.youtube.com/watch?v=jdfA8uPL8L0" data-video="jdfA8uPL8L0" {afuera}>{triangulo}<span data-t="neg.videos"></span></a>
<a class="ver" id="oir" href="{spotify}" {afuera} hidden>{triangulo}<span data-t="neg.oir"></span></a>
</div></div></div>
</div>
<div class="eleccion">
<p class="toca" data-t="frase.toca"></p>
<fieldset><legend class="remate" data-t="frase.quien"></legend><svg class="cola" id="cola" aria-hidden="true"><path/></svg><div class="puas">{puas}</div></fieldset>
<a class="boton-dar" id="proponer" href="#propuesta" data-t="frase.boton"></a>
<p class="nota" id="nota" data-t="frase.nota"></p>
</div>
</section>
<section class="tramo"{para(todos)} aria-labelledby="donde-t"><h2 id="donde-t" data-t="neg.donde"></h2><ul id="donde-lista">{donde}</ul></section>
<section class="tramo"{para("disquera")} aria-labelledby="discos-t"><div><h2 id="discos-t" data-t="neg.discos"></h2><p class="enlaces"><a href="{spotify}" {afuera}>Spotify</a> <a href="https://music.apple.com/mx/artist/vicente-diablo/1616558530" {afuera}>Apple Music</a></p></div><ul id="discos-lista">{discos}</ul></section>
<section class="tramo solicitud" id="propuesta" aria-labelledby="sol-t">
<div id="sol-pie"><h2 id="sol-t" data-t="sol.titulo"></h2><ul{para(todos)}><li data-t="sol.paso.1"></li><li data-t="sol.paso.2"></li><li data-t="sol.paso.3"></li></ul><p class="enlaces"{para(todos)}><a href="/#contratar" data-t="sol.fiesta"></a></p></div>
<form id="propuesta-forma" method="dialog" novalidate>
<noscript><p data-t="sol.sinjs"></p></noscript>
{solicitud}
<div class="trampa" aria-hidden="true"><label for="p-sitio">Sitio web</label><input id="p-sitio" name="sitio" type="text" tabindex="-1" autocomplete="off"></div>
<div class="resumen" id="p-resumen" hidden><h3 id="p-resumen-t" data-t="sol.resumen"></h3><dl></dl><p class="nota" id="p-exacto" hidden></p></div>
<p class="falla" id="p-falla" role="alert" hidden></p>
<button class="boton-dar" id="p-enviar" type="submit" data-t="frase.boton"></button>
<p class="nota"><span data-t="sol.nota"></span> <a href="/legal/privacidad/" data-t="pie.privacidad"></a></p>
</form>
<div class="listo" id="p-listo" hidden><h2 tabindex="-1" data-t="sol.listo.t"></h2><p id="p-listo-p"></p><p id="p-listo-sigue"{para(todos)}></p><dl class="resumen" id="p-listo-r"></dl><button class="boton-claro" id="p-otra" type="button" data-t="sol.listo.otra"></button></div>
</section>"""
    destino = SITIO / "contrataciones" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina("/contrataciones/", ES["neg.pestana"], ES["neg.descripcion"], cuerpo, clase="portada negocios", cielo=5,
                                       guiones=("textos-contrataciones", "cielo", "videos", "contrataciones"), final="\n" + VENTANA, imagen=("og-contrataciones", ES["foto.solo"]))), encoding="utf-8")


# Cómo se describe a Vicente en la ficha que leen los buscadores.
FICHA = {
    "es": "Músico mexicano de cumbia, salsa, reggae y canción mexicana",
    "en": "Mexican musician who plays cumbia, salsa, reggae and Mexican songs",
    "nl": "Mexicaanse muzikant met cumbia, salsa, reggae en Mexicaanse liedjes",
    "fr": "Musicien mexicain de cumbia, salsa, reggae et chanson mexicaine",
}
# Lo que se ve al abrir cada portada antes de que cargue el código, o sin él: moneda, signo y cantidades sugeridas.
PRIMERO = {
    "es": ("mxn", "$", ["$100", "$200", "$500", "$1,000"]),
    "en": ("usd", "$", ["$5", "$10", "$20", "$50"]),
    "nl": ("eur", "€", ["€\u00a05", "€\u00a010", "€\u00a020", "€\u00a050"]),
    "fr": ("eur", "€", ["5\u00a0€", "10\u00a0€", "20\u00a0€", "50\u00a0€"]),
}


def portada(lengua):
    """La portada en su propia dirección: así cada idioma sale en los buscadores y se comparte con su tarjeta."""
    v, ruta, doc = TEXTOS[lengua], f"/{lengua}/", INDEX
    cambios = [
        (r'<html lang="[^"]*"', f'<html lang="{LOCAL[lengua]}"'),
        (r"<title>[^<]*</title>", f"<title>{html.escape(v['titulo.portada'], quote=False)}</title>"),
        (r'(<meta name="description" content=")[^"]*', v["descripcion.portada"]),
        (r'(<meta property="og:title" content=")[^"]*', f"{v['donar.titulo']} {v['donar.remate']}"),
        (r'(<meta property="og:description" content=")[^"]*', v["compartir.portada"]),
        (r'(<meta property="og:url" content=")[^"]*', DOMINIO + ruta),
        (r'(<meta property="og:locale" content=")[^"]*', LOCAL[lengua].replace("-", "_")),
        (r'(<meta property="og:image" content=")[^"]*', f"{DOMINIO}/og{'' if lengua == 'es' else '-' + lengua}.jpg"),
        (r'(<meta property="og:image:alt" content=")[^"]*', v["foto.donar"]),
        (r'(<link rel="canonical" href=")[^"]*', DOMINIO + ruta),
    ]
    for patron, valor in cambios:
        grupo = patron.startswith("(")
        doc, n = re.subn(patron, lambda m: m.group(1) + html.escape(valor) if grupo else valor, doc)
        assert n == 1, (lengua, patron, n)
    doc = re.sub(r'(data-idioma="(\w\w)"[^>]*aria-pressed=")\w+', lambda m: m.group(1) + str(m.group(2) == lengua).lower(), doc)
    moneda, signo, montos = PRIMERO[lengua]
    cifra = re.sub(r"\D", "", montos[1])
    for a, b in (
        (">Darle $200 al Diablo<", f">{v['donar.boton'].replace('{monto}', montos[1])}<"),
        (">Dar $200<", f">{v['donar.boton.corto'].replace('{monto}', montos[1])}<"),
        ('id="signo" aria-hidden="true">$<', f'id="signo" aria-hidden="true">{signo}<'),
        ('id="eco" aria-hidden="true">200<', f'id="eco" aria-hidden="true">{cifra}<'),
        ('value="200"', f'value="{cifra}"'),
        (f'"description":"{FICHA["es"]}"', f'"description":"{FICHA[lengua]}"'),
        ('class="monto" id="monto-caja"', f'class="monto{" al-final" if lengua == "fr" else ""}" id="monto-caja"'),
        (">Pesos (MXN)<", f">{v['moneda.mxn']}<"), (">Dólares (USD)<", f">{v['moneda.usd']}<"), (">Euros (EUR)<", f">{v['moneda.eur']}<"),
        *((f">{x}</button>", f">{y}</button>") for x, y in zip(PRIMERO["es"][2], montos)),
    ):
        assert doc.count(a) == 1, (lengua, a)
        doc = doc.replace(a, b)
    doc = doc.replace(f'<option value="{moneda}">', f'<option value="{moneda}" selected>')
    destino = SITIO / lengua / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(doc, v), encoding="utf-8")


def contacto():
    """Dudas, aclaraciones y datos personales: el medio para reclamar que pide la ley, sin publicar teléfonos personales."""
    motivos = "".join(f'<option value="{html.escape(TEXTOS["es"][f"duda.motivo.{i}"])}" data-t="duda.motivo.{i}"></option>' for i in range(1, 7))
    campo = lambda n, control, clave, ancho=False, opcional="": f'<div class="campo{" campo-ancho" if ancho else ""}"><label for="d-{n}"><span data-t="{clave}"></span>{opcional}</label>{control}<p class="falla" id="d-{n}-f" hidden></p></div>'
    cuerpo = f"""<section class="duda" aria-labelledby="duda-titulo">
<h1 id="duda-titulo" data-t="pie.dudas"></h1>
<p class="entrada" data-t="duda.bajada"></p>
<form id="duda" method="dialog" novalidate>
<div class="datos">
{campo("motivo", f'<select id="d-motivo" name="motivo">{motivos}</select>', "duda.motivo", True)}
<p class="nota campo-ancho" id="d-ligada" data-t="duda.contrato" hidden></p>
<p class="nota campo-ancho" id="d-precio"><a href="/#contratar" data-t="duda.precio"></a></p>
{campo("mensaje", '<textarea id="d-mensaje" name="mensaje" rows="5" maxlength="1500" aria-required="true" aria-describedby="d-mensaje-f"></textarea>', "duda.mensaje", True)}
{campo("nombre", '<input id="d-nombre" name="nombre" type="text" maxlength="80" autocomplete="name" aria-required="true" aria-describedby="d-nombre-f">', "contratar.nombre")}
{campo("correo", '<input id="d-correo" name="correo" type="email" maxlength="120" autocomplete="email" spellcheck="false" aria-required="true" aria-describedby="d-correo-f">', "contratar.correo")}
{campo("telefono", '<input id="d-telefono" name="telefono" type="tel" maxlength="30" autocomplete="tel" aria-describedby="d-telefono-f">', "contratar.telefono", True, OPCIONAL)}
<div class="campo campo-ancho trampa" aria-hidden="true"><label for="d-sitio">Sitio web</label><input id="d-sitio" name="sitio" type="text" tabindex="-1" autocomplete="off"></div>
</div>
<p class="falla" id="d-falla" role="alert" hidden></p>
<button class="boton" id="d-enviar" type="submit" data-t="duda.enviar"></button>
<p class="nota"><span data-t="duda.nota"></span> <a href="/legal/privacidad/" data-t="pie.privacidad"></a></p>
</form>
<div class="recibida" id="d-listo" hidden><h2 tabindex="-1" data-t="contratar.listo.t"></h2><p class="entrada" id="d-listo-p"></p><p class="acciones"><a class="boton-claro" href="/" data-t="volver"></a></p></div>
</section>"""
    destino = SITIO / "contacto" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina("/contacto/", f"{TEXTOS['es']['pie.dudas']} · Vicente Diablo", TEXTOS["es"]["duda.bajada"], cuerpo, guiones=("contacto",))), encoding="utf-8")


def sitemap():
    rutas = ["/"] + [f"/{l}/" for l in LOCAL] + ["/contrataciones/", "/contacto/"] + [f"/legal/{c}/" for c in LEGAL]
    urls = "\n".join(f"  <url><loc>{DOMINIO}{r}</loc><lastmod>{MODIFICADO}</lastmod></url>" for r in rutas)
    (SITIO / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n', encoding="utf-8")


def no_encontrada():
    cuerpo = """<section class="gracias">
<h1 data-t="nf.t">Esta página se fue al diablo.</h1>
<p class="entrada" data-t="nf.p"></p>
<p class="acciones"><a class="boton" href="/" data-t="volver">Volver al inicio</a><a class="boton-claro" href="/contacto/" data-t="pie.dudas"></a></p>
</section>
<svg class="figura cara" viewBox="0 0 107 126.5" aria-hidden="true"><use href="/assets/img/papel.svg#cara"/></svg>"""
    (SITIO / "404.html").write_text(rellenar(pagina("/404", "Página no encontrada · Vicente Diablo", "Página no encontrada.", cuerpo, indexar=False, roja=True)), encoding="utf-8")


if __name__ == "__main__":
    (SITIO / "index.html").write_text(rellenar(INDEX), encoding="utf-8")
    for lengua in LOCAL:
        portada(lengua)
    sitemap()
    for c in LEGAL:
        legal(c)
    gracias()
    contrataciones()
    contacto()
    no_encontrada()
    print("Páginas generadas:", ", ".join(["index"] + list(LOCAL) + [f"legal/{c}" for c in LEGAL] + ["gracias", "contrataciones", "contacto", "404"]))
