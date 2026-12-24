/*
 * Pruebas del sitio público en navegador (Playwright + Chromium).
 * Con el sitio y sus funciones en local (ver README) o en una vista previa:
 *   VD_BASE=https://nuevo.vicente-diablo.pages.dev node pruebas/navegador.js
 * Con una llave falsa en local, agrega VD_SIN_PAGO=1: comprueba el aviso cuando Stripe no responde.
 * Con VD_RESERVA=1 abre además una reserva real de prueba en Stripe (deja una fila sin pagar en la base).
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
  /** El formulario de Stripe vive en marcos aparte. */
  const textoStripe = async (p) => {
    await p.waitForLoadState("domcontentloaded"); await p.waitForTimeout(4000);
    return (await Promise.all(p.frames().map((f) => f.evaluate(() => document.body.innerText).catch(() => "")))).join("\n");
  };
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
    ok(r.status() === 404 && (await p.textContent("h1")).includes("al diablo"), "una ruta inexistente responde 404 con su página");
    await cerrar(p);
  }
  for (const [de, a] of [["/p", "/"], ["/apoyar", "/"], ["/contratar", "/"], ["/pago/", "/"], ["/legal/apoyo", "/legal/propinas/"]]) {
    const r = await fetch(BASE + de, { redirect: "manual" });
    ok([301, 302].includes(r.status) && new URL(r.headers.get("location"), BASE).pathname === a, `${de} lleva a ${a}`);
  }

  console.log("Pantallas");
  const idioma = (p, l) => p.click(`[data-idioma=${l}]`);
  const cabe = (p) => p.evaluate(() => {
    const caja = (s) => document.querySelector(s).getBoundingClientRect(), m = caja("#monto-caja"), h = caja("h1"), i = caja(".idiomas");
    return { ancho: document.documentElement.scrollWidth, dar: caja("#dar").bottom, sugerencias: caja("#puas").top - m.bottom, titulo: Math.max(h.right, i.right), arriba: i.top >= 0 && i.bottom <= innerHeight };
  });
  for (const [nombre, width, height] of [["celular", 390, 844], ["celular chico", 360, 640], ["celular angosto", 320, 568], ["celular acostado", 844, 390], ["tableta", 820, 1180], ["escritorio", 1440, 900], ["escritorio bajo", 1280, 720], ["pantalla grande", 1920, 1080]]) {
    const p = await nueva({ viewport: { width, height } });
    await p.ir("/?idioma=es");
    for (const lengua of ["es", "en", "nl", "fr"]) {
      await idioma(p, lengua); await p.waitForTimeout(450);
      const m = await cabe(p);
      ok(m.ancho <= width && m.titulo <= width + 1, `${nombre} en ${lengua}: nada se sale por los lados`);
      ok(m.dar <= height && m.sugerencias > 0 && m.arriba, `${nombre} en ${lengua}: idioma, monto, sugerencias y botón caben en la primera pantalla (${Math.round(m.dar)} de ${height})`);
    }
    await cerrar(p);
  }

  console.log("Donar");
  {
    const p = await nueva();
    await p.ir("/");
    const boton = () => p.textContent("#dar"), pesos = estado.propina.mxn.sugeridos.map((n) => `$${(n / 100).toLocaleString("es-MX")}`);
    ok((await boton()).includes(pesos[1]) && (await p.inputValue("[data-moneda]")) === "mxn", `en español se da en pesos y la segunda cantidad ya está escrita (${pesos[1]})`);
    ok(await p.locator("main p.falla:visible").count() === 0, "abre sin avisos de error");
    await p.locator(".pua").nth(2).click();
    ok((await boton()).includes(pesos[2]) && (await p.locator(".pua").nth(2).getAttribute("aria-pressed")) === "true", "tocar una sugerencia la escribe en el monto");
    ok((await p.getAttribute("html", "data-nivel")) === "3" && (await p.textContent("#remate")) !== "Con una propina le basta.", "el cielo y la frase cambian con el monto");
    await p.fill("#monto", "1"); await p.click("#dar");
    ok(await p.isVisible("#donar-falla") && (await p.textContent("#donar-falla")).includes(`$${estado.propina.mxn.minimo / 100}`), "avisa si la cantidad es menor al mínimo");
    for (const [escrito, dice] of [["1.000", "$1,000"], ["1,000", "$1,000"], ["$ 80", "$80"], ["80 pesos", "$80"], ["75,50", "$75.50"]]) {
      await p.fill("#monto", escrito);
      ok((await boton()).includes(dice), `entiende «${escrito}» como ${dice}`);
    }
    await p.fill("#monto", "abc");
    ok(!/\d/.test(await boton()), "sin cantidad, el botón no inventa una");
    await p.locator(".pua").nth(1).click();
    for (const [lengua, moneda, signo] of [["en", "usd", "$"], ["nl", "eur", "€"], ["fr", "eur", "€"], ["es", "mxn", "$"]]) {
      await idioma(p, lengua); await p.waitForTimeout(450);
      const n = String(estado.propina[moneda].sugeridos[1] / 100);
      ok((await p.inputValue("[data-moneda]")) === moneda && (await boton()).includes(n) && (await boton()).includes(signo), `en ${lengua} se paga en ${moneda.toUpperCase()} con la misma sugerencia (${(await boton()).trim()})`);
    }
    await p.selectOption("#propina [data-moneda]", "eur");
    ok((await boton()).includes("€") && (await p.inputValue("#reserva [data-moneda]")) === "eur", "la moneda se puede cambiar a mano y vale también para contratar");
    await p.fill("#monto", "12,50");
    await p.evaluate(() => document.querySelector("#el").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(500);
    ok(await p.isVisible("#dock") && (await p.textContent("#dock-dar")).includes("12.50"), "la barra acompaña al bajar, con la misma cantidad");
    ok(await p.locator(".idiomas").isVisible(), "el idioma sigue a la vista al bajar");
    await p.evaluate(() => document.querySelector("#contratar").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(500);
    ok(!(await p.isVisible("#dock")), "la barra no estorba en Contratar");
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await p.waitForTimeout(300);
    if (process.env.VD_SIN_PAGO) {
      await p.click("#dar"); await p.waitForSelector("#donar-falla:not([hidden])");
      ok(await p.getAttribute("#dar", "aria-busy") === "false" && !(await p.locator(".telon").count() && await p.locator(".telon").evaluate((e) => e.style.getPropertyValue("--r") !== "0px")), "si Stripe falla lo dice y deja intentar de nuevo");
    } else if (estado.abierto) {
      await Promise.all([p.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 }), p.click("#dar")]);
      ok(true, "abre el pago de Stripe");
      const texto = await textoStripe(p);
      ok(/12[.,]50/.test(texto) && /€|EUR/.test(texto), "Stripe muestra la cantidad y la moneda exactas");
      ok(/Sistemas Digitales/i.test(texto), "Stripe avisa con qué nombre aparece el cargo");
      await p.goBack({ waitUntil: "load" }); await p.waitForTimeout(1200);
      ok(await p.getAttribute("#dar", "aria-busy") === "false" && !(await p.locator(".telon").count()), "al volver con Atrás el botón sigue activo");
    } else {
      const [otra] = await Promise.all([p.context().waitForEvent("page"), p.click("#dar")]);
      ok(/wa\.me|whatsapp\.com/.test(otra.url()) || /wa\.me/.test(await otra.evaluate(() => location.href).catch(() => "wa.me")), "cerrado, abre WhatsApp con la cantidad");
    }
    await cerrar(p);
    const v = await nueva();
    await v.ir("/?importe=2000&moneda=usd#donar");
    ok((await v.textContent("#dar")).includes("US$20"), "al volver sin pagar conserva cantidad y moneda");
    await cerrar(v);
  }

  console.log("Conexión lenta, cobros cerrados y aviso de pago");
  {
    const p = await nueva();
    await p.route("**/api/estado", () => {}); // nunca responde
    await p.goto(BASE + "/", { waitUntil: "load" });
    ok(!(await p.textContent("#dar")).includes("WhatsApp"), "sin respuesta del servidor sigue ofreciendo el pago");
    await p.route("**/api/propina", (r) => r.fulfill({ status: 503, json: { error: "cerrado" } }));
    await p.route(/wa\.me/, (r) => r.fulfill({ body: "WhatsApp", contentType: "text/html" }));
    await Promise.all([p.waitForURL(/wa\.me/), p.click("#dar")]);
    ok(new URL(p.url()).searchParams.get("text").includes("$200"), "si resulta que está cerrado, sigue por WhatsApp con la cantidad");
    await cerrar(p);
    const c = await nueva();
    await c.route("**/api/estado", (r) => r.fulfill({ json: { ...estado, abierto: false, reserva: null } }));
    await c.ir("/");
    ok((await c.textContent("#dar")).includes("WhatsApp"), "cerrado, el botón de dar dice que abre WhatsApp");
    ok((await c.textContent("#r-pagar")).includes("WhatsApp") && !(await c.isVisible("#r-correo")) && !(await c.isVisible("#trato-cuentas")), "cerrado, contratar pide solo lo necesario y termina en WhatsApp");
    await cerrar(c);
    for (const [estadoCot, saldo, texto] of [["apartada", 50000, "La fecha es tuya"], ["liquidada", 0, "Todo está pagado"], ["conflicto", 50000, "no quedó apartada"], ["cancelada", 50000, "no quedó apartada"], ["pendiente", 50000, "apartando la fecha"]]) {
      const g = await nueva();
      await g.route("**/api/gracias*", (r) => r.fulfill({ json: { tipo: "anticipo", pagado: true, importe: 50000, moneda: "usd", cotizacion: "x", estado: estadoCot, saldo } }));
      await g.goto(`${BASE}/gracias/?sesion=cs_test_x`, { waitUntil: "load" });
      await g.waitForFunction((x) => document.querySelector("main").innerText.includes(x), texto, { timeout: 15000 }).catch(() => {});
      ok((await g.innerText("main")).includes(texto), `gracias, contratación ${estadoCot}: «${texto}»`);
      await cerrar(g);
    }
  }

  console.log("Contratar y pagar la mitad");
  {
    // Precios fijos para que la prueba no dependa de lo que haya en el panel.
    const total = { mxn: 950000, usd: 53000, eur: 46000 };
    const hoy = new Date().toISOString().slice(0, 10), dia = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const formatos = { solo: { horas: 2, musicos: 1 }, duo: { horas: 2, musicos: 2 }, banda: { horas: 3, musicos: 4 } };
    const fila = { solo: total, duo: total, banda: null };
    const conPrecios = { ...estado, abierto: true, ocupadas: [dia(41)], reserva: { prueba: true, minimoDias: 15, maximoDias: 540, anticipo: 50, hoy, formatos, precios: { costa: fila, mexico: fila, europa: fila } } };
    const p = await nueva();
    await p.route("**/api/estado", (r) => r.fulfill({ json: conPrecios }));
    const enviados = []; let respuesta = { status: 409, json: { error: "fecha_ocupada" } };
    await p.route("**/api/reserva", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill(respuesta); });
    await p.ir("/?idioma=es");
    const elegir = async (f) => { while (!(await p.locator(`[data-fecha="${f}"]`).count())) await p.click((await p.getAttribute(".calendario button", "data-fecha")) > f ? "#mes-antes" : "#mes-despues"); await p.click(`[data-fecha="${f}"]`, { force: true }); };
    ok((await p.textContent("#trato-total")).includes("9,500") && (await p.textContent("#trato-hoy")).includes("4,750"), "se ve el total y la mitad que se paga hoy");
    ok((await p.textContent("[data-precio=banda]")).length > 3 && !/\d/.test(await p.textContent("[data-precio=banda]")), "un formato sin precio lo dice");
    await p.click("#r-pagar");
    ok((await p.textContent("#r-falla")).length > 5, "sin día, lo pide");
    await elegir(dia(41));
    ok((await p.getAttribute(`[data-fecha="${dia(41)}"]`, "aria-pressed")) === "false", "un día ocupado no se puede elegir");
    await elegir(dia(40)); await p.click("#r-pagar");
    ok(await p.locator("#reserva [aria-invalid=true]").count() === 5, "pide los cinco datos que faltan, cada uno en su lugar");
    await p.fill("#r-lugar", "Mazunte, Hotel Zoa"); await p.fill("#r-nombre", "Ana Ruiz"); await p.fill("#r-telefono", "+52 954 123 4567"); await p.fill("#r-correo", "ana@example.com"); await p.check("#r-acepto");
    ok(await p.locator("#reserva [aria-invalid=true]").count() === 0, "los avisos se quitan al corregir");
    ok((await p.textContent("#r-pagar")).includes("4,750"), "el botón dice cuánto se paga hoy");
    await p.click("#r-pagar"); await p.waitForSelector("#r-falla:not([hidden])");
    const e = enviados[0];
    ok(e.total === total.mxn && e.moneda === "mxn" && e.fecha === dia(40) && e.formato === "duo" && e.region === "costa" && e.horas === 2 && e.musicos === 2 && e.acepto === true && e.clave.length === 32 && e.sitio === "", "manda lo que se vio en pantalla");
    ok((await p.getAttribute(`[data-fecha="${dia(40)}"]`, "class")) === "ocupado" && (await p.inputValue("#r-nombre")) === "Ana Ruiz", "si el día se acaba de ocupar, lo tacha y conserva los datos");
    await elegir(dia(39)); respuesta = { status: 409, json: { error: "precio", total: 1000000, horas: 3, musicos: 2 } };
    await p.click("#r-pagar"); await p.waitForFunction(() => document.querySelector("#trato-total").textContent.includes("10,000"));
    ok((await p.textContent("[data-detalle=duo]")).includes("3") && (await p.textContent("#r-pagar")).includes("5,000"), "si el trato cambió, enseña el nuevo antes de cobrar");
    ok(enviados[1].clave === e.clave, "reintentar no crea otra reserva");
    respuesta = { status: 200, json: { url: `${BASE}/legal/terminos/`, id: "x" } };
    await Promise.all([p.waitForURL("**/legal/terminos/"), p.click("#r-pagar")]);
    ok(enviados[2].total === 1000000 && enviados[2].horas === 3, "con el trato nuevo aceptado, abre el pago");
    await p.ir("/?idioma=es");
    await elegir(dia(5));
    ok((await p.textContent("#r-pagar")).includes("WhatsApp") && await p.isVisible("#trato-aviso"), "con menos de 15 días sigue por WhatsApp y dice por qué");
    await p.check("[name=region][value=otro]", { force: true }); await elegir(dia(60)); await p.fill("#r-lugar", "Lima & Cusco");
    await p.evaluate(() => { window.open = (u) => { window.__abierto = u; }; });
    await p.click("#r-pagar");
    const u = new URL(await p.evaluate(() => window.__abierto));
    ok(u.host === "wa.me" && u.searchParams.get("text").includes("Lima & Cusco"), "para otro país abre WhatsApp con el lugar y la fecha");
    // Solo teclado: un tabulador entra al calendario y las flechas lo recorren.
    await p.check("[name=region][value=costa]", { force: true });
    await p.focus(`[data-fecha="${dia(60)}"]`); await p.keyboard.press("ArrowRight"); await p.keyboard.press("Enter");
    ok((await p.getAttribute(`[data-fecha="${dia(61)}"]`, "aria-pressed")) === "true", "el calendario se usa con el teclado");
    await idioma(p, "nl"); await p.waitForTimeout(450);
    ok((await p.textContent("#trato-total")).includes("€") && await p.isChecked("[name=region][value=costa]"), "al cambiar de idioma cambia la moneda y se respeta la zona elegida");
    ok(!p.errores.filter((x) => !/409/.test(x)).length, `contratar no deja errores ${p.errores.filter((x) => !/409/.test(x)).join(" | ")}`);
    await cerrar(p);
  }
  if (estado.reserva && !process.env.VD_SIN_PAGO && process.env.VD_RESERVA) {
    const p = await nueva({ locale: "fr-FR" });
    await p.ir("/");
    for (let i = 0; i < 4; i++) await p.click("#mes-despues");
    await p.locator(".calendario button:not([aria-disabled])").nth(9).click();
    await p.fill("#r-lugar", "Lyon"); await p.fill("#r-nombre", "Prueba Automática"); await p.fill("#r-telefono", "+33 6 12 34 56 78"); await p.fill("#r-correo", "prueba@example.com"); await p.check("#r-acepto");
    const hoyPaga = (await p.textContent("#trato-hoy")).replace(/[^\d]/g, "");
    await Promise.all([p.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 }), p.click("#r-pagar")]);
    ok((await textoStripe(p)).replace(/[^\d€]/g, "").includes(hoyPaga), `la reserva abre Stripe con la mitad (${hoyPaga} €)`);
    await cerrar(p);
  }

  console.log("Idiomas, música y accesibilidad");
  {
    const p = await nueva({ locale: "nl-NL" });
    await p.ir("/");
    const neerlandes = await p.textContent("h1");
    ok((await p.getAttribute("html", "lang")) === "nl-NL" && !neerlandes.includes("alma"), "abre en el idioma del navegador");
    await idioma(p, "fr"); await p.waitForTimeout(450); await p.reload({ waitUntil: "networkidle" });
    ok((await p.getAttribute("html", "lang")) === "fr-FR" && (await p.getAttribute("[data-idioma=fr]", "aria-pressed")) === "true", "recuerda el idioma elegido");
    await cerrar(p);
  }
  {
    const p = await nueva();
    await p.route(/itunes\.apple\.com/, (r) => r.fulfill({ status: 404 }));
    await p.route(/youtube-nocookie\.com/, (r) => r.fulfill({ body: "<p>video</p>", contentType: "text/html" }));
    await p.ir("/");
    ok(await p.locator(".disco").count() === 8, "están los ocho discos");
    await p.locator(".disco-boton").first().click(); await p.waitForSelector("#musica-falla:not([hidden])");
    ok((await p.locator("#musica-falla a").getAttribute("href")).includes("spotify.com") && await p.locator(".disco .completa a").count() === 2, "si el avance no suena, lo dice y ofrece la canción completa");
    await p.locator(".video-boton").first().click(); await p.waitForSelector("#video[open] iframe");
    ok((await p.getAttribute("#video iframe", "src")).startsWith("https://www.youtube-nocookie.com/embed/"), "el video se abre encima");
    await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    ok(!(await p.locator("#video iframe").count()), "Escape cierra el video y lo detiene");
    await p.reload({ waitUntil: "networkidle" }); await p.keyboard.press("Tab");
    ok(await p.evaluate(() => document.activeElement.classList.contains("saltar")), "el primer Tab llega a «Saltar al contenido»");
    const rotas = await p.evaluate(async () => {
      document.querySelectorAll("img").forEach((i) => { i.loading = "eager"; });
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
      return [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src);
    });
    ok(!rotas.length, `todas las fotos cargan ${rotas.join(", ")}`);
    await cerrar(p);
  }
  {
    const p = await nueva({ reducedMotion: "reduce" });
    await p.ir("/");
    const cola = () => p.getAttribute("#cola path", "d"), antes = await cola();
    await p.locator(".pua").nth(3).click(); await p.waitForTimeout(80);
    ok((await cola()) === antes, "con movimiento reducido la cola no se mueve");
    await cerrar(p);
    const s = await nueva({ javaScriptEnabled: false });
    await s.ir("/");
    ok(await s.isVisible("h1") && await s.isVisible("[data-whatsapp]"), "sin JavaScript el sitio se lee y tiene contacto");
    await cerrar(s);
  }
  await navegador.close();
  console.log("RESULTADO:", fallos.length ? `falló (${fallos.length})\n - ${fallos.join("\n - ")}` : "aprobado");
  process.exit(fallos.length ? 1 : 0);
})();
