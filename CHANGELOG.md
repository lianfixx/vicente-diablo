# Registro de cambios

## 2027-01-01 · Auditoría a fondo: la portada más limpia y fallas corregidas en formularios, panel y cuestionario
- Agente: Claude Code
- Solicitud: Emi, 01/01/2027. Auditar a fondo que se cumpla todo lo pedido y que esté bien razonado, corregir lo que falle sin agregar funciones, y quitar de la portada, debajo del botón de pagar, quién cobra, los cinco días hábiles y «Cambios, cancelaciones y quién te cobra», y de las propinas la frase de quién cobra, para que se vea ordenado.
- Portada, en los cuatro idiomas: debajo del botón de pagar ya solo van el aviso de datos y la cotización. Quién cobra, los plazos y los cinco días siguen en las condiciones de contratación, que se aceptan con la casilla. La nota de las propinas dice nada más que es un solo pago. Las condiciones dicen que el nombre de quien cobra se ve en la página donde se paga.
- Solicitud de negocios: «Cuándo pagas» ofrece primero la forma en que cobra el sitio y avisa si se elige otra. Con varios días el presupuesto es por día. Sin fecha, la confirmación ya no promete un enlace para apartarla.
- Factura: en una fiesta el RFC y el código postal se revisan y se dice qué les falta, el régimen sale de una lista, y el servidor revisa lo mismo que la pantalla. Un RFC con Ñ o & sirve en cualquier moneda.
- Panel: a una disquera no se le ofrece una cotización que aparta fechas. La marca o el gobierno van en «Qué incluye» y no en el lugar. En una fiesta dice cuánto cuesta en el sitio, en la moneda que vio el cliente. Avisa si pidieron algo que se cobra aparte. Con un evento en Europa y pesos que nadie escribió, pide elegir la moneda. La extensión de un teléfono ya no entra en el enlace de WhatsApp. Antes de encender los cobros avisa de descuentos, del precio de 2028 y de hasta dónde vale el precio de la costa. Los mensajes en inglés llevan fechas y cantidades como se usan en Estados Unidos.
- Dinero: una cancelación solo se guarda si el contrato sigue como se leyó, y ya no queda una factura de más o sin dueño si algo cambia o falla a medio camino. Una cotización sin pagar se borra a los 12 meses aunque su fecha no haya pasado, como dice el aviso de privacidad.
- Cuestionario: un precio o unas horas que no se leen como cantidad ya no cuentan como contestados. Lo personal escrito desde dos teléfonos no se pierde, tampoco si se va la señal. Si el teléfono no deja guardar, el aviso lo dice.
- Pantalla: fecha y hora en iPhone, foco del teclado visible, contraste de los días no disponibles.
- Archivos: `sitio/`, `functions/`, `herramientas/`, `documentos/cuestionario-vicente.md`, `ia/CUESTIONARIO.md`, `DESIGN.md`, `README.md`, `pruebas/`.
- Verificación: `pruebas/servidor.mjs` (1,200), `pruebas/preguntas.mjs` (182), `pruebas/cuestionario.mjs` (47), `pruebas/contrataciones.mjs` (86), `pruebas/contratar.mjs` (85) y `pruebas/verificar.py`. Nueve revisiones independientes antes de corregir y dos después; una probó el dinero con miles de operaciones cruzadas al azar y nunca se vendió un día dos veces. `pruebas/navegador.js` se actualizó y no se corrió, porque en este equipo no hay navegador.
- Pendiente: la versión final del cuestionario, que va en la siguiente entrada; el PDF para imprimir es de la versión anterior.

## 2027-01-01 · Formularios de contratación completos y contratos de varios días
- Agente: Claude Code
- Solicitud: Emi, 31/12/2026 y 01/01/2027. Que los formularios de contratación de las dos páginas, sobre todo el de festivales y bares, sean profesionales, completos, minimalistas y sirvan de verdad. Se terminan los arreglos de la revisión del 31/12/2026 que quedaron a medias.
- `/contrataciones/`: pregunta cuándo pagan, orden de compra, exclusividad, grabación y uso de imagen, media hora, y el precio del boleto o la parte de la venta cuando el trato es por porcentaje. Cada dato sale solo si le toca a quien pide. Avisa qué fechas ya no están libres, qué dato falta para dar un precio más exacto y si una fecha es imposible. RFC, código postal y régimen se revisan y hay uso del CFDI. El resumen y la confirmación son la misma lista. Todo habla de tú.
- Fiestas y dudas: lo escrito se guarda mientras no se cierre la pestaña y se borra al mandar. La confirmación repite lo pedido, el correo y qué sigue. Con precio publicado, la cotización parte de ese precio. Al pedir factura se abren sus datos. Junto al botón de pagar dice quién cobra. En Europa el calendario abre en la temporada en que está allá. Si el precio cambia a medio pago, se corrige en todas las monedas.
- Contratos de varios días: una cotización puede llevar hasta 120 días, con un solo total, un anticipo y un saldo. Ningún día vendido lo puede pagar otro cliente. Los plazos se cuentan hasta el primer día y el calendario los marca todos. Tabla nueva `cotizacion_dias`.
- Panel: la cotización nace con los días, el trato, el tiempo, el sonido, el viaje, la grabación, la exclusividad y la moneda que pidieron; con duda, pide elegir la moneda. Los datos de la factura viven con el contrato. Si pagan el saldo después de cancelar, ese dinero se suma a lo que falta devolver. Avisa si un día pedido ya está ocupado, si una presentación fuera de México no tiene días de viaje y si el buzón se está llenando. Para contestar van primero la cotización y el correo.
- Buzón: las dudas y las solicitudes tienen topes aparte. Si se llena, se dice que vuelvan mañana y lo escrito no se pierde.
- Condiciones y aviso de privacidad: con varios días los plazos se cuentan hasta el primero; los datos fiscales se guardan con el contrato; el navegador recuerda lo escrito en los formularios.
- Pantalla: las palmas ya no se enciman en el título en tableta ni en el botón de empresas; letra al doble, foco del teclado, listas y zonas de toque parejas; los títulos en neerlandés ya no se leen pegados; la ciudad del concierto sale en el idioma de la página.
- No se hizo: cobrar en línea después del evento. Si piden pagar a 15, 30 o 60 días o la mitad después, el panel lo avisa junto al anticipo, porque el sitio cobra el saldo antes del evento.
- Archivos: `datos/0005_varios_dias.sql`, `functions/`, `sitio/`, `herramientas/generar.py`, `DESIGN.md`, `README.md`, `pruebas/`.
- Verificación: `pruebas/servidor.mjs` (1,187), `pruebas/preguntas.mjs` (172), `pruebas/cuestionario.mjs` (42), `pruebas/verificar.py` y dos pruebas nuevas que corren la página real contra las funciones reales, `pruebas/contrataciones.mjs` (82) y `pruebas/contratar.mjs` (79). Una segunda revisión del dinero y las fechas, con pagos, cambios y cancelaciones al azar y a la vez, no encontró dos clientes con el mismo día ni devoluciones de más; lo que sí encontró está corregido. `pruebas/navegador.js` se actualizó y no se corrió: en este equipo no hay navegador.
- Visto en el sitio de prueba, a 500, 768 y 1440 de ancho: el cuestionario, los dos formularios, una solicitud de negocio enviada y su confirmación. De ahí salieron estos arreglos del cuestionario: en la lista de respuestas ya se ven completos los precios y lo que falta; un acuerdo abierto desde esa lista también dice «Seguir leyendo» hasta llegar a la respuesta; «Faltan» en plural. En la portada, las palmas caben debajo del título también en tableta, ya revisado en 500 y 768. El formulario de negocios se vio además en francés y neerlandés, y en los otros tres idiomas «Hotel o casino» se dice igual en la púa y en la lista.
- Pendiente: mirar el panel en el sitio de prueba con un dispositivo que ya tenga acceso; correr `pruebas/navegador.js`.

## 2027-01-01 · Cuestionario terminado: no se pierde nada, cuentas claras y todos los precios a la vista
- Agente: Claude Code
- Solicitud: Emi, 01/01/2027. Terminar el cuestionario con las reglas y lo que ya había pedido, revisado y al día, siendo preciso con lo que pidió. Se parte de lo que encontró la revisión del 31/12/2026 y que no se alcanzó a arreglar.
- Dos ventanas: si abre el enlace dos veces, cada una manda lo que sabía que había antes. Si la misma pregunta cambió en las dos, el servidor no la pisa y la pantalla junta los cambios campo por campo. Al volver a una ventana se trae lo contestado en la otra. Antes, la que se quedaba atrás borraba lo de la otra sin avisar.
- Avance: solo cuenta lo que está completo, así que 100 % es que no falta nada. Si envía sin terminar, el mensaje para Emi dice cuántas faltan.
- Cuentas: junto a cada precio dice cuánto paga a sus músicos, también en otra parte de México, en Europa y en un festival. Ya no dice cuánto «queda para ti», porque de ahí salen además los impuestos, el camino y lo demás.
- Precios: las fiestas en la costa y en el resto de México dicen que ya van con hospedaje, que es lo que promete la portada. Se agregó cuánto cuesta una fiesta de más de 150 personas. La tabla que aprueba trae todo lo que contestó: músico de más, hora de más en un bar, parte de entradas o de venta y su mínimo, luces, uso de su imagen, no tocar cerca y el precio de 2028.
- Lo que un negocio puede pedir y no se le preguntaba: si lleva luces y cuánto cuestan; en un festival, un precio por formato, la media hora de más y la parte de las entradas; cuánto cobra si lo graban o usan su imagen; por cuánto tiempo deja de tocar cerca; si tiene editora y lo menos que le acepta. Son 64 preguntas y salen solo las que tocan: quien solo hace fiestas en México sigue contestando 49.
- Detalles: máximo tres donde pide tres; pregunta por un día o un mes puesto en dos listas que se contradicen y por una fecha que ya pasó; en los acuerdos largos el botón baja a la respuesta en vez de saltarla; «Ver tu página» llega a su sección; la foto con toda la banda solo se pide a quien la ofrece; con letra grande ya no se encima el precio ni se parten palabras; el correo se lee como lo escribió, las respuestas empiezan con mayúscula y el «%» no se queda solo.
- Lo que se le promete: lo personal ya no dice que «solo» lo lee Claude, porque las respuestas están en la cuenta de Emi y eso no lo puede asegurar la página. Dice lo que sí cumple: lo lee Claude, se guarda en la cuenta de Emi, no le sale en su panel, no se publica y se borra de ahí a más tardar 60 días después. Cada respuesta personal se borra 25 días después de enviada o de su último cambio; la que nunca contestó la puede contestar todavía. Tampoco se dice ya que quien contrata recibe su teléfono un día antes, porque nada lo mandaba.
- Panel: avisa, antes de encender los cobros, que en línea no se suma lo de más de 150 personas.
- Archivos: `sitio/assets/js/preguntas.js`, `sitio/assets/js/cuestionario.js`, `sitio/assets/js/panel.js`, `sitio/assets/css/panel.css`, `functions/_cuestionario.js`, `functions/api/cuestionario.js`, `functions/api/panel/cuestionario.js`, `herramientas/cuestionario.mjs`, `documentos/cuestionario-vicente.*`, `ia/CUESTIONARIO.md`, `README.md`, `pruebas/`.
- Verificación: `pruebas/preguntas.mjs` (172), `pruebas/servidor.mjs` (1,037), `pruebas/verificar.py` y la prueba nueva `pruebas/cuestionario.mjs` (42), que contesta las 64 de principio a fin contra las funciones de verdad, en dos ventanas y sin conexión. `pruebas/navegador.js` se actualizó y no se corrió: en este equipo no hay navegador. Por lo mismo, el PDF de la hoja se hizo esta vez con otra herramienta, con las mismas preguntas y otro acomodo; `herramientas/cuestionario.mjs` lo vuelve a hacer como antes.
- Pendiente: correr `pruebas/navegador.js`; que Vicente conteste.

