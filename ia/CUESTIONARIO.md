# Cómo se usa lo que contesta Vicente

En `/cuestionario/` se le promete a Vicente que lo personal lo lee **Claude**, que se guarda en la cuenta de Emi sin salirle en su panel, que no se publica tal cual y que se borra de ahí a más tardar 60 días después de mandarlo. Esto es lo que hace que sea cierto.

No se le dice que «solo» lo lee Claude ni que nadie más puede verlo. Las respuestas viven en la cuenta de Cloudflare de Emi y quien administra esa cuenta podría abrir la tabla; que no lo haga depende de las reglas de abajo, no del código. Si se cambia el texto de la pantalla, que siga diciendo solo lo que la página cumple (`pruebas/preguntas.mjs` lo revisa).

## Qué es personal

Las preguntas marcadas con `borra: true` en `sitio/assets/js/preguntas.js`. Todo lo demás, precios, días, reglas y acuerdos, está en `SE_QUEDAN` (`functions/_cuestionario.js`), se ve en el panel y no se borra. Una pregunta nueva es personal mientras no se agregue ahí, y `pruebas/preguntas.mjs` revisa que las dos listas digan lo mismo. El comentario que se agrega en una pregunta es de esa pregunta: si es personal, también se borra.

## Leerlo

1. Lo lee Claude, y para nada que no sea su página. Si trabaja aquí otra IA o una persona, no abre esas respuestas. Emi tampoco abre la tabla en Cloudflare ni el enlace que le mandó a Vicente.
2. Solo cuando Emi avise que Vicente ya lo envió, y solo para lo que sirve: escribir la historia de Vicente en la página, decidir qué buscarle primero, saber a quién ofrecerlo y revisar que sus precios no lo dejen perdiendo.
3. Se lee en una conversación abierta nada más para eso, porque la consulta y las respuestas quedan escritas ahí. No se guarda nada en la memoria de Claude.
4. Se lee de la base de producción, tabla `cuestionario`, columna `respuestas`. Se piden nada más las preguntas que se van a usar.
5. No se copia a otra conversación, a este repositorio, al `CHANGELOG`, a un PR, a la Matriz ni a otra herramienta. Si Emi pregunta por algo personal, se le dice que Vicente lo contestó en confianza y que lo hable con Vicente.
6. Lo que se escriba de su historia se le enseña a Vicente antes de subirlo a cualquier rama, PR o vista previa. El repositorio es público y su historial no se borra.

## Quién lo puede abrir

- El panel solo recibe cuántas respuestas personales hay (`paraPanel`).
- El enlace, que Emi también tiene, solo enseña lo personal en el teléfono donde Vicente lo escribió, y deja de enseñarlo ahí en cuanto lo envía (`paraEnlace`). Cada teléfono se reconoce por una cookie; en la base queda su huella. En otro teléfono, y después de enviar, solo dice que ya está guardada y se puede contestar otra vez.
- Lo que dejó a medias se le sigue pidiendo. En su teléfono se abre como lo dejó.
- Lo personal que ya se borró no vuelve a entrar, aunque lo mande una pestaña que se quedó abierta (`_borradas`). Lo que nunca contestó sí lo puede contestar todavía, y corre su propio plazo.

## Si lo abre en dos ventanas

Cada cambio viaja con lo que esa ventana sabía que estaba guardado (`vio`). Si otra ya cambió la misma pregunta, el servidor no la pisa: devuelve lo que hay, la pantalla junta los dos cambios campo por campo y los vuelve a mandar. Al volver a una ventana se trae lo que se contestó en la otra. Mientras no se junten, no queda como enviado. Lo prueba `pruebas/cuestionario.mjs`.

## Borrarlo

1. En cuanto se usó, se borra la conversación donde se leyó y después se toca «Ya se usaron, borrar» en el panel (Ajustes, Cuestionario). Es `DELETE /api/panel/cuestionario {"personal": true}`.
2. Si nadie lo hace, cada respuesta se borra sola a los 25 días de enviada, o de su último cambio si la cambió después (`_cuando`, y `functions/_mantenimiento.js` en la primera visita del día). Cloudflare puede guardar hasta 30 días más el historial de la base, y por eso se prometen 60, con 5 de margen. Si lo deja a medias, 60 días después de su último cambio y con el enlace ya vencido.
3. Ningún respaldo lleva la tabla `cuestionario` (README, «Respaldo»). Si se restaura la base a un día anterior al borrado, lo personal regresa y hay que volver a tocar «Ya se usaron, borrar».
4. Los audios, fotos y mensajes de WhatsApp no se borran solos. Hay que borrarlos aparte.
5. Se anota en el `CHANGELOG` que se borró y cuándo, sin decir qué decía.
