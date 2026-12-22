#!/usr/bin/env python3
"""Genera las páginas interiores de sitio/ y copia al HTML los textos en español.

Uso: python3 herramientas/generar.py

1. Lee sitio/assets/js/textos.js y pone el texto en español dentro de cada elemento con
   data-t="clave" de las páginas (así el sitio se lee sin JavaScript y los buscadores lo ven).
2. Escribe las páginas interiores (aviso de privacidad, condiciones, propinas, gracias, 404)
   con la cabecera y el pie de index.html.
Solo biblioteca estándar. Después: python3 pruebas/verificar.py
"""
import html
import json
import pathlib
import re

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SITIO = RAIZ / "sitio"
DOMINIO = "https://vicente-diablo.pages.dev"
VERSION = "21 de diciembre de 2026"


def textos_es():
    fuente = (SITIO / "assets/js/textos.js").read_text(encoding="utf-8")
    bloque = re.search(r"\n  es: \{(.*?)\n  \},\n  en:", fuente, re.S).group(1)
    pares = re.findall(r'"([^"]+)":\s*"((?:[^"\\]|\\.)*)"', bloque)
    return {k: json.loads(f'"{v}"') for k, v in pares}


ES = textos_es()


def rellenar(doc):
    """Pone el texto en español en cada data-t que no tenga marcadores {x}."""
    def poner(m):
        etiqueta, clave, resto, contenido, cierre = m.groups()
        texto = ES.get(clave)
        if texto is None or "{" in texto:
            return m.group(0)
        return f"{etiqueta}{clave}{resto}{html.escape(texto, quote=False)}{cierre}"
    return re.sub(r'(<(?:[a-z0-9]+)[^>]*?data-t=")([^"]+)("[^>]*>)([^<]*)(</[a-z0-9]+>)', poner, doc)


INDEX = (SITIO / "index.html").read_text(encoding="utf-8")
CABECERA = re.search(r"<svg width=\"0\".*?</header>", INDEX, re.S).group(0)
PIE = re.search(r"<footer class=\"pie\">.*?</footer>", INDEX, re.S).group(0)
# En páginas interiores el menú apunta a la portada.
CABECERA_INT = CABECERA.replace('href="#', 'href="/#')


def pagina(ruta, titulo, descripcion, cuerpo, indexar=True):
    robots = "" if indexar else '\n<meta name="robots" content="noindex">'
    canon = f'\n<link rel="canonical" href="{DOMINIO}{ruta}">' if indexar else ""
    return f"""<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(titulo)}</title>
<meta name="description" content="{html.escape(descripcion)}">{robots}
<meta name="theme-color" content="#FBFAF8">{canon}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/css/estilo.css">
<script src="/assets/js/textos.js" defer></script>
<script src="/assets/js/datos.js" defer></script>
<script src="/assets/js/app.js" defer></script>
</head>
<body>
{CABECERA_INT.replace('<a class="saltar"', '<a class="saltar"')}
<main id="contenido" class="contenedor interior">
{cuerpo}
</main>
{PIE}
</body>
</html>
"""


R = '<span data-responsable="nombre">Vicente García Torres</span>'
DOM = "Puerto Escondido, Oaxaca, México (el domicilio completo consta en la cotización o el contrato de cada evento)"
CORREO = "el correo y el WhatsApp de contacto que aparecen al pie de esta página"

