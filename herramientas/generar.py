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
VERSION = "30 de diciembre de 2026"
MODIFICADO = "2026-12-30"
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
VIDEOS = re.findall(r'<li><a class="video-boton".*?</li>', INDEX, re.S)
# En páginas interiores el menú apunta a la portada.
CABECERA_INT = re.sub(r'href="#(?!contenido)', 'href="/#', CABECERA)


def pagina(ruta, titulo, descripcion, cuerpo, indexar=True, roja=False, clase="", cabeza="", guiones=(), final=""):
    robots = "" if indexar else '\n<meta name="robots" content="noindex">'
    canon = f"""
<meta property="og:title" content="{html.escape(titulo)}">
<meta property="og:description" content="{html.escape(descripcion)}">
<meta property="og:url" content="{DOMINIO}{ruta}">
<meta property="og:site_name" content="Vicente Diablo">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_MX">
<meta property="og:image" content="{DOMINIO}/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Vicente Diablo ríe con su guitarra frente a un sol con cuernos">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="{DOMINIO}{ruta}">""" if indexar else ""
    return f"""<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{html.escape(titulo)}</title>
<meta name="description" content="{html.escape(descripcion)}">{robots}
<meta name="theme-color" content="{"#CC0033" if roja else "#1F0B12" if clase == "escenario" else "#FFFFFF"}">{canon}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/diablo-titular.woff2" as="font" type="font/woff2" crossorigin>{cabeza}
<link rel="stylesheet" href="/assets/css/base.css">
<link rel="stylesheet" href="/assets/css/sitio.css">
<script src="/assets/js/telon.js"></script>
{"".join(f'<script src="/assets/js/{g}.js" defer></script>' + chr(10) for g in ("textos", *(g for g in guiones if g.startswith("textos")), "datos", "app", *(g for g in guiones if not g.startswith("textos"))))}</head>
<body class="interna{" roja" if roja else ""}{f" {clase}" if clase else ""}">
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
                "<strong>Si reservas en línea o recibes una cotización</strong>, se guardan tu nombre, tu correo, tu teléfono, la fecha, la hora y el lugar del evento, lo acordado y los pagos. Tu contratación se abre con una dirección privada; compártela solo con quien quieras que la vea.",
                "<strong>Si mandas una propuesta para un negocio o un festival</strong>, se guarda lo que escribas en el formulario, como el nombre de la empresa, tu nombre y tu puesto, tu correo, tu teléfono y los datos del evento. La leen Vicente y quien administra el sitio.",
                "<strong>Si dejas una propina</strong>, se guardan el importe, la moneda, la fecha y, si quieres, tu nombre y un mensaje. Los leen Vicente y quien administra el sitio; no se publican. Si las propinas en línea están cerradas y dejas tu correo, solo se usa para mandarte el enlace.",
                "<strong>Al pagar</strong>, los datos de tu tarjeta se escriben en la página de Stripe y este sitio nunca los ve. Stripe nos informa tu nombre, tu correo y el estado del pago.",
                "<strong>Al navegar</strong>, no hay cookies de publicidad ni herramientas que midan tus visitas. Tu navegador recuerda el idioma y la moneda que elijas, y se usan datos técnicos, como tu dirección IP, para entregar el sitio y frenar abusos. El sonido de los discos viene de Apple y los videos, de YouTube. Esas empresas reciben tu dirección IP solo si pulsas reproducir.",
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
                "Quien cobra es Sistemas Digitales, que administra el sitio y los cobros por encargo de Vicente. Verás ese nombre junto al botón de pagar. En tu estado de cuenta el cargo aparece como SISDIG VICENTE DIABLO.",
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
                "Mover la fecha no cuesta si avisas con más de 30 días naturales de anticipación y Vicente está disponible. Si pasados los cinco días decides cancelar, lo que pagas depende de cuánto falte para el evento.",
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
            ("en", "Summary in English", "Vicente García Torres (Vicente Diablo) performs. Sistemas Digitales collects the payment on his behalf. You pay half today, and that’s when the date is yours. You pay the rest 7 days before the event, or the day after your deposit if the event is closer than that. If the rest isn’t paid, Vicente may not perform, and it counts as you canceling. You can cancel for free within the first five business days after paying, except on a quote for an event in the next ten business days. After that, with more than 30 days to go you can move the date or get your money back, minus costs already paid to third parties. From 30 to 8 days you lose the deposit. With 7 days or less you owe the full price. If Vicente cancels, you get your money back plus what you would have paid for canceling that late, never less than 20% of the price. If something nobody can prevent happens, nobody pays a penalty. You provide a safe place covered from rain, suitable power, the permits and the music licensing fees. The Spanish text is the one that applies."),
            ("nl", "Samenvatting in het Nederlands", "Vicente García Torres (Vicente Diablo) treedt op. Sistemas Digitales int de betaling namens hem. Je betaalt vandaag de helft en dan is de datum van jou. De rest betaal je 7 dagen voor het evenement, of de dag na je aanbetaling als het eerder is. Betaal je de rest niet, dan hoeft Vicente niet te komen en geldt dat als jouw annulering. In de eerste vijf werkdagen na je betaling annuleer je gratis, behalve bij een offerte voor een evenement binnen tien werkdagen. Daarna geldt het volgende. Meer dan 30 dagen van tevoren kies je een andere datum of krijg je je geld terug, min kosten die al aan derden zijn betaald. Van 30 tot 8 dagen ben je de aanbetaling kwijt. Met 7 dagen of minder betaal je de volle prijs. Als Vicente afzegt, krijg je je geld terug plus wat jij op dat moment voor annuleren had betaald, nooit minder dan 20% van de prijs. Bij overmacht betaalt niemand een boete. Jij zorgt voor een veilige plek die droog blijft, goede stroom, de vergunningen en de muziekrechten. De Spaanse tekst is bepalend."),
            ("fr", "Résumé en français", "Vicente García Torres (Vicente Diablo) joue. Sistemas Digitales encaisse le paiement pour lui. Tu paies la moitié aujourd’hui et la date est à toi. Tu paies le reste 7 jours avant l’événement, ou le lendemain de l’acompte s’il a lieu plus tôt. Si le reste n’est pas payé, Vicente peut ne pas venir et cela compte comme une annulation de ta part. Tu peux annuler sans frais pendant les cinq premiers jours ouvrés après le paiement, sauf pour un devis dont l’événement a lieu dans les dix jours ouvrés. Ensuite, à plus de 30 jours, tu changes de date ou tu es remboursé, moins les frais déjà payés à des tiers. De 30 à 8 jours, tu perds l’acompte. À 7 jours ou moins, tu dois le prix total. Si c’est Vicente qui annule, tu es remboursé et tu reçois en plus ce que tu aurais payé pour annuler à ce moment-là, jamais moins de 20 % du prix. En cas de force majeure, personne ne paie de pénalité. Tu fournis un lieu sûr et à l’abri de la pluie, une alimentation électrique adaptée, les autorisations et les droits d’auteur. C’est le texte en espagnol qui fait foi."),
        ]),
    "propinas": dict(
        titulo="Condiciones de las propinas",
        entrada="Una propina es una forma de agradecer la música que Vicente ya compartió. Das lo que quieras, una sola vez.",
        secciones=[
            ("Para quién es", [
                f"Es para {R}, conocido como Vicente Diablo, con domicilio en <span data-domicilio>{DOM}</span>. La cobra por su encargo Sistemas Digitales, que administra el sitio y los cobros; verás ese nombre junto al botón de pagar. En tu estado de cuenta el cargo aparece como SISDIG VICENTE DIABLO.",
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
<p class="estado">Versión del {VERSION}. {idioma}</p>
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
<div class="campo"><label for="m-nombre" data-t="gracias.mensaje.nombre">Tu nombre (opcional)</label><input id="m-nombre" type="text" maxlength="60" autocomplete="given-name"></div>
<p class="falla" id="m-falla" role="alert" hidden></p>
<button class="boton" type="submit" data-t="gracias.mensaje.enviar">Mandar mensaje</button>
<p class="nota" id="m-privado"><span data-t="gracias.mensaje.nota">Solo lo leen él y quien le ayuda con el sitio. No se publica. Si quieres que se borre, pídelo en Dudas y aclaraciones.</span> <a href="/legal/privacidad/" data-t="pie.privacidad">Privacidad</a></p>
</form>
<p class="entrada" id="m-nota" role="status" tabindex="-1" hidden></p>
<p class="acciones"><a class="boton" id="g-escribir" href="/contacto/?motivo=2" data-t="gracias.escribir" hidden>Decirnos qué prefieres</a><a class="boton" id="g-cotizacion" href="/" data-t="gracias.cotizacion" hidden>Ver tu contratación</a><a class="boton-claro" href="/#musica" data-t="gracias.volver">Seguir escuchando</a></p>
</section>
<img class="figura" src="/images/vicente-fiesta.webp" width="560" height="1148" alt="" data-t-alt="foto.fiesta">"""
    destino = SITIO / "gracias" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina("/gracias/", "Gracias · Vicente Diablo", "Confirmación de pago.", cuerpo, indexar=False, roja=True)), encoding="utf-8")


