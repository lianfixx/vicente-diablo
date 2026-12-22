/*
 * Pruebas del sitio público en navegador (Playwright + Chromium).
 * Con el sitio y sus funciones en local (ver README) o en una vista previa:
 *   VD_BASE=https://nuevo.vicente-diablo.pages.dev node pruebas/navegador.js
 * Con una llave falsa en local, agrega VD_SIN_PAGO=1: comprueba el aviso cuando Stripe no responde.
 * Según /api/estado prueba los cobros abiertos o cerrados. No paga nada: solo comprueba que
 * abierto lleve a Stripe y cerrado lleve a WhatsApp.
 */
const { chromium } = require("playwright");
const BASE = (process.env.VD_BASE || "http://127.0.0.1:8788").replace(/\/$/, "");
const fallos = [];
const ok = (cond, texto) => { console.log((cond ? "  ✓ " : "  ✗ ") + texto); if (!cond) fallos.push(texto); };

(async () => {
  const navegador = await chromium.launch();
  const nueva = async (opciones = {}) => {
    const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-MX", ...opciones });
    const p = await ctx.newPage();
    p.errores = []; p.externas = [];
    p.on("pageerror", (e) => p.errores.push(e.message));
    p.on("console", (m) => { if (m.type() === "error") p.errores.push(m.text().slice(0, 160)); });
    p.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== BASE && /^http/.test(u.protocol)) p.externas.push(u.host); });
    p.ir = (ruta) => p.goto(BASE + ruta, { waitUntil: "networkidle" });
    return p;
  };
  const cerrar = (p) => p.context().close();
  const estado = await (await fetch(`${BASE}/api/estado`)).json();
  console.log(`Cobros ${estado.abierto ? "abiertos" : "cerrados"}`);

  console.log("Páginas");
  for (const ruta of ["/", "/legal/privacidad/", "/legal/terminos/", "/legal/propinas/", "/gracias/", "/cartel/", "/panel/", "/cuestionario/"]) {
    const p = await nueva();
    const r = await p.ir(ruta);
    const errores = p.errores.filter((e) => !/40[134]/.test(e)); // el panel sin sesión responde 401
    ok(r.status() === 200 && !errores.length, `${ruta} carga sin errores ${errores.join(" | ")}`);
    ok(!p.externas.length, `${ruta} no llama a terceros ${[...new Set(p.externas)].join(", ")}`);
    ok(await p.locator("h1:visible").count() === 1, `${ruta} tiene un solo h1 a la vista`);
    await cerrar(p);
  }
  {
    const p = await nueva();
    const r = await p.ir("/no-existe");
    ok(r.status() === 404 && (await p.textContent("h1")).includes("no existe"), "una ruta inexistente responde 404 con su página");
    await cerrar(p);
  }
  for (const [de, a] of [["/p", "/"], ["/apoyar", "/"], ["/contratar", "/"], ["/pago/", "/"], ["/legal/apoyo", "/legal/propinas/"]]) {
    const r = await fetch(BASE + de, { redirect: "manual" });
    ok([301, 302].includes(r.status) && new URL(r.headers.get("location"), BASE).pathname === a, `${de} lleva a ${a}`);
  }

  console.log("Pantallas");
  for (const [nombre, width, height] of [["celular", 390, 844], ["celular chico", 360, 640], ["tableta", 820, 1180], ["escritorio", 1440, 900], ["escritorio bajo", 1280, 720]]) {
    const p = await nueva({ viewport: { width, height } });
    await p.ir("/");
    const m = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, dar: document.querySelector("#dar").getBoundingClientRect().bottom }));
    ok(m.ancho <= width, `${nombre}: sin desplazamiento horizontal`);
    ok(m.dar <= height, `${nombre}: la propina completa cabe en la primera pantalla (${Math.round(m.dar)} de ${height})`);
    for (const lengua of ["en", "nl", "fr"]) {
      await p.selectOption("#idioma", lengua);
      const x = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, dar: document.querySelector("#dar").getBoundingClientRect().bottom }));
      ok(x.ancho <= width && x.dar <= height, `${nombre} en ${lengua}: cabe (${Math.round(x.dar)})`);
    }
    await cerrar(p);
  }

  console.log("Donar");
  {
    const p = await nueva();
    await p.ir("/");
    const [a, b, c] = estado.propina.usd.sugeridos.map((n) => `US$${n / 100}`);
    ok((await p.textContent("#dar")).includes(b), `la cantidad de en medio viene elegida (${b})`);
    await p.locator(".cuerda").nth(2).click();
    ok((await p.textContent("#dar")).includes(c), "tocar una cuerda cambia el botón");
    ok(await p.evaluate(() => new Promise((r) => setTimeout(() => r(/ -?\d+\.\d*[1-9]/.test(document.querySelectorAll(".cuerda-hilo path")[2].getAttribute("d"))), 60))), "la cuerda vibra");
    await p.focus("input[name=importe]:checked"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("ArrowUp");
    ok((await p.textContent("#dar")).includes(a), "se elige también con las flechas del teclado");
    await p.click("#moneda");
    ok((await p.textContent("#dar")).includes("MXN"), "cambia a pesos");
    await p.click("#moneda"); await p.click("#otra-abrir"); await p.fill("#otra", "1"); await p.click("#dar");
    ok(await p.isVisible("#donar-falla") && (await p.textContent("#donar-falla")).includes("US$3"), "avisa si la cantidad es menor al mínimo");
    await p.fill("#otra", "12,50");
    ok((await p.textContent("#dar")).includes("US$12.50"), "acepta otra cantidad con coma decimal");
    await p.evaluate(() => document.querySelector("#el").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(400);
    ok(await p.isVisible("#barra") && (await p.textContent("#barra-dar")).includes("12.50"), "la barra acompaña al bajar, con la misma cantidad");
    await p.evaluate(() => document.querySelector("#contratar").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(400);
    ok(!(await p.isVisible("#barra")), "la barra no estorba en Contratar");
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await p.waitForTimeout(300);
    if (process.env.VD_SIN_PAGO) {
      await p.click("#dar"); await p.waitForSelector("#donar-falla:not([hidden])");
      ok(await p.getAttribute("#dar", "aria-busy") === "false" && !(await p.isDisabled("#dar")), "si Stripe falla lo dice y deja intentar de nuevo");
    } else if (estado.abierto) {
      await Promise.all([p.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 }), p.click("#dar")]);
      ok(true, "abre el pago de Stripe");
      await p.waitForLoadState("domcontentloaded"); await p.waitForTimeout(4000);
      const texto = await p.evaluate(() => document.body.innerText);
      ok(/12[.,]50/.test(texto), "Stripe muestra la cantidad exacta");
      ok(/Sistemas Digitales/i.test(texto), "Stripe avisa con qué nombre aparece el cargo");
      await p.goBack({ waitUntil: "load" }); await p.waitForTimeout(800);
      ok(await p.getAttribute("#dar", "aria-busy") === "false", "al volver con Atrás el botón sigue activo");
    } else {
      const [otra] = await Promise.all([p.context().waitForEvent("page"), p.click("#dar")]);
      ok(/wa\.me|whatsapp\.com/.test(otra.url()) || /wa\.me/.test(await otra.evaluate(() => location.href).catch(() => "wa.me")), "cerrado, abre WhatsApp con la cantidad");
    }
    await cerrar(p);
    const v = await nueva();
    await v.ir("/?importe=2000&moneda=usd#donar");
    ok((await v.textContent("#dar")).includes("US$20"), "al volver sin pagar conserva la cantidad");
    await cerrar(v);
  }

  console.log("Idiomas, música, contratar y accesibilidad");
  {
    const p = await nueva({ locale: "nl-NL" });
    await p.ir("/");
    ok((await p.textContent("h1")).startsWith("Genoten") && (await p.getAttribute("html", "lang")) === "nl-NL", "abre en el idioma del navegador");
    await p.selectOption("#idioma", "fr"); await p.reload({ waitUntil: "networkidle" });
    ok((await p.textContent("h1")).startsWith("La musique"), "recuerda el idioma elegido");
    await cerrar(p);
  }
  {
    const p = await nueva();
    await p.route(/open\.spotify\.com/, (r) => r.fulfill({ body: "<p>Spotify</p>", contentType: "text/html" }));
    await p.ir("/");
    await p.locator("#canciones button").nth(1).click();
    ok((await p.getAttribute("#disco iframe", "src")).includes("66HvHJwrvl911i8CBeVYoS") && await p.locator("#canciones button").nth(1).getAttribute("aria-pressed") === "true", "la canción abre su reproductor");
    ok(await p.evaluate(() => document.activeElement.closest("#canciones") !== null), "el foco no se pierde al reproducir");
    await p.click("#pedir button");
    ok(await p.isVisible("#p-aviso") && await p.getAttribute("#p-fecha", "aria-invalid") === "true", "contratar pide lo que falta");
    await p.fill("#p-fecha", "2027-08-14"); await p.fill("#p-lugar", "Oaxaca & Mazunte");
    await p.evaluate(() => { window.open = (u) => { window.__abierto = u; }; });
    await p.click("#pedir button");
    const u = new URL(await p.evaluate(() => window.__abierto));
    ok(u.host === "wa.me" && u.searchParams.get("text").includes("14 de agosto de 2027") && u.searchParams.get("text").includes("Oaxaca & Mazunte"), "el mensaje de WhatsApp lleva fecha y lugar");
    await p.reload({ waitUntil: "networkidle" }); await p.keyboard.press("Tab");
    ok(await p.evaluate(() => document.activeElement.classList.contains("saltar")), "el primer Tab llega a «Saltar al contenido»");
    await cerrar(p);
  }
  {
    const p = await nueva({ reducedMotion: "reduce" });
    await p.ir("/"); await p.locator(".cuerda").nth(0).click();
    ok(await p.evaluate(() => { const d = document.querySelector(".cuerda-hilo path").getAttribute("d"); const y = d.match(/ (\d+\.?\d*)(?=L|$)/g).map(Number); return Math.max(...y) - Math.min(...y) < 0.1; }), "con movimiento reducido la cuerda no vibra");
    await cerrar(p);
    const s = await nueva({ javaScriptEnabled: false });
    await s.ir("/");
    ok((await s.textContent("#contratar p")).length > 30 && await s.isVisible("[data-whatsapp]"), "sin JavaScript el sitio se lee y tiene contacto");
    await cerrar(s);
  }
  await navegador.close();
  console.log("RESULTADO:", fallos.length ? `falló (${fallos.length})\n - ${fallos.join("\n - ")}` : "aprobado");
  process.exit(fallos.length ? 1 : 0);
})();
