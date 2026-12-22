/*
 * Pruebas del sitio en navegador (Playwright + Chromium).
 * Con el sitio y sus funciones en local (wrangler pages dev sitio --port 8788, con .dev.vars de prueba):
 *   node pruebas/navegador.js
 * VD_BASE cambia la dirección (por ejemplo, la vista previa de Cloudflare).
 * Según lo que responda /api/catalogo, prueba la reserva y las propinas abiertas o cerradas.
 * No paga nada: solo comprueba que el sitio lleve al pago de Stripe en modo prueba.
 */
const { chromium, devices } = require("playwright");
const BASE = process.env.VD_BASE || "http://127.0.0.1:8788";
const fallos = [];
const ok = (cond, texto) => { console.log((cond ? "  ✓ " : "  ✗ ") + texto); if (!cond) fallos.push(texto); };

(async () => {
  const navegador = await chromium.launch();
  const nueva = async (opciones = {}) => {
    const ctx = await navegador.newContext({ viewport: { width: 1280, height: 860 }, locale: "es-MX", ...opciones });
    const p = await ctx.newPage();
    p.errores = []; p.externas = [];
    p.on("pageerror", (e) => p.errores.push(e.message));
    p.on("console", (m) => { if (m.type() === "error") p.errores.push(m.text().slice(0, 140)); });
    p.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== new URL(BASE).origin && !u.protocol.startsWith("data")) p.externas.push(u.host); });
    return p;
  };

  const estado = await (await fetch(`${BASE}/api/catalogo`)).json();
  console.log(`Reservas ${estado.reservas ? "abiertas" : "cerradas"}, propinas ${estado.propinas ? "abiertas" : "cerradas"}`);
  if (process.env.VD_CON_STRIPE === "1") ok(estado.reservas && estado.propinas, "con Stripe de prueba, todo está abierto");

  console.log("Páginas");
  for (const ruta of ["/", "/legal/privacidad/", "/legal/terminos/", "/legal/propinas/", "/gracias/?tipo=reserva", "/gracias/?tipo=propina"]) {
    const p = await nueva();
    const r = await p.goto(BASE + ruta, { waitUntil: "networkidle" });
    ok(r.status() === 200 && p.errores.length === 0, `${ruta} carga sin errores ${p.errores.join(" | ")}`);
    ok(p.externas.length === 0, `${ruta} no llama a terceros al cargar ${[...new Set(p.externas)].join(", ")}`);
    ok(await p.locator("h1").count() === 1, `${ruta} tiene un solo h1`);
    await p.context().close();
  }
  {
    const p = await nueva();
    const r = await p.goto(BASE + "/no-existe", { waitUntil: "networkidle" });
    ok(r.status() === 404 && (await p.textContent("h1")).includes("no existe"), "una ruta inexistente responde 404 con su página");
    await p.context().close();
  }

  console.log("Idiomas y teclado");
  {
    const p = await nueva();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    ok((await p.textContent("h1")).includes("en tu evento"), "español por defecto en un navegador en español");
    await p.selectOption("#idioma", "nl");
    ok((await p.textContent("h1")).includes("op jouw evenement") && (await p.getAttribute("html", "lang")) === "nl", "cambia a neerlandés");
    await p.reload({ waitUntil: "networkidle" });
    ok((await p.textContent("h1")).includes("op jouw evenement"), "recuerda el idioma");
    await p.selectOption("#idioma", "fr");
    ok((await p.textContent("#contratar h2")).includes("Réserver"), "cambia a francés");
    await p.selectOption("#idioma", "es");
    await p.keyboard.press("Tab");
    ok(await p.evaluate(() => document.activeElement.classList.contains("saltar")), "el primer Tab llega a «Saltar al contenido»");
    await p.context().close();
  }

  if (!estado.reservas) {
    console.log("Reserva cerrada");
    const p = await nueva();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    ok(await p.isHidden("#reserva") && await p.isHidden("#desde") && !estado.regiones, "no muestra formulario ni precios");
    ok(await p.isVisible("#cotizar a") && /wa\.me\/\d+\?text=Hola/.test(await p.getAttribute("#cotizar a", "href")), "pide cotización por WhatsApp");
    await p.selectOption("#idioma", "en");
    ok(/text=Hello/.test(await p.getAttribute("#cotizar a", "href")) && /written quote/.test(await p.textContent("#contratar-intro")), "traduce la cotización");
    const r = await p.request.post(BASE + "/api/reservar", { data: { paquete: "costa-solo" } });
    ok(r.status() === 503, "el servidor rechaza reservas");
    await p.context().close();
  }

  if (estado.reservas) {
    console.log("Reserva");
    const p = await nueva();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    ok(!(await p.isHidden("#desde")) && /\$6,000/.test(await p.textContent("#desde")), "la portada muestra el precio desde, con IVA");
    ok(await p.isDisabled("#pagar"), "sin paquete ni fecha no se puede pagar");
    ok(await p.locator("#paquetes .paquete").count() === 3, "la costa ofrece 3 paquetes");
    await p.click("#regiones button:nth-child(3)");
    ok(/€/.test(await p.textContent("#paquetes")), "Europa muestra precios en euros");
    await p.click("#regiones button:nth-child(1)");
    await p.click("#paquetes .paquete:nth-child(2)");
    const dia = p.locator("#cal-dias button:not([disabled])").first();
    await dia.click();
    ok(!(await p.isDisabled("#pagar")) && /4,750/.test(await p.textContent("#pagar")), "con dúo y fecha, el botón cobra el 50 % ($4,750)");
    ok(/9,500/.test(await p.textContent("#resumen-total")) && /4,750/.test(await p.textContent("#resumen-saldo")), "el resumen muestra total y saldo");
    await p.click("#pagar");
    ok((await p.textContent("#reserva-error")).includes("Revisa"), "sin datos, avisa qué falta");
    ok(await p.getAttribute('input[name="nombre"]', "aria-invalid") === "true", "marca los campos faltantes");
    if (process.env.VD_CON_STRIPE === "1") {
      await p.fill('input[name="nombre"]', "Cliente Prueba");
      await p.fill('input[name="correo"]', "cliente.prueba@example.com");
      await p.fill('input[name="lugar"]', "Hotel Prueba, Puerto Escondido");
      await p.fill('input[name="hora"]', "20:00");
      await p.check('input[name="acepto"]');
      await Promise.all([p.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 }), p.click("#pagar")]);
      ok(true, "lleva al pago de Stripe (modo prueba)");
    }
    await p.context().close();
  }

  console.log("Música y propinas");
  {
    const p = await nueva();
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    ok(await p.locator("#canciones .cancion").count() === 4 && await p.locator("#redes a").count() === 4, "lista canciones y redes");
    ok(await p.locator("#reproductor iframe").count() === 0, "Spotify no se carga hasta pulsar");
    await p.click("#canciones .cancion >> nth=1");
    ok((await p.getAttribute("#reproductor iframe", "src")).includes("track/66HvHJwrvl911i8CBeVYoS"), "al pulsar se carga la canción elegida");
    if (!estado.propinas) {
      ok(await p.isHidden("#propina") && await p.isVisible("#donar-cerrado"), "sin cobros, no muestra el formulario de propina");
      ok((await p.request.post(BASE + "/api/propina", { data: { importe: 100 } })).status() === 503, "el servidor rechaza propinas");
    } else {
    ok(/150/.test(await p.textContent("#dar")), "la propina sugiere $150");
    await p.fill('#propina input[name="otro"]', "5");
    await p.click("#dar");
    ok(!(await p.isHidden("#propina-error")), "rechaza menos de $20");
    if (process.env.VD_CON_STRIPE === "1") {
      await p.fill('#propina input[name="otro"]', "80");
      await Promise.all([p.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 }), p.click("#dar")]);
      ok(true, "la propina lleva al pago de Stripe (modo prueba)");
    }
    }
    await p.context().close();
  }

  console.log("Celular");
  {
    const p = await nueva({ ...devices["iPhone 13"] });
    await p.goto(BASE + "/#donar", { waitUntil: "networkidle" });
    ok(await p.evaluate(() => Math.abs(document.querySelector("#donar").getBoundingClientRect().top) < 120), "un enlace a /#donar llega a esa sección");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "sin desplazamiento horizontal");
    await p.context().close();
  }

  await navegador.close();
  console.log(fallos.length ? `RESULTADO: falló (${fallos.length})` : "RESULTADO: aprobado");
  process.exit(fallos.length ? 1 : 0);
})();
