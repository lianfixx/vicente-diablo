#!/usr/bin/env python3
"""Genera las páginas interiores de sitio/ y copia al HTML los textos en español.

Uso: python3 herramientas/generar.py

1. Lee sitio/assets/js/textos.js y pone el texto en español dentro de cada elemento con
   data-t="clave" de las páginas (así el sitio se lee sin JavaScript y los buscadores lo ven).
2. Escribe las páginas interiores (aviso de privacidad, condiciones, propinas, gracias, prensa,
   404) con la cabecera y el pie de index.html.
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
VERSION = "25 de diciembre de 2026"
MODIFICADO = "2026-12-25"
LOCAL = {"es": "es-MX", "en": "en-US", "nl": "nl-NL", "fr": "fr-FR"}


def textos(lengua):
    fuente = (SITIO / "assets/js/textos.js").read_text(encoding="utf-8")
    bloque = re.search(rf"\n  {lengua}: \{{(.*?)\n  \}},", fuente, re.S).group(1)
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
REDES = re.search(r'<div class="redes">.*?</div>', INDEX, re.S).group(0)
# En páginas interiores el menú apunta a la portada.
CABECERA_INT = re.sub(r'href="#(?!contenido)', 'href="/#', CABECERA)


def pagina(ruta, titulo, descripcion, cuerpo, indexar=True, roja=False):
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
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(titulo)}</title>
<meta name="description" content="{html.escape(descripcion)}">{robots}
<meta name="theme-color" content="{"#CC0033" if roja else "#FFFFFF"}">{canon}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/diablo-titular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/base.css">
<link rel="stylesheet" href="/assets/css/sitio.css">
<script src="/assets/js/textos.js" defer></script>
<script src="/assets/js/datos.js" defer></script>
<script src="/assets/js/app.js" defer></script>
</head>
<body class="interna{" roja" if roja else ""}">
{CABECERA_INT}
<main id="contenido" class="interior">
{cuerpo}
</main>
{PIE}
</body>
</html>
"""


R = "Vicente García Torres"
DOM = "Puerto Escondido, Oaxaca, México"
CONTACTO = '<a href="https://wa.me/529541257547">+52&nbsp;954&nbsp;125&nbsp;7547</a>'