LEGAL = {
    "privacidad": dict(
        titulo="Aviso integral de privacidad",
        entrada="Qué datos personales se tratan cuando visitas este sitio, reservas una presentación o dejas una propina, para qué se usan y cómo ejercer tus derechos.",
        secciones=[
            ("Responsable", [
                f"El responsable del tratamiento es {R}, conocido artísticamente como Vicente Diablo, con domicilio en {DOM}. Para cualquier asunto sobre tus datos escribe a {CORREO}.",
                "Este aviso cumple la Ley Federal de Protección de Datos Personales en Posesión de los Particulares, publicada en el Diario Oficial de la Federación el 20 de marzo de 2025.",
            ]),
            ("Datos que tratamos", [
                "<strong>Si reservas una presentación:</strong> nombre, correo, teléfono si lo das, lugar, fecha y hora del evento, tipo de evento, el paquete elegido y las notas que agregues. El sitio los envía a Stripe para crear tu pago y emitir la factura del saldo; no los guarda en una base de datos propia.",
                "<strong>Al pagar (anticipo, saldo o propina):</strong> Stripe procesa el pago en su propia página; nunca recibimos el número completo de tu tarjeta. Stripe nos comunica tu nombre, correo, país, importe, moneda, fecha, estado del pago e impuestos calculados y, en su caso, reembolsos o disputas.",
                "<strong>Al navegar:</strong> el sitio no usa cookies de publicidad ni herramientas de analítica. Tu navegador guarda el idioma que eliges. El servicio de alojamiento registra datos técnicos (dirección IP, navegador, fecha y página) para entregar el sitio y protegerlo de abusos. Spotify se carga solo si pulsas reproducir.",
                "No pedimos datos personales sensibles. No incluyas en las notas datos de salud, documentos de identidad ni información de otras personas que no sea necesaria para el evento.",
            ]),
            ("Para qué los usamos", [
                "<strong>Finalidades necesarias</strong> para lo que tú pides: crear y cobrar tu reserva, emitir y enviarte la factura del saldo, coordinar la presentación, atender aclaraciones, reembolsos o disputas, recibir propinas, calcular impuestos, cumplir obligaciones legales y, en su caso, defender derechos.",
                "<strong>Finalidad adicional</strong>, que requiere tu consentimiento: avisarte de próximas fechas o lanzamientos. Solo lo haremos si lo pides expresamente; puedes negarte o retirar tu consentimiento en cualquier momento por los medios de contacto, sin que afecte tu reserva.",
                "No tomamos decisiones automatizadas sobre ti ni elaboramos perfiles.",
            ]),
            ("Con quién se comparten", [
                "Tratan datos por cuenta del responsable, solo para prestar su servicio: Sistemas Digitales, que administra el sitio, recibe los pagos en su cuenta de Stripe y emite las facturas del saldo por cuenta de Vicente; el servicio de alojamiento del sitio, y Stripe, que procesa los pagos, emite las facturas y calcula los impuestos. Stripe trata además los datos de pago conforme a su propio aviso de privacidad. Algunos de estos proveedores están fuera de México.",
                "Conforme al artículo 36 de la ley, sin necesidad de tu consentimiento, compartimos únicamente lo indispensable con los músicos y técnicos que participan en tu evento y con el organizador o recinto, porque es necesario para cumplir el contrato celebrado en tu interés; con autoridades cuando una ley lo exija, y cuando sea necesario para ejercer o defender un derecho en un proceso judicial.",
                "No realizamos otras transferencias. Si alguna vez fuera necesaria una que requiera tu consentimiento, te la pediremos antes y podrás aceptarla o no. No vendemos datos personales.",
            ]),
            ("Cuánto tiempo los conservamos", [
                "Los datos de reservas, pagos y facturas se conservan durante los plazos que exigen las leyes fiscales y mercantiles y el tiempo necesario para atender reclamaciones. Después se eliminan o se anonimizan.",
            ]),
            ("Tus derechos", [
                "Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su tratamiento (derechos ARCO), revocar tu consentimiento y limitar su uso o divulgación, por ejemplo pidiendo que no te contactemos para fines adicionales.",
                "Escribe a los medios de contacto con: tu nombre y un medio para responderte; el documento que acredite tu identidad o la de tu representante; la descripción clara de los datos (salvo si pides acceso); el derecho que ejerces, y cualquier dato que ayude a localizarlos. Si pides una rectificación, indica el cambio y acompaña el documento que lo respalde.",
                "Te comunicaremos la respuesta en un plazo máximo de 20 días hábiles desde que recibamos tu solicitud y, si procede, se hará efectiva dentro de los 15 días hábiles siguientes; ambos plazos pueden ampliarse una sola vez por un periodo igual cuando el caso lo justifique. El trámite es gratuito; solo podrían cobrarse costos de reproducción o envío.",
                "Si no estás conforme con la respuesta, o no la recibes, puedes acudir a la Secretaría Anticorrupción y Buen Gobierno.",
            ]),
            ("Si estás en la Unión Europea", [
                "Si te aplica el Reglamento General de Protección de Datos, tratamos tus datos para las medidas precontractuales y el contrato que solicitas, para cumplir obligaciones legales y, en los avisos de fechas, con tu consentimiento. Tienes también los derechos de limitación y portabilidad y puedes reclamar ante la autoridad de control de tu país.",
            ]),
            ("Cambios a este aviso", [
                "Publicaremos cualquier cambio en esta página con su fecha. Si un cambio implica una finalidad nueva o requiere tu consentimiento, te lo informaremos por el medio con que nos contactaste antes de usar tus datos para ello.",
            ]),
        ]),
    "terminos": dict(
        titulo="Condiciones de contratación",
        entrada="Cómo se reserva y se paga una presentación de Vicente Diablo en este sitio. La cotización o el contrato de cada evento, si los hay, las completan.",
        secciones=[
            ("Quién presta el servicio", [
                f"Las presentaciones las presta {R}, conocido artísticamente como Vicente Diablo, con domicilio en {DOM}. Aclaraciones y quejas: {CORREO}.",
                "Los pagos los cobra Sistemas Digitales, que administra el sitio y los cobros por cuenta de Vicente. Ese es el nombre que verás en la página de pago, el recibo y la factura del saldo.",
            ]),
            ("Paquetes y precio", [
                "Cada paquete indica la región, el formato (solo, dúo o banda), las horas de música y el número de músicos. El precio que ves es el total en la moneda indicada, con impuestos incluidos; Stripe muestra el desglose del impuesto antes de pagar. No se cobrará nada que no esté en el paquete o en una cotización aceptada por escrito.",
                "Lo que tu evento necesite además (sonido, canciones a pedido, horarios especiales, traslados no incluidos) se acuerda por escrito antes de la fecha y, si tiene costo, se cotiza aparte.",
            ]),
            ("Reserva, anticipo y saldo", [
                "Cuando la reserva en línea no esté abierta en el sitio, la contratación se acuerda por WhatsApp con una cotización por escrito, que fija el precio y la forma de pago.",
                "Reservas eligiendo paquete, fecha y hora y pagando un anticipo del 50 % del precio en la página de pago de Stripe. La fecha queda apartada cuando Stripe confirma el pago; mientras pagas, la fecha se reserva hasta por 30 minutos. Recibirás el recibo por correo.",
                "El saldo del 50 % llega por correo como factura de Stripe, con vencimiento 7 días antes del evento. La reserva en línea admite fechas a partir de 15 días; para fechas más próximas escríbenos por WhatsApp.",
            ]),
            ("Derecho a revocar", [
                "Como contratas a distancia, puedes revocar tu consentimiento sin responsabilidad dentro de los cinco días hábiles siguientes a tu pago, con un aviso por escrito; se te devolverá lo pagado por el mismo medio. Este derecho no aplica si la presentación es dentro de diez días hábiles o menos desde la contratación.",
            ]),
            ("Cambios y cancelaciones", [
                "Un cambio de fecha avisado con más de 30 días naturales de anticipación no tiene costo, sujeto a disponibilidad. Ningún cambio de lugar, horario, duración o precio se tiene por aceptado sin acuerdo por escrito de ambas partes.",
                "Si cancelas: con más de 30 días naturales de anticipación, lo pagado se aplica a otra fecha dentro de los seis meses siguientes o se te devuelve, descontando solo los gastos ya realizados y comprobados con terceros; entre 30 y 8 días, se conserva el anticipo; con 7 días o menos, se cubre el precio total. Estas penas nunca exceden el precio contratado.",
                "Si la presentación no se presta, o se presta de forma deficiente, por causas imputables al artista, se devuelve lo pagado y se paga una bonificación de al menos el 20 % del precio, además de la pena equivalente a la que tú pagarías por cancelar en ese mismo plazo y de los daños que procedan.",
                "Ante caso fortuito o fuerza mayor nadie paga penas: la fecha se reprograma dentro de los seis meses siguientes o, si prefieres, se te devuelve lo pagado, descontando solo los gastos ya realizados y comprobados con terceros. Si ya se tocó más de la mitad del tiempo contratado, el servicio se considera prestado.",
            ]),
            ("Lo que corresponde al organizador", [
                "Un espacio seguro, plano y protegido de la lluvia para tocar, corriente eléctrica adecuada, acceso para carga y descarga y los permisos del recinto o de la autoridad. La regalía por ejecución pública de obras musicales corresponde a quien organiza la comunicación pública (el organizador o el recinto), salvo pacto distinto.",
                "Si hay agresiones, lluvia directa sobre el equipo o una falla eléctrica atribuible al lugar, la presentación puede suspenderse para proteger a las personas y al equipo; si la causa es imputable al organizador, el precio sigue siendo exigible.",
            ]),
            ("Grabaciones, imagen y contenidos", [
                "Los asistentes pueden grabar para uso personal. Una grabación profesional o el uso comercial de la imagen o la música de Vicente requieren su autorización por escrito. Los contenidos de este sitio pertenecen a sus titulares.",
            ]),
            ("Atención y ley aplicable", [
                "Estas condiciones se rigen por las leyes mexicanas y, en lo no previsto, por el Código Civil para el Estado de Oaxaca; son competentes los tribunales de Puerto Escondido, Oaxaca, sin perjuicio de tu derecho a acudir a la Procuraduría Federal del Consumidor o a los tribunales que te correspondan por ley. Para eventos fuera de México se respetan además las normas de protección al consumidor obligatorias en tu país.",
                'Consulta el <a href="/legal/privacidad/">aviso integral de privacidad</a>.',
            ]),
        ]),
    "propinas": dict(
        titulo="Condiciones de las propinas",
        entrada="Si disfrutas la música de Vicente, puedes dejarle una propina voluntaria. Tú eliges el importe y decides si quieres pagar.",
        secciones=[
            ("Qué es una propina", [
                "Es un pago voluntario por la música que Vicente ya compartió. No paga una presentación futura ni aparta fechas, y no compra productos ni derechos. No es un donativo deducible de impuestos: solo lo son los que se hacen a donatarias autorizadas.",
            ]),
            ("Quién la recibe", [
                f"Es para {R}, con domicilio en {DOM}. La cobra por su cuenta Sistemas Digitales, que administra el sitio y los cobros; ese es el nombre que verás en la página de pago y en el recibo. Contacto: {CORREO}.",
            ]),
            ("Importe y forma de pago", [
                "Las propinas se reciben en línea solo cuando el sitio muestra el formulario de pago.",
                "Puedes elegir $75, $150 o $300 pesos mexicanos u otro importe entre $20 y $10,000 MXN. Es un pago único, sin suscripción ni cargos recurrentes. Stripe procesa el pago en su propia página; el sitio no ve tu tarjeta. Stripe puede mostrarte el importe en tu moneda con su tipo de cambio y tu banco puede cobrar comisiones por conversión.",
                "Tu comprobante es el recibo que te envía Stripe por correo.",
            ]),
            ("Errores y reembolsos", [
                "Si pagaste por error o dos veces, escríbenos dentro de los 30 días siguientes con la fecha, el importe y la referencia del recibo. Nunca envíes datos completos de tu tarjeta. Si procede, el reembolso se hace por el mismo medio de pago.",
            ]),
            ("Datos personales", [
                'Los datos del pago se tratan conforme al <a href="/legal/privacidad/">aviso integral de privacidad</a> y al aviso de Stripe. Dejar una propina no te suscribe a publicidad.',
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
    cuerpo = """<section class="angosto" data-gracias aria-live="polite">
<h1 data-t="gracias.reserva.t">Tu fecha está apartada.</h1>
<p class="entrada" data-t="gracias.reserva.p"></p>
<p style="margin-top:2rem"><a class="boton" href="/" data-t="gracias.volver">Volver al inicio</a></p>
</section>"""
    destino = SITIO / "gracias" / "index.html"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(rellenar(pagina("/gracias/", "Gracias · Vicente Diablo", "Confirmación de pago.", cuerpo, indexar=False)), encoding="utf-8")


def no_encontrada():
    cuerpo = """<section class="angosto">
<h1 data-t="nf.t">Esta página no existe.</h1>
<p class="entrada" data-t="nf.p"></p>
<p style="margin-top:2rem"><a class="boton" href="/" data-t="gracias.volver">Volver al inicio</a></p>
</section>"""
    (SITIO / "404.html").write_text(rellenar(pagina("/404", "Página no encontrada · Vicente Diablo", "Página no encontrada.", cuerpo, indexar=False)), encoding="utf-8")


if __name__ == "__main__":
    (SITIO / "index.html").write_text(rellenar(INDEX), encoding="utf-8")
    for c in LEGAL:
        legal(c)
    gracias()
    no_encontrada()
    print("Páginas generadas:", ", ".join(["index"] + [f"legal/{c}" for c in LEGAL] + ["gracias", "404"]))
