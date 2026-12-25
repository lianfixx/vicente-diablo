/*
 * Vicente Diablo · panel. Cuatro apartados con dirección propia: #hoy, #contratos (y #contratos/nueva), #fechas y #ajustes.
 * Cada apartado se arma con bloques independientes: guardar uno no borra lo que se esté escribiendo en otro.
 * Los datos entran siempre como texto (textContent), nunca como HTML.
 */
(() => {
  "use strict";
  const $ = (s, en = document) => en.querySelector(s);
  const contenido = $("#contenido"), menu = $("#menu");
  const APARTADOS = { hoy: "Hoy", contratos: "Contratos", fechas: "Fechas", ajustes: "Ajustes" };
  const DIAS_AVISO = 21; // con cuántos días de anticipación se avisa que un saldo está por vencer
  let D = null;          // lo que respondió /api/panel/datos

  /* ---------- Utilidades ---------- */
  function h(tag, atributos = {}, ...hijos) {
    const n = document.createElement(tag);
    let valor;
    for (const [k, v] of Object.entries(atributos)) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "value") valor = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...hijos.flat(Infinity).filter((x) => x != null && x !== false && x !== ""));
    if (valor !== undefined) n.value = valor;
    return n;
  }
  const decir = (texto) => { const v = $("#voz"); v.textContent = ""; setTimeout(() => { v.textContent = texto; }, 60); };

  const LOCAL = { es: "es-MX", en: "en-GB", nl: "nl-NL", fr: "fr-FR" };
  const cifra = (centavos, idioma = "es") => new Intl.NumberFormat(LOCAL[idioma], { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centavos / 100);
  function dinero(centavos, moneda, idioma = "es") {
    const n = cifra(centavos, idioma);
    if (moneda === "usd") return `US$${n}`;
    if (moneda === "eur") return idioma === "fr" ? `${n} €` : `€${n}`;
    return `$${n}\u00a0MXN`;
  }
  /* «1,200.50» → 120050; null si no se entiende como cantidad. */
  function centavos(texto) {
    const s = String(texto).replace(/[\s$€]/g, "");
    if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return null;
    return Math.round(Number(s.replace(/,/g, "")) * 100);
  }
  /* Tipo de cambio en centavos: «18.45», «18,45» y «18.4523» son 1845. Nunca llega a miles, así que la coma es decimal. */
  function tipoDeCambio(texto) {
    const s = String(texto).replace(/[\s$]/g, "").replace(",", ".");
    return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) : null;
  }
  const dia = (f) => new Date(`${f}T12:00:00Z`);
  const iso = (d) => d.toISOString().slice(0, 10);
  const masDias = (f, n) => { const d = dia(f); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const faltan = (f) => Math.round((dia(f) - dia(D.hoy)) / 864e5);
  const conFormato = (f, opciones, idioma = "es") => (/^\d{4}-\d\d-\d\d$/.test(f || "") ? new Intl.DateTimeFormat(LOCAL[idioma], { ...opciones, timeZone: "UTC" }).format(dia(f)) : f || "");
  const fechaLarga = (f, idioma) => { const t = conFormato(f, { day: "numeric", month: "long", year: "numeric" }, idioma); return idioma === "fr" ? t.replace(/^1 /, "1er ") : t; };
  const fechaCorta = (f) => conFormato(f, { weekday: "long", day: "numeric", month: "long", ...(D && f.slice(0, 4) !== D.hoy.slice(0, 4) && { year: "numeric" }) }).replace(",", "");
  const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const diaMexico = (momento) => { const d = new Date(momento); return isNaN(d) ? "" : new Date(d - 216e5).toISOString().slice(0, 10); };
  function cuando(momento) {
    const f = diaMexico(momento);
    if (!f) return "";
    const n = faltan(f);
    return n === 0 ? "hoy" : n === -1 ? "ayer" : conFormato(f, { day: "numeric", month: "long", ...(f.slice(0, 4) !== D.hoy.slice(0, 4) && { year: "numeric" }) });
  }
  const elDia = (momento) => { const c = cuando(momento); return /^(hoy|ayer|)$/.test(c) ? c : `el ${c}`; };
  const enLista = (partes) => new Intl.ListFormat("es", { type: "conjunction" }).format(partes);
  const enlaceSeguro = (u) => (/^https:\/\//.test(u || "") ? u : "");
  const completo = (u) => { try { return new URL(u, location.origin).href; } catch { return ""; } };
  /*
   * Número como lo pide wa.me: clave de país y dígitos. A los de 10 dígitos se les pone la de México.
   * Si trae «+» o «00», la clave ya viene. Vacío si no parece un número completo: mejor elegir el contacto que escribirle a otra persona.
   */
  function numeroWhatsapp(telefono) {
    const s = String(telefono || "").replace(/\(0\)/g, ""), n = s.replace(/\D/g, "");
    if (s.includes("+") || n.startsWith("00")) return n.replace(/^0+/, "");
    if (n.startsWith("0") || n.length < 10) return "";
    return n.length === 10 ? `52${n}` : n;
  }
  /* En Estados Unidos y Canadá también son 10 dígitos: si el cliente no escribe en español o no paga en pesos, la clave de México puede no ser la suya. */
  const claveDudosa = (c) => (c.idioma !== "es" || c.moneda !== "mxn") && numeroWhatsapp(c.telefono) === `52${c.telefono.replace(/\D/g, "")}`;
  const whatsapp = (texto, telefono) => `https://wa.me/${numeroWhatsapp(telefono)}?text=${encodeURIComponent(texto)}`;
  const afuera = { target: "_blank", rel: "noopener noreferrer" };
  const enStripe = (ruta) => `https://dashboard.stripe.com/${D.modo === "prueba" ? "test/" : ""}${ruta}`;

  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch {
      const area = h("textarea", { class: "oculto", readonly: true, value: texto });
      document.body.append(area); area.select();
      let bien = false;
      try { bien = document.execCommand("copy"); } catch { /* se queda en falso */ }
      area.remove();
      return bien;
    }
  }
  function botonCopiar(etiqueta, texto, clase = "boton-claro") {
    return h("button", { type: "button", class: clase, async onclick(e) {
      const b = e.currentTarget, bien = await copiar(typeof texto === "function" ? texto() : texto);
      const dicho = bien ? "Copiado" : "No se pudo copiar";
      b.textContent = dicho; decir(dicho);
      setTimeout(() => { b.textContent = etiqueta; }, 2200);
    } }, etiqueta);
  }

  /* ---------- Servidor ---------- */
  class Falla extends Error { constructor(codigo, datos = {}) { super(codigo); this.codigo = codigo; this.datos = datos; } }
  let enCurso = 0, escrituras = 0, leido = 0; // cambios mandándose, cambios mandados y cuándo se leyeron los datos
  async function api(metodo, ruta, cuerpo) {
    let r;
    const sinRed = navigator.onLine === false; // sin conexión desde antes: seguro que no salió
    if (metodo !== "GET") enCurso++;
    try {
      r = await fetch(`/api/panel/${ruta}`, { method: metodo, credentials: "same-origin", headers: cuerpo ? { "Content-Type": "application/json" } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    } catch {
      if (metodo === "GET" || sinRed) throw new Falla("red");
      leido = 0; // al cambiar de apartado se vuelve a leer
      throw new Falla("corte");
    } finally { if (metodo !== "GET") { enCurso--; escrituras++; } }
    const datos = await r.json().catch(() => ({}));
    if (r.ok) return datos;
    if (r.status === 401 && ruta !== "entrar") { if (D) { D = null; entrada("Tu acceso en este dispositivo terminó."); } throw new Falla("sesion"); }
    throw new Falla(datos.error || `http${r.status}`, datos);
  }
  const FALLAS = {
    red: "No hay conexión. No se guardó nada; intenta de nuevo.",
    corte: "Se cortó la conexión y no se sabe si se guardó. Revisa cómo quedó antes de repetirlo.",
    releer: "El cambio se guardó, pero la pantalla no se actualizó. Recarga la página para verlo.",
    datos: "Algo no está bien escrito. Revisa los campos e intenta de nuevo.",
    fecha_ocupada: "Esa fecha ya está apartada o bloqueada.",
    ritmo: "Hubo muchos intentos seguidos. Espera unos minutos.",
    estado: "Eso cambió mientras lo veías. Recarga la página y revisa cómo quedó.",
    stripe: "Stripe no respondió y el cambio no se hizo. Intenta de nuevo en un momento.",
    ultimo: "Es el único dispositivo con acceso. Antes de salir, dale acceso a otro.",
  };
  const explicar = (e) => (e.datos?.campos?.includes?.("tarifas") ? "No se guardó: hay un precio, unas horas o un cambio que no se puede usar. Revísalos e intenta de nuevo." : FALLAS[e.codigo]) || "No se guardó. Espera un momento e intenta de nuevo.";
  const traerDatos = async () => { D = await api("GET", "datos"); leido = Date.now(); };
  /* Después de guardar: si lo que falla es la lectura, el cambio ya quedó y no hay que repetirlo. */
  const releer = () => traerDatos().catch((e) => { if (e.codigo === "sesion") throw e; leido = 0; throw new Falla("releer"); }); // leido = 0: al cambiar de apartado se vuelve a leer

  /* Botón ocupado mientras trabaja; un segundo toque no repite la acción. */
  async function trabajando(boton, tarea) {
    if (!boton) return tarea();
    if (boton.getAttribute("aria-busy")) return;
    boton.setAttribute("aria-busy", "true");
    try { return await tarea(); } finally { boton.removeAttribute("aria-busy"); }
  }

  /* ---------- Bloques ---------- */
  const armar = {};      // id → función que devuelve el contenido del bloque
  const resultados = {}; // id → { texto, mal, extra }
  const ARRIBA = ["atencion", "lista", "propinas"]; // listas largas: el resultado va antes, donde se alcanza a ver
  const cajaResultado = (id) => { const r = resultados[id]; return r && h("div", { class: `resultado${r.mal ? " mal" : ""}`, tabindex: "-1" }, h("p", {}, r.texto), r.extra && r.extra()); };
  function bloque(id, titulo) {
    const arriba = ARRIBA.includes(id), propio = id === "calendario"; // el calendario lo pone justo debajo de los días
    return h("section", { class: `bloque b-${id}`, id: `b-${id}`, "aria-labelledby": titulo ? `t-${id}` : null, "aria-label": titulo ? null : APARTADOS[id] },
      titulo && h("h2", { id: `t-${id}` }, titulo),
      h("div", { class: "cuerpo" }, arriba && cajaResultado(id), armar[id](), !arriba && !propio && cajaResultado(id)));
  }
  function repintar(id, titulo = $(`#t-${id}`)?.textContent) {
    const viejo = $(`#b-${id}`);
    if (!viejo) return;
    const activo = viejo.contains(document.activeElement) ? document.activeElement : null, marca = activo?.dataset.foco;
    const nuevo = bloque(id, titulo);
    viejo.replaceWith(nuevo);
    if (activo) (marca && nuevo.querySelector(`[data-foco="${CSS.escape(marca)}"]`) || $(".resultado", nuevo) || nuevo).focus?.({ preventScroll: true });
    const res = $(".resultado", nuevo);
    if (res) res.scrollIntoView({ block: "nearest" });
  }
  function resultado(id, texto, { mal = false, extra } = {}) { resultados[id] = { texto, mal, extra }; repintar(id); decir(texto); }
  /* Cuando deja de ser cierto: si no, quedarían a la vista dos mensajes que se contradicen. */
  function quitarResultado(id) { delete resultados[id]; $(`#b-${id} .resultado`)?.remove(); }
  /* Ejecuta, vuelve a leer los datos y deja la confirmación (o la falla) escrita en el bloque. */
  async function guardar(id, boton, tarea, dicho) {
    await trabajando(boton, async () => {
      try {
        const r = await tarea();
        await releer();
        const d = typeof dicho === "function" ? dicho(r) : { texto: dicho };
        resultado(id, d.texto, d);
      } catch (e) { if (e.codigo !== "sesion") resultadoSinBorrar(id, explicar(e)); }
    });
  }
  /* Una falla no vuelve a dibujar el bloque: lo escrito se queda como estaba. */
  function resultadoSinBorrar(id, texto) {
    const cuerpo = $(`#b-${id} .cuerpo`);
    if (!cuerpo) return decir(texto);
    $(".resultado", cuerpo)?.remove();
    const caja = h("div", { class: "resultado mal", tabindex: "-1" }, h("p", {}, texto));
    if (ARRIBA.includes(id)) cuerpo.prepend(caja); else cuerpo.append(caja);
    caja.scrollIntoView({ block: "nearest" });
    decir(texto);
  }

  function campo({ id, etiqueta, ayuda, clase = "", ...resto }, control) {
    const { opciones, ...atributos } = resto;
    const datos = { id, name: id, "aria-describedby": ayuda ? `${id}-ayuda ${id}-falla` : `${id}-falla`, ...atributos };
    const c = control || (opciones ? h("select", datos, opciones.map(([v, texto]) => h("option", { value: v }, texto))) : h(atributos.rows ? "textarea" : "input", datos));
    if (opciones && atributos.value != null) c.value = atributos.value;
    c.addEventListener("input", () => faltaEn(c, ""));
    return h("div", { class: `campo ${clase}` }, h("label", { for: id }, etiqueta), c, ayuda && h("p", { class: "ayuda", id: `${id}-ayuda` }, ayuda), h("p", { class: "falla", id: `${id}-falla`, hidden: true }));
  }
  function faltaEn(control, texto) {
    const nota = document.getElementById(`${control.id}-falla`);
    if (nota) { nota.textContent = texto; nota.hidden = !texto; }
    if (texto) control.setAttribute("aria-invalid", "true"); else control.removeAttribute("aria-invalid");
  }
  /* reglas: [[control, texto o ""]]; enfoca el primero que falle y devuelve si todo está bien. */
  function revisar(reglas) {
    let primero = null;
    for (const [c, texto] of reglas) { faltaEn(c, texto || ""); if (texto && !primero) primero = c; }
    primero?.focus();
    return !primero;
  }

  function confirmar(titulo, texto, si) {
    const d = $("#confirmar"), volver = document.activeElement;
    $("#confirmar-titulo").textContent = titulo; $("#confirmar-texto").textContent = texto; $("#confirmar-si").textContent = si;
    return new Promise((listo) => {
      let r = false;
      $("#confirmar-si").onclick = () => { r = true; d.close(); };
      $("#confirmar-no").onclick = () => d.close();
      d.onclose = () => { volver?.focus?.(); listo(r); };
      d.showModal();
      $("#confirmar-no").focus();
    });
  }

  /* ---------- Contratos: estado en palabras y mensajes ---------- */
  const doble = (c) => c.id.startsWith("doble-"); // segundo pago de una misma cotización: el servidor lo anota aparte
  const pagoEnStripe = (c) => enStripe(c.pago ? `payments/${encodeURIComponent(c.pago)}` : "payments");
  const facturaEnStripe = (c) => enStripe(`invoices/${encodeURIComponent(c.factura)}`);
  const saldoDe = (c) => c.saldo ?? c.total - c.anticipo;
  const motivoDe = (f) => D.bloqueos.find((b) => b.fecha === f);
  const vendida = (f) => D.cotizaciones.find((c) => c.fecha === f && /apartada|liquidada/.test(c.estado));
  const tocaEn = (f) => D.conciertos.find((c) => c.fecha === f);
  // Igual que el servidor: una presentación anunciada solo estorba a las reservas del sitio; en las del panel ya se decidió hacer las dos.
  const ocupadaPorOtro = (c) => c.estado === "pendiente" && !!(motivoDe(c.fecha) || vendida(c.fecha) || (c.origen === "sitio" && tocaEn(c.fecha)));
  const porPagar = (c) => c.estado === "pendiente" && c.fecha >= D.hoy && !ocupadaPorOtro(c);
  const vigente = (c) => c.estado === "pendiente" && c.fecha >= D.hoy && !c.caducada; // su enlace todavía sirve para pagar
  const delSitio = (c) => c.origen === "sitio" && c.estado === "pendiente"; // la persona llenó la reserva en el sitio y no terminó de pagar
  /* Igual que el servidor: los datos de alguien se borran cuando su contrato ya no hace falta para nada. */
  const BORRADOS = "Datos borrados";
  const seOlvida = (c) => c.nombre !== BORRADOS && ((c.estado === "cancelada" && (!c.pago || doble(c) || c.fecha < D.hoy)) || (c.estado === "liquidada" && c.fecha < D.hoy));
  const digitos = (t) => String(t || "").replace(/\D/g, "").slice(-10); // sin la clave de país: a veces la escriben y a veces no
  /* Reservó dos veces en el sitio y pagó una: quien ocupa la fecha es la misma persona. Devuelve la que pagó. */
  function suOtraReserva(c) {
    const v = delSitio(c) && vendida(c.fecha);
    return v && ((c.correo && c.correo === v.correo) || (digitos(c.telefono) && digitos(c.telefono) === digitos(v.telefono))) ? v : null;
  }
  /* La factura del saldo sale sola al pagarse el anticipo; si a los 10 minutos no ha salido, hay que mandarla. */
  const sinFactura = (c) => c.estado === "apartada" && saldoDe(c) > 0 && !c.factura_url && Date.now() - Date.parse(c.anticipo_pagado) > 6e5;
  function estadoDe(c) {
    if (c.estado === "cancelada") return [doble(c) ? "Pago de más, ya cerrado" : "Cancelada", "apagado"];
    if (c.estado === "conflicto") return [doble(c) ? "Pagó dos veces" : "Pagó, pero la fecha no quedó apartada", "mal"];
    if (c.estado === "liquidada" || (c.estado === "apartada" && saldoDe(c) <= 0)) return ["Pagado completo", "bien"];
    if (c.estado === "apartada") {
      if (c.factura_vence && c.factura_vence < D.hoy) return ["Fecha apartada, saldo vencido", "mal"];
      return ["Fecha apartada, saldo por pagar", "camisa"];
    }
    if (c.fecha < D.hoy) return ["La fecha pasó sin que pagara", "apagado"];
    if (suOtraReserva(c)) return ["Ya apartó esta fecha con otra reserva", "apagado"];
    if (ocupadaPorOtro(c)) return ["Esa fecha ya no está libre", "apagado"];
    return c.vale && c.caducada ? [`Venció el ${fechaCorta(c.vale)} sin que pagara`, "apagado"] : ["Falta que pague el anticipo", ""];
  }
  const MENSAJES = {
    es: { nueva: "Hola, {nombre}. Esta es la cotización de Vicente Diablo para el {fecha}. Ahí ves el detalle y puedes apartar la fecha: {url}",
      recordar: "Hola, {nombre}. Tu fecha con Vicente Diablo, el {fecha}, se aparta con el anticipo de {monto}. Puedes pagarlo aquí: {url}",
      saldo: "Hola, {nombre}. El saldo de {monto} de la presentación de Vicente Diablo vence el {vence}. Puedes pagarlo aquí: {url}",
      saldoVencido: "Hola, {nombre}. El saldo de {monto} de la presentación de Vicente Diablo venció el {vence}. Puedes pagarlo aquí: {url}",
      sitio: "Hola, {nombre}. Gracias por querer a Vicente Diablo en tu evento del {fecha}. La fecha se aparta con el anticipo de {monto}. Si tienes alguna duda, escríbenos por aquí. Puedes terminar tu reserva en este enlace: {url}",
      caducada: "Hola, {nombre}. Gracias por querer a Vicente Diablo en tu evento del {fecha}. Tu reserva quedó sin pagar y su enlace ya no sirve. ¿Quieres que te mandemos una cotización nueva?",
      vencida: "Hola, {nombre}. La cotización de Vicente Diablo para el {fecha} ya venció. ¿Quieres que te mandemos una nueva?",
      pagada: "Hola, {nombre}. Tu pago llegó y Vicente Diablo ya tiene apartado el {fecha} para ti. Si quieres contarnos algo más del evento, escríbenos por aquí.",
      cambio: "Hola, {nombre}. La presentación de Vicente Diablo quedó para el {fecha}{hora}, en {lugar}. Lo que ya pagaste se conserva. Aquí ves el detalle: {url}",
      otraFecha: "Hola, {nombre}. Gracias por querer a Vicente Diablo en tu evento del {fecha}. Esa fecha ya no está disponible. ¿Quieres que busquemos otra?" },
    en: { nueva: "Hello, {nombre}. This is the Vicente Diablo quote for {fecha}. You can see the details and hold the date here: {url}",
      recordar: "Hello, {nombre}. Your date with Vicente Diablo, {fecha}, is held once the {monto} deposit is paid. You can pay it here: {url}",
      saldo: "Hello, {nombre}. The {monto} balance for Vicente Diablo’s performance is due by {vence}. You can pay it here: {url}",
      saldoVencido: "Hello, {nombre}. The {monto} balance for Vicente Diablo’s performance was due on {vence}. You can pay it here: {url}",
      sitio: "Hello, {nombre}. Thank you for wanting Vicente Diablo at your event on {fecha}. The date is held once the {monto} deposit is paid. If you have any questions, just write here. You can finish your booking at this link: {url}",
      caducada: "Hello, {nombre}. Thank you for wanting Vicente Diablo at your event on {fecha}. Your booking wasn’t paid and its link no longer works. Would you like us to send you a new quote?",
      vencida: "Hello, {nombre}. The Vicente Diablo quote for {fecha} has expired. Would you like us to send you a new one?",
      pagada: "Hello, {nombre}. Your payment arrived and Vicente Diablo is holding {fecha} for you. If there’s anything else we should know about the event, just write here.",
      cambio: "Hello, {nombre}. Vicente Diablo’s performance is now set for {fecha}{hora}, {lugar}. What you’ve already paid still counts. You can see the details here: {url}",
      otraFecha: "Hello, {nombre}. Thank you for wanting Vicente Diablo at your event on {fecha}. That date is no longer available. Would you like us to look for another one?" },
    nl: { nueva: "Hallo {nombre}. Dit is de offerte van Vicente Diablo voor {fecha}. Hier zie je de details en kun je de datum vastleggen: {url}",
      recordar: "Hallo {nombre}. Je datum met Vicente Diablo, {fecha}, ligt vast zodra de aanbetaling van {monto} binnen is. Je betaalt hier: {url}",
      saldo: "Hallo {nombre}. Het restbedrag van {monto} voor het optreden van Vicente Diablo betaal je uiterlijk {vence}. Dat kan hier: {url}",
      saldoVencido: "Hallo {nombre}. Het restbedrag van {monto} voor het optreden van Vicente Diablo had op {vence} betaald moeten zijn. Betalen kan hier: {url}",
      sitio: "Hallo {nombre}. Leuk dat je Vicente Diablo op {fecha} wilt laten spelen. De datum ligt vast zodra de aanbetaling van {monto} binnen is. Heb je een vraag, stel die gerust hier. Je rondt je boeking af via deze link: {url}",
      caducada: "Hallo {nombre}. Leuk dat je Vicente Diablo op {fecha} wilt laten spelen. Je boeking is niet betaald en de link werkt niet meer. Zullen we je een nieuwe offerte sturen?",
      vencida: "Hallo {nombre}. De offerte van Vicente Diablo voor {fecha} is verlopen. Zullen we je een nieuwe sturen?",
      pagada: "Hallo {nombre}. Je betaling is binnen en Vicente Diablo houdt {fecha} voor je vrij. Wil je nog iets over het evenement vertellen, stuur dan gerust een bericht.",
      cambio: "Hallo {nombre}. Het optreden van Vicente Diablo staat nu op {fecha}{hora}, {lugar}. Wat je al hebt betaald, blijft staan. Hier zie je de details: {url}",
      otraFecha: "Hallo {nombre}. Leuk dat je Vicente Diablo op {fecha} wilt laten spelen. Die datum is niet meer vrij. Zullen we samen een andere zoeken?" },
    fr: { nueva: "Bonjour {nombre}. Voici le devis de Vicente Diablo pour le {fecha}. Tu y trouves le détail et tu peux réserver la date : {url}",
      recordar: "Bonjour {nombre}. Ta date avec Vicente Diablo, le {fecha}, est réservée dès que l’acompte de {monto} est payé. Tu peux le payer ici : {url}",
      saldo: "Bonjour {nombre}. Le solde de {monto} pour le concert de Vicente Diablo est à payer au plus tard le {vence}. Tu peux le payer ici : {url}",
      saldoVencido: "Bonjour {nombre}. Le solde de {monto} pour le concert de Vicente Diablo était à payer au plus tard le {vence}. Tu peux le payer ici : {url}",
      sitio: "Bonjour {nombre}. Merci de vouloir Vicente Diablo à ton événement du {fecha}. La date est réservée dès que l’acompte de {monto} est payé. Si tu as une question, écris-nous ici. Tu peux terminer ta réservation avec ce lien : {url}",
      caducada: "Bonjour {nombre}. Merci de vouloir Vicente Diablo à ton événement du {fecha}. Ta réservation n’a pas été payée et son lien ne fonctionne plus. Veux-tu que nous t’envoyions un nouveau devis ?",
      vencida: "Bonjour {nombre}. Le devis de Vicente Diablo pour le {fecha} a expiré. Veux-tu que nous t’en envoyions un nouveau ?",
      pagada: "Bonjour {nombre}. Ton paiement est arrivé et Vicente Diablo te réserve le {fecha}. Si tu veux nous en dire plus sur l’événement, écris-nous ici.",
      cambio: "Bonjour {nombre}. Le concert de Vicente Diablo est maintenant prévu le {fecha}{hora}, {lugar}. Ce que tu as déjà payé reste valable. Tu trouves le détail ici : {url}",
      otraFecha: "Bonjour {nombre}. Merci de vouloir Vicente Diablo à ton événement du {fecha}. Cette date n’est plus disponible. Veux-tu que nous en cherchions une autre ?" },
  };
  const A_LAS = { es: " a las ", en: " at ", nl: " om ", fr: " à " };
  function mensaje(c, tipo) {
    const i = MENSAJES[c.idioma] ? c.idioma : "es";
    const saldo = tipo === "saldo", vencido = saldo && c.factura_vence < D.hoy;
    // El saldo va con la dirección del sitio: la de la factura en Stripe caduca.
    const v = { nombre: c.nombre, lugar: c.lugar, fecha: fechaLarga(c.fecha, i), hora: c.hora ? A_LAS[i] + c.hora : "", vence: fechaLarga(c.factura_vence, i), monto: dinero(saldo ? saldoDe(c) : c.anticipo, c.moneda, i), url: completo(saldo ? `/api/saldo?c=${encodeURIComponent(c.id)}` : c.url) };
    return MENSAJES[i][vencido ? "saldoVencido" : tipo].replace(/\{(\w+)\}/g, (_, k) => v[k]);
  }
  /* Lo que toca decirle a quien no ha pagado; a un enlace que ya no sirve no se le manda. */
  const pendienteDe = (c) => (c.caducada ? (delSitio(c) ? "caducada" : "vencida") : delSitio(c) ? "sitio" : "recordar");
  /* Abre la conversación con el cliente si dejó su teléfono; si no, WhatsApp pide elegir el contacto. */
  const escribirle = (c, tipo) => ({ href: whatsapp(mensaje(c, tipo), c.telefono), ...afuera });
  const avisoClave = (c) => (claveDudosa(c) ? " Su teléfono no trae la clave de país y aquí se le puso la de México: revísalo antes de escribirle." : "");

  /* ---------- Hoy ---------- */
  const cobrosApagados = () => D.modo === "real" && !D.cobros;
  const nadiePaga = () => cobrosApagados() || D.modo === "sin_llave";
  const sinCobro = () => nadiePaga() && h("p", { class: "nota" }, "Los cobros están apagados. Tu cliente verá el detalle, pero todavía no podrá pagar. ", h("a", { href: "#ajustes/cobros" }, "Ir a Cobros en línea"));
  async function mandarFactura(c, id, boton) {
    await trabajando(boton, async () => {
      try {
        const salio = await api("POST", "factura", { id: c.id }).catch((e) => { if (e.codigo !== "estado") throw e; });
        await releer();
        resultado(id, salio ? `Se mandó la factura del saldo a ${c.nombre}. Le llega por correo.` : `Ya no hacía falta mandarla: el contrato de ${c.nombre} cambió.`);
      } catch (e) {
        if (e.codigo === "sesion") return;
        if (e.codigo !== "stripe") return resultadoSinBorrar(id, explicar(e));
        const detalle = typeof e.datos.detalle === "string" ? e.datos.detalle : "";
        resultado(id, "La factura no salió. Intenta de nuevo; si sigue igual, revisa lo que respondió Stripe.", { mal: true, extra: detalle && (() => h("details", {}, h("summary", {}, "Ver la respuesta de Stripe"), h("p", { class: "nota", lang: "en" }, detalle))) });
      }
    });
  }
  const botonFactura = (c, id) => h("button", { type: "button", class: "boton", "data-foco": `f-${c.id}`, onclick: (e) => mandarFactura(c, id, e.currentTarget) }, "Mandar la factura");
  const botonResuelto = (c, id) => h("button", { type: "button", class: "enlace", "data-foco": `x-${c.id}`, onclick: (e) => cancelar(c, id, e.currentTarget) }, doble(c) ? "Ya lo devolví" : "Ya lo resolví");
  async function cambiarCobros(activo, id, boton) {
    await trabajando(boton, async () => {
      try {
        await api("POST", "cobros", { activo });
        await releer();
        $("#precios-como")?.replaceChildren(comoVanPrecios()); quitarResultado("tarifas");
        resultado(id, activo ? "Cobros encendidos. Ya se puede dejar propina y pagar anticipos." : "Cobros apagados. El sitio manda a WhatsApp a quien quiera contratar o dejar propina.");
      } catch (e) {
        if (e.codigo === "sesion") return;
        if (e.codigo !== "stripe") return resultado(id, explicar(e), { mal: true });
        const detalle = typeof e.datos.detalle === "string" ? e.datos.detalle : "";
        // Lo que falta en el servidor lo dice en español; lo que rechaza Stripe viene en inglés.
        if (/^Falta /.test(detalle)) return resultado(id, `Los cobros siguen apagados. ${detalle} Se agrega en Cloudflare, en las variables del proyecto.`, { mal: true });
        resultado(id, `Los cobros siguen apagados: ${e.datos.inactiva ? "tu cuenta de Stripe todavía no puede cobrar" : "Stripe rechazó la prueba. Lo más común es que falten datos de la cuenta"}. Entra a Stripe, completa lo que te pida (negocio, identificación, banco) y vuelve a encenderlos aquí.`, { mal: true, extra: () => [
          h("p", {}, h("a", { class: "boton", href: "https://dashboard.stripe.com/account/onboarding", ...afuera }, "Completar la cuenta en Stripe")),
          detalle && h("details", {}, h("summary", {}, "Ver la respuesta de Stripe"), h("p", { class: "nota", lang: "en" }, detalle)),
        ] });
      }
    });
  }

  const corrigio = (q) => Boolean(q?.terminado) && q.actualizado > q.terminado; // cambió algo después de enviarlo

  armar.atencion = () => {
    const filas = [];
    const pon = (titulo, texto, ...acciones) => filas.push(h("li", {}, h("div", {}, h("p", {}, h("strong", {}, titulo)), h("p", {}, texto)), acciones.length > 0 && h("div", { class: "acciones" }, acciones)));
    const irA = (texto, hash) => h("a", { class: "enlace", href: hash }, texto);
    if (D.modo === "sin_llave") pon("El sitio no está conectado a Stripe.", "Mientras tanto no puede cobrar. Falta poner la llave de Stripe en Cloudflare.");
    if (cobrosApagados()) pon("Los cobros están apagados.", "Nadie puede dejar propina ni pagar un anticipo en línea.", h("button", { type: "button", class: "boton", "data-foco": "cobros", onclick: (e) => cambiarCobros(true, "atencion", e.currentTarget) }, "Encender cobros"));
    if (D.pausada) pon("Stripe pausó tu cuenta.", "Nadie puede pagar en el sitio por ahora. Entra a Stripe para ver qué te pide. Si va a tardar, apaga los cobros y la gente podrá escribir por WhatsApp.",
      h("a", { class: "enlace", href: "https://dashboard.stripe.com/account/onboarding", ...afuera }, "Abrir Stripe"), h("button", { type: "button", class: "enlace", "data-foco": "cobros", onclick: (e) => cambiarCobros(false, "atencion", e.currentTarget) }, "Apagar cobros"));
    const porFecha = [...D.cotizaciones].sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const c of porFecha.filter((x) => x.estado === "conflicto")) pon(doble(c) ? `${c.nombre} pagó dos veces.` : `${c.nombre} pagó y su fecha no quedó apartada.`,
      doble(c) ? `Son ${dinero(c.anticipo, c.moneda)} de más por el ${fechaCorta(c.fecha)}. Devuélvelos en Stripe.` : `Es el ${fechaCorta(c.fecha)}. Ponte de acuerdo en otra fecha y pónsela en su contrato, o devuélvele su dinero en Stripe.`,
      irA("Ver contrato", `#contratos/${c.id}`), h("a", { class: "enlace", href: pagoEnStripe(c), ...afuera }, "Abrir el pago en Stripe"), botonResuelto(c, "atencion"));
    for (const c of porFecha.filter(sinFactura)) pon(`La factura de ${c.nombre} no ha salido.`, `Pagó el anticipo, pero no le ha llegado la factura del saldo, de ${dinero(saldoDe(c), c.moneda)}.`, botonFactura(c, "atencion"));
    for (const c of porFecha.filter((x) => x.estado === "apartada" && saldoDe(x) > 0 && x.factura_url && x.factura_vence && faltan(x.factura_vence) <= DIAS_AVISO)) {
      const n = faltan(c.factura_vence), monto = dinero(saldoDe(c), c.moneda);
      pon(n < 0 ? `El saldo de ${c.nombre} ya venció.` : `El saldo de ${c.nombre} vence ${n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`}.`, `${monto}, con límite el ${fechaCorta(c.factura_vence)}. Toca el ${fechaCorta(c.fecha)}.${avisoClave(c)}`,
        h("a", { class: "enlace", ...escribirle(c, "saldo") }, "Recordar por WhatsApp"),
        c.factura && h("a", { class: "enlace", href: facturaEnStripe(c), ...afuera }, "Ya me pagó de otra forma"));
    }
    // Pagó en el sitio y quizá nadie ha hablado con esa persona: se queda aquí una semana.
    const hace = (momento) => -faltan(diaMexico(momento));
    for (const c of porFecha.filter((x) => x.origen === "sitio" && /apartada|liquidada/.test(x.estado) && x.fecha >= D.hoy && hace(x.anticipo_pagado) <= 7)) pon(`${c.nombre} apartó el ${fechaCorta(c.fecha)} desde el sitio.`,
      `Es en ${c.lugar}${c.hora ? `, a las ${c.hora}` : ""}. Pagó ${dinero(c.anticipo, c.moneda)} ${elDia(c.anticipo_pagado)}.${avisoClave(c)}`,
      h("a", { class: "enlace", ...escribirle(c, "pagada") }, "Escribirle por WhatsApp"), irA("Ver contrato", `#contratos/${c.id}`));
    // Pagó cuando la presentación ya se había anunciado, o se anunció después: en las del panel Vicente ya sabía de las dos.
    for (const c of porFecha.filter((x) => x.origen === "sitio" && /apartada|liquidada/.test(x.estado) && tocaEn(x.fecha))) pon(`El ${fechaCorta(c.fecha)} tienes dos compromisos.`,
      `${c.nombre} apartó ese día en el sitio y también anuncias ${tocaEn(c.fecha).lugar}. Revisa si alcanzas a hacer los dos.`, irA("Ver contrato", `#contratos/${c.id}`), irA("Ver presentaciones", "#fechas/conciertos"));
    // El día se bloqueó, se apartó o se anunció otra cosa: esa persona sigue esperando y su enlace ya no cobra.
    for (const c of porFecha.filter((x) => x.fecha >= D.hoy && ocupadaPorOtro(x) && !suOtraReserva(x))) pon(`La fecha que ${delSitio(c) ? "pidió" : "cotizaste a"} ${c.nombre} ya no está libre.`,
      `Es el ${fechaCorta(c.fecha)}. Su enlace ya no sirve para pagar.${avisoClave(c)}`, h("a", { class: "enlace", ...escribirle(c, "otraFecha") }, "Ofrecerle otra fecha por WhatsApp"), irA("Ver contrato", `#contratos/${c.id}`));
    const enSuEnlace = nadiePaga() ? " Los cobros están apagados: en su enlace todavía no puede pagar." : "";
    for (const c of porFecha.filter(porPagar)) {
      const falta = `${dinero(c.anticipo, c.moneda)} para apartar el ${fechaCorta(c.fecha)}.`;
      if (delSitio(c)) pon(`${c.nombre} quiso reservar en el sitio y no ha pagado.`, `${falta} Lo pidió ${elDia(c.creado)}.${c.caducada ? " Su enlace ya no sirve para pagar." : enSuEnlace}${avisoClave(c)}`, h("a", { class: "enlace", ...escribirle(c, pendienteDe(c)) }, "Escribirle por WhatsApp"), irA("Ver los datos", `#contratos/${c.id}`));
      else if (c.caducada) pon(`La cotización de ${c.nombre} venció.`, `Era para el ${fechaCorta(c.fecha)} y se podía pagar hasta el ${fechaCorta(c.vale)}. Su enlace ya no sirve.`, h("a", { class: "enlace", ...escribirle(c, pendienteDe(c)) }, "Escribirle por WhatsApp"), irA("Ver los datos", `#contratos/${c.id}`));
      else if (enSuEnlace) pon(`${c.nombre} no ha pagado el anticipo.`, `${falta}${enSuEnlace}`, irA("Ver contrato", `#contratos/${c.id}`));
      else pon(`${c.nombre} no ha pagado el anticipo.`, `${falta} Puede pagarlo hasta el ${fechaCorta(c.vale)}.`, h("a", { class: "enlace", ...escribirle(c, pendienteDe(c)) }, "Recordar por WhatsApp"));
    }
    const q = D.cuestionario;
    if (!q?.terminado) pon(q && Object.keys(q.respuestas || {}).some((k) => k[0] !== "_") ? "Vicente empezó el cuestionario y falta que lo envíe." : "Vicente no ha contestado el cuestionario.", "De ahí salen su historia, sus precios y sus días ocupados.", irA("Ir al cuestionario", "#ajustes/cuestionario"));
    else if (q.respuestas.trato?.ok !== true) pon("Vicente no ha dicho que sí al trato con quien lo contrata.", q.respuestas.trato?.texto || "Dejó esa pregunta sin contestar. Háblalo con él antes de encender los cobros.", irA("Ver sus respuestas", "#ajustes/cuestionario"));
    if (corrigio(q) && hace(q.actualizado) <= 7) pon("Vicente cambió sus respuestas.", `Fue ${elDia(q.actualizado)}, después de enviar el cuestionario. Revisa si hay que corregir algo en el sitio.`, irA("Ver sus respuestas", "#ajustes/cuestionario"));
    return filas.length ? h("ul", { class: "filas atender" }, filas) : h("p", { class: "vacio" }, "Todo al corriente.");
  };

  armar.recibido = () => {
    const mes = D.hoy.slice(0, 7), vacio = () => ({ usd: 0, mxn: 0, eur: 0 }), contratos = { hoy: vacio(), mes: vacio() };
    const suma = (momento, c, importe) => { const f = momento && diaMexico(momento); if (!f || !(importe > 0)) return; if (f.slice(0, 7) === mes) contratos.mes[c.moneda] += importe; if (f === D.hoy) contratos.hoy[c.moneda] += importe; };
    for (const c of D.cotizaciones) { suma(c.anticipo_pagado, c, c.anticipo); suma(c.saldo_pagado, c, saldoDe(c)); }
    const celda = (t) => { const partes = ["usd", "mxn", "eur"].filter((m) => t?.[m] > 0); return h("td", {}, partes.length ? partes.map((m) => h("span", { class: "monto" }, dinero(t[m], m))) : h("span", { class: "nada" }, "Nada")); };
    return [h("table", { class: "recibido" }, h("thead", {}, h("tr", {}, h("td", {}), h("th", { scope: "col" }, "Hoy"), h("th", { scope: "col" }, "Este mes"))), h("tbody", {},
      h("tr", {}, h("th", { scope: "row" }, "Propinas"), celda(D.propinas.hoy), celda(D.propinas.mes)),
      h("tr", {}, h("th", { scope: "row" }, "Contratos"), celda(contratos.hoy), celda(contratos.mes)))),
      h("p", { class: "nota" }, "Es lo que se cobró, antes de devoluciones y descuentos. ", h("a", { href: enStripe("balance/overview"), ...afuera }, "Ver el saldo real en Stripe"))];
  };

  async function olvidarPropina(p, boton) {
    if (!await confirmar(`¿Borrar el nombre y el mensaje${p.nombre ? ` de ${p.nombre}` : ""}?`, `La propina de ${dinero(p.importe, p.moneda)} sigue contando. No se puede deshacer. En Stripe quedan los datos de su pago.`, "Sí, borrar")) return;
    guardar("propinas", boton, () => api("POST", "olvidar", { propina: p.id }), "Listo, se borraron el nombre y el mensaje.");
  }
  armar.propinas = () => {
    const { lista = [], total = {}, cuantas = 0 } = D.propinas;
    if (!lista.length) return h("p", { class: "vacio" }, "Todavía no hay propinas. Cuando llegue una aparece aquí con su mensaje.");
    const fila = (p) => h("li", {}, h("p", { class: "renglon" }, h("span", {}, p.nombre || "Sin nombre"), h("strong", { class: "monto" }, dinero(p.importe, p.moneda))), p.mensaje && h("p", { class: "mensaje" }, p.mensaje), h("div", { class: "pie" }, h("p", { class: "nota" }, mayuscula(cuando(p.creado))),
      (p.mensaje || (p.nombre && p.nombre !== BORRADOS)) && h("button", { type: "button", class: "enlace", "aria-label": `Borrar nombre y mensaje${p.nombre ? ` de ${p.nombre}` : ""}`, onclick: (e) => olvidarPropina(p, e.currentTarget) }, "Borrar nombre y mensaje")));
    const todo = enLista(["usd", "mxn", "eur"].filter((m) => total[m] > 0).map((m) => dinero(total[m], m)));
    return [
      h("ul", { class: "filas" }, lista.slice(0, 6).map(fila)),
      lista.length > 6 && h("details", { class: "mas" }, h("summary", {}, "Ver más propinas"), h("ul", { class: "filas" }, lista.slice(6).map(fila)), cuantas > lista.length && h("p", { class: "nota" }, "En Stripe están los pagos anteriores, sin nombre ni mensaje.")),
      todo && h("p", { class: "nota" }, `Desde el principio: ${todo} en ${cuantas} ${cuantas === 1 ? "propina" : "propinas"}.`),
    ];
  };

  const verHoy = () => [
    h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Hoy"), h("p", { class: "nota" }, mayuscula(fechaCorta(D.hoy)))),
    h("div", { class: "dos" }, h("div", {}, bloque("recibido", "Lo que entró"), bloque("atencion", "Por atender")), h("div", {}, bloque("propinas", "Propinas y mensajes"))),
  ];

  /* ---------- Contratos ---------- */
  let abierta = ""; // contrato desplegado
  const urlDe = (c) => completo(c.url || `/cotizacion/?c=${encodeURIComponent(c.id)}`);

  /* Cancela un contrato o cierra el aviso de un pago que hubo que devolver; el servidor hace lo mismo en los dos casos. */
  async function cancelar(c, id, boton) {
    if (c.estado === "conflicto") {
      if (!await confirmar(...(doble(c) ? [`¿Ya devolviste el pago de más de ${c.nombre}?`, "Se quita este aviso. Su contrato no cambia.", "Sí, quitar el aviso"]
        : [`¿Ya quedó resuelto lo de ${c.nombre}?`, "Se cierra este aviso y la fecha sigue como está. El dinero no se devuelve solo: si le toca devolución, la haces en Stripe.", "Sí, cerrar el aviso"]))) return;
      return guardar(id, boton, () => api("POST", "cancelar", { id: c.id, estado: c.estado, fecha: c.fecha }), doble(c) ? `Quitaste el aviso del pago de más de ${c.nombre}. Su contrato sigue igual.` : `Cerraste el aviso de ${c.nombre}.`);
    }
    const pagado = c.estado === "apartada" || c.estado === "liquidada", factura = saldoDe(c) > 0 && c.estado === "apartada" ? " y se anula la factura del saldo" : "";
    const texto = !pagado ? "Su enlace deja de servir para pagar. No se le avisa; escríbele tú."
      : `${motivoDe(c.fecha) ? "La fecha sigue bloqueada en Fechas" : tocaEn(c.fecha) ? "En el sitio la fecha sigue ocupada por la presentación que anuncias" : "La fecha queda libre en el sitio"}${factura}. Lo que ya pagó no se devuelve solo: si le toca devolución, la haces en Stripe. No se le avisa; escríbele tú.`;
    if (!await confirmar(`¿Cancelar la contratación de ${c.nombre}?`, texto, "Sí, cancelar")) return;
    guardar(id, boton, () => api("POST", "cancelar", { id: c.id, estado: c.estado, fecha: c.fecha }), (r) => ({
      texto: `Cancelaste la contratación de ${c.nombre}.${r.devolver ? ` Ya había pagado ${dinero(c.estado === "liquidada" ? c.total : c.anticipo, c.moneda)}. Si le toca devolución, hazla en Stripe.` : ""}`,
      extra: r.devolver ? () => h("p", {}, h("a", { class: "boton-claro", href: pagoEnStripe(c), ...afuera }, "Abrir el pago en Stripe")) : null,
    }));
  }

  async function olvidarCliente(c, boton) {
    if (!await confirmar(`¿Borrar los datos de ${c.nombre}?`, `${c.estado === "cancelada" && c.pago && !doble(c) ? "Ya había pagado: antes, revisa en Stripe que le hayas devuelto lo que le tocaba. " : ""}Se borran su nombre, correo, teléfono, lugar${c.formato ? " y hora" : ", hora y lo que escribiste en «Qué incluye»"}. La fecha y los importes se quedan. No se puede deshacer.${c.pago ? " En Stripe quedan los datos de su pago." : ""}`, "Sí, borrar")) return;
    guardar("lista", boton, () => api("POST", "olvidar", { contrato: c.id }), `Listo, se borraron los datos de ${c.nombre}.`);
  }

  /* Contrato pagado que cambia de día, hora o lugar: lo pagado se conserva y, si falta el saldo, sale otra factura. Sirve también para quien pagó y se quedó sin fecha. */
  function formularioCambio(c) {
    const sinFecha = c.estado === "conflicto";
    const id = (k) => `m-${k}-${c.id}`, choque = h("p", { class: "nota", "aria-live": "polite", hidden: true });
    const f = h("form", { novalidate: true, class: "formulario" },
      h("div", { class: "par" },
        campo({ id: id("fecha"), etiqueta: "Fecha", type: "date", min: D.hoy, value: c.fecha }),
        campo({ id: id("hora"), etiqueta: "Hora", type: "time", value: c.hora || "" })),
      choque,
      campo({ id: id("lugar"), etiqueta: "Lugar y ciudad", maxlength: 160, autocomplete: "off", value: c.lugar }),
      h("div", { class: "acciones" }, h("button", { class: "boton-claro", type: "submit" }, "Guardar el cambio")));
    const [fecha, hora, lugar] = ["fecha", "hora", "lugar"].map((k) => f.elements[id(k)]);
    f.addEventListener("input", () => {
      const toca = fecha.value !== c.fecha && tocaEn(fecha.value);
      choque.textContent = toca ? `Ese día Vicente toca en ${toca.lugar}${toca.hora ? ` a las ${toca.hora}` : ""}.` : "";
      choque.hidden = !toca;
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = { fecha: fecha.value, hora: hora.value, lugar: lugar.value.trim() }, otroDia = v.fecha !== c.fecha;
      const ocupada = !otroDia && !sinFecha ? "" : motivoDe(v.fecha) ? "Ese día está bloqueado. Libéralo en Fechas o elige otro." : vendida(v.fecha) ? "Ese día ya está apartado por otro cliente." : "";
      const igual = !sinFecha && !otroDia && v.hora === (c.hora || "") && v.lugar === c.lugar;
      if (!revisar([
        [fecha, !v.fecha ? "Elige la fecha." : v.fecha < D.hoy ? "Esa fecha ya pasó." : otroDia && v.fecha === D.hoy ? "Elige un día a partir de mañana." : ocupada || (igual ? "Todavía no cambias nada." : "")],
        [lugar, v.lugar.length > 1 ? "" : "Escribe dónde es."],
      ])) return;
      const queda = `${fechaCorta(v.fecha)}${v.hora ? `, a las ${v.hora}` : ""}, en ${v.lugar}`, seLibera = otroDia && !sinFecha && !tocaEn(c.fecha) && !motivoDe(c.fecha);
      if (!await confirmar(`¿Cambiar la contratación de ${c.nombre}?`, `Queda para el ${queda}. Lo que ya pagó se conserva.${c.estado === "apartada" && v.fecha > D.hoy ? " La factura del saldo se anula y le llega otra por correo." : sinFecha && saldoDe(c) > 0 && !c.saldo_pagado ? " Le llega por correo la factura del saldo." : ""}${seLibera ? ` El ${fechaCorta(c.fecha)} vuelve a estar libre en el sitio.` : ""} No se le avisa del cambio; escríbele tú.`, "Sí, cambiar")) return;
      guardar("lista", $("button[type=submit]", f), () => api("POST", "mover", { id: c.id, ...v, antes: { estado: c.estado, fecha: c.fecha, hora: c.hora, lugar: c.lugar } }), () => {
        const n = D.cotizaciones.find((x) => x.id === c.id) || { ...c, ...v }, sinSalir = n.estado === "apartada" && !n.factura_url;
        return { texto: `La contratación de ${c.nombre} quedó para el ${queda}.${sinSalir ? " La factura nueva no salió: mándala desde aquí." : ""}`, mal: sinSalir,
          extra: () => h("div", { class: "acciones" }, sinSalir && botonFactura(n, "lista"), h("a", { class: "boton-claro", ...escribirle(n, "cambio") }, "Avisarle por WhatsApp")) };
      });
    });
    return f;
  }

  function fichaContrato(c) {
    const [estado, tono] = estadoDe(c), saldo = saldoDe(c), debe = c.estado === "apartada" && saldo > 0;
    const par = (a, b) => b && h("div", {}, h("dt", {}, a), h("dd", {}, b));
    const pagoAnticipo = c.anticipo_pagado ? `, pagado (${cuando(c.anticipo_pagado)})` : "";
    const activa = porPagar(c), sitio = delSitio(c), otra = suOtraReserva(c);
    return h("li", {}, h("details", { open: abierta === c.id, id: `c-${c.id}`, ontoggle: (e) => { if (e.currentTarget.open) abierta = c.id; else if (abierta === c.id) abierta = ""; } },
      h("summary", { "data-foco": c.id },
        h("span", { class: "quien" }, c.nombre), h("span", { class: "monto" }, dinero(c.total, c.moneda)),
        h("span", { class: "donde" }, [mayuscula(fechaCorta(c.fecha)), c.lugar].filter(Boolean).join(", ")), h("span", { class: `como ${tono}` }, sitio && h("span", { class: "distintivo" }, "Desde el sitio · sin pagar"), !(sitio && activa) && h("span", {}, estado))),
      h("dl", { class: "ficha" },
        par("Hora", c.hora), par("Incluye", c.detalle),
        par("Anticipo", `${dinero(c.anticipo, c.moneda)}${pagoAnticipo}`),
        saldo > 0 && par("Saldo", `${dinero(saldo, c.moneda)}${c.saldo_pagado ? `, pagado (${cuando(c.saldo_pagado)})` : c.factura_vence && c.estado !== "cancelada" ? `, ${c.factura_vence < D.hoy ? "venció" : "vence"} el ${fechaCorta(c.factura_vence)}` : ""}`),
        par("Teléfono", c.telefono && h("a", { href: `tel:${numeroWhatsapp(c.telefono) ? `+${numeroWhatsapp(c.telefono)}` : c.telefono.replace(/\D/g, "")}` }, c.telefono)),
        par("Correo", c.correo),
        sitio && par("Lo pidió", mayuscula(elDia(c.creado))),
        activa && c.vale && !c.caducada && par("Vale", `hasta el ${fechaCorta(c.vale)}`)),
      activa && (c.caducada ? h("p", { class: "nota" }, `Su enlace ya no sirve para pagar: ${sitio ? "cambiaste o quitaste los precios, o faltan menos de 15 días" : "cada cotización vale 30 días y a más tardar hasta un día antes del evento"}. Si todavía quiere, `, h("a", { href: "#contratos/nueva" }, "hazle una cotización nueva"), ".") : sinCobro()),
      claveDudosa(c) && h("p", { class: "nota" }, avisoClave(c).trim()),
      c.telefono && !numeroWhatsapp(c.telefono) && h("p", { class: "nota" }, "El teléfono no trae la clave de su país. Al abrir WhatsApp vas a tener que elegir el contacto."),
      sinFactura(c) && h("p", { class: "nota" }, "La factura del saldo no ha salido."),
      debe && c.factura_url && c.factura && h("p", { class: "nota" }, h("a", { href: facturaEnStripe(c), ...afuera }, "Ya me pagó de otra forma"), ". En la factura de Stripe, abre el menú ⋯ y cambia su estado a pagada. Aquí se actualiza."),
      c.estado === "cancelada" && c.pago && !doble(c) && h("p", { class: "nota" }, "Ya había pagado. Si le toca devolución, hazla en Stripe."),
      h("div", { class: "acciones" },
        otra ? h("a", { class: "boton", href: `#contratos/${otra.id}` }, "Ver la que pagó")
          : sitio ? h("a", { class: "boton", ...escribirle(c, activa ? pendienteDe(c) : "otraFecha") }, activa ? "Escribirle por WhatsApp" : "Ofrecerle otra fecha por WhatsApp")
          : activa && h("a", { class: "boton", ...escribirle(c, c.caducada ? "vencida" : "nueva") }, c.caducada ? "Escribirle por WhatsApp" : "Enviar por WhatsApp"),
        sinFactura(c) && botonFactura(c, "lista"),
        debe && c.factura_url && h("a", { class: "boton", ...escribirle(c, "saldo") }, "Recordar el saldo por WhatsApp"),
        c.estado !== "cancelada" && botonCopiar("Copiar enlace", urlDe(c)),
        h("a", { class: "boton-claro", href: urlDe(c), ...afuera }, "Ver como cliente"),
        c.pago && h("a", { class: "enlace", href: pagoEnStripe(c), ...afuera }, "Abrir el pago en Stripe"),
        c.estado === "conflicto" ? botonResuelto(c, "lista") : c.estado !== "cancelada" && h("button", { type: "button", class: "enlace peligro", "data-foco": `x-${c.id}`, onclick: (e) => cancelar(c, "lista", e.currentTarget) }, "Cancelar contratación"),
        seOlvida(c) && h("button", { type: "button", class: "enlace peligro", "data-foco": `o-${c.id}`, onclick: (e) => olvidarCliente(c, e.currentTarget) }, "Borrar datos del cliente")),
      (c.estado === "conflicto" ? !doble(c) : /apartada|liquidada/.test(c.estado) && c.fecha >= D.hoy) && h("details", { class: "mas" }, h("summary", { "data-foco": `m-${c.id}` }, c.estado === "conflicto" ? "Ponerle otra fecha" : "Cambiar fecha, hora o lugar"), formularioCambio(c))));
  }
  armar.lista = () => {
    const viva = (c) => c.estado !== "cancelada" && c.fecha >= D.hoy || c.estado === "conflicto";
    const vivas = D.cotizaciones.filter(viva).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const otras = D.cotizaciones.filter((c) => !viva(c)).sort((a, b) => b.fecha.localeCompare(a.fecha));
    return [
      vivas.length ? h("ul", { class: "filas contratos" }, vivas.map(fichaContrato)) : h("p", { class: "vacio" }, otras.length ? "No hay contrataciones próximas." : "Todavía no hay cotizaciones. Haz la primera cuando acuerdes el precio con el cliente."),
      otras.length > 0 && h("details", { class: "mas", open: otras.some((c) => c.id === abierta) }, h("summary", {}, `Pasadas y canceladas (${otras.length})`), h("ul", { class: "filas contratos" }, otras.map(fichaContrato))),
    ];
  };
  const verContratos = (sub) => {
    if (sub === "nueva") return verNueva();
    if (sub) abierta = sub;
    return [h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Contratos"), h("a", { class: "boton", href: "#contratos/nueva" }, "Nueva cotización")), bloque("lista", "")];
  };

  let borrador = {}, recien = null; // lo escrito en la cotización nueva y la que se acaba de crear
  armar.nueva = () => {
    if (recien) {
      const c = recien;
      return h("div", { class: "lista-ya" }, sinCobro() || h("p", {}, `Mándale el enlace. Ahí ve el detalle y paga el anticipo de ${dinero(c.anticipo, c.moneda)}. La fecha se aparta cuando paga.${c.vale ? ` Puede pagar hasta el ${fechaCorta(c.vale)}.` : ""}`),
        h("p", { class: "direccion" }, urlDe(c)),
        h("div", { class: "acciones" }, h("a", { class: "boton", ...escribirle(c, "nueva") }, "Enviar por WhatsApp"), botonCopiar("Copiar enlace", urlDe(c)), h("a", { class: "boton-claro", href: urlDe(c), ...afuera }, "Ver como cliente")),
        h("p", {}, h("a", { class: "enlace", href: "#contratos" }, "Ver todos los contratos")));
    }
    const b = borrador, manda = h("p", { class: "nota", id: "reparto", "aria-live": "polite" }), choque = h("p", { class: "nota", "aria-live": "polite" });
    const boton = h("button", { class: "boton", type: "submit" }, "Crear cotización");
    const f = h("form", { novalidate: true, class: "formulario" }, sinCobro(),
      campo({ id: "nombre", etiqueta: "Cliente", ayuda: "Como quieres que lo lea en su cotización.", maxlength: 80, autocomplete: "off", value: b.nombre || "" }),
      h("div", { class: "par" },
        campo({ id: "fecha", etiqueta: "Fecha", type: "date", min: masDias(D.hoy, 1), value: b.fecha || "" }),
        campo({ id: "hora", etiqueta: "Hora", type: "time", value: b.hora || "" })),
      choque,
      campo({ id: "lugar", etiqueta: "Lugar y ciudad", maxlength: 160, autocomplete: "off", value: b.lugar || "" }),
      campo({ id: "detalle", etiqueta: "Qué incluye", ayuda: "Formato, horas, sonido y traslado, si van en el precio.", rows: 3, maxlength: 600, value: b.detalle || "" }),
      h("div", { class: "par" },
        campo({ id: "total", etiqueta: "Precio total", inputmode: "decimal", autocomplete: "off", value: b.total || "" }),
        campo({ id: "moneda", etiqueta: "Moneda", opciones: [["mxn", "Pesos"], ["usd", "Dólares"], ["eur", "Euros"]], value: b.moneda || "mxn" })),
      h("div", { class: "par" },
        campo({ id: "porcentaje", etiqueta: "Anticipo (%)", inputmode: "numeric", maxlength: 3, value: b.porcentaje || "50" }),
        campo({ id: "idioma", etiqueta: "Idioma del cliente", opciones: [["es", "Español"], ["en", "Inglés"], ["nl", "Neerlandés"], ["fr", "Francés"]], value: b.idioma || "es" })),
      manda,
      campo({ id: "correo", etiqueta: "Correo del cliente (opcional)", ayuda: "Solo para tenerlo a la mano. El cliente escribe el suyo al pagar.", type: "email", maxlength: 200, autocomplete: "off", value: b.correo || "" }),
      h("div", { class: "acciones" }, boton, h("a", { class: "enlace", href: "#contratos" }, "Volver sin crear")));
    const e = f.elements;
    // El saldo vence 7 días antes o, si ya no se alcanza, al día siguiente del anticipo.
    const limite = () => { const f = e.fecha.value; if (!f || f < D.hoy) return "7 días antes del evento"; const v = masDias(f, -7); return v > masDias(D.hoy, 1) ? `el ${fechaCorta(v)}` : "al día siguiente"; };
    const cuentas = () => {
      const total = centavos(e.total.value), p = Number(e.porcentaje.value);
      const anticipo = Math.round((total * p) / 100), saldo = total - anticipo;
      manda.textContent = total > 0 && Number.isInteger(p) && p >= 10 && p <= 100 ? `Paga ${dinero(anticipo, e.moneda.value)} para apartar${saldo > 0 ? ` y ${dinero(saldo, e.moneda.value)} a más tardar ${limite()}.` : ". No queda saldo."}` : "";
      const otras = e.fecha.value && D.cotizaciones.filter((c) => c.fecha === e.fecha.value && vigente(c)).map((c) => c.nombre);
      const toca = e.fecha.value && tocaEn(e.fecha.value);
      choque.textContent = [toca && `Ese día Vicente toca en ${toca.lugar}${toca.hora ? ` a las ${toca.hora}` : ""}.`, otras?.length && `Ese día también está cotizado a ${otras.join(" y a ")}. Lo aparta quien pague primero.`].filter(Boolean).join(" ");
      choque.hidden = !choque.textContent; manda.hidden = !manda.textContent;
    };
    f.addEventListener("input", () => { borrador = Object.fromEntries(new FormData(f)); cuentas(); });
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim()])), total = centavos(v.total), p = Number(v.porcentaje);
      const ocupada = motivoDe(v.fecha) ? "Ese día está bloqueado. Libéralo en Fechas o elige otro." : vendida(v.fecha) ? "Ese día ya está apartado por otro cliente." : "";
      if (!revisar([
        [e.nombre, v.nombre.length > 1 ? "" : "Escribe el nombre del cliente."],
        [e.fecha, !v.fecha ? "Elige la fecha." : v.fecha < D.hoy ? "Esa fecha ya pasó." : v.fecha === D.hoy ? "Tiene que ser de mañana en adelante: se paga a más tardar un día antes." : ocupada],
        [e.lugar, v.lugar.length > 1 ? "" : "Escribe dónde es."],
        [e.detalle, v.detalle.length > 1 ? "" : "Escribe qué incluye el precio."],
        [e.total, total > 0 ? "" : "Escribe solo la cantidad, por ejemplo 12000."],
        [e.porcentaje, Number.isInteger(p) && p >= 10 && p <= 100 ? "" : "Entre 10 y 100."],
        [e.correo, !v.correo || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.correo) ? "" : "Ese correo no está completo."],
      ])) return;
      await trabajando(boton, async () => {
        const envio = { ...v, total, porcentaje: p };
        if (!v.correo) delete envio.correo;
        let r;
        try { r = await api("POST", "cotizacion", envio); } catch (falla) {
          if (falla.codigo === "sesion") return;
          if (falla.codigo === "fecha_ocupada") return revisar([[e.fecha, FALLAS.fecha_ocupada]]);
          const campos = (falla.datos.campos || []).filter((k) => e[k]);
          if (campos.length) return revisar(campos.map((k) => [e[k], k === "porcentaje" ? "Con ese porcentaje queda una parte demasiado chica para cobrarla." : "Revisa este dato."]));
          return resultadoSinBorrar("nueva", explicar(falla));
        }
        await traerDatos().catch(() => {});
        if (!D) return;
        recien = D.cotizaciones.find((c) => c.id === r.id) || { ...envio, id: r.id, url: r.url, anticipo: Math.round((total * p) / 100), estado: "pendiente" };
        borrador = {}; delete resultados.nueva;
        $("#contenido h1").textContent = `Lista la cotización de ${recien.nombre}`;
        repintar("nueva", "");
        $("#contenido h1").focus(); scrollTo(0, 0);
      });
    });
    cuentas();
    return f;
  };
  function verNueva() { recien = null; return [h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Nueva cotización")), bloque("nueva", "")]; }

  /* ---------- Fechas ---------- */
  let mes = "", enfocado = ""; // mes a la vista (AAAA-MM) y día al que llega el teclado
  function diaEstado(f) {
    return { apartada: vendida(f), bloqueo: motivoDe(f), cotizada: D.cotizaciones.find((c) => c.fecha === f && vigente(c)), concierto: tocaEn(f) };
  }
  async function tocarDia(f) {
    const { apartada, bloqueo } = diaEstado(f), largo = fechaCorta(f);
    enfocado = f;
    if (apartada) return resultado("calendario", `El ${largo} está apartado por ${apartada.nombre}. Para liberarlo hay que cambiar la fecha del contrato o cancelarlo.`, { extra: () => h("p", {}, h("a", { class: "enlace", href: `#contratos/${apartada.id}` }, "Ver el contrato")) });
    const deshacer = () => h("button", { type: "button", class: "enlace", onclick: () => cambiarDia(f, !bloqueo, bloqueo?.motivo) }, "Deshacer");
    await cambiarDia(f, !!bloqueo, "", deshacer, bloqueo?.motivo);
  }
  /* Cambia un día al momento y, si el servidor no lo acepta, lo regresa como estaba. */
  async function cambiarDia(f, liberar, motivo = "", deshacer, anterior) {
    const antes = D.bloqueos;
    D.bloqueos = liberar ? antes.filter((b) => b.fecha !== f) : [...antes, { fecha: f, motivo }];
    const largo = fechaCorta(f);
    resultado("calendario", liberar ? `Liberaste el ${largo}${anterior ? ` (${anterior})` : ""}. ${tocaEn(f) ? "En el sitio sigue ocupado por la presentación que anuncias." : "Ya se puede pedir en el sitio."}` : `Bloqueaste el ${largo}. En el sitio aparece ocupado.`, { extra: deshacer });
    try { await api(liberar ? "DELETE" : "POST", "bloqueo", liberar ? { fecha: f } : { desde: f, motivo }); } catch (e) {
      if (e.codigo === "sesion") return;
      D.bloqueos = antes;
      resultado("calendario", `${e.codigo === "corte" ? "" : `El ${largo} quedó como estaba. `}${explicar(e)}`, { mal: true });
    }
  }
  /* Deshace un bloqueo de varios días: libera los que estaban libres y a los demás les regresa su motivo. */
  async function regresarDias(a, z, antes, motivo, boton) {
    const pasos = [];
    for (let f = a; f <= z; f = masDias(f, 1)) {
      const b = antes.find((x) => x.fecha === f);
      // Un motivo vacío no borra el que hay: para volver a dejarlo sin motivo se quita el día y se pone otra vez.
      const quitar = ["DELETE", { fecha: f }], poner = ["POST", { desde: f, motivo: b?.motivo }];
      if (!b) pasos.push([quitar]); else if (b.motivo !== motivo) pasos.push(b.motivo ? [poner] : [quitar, poner]);
    }
    await trabajando(boton, async () => {
      let falla = "";
      try {
        while (pasos.length) await Promise.all(pasos.splice(0, 10).map(async (serie) => { for (const [metodo, x] of serie) await api(metodo, "bloqueo", x); }));
      } catch (e) { if (e.codigo === "sesion") return; falla = "No se pudo deshacer completo. Intenta de nuevo."; }
      await traerDatos().catch(() => {});
      if (D) resultado("calendario", falla || "Listo. Esos días quedaron como estaban.", { mal: !!falla, extra: falla && (() => botonDeshacer(a, z, antes, motivo)) });
    });
  }
  const botonDeshacer = (a, z, antes, motivo) => h("button", { type: "button", class: "enlace", onclick: (e) => regresarDias(a, z, antes, motivo, e.currentTarget) }, "Deshacer");
  function moverMes(n, foco) {
    const d = dia(`${mes}-01`); d.setUTCMonth(d.getUTCMonth() + n);
    const nuevo = iso(d).slice(0, 7);
    if (nuevo < D.hoy.slice(0, 7)) return;
    mes = nuevo; enfocado = foco || ""; delete resultados.calendario;
    repintar("calendario");
    if (foco) $(`[data-foco="${foco}"]`)?.focus(); else decir($("#mes").textContent);
  }
  armar.calendario = () => {
    if (!mes) mes = D.hoy.slice(0, 7);
    const primero = dia(`${mes}-01`), dias = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();
    const hueco = (primero.getUTCDay() + 6) % 7; // la semana empieza en lunes
    const primerActivo = enfocado.startsWith(mes) ? enfocado : mes === D.hoy.slice(0, 7) ? D.hoy : `${mes}-01`;
    const casillas = Array.from({ length: dias }, (_, i) => {
      const f = `${mes}-${String(i + 1).padStart(2, "0")}`, e = diaEstado(f);
      const [clase, dicho] = e.apartada ? ["apartado", `apartado por ${e.apartada.nombre}`] : e.bloqueo ? ["bloqueado", `bloqueado${e.bloqueo.motivo ? `, ${e.bloqueo.motivo}` : ""}`] : e.cotizada ? ["cotizado", `libre, cotizado a ${e.cotizada.nombre} sin pagar`] : ["", e.concierto ? "ocupado en el sitio" : "libre"];
      return h("button", { type: "button", class: `dia ${clase}${f === D.hoy ? " hoy" : ""}`, style: i === 0 && hueco ? `grid-column-start:${hueco + 1}` : null, disabled: f < D.hoy, "data-foco": f, tabindex: f === primerActivo ? "0" : "-1",
        "aria-label": `${mayuscula(fechaCorta(f))}, ${dicho}${e.concierto ? ", con presentación anunciada" : ""}`, onclick: () => tocarDia(f) }, String(i + 1), e.concierto && h("span", { class: "punto" }));
    });
    const deMes = (x) => x.fecha.startsWith(mes), leyenda = [];
    if (D.cotizaciones.some((c) => deMes(c) && /apartada|liquidada/.test(c.estado))) leyenda.push(["apartado", "Apartado por contrato"]);
    if (D.bloqueos.some(deMes)) leyenda.push(["bloqueado", "Bloqueado"]);
    if (D.cotizaciones.some((c) => deMes(c) && vigente(c))) leyenda.push(["cotizado", "Cotizado, sin pagar"]);
    if (D.conciertos.some(deMes)) leyenda.push(["con-punto", "Presentación anunciada"]);
    const desde = campo({ id: "desde", etiqueta: "Desde", type: "date", min: D.hoy }), hasta = campo({ id: "hasta", etiqueta: "Hasta", type: "date", min: D.hoy });
    return [
      h("p", { class: "nota" }, "Toca un día para bloquearlo o liberarlo."),
      h("div", { class: "mes" }, h("button", { type: "button", class: "flecha", "data-foco": "antes", "aria-label": "Mes anterior", disabled: mes <= D.hoy.slice(0, 7), onclick: () => moverMes(-1) }, h("span", { "aria-hidden": "true" }, "‹")), h("p", { id: "mes" }, mayuscula(conFormato(`${mes}-01`, { month: "long", year: "numeric" }))), h("button", { type: "button", class: "flecha", "data-foco": "despues", "aria-label": "Mes siguiente", onclick: () => moverMes(1) }, h("span", { "aria-hidden": "true" }, "›"))),
      h("div", { class: "semana", "aria-hidden": "true" }, ["L", "M", "M", "J", "V", "S", "D"].map((x) => h("span", {}, x))),
      h("div", { class: "dias", role: "group", "aria-labelledby": "mes", onkeydown: teclasDia }, casillas),
      cajaResultado("calendario"),
      leyenda.length > 0 && h("ul", { class: "leyenda" }, leyenda.map(([c, texto]) => h("li", {}, h("span", { class: `muestra ${c}`, "aria-hidden": "true" }, c === "con-punto" && h("span", { class: "punto" })), texto))),
      h("details", { class: "mas" }, h("summary", { "data-foco": "varios" }, "Bloquear varios días"),
        h("form", { novalidate: true, class: "formulario", onsubmit(e) {
          e.preventDefault();
          const f = e.currentTarget.elements, a = f.desde.value, z = f.hasta.value, motivo = f.motivo.value.trim();
          if (!revisar([[f.desde, !a ? "Elige el primer día." : a < D.hoy ? "Esa fecha ya pasó." : ""], [f.hasta, !z ? "Elige el último día." : z < a ? "Va antes del primer día." : z > masDias(a, 119) ? "Son más de 120 días. Hazlo en dos partes." : ""]])) return;
          const antes = D.bloqueos.filter((b) => b.fecha >= a && b.fecha <= z);
          guardar("calendario", $("button[type=submit]", e.currentTarget), () => api("POST", "bloqueo", { desde: a, hasta: z, motivo }), () => {
            mes = a.slice(0, 7);
            return { texto: `Bloqueaste del ${fechaCorta(a)} al ${fechaCorta(z)}. Los días con contrato siguen apartados.`,
              extra: () => botonDeshacer(a, z, antes, motivo) };
          });
        } }, h("div", { class: "par" }, desde, hasta), campo({ id: "motivo", etiqueta: "Motivo (opcional)", ayuda: "Solo se ve en el panel.", maxlength: 80 }), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Bloquear estos días")))),
    ];
  };
  function teclasDia(e) {
    const f = e.target.dataset?.foco, n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!f || !n) return;
    e.preventDefault();
    const otro = masDias(f, n);
    if (otro < D.hoy) return;
    if (otro.slice(0, 7) !== mes) return moverMes(otro.slice(0, 7) > mes ? 1 : -1, otro);
    e.target.tabIndex = -1; enfocado = otro;
    const b = $(`.dia[data-foco="${otro}"]`); b.tabIndex = 0; b.focus();
  }

  armar.conciertos = () => {
    const lista = D.conciertos.filter((c) => c.fecha >= D.hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const quitar = (c, boton) => guardar("conciertos", boton, () => api("DELETE", "concierto", { id: c.id }), () => (repintar("calendario"), {
      texto: `Quitaste ${c.lugar}, ${fechaCorta(c.fecha)}. Ya no se anuncia en el sitio.${motivoDe(c.fecha) || vendida(c.fecha) || lista.some((x) => x.fecha === c.fecha && x.id !== c.id) ? "" : " Ese día vuelve a estar libre para contratar."}${D.bloqueos.some((b) => b.motivo === `Viaje a ${c.ciudad}` && Math.abs(faltan(b.fecha) - faltan(c.fecha)) <= 7) ? " Los días de viaje siguen bloqueados; libéralos en Disponibilidad si ya no hacen falta." : ""}`,
      extra: () => h("button", { type: "button", class: "enlace", onclick: (e) => guardar("conciertos", e.currentTarget, () => api("POST", "concierto", { fecha: c.fecha, hora: c.hora || "", lugar: c.lugar, ciudad: c.ciudad, enlace: c.enlace || "" }), () => (repintar("calendario"), { texto: `${c.lugar} se anuncia otra vez.` })) }, "Deshacer"),
    }));
    return [
      lista.length ? h("ul", { class: "filas" }, lista.map((c) => h("li", { class: "con-quitar" }, h("div", {}, h("p", {}, h("strong", {}, c.lugar), `, ${c.ciudad}`), h("p", { class: "nota" }, `${mayuscula(fechaCorta(c.fecha))}${c.hora ? `, ${c.hora} h` : ""}`), enlaceSeguro(c.enlace) && h("a", { href: c.enlace, ...afuera }, "Ver enlace")), h("button", { type: "button", class: "enlace", "aria-label": `Quitar ${c.lugar}, ${fechaCorta(c.fecha)}`, onclick: (e) => quitar(c, e.currentTarget) }, "Quitar")))) : h("p", { class: "vacio" }, "No hay presentaciones anunciadas."),
      h("details", { class: "mas" }, h("summary", { "data-foco": "agregar" }, "Agregar presentación"),
        h("form", { novalidate: true, class: "formulario", onsubmit(e) {
          e.preventDefault();
          const f = e.currentTarget.elements, v = Object.fromEntries(["fecha", "hora", "lugar", "ciudad", "enlace"].map((k) => [k, f[`p-${k}`].value.trim()]));
          if (v.enlace && !/^https?:\/\//i.test(v.enlace)) v.enlace = `https://${v.enlace}`;
          v.enlace = v.enlace.replace(/^http:/i, "https:");
          let enlaceMal = false; try { if (v.enlace) enlaceMal = !new URL(v.enlace).hostname.includes("."); } catch { enlaceMal = true; }
          const viaje = ["antes", "despues"].map((k) => f[`p-${k}`]), [antes, despues] = viaje.map((x) => Number(x.value));
          if (!revisar([[f["p-fecha"], !v.fecha ? "Elige la fecha." : v.fecha < D.hoy ? "Esa fecha ya pasó." : ""], [f["p-lugar"], v.lugar ? "" : "Escribe el lugar."], [f["p-ciudad"], v.ciudad ? "" : "Escribe la ciudad."], [f["p-enlace"], enlaceMal ? "Ese enlace no está completo." : ""],
            ...viaje.map((x) => [x, /^[0-7]?$/.test(x.value.trim()) ? "" : "De 0 a 7."])])) return;
          guardar("conciertos", $("button[type=submit]", e.currentTarget), () => api("POST", "concierto", { ...v, antes, despues }), (r) => {
            repintar("calendario");
            const son = (lista) => enLista(lista.map((x) => conFormato(x, { day: "numeric", month: "long" })));
            return { texto: [`${v.lugar} ya se anuncia en el sitio. Ese día aparece ocupado para quien quiera contratar.`,
              r.viaje.length && `También quedó bloqueado por viaje: ${son(r.viaje)}.`,
              r.ocupados.length && `Ya estaba bloqueado o apartado, y se quedó igual: ${son(r.ocupados)}.`].filter(Boolean).join(" ") };
          });
        } },
          h("div", { class: "par" }, campo({ id: "p-fecha", etiqueta: "Fecha", type: "date", min: D.hoy }), campo({ id: "p-hora", etiqueta: "Hora", type: "time" })),
          campo({ id: "p-lugar", etiqueta: "Lugar", maxlength: 100 }), campo({ id: "p-ciudad", etiqueta: "Ciudad", maxlength: 80 }),
          campo({ id: "p-enlace", etiqueta: "Enlace para boletos o detalles (opcional)", inputmode: "url", autocapitalize: "off", maxlength: 300 }),
          h("div", { class: "par" }, [["antes", "Días de viaje antes"], ["despues", "Días de viaje después"]].map(([k, etiqueta]) => campo({ id: `p-${k}`, etiqueta, type: "number", inputmode: "numeric", min: 0, max: 7, value: "0" }))),
          h("p", { class: "nota" }, "Los días de viaje se bloquean para que nadie contrate en ellos."),
          h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Anunciar en el sitio")))),
    ];
  };
  const verFechas = () => [h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Fechas")), h("div", { class: "dos" }, h("div", {}, bloque("calendario", "Disponibilidad")), h("div", {}, bloque("conciertos", "Presentaciones que se anuncian")))];

  /* ---------- Ajustes ---------- */
  armar.cobros = () => {
    if (D.modo === "sin_llave") return h("p", {}, "El sitio no está conectado a Stripe, así que no puede cobrar. Falta poner la llave de Stripe en Cloudflare.");
    if (D.modo === "prueba") return h("p", {}, "Están abiertos en modo de prueba: se puede recorrer todo el pago, pero no se mueve dinero. Al conectar la cuenta real quedan apagados hasta que los enciendas aquí.");
    return [
      h("p", {}, D.cobros ? "Están encendidos. Cualquiera puede dejar propina y tus clientes pagan su anticipo en línea." : "Están apagados. No se puede dejar propina ni pagar anticipos en línea; el sitio manda a WhatsApp. Los saldos ya facturados sí se pueden pagar."),
      h("div", { class: "acciones" }, h("button", { type: "button", class: D.cobros ? "boton-claro" : "boton", "data-foco": "cobros", onclick: (e) => cambiarCobros(!D.cobros, "cobros", e.currentTarget) }, D.cobros ? "Apagar cobros" : "Encender cobros")),
    ];
  };

  const MONEDAS = { mxn: "En pesos", usd: "En dólares", eur: "En euros" };
  const PROPINA = { mxn: { omision: [10000, 20000, 50000, 100000], min: 6000, max: 1000000 }, usd: { omision: [500, 1000, 2000, 5000], min: 300, max: 50000 }, eur: { omision: [500, 1000, 2000, 5000], min: 300, max: 50000 } };
  const CUATRO = [0, 1, 2, 3];
  armar.cantidades = () => {
    const actuales = D.ajustes?.propina || {}, valor = (m, i) => cifra((actuales[m]?.length === 4 ? actuales[m] : PROPINA[m].omision)[i]);
    const grupo = ([m, nombre]) => h("fieldset", { class: "cuatro" }, h("legend", {}, nombre), CUATRO.map((i) => h("div", { class: "campo" }, h("label", { class: "oculto", for: `${m}${i}` }, `${nombre}, cantidad ${i + 1}`), h("input", { id: `${m}${i}`, name: `${m}${i}`, inputmode: "decimal", autocomplete: "off", value: valor(m, i), "aria-describedby": `${m}-falla`, oninput: (e) => { e.currentTarget.removeAttribute("aria-invalid"); $(`#${m}-falla`).hidden = true; } }))), h("p", { class: "falla", id: `${m}-falla`, hidden: true }));
    return h("form", { novalidate: true, class: "formulario", onsubmit(e) {
      e.preventDefault();
      const f = e.currentTarget.elements, propina = {};
      let primero = null;
      for (const m of Object.keys(MONEDAS)) {
        const { min, max } = PROPINA[m], nota = $(`#${m}-falla`), fuera = (n) => n == null || n < min || n > max;
        propina[m] = CUATRO.map((i) => { const c = f[`${m}${i}`], n = centavos(c.value); if (fuera(n)) { c.setAttribute("aria-invalid", "true"); primero ||= c; } else c.removeAttribute("aria-invalid"); return n; });
        const mal = propina[m].some(fuera), iguales = !mal && new Set(propina[m]).size < 4;
        nota.textContent = mal ? `Cada cantidad va de ${dinero(min, m)} a ${dinero(max, m)}.` : iguales ? "Pon cuatro cantidades distintas." : ""; nota.hidden = !nota.textContent;
        if (iguales) primero ||= f[`${m}0`];
        propina[m].sort((a, b) => a - b);
      }
      if (primero) { quitarResultado("cantidades"); return primero.focus(); }
      guardar("cantidades", $("button[type=submit]", e.currentTarget), () => api("POST", "ajustes", { propina }), "Guardado. El sitio ya sugiere estas cantidades.");
    } }, h("p", { class: "nota" }, "Son las cuatro cantidades que ve quien va a dejar propina, según su moneda. También puede escribir otra."), Object.entries(MONEDAS).map(grupo), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Guardar cantidades")));
  };

  /* ---------- Precios para reservar en línea ---------- */
  const FORMATOS = { solo: "Solo", duo: "Dúo", banda: "Con banda" };
  const ZONAS = { costa: ["Costa de Oaxaca", "mxn"], mexico: ["Resto de México", "mxn"], europa: ["Europa", "eur"] };
  const POR_FORMATO = { horas: ["Horas", 12, "Escribe cuántas horas son, de 1 a 12 y sin fracciones."], musicos: ["Músicos, contando a Vicente", 15, "Escribe cuántos músicos son, de 1 a 15."] };
  const CAMBIO = { usd: "Un dólar, en pesos", eur: "Un euro, en pesos" };
  const PRECIO_MAXIMO = 50_000_000, COBRO_MAXIMO = 99_999_999, COBRO_MINIMO = { mxn: 1000, usd: 50, eur: 50 };
  const cambioBien = (n) => n >= 500 && n <= 10000;
  /* La misma cuenta que hace el servidor: pasa por pesos y redondea hacia arriba a decenas, solo con enteros. */
  function enOtraMoneda(precio, de, a, cambio) {
    if (de === a) return precio;
    const arriba = precio * (de === "mxn" ? 100 : cambio[de]), decena = (a === "mxn" ? 100 : cambio[a]) * 1000, resto = arriba % decena;
    return ((arriba - resto) / decena + (resto ? 1 : 0)) * 1000;
  }
  const seCobra = (total, m) => total >= 2 * COBRO_MINIMO[m] && total <= COBRO_MAXIMO; // se cobra en dos mitades

  function comoVanPrecios() {
    if (!D.ajustes?.tarifas) return `${D.modo === "prueba" ? "Aún no guardas precios. En modo de prueba el sitio usa los de ejemplo; con la cuenta real, la gente pregunta por WhatsApp." : "Aún no guardas precios, así que la gente pregunta por WhatsApp."} Con precios guardados y cobros encendidos, reserva y paga el 50 % ahí mismo.`;
    if (cobrosApagados() || D.modo === "sin_llave") return "Tus precios están guardados, pero los cobros están apagados: la gente sigue preguntando por WhatsApp. Al encender los cobros, reserva y paga el 50 % ahí mismo.";
    return "Con estos precios la gente reserva en el sitio y paga el 50 % ahí mismo. Si los quitas, vuelve a preguntar por WhatsApp.";
  }
  armar.tarifas = () => {
    const guardadas = D.ajustes?.tarifas || null, ejemplo = guardadas ? null : D.ajustes?.tarifas_prueba;
    const ej = (texto) => (texto == null ? null : `Ej. ${texto}`);
    const ofrecido = (k) => Object.keys(ZONAS).some((z) => guardadas?.precios[z][k] != null);
    // Un formato que no se ofrece se guarda con 1 hora y 1 músico, porque el servidor pide un número; aquí se ve vacío.
    const valorDe = (k, que) => { const x = guardadas?.formatos[k]; return !x || (!ofrecido(k) && x.horas === 1 && x.musicos === 1) ? "" : String(x[que]); };
    const casilla = (id, nombre, atributos, ...debajo) => h("td", {}, h("div", { class: "campo" }, h("label", { class: "oculto", for: id }, nombre), h("input", { id, name: id, autocomplete: "off", ...atributos }), debajo));
    const grupo = (id, titulo, celdas) => h("tbody", {}, h("tr", {}, h("th", { scope: "rowgroup", colspan: 3 }, titulo)), h("tr", {}, celdas), h("tr", {}, h("td", { class: "aviso", colspan: 3 }, h("p", { class: "falla", id: `${id}-falla`, hidden: true }))));
    const f = h("form", { novalidate: true, class: "formulario" },
      h("table", { class: "precios" },
        h("thead", {}, h("tr", {}, Object.values(FORMATOS).map((x) => h("th", { scope: "col" }, x)))),
        Object.entries(POR_FORMATO).map(([que, [nombre]]) => grupo(que, nombre, Object.entries(FORMATOS).map(([k, x]) => casilla(`${que}-${k}`, `${nombre}: ${x}`, { inputmode: "numeric", maxlength: 2, value: valorDe(k, que), placeholder: ej(ejemplo?.formatos[k][que]), "aria-describedby": `${que}-falla` })))),
        Object.entries(ZONAS).map(([z, [zona, m]]) => grupo(z, `${zona}, ${MONEDAS[m].toLowerCase()}`, Object.entries(FORMATOS).map(([k, x]) => {
          const id = `${z}-${k}`, n = guardadas?.precios[z][k], muestra = ejemplo?.precios[z][k];
          return casilla(id, `${zona}, ${MONEDAS[m].toLowerCase()}: ${x}`, { inputmode: "decimal", maxlength: 12, value: n == null ? "" : cifra(n), placeholder: ej(muestra == null ? null : cifra(muestra)), "aria-describedby": `${id}-vista ${z}-falla` }, h("p", { class: "vista", id: `${id}-vista` }));
        })))),
      h("div", { class: "par" }, Object.entries(CAMBIO).map(([m, etiqueta]) => campo({ id: `cambio-${m}`, etiqueta, inputmode: "decimal", autocomplete: "off", maxlength: 12, value: guardadas ? cifra(guardadas.cambio[m]) : "", placeholder: ej(ejemplo && cifra(ejemplo.cambio[m])) }))),
      h("p", { class: "nota" }, "Con ese cambio se calcula el precio en las otras monedas, redondeado hacia arriba a decenas. No se actualiza solo: revísalo de vez en cuando."),
      h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Guardar precios"), guardadas && h("button", { type: "button", class: "enlace peligro", onclick: (e) => quitar(e.currentTarget) }, "Quitar precios")));
    const e = f.elements, escrito = (id) => e[id].value.trim();
    const leerCambio = () => Object.fromEntries(Object.keys(CAMBIO).map((m) => [m, tipoDeCambio(escrito(`cambio-${m}`))]));

    const vistaPrevia = () => {
      const cambio = leerCambio(), hayCambio = Object.values(cambio).every(cambioBien);
      for (const [z, [, m]] of Object.entries(ZONAS)) for (const k of Object.keys(FORMATOS)) {
        const vista = $(`#${z}-${k}-vista`, f), n = centavos(escrito(`${z}-${k}`));
        vista.replaceChildren(...(!escrito(`${z}-${k}`) ? ["No se ofrece"] : !(n > 0 && n <= PRECIO_MAXIMO) ? [] : !hayCambio ? ["Falta el cambio"]
          : Object.keys(MONEDAS).filter((x) => x !== m).map((x) => h("span", { class: "monto" }, dinero(enOtraMoneda(n, m, x, cambio), x)))));
      }
    };
    f.addEventListener("input", ({ target }) => {
      const nota = $(`#${target.id.split("-")[0]}-falla`, f);
      target.removeAttribute("aria-invalid"); if (nota) nota.hidden = true;
      vistaPrevia();
    });
    vistaPrevia();

    const mandar = (boton, tarifas, dicho) => guardar("tarifas", boton, () => api("POST", "ajustes", { tarifas }), dicho);
    const yaGuardado = () => ({ texto: `Precios guardados. ${cobrosApagados() || D.modo === "sin_llave" ? "Falta encender los cobros para que la gente reserve en el sitio." : "Ya se puede reservar en el sitio con ellos."}` });
    const quitar = (boton) => mandar(boton, null, () => ({
      texto: `Quitaste los precios. ${D.modo === "prueba" ? "En modo de prueba el sitio vuelve a usar los de ejemplo." : "La gente vuelve a preguntar por WhatsApp."}`,
      extra: () => h("button", { type: "button", class: "enlace", onclick: (x) => mandar(x.currentTarget, { formatos: guardadas.formatos, precios: guardadas.precios, cambio: guardadas.cambio }, yaGuardado) }, "Deshacer"),
    }));

    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      let primero = null;
      /* Una nota por renglón: en celular no cabe una debajo de cada casilla. */
      const renglon = (id, casos) => {
        const nota = $(`#${id}-falla`, f), mal = casos.filter(([, texto]) => texto);
        for (const [control, texto] of casos) if (texto) control.setAttribute("aria-invalid", "true"); else control.removeAttribute("aria-invalid");
        nota.textContent = mal[0]?.[1] || ""; nota.hidden = !mal.length;
        primero ||= mal[0]?.[0];
      };
      const claves = Object.keys(FORMATOS), conPrecio = (k) => Object.keys(ZONAS).some((z) => escrito(`${z}-${k}`));
      const formatos = Object.fromEntries(claves.map((k) => [k, {}])), precios = {}, cambio = leerCambio(), hayCambio = Object.values(cambio).every(cambioBien);
      for (const [que, [, tope, aviso]] of Object.entries(POR_FORMATO)) renglon(que, claves.map((k) => {
        const x = escrito(`${que}-${k}`), n = !x && !conPrecio(k) ? 1 : /^\d+$/.test(x) ? Number(x) : 0;
        formatos[k][que] = n;
        return [e[`${que}-${k}`], n >= 1 && n <= tope ? "" : aviso];
      }));
      const ninguno = !claves.some(conPrecio);
      for (const [z, [, m]] of Object.entries(ZONAS)) {
        precios[z] = {};
        renglon(z, claves.map((k) => {
          const x = escrito(`${z}-${k}`), n = x ? centavos(x) : null;
          precios[z][k] = n;
          const noCabe = n && hayCambio && Object.keys(MONEDAS).find((o) => !seCobra(enOtraMoneda(n, m, o, cambio), o));
          return [e[`${z}-${k}`], !x ? (ninguno && z === "costa" && k === "solo" ? `Escribe al menos un precio.${guardadas ? " Si ya no quieres precios en el sitio, toca «Quitar precios»." : ""}` : "")
            : n == null ? "Escribe solo la cantidad, por ejemplo 12000."
            : !seCobra(n, m) || n > PRECIO_MAXIMO ? `Cada precio va de ${dinero(2 * COBRO_MINIMO[m], m)} a ${dinero(PRECIO_MAXIMO, m)}.`
            : noCabe ? `${MONEDAS[noCabe]} queda una cantidad que no se puede cobrar en línea.` : ""];
        }));
      }
      for (const m of Object.keys(CAMBIO)) {
        const control = e[`cambio-${m}`], bien = cambioBien(cambio[m]);
        faltaEn(control, bien ? "" : cambio[m] == null ? "Escribe solo la cantidad, por ejemplo 18.45." : "Va de 5 a 100 pesos.");
        if (!bien) primero ||= control;
      }
      if (primero) { quitarResultado("tarifas"); return primero.focus(); }
      mandar($("button[type=submit]", f), { formatos, precios, cambio }, yaGuardado);
    });
    return [h("p", { id: "precios-como" }, comoVanPrecios()),
      h("p", { class: "nota" }, `Cada precio es el total que paga el cliente, con impuestos, traslado, hospedaje y comidas: así lo promete el sitio. Así lo contesta Vicente en el cuestionario. Deja vacío lo que no ofrece.${ejemplo ? " Lo que dice «Ej.» es solo un ejemplo: no se guarda." : ""}`), f];
  };

  armar.correo = () => h("form", { novalidate: true, class: "formulario", onsubmit(e) {
    e.preventDefault();
    const c = e.currentTarget.elements.publico, correo = c.value.trim();
    if (!revisar([[c, !correo || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo) ? "" : "Ese correo no está completo."]])) return;
    guardar("correo", $("button[type=submit]", e.currentTarget), () => api("POST", "ajustes", { correo }), correo ? "Guardado. Ya aparece en el sitio." : "Guardado. El sitio ya no muestra correo.");
  } }, campo({ id: "publico", etiqueta: "Correo", ayuda: "Se ve al pie del sitio y en los avisos legales. Déjalo vacío para no mostrarlo.", type: "email", autocomplete: "email", maxlength: 200, value: D.ajustes?.correo || "" }), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Guardar correo")));

  armar.cartel = () => [h("p", {}, "Una hoja con el código para que el público deje propina desde su teléfono. Imprímela o muéstrala en una pantalla cuando toque."), h("div", { class: "acciones" }, h("a", { class: "boton-claro", href: "/cartel/", target: "_blank", rel: "noopener" }, "Abrir el cartel"))];

  /* Enlace recién creado: solo se puede ver una vez, porque el servidor guarda únicamente su huella. */
  const entregar = (url, texto) => () => [h("p", { class: "direccion" }, url), h("div", { class: "acciones" }, h("a", { class: "boton", href: whatsapp(texto), ...afuera }, "Enviar por WhatsApp"), botonCopiar("Copiar enlace", url))];

  armar.cuestionario = () => {
    const enlace = D.cuestionario_enlace, q = D.cuestionario, contestadas = q ? VD_PREGUNTAS.filter((p) => VD_ENPALABRAS(p, q.respuestas?.[p.id], q.respuestas)) : [];
    const respuesta = (p) => q.respuestas[p.id], visto = (p) => respuesta(p).dato || p.dato || []; // lo que se le mostró al contestar
    const texto = () => contestadas.map((p) => [p.pregunta, ...visto(p), VD_ENPALABRAS(p, respuesta(p), q.respuestas)].join("\n")).join("\n\n");
    return [
      h("p", {}, q?.terminado ? `Vicente lo envió (${cuando(q.terminado)}).${corrigio(q) ? ` Cambió sus respuestas ${elDia(q.actualizado)}.` : ""}` : contestadas.length ? `Va en ${contestadas.length} ${contestadas.length === 1 ? "respuesta" : "respuestas"}; la última la guardó ${/^(hoy|ayer)$/.test(cuando(q.actualizado)) ? cuando(q.actualizado) : `el ${cuando(q.actualizado)}`}. Falta que lo envíe.` : `Son ${VD_PREGUNTAS.length} preguntas cortas para completar su página. Las contesta en su teléfono.`),
      contestadas.length > 0 && h("details", { class: "mas" }, h("summary", { "data-foco": "respuestas" }, "Ver respuestas"),
        h("dl", { class: "respuestas" }, contestadas.map((p) => h("div", {}, h("dt", {}, p.pregunta), visto(p).length > 0 && h("dd", { class: "nota" }, visto(p).join("\n")), h("dd", {}, VD_ENPALABRAS(p, respuesta(p), q.respuestas)), p.privado && h("dd", { class: "nota" }, "El domicilio es privado: no lo publiques.")))),
        h("div", { class: "acciones" }, botonCopiar("Copiar todas las respuestas", texto))),
      !resultados.cuestionario && h("p", { class: "nota" }, enlace?.vence < D.hoy ? `El enlace que creaste venció el ${fechaCorta(enlace.vence)}. Crea otro para que Vicente entre; sus respuestas siguen guardadas.` : enlace ? `El enlace que ya creaste ${enlace.vence ? `sirve hasta el ${fechaCorta(enlace.vence)}` : "sigue abierto"}. Si creas otro, ese deja de servir. Sus respuestas siguen guardadas.` : "El enlace sirve 60 días. Las respuestas se guardan solas."),
      h("div", { class: "acciones" }, h("button", { type: "button", class: contestadas.length ? "boton-claro" : "boton", "data-foco": "q-crear", async onclick(e) {
        const b = e.currentTarget;
        await trabajando(b, async () => {
          try {
            const r = await api("POST", "cuestionario", {}), url = completo(r.url);
            D.cuestionario_enlace = { vence: r.vence };
            resultado("cuestionario", `Enlace listo. Mándaselo a Vicente. Sirve hasta el ${fechaCorta(r.vence)}.`, { extra: entregar(url, `Hola, Vicente. Te paso las preguntas para completar tu página. Son ${VD_PREGUNTAS.length}, se guardan solas y puedes hacerlas en partes. El enlace es solo para ti: ${url}`) });
          } catch (x) { if (x.codigo !== "sesion") resultadoSinBorrar("cuestionario", explicar(x)); }
        });
      } }, q || enlace ? "Crear otro enlace" : "Crear enlace para Vicente"),
        enlace && h("button", { type: "button", class: "enlace peligro", "data-foco": "q-cerrar", async onclick(e) {
          const b = e.currentTarget;
          if (await confirmar("¿Cerrar el enlace del cuestionario?", "Vicente ya no podrá abrirlo. Sus respuestas se quedan aquí y puedes crear otro enlace cuando quieras.", "Sí, cerrar")) guardar("cuestionario", b, () => api("DELETE", "cuestionario", {}), "Enlace cerrado. Las respuestas siguen aquí.");
        } }, "Cerrar enlace")),
    ];
  };

  armar.dispositivos = () => {
    const faltaOtro = () => {
      $("#b-dispositivos .mas").open = true;
      resultadoSinBorrar("dispositivos", FALLAS.ultimo);
    };
    const quitar = async (d, boton) => {
      if (d.actual && D.dispositivos.length === 1) return faltaOtro();
      if (!await confirmar(d.actual ? "¿Salir en este dispositivo?" : `¿Quitar «${d.nombre}»?`, d.actual ? "Para volver a entrar vas a necesitar un enlace nuevo, creado desde otro dispositivo que siga dentro." : "Deja de entrar al panel de inmediato y para volver necesita un enlace nuevo. También dejan de servir los enlaces de acceso que nadie ha usado.", d.actual ? "Sí, salir" : "Sí, quitar")) return;
      if (!d.actual) return guardar("dispositivos", boton, () => api("DELETE", "dispositivo", { id: d.id }), `«${d.nombre}» ya no puede entrar.`);
      await trabajando(boton, async () => { try { await api("POST", "salir", {}); D = null; entrada("Saliste del panel en este dispositivo."); } catch (e) { if (e.codigo === "ultimo") faltaOtro(); else if (e.codigo !== "sesion") resultadoSinBorrar("dispositivos", explicar(e)); } });
    };
    return [
      h("ul", { class: "filas" }, D.dispositivos.map((d) => h("li", { class: "con-quitar" }, h("div", {}, h("p", {}, h("strong", {}, d.nombre)), h("p", { class: "nota" }, d.actual ? "Es este dispositivo" : `Entró por última vez: ${cuando(d.visto)}`)), h("button", { type: "button", class: "enlace", "aria-label": d.actual ? "Salir en este dispositivo" : `Quitar ${d.nombre}`, onclick: (e) => quitar(d, e.currentTarget) }, d.actual ? "Salir" : "Quitar")))),
      h("details", { class: "mas" }, h("summary", { "data-foco": "dar" }, "Dar acceso a otro dispositivo"),
        h("form", { novalidate: true, class: "formulario", onsubmit(e) {
          e.preventDefault();
          const f = e.currentTarget, c = f.elements.quien, nombre = c.value.trim();
          if (!revisar([[c, nombre ? "" : "Escribe de quién es."]])) return;
          trabajando($("button[type=submit]", f), async () => {
            try {
              const url = completo((await api("POST", "acceso", { nombre })).url);
              resultado("dispositivos", `Enlace listo para «${nombre}». Sirve una sola vez y vence en 24 horas. Ábrelo en el dispositivo que va a entrar.`, { extra: entregar(url, `Este enlace te da acceso al panel de Vicente Diablo. Sirve una sola vez y vence en 24 horas: ${url}`) });
            } catch (x) { if (x.codigo !== "sesion") resultadoSinBorrar("dispositivos", explicar(x)); }
          });
        } }, campo({ id: "quien", etiqueta: "¿De quién es?", ayuda: "Por ejemplo: iPhone de Vicente. Quien entre puede ver y cambiar todo lo de este panel.", maxlength: 60, autocomplete: "off" }), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Crear enlace de acceso")))),
    ];
  };

  const verAjustes = () => [
    h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Ajustes")),
    h("div", { class: "ajustes" }, bloque("cobros", "Cobros en línea"), bloque("tarifas", "Precios para reservar en línea"), bloque("cantidades", "Propinas sugeridas"), bloque("cartel", "Cartel con código QR"), bloque("cuestionario", "Cuestionario de Vicente"), bloque("correo", "Correo público"), bloque("dispositivos", "Quién puede entrar")),
    h("p", { class: "salida" }, h("a", { href: "/", target: "_blank", rel: "noopener" }, "Ver el sitio")),
  ];

  /* ---------- Navegación ---------- */
  const vistas = { hoy: verHoy, contratos: verContratos, fechas: verFechas, ajustes: verAjustes };
  function pintar() {
    const [apartado, sub = ""] = location.hash.slice(1).split("/"), actual = vistas[apartado] ? apartado : "hoy";
    for (const k of Object.keys(resultados)) delete resultados[k];
    atrasado = false;
    menu.hidden = false; document.body.classList.add("dentro");
    for (const a of menu.querySelectorAll("a")) { if (a.hash === `#${actual}`) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    contenido.replaceChildren(...[
      D.modo === "prueba" && h("p", { class: "modo" }, "Modo de prueba: no es dinero real."),
      ...vistas[actual](sub)].filter(Boolean));
    contenido.className = `v-${actual}`; contenido.setAttribute("aria-busy", "false");
    document.title = `${$("h1", contenido).textContent} · Panel de Vicente Diablo`;
    return sub;
  }
  function mostrar(conFoco) {
    if (!D) return;
    const sub = pintar(), destino = sub && sub !== "nueva" && ($(`#c-${CSS.escape(sub)}`) || $(`#b-${CSS.escape(sub)}`));
    if (destino) { destino.scrollIntoView({ block: "start", behavior: "instant" }); (destino.querySelector("summary, button") || destino).focus({ preventScroll: true }); }
    else { scrollTo({ top: 0, behavior: "instant" }); if (conFoco) $("h1", contenido).focus({ preventScroll: true }); }
  }
  addEventListener("hashchange", () => {
    if (location.hash === "#contenido") return;
    const token = tomarToken();
    if (token) return D ? null : entrada("", token);
    if ($("#confirmar").open) $("#confirmar").close(); // regresó sin contestar: no se hace nada
    mostrar(true);
    ponerAlDia();
  });
  /* Con más de un minuto, los datos se leen otra vez al volver a la pantalla o al cambiar de apartado. */
  contenido.addEventListener("input", (e) => e.target.form?.setAttribute("data-escrito", ""));
  const ocupado = () => $("dialog[open], .direccion, .b-calendario .resultado, .lista-ya, form[data-escrito], [aria-busy=true]") || document.activeElement?.matches("input, select, textarea");
  let atrasado = false; // hay datos nuevos que aún no se han pintado
  async function ponerAlDia() {
    if (!D || enCurso || Date.now() - leido < 60e3) return;
    const antes = JSON.stringify(D), n = escrituras;
    let nuevos;
    try { nuevos = await api("GET", "datos"); } catch { return; /* se queda lo que ya había */ }
    if (!D || enCurso || n !== escrituras) return; // hubo un cambio mientras tanto: esta lectura ya no vale
    D = nuevos; leido = Date.now();
    atrasado ||= JSON.stringify(D) !== antes;
    if (!atrasado || ocupado()) return;
    const alto = scrollY, foco = document.activeElement, marca = foco?.dataset?.foco, titulo = foco === $("h1", contenido);
    const cual = (x) => x.dataset.foco || x.textContent, abiertos = [...contenido.querySelectorAll("details[open] > summary")].map(cual);
    pintar();
    for (const x of contenido.querySelectorAll("details > summary")) if (abiertos.includes(cual(x))) x.parentElement.open = true;
    scrollTo({ top: alto, behavior: "instant" });
    (titulo ? $("h1", contenido) : marca && $(`[data-foco="${CSS.escape(marca)}"]`, contenido))?.focus({ preventScroll: true });
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ponerAlDia(); });

  /* ---------- Entrada ---------- */
  /* El token viaja después del # y se borra de la dirección en cuanto se lee. */
  function tomarToken() {
    const x = location.hash.slice(1);
    if (!/^[A-Za-z0-9_-]{20,}$/.test(x)) return "";
    history.replaceState(null, "", location.pathname);
    return x;
  }
  function entrada(antes, token) {
    menu.hidden = true; document.body.classList.remove("dentro");
    contenido.className = "v-entrada"; contenido.setAttribute("aria-busy", "false");
    document.title = "Panel · Vicente Diablo";
    const falla = h("p", { class: "falla", role: "alert", hidden: true });
    const pedir = "Para entrar necesitas un enlace de acceso. Pídeselo a alguien que ya use el panel: lo crea en Ajustes, en «Quién puede entrar», y te lo manda.";
    contenido.replaceChildren(h("h1", { tabindex: "-1" }, "Panel de Vicente Diablo"), ...(token ? [
      h("p", {}, "Este enlace sirve una sola vez. Al entrar, este dispositivo queda con acceso y no te pide contraseña."),
      h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: (e) => trabajando(e.currentTarget, async () => {
        falla.hidden = true;
        try { await api("POST", "entrar", { token }); } catch (x) {
          if (x.codigo === "enlace") return entrada("Ese enlace ya se usó o ya venció.");
          falla.textContent = { red: "No hay conexión. Intenta de nuevo.", corte: "Se cortó la conexión. Intenta de nuevo.", ritmo: FALLAS.ritmo }[x.codigo] || "El servidor no respondió bien. Intenta de nuevo.";
          falla.hidden = false;
          return;
        }
        await abrir();
      }) }, "Entrar en este dispositivo")), falla,
    ] : [antes && h("p", {}, h("strong", {}, antes)), h("p", {}, pedir)].filter(Boolean)));
    if (antes) { $("h1", contenido).focus({ preventScroll: true }); decir(antes); }
  }
  async function abrir(token) {
    try { await traerDatos(); } catch (e) {
      if (e.codigo === "sesion") return entrada("", token);
      contenido.setAttribute("aria-busy", "false");
      return contenido.replaceChildren(h("h1", {}, "El panel no abrió"), h("p", {}, e.codigo === "red" ? "No hay conexión." : "El servidor no respondió bien. Espera un momento."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: (x) => trabajando(x.currentTarget, () => abrir(token)) }, "Intentar de nuevo")));
    }
    mostrar(false);
  }

  abrir(tomarToken());
})();