LEGAL = {
    "privacidad": dict(
        titulo="Aviso de privacidad",
        entrada="Qué datos tuyos recibe este sitio, para qué se usan y cómo pedir que se corrijan o se borren.",
        secciones=[
            ("Quién responde por tus datos", [
                f"{R}, conocido como Vicente Diablo, con domicilio en {DOM}. Para cualquier duda, o si necesitas el domicilio completo, escribe por WhatsApp al {CONTACTO} (el enlace está también al pie de esta página).",
            ]),
            ("Qué datos se reciben", [
                "<strong>Si escribes por WhatsApp:</strong> tu número, el nombre de tu perfil y lo que cuentes de tu evento. El sitio solo prepara el mensaje; se manda cuando tú lo envías.",
                "<strong>Si reservas en línea o recibes una cotización:</strong> tu nombre, tu correo, tu teléfono, la fecha, la hora y el lugar del evento, lo acordado y los pagos. Tu contratación se abre con una dirección privada; compártela solo con quien quieras que la vea.",
                "<strong>Si dejas una propina:</strong> el importe, la moneda, la fecha y, si quieres, tu nombre y un mensaje. Los leen Vicente y quien administra el sitio; no se publican.",
                "<strong>Al pagar:</strong> los datos de tu tarjeta se escriben en la página de Stripe y este sitio nunca los ve. Stripe nos informa tu nombre, tu correo y el estado del pago.",
                "<strong>Al navegar:</strong> no hay cookies de publicidad ni herramientas que midan tus visitas. Tu navegador recuerda el idioma y la moneda que elijas, y se usan datos técnicos, como tu dirección IP, para entregar el sitio y frenar abusos. El sonido de los discos viene de Apple y los videos, de YouTube: esas empresas reciben tu dirección IP solo si pulsas reproducir.",
                "No necesitamos datos sensibles, por ejemplo de salud o creencias. Por favor, no los incluyas en tus mensajes.",
            ]),
            ("Para qué se usan", [
                "Para responderte, preparar tu reserva o tu cotización, cobrar, organizar la presentación, recibir tu propina, resolver aclaraciones y devoluciones y cumplir la ley. Todo eso es necesario para lo que tú pides.",
                "No se manda publicidad. Si algún día quisiéramos avisarte de próximas fechas, te pediríamos permiso antes.",
            ]),
            ("Con quién se comparten", [
                "Tres empresas usan los datos solo para que el sitio funcione: Sistemas Digitales, que administra el sitio y los cobros; Cloudflare, que aloja el sitio y su base de datos, y Stripe, que procesa los pagos y envía las facturas. Una parte puede guardarse fuera de México.",
                "Con los músicos, los técnicos y el lugar de tu evento se comparte solo lo necesario para organizarlo y, con las autoridades, lo que la ley obligue. Para eso la ley no exige pedirte permiso. Si hiciera falta compartirlos con alguien más, te lo preguntaríamos primero. Tus datos no se venden.",
            ]),
            ("Cuánto tiempo se guardan", [
                "Los de pagos, reservas y cotizaciones, el tiempo que piden las leyes fiscales y mercantiles. Las conversaciones y los mensajes, mientras hagan falta o hasta que pidas borrarlos.",
                "Si empiezas una reserva y no la pagas, tus datos se borran a los 30 días.",
            ]),
            ("Tus derechos", [
                "Puedes ver tus datos, corregirlos, borrarlos, oponerte a que se usen, limitar su uso o retirar un permiso que hayas dado. Es gratis; solo podrían cobrarse copias o envíos.",
                "Escribe por WhatsApp con tu nombre, qué datos son y qué necesitas. Te pediremos un documento que confirme tu identidad o la de quien te represente y, si es una corrección, algo que la respalde.",
                "La respuesta llega en un máximo de 20 días hábiles y, si procede, se cumple en los 15 siguientes. Cada plazo puede ampliarse una vez si el caso lo justifica. Si no te convence, puedes acudir a la Secretaría Anticorrupción y Buen Gobierno.",
            ]),
            ("Si estás en la Unión Europea", [
                "Tus datos se usan para cumplir lo que contratas o pagas, para cumplir la ley, por el interés legítimo de proteger el sitio o con tu permiso. También puedes pedir una copia para llevarla a otro servicio y reclamar ante la autoridad de protección de datos de tu país.",
            ]),
            ("Si este aviso cambia", [
                "La versión nueva se publica aquí con su fecha. Si tus datos se fueran a usar para algo distinto, te avisaríamos antes.",
                "Este aviso sigue la Ley Federal de Protección de Datos Personales en Posesión de los Particulares, publicada el 20 de marzo de 2025.",
            ]),
        ]),
    "terminos": dict(
        titulo="Condiciones de contratación",
        entrada="Cómo apartar una fecha con Vicente, cómo se paga y qué pasa si algo cambia.",
        secciones=[
            ("Quién toca y quién cobra", [
                f"Quien toca es {R}, conocido como Vicente Diablo, con domicilio en {DOM}. Para cualquier duda o queja, o si necesitas el domicilio completo, escribe por WhatsApp al {CONTACTO} (el enlace está también al pie de esta página).",
                "Quien cobra es Sistemas Digitales, que administra el sitio y los cobros por encargo de Vicente. Verás ese nombre junto al botón de pagar y, a veces abreviado, en tu estado de cuenta.",
            ]),
            ("Cómo se aparta una fecha", [
                "En la portada eliges la zona, cuántos músicos quieres y el día; ves el precio total y pagas la mitad en ese momento. Si prefieres hablarlo, falta poco para el evento o es en otro país, se acuerda por WhatsApp y recibes una cotización en línea con todo el detalle.",
                "La fecha queda apartada cuando se confirma el pago del anticipo. Si alguien la aparta mientras pagas, se te devuelve todo.",
                "El precio en línea vale para la zona, los músicos y las horas que se muestran al elegir. Si el lugar que escribes queda en otra zona, te escribimos para corregirlo; si el nuevo precio no te convence, se te devuelve todo.",
            ]),
            ("Precio y pagos", [
                "El precio que ves antes de pagar es el total, con impuestos. Si reservas en la portada, incluye además el traslado, el hospedaje y las comidas de Vicente y de sus músicos; en una cotización, vale lo que ahí se diga. El lugar, la corriente eléctrica y los permisos van por cuenta de quien organiza. Si quieres agregar algo, como más tiempo o músicos, se acuerda antes por escrito; un mensaje de WhatsApp basta. Si contratas como empresa o institución y tu ley te obliga a retener impuestos, dilo antes de pagar y queda escrito en la cotización.",
                "El anticipo es del 50 % al reservar en línea; en una cotización puede ser otro y ahí se dice la cantidad exacta. El saldo te llega por correo como factura de Stripe y vence 7 días antes del evento o, si ya falta menos, al día siguiente de pagar el anticipo.",
                "La factura de Stripe es una solicitud de pago, no un CFDI; si necesitas comprobante fiscal, pídelo antes de pagar. Si tu tarjeta es de un banco mexicano, elige pesos.",
            ]),
            ("Cinco días para arrepentirte", [
                "Durante los cinco días hábiles siguientes al pago del anticipo puedes cancelar sin costo y sin explicar por qué. Avisa por WhatsApp y se te devuelve todo. La excepción son las cotizaciones para eventos que ocurren dentro de los diez días hábiles siguientes a la contratación. Lo que reservas en la portada siempre tiene estos cinco días.",
            ]),
            ("Si cambias de fecha o cancelas", [
                "Mover la fecha no cuesta si avisas con más de 30 días naturales de anticipación y Vicente está disponible. Si pasados los cinco días decides cancelar, cuenta cuánto falta para el evento:",
                "<strong>Más de 30 días:</strong> lo pagado se usa para otra fecha dentro de los seis meses siguientes o, si prefieres, se te devuelve. Solo se descuentan gastos ya hechos con terceros y comprobados.",
                "<strong>Entre 30 y 8 días:</strong> Vicente se queda con el anticipo y ya no debes el resto.",
                "<strong>7 días o menos:</strong> pagas el precio total, aunque el evento no se haga.",
            ]),
            ("Si Vicente no puede tocar", [
                "Si la causa es suya, se te devuelve lo pagado y recibes además lo mismo que tú pagarías por cancelar con esa anticipación, nunca menos del 20 % del precio. Si el servicio fue deficiente, te corresponde una bonificación de al menos el 20 % de lo pagado. En ambos casos puedes reclamar también los daños.",
                "Si es por algo que nadie puede evitar, como un huracán, nadie paga penas: se busca otra fecha dentro de los seis meses siguientes o, si prefieres, se te devuelve lo pagado, menos gastos ya hechos con terceros y comprobados. Si ya se tocó más de la mitad del tiempo, la presentación se considera cumplida.",
            ]),
            ("El día del evento", [
                "Quien organiza pone un espacio seguro y protegido de la lluvia, corriente eléctrica adecuada, acceso para el equipo y los permisos del lugar. También cubre los derechos de autor por tocar música en público y lo que el lugar cobre por recibir proveedores de fuera, como hacen algunos hoteles, salvo que se acuerde otra cosa.",
                "La música puede detenerse si hay riesgo para las personas o el equipo. Si el riesgo es responsabilidad de quien organiza, el precio se mantiene.",
                "Puedes grabar para uso personal. Para una grabación profesional o un uso comercial, pide permiso a Vicente por escrito.",
            ]),
            ("Si algo no sale bien", [
                "Escribe por WhatsApp y se busca una solución. También puedes acudir a la Procuraduría Federal del Consumidor (Profeco) o a los tribunales que te correspondan. Se aplican las leyes mexicanas y, en lo no previsto aquí, el Código Civil para el Estado de Oaxaca. Si tu evento es en otro país, conservas la protección que su ley da a los consumidores.",
                'Tus datos se cuidan como explica el <a href="/legal/privacidad/">aviso de privacidad</a>.',
            ]),
        ]),
    "propinas": dict(
        titulo="Condiciones de las propinas",
        entrada="Una propina es una forma de agradecer la música que Vicente ya compartió. Das lo que quieras, una sola vez.",
        secciones=[
            ("Para quién es", [
                f"Es para {R}, conocido como Vicente Diablo, con domicilio en {DOM}. La cobra por su encargo Sistemas Digitales, que administra el sitio y los cobros; verás ese nombre junto al botón de pagar y, a veces abreviado, en tu estado de cuenta.",
                "Una propina no aparta fechas ni es un donativo deducible de impuestos.",
            ]),
            ("Cuánto y cómo", [
                "Puedes dar entre 60 y 10,000 pesos mexicanos, o entre 3 y 500 dólares estadounidenses o euros. Tú escribes la cantidad; las que aparecen debajo son sugerencias.",
                "Es un solo pago, sin suscripción. Se hace en la página de Stripe y este sitio nunca ve los datos de tu tarjeta. Si tu tarjeta es de un banco mexicano, elige pesos. Si es de otro país, tu banco hace la conversión y puede cobrarte por ella.",
            ]),
            ("Si fue un error", [
                f"Si pagaste dos veces o te equivocaste de cantidad, escribe por WhatsApp al {CONTACTO} dentro de los 30 días siguientes con la fecha y el importe. Se te devuelve al mismo medio de pago. No mandes el número de tu tarjeta.",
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
    cuerpo = f"""<article class="legal angosto" lang="es">
<h1>{d['titulo']}</h1>
<p class="entrada">{d['entrada']}</p>
<p class="estado">Versión del {VERSION}. <span data-t="legal.idioma">Este documento se publica en español.</span></p>
{secciones}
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
<p class="nota" id="m-privado"><span data-t="gracias.mensaje.nota">Solo lo lee él y quien le ayuda con el sitio. No se publica. Si quieres que se borre, escribe por WhatsApp.</span> <a href="/legal/privacidad/" data-t="pie.privacidad">Privacidad</a></p>
</form>
<p class="entrada" id="m-nota" role="status" tabindex="-1" hidden></p>
<p class="acciones"><a class="boton" id="g-cotizacion" href="/" data-t="gracias.cotizacion" hidden>Ver tu contratación</a><a class="boton-claro" href="/#musica" data-t="gracias.volver">Seguir escuchando</a></p>
</section>
<img class="figura" src="/images/vicente-fiesta.webp" width="560" height="1148" alt="" data-t-alt="foto.fiesta">"""
    destino = SITIO / "gracias" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina("/gracias/", "Gracias · Vicente Diablo", "Confirmación de pago.", cuerpo, indexar=False, roja=True)), encoding="utf-8")


def prensa():
    """Lo mínimo que pide quien programa un festival. Cada dato sale de sus perfiles públicos (fuentes en CHANGELOG.md)."""
    videos = "".join(
        f'<li><a class="video-boton" href="https://www.youtube.com/watch?v={y}" target="_blank" rel="noopener"><img src="/images/{i}.webp" alt="" loading="lazy" width="640" height="360"><span>{n}</span><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg></i></a></li>'
        for n, y, i in (("Medley, Diablo con Manteca", "jdfA8uPL8L0", "video-manteca"), ("México Canta, 2022", "G_RwJUJnFCU", "video-mexico-canta"), ("Acompañándome", "h0qap2QFMLE", "video-acompanandome"))
    )
    copiar = lambda c: f'<p class="copiable" id="b-{c}" data-t="prensa.{c}"></p><button class="boton-claro" type="button" data-copiar="b-{c}" data-t="prensa.copiar"></button>'
    cuerpo = f"""<div class="prensa" data-prensa>
<div class="prensa-alto">
<div><h1 data-t="prensa.titulo"></h1>
<p class="entrada" data-t="prensa.bajada"></p>
<p class="cartel"><span data-t="contratar.cartel"></span> <a href="https://www.amsterdam-dance-event.nl/en/artists-speakers/vicente-diablo/2922603/" target="_blank" rel="noopener">Amsterdam Dance Event 2026</a>, <a href="https://uepmallorca.app/ajuntament-de-pollenca-i-amp-impulsen-agenda-musical-estiuenca/" target="_blank" rel="noopener">Música al carrer, Pollença 2024</a>, <a href="https://musicon.nl/event/latin-night-live-vicente-diablo/" target="_blank" rel="noopener">Musicon 2027</a></p>
<p class="acciones"><a class="boton-dar" href="/?quien=festival#contratar" data-t="prensa.boton"></a><a class="boton-claro" data-whatsapp href="https://wa.me/529541257547" target="_blank" rel="noopener" data-t="pie.escribir"></a></p></div>
<img src="/images/formato-solo.webp" width="720" height="721" alt="" data-t-alt="foto.solo">
</div>
<figure class="cita"><blockquote data-t="prensa.cita"></blockquote><figcaption><a href="https://www.fodors.com/world/mexico-and-central-america/mexico/oaxaca/places/puerto-escondido/things-to-do/nightlife" target="_blank" rel="noopener">Fodor’s Travel</a>, <span data-t="prensa.cita.de"></span></figcaption></figure>
<section><h2 data-t="prensa.bio"></h2><div class="prensa-dos"><div>{copiar("corta")}</div><div>{copiar("larga")}</div></div></section>
<section id="fechas" hidden><h2 data-t="fechas.titulo"></h2><ul id="fechas-lista"></ul></section>
<section class="vivo"><h2 data-t="prensa.vivo"></h2><ul id="videos">{videos}</ul><p class="nota" data-t="prensa.youtube"></p></section>
{REDES.replace("h3", "h2")}
<section class="prensa-dos"><div><h2 data-t="prensa.tecnica"></h2><p data-t="prensa.tecnica.p"></p></div>
<div><h2 data-t="prensa.imagen"></h2><p data-t="prensa.imagen.p"></p><p class="acciones"><a class="boton-claro" href="/assets/img/vicente-diablo-logotipo.svg" download data-t="prensa.logo"></a><a class="boton-claro" id="prensa-fotos" href="https://wa.me/529541257547" target="_blank" rel="noopener" data-t="prensa.fotos"></a></p></div></section>
</div>"""
    destino = SITIO / "prensa" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    doc = pagina("/prensa/", f"{ES['pie.prensa']} · Vicente Diablo", "Vicente Diablo para festivales, foros y marcas: biografía, videos, logotipo, próximas fechas y contacto directo.", cuerpo)
    doc = doc.replace('<script src="/assets/js/app.js" defer></script>', '<script src="/assets/js/app.js" defer></script>\n<script src="/assets/js/fechas.js" defer></script>\n<script src="/assets/js/prensa.js" defer></script>')
    destino.write_text(rellenar(doc), encoding="utf-8")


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


def sitemap():
    rutas = ["/"] + [f"/{l}/" for l in LOCAL] + ["/prensa/"] + [f"/legal/{c}/" for c in LEGAL]
    urls = "\n".join(f"  <url><loc>{DOMINIO}{r}</loc><lastmod>{MODIFICADO}</lastmod></url>" for r in rutas)
    (SITIO / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n', encoding="utf-8")


def no_encontrada():
    cuerpo = """<section class="gracias">
<h1 data-t="nf.t">Esta página se fue al diablo.</h1>
<p class="entrada" data-t="nf.p"></p>
<p class="acciones"><a class="boton" href="/" data-t="volver">Volver al inicio</a></p>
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
    prensa()
    no_encontrada()
    print("Páginas generadas:", ", ".join(["index"] + list(LOCAL) + [f"legal/{c}" for c in LEGAL] + ["gracias", "prensa", "404"]))
