# Vicente Diablo | Música en vivo

Sitio de Vicente Diablo, músico de Puerto Escondido. Sirve para dejarle una propina, conocer su música y contratarlo.

- Sitio: https://vicente-diablo.pages.dev
- Vista previa, con pagos de prueba: https://nuevo.vicente-diablo.pages.dev

Antes de tocar algo, lee `AGENTS.md`, `ia/REGLAS.md` y `ia/PROTOCOLO.md`. Cada cambio se registra en `CHANGELOG.md`.

## Cómo funciona

- **Propinas.** Cada quien escribe su cantidad, con cuatro sugerencias debajo, y paga en la página de Stripe. La moneda sale del idioma (español, pesos; inglés, dólares; neerlandés y francés, euros) y se puede cambiar. Cobra la cuenta de Emi, «Sistemas Digitales», por encargo de Vicente. El cartel con QR está en `/cartel/` y manda a `/p`.
- **Contrataciones.** En la portada se elige zona, formato y día, se ve el precio total y se paga ahí mismo el 50 %. El saldo llega por correo como factura de Stripe y vence 7 días antes del evento. Los precios se ponen en el panel (Ajustes, «Precios para reservar en línea»). Sin precios, con los cobros apagados, para otro país o con menos de 15 días, el mismo formulario termina en WhatsApp, y desde el panel se manda una cotización con su enlace.
- **Panel.** En `/panel/` están las propinas y sus mensajes, las cotizaciones, las fechas ocupadas, los conciertos, las cantidades sugeridas, los precios y el interruptor «Cobros en línea».
- **Cuestionario.** Vicente contesta en `/cuestionario/` con un enlace que se crea desde el panel.

## Qué hay en cada carpeta

| Carpeta | Contenido |
|---|---|
| `sitio/` | Páginas, estilos y JavaScript, sin librerías ni compilación. `cielo.js` dibuja el cielo de la portada (WebGL), `musica.js` los discos y videos, `viaje.js` la ruta y `contratar.js` la reserva. Textos en español, inglés, neerlandés y francés en `assets/js/textos.js`; contacto, canciones y videos en `assets/js/datos.js`; las figuras de papel, en `assets/img/papel.svg`. |
| `functions/` | Cobros, cotizaciones y panel (Cloudflare Pages Functions). |
| `datos/` | Tablas de la base D1. |
| `herramientas/` | `generar.py` escribe los textos legales, `/gracias/` y la página 404, y copia al HTML los textos en español. `qr.mjs` genera el QR del cartel. |
| `documentos/` | Revisión jurídica y plantillas de cotización, contrato y rider. |
| `pruebas/` | Verificación del repositorio, del servidor y del sitio en navegador. |
| `recuperado/`, `docs/` | Historia: copia del sitio anterior y auditorías. No se editan. |

Después de cambiar `textos.js` o un texto legal: `python3 herramientas/generar.py`.

## Probar en tu computadora

```
npx wrangler d1 migrations apply DB --local
npx wrangler pages dev --port 8788
```

Las llaves de prueba de Stripe van en `.dev.vars`, que Git ignora. Sin llaves, el sitio abre con los cobros cerrados. Para recibir los avisos de Stripe: `stripe listen --forward-to localhost:8788/api/webhook`.

```
python3 pruebas/verificar.py     # enlaces, traducciones, registro y secretos
node pruebas/servidor.mjs        # cobros, cotizaciones y panel, con Stripe simulado
node pruebas/navegador.js        # el sitio en navegador (Playwright), con wrangler encendido
```

## Entrar al panel

No hay contraseñas. Cada dispositivo entra con un enlace de un solo uso que dura 24 horas y queda conectado 180 días. Quien ya entró crea desde el panel el enlace de otro dispositivo o persona, y ahí mismo puede quitar uno perdido.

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

## Publicar

Solo con autorización de Emi. Primero las tablas, después el sitio, desde la raíz del repositorio:

```
npx wrangler pages deploy --branch nuevo    # vista previa
npx wrangler pages deploy --branch main     # producción
```

`.github/workflows/publicar-cloudflare.yml` publica cada cambio a `main` cuando existe en GitHub el secreto `CLOUDFLARE_API_TOKEN`. Hoy falta, así que se publica a mano.

## Qué falta para cobrar

Con una llave de prueba todo está abierto. Con la llave real no se cobra nada hasta terminar estos pasos:

1. **Activar la cuenta de Stripe** «Sistemas Digitales» con los datos de su titular, y describir ahí que cobra propinas y presentaciones por encargo de un músico. El motivo está en `documentos/REVISION-JURIDICA.md`, sección 3.
2. **Guardar la llave real** en Cloudflare Pages como secreto `STRIPE_SECRET_KEY` de producción: `npx wrangler pages secret put STRIPE_SECRET_KEY`. Nunca en el repositorio.
3. **Revisar el webhook** en Stripe: debe apuntar a `https://vicente-diablo.pages.dev/api/webhook` con tres eventos, `checkout.session.completed`, `checkout.session.async_payment_succeeded` e `invoice.paid`. Su firma se guarda como secreto `STRIPE_WEBHOOK_SECRET`.
4. **Encender los recibos por correo** en Stripe (Configuración → Negocio → Correos a clientes → «Pagos realizados») y completar los datos públicos: nombre legal, domicilio, correo de atención y enlace al aviso de privacidad. Sin esto el sitio promete un recibo que no llega. En modo de prueba no se mandan recibos.
5. **Poner los precios** en el panel. Con la llave real nunca se cobran los de prueba: sin precios guardados, contratar sigue por WhatsApp.
6. **Encender «Cobros en línea»** en el panel. Al encenderlo se comprueba que Stripe acepte cobros; si no, sigue apagado y dice por qué.

Los impuestos se calculan con Stripe Tax solo si la variable `STRIPE_TAX` vale `si`, y antes hay que registrar el domicilio y el IVA en Stripe. Los pendientes legales y fiscales están en `documentos/REVISION-JURIDICA.md`.