def contrataciones():
    """La página para festivales, casinos, bares, marcas y disqueras. Cada dato sale de fuentes públicas (enlazadas aquí y en CHANGELOG.md)."""
    afuera = 'target="_blank" rel="noopener"'
    todos = "festival casino bar marca"

    def opciones(grupo, claves):
        """Lo que se manda va en español, porque lo lee Vicente; lo que se ve, en el idioma de la página."""
        return f'<option value="" data-t="prop.{"interes.0" if grupo == "interes" else "sinelegir"}"></option>' + "".join(
            f'<option value="{html.escape(ES[f"prop.{k}"])}" data-t="prop.{k}"></option>' for k in claves)

    def campo(n, control, quienes="", falla=False, ancho=False, texto=""):
        para = f' data-para="{quienes}"' if quienes else ""
        aviso = f'<p class="falla" id="p-{n}-f" hidden></p>' if falla else ""
        return f'<div class="campo{" campo-ancho" if ancho else ""}"{para}><label for="p-{n}" data-t="{texto or f"prop.{n}"}"></label>{control}{aviso}</div>'

    def escribir(n, largo, extra="", obligatorio=False, tipo="text", **mas):
        describe = " ".join([f"p-{n}-f"] * bool(mas.get("falla")) + [f"p-{n}-a"] * bool(mas.get("ejemplo")))
        control = f'<input id="p-{n}" name="{n}" type="{tipo}" maxlength="{largo}"{f" {extra}" if extra else ""}{" aria-required=" + chr(34) + "true" + chr(34) if obligatorio else ""}{f" aria-describedby={chr(34)}{describe}{chr(34)}" if describe else ""}>'
        if mas.pop("ejemplo", False):
            control += f'<p class="ayuda" id="p-{n}-a"></p>'
        return campo(n, control, **mas)

    def lista(n, grupo, claves, quienes, texto="", obligatorio=False, falla=False, ancho=False):
        requerido = ' aria-required="true"' if obligatorio else ""
        describe = f' aria-describedby="p-{n}-f"' if falla else ""
        return campo(n, f'<select id="p-{n}" name="{n}"{requerido}{describe}>{opciones(grupo, claves)}</select>', quienes, falla, ancho, texto)

    donde = "".join(f'<li{f" data-fecha={chr(34)}{f}{chr(34)}" if f else ""}><a href="{u}" {afuera}><b{t}</b><span data-t="{p}"></span></a></li>' for f, u, t, p in (
        ("2027-02-18", "https://musicon.nl/event/latin-night-live-vicente-diablo/", ' data-t="neg.musicon">', "neg.musicon.p"),
        ("", "https://www.amsterdam-dance-event.nl/en/artists-speakers/vicente-diablo/2922603/", ">Amsterdam Dance Event", "neg.ade.p"),
        ("", "https://uepmallorca.app/ajuntament-de-pollenca-i-amp-impulsen-agenda-musical-estiuenca/", ' data-t="neg.pollenca">', "neg.pollenca.p"),
    ))
    quienes = "".join(f'<label><input type="radio" name="para" value="{k}"{" checked" if k == "festival" else ""}><span data-t="prop.{k}"></span></label>' for k in ("festival", "casino", "bar", "marca", "disquera"))
    cuerpo = f"""<section class="foro" aria-labelledby="foro-titulo">
<div class="foro-foto"><img srcset="/images/vicente-escenario-720.webp 720w, /images/vicente-escenario.webp 1200w" sizes="(min-width: 60rem) 58vw, 100vw" src="/images/vicente-escenario.webp" width="1200" height="1200" alt="" data-t-alt="foto.solo" fetchpriority="high">
<svg class="corte corte-ancho" viewBox="0 0 100 900" preserveAspectRatio="none" aria-hidden="true"><path fill="#F9D45F" d="M0 0H74C40 120 96 230 70 360S30 560 62 690 84 830 60 900H0Z"/><path fill="#CC0033" d="M0 0H60C28 126 82 236 56 366S18 566 48 694 70 834 46 900H0Z"/><path fill="#1F0B12" d="M0 0H36C8 132 60 240 34 372S0 572 26 700 48 838 24 900H0Z"/></svg>
<svg class="corte corte-chico" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#F9D45F" d="M0 40C60 8 110 12 160 36S270 62 320 38 380 22 400 30V101H0Z"/><path fill="#CC0033" d="M0 56C60 26 110 30 160 52S270 78 320 54 380 38 400 46V101H0Z"/><path fill="#1F0B12" d="M0 76C60 48 110 52 160 72S270 96 320 74 380 58 400 66V101H0Z"/></svg></div>
<div class="foro-texto"><h1 id="foro-titulo" data-t="neg.titulo"></h1>
<p class="entrada" data-t="neg.bajada"></p>
<p class="acciones"><a class="boton-dar" href="#propuesta" data-t="neg.proponer"></a><a class="boton-claro" href="#verlo" data-t="neg.verlo"></a></p></div>
</section>
<section class="tramo" id="verlo" aria-labelledby="verlo-t"><h2 id="verlo-t" data-t="neg.videos"></h2>
<ul class="par videos">{VIDEOS[0]}{VIDEOS[1]}</ul><p class="nota" data-t="musica.youtube"></p></section>
<section class="tramo donde" aria-labelledby="donde-t"><div><h2 id="donde-t" data-t="neg.donde"></h2>
<figure class="cita"><blockquote data-t="neg.cita"></blockquote><figcaption><a href="https://www.fodors.com/world/mexico-and-central-america/mexico/oaxaca/places/puerto-escondido/things-to-do/nightlife" {afuera}>Fodor’s Travel</a>, <span data-t="neg.cita.de"></span></figcaption></figure></div>
<ul id="donde-lista">{donde}</ul></section>
<section class="tramo par" aria-labelledby="formato-t">
<div class="mitad"><img src="/images/formato-banda.webp" width="800" height="524" alt="" loading="lazy"><h2 id="formato-t" data-t="neg.formato"></h2><p data-t="neg.formato.p"></p><p data-t="neg.formato.p2"></p></div>
<div class="mitad"><div class="portadas"><img src="/images/disco-jazzectro.webp" width="640" height="640" alt="" loading="lazy"><img src="/images/disco-loco-por-tu-amor.webp" width="640" height="640" alt="" loading="lazy"></div><h2 data-t="neg.discos"></h2><p data-t="neg.discos.p"></p>
<p class="enlaces"><a href="https://open.spotify.com/artist/228vnYCdTy8uNa6FX5soOM" {afuera}>Spotify</a> <a href="https://music.apple.com/mx/artist/vicente-diablo/1616558530" {afuera}>Apple Music</a> <a href="#propuesta" data-elige="disquera" data-t="neg.discos.boton"></a></p></div>
</section>
<section class="propuesta" id="propuesta" aria-labelledby="propuesta-t">
<div class="pacto"><h2 id="propuesta-t" data-t="prop.titulo"></h2><p data-t="prop.bajada"></p>
<p class="enlaces"><a href="/#contratar" data-t="prop.fiesta"></a> <a href="/contacto/" data-t="pie.dudas"></a></p></div>
<div class="hoja">
<form id="propuesta-forma" method="dialog" novalidate>
<fieldset class="paso"><legend data-t="prop.para"></legend><div class="zonas">{quienes}</div><p class="nota" id="p-ayuda" role="status"></p></fieldset>
<div class="datos">
{lista("interes", "interes", [f"interes.{i}" for i in range(1, 6)], "disquera", obligatorio=True, falla=True, ancho=True)}
{escribir("empresa", 80, 'autocomplete="organization"', True, falla=True, texto="prop.empresa.festival")}
{escribir("ciudad", 80, 'autocomplete="off"', True, falla=True, quienes=todos)}
{escribir("cuando", 100, 'autocomplete="off"', True, falla=True, ejemplo=True, ancho=True)}
{escribir("nombre", 80, 'autocomplete="name"', True, falla=True)}
{escribir("correo", 120, 'autocomplete="email" spellcheck="false"', True, "email", falla=True)}
{escribir("telefono", 30, 'autocomplete="tel"', tipo="tel", falla=True, ancho=True)}
<div class="campo campo-ancho trampa" aria-hidden="true"><label for="p-sitio">Sitio web</label><input id="p-sitio" name="sitio" type="text" tabindex="-1" autocomplete="off"></div>
</div>
<details class="mas"><summary data-t="prop.mas.t"></summary><div class="datos">
{lista("formato", "formato", ["formato.solo", "formato.duo", "formato.trio", "formato.banda", "formato.el"], todos)}
{lista("duracion", "duracion", [f"duracion.{i}" for i in range(1, 5)], todos)}
{lista("aforo", "aforo", [f"aforo.{i}" for i in range(1, 5)], "festival bar marca")}
{escribir("espacio", 60, 'autocomplete="off"', quienes="casino")}
{lista("sonido", "sonido", ["si", "parte", "no"], todos)}
{lista("hospedaje", "hospedaje", ["si", "parte", "no"], "festival casino")}
{lista("trato", "trato", [f"trato.{i}" for i in range(1, 5)], "bar")}
{escribir("cancion", 100, 'autocomplete="off"', quienes="disquera")}
{escribir("uso", 120, 'autocomplete="off"', ejemplo=True, quienes="marca disquera")}
{escribir("presupuesto", 60, 'autocomplete="off"')}
<div class="campo campo-ancho"><label for="p-mas" data-t="prop.mas"></label><textarea id="p-mas" name="mas" maxlength="600" rows="3"></textarea></div>
<label class="casilla campo-ancho" data-para="{todos}"><input type="checkbox" id="p-factura" name="factura"><span data-t="prop.factura"></span></label>
</div></details>
<p class="falla" id="p-falla" role="alert" hidden></p>
<button class="boton-dar" id="p-enviar" type="submit" data-t="prop.enviar"></button>
<p class="nota" id="p-nota"><span data-t="prop.nota"></span> <a href="/legal/privacidad/" data-t="pie.privacidad"></a></p>
</form>
<div class="listo" id="p-listo" hidden><h3 tabindex="-1" data-t="prop.listo.t"></h3><p data-t="prop.listo.p"></p><p class="acciones"><button class="boton-claro" id="p-otra" type="button" data-t="prop.listo.otra"></button></p></div>
</div></section>"""
    destino = SITIO / "contrataciones" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    foto = '\n<link rel="preload" as="image" imagesrcset="/images/vicente-escenario-720.webp 720w, /images/vicente-escenario.webp 1200w" imagesizes="(min-width: 60rem) 58vw, 100vw" fetchpriority="high">'
    destino.write_text(rellenar(pagina("/contrataciones/", ES["neg.pestana"], ES["neg.descripcion"], cuerpo, clase="escenario", cabeza=foto,
                                       guiones=("textos-contrataciones", "videos", "contrataciones"), final="\n" + VENTANA)), encoding="utf-8")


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
    campo = lambda n, control, clave, ancho=False: f'<div class="campo{" campo-ancho" if ancho else ""}"><label for="d-{n}" data-t="{clave}"></label>{control}<p class="falla" id="d-{n}-f" hidden></p></div>'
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
{campo("telefono", '<input id="d-telefono" name="telefono" type="tel" maxlength="30" autocomplete="tel" aria-describedby="d-telefono-f">', "contratar.telefono.pide", True)}
<div class="campo campo-ancho trampa" aria-hidden="true"><label for="d-sitio">Sitio web</label><input id="d-sitio" name="sitio" type="text" tabindex="-1" autocomplete="off"></div>
</div>
<p class="falla" id="d-falla" role="alert" hidden></p>
<button class="boton" id="d-enviar" type="submit" data-t="duda.enviar"></button>
<p class="nota"><span data-t="duda.nota"></span> <a href="/legal/privacidad/" data-t="pie.privacidad"></a></p>
</form>
<div class="recibida" id="d-listo" hidden><h2 tabindex="-1" data-t="contratar.listo.t"></h2><p class="entrada" data-t="contratar.listo.p"></p><p class="acciones"><a class="boton-claro" href="/" data-t="volver"></a></p></div>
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
