/*
 * Pruebas de comportamiento del sitio en navegador (Playwright + Chromium).
 * Uso: con el sitio servido en http://localhost:8930 (cd sitio && python3 -m http.server 8930):
 *   node pruebas/navegador.js
 * No envía mensajes ni pagos: solo revisa lo que el sitio prepara.
 */
const { chromium, devices } = require("playwright");
const BASE = process.env.VD_BASE || "http://localhost:8930";
const fallos = [];
const ok = (cond, texto) => { console.log((cond ? "  ✓ " : "  ✗ ") + texto); if (!cond) fallos.push(texto); };

(async () => {
  const navegador = await chromium.launch();
  const nueva = async (opciones = {}) => {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, ...opciones });
    const p = await ctx.newPage();
    p.errores = [];
    p.on("pageerror", (e) => p.errores.push(e.message));
    p.externas = [];
    p.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== new URL(BASE).origin) p.externas.push(u.host); });
    return p;
  };

  console.log("Páginas");
  for (const ruta of ["/", "/contratar/", "/apoyar/", "/epk/", "/pago/", "/legal/privacidad/", "/legal/terminos/", "/legal/apoyo/"]) {
    const p = await nueva();
    const r = await p.goto(BASE + ruta, { waitUntil: "networkidle" });
    ok(r.status() === 200 && p.errores.length === 0, `${ruta} carga sin errores ${p.errores.join(" | ")}`);
    ok(p.externas.length === 0, `${ruta} no llama a terceros al cargar ${[...new Set(p.externas)].join(", ")}`);
    await p.context().close();
  }

  console.log("Tema e idioma");
  {
    const p = await nueva();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.click(".header-actions .icon-button");
    ok(await p.evaluate(() => document.documentElement.dataset.theme) === "dark", "el botón cambia a tema oscuro");
    await p.click(".language-button");
    ok(await p.isVisible("#language-options"), "se abre el menú de idiomas");
    await p.click('#language-options button[lang="nl"]');
    ok((await p.textContent(".film-dock .button")).includes("Luisteren"), "la portada pasa a neerlandés");
    ok((await p.getAttribute("html", "lang")) === "nl", "lang del documento = nl");
    await p.reload({ waitUntil: "networkidle" });
    ok(await p.evaluate(() => document.documentElement.dataset.theme) === "dark" && (await p.getAttribute("html", "lang")) === "nl", "tema e idioma se recuerdan al recargar");
    await p.click(".language-button");
    await p.click('#language-options button[lang="es"]');
    ok((await p.textContent(".film-dock .button")).includes("Escuchar"), "regresa a español sin perder textos");
    await p.context().close();
  }

  console.log("Reproductor");
  {
    const p = await nueva();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    ok(await p.locator(".release-list button").count() === 3, "«Más recientes» muestra 3 canciones");
    await p.click('[data-filtro="propias"]');
    ok(await p.locator(".release-list button").count() === 6, "«Canciones propias» muestra 6 canciones");
    await p.click(".release-list button:nth-child(5)");
    ok((await p.textContent(".record-caption strong")) === "Jazzectro", "elegir una canción cambia la portada");
    ok(await p.locator(".spotify-mount iframe").count() === 1, "Spotify se carga solo al pulsar");
    ok((await p.getAttribute(".spotify-mount iframe", "src")).startsWith("/spotify-player/?uri=spotify%3Atrack%3A5ODj33fzH7vkzGx3URjkAR"), "el puente recibe la canción elegida");
    await p.click(".spotify-disconnect");
    ok(await p.locator(".spotify-mount").count() === 0 && await p.evaluate(() => localStorage.getItem("vd-spotify-consent")) === null, "desconectar quita Spotify y el permiso");
    await p.context().close();
  }

  console.log("Contratar");
  {
    const p = await nueva();
    await p.goto(BASE + "/contratar/", { waitUntil: "networkidle" });
    ok(await p.isDisabled(".form-submit"), "sin fecha, «Preparar mensaje» está deshabilitado");
    const dias = p.locator(".calendar-days button:not([disabled])");
    ok(await dias.count() > 0, "el calendario ofrece días");
    await p.click(".calendar-heading button[aria-label]:last-child");
    await p.locator(".calendar-days button").nth(14).click();
    const fecha = await p.inputValue('input[type="date"]');
    ok(/^\d{4}-\d{2}-15$/.test(fecha), "elegir un día llena la fecha del formulario");
    await p.fill('input[name="name"]', "Prueba");
    await p.fill('input[name="email"]', "prueba@example.com");
    await p.fill('input[name="city"]', "Puerto Escondido, México");
    await p.fill('input[name="event"]', "Boda");
    await p.check('input[name="accepted"]');
    await p.click(".form-submit");
    const enlace = await p.getAttribute("[data-mensaje]", "href");
    const texto = decodeURIComponent((enlace || "").split("text=")[1] || "");
    ok(enlace && enlace.startsWith("https://wa.me/529541257547?text="), "prepara el enlace de WhatsApp sin enviarlo");
    ok(texto.includes("Hola, quiero contratar a Vicente Diablo.") && texto.includes(fecha) && texto.includes("Boda") && texto.includes("Duración solicitada: 90 min"), "el mensaje lleva los datos del evento");
    await p.context().close();
  }

  console.log("Propinas (sin configurar)");
  {
    const p = await nueva();
    await p.goto(BASE + "/apoyar/", { waitUntil: "networkidle" });
    ok(await p.isDisabled(".amount-options button >> nth=0"), "importes deshabilitados mientras no haya enlaces de pago");
    ok((await p.textContent(".support-form .form-note")).includes("aún no están habilitadas"), "lo dice en pantalla");
    await p.context().close();
  }

  console.log("Propinas (configuración simulada)");
  {
    const p = await nueva();
    await p.route("**/assets/js/config.js", async (ruta) => {
      const original = await (await ruta.fetch()).text();
      const extra = `;Object.assign(window.VD_CONFIG.responsable.operador,{nombre:"Operador de prueba",domicilio:"Calle 1, Puerto Escondido, Oax.",correo:"pruebas@example.com"});
        window.VD_CONFIG.pagos={activo:true,enlaces:{75:"https://pago.example/75",150:"https://pago.example/150",300:"",libre:"https://pago.example/libre"},minimo:20,maximo:10000};`;
      await ruta.fulfill({ body: original + extra, contentType: "text/javascript" });
    });
    await p.route("https://pago.example/**", (ruta) => ruta.fulfill({ body: "pago simulado", contentType: "text/plain" }));
    await p.goto(BASE + "/apoyar/", { waitUntil: "networkidle" });
    ok(!(await p.isDisabled('[data-importe="75"]')) && await p.isDisabled('[data-importe="300"]'), "con enlaces, se habilitan solo los importes configurados");
    await p.click('[data-importe="75"]');
    await p.waitForURL("https://pago.example/75");
    ok(true, "el botón de $75 abre su enlace de pago");
    await p.goto(BASE + "/legal/privacidad/", { waitUntil: "networkidle" });
    ok((await p.textContent(".legal-sections")).includes("Operador de prueba") && (await p.getAttribute('.legal-sections a[data-config]', "href")) === "mailto:pruebas@example.com", "el aviso muestra los datos del responsable");
    ok((await p.textContent("[data-estado-legal]")).includes("Propinas habilitadas"), "el estado legal dice que las propinas están habilitadas");
    await p.context().close();
  }

  console.log("Celular");
  {
    const p = await nueva({ ...devices["iPhone 13"] });
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "sin desplazamiento horizontal");
    await p.context().close();
  }

  await navegador.close();
  console.log(fallos.length ? `RESULTADO: falló (${fallos.length})` : "RESULTADO: aprobado");
  process.exit(fallos.length ? 1 : 0);
})();
