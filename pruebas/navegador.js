/*
 * Pruebas del sitio público en navegador (Playwright + Chromium).
 * Con el sitio y sus funciones en local (ver README) o en una vista previa:
 *   VD_BASE=https://nuevo.vicente-diablo.pages.dev node pruebas/navegador.js
 * Con una llave falsa en local, agrega VD_SIN_PAGO=1: comprueba el aviso cuando Stripe no responde.
 * Con VD_RESERVA=1 abre además una reserva real de prueba en Stripe (deja una fila sin pagar en la base).
 * VD_SOLO="Pantalla|Donar" corre solo los grupos cuyo nombre coincida.
 * Según /api/estado prueba los cobros abiertos o cerrados. No paga nada: solo comprueba que
 * abierto lleve a Stripe y cerrado lleve a WhatsApp.
 */
const { chromium } = require("playwright");
const BASE = (process.env.VD_BASE || "http://127.0.0.1:8788").replace(/\/$/, "");
const fallos = [];
/** Los grupos no dependen entre sí: corren a la vez y cada uno escribe su resultado completo al terminar. */
const tareas = [];
const SOLO = new RegExp(process.env.VD_SOLO || "", "i");
const grupo = (nombre, tarea) => SOLO.test(nombre) && tareas.push(async () => {
  const lineas = [];
  const ok = (cond, texto) => { lineas.push((cond ? "  ✓ " : "  ✗ ") + texto); if (!cond) fallos.push(`${nombre}: ${texto}`); };
  try { await tarea(ok); } catch (e) { ok(false, `se interrumpió: ${e.message.split("\n").slice(0, 3).join(" ")}`); }
  console.log([nombre, ...lineas].join("\n"));
});
const A_LA_VEZ = Number(process.env.VD_A_LA_VEZ) || 4;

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

  for (const ruta of ["/", "/es/", "/en/", "/nl/", "/fr/", "/legal/privacidad/", "/legal/terminos/", "/legal/propinas/", "/gracias/", "/prensa/", "/cartel/", "/panel/", "/cuestionario/"]) grupo(`Página ${ruta}`, async (ok) => {
    const p = await nueva();
    const r = await p.ir(ruta);
    const errores = p.errores.filter((e) => !/40[134]/.test(e)); // el panel sin sesión responde 401
    ok(r.status() === 200 && !errores.length, `${ruta} carga sin errores ${errores.join(" | ")}`);
    ok(!p.externas.length, `${ruta} no llama a terceros ${[...new Set(p.externas)].join(", ")}`);
    ok(await p.locator("h1:visible").count() === 1, `${ruta} tiene un solo h1 a la vista`);
    await cerrar(p);
  });
  /* Contesta el cuestionario entero con un servidor simulado: no toca las respuestas reales de Vicente. */
  grupo("Cuestionario", async (ok) => {
    const p = await nueva({ viewport: { width: 390, height: 844 } }), guardado = {};
    let enviado = false;
    await p.route("**/api/cuestionario", async (r) => {
      if (r.request().method() === "PUT") { const { cambios, terminado } = r.request().postDataJSON(); Object.assign(guardado, cambios); enviado ||= !!terminado; }
      await r.fulfill({ json: r.request().method() === "PUT" ? { ok: true } : { respuestas: {}, terminado: false } });
    });
    await p.ir("/cuestionario/#prueba");
    const capturas = process.env.VD_CAPTURAS, titulo = () => p.textContent("h1"), vistas = [], anchas = [];
    const ver = async () => {
      const t = await titulo(); vistas.push(t);
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) anchas.push(t);
      if (capturas) await p.screenshot({ path: `${capturas}/c-${String(vistas.length).padStart(2, "0")}.png`, fullPage: true });
    };
    const sigue = async () => { await ver(); await p.click("#sigue"); };
    await ver(); await p.click("text=Empezar");
    await ver(); await p.click("text=Sí, está bien");
    await p.getByLabel("Solo", { exact: true }).check(); ok(!await p.isVisible("#mas"), "sin banda no pregunta cuántos son");
    await p.getByLabel("Banda", { exact: true }).check(); await p.fill("#mas", "5"); await sigue();
    await p.getByLabel("Solo en eventos chicos", { exact: true }).check(); await sigue();
    ok(await p.locator("input:visible").count() === 3 && !await p.isVisible("text=Dúo"), "solo pide precio de los formatos que marcó");
    await p.fill("#r-Solo", "6000"); await p.fill("#r-Banda", "18,000"); await p.fill("#mas", "2"); await sigue();
    ok(await p.textContent("#sigue") === "Saltar", "lo que no sabe se puede saltar"); await sigue(); await sigue();
    await p.fill("#r", "Del 10 al 25 de marzo, en Europa"); await sigue();
    ok(await p.getAttribute("main a", "href") === "/legal/terminos/", "el trato enlaza las condiciones completas");
    await ver(); await p.click("text=Sí, de acuerdo");
    await p.getByLabel("No sé", { exact: true }).check(); await sigue();
    await p.fill("#r-correo", "vicente@"); await p.click("#sigue"); ok(await p.isVisible("text=Ese correo no está completo."), "avisa si el correo está incompleto");
    await p.fill("#r-correo", "vicente@ejemplo.mx"); await sigue();
    await p.fill("#r", "Un hotel en Puerto"); await sigue();
    ok(await p.waitForFunction(() => document.images.length === 4 && [...document.images].every((i) => i.naturalWidth), null, { timeout: 8000 }).then(() => true, () => false), "las fotos cargan"); await sigue();
    await ver();
    const revision = await p.textContent("main");
    ok(/Dejaste 3 sin contestar/.test(revision) && /Solo: 6000 pesos/.test(revision) && /Banda: 18,000 pesos/.test(revision), "la revisión muestra lo que contestó y lo que falta");
    await p.click("main .boton"); await p.waitForSelector("text=Ya lo recibimos"); await ver();
    ok(enviado && guardado.trato?.ok === true && guardado.trato.dato.length === 5 && guardado.formatos.mas === "5", "guarda sus respuestas y el texto del trato que aceptó");
    ok(vistas.length === 15 && !anchas.length, `son 12 preguntas y nada se sale de la pantalla ${anchas.join(" | ")}`);
    ok(!p.errores.length, `sin errores ${p.errores.join(" | ")}`);
    await cerrar(p);
  });
  grupo("Rutas", async (ok) => {
    const p = await nueva();
    const r = await p.ir("/no-existe");
    ok(r.status() === 404 && (await p.textContent("h1")).includes("al diablo"), "una ruta inexistente responde 404 con su página");
    await cerrar(p);
    for (const [de, a] of [["/p", "/"], ["/apoyar", "/"], ["/contratar", "/"], ["/pago/", "/"], ["/legal/apoyo", "/legal/propinas/"], ["/epk", "/prensa/"]]) {
      const r = await fetch(BASE + de, { redirect: "manual" });
      ok([301, 302].includes(r.status) && new URL(r.headers.get("location"), BASE).pathname === a, `${de} lleva a ${a}`);
    }
  });

  /** Espera a que algo ocurra, sin depender de lo rápida que esté la máquina. */
  const hasta = async (cosa, ms = 8000) => { for (const fin = Date.now() + ms; Date.now() < fin && !(await cosa());) await new Promise((r) => setTimeout(r, 60)); };
  /** Al centro de la pantalla, para que el clic no caiga bajo la cabecera fija. */
  const opcion = async (p, nombre, valor) => { const o = p.locator(`label:has([name=${nombre}][value=${valor}])`); await o.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); await o.click(); };
  const idioma = async (p, l) => { await p.click(`[data-idioma=${l}]`); await p.waitForFunction((x) => document.documentElement.lang.startsWith(x), l); await p.waitForTimeout(400); };
  const cabe = (p) => p.evaluate(() => {
    const caja = (s) => document.querySelector(s).getBoundingClientRect(), m = caja("#monto-caja"), h = caja("h1"), i = caja(".idiomas");
    return { ancho: document.documentElement.scrollWidth, dar: caja("#dar").bottom, sugerencias: caja("#puas").top - m.bottom, titulo: Math.max(h.right, i.right), arriba: i.top >= 0 && i.bottom <= innerHeight };
  });
  for (const [nombre, width, height] of [["celular", 390, 844], ["celular chico", 360, 640], ["celular angosto", 320, 568], ["celular acostado", 844, 390], ["tableta", 820, 1180], ["escritorio", 1440, 900], ["escritorio bajo", 1280, 720], ["pantalla grande", 1920, 1080]]) grupo(`Pantalla: ${nombre}`, async (ok) => {
    const p = await nueva({ viewport: { width, height } });
    await p.ir("/?idioma=es");
    for (const lengua of ["es", "en", "nl", "fr"]) {
      await idioma(p, lengua);
      const m = await cabe(p);
      ok(m.ancho <= width && m.titulo <= width + 1, `${nombre} en ${lengua}: nada se sale por los lados`);
      ok(m.dar <= height && m.sugerencias > 0 && m.arriba, `${nombre} en ${lengua}: idioma, monto, sugerencias y botón caben en la primera pantalla (${Math.round(m.dar)} de ${height})`);
    }
    await cerrar(p);
  });

  grupo("Donar", async (ok) => {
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
    for (const [escrito, dice] of [["1.000", "$1,000"], ["1,000", "$1,000"], ["$ 80", "$80"], ["80 pesos", "$80"], ["75,50", "$75.50"], ["200.", "$200"]]) {
      await p.fill("#monto", escrito);
      ok((await boton()).includes(dice), `entiende «${escrito}» como ${dice}`);
    }
    await p.fill("#monto", "abc");
    ok(!/\d/.test(await boton()), "sin cantidad, el botón no inventa una");
    await p.locator(".pua").nth(1).click();
    for (const [lengua, moneda, signo] of [["en", "usd", "$"], ["nl", "eur", "€"], ["fr", "eur", "€"], ["es", "mxn", "$"]]) {
      await idioma(p, lengua);
      const n = String(estado.propina[moneda].sugeridos[1] / 100);
      ok((await p.inputValue("[data-moneda]")) === moneda && (await boton()).includes(n) && (await boton()).includes(signo), `en ${lengua} se paga en ${moneda.toUpperCase()} con la misma sugerencia (${(await boton()).trim()})`);
    }
    await p.fill("#monto", "200"); await p.selectOption("#propina [data-moneda]", "usd");
    ok(await p.inputValue("#monto") === "200" && (await boton()).includes("US$200"), "elegir otra moneda respeta la cantidad escrita");
    await p.fill("#monto", "2000"); await p.selectOption("#propina [data-moneda]", "eur");
    ok(await p.inputValue("#monto") === "2000" && await p.isVisible("#donar-falla"), "y si en esa moneda se pasa del límite, lo dice en vez de cambiarla");
    await p.selectOption("#propina [data-moneda]", "eur");
    ok((await boton()).includes("€") && (await p.inputValue("#reserva [data-moneda]")) === "eur", "la moneda se puede cambiar a mano y vale también para contratar");
    await p.fill("#monto", "12,50");
    await p.evaluate(() => document.querySelector("#el").scrollIntoView({ behavior: "instant" })); await hasta(() => p.isVisible("#dock"));
    ok(await p.isVisible("#dock") && (await p.textContent("#dock-dar")).includes("12.50"), "la barra acompaña al bajar, con la misma cantidad");
    ok(await p.locator(".idiomas").isVisible(), "el idioma sigue a la vista al bajar");
    await p.evaluate(() => document.querySelector("#contratar").scrollIntoView({ behavior: "instant" })); await hasta(async () => !(await p.isVisible("#dock")));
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
    ok(!new URL(v.url()).search, "y limpia la dirección para que al recargar no pise lo que se elija después");
    await cerrar(v);
  });
  grupo("Donar: errores que ya pasaron", async (ok) => {
    const p = await nueva();
    let pedidos = 0;
    await p.route("**/api/propina", (r) => { pedidos += 1; return r.abort(); });
    await p.ir("/?idioma=es");
    await p.click("#monto"); await p.fill("#monto", ""); await p.click("#dar"); await p.waitForTimeout(300);
    ok(!pedidos && await p.isVisible("#donar-falla"), "con el monto vacío no se abre ningún pago: se pide la cantidad");
    await p.locator(".pua").nth(3).click(); await p.click("#monto"); await p.keyboard.press("End"); await p.keyboard.type("0");
    ok((await p.textContent("#dar")).includes("$10,000"), "agregar un cero a $1,000 da $10,000");
    await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace");
    ok((await p.textContent("#dar")).includes("$100"), "y quitarle uno da $100, no $1");
    await cerrar(p);
    const c = await nueva({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await c.ir("/?idioma=es");
    const abiertos = () => c.evaluate(() => [...document.querySelectorAll(".idiomas button")].filter((b) => getComputedStyle(b).visibility === "visible").length);
    for (let i = 0; i < 4; i += 1) { await c.evaluate(() => scrollBy({ top: 200, behavior: "instant" })); await c.waitForTimeout(60); }
    await hasta(async () => await abiertos() === 1);
    ok(await abiertos() === 1, "en celular, al bajar, el idioma se encoge a su botón");
    await c.tap(".idiomas [aria-pressed=true]"); await hasta(async () => await abiertos() === 4);
    ok(await abiertos() === 4, "y al tocarlo se abren los cuatro");
    await c.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await c.setViewportSize({ width: 360, height: 340 }); await c.waitForTimeout(200);
    ok(await c.evaluate(() => getComputedStyle(document.querySelector(".donar")).flexDirection) === "column", "con el teclado abierto la propina no cambia de acomodo");
    await cerrar(c);
  });

  grupo("Conexión lenta, cobros cerrados y aviso de pago", async (ok) => {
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
  });

  grupo("Contratar y pagar la mitad", async (ok) => {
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
    await p.fill("#r-telefono", "4567"); await p.click("#r-pagar");
    ok(await p.getAttribute("#r-telefono", "aria-invalid") === "true", "un teléfono incompleto no pasa");
    await p.fill("#r-lugar", "Mazunte, Hotel Zoa"); await p.fill("#r-nombre", "Ana Ruiz"); await p.fill("#r-telefono", "954 123 4567"); await p.fill("#r-correo", "ana@example.com"); await p.check("#r-acepto");
    ok(await p.locator("#reserva [aria-invalid=true]").count() === 0, "los avisos se quitan al corregir");
    ok((await p.textContent("#r-pagar")).includes("4,750"), "el botón dice cuánto se paga hoy");
    await p.click("#r-pagar"); await p.waitForSelector("#r-falla:not([hidden])");
    const e = enviados[0];
    ok(e.total === total.mxn && e.moneda === "mxn" && e.fecha === dia(40) && e.formato === "duo" && e.region === "costa" && e.horas === 2 && e.musicos === 2 && e.acepto === true && e.clave.length === 32 && e.sitio === "", "manda lo que se vio en pantalla");
    ok(e.telefono === "+52 954 123 4567", "a un número de diez dígitos en español le pone la clave de México");
    ok((await p.getAttribute(`[data-fecha="${dia(40)}"]`, "class")) === "ocupado" && (await p.inputValue("#r-nombre")) === "Ana Ruiz", "si el día se acaba de ocupar, lo tacha y conserva los datos");
    await elegir(dia(39)); respuesta = { status: 409, json: { error: "precio", total: 1000000, horas: 3, musicos: 2 } };
    await p.click("#r-pagar"); await p.waitForFunction(() => document.querySelector("#trato-total").textContent.includes("10,000"));
    ok((await p.textContent("[data-detalle=duo]")).includes("3") && (await p.textContent("#r-pagar")).includes("5,000"), "si el trato cambió, enseña el nuevo antes de cobrar");
    ok(enviados[1].clave === e.clave, "reintentar no crea otra reserva");
    respuesta = { status: 429, json: { error: "lleno" } };
    await p.click("#r-pagar"); await p.waitForSelector("#r-falla a");
    ok((await p.getAttribute("#r-falla a", "href")).startsWith("https://wa.me/"), "si no se puede apartar, ahí mismo ofrece WhatsApp");
    const porChat = async () => { await p.evaluate(() => document.querySelector("#r-falla a").addEventListener("click", (e) => e.preventDefault())); await p.click("#r-falla a"); return new URL(await p.getAttribute("#r-falla a", "href")).searchParams.get("text"); };
    await p.fill("#r-lugar", "Zipolite, Bar Uno");
    ok((await porChat()).includes("Zipolite, Bar Uno"), "y lleva lo que diga el formulario al tocarlo");
    respuesta = { status: 409, json: { error: "pagada" } };
    await p.click("#r-pagar"); await p.waitForFunction(() => document.querySelector("#r-falla").dataset.clave === "contratar.error.pagada");
    ok(!(await porChat()), "quien ya pagó abre el chat sin un mensaje que pregunte el precio");
    respuesta = { status: 200, json: { url: `${BASE}/legal/terminos/`, id: "x" } };
    await Promise.all([p.waitForURL("**/legal/terminos/"), p.click("#r-pagar")]);
    ok(enviados.at(-1).total === 1000000 && enviados.at(-1).horas === 3, "con el trato nuevo aceptado, abre el pago");
    await p.ir("/?idioma=es");
    await elegir(dia(5));
    ok((await p.textContent("#r-pagar")).includes("WhatsApp") && await p.isVisible("#trato-aviso"), "con menos de 15 días sigue por WhatsApp y dice por qué");
    await opcion(p, "region", "otro"); await elegir(dia(60)); await p.fill("#r-lugar", "Lima & Cusco");
    await p.evaluate(() => { window.open = (u) => { window.__abierto = u; }; });
    await p.click("#r-pagar");
    const u = new URL(await p.evaluate(() => window.__abierto));
    ok(u.host === "wa.me" && u.searchParams.get("text").includes("Lima & Cusco"), "para otro país abre WhatsApp con el lugar y la fecha");
    // Solo teclado: un tabulador entra al calendario y las flechas lo recorren.
    await opcion(p, "region", "costa");
    await p.focus(`[data-fecha="${dia(60)}"]`); await p.keyboard.press("ArrowRight"); await p.keyboard.press("Enter");
    ok((await p.getAttribute(`[data-fecha="${dia(61)}"]`, "aria-pressed")) === "true", "el calendario se usa con el teclado");
    // Con la letra del navegador muy grande, el precio de cada formato baja de renglón en lugar de encimarse con su nombre.
    const letra = await p.context().newCDPSession(p);
    for (const [cuanto, ancho] of [[20, 320], [32, 390]]) {
      await letra.send("Page.setFontSizes", { fontSizes: { standard: cuanto, fixed: 13 } }); await p.setViewportSize({ width: ancho, height: 844 });
      ok(await p.evaluate(() => [...document.querySelectorAll(".formato-pie")].every((pie) => {
        const orilla = pie.getBoundingClientRect(), cajas = [...pie.children].filter((x) => x.textContent).map((x) => { const r = document.createRange(); r.selectNodeContents(x); return r.getBoundingClientRect(); });
        return cajas.every((a, i) => a.right <= orilla.right + 1 && cajas.every((b, k) => k <= i || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 4 || b.bottom <= a.top + 4));
      })), `con la letra a ${cuanto} px en ${ancho} de ancho, nada se encima en los formatos`);
    }
    await letra.send("Page.setFontSizes", { fontSizes: { standard: 16, fixed: 13 } }); await p.setViewportSize({ width: 1440, height: 900 });
    await idioma(p, "nl");
    ok((await p.textContent("#trato-total")).includes("€") && await p.isChecked("[name=region][value=costa]"), "al cambiar de idioma cambia la moneda y se respeta la zona elegida");
    await p.ir("/?idioma=es"); await elegir(dia(45)); await idioma(p, "nl");
    ok(await p.isChecked("[name=region][value=costa]"), "con un día ya elegido, cambiar de idioma no mueve la zona ni el precio");
    // Las fechas y los precios llegan tarde y empujan la página: al recargar o regresar, cada quien vuelve a donde estaba.
    const r = await nueva({ viewport: { width: 390, height: 844 } });
    await r.route("**/api/estado", async (x) => { await new Promise((s) => setTimeout(s, 400)); await x.fulfill({ json: { ...conPrecios, conciertos: [{ fecha: dia(50), hora: "20:00", lugar: "Bar Uno", ciudad: "Mazunte", enlace: "" }] } }).catch(() => {}); });
    const lista = async () => { await r.waitForSelector("#fechas:not([hidden])", { state: "attached" }); await r.waitForTimeout(250); return r.evaluate(() => Math.round(scrollY)); };
    await r.goto(`${BASE}/es/#contratar`); await lista();
    ok(await r.evaluate(() => Math.abs(document.querySelector("#contratar").getBoundingClientRect().top) < 140), "al llegar por #contratar se ve el inicio de esa sección");
    await r.evaluate(() => document.querySelector("#r-pagar").scrollIntoView({ block: "center", behavior: "instant" }));
    const donde = await r.evaluate(() => Math.round(scrollY));
    await r.reload();
    const alRecargar = await lista();
    ok(Math.abs(alRecargar - donde) < 3, `al recargar se queda donde estaba (${donde} y ${alRecargar})`);
    await r.goto(`${BASE}/legal/terminos/`); await r.goBack();
    const alRegresar = await lista();
    ok(Math.abs(alRegresar - donde) < 3, `y al regresar de otra página también (${donde} y ${alRegresar})`);
    await cerrar(r);
    ok(!p.errores.filter((x) => !/409|429/.test(x)).length, `contratar no deja errores ${p.errores.filter((x) => !/409|429/.test(x)).join(" | ")}`);
    await cerrar(p);
  });
  grupo("Marcas y festivales", async (ok) => {
    const precios = { mxn: 950000, usd: 53000, eur: 46000 }, fila = { solo: precios, duo: precios, banda: precios };
    const hoy = new Date().toISOString().slice(0, 10), cerca = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const reserva = { prueba: true, minimoDias: 15, maximoDias: 540, anticipo: 50, hoy, formatos: { solo: { horas: 2, musicos: 1 }, duo: { horas: 2, musicos: 2 }, banda: { horas: 3, musicos: 4 } }, precios: { costa: fila, mexico: fila, europa: fila } };
    const p = await nueva();
    await p.route("**/api/estado", (r) => r.fulfill({ json: { ...estado, abierto: true, ocupadas: [], reserva } }));
    await p.ir("/?idioma=es&quien=marca#contratar");
    ok(await p.isChecked("[name=quien][value=marca]"), "un enlace puede traer elegida «marca»");
    ok(await p.isVisible("#trato-cuentas") && await p.isVisible("#r-cotizar a") && (await p.textContent("label[for=r-nombre]")).includes("empresa"), "una empresa ve el precio, paga ahí mismo y puede pedir cotización");
    await p.fill("#r-lugar", "Hotel Zoa"); await p.evaluate(() => document.querySelector("#r-cotizar a").addEventListener("click", (e) => e.preventDefault())); await p.click("#r-cotizar a");
    const pide = new URL(await p.getAttribute("#r-cotizar a", "href")).searchParams.get("text");
    ok(pide.includes("cotización") && pide.includes("Hotel Zoa") && pide.includes("por definir"), "la cotización sale con lo que lleve escrito, aunque falte el día");
    await opcion(p, "quien", "festival");
    ok(!(await p.isVisible("#trato-cuentas")) && (await p.textContent("[data-precio=duo]")).includes("9,500") && await p.isVisible("#trato-prensa a"), "un festival ve el precio como referencia, no paga ahí y tiene la página de prensa");
    await p.evaluate(() => { window.open = (u) => { window.__abierto = u; }; }); await p.click("#r-pagar");
    ok(new URL(await p.evaluate(() => window.__abierto)).searchParams.get("text").includes("toques con nosotros"), "y la propuesta se manda por WhatsApp sin exigir día");
    await opcion(p, "quien", "fiesta");
    ok(await p.isVisible("#trato-cuentas") && !(await p.isVisible("#r-cotizar")), "al volver a «fiesta» regresa el pago de la mitad");
    await cerrar(p);
    const s = await nueva();
    await s.route("**/api/estado", (r) => r.fulfill({ json: { ...estado, abierto: true, ocupadas: [], reserva: null } }));
    await s.ir("/?idioma=es&quien=marca#contratar");
    await s.evaluate(() => { window.open = (u) => { window.__abierto = u; }; }); await s.fill("#r-lugar", "Mérida"); await s.click("#r-pagar");
    ok((await s.evaluate(() => window.__abierto || "")).startsWith("https://wa.me/"), "sin precios publicados se puede preguntar por WhatsApp sin tener día");
    ok(await s.isVisible("#trato-prensa a") && !/\d/.test(await s.textContent("[data-detalle=duo]")), "una marca ve la página de prensa, y no se anuncian horas que nadie ha definido");
    await cerrar(s);
    const k = await nueva({ permissions: ["clipboard-read", "clipboard-write"] });
    await k.ir("/prensa/?idioma=en");
    for (const l of ["en", "nl", "fr", "es"]) { await idioma(k, l); ok(await k.evaluate(() => [...document.querySelectorAll("main [data-t]")].every((e) => e.textContent.trim()) && document.documentElement.scrollWidth <= innerWidth), `prensa en ${l}: todos los textos y nada se sale`); }
    await k.click("[data-copiar=b-corta]"); await hasta(async () => (await k.textContent("[data-copiar=b-corta]")) === "Copiado");
    ok((await k.evaluate(() => navigator.clipboard.readText())).startsWith("Vicente Diablo es"), "la biografía se copia con un botón");
    ok((await fetch(BASE + await k.getAttribute("a[download]", "href"))).ok, "el logotipo se descarga");
    await cerrar(k);
  });
  if (estado.reserva && !process.env.VD_SIN_PAGO && process.env.VD_RESERVA) grupo("Reserva real de prueba", async (ok) => {
    const p = await nueva({ locale: "fr-FR" });
    await p.ir("/");
    for (let i = 0; i < 4; i++) await p.click("#mes-despues");
    await p.locator(".calendario button:not([aria-disabled])").nth(9).click();
    await p.fill("#r-lugar", "Lyon"); await p.fill("#r-nombre", "Prueba Automática"); await p.fill("#r-telefono", "+33 6 12 34 56 78"); await p.fill("#r-correo", "prueba@example.com"); await p.check("#r-acepto");
    const hoyPaga = (await p.textContent("#trato-hoy")).replace(/[^\d]/g, "");
    await Promise.all([p.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 }), p.click("#r-pagar")]);
    ok((await textoStripe(p)).replace(/[^\d€]/g, "").includes(hoyPaga), `la reserva abre Stripe con la mitad (${hoyPaga} €)`);
    await cerrar(p);
  });

  grupo("Cotización del cliente", async (ok) => {
    const dia = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const base = { id: "x", estado: "pendiente", nombre: "Ana Ruiz", fecha: dia(60), hora: "19:00", lugar: "Mazunte", detalle: "Dúo, 2 horas", moneda: "mxn", total: 950000, anticipo: 475000, saldo: 475000, vence: dia(53), vale: null, origen: "sitio", abierto: true, ocupada: false };
    const p = await nueva({ viewport: { width: 390, height: 844 } });
    await p.route("**/api/cotizacion**", (r) => (r.request().method() === "GET" ? r.fulfill({ json: base }) : r.fulfill({ status: 502, json: { error: "pago" } })));
    await p.ir("/cotizacion/?c=x");
    ok(await p.getAttribute(".cambiar a", "href") === "/#contratar" && !(await p.isVisible(".vale")), "quien reservó en el sitio puede cambiar el día");
    ok(/entre 30 y 8 días pierdes el anticipo/.test(await p.innerText("main")), "dice qué pasa si cancela antes de cobrar");
    const cdp = await p.context().newCDPSession(p); await cdp.send("Page.enable");
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } }); await p.setViewportSize({ width: 320, height: 800 });
    ok(await p.evaluate(() => matchMedia("(max-width: 17rem)").matches && document.documentElement.scrollWidth <= innerWidth), "con la letra del navegador al 200 % el importe no se corta");
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 16, fixed: 13 } }); await p.setViewportSize({ width: 390, height: 844 });
    await p.fill("#correo", "ana@example.com"); await p.check("#acepto"); await p.click("form [type=submit]"); await p.waitForSelector("form > .falla a");
    ok((await p.getAttribute("form > .falla a", "href")).startsWith("https://wa.me/"), "si el pago no abre, ahí mismo ofrece WhatsApp");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nada se sale de la pantalla");
    await cerrar(p);
    // Las que hace Vicente en el panel dicen hasta cuándo valen, y al vencer lo explican sin formulario de pago.
    const deVicente = { ...base, origen: "panel", vale: dia(20) };
    const v = await nueva({ viewport: { width: 390, height: 844 } });
    let cot = deVicente;
    await v.route("**/api/cotizacion**", (r) => r.fulfill({ json: cot }));
    await v.ir("/cotizacion/?c=x");
    ok(await v.isVisible(".vale") && await v.isVisible("form") && !(await v.isVisible(".cambiar")), "la que hizo Vicente dice hasta cuándo vale el precio");
    for (const [idioma, dice] of [["es", /ya venció[^]*pagar hasta el [^]*No se te cobró nada/], ["en", /has expired[^]*paid until [^]*haven’t been charged/], ["nl", /is verlopen[^]*tot en met [^]*niets afgeschreven/], ["fr", /a expiré[^]*jusqu’au [^]*Rien ne t’a été débité/]]) {
      cot = { ...deVicente, idioma, vale: dia(-1), caducada: true, abierto: false };
      await v.ir("/cotizacion/?c=x");
      ok(dice.test(await v.innerText(".estado")) && !(await v.isVisible("form")) && await v.isVisible(".estado a[href^='https://wa.me/']"), `vencida, en ${idioma}: dice por qué, no cobra y ofrece WhatsApp`);
    }
    await cerrar(v);
    const n = await nueva(); // iOS 15.0 y Chrome 92 no tienen Object.hasOwn
    await n.addInitScript(() => { delete Object.hasOwn; });
    await n.route("**/api/cotizacion**", (r) => r.fulfill({ json: { ...base, idioma: "fr", fecha: "2099-05-01" } }));
    await n.ir("/cotizacion/?c=x");
    ok(await n.isVisible("form") && (await n.innerText("main")).includes("1er mai 2099"), "abre en un teléfono que no se ha actualizado, y en francés el día primero es «1er»");
    await cerrar(n);
    const f = await nueva({ locale: "de-DE" });
    await f.route("**/api/cotizacion**", (r) => r.fulfill({ status: 404, json: { error: "no_existe" } }));
    await f.ir("/cotizacion/?c=x");
    ok((await f.getAttribute("html", "lang")) === "en-US", "un enlace que no existe responde en inglés a quien no habla los cuatro idiomas");
    await cerrar(f);
  });

  grupo("Idiomas con su propia dirección", async (ok) => {
    const TITULOS = { es: "alma", en: "soul", nl: "ziel", fr: "âme" }, LENGUA = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };
    for (const l of Object.keys(TITULOS)) {
      const html = await (await fetch(`${BASE}/${l}/`)).text(), dato = (r) => html.match(r)?.[1] || "";
      ok(dato(/<h1[^>]*>([^<]*)/).includes(TITULOS[l]) && dato(/<html lang="([^"]*)/) === LENGUA[l], `/${l}/ llega ya traducida, sin esperar al código`);
      ok(dato(/rel="canonical" href="([^"]*)/).endsWith(`/${l}/`) && dato(/og:title" content="([^"]*)/).includes(TITULOS[l]) && (html.match(/hreflang="/g) || []).length === 5, `/${l}/ tiene su tarjeta y su lugar en los buscadores`);
      ok((await fetch(BASE + new URL(dato(/og:image" content="([^"]*)/)).pathname)).ok, `/${l}/ tiene su imagen para compartir`);
      // Lo que se ve antes de que cargue el código es lo mismo que pinta después. Las cantidades del panel pueden ser otras: aquí se usan las de siempre.
      const leer = (p) => p.evaluate(() => [["#dar", "#dock-dar", "#signo", ".pua", ".pua + .pua"].map((s) => document.querySelector(s).textContent), document.querySelector("#monto").value, document.querySelector("#monto-caja").classList.contains("al-final"), [...document.querySelectorAll("[data-moneda]")].map((e) => e.value)].flat(2).join("|"));
      const antes = await nueva({ locale: LENGUA[l] }), despues = await nueva({ locale: LENGUA[l] });
      await antes.route("**/assets/js/*.js", (r) => r.abort());
      await despues.route("**/api/estado", (r) => r.abort());
      await Promise.all([antes.ir(`/${l}/`), despues.ir(`/${l}/`)]);
      const a = await leer(antes);
      ok(a === await leer(despues) && (l === "es" ? a.includes("$200") : !/Darle|MXN|mxn/.test(a)), `/${l}/ abre con el botón y la moneda en su idioma ${a}`);
      await cerrar(antes); await cerrar(despues);
    }
    const p = await nueva({ locale: "es-MX" });
    await p.ir("/fr/");
    ok((await p.getAttribute("html", "lang")) === "fr-FR" && await p.inputValue("[data-moneda]") === "eur", "la dirección manda sobre el idioma del navegador y trae su moneda");
    await idioma(p, "en");
    ok(new URL(p.url()).pathname === "/en/", "al cambiar de idioma cambia la dirección");
    await p.reload({ waitUntil: "networkidle" });
    ok((await p.getAttribute("html", "lang")) === "en-US" && await p.inputValue("[data-moneda]") === "usd", "y al recargar se queda igual");
    await p.ir("/");
    ok((await p.getAttribute("html", "lang")) === "en-US" && new URL(p.url()).pathname === "/", "la portada recuerda el idioma elegido");
    await p.ir("/nl/?idioma=es#contratar");
    ok((await p.getAttribute("html", "lang")) === "es-MX" && new URL(p.url()).pathname === "/es/" && new URL(p.url()).hash === "#contratar", "un enlace viejo con ?idioma= sigue sirviendo");
    await cerrar(p);
  });

  grupo("Idiomas", async (ok) => {
    const p = await nueva({ locale: "nl-NL" });
    await p.ir("/");
    const neerlandes = await p.textContent("h1");
    ok((await p.getAttribute("html", "lang")) === "nl-NL" && !neerlandes.includes("alma"), "abre en el idioma del navegador");
    await idioma(p, "fr"); await p.reload({ waitUntil: "networkidle" });
    ok((await p.getAttribute("html", "lang")) === "fr-FR" && (await p.getAttribute("[data-idioma=fr]", "aria-pressed")) === "true", "recuerda el idioma elegido");
    await cerrar(p);
  });
  grupo("Música, video y fotos", async (ok) => {
    const p = await nueva();
    await p.route(/itunes\.apple\.com/, (r) => r.fulfill({ status: 404 }));
    await p.route(/youtube-nocookie\.com/, (r) => r.fulfill({ body: "<p>video</p>", contentType: "text/html" }));
    await p.ir("/");
    ok(await p.locator(".disco").count() === 8, "están los ocho discos");
    await p.locator(".disco-boton").first().click(); await p.waitForSelector("#musica-falla:not([hidden])");
    ok((await p.locator("#musica-falla a").getAttribute("href")).includes("spotify.com") && await p.locator(".disco .completa a").count() === 2, "si el avance no suena, lo dice y ofrece la canción completa");
    ok(/dbasser/.test(await p.innerText("#discos")), "las canciones con invitados dicen con quién");
    await p.locator(".video-boton").first().click(); await p.waitForSelector("#video[open] iframe");
    ok((await p.getAttribute("#video iframe", "src")).startsWith("https://www.youtube-nocookie.com/embed/"), "el video se abre encima");
    for (const [width, height] of [[844, 390], [1366, 650], [1440, 900]]) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(150);
      const cabe = await p.evaluate(() => ["#video-cerrar", "#video-marco"].every((s) => { const c = document.querySelector(s).getBoundingClientRect(); return c.top >= 0 && c.left >= 0 && c.right <= innerWidth && c.bottom <= innerHeight; }));
      ok(cabe, `el video y su botón de cerrar caben a ${width} × ${height}`);
    }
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
  });
  grupo("Movimiento reducido y sin JavaScript", async (ok) => {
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
  });

  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => { while (tareas.length) await tareas.shift()(); }));
  await navegador.close();
  console.log("RESULTADO:", fallos.length ? `falló (${fallos.length})\n - ${fallos.join("\n - ")}` : "aprobado");
  process.exit(fallos.length ? 1 : 0);
})();