## 2026-12-31 · Cuestionario más breve y claro, formularios de contratación completos y DESIGN.md
- Agente: Claude Code
- Solicitud: Emi, 31/12/2026. En el cuestionario, quitar el aviso repetido en cada pregunta y la introducción larga; que se pueda agregar un comentario en cualquier pregunta; quitar respuestas como «que me pregunten», porque los tratos se cierran en la página; que se guarde el avance por si se sale; y hacerlo ordenado, claro, completo, con porcentajes, cifras y cuentas. Que los formularios de contratación de las dos páginas, sobre todo el de festivales y bares, sean profesionales, simples, sólidos y completos, con un `DESIGN.md`. Y revisar a fondo que se cumpla todo lo pedido.
- Cuestionario: entrada de tres renglones. Lo personal lleva solo un candado, que al tocarse explica quién lo lee. Una pregunta por pantalla, con su parte, su número y el porcentaje a la vista. Un comentario opcional en todas. Todas las respuestas son una decisión, con cifras o porcentajes; ya no hay «que me pregunten» ni «lo platicamos». Mientras escribe un precio ve cuánto sale por hora y cuánto le queda después de pagar a sus músicos, y cada porcentaje se convierte en pesos con su propio precio. Preguntas nuevas: cómo le puede pagar un bar, la noche en Europa, cuánto se suma por el viaje de cada persona y cómo es su semana. Se quitaron o se juntaron las que se repetían. Son 62 y salen solo las que tocan; quien solo hace fiestas en México contesta 49. Al volver a abrir el enlace sigue donde iba, sin pasar por la entrada. La revisión va por partes, plegada, y lleva directo a lo que falta.
- `/contrataciones/`: la solicitud va por grupos (el evento, fecha y horario, la presentación, el pago y el contacto). Pide un día, varios, cada semana o por definir, con el calendario de días ocupados; horario, público, entrada, escenario, sonido, viaje y uso de imagen según quien pide; cantidad con su moneda o porcentaje; y los datos de la factura si la necesita. Se guarda mientras se escribe, señala lo que falta junto a cada campo y lleva al primero, resume lo pedido antes de mandarlo y lo repite al confirmar.
- Fiestas en la portada: mismos pasos y mismos campos, con los plazos de cancelación en tres renglones plegados y el botón siempre junto al total.
- Panel: la solicitud se convierte en cotización con el día, la hora, el lugar, el formato, el tiempo y la moneda que escribieron, en su idioma; el precio se escribe a mano. De la factura solo pide lo que falta. Los saludos ya no proponen una llamada, avisan que va la cotización con el enlace para apartar.
- Servidor: revisa que las fechas de un negocio existan, no hayan pasado y vayan en orden, y que el porcentaje sea de 1 a 100. Las respuestas del cuestionario caben hasta en 200 KB. Se agregó `Strict-Transport-Security`.
- Arreglos: un wifi público que contesta en lugar del sitio ya no se toma como confirmación; el pie ya no tiene enlaces vacíos mientras no haya correo ni teléfono de trabajo.
- `DESIGN.md`: el sistema de diseño en el formato abierto de Google, sin errores ni avisos en su revisor.
- Archivos: `DESIGN.md`, `AGENTS.md`, `README.md`, `sitio/`, `functions/_cuestionario.js`, `functions/api/`, `herramientas/`, `documentos/cuestionario-vicente.*`, `ia/CUESTIONARIO.md`, `pruebas/`.
- Verificación: en curso sobre la vista previa. Hasta aquí, `pruebas/preguntas.mjs` (154), `pruebas/servidor.mjs` (1,027), `pruebas/verificar.py` y el cuestionario en navegador.
- Pendiente: que Vicente conteste y confirme de quién son las fotos; revisar las condiciones publicadas si elige otra regla para cuando se empieza tarde; revisión de las traducciones por alguien que hable cada idioma; probar en un iPhone.

## 2026-12-30 · Página de empresas nueva, fotos enteras y cuestionario completo
- Agente: Claude Code
- Solicitud: Emi, 30/12/2026, en tres mensajes. Que la página se vea más limpia, fresca y profesional sin quitar secciones ni herramientas; que ya no haya fotos recortadas; que «Con banda» muestre una banda; e investigar bien los discos. Después, que la portada se quede como estaba y solo se le quite el recorte; cambiar las fotos de Dahab y Ámsterdam; quitar la foto del acordeón sin poner otra; y rehacer la página de empresas y festivales, que no le gustó. Al final, que el cuestionario pregunte todo de una vez (estrategias, cómo cobra, cómo se mueve, conocerlo), con tono humano, que le diga a Vicente que lo personal solo lo lee Claude y se borra al usarse, y sin aviso de privacidad en el formulario.
- Lo que no se publicó: una primera versión (a1cb6ad) cambiaba la portada por una foto a pantalla completa. A Emi no le gustó y se regresó a la anterior.
- Portada: la misma de antes. En lugar de la figura recortada de Vicente está la cara con estrella de su logotipo. En el resto del sitio las fotos van enteras, en rectángulo, y «Contratar» ya no lleva foto. «Con banda» muestra al grupo completo.
- Ruta: fotos nuevas de Dahab y Ámsterdam, todas con la misma proporción.
- `/contrataciones/`, desde cero. Se elige para dónde lo quieren (festival o foro, hotel o casino, bar o antro, empresa o marca, gobierno o causa, disquera o editora) y cambian el título, el color, la foto, el video y lo que se pregunta. Abajo, dónde lo han programado o sus discos, y una carta corta para pedir la cotización. Cada enlace directo funciona con `?para=`. La imagen para compartir también es nueva.
- Cuestionario: 62 preguntas en doce partes, de las que solo salen las que le tocan; quien solo hace fiestas en México contesta 51. A petición de Emi se quitaron dos de administración, que no van ahí. Se agregó cómo empezó y cómo llegó a Puerto Escondido, qué quiere que sienta la gente, dónde toca (la costa, el resto de México, Europa) y si ya toca cada semana en algún lugar, cómo le llegan las tocadas, dónde lo conocen, meses buenos y flojos, cómo le pagan y cómo decide cuánto cobrar, metas, qué contestar si ofrecen menos, a qué dice que no, cómo viaja y qué hacer si algo sale mal. Cada pregunta dice si sale en su página o si solo la lee Claude y se borra. Cada foto se le pregunta una sola vez.
- Lo que se le promete se cumple: lo personal no llega al panel; solo se vuelve a ver en el teléfono donde se escribió y hasta que se envía, así que abrir el mismo enlace en otro aparato no lo enseña; se borra desde el panel al usarse o solo, 25 días después de enviarlo; lo borrado no vuelve a entrar aunque quede una pestaña abierta; y el respaldo mensual ya no incluye esa tabla. Cómo se lee y se borra está en `ia/CUESTIONARIO.md`.
- Arreglos: el título de `/contrataciones/` se medía mal al cambiar de idioma y en el teléfono podía salirse; el panel no abría con un cuestionario guardado por una función sin importar. En computadora, mientras los cobros están cerrados, la frase de la portada caía sobre la ola y no se leía; en teléfono la ola cortaba la estrella. La barra de abajo ya no sale encima de la propina y lleva al correo o a la confirmación. El aviso de correo mal escrito dice cómo va. Al mandar una duda, la confirmación se ve desde arriba. La nota de la propina dice quién cobra, en los cuatro idiomas. En las propuestas, sonido y hospedaje llegan al panel con palabras («Lo ponen ellos») y no con un «Sí». A la foto de Mallorca se le quitó de la orilla el brazo de otra persona, sin retocar nada más.
- Arreglos de la última revisión. En `/contrataciones/`, en tableta el botón del video ya no tapa la cara y la foto manda; al cambiar de opción el título siempre se lee; el título ya no se sale al pasar al neerlandés; y la dirección recuerda lo que se eligió. En el panel, a quien dejó correo se le puede mandar por correo la cotización, los recordatorios y los avisos, no solo por WhatsApp, y el saludo a un negocio habla de su solicitud. En el cuestionario, bares que pagan con parte de la venta, horarios de noche, el sonido y las canciones nuevas en la tabla que aprueba, la hora extra en Europa y lo que cobra en otros países, sin preguntar dos veces el descuento por varias fechas, y las fotos enteras. Lo que se escribe sin conexión en una pregunta personal ya no se pierde, lo que se desmarca sí se quita, y lo que se contestó desde dos aparatos no se abre en ninguno.
- Otra revisión, solo de lo que cambió, con cada hallazgo reproducido. En el cuestionario, marcar y desmarcar algo en una respuesta personal ya enviada la borraba entera; lo escrito se perdía si el enlace había vencido; y la tabla de precios no decía la hora extra en Europa ni en qué formatos no lleva su sonido. En `/contrataciones/`, al abrir con `?para=bar`, casino o disquera el título tardaba en leerse. En el panel, el saludo a un negocio vuelve a decir que es de Vicente Diablo.
- Se quitó de la entrada del 01/12/2026 un dato privado que no debía estar en un archivo público.
- Discos: se agregaron Dirt Surf (reggae), del 26/12/2026, y Me dicen El Diablo, de 2024. Datos, portadas y avances de Apple Music. Los dos ofrecen solo Apple Music porque no se pudo confirmar su enlace exacto de Spotify.
- Procedencia de las fotos nuevas, todas ya publicadas: escenario verde, de la galería de The Latin Experience (thelatinxperience.com), 2024; traje, de su Linktree; bajo, de su canal de YouTube; retrato en blanco y negro, de su ficha en el Amsterdam Dance Event; México Canta, de la portada de ese sencillo; Dahab, Ámsterdam y la banda completa, de videos suyos. Que la calle sea de Ámsterdam se tomó de las etiquetas de su video y falta que lo confirme. No se retocó a ninguna persona.
- Se quitaron las imágenes que ya no se usan. Siguen en el historial.
- Archivos: `sitio/`, `functions/`, `herramientas/`, `documentos/cuestionario-vicente.*`, `ia/CUESTIONARIO.md`, `pruebas/`, `AGENTS.md`, `README.md`.
- Verificación: `pruebas/servidor.mjs` (1,023), `pruebas/preguntas.mjs` (169), `pruebas/verificar.py` y `pruebas/navegador.js` contra la vista previa. `/contrataciones/` mirada con sus seis opciones en siete tamaños, de 320 a 1920 px, y en los cuatro idiomas; el contraste del título se midió sobre el cielo y pasa de 4.5. Tres lectores revisaron el cuestionario, después tres revisores la portada, el cuestionario y el código, y al final otros cinco todo junto, con quien comprobó cada hallazgo; se corrigió lo confirmado.
- Pendiente: que Vicente conteste, diga quién tomó cada foto y si se pueden usar, y confirme lo de Ámsterdam; poner en las condiciones a qué dice que no, cuando lo conteste; una revisión de las traducciones por alguien que hable cada idioma.

