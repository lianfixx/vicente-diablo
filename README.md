# Vicente Diablo | Música en vivo

Sitio público: https://vicente-diablo.emilianomilla.chatgpt.site

## Estado

El sitio publicado se hizo en otra plataforma y su fuente editable no está disponible. El 30/11/2026 se reconstruyó desde cero en `sitio/`, con el mismo diseño y comportamiento, comprobado contra el sitio vivo. Falta publicarlo y llenar los datos del responsable.

## Regla de diseño

Preservar la versión aprobada, identidad, recursos, secciones y comportamiento. No activar cobros, donaciones, formularios ni integraciones sin validar proveedores, beneficiarios y condiciones.

## Reglas de trabajo

- Leer primero `AGENTS.md`, `ia/REGLAS.md` y `ia/PROTOCOLO.md`.
- Separar fuente original recuperada, reconstrucción y propuesta; nunca etiquetar una reconstrucción como fuente original.
- No desplegar, publicar cambios en el sitio, enviar comunicaciones ni activar pagos sin autorización específica.
- Registrar cada cambio y su verificación en `CHANGELOG.md`.
- No incluir secretos, contraseñas, tokens, cookies, datos personales sensibles ni credenciales en Git. Usar variables de entorno locales ignoradas y GitHub Actions Secrets para ejecución protegida.

## Próximos pasos

1. Enviar a Vicente `documentos/cuestionario-vicente.pdf` y capturar sus respuestas en `config.js` y en las plantillas, sin subir datos privados al repositorio.
2. Llenar el responsable y los enlaces de pago en `config.js`.
3. Agregar el secreto `CLOUDFLARE_API_TOKEN` en GitHub para que se publique solo; después, elegir dominio. *(Sitio ya publicado en https://vicente-diablo.pages.dev.)*
4. Resolver los pendientes jurídicos de `documentos/REVISION-JURIDICA.md`, sección 3.

## Qué contiene este repositorio

| Carpeta | Qué es |
|---|---|
| `sitio/` | **El sitio, reconstruido desde cero el 30/11/2026.** HTML, CSS y JavaScript sin dependencias ni compilación. Conserva el diseño, las rutas, los 4 idiomas (español, inglés, neerlandés y francés), las animaciones, el reproductor de Spotify y el globo del sitio publicado. Coincide con él píxel a píxel (diferencia menor a 0.3 %). |
| `sitio/assets/js/config.js` | **Lo único que hay que editar:** WhatsApp, datos del responsable, enlaces de pago, fechas, destinos y canciones. |
| `documentos/` | Plantillas de contrato, cotización y rider; revisión jurídica (`REVISION-JURIDICA.md`); cuestionario para Vicente (`.md` y `.pdf`). |
| `recuperado/2026-11-18/` | Copia de lo que entregaba el sitio publicado, con hashes. Es la referencia del diseño. |
| `docs/` | Auditoría del 18/11/2026 e inspección del 12/11/2026, con su fe de erratas. |
| `pruebas/` | `verificar.py` (sin dependencias) y `navegador.js` (Playwright). |

La reconstrucción simplificada de la raíz (`index.html`, `contratar.html`…) se retiró el 30/11/2026; sigue en el historial de Git.

## Ver el sitio en local

```
cd sitio && python3 -m http.server 8930
```

Abrir http://localhost:8930. Debe servirse desde `sitio/` porque las rutas son absolutas.

## Verificar

```
python3 pruebas/verificar.py                 # enlaces, traducciones, registro, secretos, hashes
node pruebas/navegador.js                    # con el sitio servido en el puerto 8930
```

## Sitio nuevo (diciembre de 2026)

- Vista previa con cobros de prueba: https://nuevo.vicente-diablo.pages.dev (rama `nuevo` de Cloudflare Pages).
- `sitio/`: páginas estáticas; `functions/`: cobros con Stripe Checkout, Tax e Invoicing **en la cuenta de Emi («SISTEMAS DIGITALES»)**, sin cuenta de Vicente. Paquetes y precios: `functions/_catalogo.js`. Contacto, canciones y redes: `sitio/assets/js/datos.js`. Textos en 4 idiomas: `sitio/assets/js/textos.js`; después de editarlos, `python3 herramientas/generar.py`.
- Variables en Cloudflare: `STRIPE_SECRET_KEY` (llave restringida), `STRIPE_WEBHOOK_SECRET`. Nunca en el repositorio.
- En local: `.dev.vars` (ignorado) y `wrangler pages dev sitio --port 8788`; `stripe listen --forward-to localhost:8788/api/webhook`.
- Antes de cobrar de verdad: activar la cuenta de Stripe, domicilio y registro de IVA en Stripe Tax, `STRIPE_SECRET_KEY` de producción, precios reales y `prueba: false` en el catálogo.

## Publicar

El sitio se publica en **Cloudflare Pages**, proyecto `vicente-diablo` (https://vicente-diablo.pages.dev), autorizado por Emi el 30/11/2026. GitHub lo publica solo en cada cambio a `main` que toque `sitio/` (`.github/workflows/publicar-cloudflare.yml`), o a mano desde Actions → «Publicar en Cloudflare Pages» → Run workflow. Antes de publicar corre `pruebas/verificar.py`.

Requisito único: el secreto `CLOUDFLARE_API_TOKEN` en GitHub (Settings → Secrets and variables → Actions), con el permiso «Cloudflare Pages: Edit». Sin él, el flujo avisa y no publica.

**Estado al 30/11/2026:** publicado en producción desde `main` (`65c331b`) con `wrangler` desde la computadora en la nube de Emi (Simular Box «main», sesión de Cloudflare autorizada por OAuth). El secreto de GitHub aún no existe: Cloudflare bloquea la creación automática de llaves desde scripts, así que hay que crearla a mano. Mientras tanto, cada publicación se hace desde el box:

```
cd /workspace/vicente-diablo && git pull && /workspace/cf/node_modules/.bin/wrangler pages deploy sitio --project-name vicente-diablo --branch main
```

Antes de anunciar el sitio:

1. Llenar `responsable.operador` y, si habrá propinas, `pagos` en `config.js`. Sin esos datos, los avisos legales dicen «pendiente de publicar» y las propinas quedan apagadas.
2. En cada enlace de pago de Stripe, redirigir a `https://vicente-diablo.pages.dev/pago?estado=gracias` (o al dominio definitivo).
3. Si el dominio cambia, reemplazar `https://vicente-diablo.emilianomilla.chatgpt.site` en `sitio/**/*.html`, `robots.txt` y `sitemap.xml`. Mientras el sitio anterior siga en línea, las etiquetas canónicas apuntan a él.

## Diferencias con el sitio publicado

- Sin servidor: no hay panel de administración, base de datos ni reservas con pago inmediato. El formulario prepara el mensaje de WhatsApp (igual que hoy, ahora incluye el teléfono) y las propinas usan enlaces de pago.
- Textos legales reescritos conforme a la ley vigente (`documentos/REVISION-JURIDICA.md`); se publican en español. Se añadió el aviso de privacidad simplificado junto al formulario.
- Se corrigió una falla del sitio vivo: en pantallas grandes, al cargar arriba del todo mostraba el lema en lugar del título hasta el primer desplazamiento.
- El sitio no llama a ningún tercero al cargar; Spotify se conecta solo cuando la persona pulsa reproducir.
