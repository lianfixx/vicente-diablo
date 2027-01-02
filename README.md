# Vicente Diablo | Música en vivo

Sitio de Vicente Diablo, músico de Puerto Escondido. Sirve para dejarle una propina, conocer su música y contratarlo.

- Sitio: https://vicente-diablo.pages.dev
- Vista previa, con pagos de prueba: https://nuevo.vicente-diablo.pages.dev

Antes de tocar algo, lee `AGENTS.md`, `ia/REGLAS.md` y `ia/PROTOCOLO.md`. Cada cambio se registra en `CHANGELOG.md`.

## Cómo funciona

- **Propinas.** Cada quien escribe su cantidad, con cuatro sugerencias debajo, y paga en la página de Stripe. La moneda sale del idioma (español, pesos; inglés, dólares; neerlandés y francés, euros) y se puede cambiar. Cobra la cuenta de Emi, «Sistemas Digitales», por encargo de Vicente. El cartel con QR está en `/cartel/` y manda a `/p`.
- **Contrataciones.** Las fiestas particulares se apartan en la portada: se elige zona, formato (solo, dúo, trío o banda) y día, se ve el precio total y se paga ahí mismo el 50 %. Los días ocupados salen tachados; también los de viaje que pide cada zona, y Europa solo se abre en los días marcados como temporada. El saldo llega por correo como factura de Stripe y vence 7 días antes del evento. Los precios se ponen en el panel (Ajustes, «Precios para reservar en línea»), junto con quién pone el sonido: se dice antes de pagar y queda en el contrato. Sin precios, con los cobros apagados, para otro país o con menos de 15 días, el mismo formulario pide el precio sin salir de la página, la solicitud llega al panel y desde ahí se manda una cotización con su enlace, que vale 30 días y a más tardar hasta un día antes del evento.
- **Negocios y festivales.** `/contrataciones/` es para festivales, casinos, hoteles, bares, antros, marcas y disqueras. No publica precios: se manda una solicitud con lo que pide cada tipo de negocio (fechas, horario, público, sonido, pago y datos de factura), llega al panel (Contratos, «Propuestas») y desde ahí sale la cotización, ya llena con lo que escribieron; a una disquera se le contesta por correo, porque con ella se acuerdan derechos y no un día. Tiene videos, sus discos y dónde lo han programado. Cada propuesta se borra a los 12 meses.
- **Contacto.** Todo se pide y se contesta en la página. No se publica el teléfono de Vicente. `/contacto/` recibe dudas, aclaraciones, cambios de fecha y cancelaciones, y llegan al panel junto con las propuestas.
- **Idiomas.** La portada tiene una dirección por idioma (`/es/`, `/en/`, `/nl/`, `/fr/`), cada una con su título, su descripción y su imagen al compartirse. `/` abre en el idioma de quien entra.
- **Panel.** En `/panel/` están las propinas y sus mensajes, las propuestas, las cotizaciones, las fechas ocupadas, los conciertos con sus días de viaje, las cantidades sugeridas, los precios y el interruptor «Cobros en línea». Ahí mismo se cambia la fecha, la hora o el lugar de una contratación pagada: la factura del saldo se anula y sale otra. También se le pone otra fecha a quien pagó cuando la suya ya se había ocupado. Al cancelar pregunta quién canceló y dice cuánto toca devolver según las condiciones; la devolución se hace en Stripe y el aviso sigue ahí hasta que se registra. Lo que pagan por transferencia o en efectivo se anota con «Ya me pagó por fuera». Enseña devoluciones y reclamaciones, recuerda los saldos que vencen y, si se instala en el teléfono, avisa cuando entra una propina, una reserva o una propuesta.
- **Datos de la gente.** Una reserva que nadie pagó se borra sola a los 30 días; antes de borrarla se pregunta a Stripe si alguien la pagó. En el panel se borran el nombre y el mensaje de una propina, y los datos de un cliente cuando su contrato se canceló sin haber pagado, o cuando ya pasó la fecha y no queda nada pendiente.
- **Domicilio.** El de Vicente se escribe en el panel (Ajustes, «Contacto y domicilio») y de ahí sale en la reserva, en las cotizaciones y en los textos legales. No va en el repositorio.
- **Cuestionario.** Vicente contesta en `/cuestionario/` con un enlace que se crea desde el panel, dura 60 días y se puede cerrar antes. Se guarda mientras contesta y vuelve a abrir donde iba. En cada pregunta puede agregar un comentario. Sus precios, días, reglas y acuerdos llegan al panel. Si lo abre en dos ventanas, se juntan los cambios de las dos. Lo personal no llega al panel: lo lee Claude, no se abre en otro teléfono ni después de enviarlo, y se borra al usarse o, a más tardar, 25 días después. Cómo se cumple está en `ia/CUESTIONARIO.md`.