## 2026-12-30 · Cuestionario para fiestas y negocios, y todo se pide por la página
- Agente: Claude Code
- Solicitud: Emi, 30/12/2026: que las preguntas para Vicente contemplen bien a las personas y también a antros, bares, festivales y demás; quitar de la página su WhatsApp y su número; quitar «Para anunciarlo»; que todas las contrataciones se gestionen por la página.
- Cuestionario: 46 preguntas en doce partes. Fiestas y eventos, bares con hoteles y casinos, festivales, y empresas con gobierno van por separado, y solo se contesta lo que toca según con quién trabaja. Se agregaron cuánto cobra una noche y si cambia en hotel, casino, otra parte de México o Europa; cómo le paga un bar; con cuántos va a un festival, desde cuánto y qué pide; empresas, gobierno y causas; fechas en que cobra más y en qué; serenatas; días de aviso; qué no hace; cómo trabaja en Europa; y de quién son sus canciones. La tabla de precios junta todo para que la apruebe. Ningún teléfono viene escrito.
- Panel: los precios de fiestas pasan al formulario y los de negocios salen como notas. Antes de encender los cobros avisa si algo de lo que contestó no lo cuida la reserva en línea (días de aviso, días en que no toca y fechas altas).
- Página: sale «Escríbele por WhatsApp» y el teléfono de Vicente de la portada, los textos legales, la cotización y los datos para buscadores. En su lugar está `/contacto/`, «Dudas y aclaraciones», que llega al panel. En `/contrataciones/` se quitó «Para anunciarlo». El teléfono que se le pide a quien contrata se conserva para contestarle.
- Condiciones, aviso de privacidad y contrato: el medio de contacto es la página; quien contrata puede anunciar esa fecha con su nombre, logotipo y foto; y si pide por escrito que no se publique nada, Vicente no publica.
- Archivos: `sitio/`, `functions/`, `herramientas/`, `documentos/`, `pruebas/`, `README.md`.
- Verificación: revisión independiente de las preguntas (tres lectores) con sus hallazgos corregidos; `pruebas/preguntas.mjs` (127), `pruebas/servidor.mjs` (982), `pruebas/verificar.py` y el recorrido completo del cuestionario en 320, 390 y 1280 px.
- Pendiente: un teléfono y un correo de trabajo para aclaraciones, que la ley pide mostrar antes de cobrar; las respuestas de Vicente; y fotos y diseño, que van en la siguiente entrada.

## 2026-12-29 · Segunda revisión: arreglos después de publicar
- Agente: Claude Code
- Solicitud: Emi, 29/12/2026: que funcione absolutamente todo y publicarlo cuando esté listo.
- Cómo se hizo: otra revisión independiente (seis revisores y tres que comprobaron cada hallazgo), en parte sobre la versión recién publicada. Se corrigió lo que seguía en pie.
- Panel: al cancelar una cotización sin pagar vuelve a decir qué pasó. Un dispositivo con la pantalla vieja ya no revive un contrato que otro canceló ni perdona un saldo que se dejó por cobrar. «Nueva cotización» empieza vacía. Una temporada en Europa queda como agregada. Si la factura del saldo se anula a mano en Stripe, se puede mandar otra. Si alguien pide factura fiscal, dice qué datos pedirle.
- Sitio: después de pagar, la portada ya no dice que ese día está ocupado. En `/contrataciones/`, los botones que llevan al formulario lo abren otra vez después de mandar una propuesta, y «Mandar otra» ya no conserva datos del evento anterior. Importes de la reserva parejos a la derecha, cotización centrada en tableta y cuestionario sin desbordes con la letra al doble.
- Condiciones de contratación: resumen en inglés, neerlandés y francés. El saldo se describe como enlace de pago, no como factura.
- `README.md`: cómo regresar a la publicación anterior.
- Archivos: `sitio/`, `functions/`, `herramientas/generar.py`, `pruebas/servidor.mjs`, `README.md`.
- Verificación: `pruebas/servidor.mjs` (965, once nuevas), `pruebas/preguntas.mjs` (90), `pruebas/verificar.py` y `pruebas/navegador.js` contra la vista previa.
- Pendiente: si una devolución falla en el banco del cliente, el panel no lo dice; se ve en Stripe. Es poco frecuente. Lo demás, en las entradas siguientes.

## 2026-12-29 · Publicación de la página para negocios y los cobros
- Agente: Claude Code
- Solicitud: Emi, 29/12/2026: dejar todo hecho, conectado y funcionando; publicarlo cuando esté listo.
- Publicación: PR 14 (ef3ec6e) en https://vicente-diablo.pages.dev, desde `publicar-cloudflare.yml`. Los 87 archivos publicados son iguales a los de `main`. Se aplicaron las migraciones `0003_operacion.sql` y `0004_propuestas.sql`. Los cobros reales siguen apagados.
- El enlace del cuestionario que ya existía abre las preguntas nuevas y vence el 23/02/2027. No había respuestas anteriores.
- Archivos: `CHANGELOG.md`.
- Verificación: `pruebas/navegador.js` contra la vista previa → aprobado (326). Ahí se pagaron con la tarjeta de prueba de Stripe una reserva y dos propinas. En producción, 21 direcciones con la respuesta esperada, cinco pantallas sin errores ni desbordes, y una propuesta de prueba que llegó a la base y se borró. Los datos de prueba del día también se quitaron de la vista previa. No se probó en Safari, en teléfonos físicos ni con dinero real.
- Pendiente: lo de la entrada siguiente.

## 2026-12-29 · Página para negocios, cobros completos y cuestionario
- Agente: Claude Code
- Solicitud: Emi, 29/12/2026: auditar todo; que funcione cada botón; dejar todo listo para operar; configurar Stripe; títulos y redacción sin aspecto de plantilla y sin dos puntos de más; un cuestionario para Vicente completo y claro; que se vea bien en cualquier pantalla, simétrico y limpio; y una página más profesional para casinos, antros, bares, festivales y disqueras. Autoriza publicar cuando esté listo.
- Página nueva `/contrataciones/`: videos, dónde lo han programado, formatos, sus discos, material para anunciarlo y un formulario que pide lo que toca a cada quien (festival, casino u hotel, bar o antro, marca, disquera). No publica precios. Sustituye a `/prensa/`, que redirige, y se llega por el menú, por la portada, por «Contratar» y por el pie. Un telón de papel cierra una página y abre la otra; con movimiento reducido es un enlace normal.
- Portada:
  - Títulos y textos reescritos en los 4 idiomas. Contratar es solo para fiestas particulares, y los negocios tienen su puerta.
  - Formato de trío. El calendario cierra los días de viaje de cada zona y abre Europa solo en temporada; al tocar un día tachado dice por qué.
  - Márgenes, columnas y tarjetas parejas; cuatro formatos en dos renglones; menú en un solo renglón.
- Panel:
  - «Propuestas»: se contestan por WhatsApp o correo, se vuelven cotización, se marcan como atendidas o se borran. Al crear la cotización, la propuesta queda atendida sola. Se borran solas a los 12 meses.
  - Avisos al teléfono, cifrados y sin terceros, de propinas, reservas, pagos y propuestas. Se activan en Ajustes.
  - Devoluciones y reclamaciones de Stripe a la vista. Recordatorios del saldo. «Comprobar» revisa cuenta, permisos y webhook sin encender los cobros.
  - Cancelar a última hora deja el saldo por cobrar; el cliente puede pagarlo desde su enlace, y mientras deba no se borran sus datos.
  - Del cuestionario se pasan los precios al formulario y los días a la agenda.
- Cuestionario de Vicente: 39 preguntas en nueve partes, una por pantalla; las que no le tocan no salen. Contrataciones, horas, sonido, precios por formato y zona, con quién toca y cuánto cambia, noches fijas, festivales, trato, imagen y música, agenda, viajes, papeles, contacto y permisos. Calcula su tabla de precios para que la apruebe o corrija, y guarda el texto que aceptó y el día.
- Contratos y dinero:
  - Al cancelar, el panel pregunta quién canceló, calcula lo que toca devolver según las condiciones y lo deja por atender hasta que se devuelve. Un contrato con el anticipo devuelto no cambia de fecha ni cobra el saldo.
  - Los pagos por transferencia o en efectivo se anotan con «Ya me pagó por fuera»; si había factura, se cierra.
  - Quién pone el sonido se elige con los precios, se dice antes de pagar y queda en el contrato.
  - El domicilio de Vicente se escribe en el panel y sale en la reserva, en las cotizaciones y en los textos legales. Antes de encender los cobros reales, el panel dice qué falta.
