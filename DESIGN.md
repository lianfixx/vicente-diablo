---
version: alpha
name: Vicente Diablo
description: Papel recortado bajo un cielo de anillos. La cola de su logotipo subraya, guía y firma. Lo demás es blanco, tinta y aire para que se lea y se pague sin dudas.
colors:
  primary: "#1F0B12"
  on-primary: "#FFFFFF"
  primary-hover: "#3B1A25"
  accent: "#CC0033"
  on-accent: "#FFFFFF"
  accent-hover: "#E3003A"
  surface: "#FFFFFF"
  surface-soft: "#F6F3F1"
  on-surface: "#1F0B12"
  on-surface-muted: "#62555A"
  outline: "#E6DEDC"
  field-outline: "#8C7C81"
  link: "#0B6E6E"
  sun: "#F9D45F"
  error: "#A3130F"
  success: "#1C6B45"
typography:
  display:
    fontFamily: Diablo Titular
    fontSize: 115px
    fontWeight: 400
    lineHeight: 0.88
  headline:
    fontFamily: Diablo Titular
    fontSize: 88px
    fontWeight: 400
    lineHeight: 0.95
  title:
    fontFamily: Diablo Titular
    fontSize: 32px
    fontWeight: 400
    lineHeight: 1.05
  body:
    fontFamily: Archivo
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: Archivo
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  button:
    fontFamily: Archivo
    fontSize: 17px
    fontWeight: 650
    lineHeight: 1.2
  button-pay:
    fontFamily: Diablo Titular
    fontSize: 26px
    fontWeight: 400
    lineHeight: 1.2
  detail:
    fontFamily: Archivo
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  field: 12px
  button: 12px
  button-pay: 16px
  sheet: 26px
  full: 9999px
spacing:
  xs: 6px
  sm: 10px
  md: 16px
  lg: 28px
  xl: 56px
  xxl: 112px
  touch: 44px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: 24px
    height: 52px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-pay:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.button-pay}"
    rounded: "{rounded.button-pay}"
    padding: 24px
    height: 64px
  button-pay-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.on-accent}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    height: 52px
  button-secondary-hover:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.on-surface}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    height: 52px
  field-border:
    backgroundColor: "{colors.field-outline}"
    height: 1.5px
  field-error:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.error}"
    typography: "{typography.detail}"
  option-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: 45px
  format-selected:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label}"
    rounded: "{rounded.sheet}"
  day-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.button-pay}"
    height: 47px
  quiz-option-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.field}"
    height: 48px
  helper-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.detail}"
  text-link:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link}"
    typography: "{typography.body}"
  status-saved:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.success}"
    typography: "{typography.detail}"
  divider:
    backgroundColor: "{colors.outline}"
    height: 1px
  selection:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.on-surface}"
---

# Vicente Diablo, sistema de diseño

La referencia viva es `sitio/`. Los colores, la letra, los botones y los campos están en `sitio/assets/css/base.css`; las páginas públicas, en `sitio.css`; el panel y el cuestionario, en `panel.css`. Si este documento y la página se contradicen, se corrige uno de los dos en el mismo commit.

Los títulos de sección van en inglés porque así los reconocen las herramientas que leen este formato.

## Overview

**La idea.** Un cartel de papel recortado. El cielo son anillos, el mar son olas recortadas, y hay papel picado, cardones, copal, hongos y púas. Todo sale de la vida de Vicente: la costa de Oaxaca, la Ciudad de México, los viajes y la guitarra. La cola de su logotipo es el único trazo que se mueve por la página. Subraya el monto, marca el camino y firma.

**Dos páginas, un mismo músico.**

- **La portada** es para la gente. Se escribe cuánto dar, y el cielo pasa del amanecer a la noche según el monto. Después vienen su música, su historia, sus fechas y la contratación para una fiesta.
- **`/contrataciones/`** es para festivales, hoteles, casinos, bares, empresas, gobiernos y disqueras. Mismos papeles y misma letra, y una sola foto grande. Quien llega elige qué es, y cambian el título, el cielo, la foto y lo que se pregunta.

**Los principios, en orden.** Si dos chocan, gana el primero.

1. **Se entiende en cinco segundos.** Qué puedo hacer aquí, cuánto cuesta y qué sigue.
2. **Cada cosa tiene un trabajo.** Si se quita y nada se pierde, sobra.
3. **Lo que se elige se cierra ahí mismo.** Nadie tiene que salir de la página para dar, apartar una fecha o pedir una cotización.
4. **Vicente se ve como es.** Fotos suyas, enteras y nítidas.
5. **Nada inventado.** Ni precios, ni testimonios, ni urgencia, ni logotipos de clientes.