## Qué hay en cada carpeta

| Carpeta | Contenido |
|---|---|
| `sitio/` | Páginas, estilos y JavaScript, sin librerías ni compilación. `cielo.js` dibuja el cielo de la portada (WebGL), `musica.js` los discos, `videos.js` los videos, `viaje.js` la ruta, `contratar.js` la reserva, `contrataciones.js` la propuesta de los negocios y `telon.js` el paso entre las dos páginas. Textos en español, inglés, neerlandés y francés en `assets/js/textos.js` y `assets/js/textos-contrataciones.js`; las preguntas para Vicente, en `assets/js/preguntas.js`; contacto, canciones y videos en `assets/js/datos.js`; las figuras de papel, en `assets/img/papel.svg`. |
| `functions/` | Cobros, cotizaciones y panel (Cloudflare Pages Functions). |
| `datos/` | Tablas de la base D1. |
| `herramientas/` | `generar.py` escribe las portadas de cada idioma, los textos legales, `/contrataciones/`, `/gracias/`, la página 404 y el mapa del sitio, y copia al HTML los textos en español. `cuestionario.mjs` pasa las preguntas a `documentos/cuestionario-vicente.md` y `.pdf`. `qr.mjs` genera el QR del cartel. |
| `ia/` | Reglas para cualquier IA que trabaje aquí, el verificador del registro y cómo se usa y se borra lo personal del cuestionario. |
| `DESIGN.md` | El sistema de diseño: colores, letra, medidas, piezas, tono y lo que no se hace. Se revisa con `npx @google/design.md lint DESIGN.md`. |
| `documentos/` | Revisión jurídica, cuestionario de Vicente y plantillas de cotización, contrato y rider. |
| `pruebas/` | Verificación del repositorio, del servidor y del sitio en navegador. |
| `recuperado/`, `docs/` | Historia: copia del sitio anterior y auditorías. No se editan. |

Después de cambiar `textos.js`, `textos-contrataciones.js`, `sitio/index.html` o un texto legal: `python3 herramientas/generar.py`. Después de cambiar `preguntas.js`: `node herramientas/cuestionario.mjs` (usa Playwright para el PDF). Las portadas de `sitio/es/`, `en/`, `nl/` y `fr/` y `sitio/contrataciones/` no se editan a mano.

## Probar en tu computadora

```
npx wrangler d1 migrations apply DB --local
npx wrangler pages dev --port 8788
```

Las llaves de prueba de Stripe van en `.dev.vars`, que Git ignora. Sin llaves, el sitio abre con los cobros cerrados. Para recibir los avisos de Stripe: `stripe listen --forward-to localhost:8788/api/webhook`.

```
python3 pruebas/verificar.py     # enlaces, traducciones, registro y secretos
node pruebas/servidor.mjs        # cobros, cotizaciones y panel, con Stripe simulado (Node 22.15 o posterior)
node pruebas/preguntas.mjs       # las reglas del cuestionario de Vicente
node pruebas/cuestionario.mjs    # el cuestionario de principio a fin, en dos ventanas y sin conexión, sin abrir un navegador
node pruebas/contrataciones.mjs  # el formulario de negocios y festivales, igual
node pruebas/contratar.mjs       # el de fiestas y el de dudas, igual
node pruebas/navegador.js        # el sitio en navegador (Playwright), con wrangler encendido
```

## Entrar al panel

No hay contraseñas. Cada dispositivo entra con un enlace de un solo uso que dura 24 horas y queda conectado; solo se cierra si pasa 365 días sin usarse. Quien ya entró crea desde el panel el enlace de otro dispositivo o persona, y ahí mismo puede quitar uno perdido. Conviene tener siempre dos dispositivos dentro, por si uno se pierde.

El primer enlace, o uno nuevo si nadie puede entrar, se crea desde la terminal:

```
TOKEN=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
HUELLA=$(printf %s "$TOKEN" | sha256sum | cut -d' ' -f1)
npx wrangler d1 execute DB --remote --env production --command \
  "INSERT INTO accesos (huella, nombre, vence) VALUES ('$HUELLA', 'Emi', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 day'))"
echo "https://vicente-diablo.pages.dev/panel/#$TOKEN"
```

En la base solo queda la huella del enlace. Trátalo como una llave: quien lo abra primero entra.

## Base de datos

Hay dos bases D1, declaradas en `wrangler.toml`: `vicente-diablo` (producción) y `vicente-diablo-pruebas` (vista previa). Para aplicar las tablas nuevas de `datos/`:

```
npx wrangler d1 migrations apply DB --remote --env preview
npx wrangler d1 migrations apply DB --remote --env production
```

Guarda nombres, correos y mensajes de personas reales: no copies su contenido al repositorio.

### Respaldo

Cloudflare guarda el historial de la base: se puede volver a cualquier minuto de los últimos 7 días, o 30 con el plan de pago.