- Condiciones y aviso de privacidad, vigentes desde hoy: qué se guarda de una propuesta y por cuánto tiempo, qué pasa si no se paga el saldo, enfermedad o accidente comprobados, y cómo se cuentan los daños cuando ya hubo bonificación (LFPC, art. 92 Ter).
- Stripe, cuenta «Sistemas Digitales», con autorización de Emi: marca, nombre y prefijo del estado de cuenta (`SISDIG`), recibos y facturas en español con la nota de que no son un CFDI, sin conversión automática de moneda, métodos de pago, depósitos semanales y siete eventos en el webhook. En los cargos de este sitio aparece «SISDIG VICENTE DIABLO». Los cobros reales siguen apagados.
- Contrato y cotización modelo: trío, enfermedad o accidente, saldo sin pagar, espera y descarga, transmisiones y uso de voz e imagen con inteligencia artificial.
- Se quitó `sitio/images/vicente-live-celular.webp`, que ya no se usaba.
- Archivos: `sitio/`, `functions/`, `datos/0003_operacion.sql`, `datos/0004_propuestas.sql`, `herramientas/`, `documentos/`, `pruebas/`, `.github/workflows/publicar-cloudflare.yml`, `README.md`.
- Verificación: `pruebas/servidor.mjs` (953), `pruebas/preguntas.mjs` (90), `pruebas/verificar.py` y `pruebas/navegador.js` en local y contra la vista previa. Ahí se pagó una reserva con la tarjeta de prueba de Stripe, de punta a punta: anticipo, fecha apartada, contrato y botón del saldo. Seis revisiones independientes (botones, textos, pantallas, servidor, legal y operación), con sus hallazgos corregidos. Medido en 13 anchos, de 320 a 1920 px, y en los 4 idiomas. No se probó en Safari ni en teléfonos físicos, ni un cobro con dinero real.
- Pendiente: que Stripe confirme por escrito que acepta cobrar por encargo del músico, o una cuenta a nombre de Vicente; sus respuestas, sus precios, su domicilio y quién pone el sonido; y encender los cobros. Las noches fijas necesitan otro modelo de contrato.

## 2026-12-25 · Cuenta de Stripe activa y permisos de Cloudflare
- Agente: Claude Code
- Solicitud: Emi, 25/12/2026: ya terminó lo de Stripe; resolver con su autorización qué hacer con la otra credencial de Cloudflare.
- Stripe: avisó por correo que la cuenta ya puede cobrar y que los depósitos al banco empiezan cuando termine su revisión. La llave real y el webhook, con sus tres eventos, ya estaban puestos desde el 22/12/2026. Los cobros siguen apagados.
- Cloudflare: la credencial del entorno de trabajo queda como respaldo y solo para publicar (Workers, Pages, D1, KV, R2, compilaciones y rutas). Pierde facturación, dominios, correo, accesos y la creación de llaves. No cambia su valor.
- Archivos: `README.md` («Qué falta para cobrar»), `CHANGELOG.md`.
- Verificación: 51 consultas a los proyectos de la cuenta respondieron bien después del cambio; se creó, programó y borró un programa temporal. En producción `/api/estado` responde `abierto: false`. No se comprobó la cuenta real desde el sitio: el panel lo hace al encender los cobros.
- Pendiente: recibos por correo y datos públicos en Stripe, respuestas y precios de Vicente, y encender los cobros.

## 2026-12-25 · Publicación de la auditoría
- Agente: Claude Code
- Solicitud: Emi, 25/12/2026: publicarlo cuando esté listo y encargarse de lo de Cloudflare. El repositorio sigue público por ahora, por decisión de Emi.
- Publicación: PR 11 (cef8476) en la vista previa y en https://vicente-diablo.pages.dev, desde `publicar-cloudflare.yml`. Los 77 archivos publicados son iguales a los de `main`. No hubo migraciones nuevas. Los cobros reales siguen apagados.
- Llave de publicación: el secreto `CLOUDFLARE_API_TOKEN` solo podía leer y Cloudflare rechazaba la subida. Con autorización de Emi quedó con dos permisos, Pages: Edit y D1: Edit, solo en su cuenta. Desde ahora cada cambio en `main` se publica solo.
- En la base de producción: la ciudad del concierto del 18/02/2027 pasa de «La Haya» a «Den Haag», y el enlace del cuestionario que ya existía vence el 23/02/2027.
- Archivos: `CHANGELOG.md`.
- Verificación: `node pruebas/navegador.js` contra la vista previa → aprobado (252), más la reserva real de prueba (1). Con la tarjeta de prueba de Stripe se pagó un anticipo de $4,750 MXN, que apartó la fecha, y una propina de €10. Producción revisada a 390, 1280 y 1440 px en tres idiomas, sin errores; 18 direcciones con la respuesta esperada.
- Pendiente: que Vicente conteste el cuestionario, y los pasos de README, «Qué falta para cobrar».

## 2026-12-25 · Auditoría de fondo y arreglos
- Agente: Claude Code
- Solicitud: Emi, 25/12/2026: «audítame de fondo la página»; publicarlo cuando esté listo.
- Cómo se hizo: seis revisores por separado (donar y contratar, pantallas, accesibilidad y velocidad, textos y hechos, seguridad y datos, que lo encuentren y lo contraten) y otro que comprobó cada hallazgo. Quedaron 53. El único que cambiaba dinero: quien escribía su cantidad y luego elegía otra moneda veía otro número (200 pasaba a 1,000).
- Cambios en el sitio:
  - Donar: la cantidad escrita se respeta al cambiar de moneda. «200.» y «200,» se aceptan.
  - Contratar: por WhatsApp se puede preguntar sin elegir día. Si algo falla, el aviso lleva a WhatsApp con el mensaje listo. El teléfono pide la clave de país y en español completa la de México. Antes de pagar se dice qué incluye el precio y qué se pierde si se cancela, en los 4 idiomas.
  - Cotización: enseña hasta cuándo vale, deja volver a cambiar día, lugar o moneda, distingue la vencida y sigue el idioma elegido. En español ya no se llama «factura» al cobro del saldo.
  - Una portada por idioma (`/es/`, `/en/`, `/nl/`, `/fr/`) con su título, descripción e imagen al compartirse, para que los buscadores no guarden una sola versión con idiomas mezclados. El mapa del sitio y `/prensa/` también quedaron completos.
  - Prensa: enlaces a su música y sus redes, y promete solo lo que hay. Las canciones compartidas dicen con quién.
  - Su historia: se quitó una frase sobre sus primeras monedas, que no consta. El transporte público y el Conservatorio vienen de `recuperado/2026-11-18/texto-renderizado/epk.txt`, no de la biografía actual de Spotify, como decía la entrada del 24/12.
  - Pantallas: Vicente se ve completo en teléfonos altos y en monitores anchos, nada se sale con la letra al 200 %, el cartel impreso sale entero, y hubo arreglos de teclado, contraste y lector de pantalla.
- Cambios en contratos y datos:
  - Una contratación pagada se puede mover de día, hora o lugar desde el panel: se conserva lo pagado y la factura del saldo se anula y sale otra.
  - Las cotizaciones del panel valen 30 días y a más tardar hasta un día antes del evento.
  - Al anunciar un concierto se bloquean los días de viaje de antes y después.
  - Las reservas que nadie pagó se borran a los 30 días, y el panel borra los datos de quien lo pide. El aviso de privacidad lo dice.
  - El panel pregunta a Stripe antes de decir que un saldo venció y avisa si Stripe pausa la cuenta. Avisa cuando alguien aparta desde el sitio y cuando Vicente corrige una respuesta.
  - El enlace del cuestionario vence a los 60 días y se puede cerrar. El que ya existe sigue sirviendo.
  - La sesión del panel dura 365 días sin usarse, en lugar de 180.
