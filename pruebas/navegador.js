/*
 * Pruebas del sitio público en navegador (Playwright + Chromium).
 * Con el sitio y sus funciones en local (ver README) o en una vista previa:
 *   VD_BASE=https://nuevo.vicente-diablo.pages.dev node pruebas/navegador.js
 * Con una llave falsa en local, agrega VD_SIN_PAGO=1: comprueba el aviso cuando Stripe no responde.
 * Con VD_RESERVA=1 abre además una reserva real de prueba en Stripe (deja una fila sin pagar en la base).
 * VD_SOLO="Pantalla|Donar" corre solo los grupos cuyo nombre coincida.
 * Según /api/estado prueba los cobros abiertos o cerrados. No paga nada: solo comprueba que
 * abierto lleve a Stripe y que cerrado deje la solicitud en el panel.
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

  for (const ruta of ["/", "/es/", "/en/", "/nl/", "/fr/", "/legal/privacidad/", "/legal/terminos/", "/legal/propinas/", "/gracias/", "/contrataciones/", "/contacto/", "/cartel/", "/panel/", "/cuestionario/"]) grupo(`Página ${ruta}`, async (ok) => {
    const p = await nueva();
    const r = await p.ir(ruta);
    const errores = p.errores.filter((e) => !/40[134]/.test(e)); // el panel sin sesión responde 401
    ok(r.status() === 200 && !errores.length, `${ruta} carga sin errores ${errores.join(" | ")}`);
    ok(!p.externas.length, `${ruta} no llama a terceros ${[...new Set(p.externas)].join(", ")}`);
    ok(await p.locator("h1:visible").count() === 1, `${ruta} tiene un solo h1 a la vista`);
    await cerrar(p);
  });
  /* El cuestionario corre con un servidor simulado: no toca las respuestas reales de Vicente. Las reglas de cada pregunta se prueban en preguntas.mjs. */
  const cuestionario = async (opciones, respuestas = {}) => {
    const p = await nueva({ viewport: { width: 390, height: 844 }, ...opciones }), q = { p, respuestas, terminado: false, caido: false };
    q.conectar = (pag) => pag.route("**/api/cuestionario", async (r) => {
      if (q.caido) return r.abort();
      if (r.request().method() === "GET") return r.fulfill({ json: { respuestas: q.respuestas, terminado: q.terminado } });
      const { cambios, terminado } = r.request().postDataJSON(); q.ultimo = { ...q.ultimo, ...cambios };
      for (const [k, v] of Object.entries(cambios)) if (v === null) delete q.respuestas[k]; else q.respuestas[k] = v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)) : v; // como el servidor, un campo en null no se guarda
      q.terminado ||= !!terminado;
      await r.fulfill({ json: { ok: true, ...(q.noQuita && { no_quitadas: q.noQuita }) } });
    });
    await q.conectar(p);
    await p.ir("/cuestionario/#prueba");
    q.titulo = () => p.textContent("h1");
    q.donde = () => p.textContent("#donde");
    q.boton = () => p.textContent("#sigue");
    /* Justo después de pintar no se hace caso a los toques, para que un doble toque no se brinque una pregunta. */
    const calma = () => p.waitForTimeout(420);
    q.clic = async (s) => { await calma(); await p.click(s); };
    q.marca = async (...lista) => { await calma(); for (const t of lista) await p.check(`main .opciones input[value="${t}"]`); };
    /* Una opción corta; sin valor, «Que me pregunten». */
    q.toca = (campo, valor) => q.clic(`[data-campo="r-${campo}"] ${valor ? `.toque:has(input[value="${valor}"])` : ".precio .toque"}`);
    q.llena = async (campos) => { for (const [id, v] of Object.entries(campos)) await p.fill(`#r-${id}`, v); };
    return q;
  };
  /* Contesta la pregunta que está a la vista. `dice` trae lo que importa para la prueba; en lo demás marca la primera opción o escribe algo que sirva. */
  const contestar = (p, dice = {}) => p.evaluate((dice) => {
    const PONE = { solo: ["6000", "600"], duo: ["8000", "950"], trio: ["12000", "1500"], banda: ["18000", "2500"] }, seVe = (e) => e.getClientRects().length > 0;
    const escribe = (c, v) => { c.focus(); c.value = v; c.dispatchEvent(new Event("input", { bubbles: true })); c.blur(); };
    const marca = (caja, lista) => { for (const v of [].concat(lista)) { const o = [...caja.querySelectorAll("input")].find((x) => x.value === v); if (!o) throw new Error(`no está la opción «${v}» en «${document.querySelector("h1").textContent}»`); if (!o.checked) o.click(); } };
    const grandes = document.querySelector("main .opciones");
    if (grandes && (dice.ops || dice.op)) marca(grandes, dice.ops || dice.op); else if (grandes && !grandes.querySelector(":checked")) grandes.querySelector("input").click();
    const mal = Object.keys(dice).filter((k) => k !== "ops" && k !== "op" && !document.querySelector(`main [data-campo="r-${k}"]`));
    if (mal.length) throw new Error(`«${document.querySelector("h1").textContent}» no tiene ${mal.join(", ")}`);
    // Al contestar aparecen otros campos: se repite hasta que no quede ninguno vacío.
    for (let vuelta = 0, falta = true; falta && vuelta < 12; vuelta += 1) {
      falta = false;
      for (const caja of [...document.querySelectorAll("main form > [data-campo]")].filter(seVe)) {
        const id = caja.dataset.campo.slice(2), pide = dice[id];
        if (caja.matches("fieldset")) { if (caja.dataset.puesto) continue; if (pide) marca(caja, pide); else if (!caja.querySelector(":checked")) caja.querySelector("input").click(); caja.dataset.puesto = falta = true; continue; }
        const c = caja.querySelector("input:not([type=checkbox]), textarea");
        if (pide === "Que me pregunten") { const x = caja.querySelector("[type=checkbox]"); if (!x.checked) { x.click(); falta = true; } continue; }
        if (pide != null ? c.value.replace(/,/g, "") !== pide.replace(/,/g, "") : !c.value) {
          const euros = caja.textContent.includes("€"), cifra = c.inputMode === "decimal";
          escribe(c, pide ?? (PONE[id]?.[+euros] || (c.type === "email" ? "vicente@ejemplo.mx" : c.type === "tel" ? "+52 954 000 0000" : cifra ? (caja.querySelector(".con-signo") ? "2000" : "5") : "Lo que contestó"))); falta = true;
        }
      }
    }
  }, dice);
  const cual = (p) => p.evaluate(() => history.state.paso);
  /* Lo que contesta en el recorrido completo. Hace de todo menos trío. */
  const DICE = {
    apodo: { cuento: "Una noche en Zicatela" }, donde_tocas: { ops: ["En otras partes de México", "En Europa"] },
    formatos: { ops: ["Solo", "Dúo", "Banda"], solo_lleva: "voz y guitarra", duo_lleva: "voz, guitarra y cajón", banda_lleva: "voz, guitarra, bajo y batería", cuantos: "5" }, tecnica: { ops: ["Micrófono para cantar", "Ya tengo mi lista técnica y se la mando a Emi"] },
    quien: { ops: ["Personas para su fiesta", "Bares y antros", "Hoteles y restaurantes", "Festivales y foros", "Empresas y marcas"] }, zona_costa: { ops: ["Huatulco"] }, sonido: { op: "Yo, y ya va en mi precio", personas: "80" }, factura: { op: "Sí" },
    horas: { solo: "2 horas", duo: "2 horas", banda: "Otra", banda_otra: "2.5" }, precio_costa: { banda: "Que me pregunten" }, hora_extra: { op: "La mitad más" }, cortas: { ops: ["Serenata"], solo: "1500", duo: "2200" }, precio_mexico: { op: "Un precio fijo, ya con el viaje", solo: "9000", duo: "14000", banda: "Que me pregunten" },
    precio_europa: { op: "Un precio fijo y el viaje aparte" }, noche: { horas: "3 horas", paga: ["Una cantidad fija", "Una parte fija y otra de las entradas", "Una parte de lo que venda el bar"], parte: "Otro", parte_otro: "65", venta: "10" }, precio_noche: { solo: "3000", duo: "4500", hotel: "Más", hotel_mas: "25 %" }, noches: { op: "Solo por temporada" }, clientes: { empresa: "Más", empresa_mas: "25 %" }, fechas_altas: { ops: ["Semana Santa"], cuanto: "50 %", donde: ["Fiestas y eventos"], distinta: "" },
    regateo: { ops: ["Que puedo tocar menos tiempo", "Que sí se puede bajar un poco"] }, espera: { ops: ["Todo antes de tocar", "La mitad antes y la mitad después"] }, no_hago: { ops: ["Fingir que canto con una pista"] }, sin_preguntar: { op: "Sí, confírmenla" }, intereses: { ops: ["Poner mis canciones en cine, series o anuncios"] },
  };
  grupo("Cuestionario completo", async (ok) => {
    const q = await cuestionario(), { p } = q, capturas = process.env.VD_CAPTURAS, vistas = [], anchas = [], chicos = [], marcas = {};
    const ver = async () => {
      const t = await q.titulo(); vistas.push(t);
      for (const [width, height] of [[1280, 800], [320, 568], [390, 844]]) {
        await p.setViewportSize({ width, height });
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) anchas.push(`${t} (${width})`);
        if (width === 320) chicos.push(...await p.evaluate(() => [...document.querySelectorAll("main :is(button, a, .toque, .opciones label, input:not(.oculto, [type=radio], [type=checkbox])), .pasos button")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.id)));
        if (capturas) await p.screenshot({ path: `${capturas}/c-${width}-${String(vistas.length).padStart(2, "0")}.png`, fullPage: true });
      }
    };
    const sigue = async () => { await ver(); await q.clic("#sigue"); };
    const acepta = async (t) => { await ver(); await q.clic(`main button:text-is("${t}")`); };
    /* Contesta y avanza hasta llegar a esa pregunta. */
    const hastaLa = async (id) => {
      for (let n = 0, aqui; (aqui = await cual(p)) !== id; n += 1) {
        if (n > 70) throw new Error(`no llegó a ${id}, se quedó en ${aqui}`);
        marcas[aqui] = await p.locator(".marca").allTextContents();
        const botones = await p.locator(".par-botones .boton").allTextContents();
        if (botones.length) { await acepta(botones[0]); continue; }
        await contestar(p, DICE[aqui]); await sigue();
        if (await cual(p) === aqui) throw new Error(`no pasa de «${await q.titulo()}»: ${(await p.locator("main .falla:visible").allTextContents()).join(" ")}`);
      }
      marcas[id] = await p.locator(".marca").allTextContents();
    };
    const portada = await p.textContent("main");
    ok(/Lo personal solo lo lee Claude/.test(portada) && /se borra en cuanto se usa, a más tardar 60 días/.test(portada) && /Emi ve nada más lo que hace falta/.test(portada), "antes de empezar dice quién lee qué y cuándo se borra");
    ok(!/[Pp]rivacidad|Sistemas Digitales/.test(portada) && !await p.locator("main a").count(), "sin aviso legal ni enlaces en la portada");
    await acepta("Empezar");
    ok(await q.donde() === "Para conocerte, 1 de 6", "dice la parte y cuántas son en ella");
    ok(await q.boton() === "Dejar para después", "lo obligatorio se puede dejar para después");
    await hastaLa("historia"); ok(marcas.apodo[0] === "Solo la lee Claude y se borra" && marcas.historia[0] === "Sale en tu página", "cada pregunta dice si se borra o si sale en su página");
    await hastaLa("formatos"); await q.marca("Solo", "Dúo"); ok(!await p.isVisible("#r-cuantos") && await p.isVisible("#r-duo_lleva"), "pregunta qué tocan en cada formato y, sin banda, no pregunta cuántos son");
    await hastaLa("al_llegar"); ok(/Agua, sombra, baño/.test(await p.textContent("main .conocido")), "lo que ya se le pide a quien contrata va primero");
    await hastaLa("quien"); const barra = () => p.evaluate(() => document.querySelector("#barra").value), larga = await barra();
    await q.marca("Personas para su fiesta"); ok(await barra() > larga, "si solo hace fiestas, contesta menos");
    await hastaLa("zona_costa"); await q.marca("Huatulco", "Solo Puerto Escondido"); ok(!await p.isChecked('[value="Huatulco"]'), "«Solo Puerto Escondido» quita los demás lugares");
    await q.marca("Huatulco"); ok(!await p.isChecked('[value="Solo Puerto Escondido"]'), "y al revés");
    await hastaLa("sonido"); await q.marca("Quien me contrata"); ok(!await p.isVisible("#r-costo") && !await p.isVisible('[data-campo="r-donde"]'), "sin sonido propio no pregunta cuánto cuesta ni a dónde lo lleva");
    await hastaLa("factura"); await q.marca("Sí"); ok(await p.isVisible("text=Aquí solo dinos cuáles tienes, no los mandes."), "de sus papeles solo pregunta cuáles tiene");
    await hastaLa("horas"); ok(await p.locator("fieldset:visible").count() === 3, "pregunta las horas de los formatos que marcó");
    await hastaLa("precio_costa"); await q.llena({ solo: "600", duo: "8000" }); await q.toca("banda"); ok(await p.isDisabled("#r-banda"), "«Que me pregunten» cierra el precio");
    await q.clic("#sigue"); ok(await p.isVisible("text=¿Son $600? Revisa que no falte un cero."), "pregunta una vez por un precio raro"); await q.llena({ solo: "6000" });
    await hastaLa("hora_extra"); await q.marca("La mitad más"); ok(/Solo \$4,500 y dúo \$6,000/.test(await p.textContent("main")), "calcula la hora extra");
    await hastaLa("noche"); ok(await q.donde() === "Bares, hoteles y casinos, 1 de 3", "cada parte lleva su cuenta"); ok(!await p.isVisible('[data-campo="r-parte"]'), "la parte de las entradas, solo si la acepta");
    await hastaLa("precio_noche"); ok(await p.isVisible('[data-campo="r-hotel"]') && !await p.isVisible('[data-campo="r-casino"]'), "compara el hotel con el bar y no menciona el casino que no marcó");
    await hastaLa("festival"); ok(!await p.isVisible('[data-campo="r-con"] input[value="Trío"]'), "a un festival solo va como ya dijo que toca");
    await hastaLa("clientes"); ok(!await p.isVisible('[data-campo="r-gobierno"]') && !await p.isVisible('[data-campo="r-causa"]'), "solo pregunta de quienes marcó");
    await hastaLa("fechas_altas"); await q.marca("Semana Santa"); ok(await p.locator('[data-campo="r-donde"] input').count() === 4, "pregunta en qué cobra más esas fechas");
    await hastaLa("rebaja"); await q.marca("Ninguno"); ok(!await p.isVisible('[data-campo="r-cuanto"]'), "sin descuento no pregunta cuánto");
    await hastaLa("tabla");
    const precios = await p.textContent("main");
    ok(/Empresa o marca25 % más/.test(precios) && /Hotel o restaurante25 % más/.test(precios) && /Más el viaje/.test(precios) && /Empresa o marca, dúo, semana Santa/i.test(precios) && /\$15,000/.test(precios), "la tabla junta fiestas, noches, festival y empresas, y pone un ejemplo");
    await ver(); await q.clic('main [data-ir="precio_costa"]'); await q.llena({ solo: "7000" }); ok(await q.boton() === "Volver a tus precios", "corregir lleva a la pregunta");
    await q.clic("#sigue"); ok(/Solo\$7,000/.test(await p.textContent("main")) && await p.evaluate(() => document.activeElement.dataset.ir) === "precio_costa", "y regresa a la tabla, en el mismo renglón");
    await q.clic('main button:text-is("Sí, están bien")');
    ok(await cual(p) === "agenda" && await p.isVisible("text=Ya pasó lo más largo."), "a la mitad le dice cuánto falta y que puede seguir otro día");
    await hastaLa("ocupado"); await ver(); ok(await p.inputValue("#r-ciudad-0") === "Den Haag" && await p.isVisible("#r-hora-0"), "la fecha que ya se sabe viene abierta para completarla");
    await p.fill("#r-hora-0", "20:30"); await q.toca("antes-0", "2"); await q.toca("despues-0", "1"); await ver(); await q.clic('main button:text-is("Listo")');
    await q.clic("#agrega"); await q.toca("que-1", "Temporada en Europa"); await q.llena({ "desde-1": "2027-07-20", "hasta-1": "2027-05-03", "ciudad-1": "Pollença" });
    await q.clic('main button:text-is("Listo")'); ok(await p.isVisible("text=Termina antes de empezar."), "avisa si las fechas van al revés");
    await q.llena({ "desde-1": "2027-05-03", "hasta-1": "2027-07-20" }); await ver(); await q.clic('main button:text-is("Listo")');
    ok(!await p.isVisible('[data-campo="r-hora-1"]') && /2 días para llegar/.test(await p.textContent("main .filas")), "cada fecha guarda sus días de viaje"); await sigue();
    await hastaLa("sin_preguntar"); await q.marca("No, esperen siempre mi respuesta"); ok(await p.isVisible("text=Así nadie puede apartar en línea."), "si hay que preguntarle siempre, dice qué cambia");
    await hastaLa("trato"); ok(await p.getAttribute("main a", "href") === "/legal/terminos/", "el trato enlaza las condiciones completas");
    await hastaLa("trato_cancelas"); await q.clic('main button:text-is("Cambiaría algo")'); await p.fill("#r", "La mitad me parece mucho"); await sigue();
    await hastaLa("contacto"); await q.llena({ correo: "vicente@" }); await q.clic("#sigue"); ok(await p.isVisible("text=Ese correo no está completo."), "avisa si el correo está incompleto"); await q.llena({ correo: "vicente@ejemplo.mx" });
    await hastaLa("domicilio"); await sigue();
    await hastaLa("fotos"); ok(await p.waitForFunction(() => document.images.length === 12 && [...document.images].every((i) => i.naturalWidth), null, { timeout: 8000 }).then(() => true, () => false), "las fotos cargan");
    await hastaLa("revision"); await ver();
    const revision = await p.textContent("main"), falta = await p.locator("main section").first().innerText();
    ok(/Cuando lo envíes, lo personal ya no se vuelve a enseñar/.test(revision) && /Una noche en Zicatela/.test(revision), "antes de enviar todavía ve lo personal, y avisa que se cierra");
    ok(/^Esto sí nos falta/.test(falta) && /dirección ponemos/.test(falta) && !/sienta la gente/.test(falta), "la revisión junta lo que sí hace falta");
    ok(/Solo, \$7,000/.test(revision) && /Del 3 de mayo al 20 de julio de 2027, temporada en Europa, Pollença/.test(revision), "y muestra lo que contestó");
    await q.clic("#sigue"); await p.waitForSelector("text=Gracias, Vicente. Ya casi queda"); await ver();
    const cierre = await p.textContent("main"), wa = new URL(await p.getAttribute("main a.boton", "href"));
    ok(/Lo personal ya no se abre con este enlace y se borra a más tardar el \d+ de \S+ de \d{4}\./.test(cierre) && /mándale el enlace de tu página/.test(cierre), "al terminar repite cuándo se borra y qué hacer si lo buscan por fuera");
    ok(wa.host === "wa.me" && wa.pathname === "/" && /mi Constancia de Situación Fiscal en PDF, mi lista técnica/.test(wa.searchParams.get("text")), "el mensaje para Emi sale con lo que tiene que mandar y él elige a quién");
    await q.clic("text=Contestar lo que falta"); const enviada = await p.textContent("main"); ok(!/Una noche en Zicatela/.test(enviada) && /Ya está guardada y no se vuelve a enseñar\./.test(enviada) && /Solo, \$7,000/.test(enviada), "ya enviado, el enlace no vuelve a enseñar lo personal");
    await q.clic('[data-ir="apodo"]'); ok(await p.isVisible("text=Esta ya la contestaste y está guardada") && await p.inputValue("#r-cuento") === "", "si vuelve a una de esas, sale vacía y dice por qué");
    const r = q.respuestas;
    ok(q.terminado && r.trato?.ok === true && r.trato.dato.length === 6 && r.trato.pregunta && /^\d{4}-/.test(r.trato.cuando) && r.trato_cancelas.ok === false && r.tabla.dato.some((x) => x.includes("$7,000")), "guarda el texto exacto que aceptó y cuándo");
    ok(!anchas.length, `nada se sale a 320, 390 y 1280 px ${anchas.join(" | ")}`);
    ok(!chicos.length, `los botones miden 44 px o más ${[...new Set(chicos)].join(" | ")}`);
    ok(new Set(vistas).size === 65, `son 62 preguntas con lo que contestó, portada, revisión y cierre (${new Set(vistas).size})`);
    ok(!p.errores.length, `sin errores ${p.errores.join(" | ")}`);
    await cerrar(p);
  });
  grupo("Cuestionario de quien solo hace fiestas", async (ok) => {
    const q = await cuestionario(), { p } = q, vistas = [];
    await q.clic("text=Empezar");
    for (let n = 0, aqui; (aqui = await cual(p)) !== "revision" && n < 70; n += 1) {
      vistas.push(aqui);
      const botones = await p.locator(".par-botones .boton, .tabla + .boton").allTextContents();
      if (botones.length) { await q.clic(`main button:text-is("${botones[0]}")`); continue; }
      await contestar(p, { formatos: { ops: ["Solo"] }, quien: { ops: ["Personas para su fiesta"] }, donde_tocas: { ops: ["En otras partes de México"] }, intereses: { ops: ["Solo tocar en vivo"] }, sonido: { personas: "80" }, domicilio: { completo: "Calle 1, Centro, 71980" } }[aqui]); await q.clic("#sigue");
      if (aqui === "ocupado" && await cual(p) === aqui) { await q.clic('main button:text-is("Listo")'); await q.clic("#sigue"); }
    }
    ok(vistas.length === 51 && !vistas.some((x) => /noche|festival|clientes|espera|^europa|derechos|armar/.test(x)), `contesta 51 y nada de negocios ni de Europa (${vistas.length}, ${vistas.filter((x, i) => vistas.indexOf(x) !== i)})`);
    ok(/Ya está todo lo que necesitamos/.test(await p.textContent("main")), "y no le falta nada");
    ok(!p.errores.length, `sin errores ${p.errores.join(" | ")}`);
    // Lo personal ya se usó y se borró: no se vuelve a preguntar.
    const otra = await cuestionario({}, { ...Object.fromEntries(Object.entries(q.respuestas).filter(([k]) => !["apodo", "llegaste", "sientan", "recuerdo", "llegan", "conocen", "meses", "cobro_hoy", "cuentas", "metas", "viene", "algo_mas"].includes(k))), _borrado: "2027-02-01T18:00:00.000Z" });
    ok(/Lo personal que contestaste ya se borró\./.test(await otra.p.textContent("main")), "al volver le dice que lo personal ya se borró"); await otra.clic("text=Ver lo que llevo");
    ok(!/De dónde sale|Cómo te pagan hoy/.test(await otra.p.textContent("main")) && /Ya está todo lo que necesitamos/.test(await otra.p.textContent("main")), "y no se lo vuelve a pedir");
    await cerrar(otra.p); await cerrar(p);
  });
  grupo("Cuestionario, guardado", async (ok) => {
    const q = await cuestionario(), { p } = q;
    await p.dblclick("text=Empezar"); await p.waitForTimeout(500);
    ok(await q.donde() === "Para conocerte, 1 de 6", "un doble toque no se brinca una pregunta");
    // Con teclado: contestar, seguir y marcar sin tocar la pantalla.
    await p.focus("#r-cuento"); await p.keyboard.type("En un camión"); await p.focus("#sigue"); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
    await p.keyboard.press("Tab"); await p.keyboard.type("De la ciudad, en 2015"); await p.focus("#sigue"); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
    await p.keyboard.press("Tab"); await p.keyboard.press("Space"); ok(await p.locator("main .opciones input").first().isChecked(), "se contesta con teclado");
    await hasta(async () => q.respuestas.sientan); q.respuestas._paso = "reparto"; await p.reload({ waitUntil: "networkidle" }); await q.clic("text=Seguir");
    await p.focus('[name="r-seguido"]'); await p.keyboard.press("Space"); await p.keyboard.press("ArrowRight");
    ok(await p.isChecked('[name="r-seguido"][value="1 hora"]'), "las opciones cortas se mueven con flechas");
    await hasta(async () => q.respuestas.reparto?.seguido === "1 hora"); await p.reload({ waitUntil: "networkidle" });
    ok(/Qué bueno que volviste\. Llevas 4 de \d\d\./.test(await p.textContent("main")), "al volver con el mismo enlace dice cuánto lleva"); await q.clic("text=Seguir");
    ok(await cual(p) === "reparto" && await p.isChecked('[name="r-seguido"][value="1 hora"]'), "y sigue donde se quedó");
    // Sin conexión: se queda en el teléfono y se manda al volver.
    q.caido = true; await q.toca("seguido", "45 minutos"); await p.waitForSelector("text=Sin conexión, falta guardar"); await q.clic("#sigue"); await q.toca("espacio", "3 × 3 m");
    await p.waitForTimeout(1000); q.caido = false; await p.reload({ waitUntil: "networkidle" }); await hasta(async () => q.respuestas.tecnica);
    ok(q.respuestas.reparto.seguido === "45 minutos" && q.respuestas.tecnica?.espacio === "3 × 3 m", "sin conexión no pierde nada");
    // Otra ventana contesta otra cosa: ninguna borra lo de la otra.
    const otra = await p.context().newPage(); await q.conectar(otra); q.respuestas.formatos = { ops: ["Solo"] }; await otra.goto(p.url(), { waitUntil: "networkidle" });
    for (const s of ["text=Ver lo que llevo", '[data-ir="formatos"]', '[value="Dúo"]']) { await otra.waitForTimeout(420); await otra.click(s); }
    await hasta(async () => q.respuestas.formatos.ops.length === 2);
    await q.clic("text=Seguir"); await q.marca("Batería"); await hasta(async () => q.respuestas.tecnica.ops?.length);
    ok(q.respuestas.formatos.ops.join() === "Solo,Dúo" && q.respuestas.tecnica.ops.join() === "Batería", "dos ventanas no se borran");
    ok(await otra.textContent("#sigue") === "Volver a la revisión", "desde la revisión se corrige y se vuelve"); await otra.close();
    // Lo que ya no aplica se conserva sin usarse; borrar lo que venía escrito no lo regresa.
    Object.assign(q.respuestas, { donde_tocas: { ops: ["Solo en la costa"] }, europa: { papeles: "Prefiero platicarlo" }, _paso: "contacto" }); await p.reload({ waitUntil: "networkidle" }); await q.clic("text=Seguir");
    ok(await p.inputValue("#r-whatsapp") === "", "su WhatsApp no viene escrito"); await q.llena({ whatsapp: "+52 954 000 0000" }); await q.llena({ whatsapp: "" }); ok(await q.boton() === "Dejar para después", "si borra su WhatsApp queda sin contestar"); await q.clic("#sigue"); await p.waitForTimeout(100);
    ok(!q.respuestas.contacto?.whatsapp && q.respuestas.europa.papeles === "Prefiero platicarlo", "y no se vuelve a poner solo"); await p.goBack(); ok(await q.titulo() === "¿Dónde te encontramos?", "el botón de regresar del teléfono funciona");
    await cerrar(p);
  });
  grupo("Cuestionario, lo personal", async (ok) => {
    // Lo que manda el servidor a otro teléfono, o al suyo después de enviarlo: dice cuáles están guardadas y no las enseña.
    const GUARDADAS = ["apodo", "llegaste", "sientan"], q = await cuestionario({}, { _guardadas: GUARDADAS, _medias: ["sientan"], formatos: { ops: ["Solo"], solo_lleva: "voz y guitarra" } }), { p } = q;
    ok(/Llevas 3 de \d\d\./.test(await p.textContent("main")), "lo guardado cuenta como contestado, menos lo que quedó a medias");
    await q.clic("text=Seguir"); ok(await cual(p) === "sientan" && await p.isVisible("text=Esta la empezaste"), "se salta lo guardado y le pide lo que dejó a medias");
    await q.marca("Que la pasen bien"); await q.clic("#sigue"); await hasta(async () => q.respuestas.sientan?.ops && !q.respuestas._medias?.length); ok(!q.respuestas._medias.length, "al completarla deja de estar a medias");
    ok(q.respuestas.sientan.ops.join() === "Que la pasen bien" && !("suyo" in q.respuestas.sientan), "y no borra lo que no está viendo");
    // Un respaldo viejo de este teléfono no abre ni pisa lo que ya se guardó.
    await p.evaluate(() => localStorage.setItem("vd-cuestionario-cambios", JSON.stringify({ apodo: { valor: { cuento: "Versión vieja" }, antes: [null] }, contacto: { valor: { correo: "vicente@ejemplo.mx" }, antes: [null] } })));
    await p.reload({ waitUntil: "networkidle" }); await hasta(async () => q.respuestas.contacto); await q.clic("text=Ver lo que llevo");
    ok(!q.respuestas.apodo && !/Versión vieja/.test(await p.textContent("main")) && q.respuestas.contacto?.correo === "vicente@ejemplo.mx", "un respaldo viejo no abre lo personal ya guardado, y lo demás sí se recupera");
    ok(await p.locator('.con-quitar:has([data-ir="apodo"])').innerText().then((t) => /Ya está guardada y no se vuelve a enseñar\./.test(t)), "en la revisión dice que ya está guardada");
    await cerrar(p);
    // Lo que se cambia sin conexión en una que ya no se enseña no se pierde, ni al seguir ni al cerrar la página.
    const sinRed = await cuestionario({}, { _guardadas: ["apodo", "llegaste"], _paso: "formatos" }), s = sinRed.p; await sinRed.clic("text=Ver lo que llevo");
    await sinRed.clic('[data-ir="apodo"]'); sinRed.caido = true; await s.fill("#r-cuento", "Versión dos"); await s.waitForSelector("text=Sin conexión, falta guardar"); await sinRed.clic("#sigue"); sinRed.caido = false;
    await s.evaluate(() => dispatchEvent(new Event("online"))); await hasta(async () => sinRed.respuestas.apodo); ok(sinRed.respuestas.apodo?.cuento === "Versión dos", "al volver la conexión se guarda aunque ya esté en otra pregunta");
    sinRed.respuestas = { _guardadas: ["apodo", "llegaste"], _paso: "formatos" }; await s.reload({ waitUntil: "networkidle" }); await sinRed.clic("text=Ver lo que llevo"); await sinRed.clic('[data-ir="apodo"]');
    sinRed.caido = true; await s.fill("#r-cuento", "Versión tres"); await s.waitForSelector("text=Sin conexión, falta guardar"); sinRed.caido = false; await s.reload({ waitUntil: "networkidle" }); await hasta(async () => sinRed.respuestas.apodo);
    ok(sinRed.respuestas.apodo?.cuento === "Versión tres", "y si cierra y vuelve a abrir, también");
    // Si el servidor no pudo quitar algo, no dice «Guardado».
    sinRed.noQuita = ["llegaste"]; await sinRed.clic("text=Ver lo que llevo"); await sinRed.clic('[data-ir="llegaste"]'); await s.fill("main textarea, main input", "Algo"); await s.fill("main textarea, main input", "");
    ok(await s.waitForSelector("text=Aquí no se puede borrar", { timeout: 5000 }).then(() => true, () => false) && await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "si no se pudo borrar lo dice");
    await cerrar(s);
    // Ya enviada, marcar y desmarcar no borra lo que tenía: se conserva y se le pide completarla.
    const enviada = await cuestionario({}, { _guardadas: ["sientan"], sientan: { ops: ["Que canten conmigo"], suyo: "Que se vayan distintos" }, _paso: "formatos" }), e = enviada.p;
    await e.route("**/api/cuestionario", async (r) => { if (r.request().method() !== "GET") return r.fallback(); const { sientan, ...resto } = enviada.respuestas; await r.fulfill({ json: { respuestas: resto, terminado: false } }); });
    await e.reload({ waitUntil: "networkidle" }); await enviada.clic("text=Ver lo que llevo"); await enviada.clic('[data-ir="sientan"]'); await enviada.marca("Que la pasen bien"); await hasta(async () => enviada.respuestas.sientan?.ops?.includes("Que la pasen bien"));
    await e.uncheck('main .opciones input[value="Que la pasen bien"]'); await e.waitForSelector("text=Aquí no se puede borrar", { timeout: 5000 }); ok(!!enviada.respuestas.sientan && enviada.respuestas._medias?.includes("sientan"), "ya enviada, desmarcar no borra la respuesta y queda por completar");
    // Con el enlace vencido, lo escrito espera al enlace nuevo.
    const vencido = await cuestionario({}, { _guardadas: ["llegaste"], _paso: "formatos" }), v = vencido.p; let sirve = false; await v.route("**/api/cuestionario", (r) => (sirve || r.request().method() === "GET" ? r.fallback() : r.fulfill({ status: 401, json: { error: "acceso" } })));
    await vencido.clic("text=Ver lo que llevo"); await vencido.clic('[data-ir="llegaste"]'); await v.fill("main textarea, main input", "Corregida"); await v.waitForSelector("text=Este enlace ya no sirve"); sirve = true; await v.reload({ waitUntil: "networkidle" });
    const llego = () => /Corregida/.test(JSON.stringify(vencido.respuestas.llegaste || "")); await hasta(llego); ok(llego(), "con el enlace vencido no se pierde lo escrito");
    await cerrar(e); await cerrar(v);
    // Lo que se desmarca en una personal se quita también en el servidor, que junta en lugar de reemplazar.
    const casillas = await cuestionario({}, { formatos: { ops: ["Solo"] }, _paso: "sientan" }), k = casillas.p; await casillas.clic("text=Seguir"); await casillas.marca("Que la pasen bien", "Que canten conmigo"); await hasta(async () => casillas.ultimo?.sientan?.ops?.length === 2);
    await k.locator("main [data-campo] textarea, main [data-campo] input:not([type=checkbox])").first().fill("Que vuelvan"); for (const x of ["Que la pasen bien", "Que canten conmigo"]) await k.uncheck(`main .opciones input[value="${x}"]`);
    await hasta(async () => casillas.ultimo.sientan?.ops === null || !casillas.ultimo.sientan?.ops?.length); ok([null, 0].includes(casillas.ultimo.sientan.ops?.length ?? casillas.ultimo.sientan.ops), "lo que desmarca en una personal también se quita");
    await cerrar(k);
    // La misma pregunta en dos ventanas: vale la última, y la otra se entera al volver a abrir.
    const dos = await cuestionario({}, { formatos: { ops: ["Solo"] }, _paso: "formatos" }), otra = await dos.p.context().newPage(); await dos.conectar(otra); await otra.goto(dos.p.url(), { waitUntil: "networkidle" });
    for (const [pag, valor] of [[dos.p, "Dúo"], [otra, "Banda"]]) { await pag.waitForTimeout(420); await pag.click("text=Seguir"); await pag.waitForTimeout(420); await pag.check(`main .opciones input[value="${valor}"]`); await hasta(async () => dos.respuestas.formatos.ops.includes(valor)); }
    ok(dos.respuestas.formatos.ops.join() === "Solo,Banda", "en la misma pregunta vale lo último que se contestó");
    await dos.p.reload({ waitUntil: "networkidle" }); await dos.clic("text=Seguir"); ok(await dos.p.isChecked('[value="Banda"]') && !await dos.p.isChecked('[value="Dúo"]'), "y la otra ventana lo ve al volver a abrir");
    ok(!p.errores.length && !dos.p.errores.length, `sin errores ${[...p.errores, ...dos.p.errores].join(" | ")}`);
    await cerrar(dos.p);
  });
  grupo("Rutas", async (ok) => {
    const p = await nueva();
    const r = await p.ir("/no-existe");
    ok(r.status() === 404 && (await p.textContent("h1")).includes("no existe"), "una ruta inexistente responde 404 con su página");
    await cerrar(p);
    for (const [de, a] of [["/p", "/"], ["/apoyar", "/"], ["/contratar", "/"], ["/pago/", "/"], ["/legal/apoyo", "/legal/propinas/"], ["/epk", "/contrataciones/"], ["/prensa/", "/contrataciones/"], ["/legal/", "/legal/terminos/"]]) {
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
    // En computadora la frase va sobre la parte blanca de la ola: encima de la verde no se lee.
    const ola = document.querySelector(".olas-anchas .ola-4"), r = document.createRange(); r.selectNodeContents(document.querySelector("#remate"));
    const aLaOla = ola.getScreenCTM()?.inverse(), letras = r.getBoundingClientRect(), blanco = innerWidth < 960 || [[letras.left, letras.top], [letras.right, letras.top], [letras.right, letras.bottom]].every(([x, y]) => ola.isPointInFill(new DOMPoint(x, y).matrixTransform(aLaOla)));
    return { ancho: document.documentElement.scrollWidth, blanco, monto: m.top >= 0 && m.bottom <= innerHeight, dar: caja("#dar").bottom, sugerencias: caja("#puas").top - m.bottom, titulo: Math.max(h.right, i.right), arriba: i.top >= 0 && i.bottom <= innerHeight };
  });
  for (const [nombre, width, height] of [["celular", 390, 844], ["celular chico", 360, 640], ["celular angosto", 320, 568], ["celular acostado", 844, 390], ["tableta", 820, 1180], ["escritorio", 1440, 900], ["escritorio bajo", 1280, 720], ["pantalla grande", 1920, 1080]]) grupo(`Pantalla: ${nombre}`, async (ok) => {
    const p = await nueva({ viewport: { width, height } });
    await p.ir("/?idioma=es");
    for (const lengua of ["es", "en", "nl", "fr"]) {
      await idioma(p, lengua);
      const m = await cabe(p);
      ok(m.ancho <= width && m.titulo <= width + 1, `${nombre} en ${lengua}: nada se sale por los lados`);
      ok((!estado.abierto || m.dar <= height) && m.monto && m.sugerencias > 0 && m.arriba, `${nombre} en ${lengua}: idioma, monto, sugerencias y botón caben en la primera pantalla (${Math.round(m.dar)} de ${height})`);
    }
    await cerrar(p);
    // Con los cobros cerrados se pide además un correo: el monto sigue a la vista y la frase se lee con cualquier cantidad.
    const c = await nueva({ viewport: { width, height } }), mal = [];
    await c.route("**/api/estado", (r) => r.fulfill({ json: { ...estado, abierto: false, reserva: null } }));
    await c.ir("/?idioma=es"); await c.waitForSelector("#donar-espera:not([hidden])");
    for (const lengua of ["es", "en", "nl", "fr"]) {
      await idioma(c, lengua);
      for (let i = 0; i < 4; i += 1) { await c.locator(".pua").nth(i).evaluate((e) => e.click()); await c.waitForTimeout(700); await c.evaluate(() => scrollTo(0, 0)); const m = await cabe(c); if (!m.blanco || !m.monto || m.ancho > width) mal.push(`${lengua} ${i + 1}`); }
    }
    ok(!mal.length, `${nombre}, sin cobros: el monto a la vista y la frase sobre el blanco ${mal.join(", ")}`);
    await cerrar(c);
  });

  /** La portada como si se pudiera pagar. Si el servidor está cerrado, lo dice al tocar el botón. */
  const conPago = (p) => p.route("**/api/estado", (r) => r.fulfill({ json: { ...estado, abierto: true } }));
  grupo("Donar", async (ok) => {
    const p = await nueva(); await conPago(p);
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
      ok(/SISDIG VICENTE DIABLO/.test(texto), "Stripe avisa con qué nombre aparece el cargo");
      await p.goBack({ waitUntil: "load" }); await p.waitForTimeout(1200);
      ok(await p.getAttribute("#dar", "aria-busy") === "false" && !(await p.locator(".telon").count()), "al volver con Atrás el botón sigue activo");
    } else {
      await p.click("#dar"); await p.waitForSelector("#donar-espera:not([hidden])"); await p.waitForTimeout(800);
      ok(await p.isVisible("#donar-correo") && await p.evaluate(() => document.activeElement.id) === "donar-correo", "cerrado, pide el correo para mandar el enlace");
    }
    await cerrar(p);
    const v = await nueva(); await conPago(v);
    await v.ir("/?importe=2000&moneda=usd#donar");
    ok((await v.textContent("#dar")).includes("US$20"), "al volver sin pagar conserva cantidad y moneda");
    ok(!new URL(v.url()).search, "y limpia la dirección para que al recargar no pise lo que se elija después");
    await cerrar(v);
  });
  grupo("Donar: errores que ya pasaron", async (ok) => {
    const p = await nueva(); await conPago(p);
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
    ok((await p.textContent("#dar")).includes("Darle") && !(await p.isVisible("#donar-correo")), "sin respuesta del servidor sigue ofreciendo el pago");
    const avisos = []; await p.route("**/api/propuesta", (r) => { avisos.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
    await p.route("**/api/propina", (r) => r.fulfill({ status: 503, json: { error: "cerrado" } }));
    await p.click("#dar"); await p.waitForSelector("#donar-espera:not([hidden])"); await p.waitForTimeout(800);
    ok(await p.evaluate(() => document.activeElement.id) === "donar-correo" && !(await p.locator(".telon").count()), "si resulta que está cerrado, lo dice y pide el correo");
    await p.click("#dar"); ok(!avisos.length && await p.isVisible("#donar-falla"), "sin correo no se manda nada");
    await p.fill("#donar-correo", "ana@example.com"); await p.click("#dar"); await p.waitForFunction(() => document.querySelector("#dar").hidden);
    ok(avisos.length === 1 && avisos[0].para === "propina" && avisos[0].correo === "ana@example.com" && /200/.test(avisos[0].datos.presupuesto) && /Te escribimos/.test(await p.textContent("#donar-nota")), "guarda cuánto quería dar y a qué correo avisarle");
    const abajo = async () => { await p.evaluate(() => document.querySelector("#el").scrollIntoView({ behavior: "instant" })); await hasta(() => p.isVisible("#dock")); }, seVe = (s) => p.evaluate((x) => { const b = document.querySelector(x).getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; }, s);
    await abajo(); await p.click("#dock-dar"); await hasta(() => seVe("#donar-nota")); ok(await seVe("#donar-nota") && avisos.length === 1, "ya apuntado, la barra lleva a donde se le contestó");
    await p.locator(".pua").nth(2).click(); ok(await p.isVisible("#dar") && await p.isVisible("#donar-correo"), "con otra cantidad se puede volver a pedir");
    await p.fill("#donar-correo", ""); await abajo(); await p.click("#dock-dar"); await hasta(() => seVe("#donar-correo")); ok(await seVe("#donar-correo") && !(await p.isVisible("#donar-falla")) && await p.evaluate(() => document.activeElement.id) === "donar-correo", "la barra lleva al correo, sin marcar un error antes de tiempo");
    await cerrar(p);
    const c = await nueva(), pedidas = []; let contesta = { status: 503, json: { error: "red" } };
    await c.route("**/api/estado", (r) => r.fulfill({ json: { ...estado, abierto: false, reserva: null } }));
    await c.route("**/api/propuesta", (r) => { pedidas.push(r.request().postDataJSON()); return r.fulfill(contesta); });
    await c.ir("/?idioma=es");
    ok((await c.textContent("#dar")).includes("Avísame"), "cerrado, el botón de dar no promete un pago");
    ok((await c.textContent("#r-pagar")) === "Pedir el precio" && await c.isVisible("#r-correo") && !(await c.isVisible("#r-acepto")) && !(await c.isVisible("#trato-cuentas")), "cerrado, contratar pide el precio en el mismo formulario");
    await c.click("#r-pagar"); ok(await c.locator("#reserva [aria-invalid=true]").count() === 3 && !pedidas.length, "solo son obligatorios el lugar, el nombre y el correo");
    await c.fill("#r-lugar", "Mazunte, Hotel Zoa"); await c.fill("#r-nombre", "Ana Ruiz"); await c.fill("#r-correo", "ana@example.com"); await c.fill("#r-mas", "Es una boda de 80 personas."); await c.check("#r-factura");
    await c.click("#r-pagar"); await c.waitForSelector("#r-falla a"); ok(await c.getAttribute("#r-falla a", "href") === "/contacto/" && await c.inputValue("#r-lugar") === "Mazunte, Hotel Zoa", "si no se pudo mandar lo dice, conserva lo escrito y ofrece otra vía dentro del sitio");
    contesta = { json: { ok: true } }; await c.click("#r-pagar"); await c.waitForSelector("#r-listo:not([hidden])");
    const v = pedidas.at(-1);
    ok(v.para === "fiesta" && v.ciudad === "Mazunte, Hotel Zoa" && v.datos.zona === "Costa de Oaxaca" && v.datos.formato === "A dúo" && v.datos.factura === true && /80 personas/.test(v.datos.mas) && pedidas[0].clave === v.clave, "la solicitud lleva todo y reintentar no la duplica");
    await c.click("#r-listo button"); ok(await c.isVisible("#reserva") && await c.inputValue("#r-nombre") === "Ana Ruiz", "se puede pedir otra fecha sin volver a escribir sus datos");
    await cerrar(c);
    for (const [estadoCot, saldo, texto] of [["apartada", 50000, "la fecha es tuya"], ["liquidada", 0, "Todo está pagado"], ["conflicto", 50000, "no quedó apartada"], ["cancelada", 50000, "no quedó apartada"], ["pendiente", 50000, "apartando la fecha"]]) {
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
    const formatos = { solo: { horas: 2, musicos: 1 }, duo: { horas: 2, musicos: 2 }, trio: { horas: 2, musicos: 3 }, banda: { horas: 3, musicos: 4 } };
    const fila = { solo: total, duo: total, trio: total, banda: null };
    const conPrecios = { ...estado, abierto: true, ocupadas: [dia(41), dia(70)], comprometidas: [dia(70)], temporada: [], reserva: { prueba: true, minimoDias: 15, maximoDias: 540, anticipo: 50, hoy, viaje: { costa: 0, mexico: 1, europa: 0 }, formatos, precios: { costa: fila, mexico: fila, europa: fila } } };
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
    ok((await p.getAttribute(`[data-fecha="${dia(41)}"]`, "aria-pressed")) === "false" && /no está libre/.test(await p.textContent("#r-dia")), "un día ocupado no se puede elegir, y al tocarlo dice por qué");
    await elegir(dia(69)); await opcion(p, "region", "mexico");
    ok(await p.isVisible("#r-dia") && await p.locator(".calendario [aria-pressed=true]").count() === 0, "si hay que viajar, el día junto a otro contrato deja de estar libre y lo dice");
    await opcion(p, "region", "costa"); ok(!(await p.isVisible("#r-dia")), "al volver a la costa se quita el aviso");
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
    respuesta = { status: 409, json: { error: "pagada" } };
    await p.click("#r-pagar"); await p.waitForFunction(() => document.querySelector("#r-falla").dataset.clave === "contratar.error.pagada");
    ok(await p.getAttribute("#r-falla a", "href") === "/contacto/", "a quien ya pagó le dice dónde escribir");
    respuesta = { status: 200, json: { url: `${BASE}/legal/terminos/`, id: "x" } };
    await Promise.all([p.waitForURL("**/legal/terminos/"), p.click("#r-pagar")]);
    ok(enviados.at(-1).total === 1000000 && enviados.at(-1).horas === 3, "con el trato nuevo aceptado, abre el pago");
    await p.ir("/?idioma=es");
    await elegir(dia(5));
    ok((await p.textContent("#r-pagar")) === "Pedir el precio" && await p.isVisible("#trato-aviso"), "con menos de 15 días se pide el precio y dice por qué");
    const pedidas = []; await p.route("**/api/propuesta", (r) => { pedidas.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
    await opcion(p, "region", "otro"); await elegir(dia(60)); await p.fill("#r-lugar", "Lima & Cusco"); await p.fill("#r-nombre", "Ana Ruiz"); await p.fill("#r-correo", "ana@example.com"); await p.fill("#r-telefono", "");
    await p.click("#r-pagar"); await p.waitForSelector("#r-listo:not([hidden])");
    ok(pedidas[0].ciudad === "Lima & Cusco" && pedidas[0].cuando === dia(60) && pedidas[0].datos.zona === "Otro país" && pedidas[0].telefono === "", "para otro país manda el lugar y la fecha, y el teléfono no es obligatorio");
    await p.click("#r-listo button");
    // Quien puede pagar en línea también puede pedir una cotización, y regresar.
    await opcion(p, "region", "costa"); await elegir(dia(60)); await p.click("#r-cotizar button");
    ok((await p.textContent("#r-pagar")) === "Pedir el precio" && await p.isVisible("#r-factura") && !(await p.isVisible("#trato-cuentas")) && !(await p.isVisible("#r-acepto")), "«necesito factura o algo distinto» cambia el pago por una cotización");
    await p.click("#r-cotizar button"); ok((await p.textContent("#r-pagar")).includes("4,750") || /Pagar/.test(await p.textContent("#r-pagar")), "y se puede regresar a pagar en línea");
    respuesta = { status: 429, json: { error: "lleno" } };
    await p.fill("#r-telefono", "954 123 4567"); await p.check("#r-acepto"); await p.click("#r-pagar"); await p.waitForSelector("#r-falla:not([hidden])");
    ok((await p.textContent("#r-pagar")) === "Pedir el precio" && await p.inputValue("#r-lugar") === "Lima & Cusco", "si no se puede apartar en línea, lo mismo se manda como solicitud");
    await p.click("#r-cotizar button");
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
  grupo("Dudas y aclaraciones", async (ok) => {
    const p = await nueva({ viewport: { width: 390, height: 844 } }), mandadas = [];
    await p.route("**/api/propuesta", (r) => { mandadas.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
    await p.ir("/contacto/?motivo=2&c=abc123def456&idioma=es");
    ok(await p.locator("#d-motivo").evaluate((e) => e.selectedIndex) === 1 && await p.isVisible("#d-ligada"), "desde una contratación llega con el motivo elegido y dice que la junta");
    await p.click("#d-enviar"); ok(await p.locator("#duda [aria-invalid=true]").count() === 3 && !mandadas.length, "pide mensaje, nombre y correo");
    await p.fill("#d-mensaje", "¿Puedo cambiar la hora?"); await p.fill("#d-nombre", "Ana Ruiz"); await p.fill("#d-correo", "ana@example.com");
    for (const l of ["en", "nl", "fr", "es"]) { await idioma(p, l); for (const width of [320, 390, 768, 1440]) { await p.setViewportSize({ width, height: 844 }); ok(await p.evaluate(() => [...document.querySelectorAll("main [data-t]")].every((e) => e.textContent.trim()) && document.documentElement.scrollWidth <= innerWidth), `en ${l} a ${width}: todos los textos y nada se sale`); } }
    await p.click("#d-enviar"); await p.waitForSelector("#d-listo:not([hidden])");
    ok(mandadas[0].para === "duda" && mandadas[0].datos.motivo === "Algo de mi contratación" && mandadas[0].datos.contrato === "abc123def456" && mandadas[0].datos.mas === "¿Puedo cambiar la hora?", "manda el motivo en español y la contratación");
    ok(await p.evaluate(() => scrollY === 0) && !(await p.isVisible(".duda > .entrada")) && await p.isVisible("#duda-titulo"), "la confirmación se ve completa, con su título");
    ok(!p.errores.length, `sin errores ${p.errores.join(" | ")}`); await cerrar(p);
    // El teléfono personal de Vicente no aparece en ninguna página pública.
    for (const ruta of ["/", "/contrataciones/", "/contacto/", "/legal/privacidad/", "/legal/terminos/", "/legal/propinas/", "/gracias/", "/cotizacion/?c=x"]) { const html = await (await fetch(BASE + ruta)).text(); ok(!/wa\.me|954\D*125\D*7547/.test(html), `${ruta} no lleva a WhatsApp ni publica su número`); }
  });
  grupo("Contrataciones de negocios y festivales", async (ok) => {
    for (const [quien, valor] of [["festival", "festival"], ["marca", "marca"]]) {
      const v = await nueva(); await v.ir(`/?quien=${quien}`); await v.waitForURL("**/contrataciones/**");
      ok(await v.isChecked(`[name=para][value=${valor}]`), `el enlace de antes, ?quien=${quien}, lleva a la página nueva con «${valor}» elegido`); await cerrar(v);
    }
    // Lo elegido queda en la dirección, el título cabe al cambiar de idioma y en tableta el botón del video no tapa a nadie.
    const x = await nueva({ viewport: { width: 768, height: 1024 } }); await x.ir("/contrataciones/?para=marca&idioma=es"); await opcion(x, "para", "bar"); await x.waitForFunction(() => document.querySelector("#sol").dataset.foto === "bar");
    ok(new URL(x.url()).search === "?para=bar", "lo elegido queda en la dirección"); await x.reload(); ok(await x.isChecked("[name=para][value=bar]"), "y al recargar sigue elegido");
    ok(await x.locator("#ver").evaluate((e) => e.offsetWidth < 45), "en tableta el botón del video es solo el triángulo");
    for (const l of ["nl", "en", "fr", "es"]) { await idioma(x, l); await opcion(x, "para", "disquera"); ok(await x.locator("#palabra").evaluate((e) => { const c = e.getBoundingClientRect(); return c.left >= 0 && c.right <= innerWidth; }), `el título cabe en ${l}`); }
    await cerrar(x);
    const p = await nueva(), enviadas = [];
    let respuesta = { status: 422, json: { error: "datos", campos: ["correo"] } };
    await p.route("**/api/propuesta", (r) => { enviadas.push(r.request().postDataJSON()); return respuesta ? r.fulfill(respuesta) : r.abort(); });
    await p.ir("/contrataciones/?idioma=es");
    const mandar = () => p.click("#p-enviar"), mal = () => p.locator("#propuesta-forma [aria-invalid=true]").count(), enFoco = () => p.evaluate(() => document.activeElement.id);
    // Cada púa cambia el título, el color, la foto, el video y la carta.
    const vistas = new Set();
    for (const [quien, titulo, cielo, video] of [["casino", "en tu casino", "6", "G_RwJUJnFCU"], ["bar", "en tu bar", "7", "jdfA8uPL8L0"], ["marca", "con tu marca", "5", "jdfA8uPL8L0"], ["gobierno", "en tu ciudad", "5", "G_RwJUJnFCU"], ["disquera", "en tu catálogo", "8", ""], ["festival", "en tu festival", "5", "jdfA8uPL8L0"]]) {
      await opcion(p, "para", quien); await p.waitForFunction((q) => document.querySelector("#sol").dataset.foto === q && document.querySelectorAll("#palabra > span").length === 1, quien);
      const v = await p.evaluate(() => { const f = document.querySelector("#sol img.se-ve"); return { titulo: document.querySelector("#palabra").textContent, cielo: document.documentElement.dataset.nivel, foto: f.currentSrc, alt: f.alt, video: document.querySelector("#ver").hidden ? "" : document.querySelector("#ver").dataset.video, oir: !document.querySelector("#oir").hidden, carta: document.querySelector("#p-quien").value, boton: document.querySelector("#proponer").textContent, manda: document.querySelector("#p-enviar").textContent }; });
      vistas.add(v.foto);
      ok(v.titulo === titulo && v.cielo === cielo && v.video === video && v.oir === !video && v.alt && v.carta === quien && v.boton === v.manda && v.boton === (quien === "disquera" ? "Mandar propuesta" : "Pedir cotización"), `${quien}: título, color, foto, video y botón son los suyos`);
    }
    ok(vistas.size === 6, `cada quien ve una foto distinta (${vistas.size})`);
    await p.selectOption("#p-quien", "bar"); ok(await p.isChecked("[name=para][value=bar]") && (await p.textContent("#palabra")).endsWith("en tu bar"), "también se cambia desde la carta"); await p.selectOption("#p-quien", "festival");
    await p.focus("[name=para][value=festival]"); await p.keyboard.press("Enter"); ok(await enFoco() === "p-empresa" && await mal() === 0, "con Enter sobre una púa pasa a la carta, sin marcar errores");
    await p.evaluate(() => scrollTo(0, 0)); await p.click("#proponer"); ok(await enFoco() === "p-empresa", "el botón de arriba lleva al primer renglón");
    await mandar(); ok(await mal() === 5 && !enviadas.length && await enFoco() === "p-empresa", "vacía, pide los cinco datos que faltan y lleva al primero");
    await p.click(".mas summary");
    const seVen = async (quien) => { await opcion(p, "para", quien); return p.evaluate(() => [...document.querySelectorAll("#propuesta-forma :is(input, select, textarea)[name]")].filter((e) => e.offsetParent && !e.closest(".trampa")).map((e) => e.name).sort().join()); };
    const comunes = ["correo", "cuando", "empresa", "mas", "nombre", "presupuesto", "telefono"], tocar = ["ciudad", "duracion", "factura", "formato", "sonido"];
    for (const [quien, suyos] of Object.entries({ festival: [...tocar, "aforo", "hospedaje"], casino: [...tocar, "aforo", "espacio", "hospedaje"], bar: [...tocar, "trato"], marca: [...tocar, "uso"], gobierno: [...tocar, "aforo", "hospedaje"], disquera: ["cancion", "interes", "uso"] })) {
      ok(await seVen(quien) === [...comunes, ...suyos].sort().join(), `${quien}: pregunta solo lo suyo`);
    }
    ok(await p.isVisible("#discos-lista") && !await p.isVisible("#donde-lista") && await p.locator("#discos-lista img").count() === 4, "una disquera ve sus discos y no la lista de lugares");
    await mandar(); ok(await mal() === 4 && !await p.isVisible("#p-cuando-f") && await enFoco() === "p-interes", "a una disquera no le pide ciudad ni fecha");
    await opcion(p, "para", "bar"); ok(await mal() === 0 && await p.isVisible("#donde-lista"), "al cambiar de púa se quitan los avisos");
    await p.fill("#p-empresa", "Bar Uno"); await p.fill("#p-ciudad", "Mérida, México"); await p.fill("#p-cuando", "Viernes de marzo"); await p.fill("#p-nombre", "Ana Ruiz, programación"); await p.fill("#p-correo", "ana@example.com");
    await p.selectOption("#p-formato", { index: 2 }); await p.selectOption("#p-sonido", { index: 1 }); await p.check("#p-factura");
    await mandar(); await p.waitForSelector("#p-correo-f:not([hidden])"); ok(await mal() === 1, "si el servidor no acepta un dato, lo señala en su lugar");
    respuesta = null; await p.fill("#p-correo", "ana@ejemplo.com"); await mandar(); await p.waitForSelector("#p-falla:not([hidden])");
    ok(await p.inputValue("#p-empresa") === "Bar Uno", "sin conexión lo dice y no borra nada");
    respuesta = { status: 200, json: { ok: true } }; await mandar(); await p.waitForSelector("#p-listo:not([hidden])");
    const e = enviadas.at(-1);
    ok(e.para === "bar" && e.empresa === "Bar Uno" && e.datos.sonido === "Lo ponen ellos" && e.datos.factura === true && e.sitio === "" && /^[0-9a-f]{32}$/.test(e.clave) && enviadas.every((x) => x.clave === e.clave), "manda lo escrito, y reintentar no la duplica");
    ok(await p.evaluate(() => document.activeElement.tagName) === "H2", "confirma que llegó");
    await p.click("#p-otra"); ok(await p.isVisible("#propuesta-forma") && await p.inputValue("#p-empresa") === "" && await p.inputValue("#p-correo") === "ana@ejemplo.com", "se puede mandar otra sin volver a escribir los datos de contacto");
    ok(!p.errores.filter((x) => !/422|ERR_FAILED/.test(x)).length, `sin errores ${p.errores.join(" | ")}`); await cerrar(p);
    const k = await nueva();
    await k.route(/youtube-nocookie\.com/, (r) => r.fulfill({ body: "<p>video</p>", contentType: "text/html" }));
    await k.ir("/contrataciones/?idioma=en");
    for (const l of ["en", "nl", "fr", "es"]) {
      await idioma(k, l);
      for (const width of [320, 390, 768, 1024, 1440, 2560]) { await k.setViewportSize({ width, height: 900 }); ok(await k.evaluate(() => [...document.querySelectorAll("main [data-t]")].every((e) => e.textContent.trim()) && document.documentElement.scrollWidth <= innerWidth), `en ${l} a ${width}: todos los textos y nada se sale`); }
    }
    await k.setViewportSize({ width: 1440, height: 900 });
    await k.click("#ver"); await k.waitForSelector("#video[open] iframe"); await k.click("#video-cerrar"); await k.waitForTimeout(200);
    ok(!(await k.locator("#video iframe").count()), "el video se abre y se cierra");
    // En cada idioma, el título más largo cabe en la pantalla y no queda debajo de la foto.
    const encima = [];
    for (const l of ["en", "nl", "fr", "es"]) { await idioma(k, l); for (const [width, height] of [[390, 844], [1024, 768], [1366, 640], [1440, 900]]) { await k.setViewportSize({ width, height }); for (const q of ["festival", "disquera", "marca"]) { await opcion(k, "para", q); await k.evaluate(() => { scrollTo(0, 0); return Promise.all(document.querySelector(".donar").getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))); }); const mal = await k.evaluate(() => { const caja = (e) => document.querySelector(e).getBoundingClientRect(), t = caja("#frase"), v = caja("#palabra > span"), f = caja("#sol"), b = caja("#proponer"); return [(v.right > innerWidth || t.left < 0) && `título ${Math.round(v.left)}-${Math.round(v.right)}`, f.top < v.bottom - v.height * .3 && f.left < v.right && `foto ${Math.round(f.top)} sobre ${Math.round(v.bottom)}`, b.bottom > innerHeight && `botón ${Math.round(b.bottom)}`].filter(Boolean).join(); }); if (mal) encima.push(`${l} ${width}×${height} ${q}, ${mal}`); } } }
    ok(!encima.length, `el título, la foto y el botón caben en la primera pantalla ${encima.join(" | ")}`);
    await cerrar(k);
  });
  grupo("Telón entre la portada y contrataciones", async (ok) => {
    const p = await nueva(), clases = () => p.evaluate(() => document.documentElement.className.match(/telon-\w+/)?.[0] || "");
    await p.ir("/");
    await p.click(".menu-negocio"); ok(await clases() === "telon-cierra", "al ir a contrataciones se cierra el telón");
    await p.waitForURL("**/contrataciones/"); await hasta(async () => !(await clases()));
    ok(!(await clases()) && await p.isVisible("#frase"), "y se abre en la página nueva");
    await p.goBack({ waitUntil: "load" }); await p.waitForTimeout(1200); ok(!(await clases()), "al volver con Atrás la página no se queda tapada");
    await cerrar(p);
    const q = await nueva({ reducedMotion: "reduce" }); await q.ir("/"); await q.click(".menu-negocio"); await q.waitForURL("**/contrataciones/");
    ok(!(await q.evaluate(() => /telon-/.test(document.documentElement.className))), "con movimiento reducido es un enlace normal"); await cerrar(q);
  });
  if (estado.reserva && !process.env.VD_SIN_PAGO && process.env.VD_RESERVA) grupo("Reserva real de prueba", async (ok) => {
    const p = await nueva({ locale: "fr-FR" });
    await p.ir("/");
    // Europa solo cobra en línea en temporada; en la costa se cobra siempre, aquí en euros.
    await p.locator("#contratar .zonas label").first().click();
    for (let i = 0; i < 4; i++) await p.click("#mes-despues");
    await p.locator(".calendario button:not([aria-disabled])").nth(9).click();
    ok(/MX/.test(await p.innerText("#trato-pesos")), "si paga en euros algo en México, ve también el total en pesos");
    await p.fill("#r-lugar", "Mazunte"); await p.fill("#r-nombre", "Prueba Automática"); await p.fill("#r-telefono", "+33 6 12 34 56 78"); await p.fill("#r-correo", "prueba@example.com"); await p.check("#r-acepto");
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
    ok((await p.getAttribute("form > .falla a", "href")).startsWith("/contacto/?motivo=2&c="), "si el pago no abre, ahí mismo dice dónde escribir");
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
      ok(dice.test(await v.innerText(".estado")) && !(await v.isVisible("form")) && await v.isVisible(".estado a[href^='/contacto/']"), `vencida, en ${idioma}: dice por qué, no cobra y ofrece escribir`);
    }
    await cerrar(v);
    // Quien ya pagó también puede escribir, y si se canceló a última hora puede pagar lo que debe.
    const y = await nueva({ viewport: { width: 390, height: 844 } }); let pagada;
    await y.route("**/api/cotizacion**", (r) => r.fulfill({ json: pagada }));
    for (const [estadoCot, factura, paga] of [["apartada", "/api/saldo?c=x", true], ["apartada", null, false], ["liquidada", null, false], ["cancelada", "/api/saldo?c=x", true], ["cancelada", null, false]]) {
      pagada = { ...base, estado: estadoCot, factura_url: factura, ...(estadoCot === "liquidada" && { saldo: 0 }) };
      await y.ir("/cotizacion/?c=x");
      ok(await y.isVisible('.estado a[href^="/contacto/"]') && await y.locator('.estado a[href="/api/saldo?c=x"]').count() === Number(paga), `${estadoCot}${factura ? " con saldo por pagar" : ""}: se puede escribir${paga ? " y pagar el saldo" : ""}`);
    }
    await cerrar(y);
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
    ok(await p.locator(".disco").count() === 10, "están los diez discos, con el más nuevo primero");
    await p.locator(".disco-boton").first().click(); await p.waitForSelector("#musica-falla:not([hidden])");
    ok((await p.locator("#musica-falla a").getAttribute("href")).includes("music.apple.com"), "el que no tiene enlace de Spotify ofrece el de Apple Music");
    await p.locator(".disco-boton").nth(1).click(); await p.waitForSelector('#musica-falla a[href*="spotify.com"]');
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
    ok(await s.isVisible("h1") && await s.isVisible(".pie-contacto a"), "sin JavaScript el sitio se lee y tiene contacto");
    await cerrar(s);
  });

  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => { while (tareas.length) await tareas.shift()(); }));
  await navegador.close();
  console.log("RESULTADO:", fallos.length ? `falló (${fallos.length})\n - ${fallos.join("\n - ")}` : "aprobado");
  process.exit(fallos.length ? 1 : 0);
})();