## Colors

Rojo y amarillo salen de su logotipo. El mar sale de la costa donde toca.

| Uso | Valor | Contraste sobre blanco | Regla |
|---|---|---|---|
| Tinta (`primary`) | `#1F0B12` | 18.8:1 | Texto, botón principal y la opción elegida en los formularios |
| Rojo (`accent`) | `#CC0033` | 5.8:1 | Dar, pagar, pedir cotización, el día elegido, la púa elegida y los títulos de sección. También es el fondo de «Llévalo a tu fiesta», gracias y la página que no existe. Nada más |
| Gris (`on-surface-muted`) | `#62555A` | 7.1:1 | Ayudas y notas |
| Mar (`link`) | `#0B6E6E` | 6.0:1 | Enlaces, foco y cuentas |
| Borde (`field-outline`) | `#8C7C81` | 3.9:1 | Contorno de campos y opciones |
| Línea (`outline`) | `#E6DEDC` | 1.3:1 | Solo separa, nunca es la única señal de algo |
| Sol (`sun`) | `#F9D45F` | 1.4:1 | Cielo, papel, el formato elegido, los botones que van sobre rojo y el texto seleccionado. Nunca para letra sobre blanco |
| Error (`error`) | `#A3130F` | 7.9:1 | Siempre con texto que diga qué hacer |
| Listo (`success`) | `#1C6B45` | 6.5:1 | Guardado, enviado, completo |

El fondo de lo que se lee es blanco puro. El color fuerte vive en el cielo de la primera pantalla, con cinco momentos del día en la portada y cuatro cielos en `/contrataciones/`. Festival, marca y gobierno comparten el claro; hotel o casino es rojo, bar es morado y disquera es casi negro.

## Typography

- **Diablo Titular** para títulos, nombres y montos. Es la letra que combina con su logotipo. Solo un peso.
- **Archivo**, variable, para todo lo que se lee o se llena.
- Las dos se sirven desde el propio sitio. No se agrega otra.
- Tamaños fluidos en `rem`, para que crezcan si la persona agranda la letra. Portada `clamp(2.5rem, 13.2vw, 5.5rem)` en teléfono y tableta; en computadora llena el ancho, unos 115 px en una pantalla de 1440 × 900 y 131 px en `/contrataciones/`, con tope de 11rem. Sección `clamp(2.6rem, 7vw, 5.5rem)`, y en `/contrataciones/` `clamp(2.3rem, 4.4vw, 3.7rem)`. Texto 17 px, y nada por debajo de 15 px en lo que hay que leer.
- Los campos llevan 16 px o más, para que el teléfono no haga zoom.
- En neerlandés los títulos llevan .14em más entre palabras, y .12em el de la portada. La cola de la jota de Diablo Titular tapa el espacio y sin eso «wil je» se lee como una sola palabra.
- Renglones de 65 caracteres como máximo.
- Solo mayúscula inicial. Sin etiquetas pequeñas arriba de los títulos y sin numerar secciones.

## Layout

- Margen lateral de 20 a 72 px y contenido de 1312 px como máximo.
- Una columna en teléfono. En computadora, dos mitades cuando hay algo que ver y algo que hacer.
- **Lo que va en par mide lo mismo.** Botones, campos, fotos y tarjetas en la misma fila tienen el mismo ancho y alto.
- En los formularios, los campos van en filas parejas y bajo grupos con nombre. En teléfono, uno por renglón.
- Se revisa en 320, 390, 768, 1024, 1440 y 1920 px, con el teléfono acostado y con la letra al 200 %. Nada se sale, nada se encima y nada se corta.

## Elevation & Depth

La profundidad la dan los papeles, unos encima de otros. La interfaz es plana y se separa con espacio y líneas de 1 px.

El vidrio se usa solo donde hay algo detrás que vale la pena ver, como el monto y el menú sobre el cielo. En lo que se lee o se llena no hay vidrio, sombras ni degradados.

## Shapes