- Publicación automática: `publicar-cloudflare.yml` publica también la vista previa desde las ramas `claude/…`. Producción sigue saliendo solo de `main`.
- Segunda revisión, ya sobre estos cambios, con cinco revisores (dinero, panel, sitio público, textos y cobertura de los 53 hallazgos). Lo confirmado se corrigió:
  - Dinero: antes de borrar una reserva sin pagar se pregunta a Stripe si alguien la pagó. Si dos dispositivos cambian o cancelan el mismo contrato, el segundo ve que ya cambió en lugar de pisarlo. Un pago que nadie había registrado queda a la vista al cancelar. A quien pagó y se quedó sin fecha se le puede poner otra y le llega la factura de su saldo.
  - Panel: distingue «no se guardó» de «se guardó y no se pudo releer» y de «se cortó y no se sabe». Con los cobros apagados no propone mandar un enlace que no cobra. Quien cotizó un día que después se ocupó sigue en «Por atender». Pregunta por los saldos que vencen en 21 días, los mismos que anuncia, para no recordarle a quien ya pagó. Un enlace de mapa como lugar ya no ensancha la pantalla. Diez detalles más de textos y avisos.
  - Sitio: la cotización abre en iOS 15.0 y Chrome 92; las portadas en inglés, neerlandés y francés llegan con su moneda, sus cantidades y su botón, también sin JavaScript; el enlace de WhatsApp junto a un error lleva lo que diga el formulario al tocarlo; al recargar o regresar, cada quien queda a la altura en que estaba; el importe se ve completo con la letra al 200 %; «1er» en francés.
  - Textos: al resumen de cancelación le faltaba decir que se descuentan gastos ya hechos con terceros, como dicen las condiciones. Las reservas sin pagar se borran a los 30 días con cualquier visita, aunque nadie abra el panel. El cuestionario pide el precio de la costa con hospedaje y comidas incluidos, que es lo que promete el sitio. Las condiciones ya no prometen viaje, hospedaje y comidas en una cotización que diga otra cosa.
  - Hechos: «buena parte de su serie de videos» en Mallorca pasa a «parte»: la fuente es su capítulo 14 (https://www.youtube.com/shorts/V-b9WLSceIc). El video de Dahab es https://www.youtube.com/shorts/giDge_xRels. Los dos datos se agregaron al cuestionario para que Vicente los confirme.
- Tercera revisión, solo sobre lo anterior, con dos revisores (dinero y panel; sitio y textos). Ocho hallazgos, todos corregidos y casi todos con prueba nueva:
  - Cancelar con la pantalla vieja ya no borra un cambio de fecha hecho desde otro dispositivo, y si Stripe falla a la mitad no queda cancelada.
  - Una cotización vencida cuyo día se ocupó sigue en «Por atender». Tras «se guardó, pero la pantalla no se actualizó», el panel vuelve a leer al cambiar de apartado. Si se corta la conexión al entrar, lo dice así.
  - Con la letra muy grande, el precio de cada formato baja de renglón en lugar de encimarse con su nombre.
  - El trato que Vicente confirma en el cuestionario menciona, como las condiciones, los gastos ya hechos con terceros.
- Archivos: `sitio/`, `functions/`, `herramientas/generar.py`, `pruebas/`, `.github/workflows/publicar-cloudflare.yml`, `README.md`, `documentos/REVISION-JURIDICA.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (610), y detecta 61 de 61 fallas puestas a propósito; `node pruebas/navegador.js` contra el sitio completo en este equipo, con base propia y Stripe simulado → aprobado (249); panel y páginas públicas revisados con capturas a 390 y 1280 px.
- Pendiente: antes de encender los cobros, decir en el sitio quién pone el sonido, con lo que Vicente conteste (README, «Qué falta para cobrar»).

## 2026-12-25 · Cuestionario corto
- Agente: Claude Code
- Solicitud: Emi, 25/12/2026: un cuestionario natural, sencillo y corto, con lo esencial para la página, y ver las preguntas antes de mandarlo. Los precios los contesta Vicente ahí. Emi confirma que no hay exclusividad con ninguna agencia.
- Cambios:
  - De 31 preguntas a 12: su historia, formatos, sonido, precio en la costa, en el resto de México y en Europa, días ocupados, el trato con quien lo contrata, factura, correo y domicilio, dónde ha tocado y crédito de las fotos. Se revisó desde tres ángulos por separado: contestarlo en el teléfono, qué dato necesita de verdad el sitio y que nada diga algo inexacto.
  - Los precios se piden como los publica el sitio: el total que paga quien contrata, con viaje incluido. Solo se pregunta por los formatos que marcó. La nota del panel, que pedía sumar el viaje, ya no lo duplica.
  - El trato se resume igual que las condiciones publicadas, con los cinco días para arrepentirse y lo que toca si cancela Vicente, y enlaza el texto completo. Se guarda lo que se le mostró junto con su respuesta, y el panel avisa si no lo aceptó.
  - «¿Das factura?» distingue si está dado de alta, porque de eso depende qué falta. `documentos/REVISION-JURIDICA.md` explica quién emite el CFDI, con fuentes oficiales y dos puntos por consultar al SAT.
  - «Saltar» ya no llama más que contestar.
  - Página de gracias por la propina, en 4 idiomas: dice que se recibió la propina para Vicente; antes decía que ya iba con él.
- Archivos: `sitio/assets/js/preguntas.js`, `sitio/assets/js/cuestionario.js`, `sitio/assets/js/panel.js`, `sitio/assets/css/panel.css`, `sitio/assets/js/textos.js`, `documentos/REVISION-JURIDICA.md`, `pruebas/navegador.js`, `pruebas/servidor.mjs`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (465); `VD_RESERVA=1 node pruebas/navegador.js` contra la vista previa → aprobado (192), con una prueba nueva que contesta el cuestionario completo a 390 px; se repitió después de la redacción final.
- Publicación: PR 9 fusionado en `main` (1ecc417) y desplegado en https://vicente-diablo.pages.dev; los archivos publicados son iguales a los de `main`. Se creó el enlace del cuestionario, que reemplaza a los anteriores. Los cobros reales siguen apagados.
- Pendiente: que Emi lo apruebe y lo mande, y que Vicente lo conteste.

## 2026-12-24 · Publicación del sitio nuevo y correcciones de hechos
- Agente: Claude Code
- Solicitud: Emi, 24/12/2026: «continúa y publícalo cuando esté listo».
- Publicación: PR 7 fusionado en `main` (930be4a). En este orden: respaldo de la base de producción, migración `0002_reservas.sql`, despliegue a https://vicente-diablo.pages.dev y concierto del 18/02/2027 en Musicon. Los cobros reales siguen apagados: propina y contratación llevan a WhatsApp.
- Correcciones que pidió la comprobación independiente de los hechos:
  - «En cartel» pasa a «En el programa de», con ciudad y año: las fuentes prueban que estuvo anunciado, y dos de las tres fechas ya pasaron.
  - Música al carrer es «el ciclo de verano» de Pollença: lo presentaron el Ayuntamiento y la asociación de músicos, no solo el Ayuntamiento.
  - Los datos para buscadores ya no lo dan por originario de Puerto Escondido.
- Se suma en `/prensa/` una cita de la guía Fodor's sobre la banda del Foro Atemoztli. La leyeron textual dos revisores por separado («the talented house band fronted by Vicente "El Diablo"»); el elogio es a la banda y así se dice. Cambia lo anotado en la entrada anterior.
- Con la letra del teléfono al 150 o 200 %, el monto se ve entero y la moneda baja de renglón. Terminó la revisión independiente (diseño, accesibilidad, textos y funcionamiento, cada una con verificador aparte): no queda ningún hallazgo confirmado sin atender.
- El cartel para imprimir lleva ahora el logotipo: decía la frase y el código, pero no su nombre.
- Cuestionario: pregunta por Los Tucanes de Tijuana en Ámsterdam (visto solo en una publicación propia; no se publica hasta confirmarlo).
- Archivos: `sitio/`, `herramientas/generar.py`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (462); `VD_RESERVA=1 node pruebas/navegador.js` contra la vista previa → aprobado (182) antes de publicar; producción revisada a 390 y 1440 px, sin errores, y 16 direcciones con la respuesta esperada; cartel revisado en A4 y carta.
- Pendiente: lo que solo pueden dar Emi y Vicente (cuenta de cobro, precios, facturación, rider, fotos con crédito, agencia en Países Bajos).

## 2026-12-24 · Marcas, empresas y festivales, y arreglos de accesibilidad
- Agente: Claude Code
- Solicitud: Emi, 24/12/2026: «Busca que te contraten no solo personas, y velo más como marcas, empresas, festivales, etc»; «continúa y publícalo cuando esté listo».
- Cambios:
  - Contratar empieza con «¿Quién invita?»: fiesta, marca o empresa, festival o foro. Una marca ve el precio, paga la mitad ahí mismo y, si lo necesita, pide cotización por WhatsApp. Un festival ve el precio como referencia y manda su propuesta por WhatsApp con el mensaje listo, sin exigir día. `/?quien=festival#contratar` llega con la respuesta elegida.
  - Página `/prensa/` en 4 idiomas: biografía corta y larga para copiar, próximas fechas, videos en vivo, escenario, logotipo para descargar y fotos por WhatsApp. `/epk` lleva ahí. Las fotos en alta no se ofrecen para descarga hasta tener el permiso y el crédito de quien las tomó.
  - Atajo a contratar en la primera pantalla del celular, que además dice qué toca; marcas y festivales en la descripción del sitio y en la última parada del viaje.
  - Para empresas: aviso de pedir cotización o CFDI antes de pagar (sin prometerlo: falta que Vicente y el contador lo confirmen), y de que grabar o usar su imagen en una campaña se acuerda aparte, como ya decían las condiciones. Las condiciones aclaran quién paga lo que el lugar cobre por recibir proveedores de fuera.
  - Cuestionario de Vicente: su historia con los datos nuevos, para que los confirme, y una pregunta sobre marcas y festivales.
  - Respaldo comprobable, con enlace a cada fuente, en contratar y en prensa: su ficha en el Amsterdam Dance Event 2026, el ciclo municipal Música al carrer de Pollença (nota del 24/05/2024) y Musicon (18/02/2027). Dice «En cartel», no «ha tocado», porque Musicon es una fecha por venir. La ruta y la biografía usan los mismos datos.
  - «México Canta» lleva el año (2022) para no confundirla con el concurso oficial del mismo nombre, donde no consta que participara.
  - Condiciones: si quien contrata es empresa y debe retener impuestos, se dice antes de pagar y queda en la cotización.
  - Cuestionario: se pregunta por clientes que se puedan nombrar y por agencia o exclusividad (TLX lo anuncia en Países Bajos).
  - No se usó una cita de la guía Fodor's porque su página no se pudo abrir para confirmarla.
  - Decisiones apoyadas en una investigación con fuentes (compras de empresas, 16 páginas de artistas y usabilidad): el precio se queda a la vista para todos, la pregunta es sobre el evento y viene contestada, y no se publican porcentajes de ventas, clientes ni reseñas sin respaldo.
  - Accesibilidad y compatibilidad (16 hallazgos de un revisor aparte, en Chromium, Firefox y WebKit): el video cabe y se puede cerrar con el celular acostado; el teclado de Android no desacomoda la propina; calendario en navegadores de 2023; sin desplazamiento lateral en iOS 15; título separado de los cuernos; muesca del iPhone; foco visible; alto contraste; lectores de pantalla sin repeticiones y con el importe anunciado.
  - `pruebas/navegador.js` corre sus grupos a la vez, espera a que las cosas ocurran en lugar de un tiempo fijo y cubre lo anterior.
- Fuentes de los datos de `/prensa/` y «Sobre él»: biografía de Vicente en Spotify (25 años, transporte público, Conservatorio, países), sus canales de YouTube y perfiles públicos (Maíz d’Elvis, Diablo con Manteca), programa del Amsterdam Dance Event 2026 y musicon.nl.
- Archivos: `sitio/`, `functions/_util.js`, `herramientas/generar.py`, `pruebas/navegador.js`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (462 comprobaciones); `VD_RESERVA=1 node pruebas/navegador.js` contra la vista previa con Stripe de prueba → aprobado (182 comprobaciones); capturas a 320, 360, 390 y 1440 px revisadas.
- Pendiente: publicar. Vicente: confirmar su historia, si da CFDI, qué lleva y qué necesita en el escenario, y el permiso y crédito de sus fotos.

## 2026-12-24 · Correcciones de la revisión independiente del sitio nuevo
- Agente: Claude Code
- Solicitud: Emi, 23 y 24/12/2026: «que esté lista para funcionar y ejecutarse»; «continúa y publícalo cuando esté listo».
- Cambios (cuatro revisores aparte: diseño, accesibilidad, textos y funcionamiento):
  - Dinero: vaciar el monto y pulsar el botón ya no abre un pago de $200; cambiar de idioma no mueve la zona ni el precio de una reserva empezada; quien ya pagó y vuelve lee que su pago se recibió. Volver de Stripe conserva monto, día y lugar.
  - Cifras: se corrigen bien cantidades con coma de miles; mismo formato de moneda y fecha en portada y contratación.
  - Red: si `/api/estado` falla se vuelve a pedir; si Stripe no carga, la pantalla se descubre sola; un disco que falló se puede volver a tocar.
  - Diseño: cabecera compacta desde el primer deslizamiento; en celular el idioma se encoge a su botón al bajar y se abre al subir o tocarlo; la frase del monto ya no toca la ola; Vicente acompaña todo el formulario; fotos de formato, Ámsterdam y Egipto con mejor encuadre; hongos visibles en celular; papel picado con cordón.
  - Textos: frases naturales en 4 idiomas; condiciones y portada dicen lo mismo sobre los cinco días; nota breve de datos junto al formulario; el panel recuerda que el precio incluye traslado, hospedaje y comidas.
- Archivos: `sitio/`, `functions/_pago.js`, `functions/_stripe.js`, `functions/_util.js`, `functions/api/reserva.js`, `herramientas/generar.py`, `pruebas/servidor.mjs`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (462 comprobaciones); capturas a 390, 844, 1100, 1180 y 1440 px revisadas.
- Pendiente: repetir `pruebas/navegador.js` contra la vista previa y publicar.

## 2026-12-24 · El Diablo en todo el sitio, monto libre y reserva en línea con el 50 %
- Agente: Claude Code
- Solicitud: Emi, 23/12/2026: «parece mucho plantilla de IA aún»; que la persona ponga el monto y abajo vayan las sugerencias; jugar más con «El Diablo»; pagar en la moneda del idioma; idioma más visible; más imágenes y mejor puestas; en «Llévalo a tu evento», pagar el 50 % ahí mismo; toque hippie, paradisiaco, chilango y viajero, con hongos; animaciones y vidrio líquido; que funcione en todas las pantallas.
- Cambios:
  - Diseño nuevo a partir de su logo, vuelto a trazar en vectores: sol con cuernos, cola que subraya el monto y une los lugares de su viaje, papel picado, señales como las del metro, palmas, magueyes y hongos. Letra de títulos «Diablo Titular» (Spicy Rice, licencia OFL, con el signo de euro redibujado).
  - Propina: cantidad escrita, cuatro sugerencias en forma de púa, frase y cielo que cambian con el monto (WebGL propio, sin librerías). Pesos en español, dólares en inglés y euros en neerlandés y francés; se puede cambiar.
  - Idioma: botón de vidrio siempre a la vista con los cuatro idiomas.
  - Música: ocho discos con avance de 30 segundos de Apple, tres videos de YouTube (`youtube-nocookie.com`) y sus redes. Nada externo se carga hasta pulsar.
  - Sobre él: seis lugares con foto y datos comprobados. Las fotos salen de sus videos y perfiles públicos; su Instagram es privado y no se usó.
  - Contratar: zona, formato, calendario, precio total y pago del 50 % en la misma sección; el saldo va por factura. Sin precios publicados sigue por WhatsApp.
  - Servidor: `POST /api/reserva`, euros, precios desde el panel, y candado para que un precio de prueba nunca se cobre con la llave real. Panel: tabla de precios con vista previa en tres monedas, reservas del sitio sin pagar y avisos de choque con presentaciones.
  - Mismo aspecto en contratación, gracias, 404, legales, cartel, ícono e imagen para compartir. Legales al día: reserva en línea, euros, teléfono, Apple y YouTube.
- Archivos: `sitio/`, `functions/`, `datos/0002_reservas.sql`, `herramientas/generar.py`, `pruebas/`, `README.md`, `AGENTS.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (461 comprobaciones); `VD_RESERVA=1 node pruebas/navegador.js` contra la vista previa con Stripe de prueba → aprobado (155 comprobaciones: 8 tamaños de pantalla de 320 a 1920 px en 4 idiomas, propina, reserva, cobros cerrados, teclado, movimiento reducido y sin JavaScript); capturas revisadas.
- Pendiente: revisión independiente, pagos de prueba completos y publicación. La tabla `datos/0002_reservas.sql` se aplica antes que el código.

## 2026-12-22 · Sitio nuevo en producción, con los cobros reales apagados
- Agente: Claude Code
- Solicitud: Emi, 22/12/2026: auditar, que todo funcione y publicar («te doy permiso de absolutamente todo»).
- Cambios:
  - PR #4 fusionado. Base de datos de producción creada con `datos/0001_inicial.sql` y sitio publicado en https://vicente-diablo.pages.dev desde `main` (`4f958df`), con `wrangler`.
  - Webhooks de Stripe (prueba y real) con tres eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded` e `invoice.paid`.
  - Corrección hallada en producción: «Encender cobros» encendía aunque la cuenta de Stripe no estuviera activada, porque Stripe sí abre la página de pago y rechaza después la tarjeta. Ahora consulta `charges_enabled` antes de encender. Se apagó al instante; no hubo cobros. A la llave restringida real se le agregó un permiso de solo lectura («Accounts») para esa consulta.
  - PR #5 fusionado y publicado (`f4bf7ae`).
- Archivos: `functions/api/panel/cobros.js`, `sitio/assets/js/panel.js`, `pruebas/servidor.mjs`, `.env.example`, `CHANGELOG.md`.
- Verificación: vista previa con Stripe de prueba → propina de US$10, anticipo de US$600, factura con vencimiento correcto y saldo de US$600 pagados; el panel sumó US$20 y US$2,400. `pruebas/navegador.js` contra la vista previa → aprobado. Producción a 390 y 1440 px → páginas 200, 404 propio, sin errores de consola ni desbordes, botones a WhatsApp, panel y cuestionario abren. `pruebas/servidor.mjs` → aprobado (304 comprobaciones). En producción, encender los cobros con la cuenta sin activar → rechazado con la razón, y el sitio sigue en «cerrado».
- Pendiente: Emi: activar la cuenta de Stripe (datos, banco y términos) y encender los cobros en el panel; llave `CLOUDFLARE_API_TOKEN` en GitHub para publicar solo. Vicente: contestar el cuestionario. Contador: tratamiento fiscal. Falta probar en un iPhone real y que un hablante nativo lea neerlandés y francés.

## 2026-12-22 · Correcciones de la revisión independiente y pagos de prueba completos
- Agente: Claude Code
- Solicitud: Emi, 22/12/2026: «revisa que se cumpla con todo lo que te pedí, y que todo funcione perfecto».
- Cambios (63 hallazgos confirmados por revisores aparte, más 4 de la segunda comprobación):
  - Pago y contratos: la página de gracias y la de cotización confirman el pago aunque el aviso de Stripe tarde; quien paga y se queda sin fecha lo sabe; se cierran las páginas de pago abiertas de un día que se ocupa; `/api/saldo` lleva siempre a la factura vigente; reconoce facturas corregidas en Stripe; botón «Mandar la factura» si alguna no salió; fecha límite que coincide en Stripe y en el sitio. Se apaga Link: la página de pago ya no pide celular ni guardar datos.
  - Panel: avisa si los cobros están apagados, si la fecha ya no está libre o si ese día toca; cierra pagos dobles y devoluciones; se pone al día solo; no deja quedarse sin acceso; deshacer bloqueos.
  - Cuestionario: guarda pregunta por pregunta, sin pisarse entre dos ventanas.
  - Portada y textos en 4 idiomas: datos de la biografía, avisos por caso, importes, encabezado en celulares angostos, funcionamiento en Safari anteriores.
  - Publicación automática solo desde `main`. PDF del cuestionario al día.
- Archivos: `functions/`, `sitio/`, `pruebas/`, `herramientas/generar.py`, `documentos/`, `.github/workflows/publicar-cloudflare.yml`, `README.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (303 comprobaciones); `VD_SIN_PAGO=1 node pruebas/navegador.js` local → aprobado; recorridos del panel, cotización y cuestionario → aprobados. En la vista previa con Stripe de prueba (versión anterior a estas correcciones): propina de US$10, anticipo de US$600, factura y saldo de US$600 pagados, y el panel lo sumó solo.
- Pendiente: repetir los pagos de prueba con esta versión y publicar. Emi: activar la cuenta de Stripe. Vicente: contestar el cuestionario. Contador: tratamiento fiscal de propinas y anticipos.

## 2026-12-22 · Rediseño: donar primero, cotizaciones con enlace y panel propio
- Agente: Claude Code
- Solicitud: Emi, 22/12/2026: auditar a fondo y rehacer el sitio «sin parecer plantilla», minimalista y claro; «donar es lo principal» y casi instantáneo; precios en dólares; panel de administración; facturas; quitar avisos que estorban; investigar qué más aporta. Autorizó todo, incluida la publicación.
- Cambios:
  - Portada nueva en 4 idiomas: la propina es la primera pantalla (US$5, 10, 20 u otra cantidad; también en pesos), con tres cuerdas que vibran y suenan. Después, música, quién es y contratar (tres datos y WhatsApp). Sin preguntas frecuentes, precios de prueba ni avisos sueltos.
  - Servidor con base de datos Cloudflare D1 (`datos/`): propinas con mensaje para Vicente, cotizaciones con enlace propio, anticipo con Stripe y factura del saldo, fecha única por contrato, límite de solicitudes. Los cobros reales nacen apagados y se encienden en el panel.
  - Panel `/panel/` sin contraseñas (enlace de un solo uso por dispositivo): lo recibido, contratos, fechas, presentaciones, cantidades sugeridas y cuestionario de Vicente.
  - Páginas nuevas: `/cotizacion/`, `/cuestionario/` y `/cartel/` (código QR para imprimir). Legales más cortos y con quién cobra.
  - Se retiran el catálogo por regiones, los precios de prueba, el candado anterior y los recursos sin uso (siguen en el historial).
- Archivos: `sitio/`, `functions/`, `datos/`, `herramientas/`, `pruebas/`, `documentos/`, `wrangler.toml`, `.env.example`, `.github/workflows/publicar-cloudflare.yml`, `README.md`, `AGENTS.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/servidor.mjs` → aprobado (235 comprobaciones con Stripe imitado); `VD_SIN_PAGO=1 node pruebas/navegador.js` contra el sitio local con D1 → aprobado; capturas a 390 y 1440 px revisadas.
- Pendiente: probar con Stripe de prueba en la vista previa, revisión independiente y publicar. Emi: activar la cuenta de Stripe. Vicente: contestar el cuestionario. Contador: tratamiento fiscal de propinas y anticipos.

## 2026-12-21 · Los cobros pasan a la cuenta de Stripe de Emi
- Agente: Claude Code
- Solicitud: Emi, 01/12/2026: «no entiendo eso del stripe de vicente hazlo en el mío si o si», «hazlo tú eso de las llaves», «te autorizo todo»; 21/12/2026: «continúa».
- Cambios: se abandona la cuenta conectada de Vicente; cobra «SISTEMAS DIGITALES». Los avisos legales y los textos en 4 idiomas dicen quién cobra (Sistemas Digitales, por cuenta de Vicente). Comentarios de `functions/` y README al día; la lógica de cobro no cambia. En la cuenta real de Stripe se creó el webhook `we_1UpGFlFlsmqIrhU90LzPp9ml` hacia `https://vicente-diablo.pages.dev/api/webhook`, y su firma se guardó como secreto `STRIPE_WEBHOOK_SECRET` de producción en Cloudflare. El sitio publicado no cambia.
- Archivos: `functions/`, `herramientas/generar.py`, `sitio/assets/js/textos.js`, páginas generadas, `README.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; publicado en la vista previa y `VD_CON_STRIPE=1 node pruebas/navegador.js` contra ella → aprobado (cobros de prueba); consulta a la cuenta real → `charges_enabled: false`, faltan datos del titular y Stripe Tax sin domicilio ni registro.
- Pendiente: llave restringida real (Stripe pide verificación por correo del titular); activar la cuenta de Stripe; domicilio y registro de IVA; precios reales y `prueba: false`; correo de contacto; autorización para publicar el sitio nuevo en producción. No se ha hecho ningún cobro real.

## 2026-12-01 · Vista previa del sitio nuevo en Cloudflare
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 01/12/2026: «acepto» (publicar la vista previa).
- Cambios: publicada la rama en la vista previa de Cloudflare Pages (https://nuevo.vicente-diablo.pages.dev) con sus funciones, desde la computadora en la nube con `wrangler`. Secretos de prueba (llave del entorno de prueba de Stripe y firma del webhook) guardados solo en el entorno de vista previa de Cloudflare. Webhook de prueba registrado en Stripe para esa dirección. Producción sin cambios.
- Archivos: `CHANGELOG.md`, `README.md`.
- Verificación: `VD_BASE=https://nuevo.vicente-diablo.pages.dev VD_CON_STRIPE=1 node pruebas/navegador.js` → aprobado; reserva de prueba pagada en la vista previa → webhook entregado y factura del saldo emitida ($9,000 MXN con $1,241.38 de IVA, vence 7 días antes); cabeceras de seguridad presentes.
- Pendiente: precios reales, alta de Vicente en Stripe real, llaves reales en producción, autorización para publicar en producción.

## 2026-12-01 · Sitio nuevo desde cero con reservas, propinas, Stripe Connect, Tax e Invoicing
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 01/12/2026: integrar Stripe (Payments, Connect, Invoicing, Tax) «de manera perfecta» y rehacer el sitio desde cero, minimalista, con 4 secciones (donar, conócelo, música y redes, contrataciones). Decisiones de Emi: Stripe Connect; reserva con pago inmediato (50 % al reservar y factura por el saldo); estilo entre blanco tipográfico y claro cálido, profesional; 4 idiomas; política de cancelación actual; paquetes por región; precios de prueba hasta que Vicente conteste.
- Cambios: sitio nuevo en `sitio/` (portada, Contratar con paquetes por región, calendario y resumen; Música y redes; Conócelo; Donar; preguntas; legales, gracias, 404) en es, en, nl y fr, con tipografías e iconos alojados en el sitio y sin llamadas a terceros al cargar. Servidor de cobros en `functions/` (Cloudflare Pages Functions): catálogo y disponibilidad desde Stripe, reserva con Checkout (cobro directo en la cuenta conectada de Vicente, IVA con Stripe Tax), propina (sin impuesto), webhook firmado que confirma la fecha y emite la factura del saldo con Stripe Invoicing. Recomendación de Connect: cobros directos con Vicente como vendedor, panel completo, saldos negativos a cargo de Stripe. Textos legales reescritos para el flujo nuevo. Herramienta `herramientas/generar.py`. Pruebas actualizadas. El sitio anterior queda en el historial y en `recuperado/`.
- Archivos: `sitio/` (reemplazado), `functions/` (nuevo), `herramientas/generar.py` (nuevo), `pruebas/verificar.py`, `pruebas/navegador.js`, `.gitignore`, `CHANGELOG.md`.
- Verificación: entorno de prueba de Stripe → reserva pagada con tarjeta 4242, webhook 200, factura del saldo emitida y enviada ($4,750 MXN, vence 7 días antes), fecha bloqueada, doble reserva rechazada; IVA 16 % calculado con registro de prueba; `node pruebas/navegador.js` (con Stripe de prueba) → aprobado; `python3 pruebas/verificar.py` → aprobado; alta de la cuenta conectada de prueba → bloqueada por CAPTCHA de Stripe (la hace una persona).
- Pendiente: precios reales; alta de Vicente en Stripe (real); llaves reales restringidas y webhook de Connect en producción; registro de IVA en la cuenta de Vicente; correo de contacto; tratamiento fiscal de propinas con contador; publicar en producción con autorización.

## 2026-11-30 · Sitio publicado en Cloudflare Pages
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 30/11/2026: «Hazlo tú, tienes mi autorización de todo» (fusionar el PR #2, crear la llave y publicar).
- Cambios: PR #2 fusionado. Publicación de producción de `sitio/` desde `main` (`65c331b`) en https://vicente-diablo.pages.dev, hecha con `wrangler` en la computadora en la nube de Emi; `wrangler` se autorizó con la sesión de Cloudflare del navegador. Se intentó crear la llave para GitHub con la sesión del panel: Cloudflare respondió 403 (protección contra automatización) y no se insistió. No se creó ninguna llave nueva; los scripts temporales se borraron del box.
- Archivos: `README.md`, `CHANGELOG.md`.
- Verificación: las 8 páginas responden 200, con 308 a la ruta con barra final y 404 propio; cabeceras de seguridad presentes; `node pruebas/navegador.js` contra producción → aprobado; comparación visual de producción contra el sitio original → 0.00 a 0.02 % de diferencia.
- Pendiente: crear a mano la llave «Cloudflare Pages: Edit» y guardarla como secreto `CLOUDFLARE_API_TOKEN` en GitHub para publicar solo; correo del responsable; domicilio completo; enlaces de Stripe; dominio definitivo.

## 2026-11-30 · Responsable del sitio: Vicente García Torres
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 30/11/2026: responsable Vicente García Torres, domicilio «el de su contrato», correo pendiente.
- Cambios: `config.js` → operador Vicente García Torres; domicilio «Puerto Escondido, Oaxaca (domicilio completo en el contrato de cada evento)», que es lo único que consta en la plantilla de contrato; correo vacío. Mientras falte el correo, los avisos lo muestran como pendiente y las propinas siguen apagadas.
- Archivos: `sitio/assets/js/config.js`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/navegador.js` → aprobado.
- Pendiente: domicilio completo (pregunta 28 del cuestionario) y correo.

## 2026-11-30 · Publicación automática en Cloudflare Pages
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 30/11/2026: «Hazlo tú, tienes mi autorización» (fusionar el PR #1) y «Por ahora sí, Cloudflare» (publicar).
- Cambios: PR #1 fusionado en `main`. Se creó el proyecto `vicente-diablo` en Cloudflare Pages (cuenta de Emi). La subida directa desde la sesión en la nube no es posible: el proxy de la sesión sustituye la credencial temporal que exige la subida de archivos de Pages. Las dos publicaciones de prueba que fallaron se borraron. Se añadió el flujo `.github/workflows/publicar-cloudflare.yml`, que verifica y publica `sitio/` en cada cambio a `main` usando el secreto `CLOUDFLARE_API_TOKEN`. README actualizado.
- Archivos: `.github/workflows/publicar-cloudflare.yml` (nuevo), `README.md`, `CHANGELOG.md`.
- Verificación: proyecto creado → confirmado por la API de Cloudflare; YAML válido; publicación de producción → bloqueada hasta que exista el secreto en GitHub.
- Pendiente: Emi agrega el secreto `CLOUDFLARE_API_TOKEN` en GitHub; luego se lanza el flujo y se verifica https://vicente-diablo.pages.dev.

## 2026-11-30 · Contrato opcional en las condiciones de contratación
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 30/11/2026: las contrataciones serán «por aparte y sin contrato».
- Cambios: en `/legal/terminos` la fecha se aparta al aceptar la cotización por escrito y recibir el anticipo; el contrato firmado queda como opcional. La revocación de 5 días hábiles corre desde la aceptación o la firma. Traducciones y revisión jurídica actualizadas.
- Archivos: `sitio/legal/terminos/index.html`, `sitio/assets/js/i18n.js`, `documentos/REVISION-JURIDICA.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `node pruebas/navegador.js` → aprobado.
- Pendiente: confirmar con Emi el alcance de «sin contrato».

## 2026-11-30 · Sitio reconstruido desde cero, textos legales y cuestionario
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 30/11/2026, en esta sesión: (1) abrir PR; (2) construir el sitio desde cero; (3) hacer lo razonable con la reconstrucción simplificada; (4) rehacer el cuestionario para Vicente, claro y sin preguntas de más; (5) pedir los datos del responsable en el mismo cuestionario; (6) revisión jurídica completa.
- Cambios: `sitio/` nuevo, en HTML, CSS y JavaScript sin dependencias. Conserva el diseño, las rutas, los 4 idiomas, las animaciones, el reproductor de Spotify con consentimiento, el globo y el calendario del sitio publicado. La hoja de estilos es la vigente, formateada. La configuración editable está en `config.js`. Formulario de WhatsApp como hoy, ahora con el teléfono. Propinas por enlaces de pago, apagadas mientras falten datos del responsable. Páginas `/pago`, 404, robots, mapa del sitio y cabeceras de seguridad. Textos legales reescritos conforme a la LFPDPPP 2025, la LFPC y el Código Civil de Oaxaca, más aviso simplificado en el formulario. Plantillas de contrato, cotización y rider corregidas; revisión jurídica con fundamento verificado; cuestionario de 29 preguntas en `.md` y `.pdf`. Se retiró la reconstrucción simplificada de la raíz. Se corrigió una falla del sitio vivo (título oculto al cargar en pantallas grandes).
- Archivos: `sitio/` (nuevo), `documentos/` (nuevo), `pruebas/navegador.js` (nuevo), `pruebas/verificar.py`, `README.md`, `docs/AUDITORIA-2026-11-18.md`, `CHANGELOG.md`; eliminados `index.html`, `contratar.html`, `apoyar.html`, `epk.html`, `legal-privacidad.html`, `legal-terminos.html`, `legal-apoyo.html`.
- Verificación: comparación píxel a píxel contra el sitio vivo en 7 páginas, en escritorio, modo animado, celular, tema oscuro y 4 idiomas → diferencias menores a 0.3 %, salvo los cambios intencionales; `node pruebas/navegador.js` → aprobado (40 comprobaciones); `python3 pruebas/verificar.py` → aprobado; `python3 ia/verificar.py ci` → aprobado; verificación legal en fuentes oficiales → hecha; revisión por abogado con cédula → no ejecutada; despliegue → no ejecutado (requiere autorización).
- Pendiente: datos del responsable y enlaces de pago en `config.js`; respuestas de Vicente; alojamiento, dominio y publicación; pendientes jurídicos de `documentos/REVISION-JURIDICA.md` (registro ante Profeco, reglamento LFPDPPP, fiscal).

## 2026-11-30 · Retira caché de Python subida por error
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: corrección propia en la misma sesión del 30/11/2026.
- Cambios: el commit de integración incluyó `ia/__pycache__/test_verificar.cpython-313.pyc`, generado al correr las pruebas. Solo contiene los datos de ejemplo de esas pruebas, no secretos reales. Se retira, `.gitignore` excluye `__pycache__/` y `*.pyc`, y `pruebas/verificar.py` omite esas carpetas.
- Archivos: `ia/__pycache__/test_verificar.cpython-313.pyc` (eliminado), `.gitignore`, `pruebas/verificar.py`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `python3 ia/verificar.py ci --base origin/main` → aprobado.
- Pendiente: ninguno.

## 2026-11-30 · Integración de main y actualización de la auditoría
- Agente: Claude Code (claude-opus-5-5)
- Solicitud: Emi, 30/11/2026, en esta sesión: «dime qué sigue».
- Cambios: se integró en esta rama el control automático que claude.ai instaló en `main` el 25/11. El único conflicto fue `CHANGELOG.md`: se conservaron todas las entradas, de la más reciente a la más antigua. La auditoría registra que el control ligero ya existe y qué piezas del protocolo siguen faltando.
- Archivos: `CHANGELOG.md`, `docs/AUDITORIA-2026-11-18.md` y, por la integración, `ia/verificar.py`, `ia/test_verificar.py`, `ia/REGLAS.md`, `.github/workflows/control-ia.yml`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; `python3 -m unittest discover -s ia -p "test_*.py"` → aprobado; `python3 ia/verificar.py ci --base origin/main` sobre el rango de esta rama → aprobado.
- Pendiente: los de `docs/AUDITORIA-2026-11-18.md`, sección 4.

## 2026-11-25 · Control automático entre IA (registro y secretos)

- Agente: claude.ai (sesión en la nube desde Claude in Chrome, claude-opus-5-5)
- Solicitud: Emi, 25/11/2026, en chat: instalar los frenos del protocolo común donde faltan («sí»), a partir de la auditoría del Guardián de la Matriz (`lianfixx/MATRIZ`, `docs/GUARDIAN.md`).
- Cambios: control ligero del protocolo común, el mismo que usan X, TikTok, LinkedIn, Instagram y REDES. `ia/verificar.py` (`inicio` y `ci`) y el workflow `control-ia.yml`: en cada push, registro con «Agente:» y revisión de lo agregado (llaves, contraseñas, CURP, tarjetas, archivos de credenciales). No instala hooks ni cambia las reglas propias de este repositorio.
- Archivos: `ia/verificar.py`, `ia/test_verificar.py`, `.github/workflows/control-ia.yml`, `ia/REGLAS.md` (sección «Qué se aplica solo»), `CHANGELOG.md`.
- Verificación: `python3 -m unittest discover -s ia -p 'test_*.py'` → aprobado (5); `python3 ia/verificar.py ci` sobre este commit → aprobado.
- Pendiente: ninguno.

## 2026-11-18 · Auditoría de fondo, copia fiel del sitio publicado y correcciones
- Agente: Claude Code
- Solicitud: Emi, 18/11/2026, en sesión de Claude Code: leer todo, auditar de fondo (incluido el trabajo previo en Claude Design), arreglar e indicar lo que sigue.
- Cambios: (1) se descargó en solo lectura la salida compilada del sitio publicado (7 páginas, scripts, estilos, 9 imágenes y configuración pública) con manifiesto de hashes; es recuperación parcial, no fuente editable. (2) Se corrigieron encabezados e introducciones de las tres transcripciones legales para que coincidan con el sitio; el cuerpo ya coincidía. (3) La portada reconstruida usa las imágenes recuperadas en lugar de enlazarlas al sitio de origen; enlaces externos con `rel="noopener noreferrer"`; `&` escapado en el EPK; el enlace al aviso de privacidad del formulario ya no se dibuja como botón. (4) Se documentó la auditoría: la reconstrucción de la raíz no es fiel al diseño publicado, fe de erratas de la inspección del 12/11, antecedente de Claude Design y piezas del protocolo que faltan. (5) Se añadió una verificación local. (6) Este registro se reordenó de lo más reciente a lo más antiguo, como pide `ia/PROTOCOLO.md`; el texto de las entradas anteriores no cambió.
- Archivos: `recuperado/2026-11-18/` (nuevo), `docs/AUDITORIA-2026-11-18.md` (nuevo), `pruebas/verificar.py` (nuevo), `index.html`, `contratar.html`, `epk.html`, `legal-privacidad.html`, `legal-terminos.html`, `legal-apoyo.html`, `docs/INSPECCION-PUBLICA.md`, `README.md`, `CHANGELOG.md`.
- Verificación: `python3 pruebas/verificar.py` → aprobado; comparación visual en navegador de la copia contra el sitio (portada, 1280 px) → idéntica; cotejo frase por frase de los textos legales contra el sitio → cuerpo coincidente tras la corrección; `python3 ia/verificar.py inicio` → no ejecutado (el archivo no existe en este repositorio); revisión jurídica independiente → no ejecutada.
- Pendiente: obtener la fuente editable de la plataforma de origen; decidir si la reconstrucción simplificada de la raíz se conserva o se retira; instalar las piezas comunes del protocolo; datos del prestador y de Vicente antes de habilitar solicitudes o cobros. Detalle en `docs/AUDITORIA-2026-11-18.md`.


## 2026-11-12 · README actualizado
- Agente: ChatGPT (GPT-6)
- Solicitud: recuperar y documentar los seis sitios web.
- Cambios: el README enumera los archivos implementados y distingue reconstrucción de fuente original, integraciones desactivadas y pendientes.
- Archivos: `README.md`.
- Verificación: actualización en GitHub → confirmada; ejecución de build y comparación visual → no ejecutadas.
- Pendiente: validar en navegador y completar recuperación de activos originales.


## 2026-11-12 · Documentos legales públicos y navegación local
- Agente: ChatGPT (GPT-6)
- Solicitud: recuperar páginas públicas de Vicente Diablo y conservar estado operativo.
- Cambios: se incorporaron transcripciones del aviso de privacidad, términos de contratación y condiciones del apoyo voluntario (versión 11/09/2026); navegación local desde portada, contratación y apoyo.
- Archivos: `legal-privacidad.html`, `legal-terminos.html`, `legal-apoyo.html`, `index.html`, `apoyar.html`, `contratar.html`.
- Verificación: escrituras en GitHub → confirmadas; revisión legal independiente y pruebas de navegación → no ejecutadas.
- Pendiente: confirmar identidad/domicilio/contacto del prestador antes de habilitar solicitudes o cobros; mantener pagos deshabilitados.


## 2026-11-12 · Protección de archivos privados
- Agente: ChatGPT (GPT-6)
- Solicitud: recuperación y documentación segura de los proyectos.
- Cambios: se añadió `.gitignore` para excluir entornos, claves, certificados, bases de datos y artefactos privados; `.env.example` contiene solo nombres o comentarios y valores de sustitución ficticios.
- Archivos: `.gitignore`, `.env.example`.
- Verificación: archivos escritos en GitHub → confirmados; escaneo automático de secretos → no ejecutado.
- Pendiente: ejecutar escáner de secretos y configurar variables protegidas si se incorporan integraciones reales.


## 2026-11-12 · Documentación de inspección pública
- Agente: ChatGPT (GPT-6)
- Solicitud: recuperación completa y documentada de los seis proyectos web.
- Cambios: Inspección de portada, contratación, apoyo, EPK, música, redes, activos y estado deshabilitado de pagos.
- Archivos: `docs/INSPECCION-PUBLICA.md`.
- Verificación: archivo escrito y releído por GitHub → confirmado; auditoría visual independiente → no ejecutada.
- Pendiente: resolver las fuentes originales, assets y pruebas indicadas en el informe.


## 2026-11-12 · Corrección de enlaces legales
- Agente: ChatGPT (GPT-6)
- Solicitud: completar la navegación reconstruida sin presentar documentos legales incompletos como definitivos.
- Cambios: el footer enlaza directamente a las páginas legales vigentes del sitio de origen.
- Archivos: `index.html`.
- Verificación: actualización en GitHub → confirmada; navegación automatizada → no ejecutada.
- Pendiente: recuperar versiones legales completas y alojarlas localmente solo después de validarlas.


## 2026-11-12 · Rutas de contratación, apoyo y EPK
- Agente: ChatGPT (GPT-6)
- Solicitud: completar la reconstrucción pública del sitio manteniendo los límites de operación observados.
- Cambios: se añadieron páginas de contratación (prepara un mensaje local a WhatsApp), apoyo (aportes deshabilitados) y EPK (biografía resumida y enlaces a plataformas).
- Archivos: `contratar.html`, `apoyar.html`, `epk.html`.
- Verificación: escrituras en GitHub → confirmadas; prueba real de envío/WhatsApp y comparación visual → no ejecutadas.
- Pendiente: incorporar textos legales originales íntegros, confirmar biografía con artista/equipo, validar formularios y revisar rutas antes de despliegue.


## 2026-11-12 · Reconstrucción inicial de la portada pública
- Agente: ChatGPT (GPT-6)
- Solicitud: recuperar el sitio público de Vicente Diablo y conservar diseño, contenidos y estado operativo observable.
- Cambios: se añadió una portada estática reconstruida con enlaces de música, historia, redes y contratación; aportaciones permanecen deshabilitadas, sin cobros ni recepción de solicitudes.
- Archivos: `index.html`.
- Verificación: escritura en GitHub → confirmada; pruebas de navegador y comparación visual → no ejecutadas.
- Pendiente: construir rutas de contratación, apoyo, EPK y páginas legales a partir de textos originales completos; recuperar activos originales y validar con el responsable.


## 2026-11-12 · Inicialización documental del repositorio
- Agente: ChatGPT (GPT-6)
- Solicitud: autorización del propietario para recuperar y documentar los seis proyectos web; creación de repositorios públicos para los proyectos 4, 5 y 6.
- Cambios: incorporación de reglas de continuidad, preservación de diseño, seguridad y estado honesto de recuperación.
- Archivos: README.md, AGENTS.md, ia/REGLAS.md, ia/PROTOCOLO.md, CHANGELOG.md.
- Verificación: escritura inicial en GitHub → confirmada; revisión funcional del sitio → no ejecutada.
- Pendiente: inventariar fuentes y recursos originales; recuperar o reconstruir implementación con evidencia; añadir pruebas.