```
npx wrangler d1 time-travel info vicente-diablo                                       # el punto de hoy
npx wrangler d1 time-travel restore vicente-diablo --timestamp=2027-01-15T18:00:00Z   # volver a esa hora
```

Restaurar reemplaza toda la base. Al terminar enseña el punto anterior, por si hay que deshacerlo. Una vez al mes, y antes de aplicar tablas nuevas, baja una copia y guárdala fuera del repositorio:

```
npx wrangler d1 export vicente-diablo --remote --output=../vicente-diablo.sql --table=d1_migrations --table=ajustes --table=propinas --table=cotizaciones --table=cotizacion_dias --table=bloqueos --table=conciertos --table=accesos --table=dispositivos --table=ritmo --table=propuestas --table=avisos
```

La copia no lleva el cuestionario de Vicente. Lo personal se borra después de usarse, así que no se guarda en ningún otro lado.

## Publicar

Solo con autorización de Emi. `.github/workflows/publicar-cloudflare.yml` corre las pruebas, aplica las tablas nuevas y publica: cada cambio a `main` va a producción y cada cambio en una rama `claude/…`, a la vista previa. Necesita en GitHub el secreto `CLOUDFLARE_API_TOKEN`; mientras falte, avisa y no publica. Se pone una sola vez:

1. En Cloudflare, https://dash.cloudflare.com/profile/api-tokens → «Create Token» → «Create Custom Token», con dos permisos de «Account»: «Cloudflare Pages: Edit» y «D1: Edit».
2. En GitHub, en este repositorio: Settings → Secrets and variables → Actions → «New repository secret», con el nombre `CLOUDFLARE_API_TOKEN`.

A mano, desde la raíz del repositorio, primero las tablas y después el sitio:

```
npx wrangler pages deploy --branch nuevo    # vista previa
npx wrangler pages deploy --branch main     # producción
```

Si algo sale mal, en Cloudflare entra a Workers & Pages, `vicente-diablo`, Deployments. En la publicación de producción anterior abre el menú de tres puntos y elige «Rollback to this deployment». Regresa el sitio y las funciones, no la base; para la base está «Respaldo». Si ya se vendió un contrato de varios días, no regreses a una publicación anterior al 1/1/2027: esa no conoce los demás días del contrato y los volvería a ofrecer. Después corrige `main`, porque el siguiente cambio se vuelve a publicar.

## Qué falta para cobrar

Con una llave de prueba todo está abierto. Con la llave real no se cobra nada hasta terminar estos pasos. Al 30/12/2026 está hecho todo lo que se podía hacer sin Vicente y sin Stripe:

1. **Que Vicente conteste el cuestionario** y poner sus precios en el panel. Con la llave real nunca se cobran los de prueba: sin precios guardados, contratar es pedir el precio en la misma página. Junto con los precios se elige quién pone el sonido, y en «Contacto y domicilio» se escriben su domicilio y un teléfono de trabajo para aclaraciones, que la ley pide mostrar antes de cobrar. Al encender los cobros, el panel dice cuál de estas cosas falta.
2. **Encender «Cobros en línea»** en el panel. «Comprobar» revisa la cuenta, los permisos de la llave y el webhook sin encender nada. Al encenderlo se comprueba otra vez; si algo falta, sigue apagado y dice qué.

La cuenta «Sistemas Digitales» ya puede cobrar. Emi decidió el 1/1/2027 no esperar la consulta por escrito a Stripe sobre el tipo de cobro; de qué se trataba está en `documentos/REVISION-JURIDICA.md`, sección 3.

Cómo está puesto Stripe, por si hay que rehacerlo:

- La llave real es el secreto `STRIPE_SECRET_KEY` de producción en Cloudflare Pages (`npx wrangler pages secret put STRIPE_SECRET_KEY`). Nunca en el repositorio. Necesita permiso de escritura para sesiones de pago, clientes, facturas y partidas de factura, y de lectura para la cuenta, los pagos de facturas (Invoice Payments) y Webhook Endpoints. «Comprobar» dice cuál falta.
- El webhook apunta a `https://vicente-diablo.pages.dev/api/webhook` con siete eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated` y `charge.dispute.closed`. Su firma es el secreto `STRIPE_WEBHOOK_SECRET`.
- Los recibos por correo de pagos y devoluciones están encendidos y en español. En modo de prueba no se mandan.
- En el estado de cuenta sale «SISDIG VICENTE DIABLO»: `SISDIG` es el prefijo de la cuenta y el resto lo pone el sitio.

Los impuestos se calculan con Stripe Tax solo si la variable `STRIPE_TAX` vale `si`, y antes hay que registrar el domicilio y el IVA en Stripe. Los pendientes legales y fiscales están en `documentos/REVISION-JURIDICA.md`.