- Campos y botones con esquina de 12 px. El botón rojo de dar, pagar o pedir cotización es más grande, con letra Diablo Titular de 23 a 26 px, 58 a 64 px de alto y esquina de 16 px.
- Las opciones cortas de un formulario son pastillas de 45 px de alto, y la elegida se llena de tinta. El formato elegido se llena de amarillo con la cara del logotipo, y el día elegido va en rojo. En el cuestionario, la opción elegida es roja, con esquina de 12 px y 48 px de alto.
- Hojas, fotos y tarjetas grandes con esquina de 1.6rem.
- Las listas llevan la misma flecha dibujada y miden lo mismo que los demás campos. La de la moneda es una pastilla.
- Las púas de guitarra, que son montos sugeridos o tipos de cliente, conservan su forma.
- Las fotos van enteras, en rectángulo. Nunca recortadas en silueta.
- Los adornos son figuras de `papel.svg`. Los iconos van dibujados, nunca emojis ni signos en su lugar.
- El logotipo no se deforma ni se redibuja.

## Motion

- El cielo respira, la cola se dibuja y los papeles se asientan una vez. Después la página se queda quieta.
- Al elegir algo, la respuesta llega en menos de un cuarto de segundo.
- El cielo usa WebGL. Si el teléfono no puede, queda el mismo dibujo en plano.
- Con movimiento reducido todo cambia al instante y no se pierde información.
- No se secuestra el desplazamiento.

## Voice

- La portada, de tú. `/contrataciones/`, profesional y directa.
- Español, inglés, neerlandés y francés, completos.
- Títulos con la palabra que cualquiera usaría. Sin dos puntos, sin rayas largas, sin lemas y sin exclamaciones.
- Los botones dicen qué pasa. «Pagar $4,000 y apartar», «Pedir cotización».
- Un error dice qué pasó y qué hacer, y nunca borra lo escrito.
- Los precios se ven completos antes de pagar, con lo que incluyen.
- La página no dice cómo ni con qué se hizo.

## Components

Todos con estados normal, encima, foco, presionado, apagado, cargando, error y listo.

- **Monto.** Lo escribe la persona. Los montos sugeridos van debajo, en púas, y la moneda depende del idioma.
- **Reserva de una fiesta.** Lugar, formato, día y datos, en ese orden. El precio, lo que incluye y cuánto se paga hoy están a la vista junto al botón. Quién cobra, los plazos de cancelación y los cinco días para arrepentirse van solo en las condiciones, que se aceptan con la casilla. Quien necesita factura o algo distinto pide una cotización ahí mismo, con el precio publicado como referencia. Se guarda mientras se escribe. En Europa, el calendario abre en los días en que Vicente está allá y dice cuáles son.
- **Solicitud de cotización.** Un solo formulario para negocios. Pregunta según el tipo de cliente, con fechas, horario, público, sonido, presupuesto y datos de factura. Lo opcional lo dice, en gris y sin negritas. Se guarda mientras se escribe y se manda sin salir de la página.
- **Confirmación.** Repite lo pedido y el correo escrito, y dice qué sigue.
- **Cuestionario.** Una pregunta por pantalla y opciones que se tocan. Las cuentas salen mientras se escribe y siempre se puede agregar un comentario. El porcentaje y el guardado están a la vista. Un candado marca lo personal.
- **Panel.** Lo urgente arriba. Cada solicitud se vuelve cotización con lo que ya se escribió.

**Accesibilidad mínima, sin excepción**

- WCAG 2.2 AA. Texto a 4.5:1; bordes de campos e iconos a 3:1.
- Zona de toque de 44 × 44 px.
- Foco visible de 3 px en todo.
- Todo se usa con teclado, con lector de pantalla y sin color como única señal.

## Do's and Don'ts

**Sí**

- Sí dejar aire. Ante la duda, quitar un elemento antes que achicar el espacio.
- Sí usar fotos de él, con crédito y permiso.
- Sí probar cada formulario con datos malos, sin conexión y con el servicio caído.
- Sí mirar cada cambio en pantalla, en todos los tamaños, antes de publicarlo.

**No**

- No recortar a Vicente en silueta ni retocar a nadie.
- No poner fotos de catálogo, caras generadas ni pantallas inventadas.
- No usar tres tarjetas iguales, cifras gigantes, etiquetas sobre los títulos ni numeración 01, 02, 03.
- No agregar otra letra, otro color de acento ni otra pieza en movimiento.
- No poner teléfonos ni enlaces que saquen a la gente de la página para contratar.
- No prometer algo que el sistema todavía no hace.

**Prueba antes de aprobar.** Tapa el logotipo. Si la página podría ser de otro músico, todavía no está.
