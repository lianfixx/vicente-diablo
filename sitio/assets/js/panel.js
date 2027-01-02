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
  const DIAS_DEVUELTO = 14; // cuántos días se queda en «Por atender» una devolución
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

  const LOCAL = { es: "es-MX", en: "en-US", nl: "nl-NL", fr: "fr-FR" };
  const cifra = (centavos, idioma = "es") => new Intl.NumberFormat(LOCAL[idioma], { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centavos / 100);
  function dinero(centavos, moneda, idioma = "es") {
    const n = cifra(centavos, idioma); // en otro idioma va en un mensaje al cliente: igual que en su cotización (cotizacion.js)
    const s = moneda === "eur" ? "€" : moneda === "usd" ? (idioma === "fr" ? "$US" : "US$") : idioma === "es" ? "$" : idioma === "fr" ? "$MX" : "MX$";
    if (idioma === "fr") return `${n}\u00a0${s}`;
    if (idioma === "nl") return `${s}\u00a0${n}`;
    return `${s}${n}${moneda === "mxn" && idioma === "es" ? "\u00a0MXN" : ""}`;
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
  /* Varios días dentro de una frase, después de «el»: «viernes 19, sábado 20 y domingo 21 de febrero» o «viernes 5 de marzo y 25 días más». */
  function losDias(fechas) {
    if (fechas.length < 2) return fechaCorta(fechas[0]);
    if (fechas.length > 4) return `${fechaCorta(fechas[0])} y ${fechas.length - 1} días más`;
    return enLista(fechas.map((f, i) => {
      const sigue = fechas[i + 1] || "", anio = f.slice(0, 4); // el mes y el año se dicen una vez, al final de los suyos
      return `${conFormato(f, { weekday: "long" })} ${Number(f.slice(8))}${sigue.slice(0, 7) === f.slice(0, 7) ? "" : ` de ${conFormato(f, { month: "long" })}`}${anio === D.hoy.slice(0, 4) || sigue.slice(0, 4) === anio ? "" : ` de ${anio}`}`;
    }));
  }
  const fechasDe = (c) => c.fechas || [c.fecha], ultimo = (c) => fechasDe(c).slice(-1)[0], varios = (c) => fechasDe(c).length > 1;
  const elDe = (c) => losDias(fechasDe(c));
  const enlaceSeguro = (u) => (/^https:\/\//.test(u || "") ? u : "");
  const completo = (u) => { try { return new URL(u, location.origin).href; } catch { return ""; } };
  /*
   * Número como lo pide wa.me: clave de país y dígitos. A los de 10 dígitos se les pone la de México.
   * Si trae «+» o «00», la clave ya viene. Vacío si no parece un número completo: mejor elegir el contacto que escribirle a otra persona.
   */
  function numeroWhatsapp(telefono) {
    const s = String(telefono || "").replace(/\(0\)/g, "").replace(/[\s,;(]*(?<![a-z])(ext(ensi[oó]n)?|int|x|#)[.:]?\s*\d{1,6}\)?\s*$/i, ""), n = s.replace(/\D/g, "");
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
    devuelto: "Ya se le devolvió el anticipo y no queda nada pagado que llevar a otra fecha. Hazle una cotización nueva.",
    estado: "Eso cambió mientras lo veías. Recarga la página y revisa cómo quedó.",
    stripe: "Stripe no respondió y el cambio no se hizo. Intenta de nuevo en un momento.",
    ultimo: "Es el único dispositivo con acceso. Antes de salir, dale acceso a otro.",
    no_encontrada: "Eso ya se había borrado. Recarga la página para ver cómo quedó.",
    aviso: "El aviso no salió. Espera un momento e intenta de nuevo.",
    sin_registro: "Este aparato ya no tenía los avisos activos. Vuelve a tocar «Avisarme aquí».",
    lleno: "Ya hay ocho aparatos con avisos. Quítalos en uno para activarlos aquí.",
  };
  const explicar = (e) => (e.datos?.campos?.includes?.("tarifas") ? "No se guardó. Hay un precio, unas horas o un cambio que no se puede usar. Revísalos e intenta de nuevo." : FALLAS[e.codigo]) || "No se guardó. Espera un momento e intenta de nuevo.";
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
  const ARRIBA = ["atencion", "lista", "propinas", "propuestas"]; // listas largas: el resultado va antes, donde se alcanza a ver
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
        const dijo = typeof dicho === "function" ? dicho(r) : dicho, d = typeof dijo === "string" ? { texto: dijo } : dijo;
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

  /* Devuelve true, false o, si se da una segunda opción y es la elegida, «otra». */
  function confirmar(titulo, texto, si, otra) {
    const d = $("#confirmar"), volver = document.activeElement;
    $("#confirmar-titulo").textContent = titulo; $("#confirmar-texto").textContent = texto; $("#confirmar-si").textContent = si;
    return new Promise((listo) => {
      let r = false;
      // Un doble clic en la pregunta anterior no contesta esta.
      const abierto = Date.now(), contestar = (valor) => (e) => { if (e?.detail > 1 && Date.now() - abierto < 700) return; r = valor; d.close(); };
      $("#confirmar-si").onclick = contestar(true);
      $("#confirmar-no").onclick = () => d.close();
      const mas = Object.entries(typeof otra === "string" ? { otra } : otra || {}).map(([valor, texto]) => h("button", { type: "button", class: "boton-claro", id: `confirmar-${valor}`, onclick: contestar(valor) }, texto));
      $("#confirmar-si").after(...mas);
      d.onclose = () => { mas.forEach((b) => b.remove()); volver?.focus?.(); listo(r); };
      d.showModal();
      $("#confirmar-no").focus();
    });
  }

  /* ---------- Contratos: estado en palabras y mensajes ---------- */
  const doble = (c) => c.id.startsWith("doble-"); // segundo pago de una misma cotización: el servidor lo anota aparte
  const pagoEnStripe = (c, pago = c.pago) => enStripe(pago ? `payments/${encodeURIComponent(pago)}` : "payments");
  const facturaEnStripe = (c) => enStripe(`invoices/${encodeURIComponent(c.factura)}`);
  const saldoDe = (c) => c.saldo ?? c.total - c.anticipo;
  /* Al contrato en pie o al que se canceló a última hora y se dejó por cobrar. */
  const enPie = (c) => (c.devuelto || 0) < c.anticipo && c.disputa_estado !== "lost"; // el anticipo no se devolvió ni se perdió con el banco
  const debe = (c) => saldoDe(c) > 0 && !c.saldo_pagado && ((c.estado === "apartada" && enPie(c)) || (c.estado === "cancelada" && c.por_cobrar === 1));
  const bloqueoDe = (f) => D.bloqueos.find((b) => b.fecha === f);
  const motivoDe = (f) => D.bloqueos.find((b) => b.fecha === f && !b.abierto); // cerrado para todos
  const enEuropa = (f) => D.bloqueos.find((b) => b.fecha === f && b.abierto === "europa"); // solo se vende allá
  /* El contrato pagado que tiene ese día; `suyo` es el que se está cambiando y no cuenta. */
  const vendida = (f, suyo) => D.cotizaciones.find((c) => c.id !== suyo && /apartada|liquidada/.test(c.estado) && fechasDe(c).includes(f));
  const noSePueden = (fechas, suyo) => fechas.filter((f) => motivoDe(f) || vendida(f, suyo)); // los que ya no se pueden vender
  const tocaEn = (f) => D.conciertos.find((c) => c.fecha === f);
  /* Contrato pagado por el que ese día se viaja. En el sitio aparece ocupado; una cotización del panel sí se puede hacer. */
  const viajeDe = (f) => D.cotizaciones.find((c) => D.viaje?.[c.region] && /apartada|liquidada/.test(c.estado) && fechasDe(c).some((x) => { const n = Math.abs(faltan(x) - faltan(f)); return n > 0 && n <= D.viaje[c.region]; }));
  /* Lo que conviene saber de unos días al cotizarlos o ponérselos a un contrato: primero los que ya no se pueden vender. */
  function avisosDe(fechas, suyo, conNombre = fechas.length > 1) { // conNombre: dice cuál día es, porque hay otros
    const suyos = fechas.filter(esFecha), cual = (dias) => (conNombre ? `El ${losDias(dias)}` : "Ese día"), verbo = (dias, uno, mas) => (dias.length > 1 ? mas : uno);
    /** Junta los días que dicen lo mismo, para no repetir un renglón por cada uno. */
    const juntos = (buscar, dice) => {
      const grupos = new Map();
      for (const f of suyos) { const x = buscar(f); if (x) grupos.set(x.id || "", [...(grupos.get(x.id || "") || []), f]); }
      return [...grupos.values()].map((dias) => dice(dias, buscar(dias[0])));
    };
    return [
      ...juntos((f) => vendida(f, suyo), (d, c) => `${cual(d)} ya ${verbo(d, "está apartado", "están apartados")} por ${c.nombre}.`),
      ...juntos((f) => !vendida(f, suyo) && motivoDe(f), (d) => `${cual(d)} ${verbo(d, "está bloqueado", "están bloqueados")} en Fechas.`),
      ...juntos(tocaEn, (d, x) => `${cual(d)} Vicente toca en ${x.lugar}${x.hora ? ` a las ${x.hora}` : ""}.`),
      ...juntos(enEuropa, (d) => `${cual(d)} Vicente está en Europa.`),
      ...juntos(viajeDe, (d, c) => `${cual(d)} viaja por el contrato de ${c.nombre}.`),
    ];
  }
  // La regla completa la aplica el servidor (`ocupada`); aquí se suma lo que se acaba de cambiar en la pantalla.
  const ocupadaPorOtro = (c) => c.estado === "pendiente" && !!(c.ocupada || noSePueden(fechasDe(c)).length || (c.origen === "sitio" && tocaEn(c.fecha)));
  const porPagar = (c) => c.estado === "pendiente" && c.fecha >= D.hoy && !ocupadaPorOtro(c);
  const vigente = (c) => c.estado === "pendiente" && c.fecha >= D.hoy && !c.caducada; // su enlace todavía sirve para pagar
  const delSitio = (c) => c.origen === "sitio" && c.estado === "pendiente"; // la persona llenó la reserva en el sitio y no terminó de pagar
  /* Igual que el servidor: los datos de alguien se borran cuando su contrato ya no hace falta para nada. */
  const BORRADOS = "Datos borrados";
  const seOlvida = (c) => c.nombre !== BORRADOS && !debe(c) && !(c.falta_devolver > 0 || (c.estado === "cancelada" && c.compensar > 0)) && !movimientos(c).some(porContestar) && ((c.estado === "cancelada" && (!c.pago || doble(c) || ultimo(c) < D.hoy)) || (c.estado === "liquidada" && ultimo(c) < D.hoy));
  const digitos = (t) => String(t || "").replace(/\D/g, "").slice(-10); // sin la clave de país: a veces la escriben y a veces no
  /* Reservó dos veces en el sitio y pagó una: quien ocupa la fecha es la misma persona. Devuelve la que pagó. */
  function suOtraReserva(c) {
    const v = delSitio(c) && vendida(c.fecha);
    return v && ((c.correo && c.correo === v.correo) || (digitos(c.telefono) && digitos(c.telefono) === digitos(v.telefono))) ? v : null;
  }
  /* La factura del saldo sale sola al pagarse el anticipo; si a los 10 minutos no ha salido, hay que mandarla. */
  const sinFactura = (c) => debe(c) && !c.fuera && !c.factura_url && Date.now() - Date.parse(c.anticipo_pagado) > 6e5;
  /* Lo que pasó en Stripe después de un pago. Una propina tiene uno; un contrato, el del anticipo y el del saldo. */
  const movimientos = (x) => [["", "el anticipo"], ["saldo_", "el saldo"]].slice(0, x.importe ? 1 : 2)
    .map(([de, que]) => ({ x, que, pago: x[`${de}pago`], devuelto: x[`${de}devuelto`] || 0, estado: x[`${de}disputa_estado`] || "", vence: x[`${de}disputa_vence`] }));
  const porContestar = (m) => /needs_response$/.test(m.estado);
  const EN_DISPUTA = { under_review: "el banco revisa la reclamación", won: "el banco te dio la razón", lost: "el banco le devolvió el dinero", warning_closed: "el banco cerró la reclamación", prevented: "el banco cerró la reclamación" };
  const despues = (m) => [m.devuelto > 0 && `, devuelto ${dinero(m.devuelto, m.x.moneda)}`, m.estado && `, ${porContestar(m) ? "un banco lo reclama" : EN_DISPUTA[m.estado.replace(/^(warning|appeal)_(?=under)/, "")] || "hay una reclamación en Stripe"}`].filter(Boolean).join("");
  /* Lo que quedó de un pago: nada si el banco le dio la razón a quien pagó. */
  const quedo = (importe, m) => (m.estado === "lost" ? 0 : importe - m.devuelto);
  function estadoDe(c) {
    if (debe(c) && c.estado === "cancelada") return ["Cancelada, saldo por cobrar", "mal"];
    if (c.estado === "cancelada" && (c.falta_devolver > 0 || c.compensar > 0)) return [c.falta_devolver > 0 ? "Cancelada, falta devolverle" : "Cancelada, falta pagarle", "mal"];
    if (c.estado === "cancelada" && c.por_cobrar === 1) return ["Cancelada, saldo pagado", "apagado"];
    if (c.estado === "cancelada") return [doble(c) ? "Pago de más, ya cerrado" : "Cancelada", "apagado"];
    if (c.estado === "conflicto") return [doble(c) ? "Pagó dos veces" : "Pagó, pero la fecha no quedó apartada", "mal"];
    if (c.estado === "liquidada" || (c.estado === "apartada" && saldoDe(c) <= 0)) return ["Pagado completo", "bien"];
    if (c.estado === "apartada") {
      const apartada = varios(c) ? "Fechas apartadas" : "Fecha apartada";
      return c.factura_vence && c.factura_vence < D.hoy ? [`${apartada}, saldo vencido`, "mal"] : [`${apartada}, saldo por pagar`, "camisa"];
    }
    if (c.fecha < D.hoy) return ["La fecha pasó sin que pagara", "apagado"];
    if (suOtraReserva(c)) return ["Ya apartó esta fecha con otra reserva", "apagado"];
    if (ocupadaPorOtro(c)) return [varios(c) ? "Uno de sus días ya no está libre" : "Esa fecha ya no está libre", "apagado"];
    return c.vale && c.caducada ? [`Venció el ${fechaCorta(c.vale)} sin que pagara`, "apagado"] : ["Falta que pague el anticipo", ""];
  }
  const MENSAJES = {
    es: { nueva: "Hola, {nombre}. Esta es la cotización de Vicente Diablo para el {fecha}. Ahí ves el detalle y puedes apartar la fecha. {url}",
      recordar: "Hola, {nombre}. Tu fecha con Vicente Diablo, el {fecha}, se aparta con el anticipo de {monto}. Puedes pagarlo aquí. {url}",
      saldo: "Hola, {nombre}. El saldo de {monto} de la presentación de Vicente Diablo vence el {vence}. Puedes pagarlo aquí. {url}",
      saldoVencido: "Hola, {nombre}. El saldo de {monto} de la presentación de Vicente Diablo venció el {vence}. Puedes pagarlo aquí. {url}",
      saldoFuera: "Hola, {nombre}. Falta el saldo de {monto} de la presentación de Vicente Diablo, que se paga a más tardar el {vence}. Aquí ves el detalle. {url}",
      sitio: "Hola, {nombre}. Gracias por querer a Vicente Diablo en tu evento del {fecha}. La fecha se aparta con el anticipo de {monto}. Si tienes alguna duda, escríbenos por aquí. Puedes terminar tu reserva en este enlace. {url}",
      caducada: "Hola, {nombre}. Gracias por querer a Vicente Diablo en tu evento del {fecha}. Tu reserva quedó sin pagar y su enlace ya no sirve. ¿Quieres que te mandemos una cotización nueva?",
      vencida: "Hola, {nombre}. La cotización de Vicente Diablo para el {fecha} ya venció. ¿Quieres que te mandemos una nueva?",
      pagada: "Hola, {nombre}. Tu pago llegó y Vicente Diablo ya tiene apartado el {fecha} para ti. Si quieres contarnos algo más del evento, escríbenos por aquí.",
      cambio: "Hola, {nombre}. La presentación de Vicente Diablo quedó para el {fecha}{hora}, en {lugar}. Lo que ya pagaste se conserva. Aquí ves el detalle. {url}",
      cancelada: "Hola, {nombre}. La presentación de Vicente Diablo del {fecha} quedó cancelada. Aquí ves el detalle y qué pasa con lo que pagaste. {url}",
      otraFecha: "Hola, {nombre}. Gracias por querer a Vicente Diablo en tu evento del {fecha}. Esa fecha ya no está disponible. ¿Quieres que busquemos otra?",
      otroDia: "Hola, {nombre}. Uno de los días que pediste con Vicente Diablo ya no está disponible. ¿Quieres que busquemos otro?" },
    en: { nueva: "Hello, {nombre}. This is the Vicente Diablo quote for {fecha}. You can see the details and hold the date here. {url}",
      recordar: "Hello, {nombre}. Your date with Vicente Diablo, {fecha}, is held once the {monto} deposit is paid. You can pay it here. {url}",
      saldo: "Hello, {nombre}. The {monto} balance for Vicente Diablo’s performance is due by {vence}. You can pay it here. {url}",
      saldoVencido: "Hello, {nombre}. The {monto} balance for Vicente Diablo’s performance was due on {vence}. You can pay it here. {url}",
      saldoFuera: "Hello, {nombre}. The {monto} balance for Vicente Diablo’s performance is still open, and it’s due by {vence}. You can see the details here. {url}",
      sitio: "Hello, {nombre}. Thank you for wanting Vicente Diablo at your event on {fecha}. The date is held once the {monto} deposit is paid. If you have any questions, just write here. You can finish your booking at this link. {url}",
      caducada: "Hello, {nombre}. Thank you for wanting Vicente Diablo at your event on {fecha}. Your booking wasn’t paid and its link no longer works. Would you like us to send you a new quote?",
      vencida: "Hello, {nombre}. The Vicente Diablo quote for {fecha} has expired. Would you like us to send you a new one?",
      pagada: "Hello, {nombre}. Your payment arrived and Vicente Diablo is holding {fecha} for you. If there’s anything else we should know about the event, just write here.",
      cambio: "Hello, {nombre}. Vicente Diablo’s performance is now set for {fecha}{hora}, {lugar}. What you’ve already paid still counts. You can see the details here. {url}",
      cancelada: "Hello, {nombre}. Vicente Diablo’s performance on {fecha} has been canceled. Here you can see the details and what happens with what you paid. {url}",
      otraFecha: "Hello, {nombre}. Thank you for wanting Vicente Diablo at your event on {fecha}. That date is no longer available. Would you like us to look for another one?",
      otroDia: "Hello, {nombre}. One of the days you asked for with Vicente Diablo is no longer available. Would you like us to look for another one?" },
    nl: { nueva: "Hallo {nombre}. Dit is de offerte van Vicente Diablo voor {fecha}. Hier zie je de details en kun je de datum vastleggen. {url}",
      recordar: "Hallo {nombre}. Je datum met Vicente Diablo, {fecha}, ligt vast zodra de aanbetaling van {monto} binnen is. Je betaalt hier. {url}",
      saldo: "Hallo {nombre}. Het restbedrag van {monto} voor het optreden van Vicente Diablo betaal je uiterlijk {vence}. Dat kan hier. {url}",
      saldoVencido: "Hallo {nombre}. Het restbedrag van {monto} voor het optreden van Vicente Diablo had op {vence} betaald moeten zijn. Betalen kan hier. {url}",
      saldoFuera: "Hallo {nombre}. Het restbedrag van {monto} voor het optreden van Vicente Diablo staat nog open. Je betaalt het uiterlijk {vence}. Hier zie je de details. {url}",
      sitio: "Hallo {nombre}. Leuk dat je Vicente Diablo op {fecha} wilt laten spelen. De datum ligt vast zodra de aanbetaling van {monto} binnen is. Heb je een vraag, stel die gerust hier. Je rondt je boeking af via deze link. {url}",
      caducada: "Hallo {nombre}. Leuk dat je Vicente Diablo op {fecha} wilt laten spelen. Je boeking is niet betaald en de link werkt niet meer. Zullen we je een nieuwe offerte sturen?",
      vencida: "Hallo {nombre}. De offerte van Vicente Diablo voor {fecha} is verlopen. Zullen we je een nieuwe sturen?",
      pagada: "Hallo {nombre}. Je betaling is binnen en Vicente Diablo houdt {fecha} voor je vrij. Wil je nog iets over het evenement vertellen, stuur dan gerust een bericht.",
      cambio: "Hallo {nombre}. Het optreden van Vicente Diablo staat nu op {fecha}{hora}, {lugar}. Wat je al hebt betaald, blijft staan. Hier zie je de details. {url}",
      cancelada: "Hallo {nombre}. Het optreden van Vicente Diablo op {fecha} gaat niet door. Hier zie je de details en wat er met je betaling gebeurt. {url}",
      otraFecha: "Hallo {nombre}. Leuk dat je Vicente Diablo op {fecha} wilt laten spelen. Die datum is niet meer vrij. Zullen we samen een andere zoeken?",
      otroDia: "Hallo {nombre}. Een van de dagen die je met Vicente Diablo wilde, is niet meer vrij. Zullen we samen een andere zoeken?" },
    fr: { nueva: "Bonjour {nombre}. Voici le devis de Vicente Diablo pour le {fecha}. Vous y trouvez le détail et vous pouvez réserver la date. {url}",
      recordar: "Bonjour {nombre}. Votre date avec Vicente Diablo, le {fecha}, est réservée dès que l’acompte de {monto} est payé. Vous pouvez le payer ici. {url}",
      saldo: "Bonjour {nombre}. Le solde de {monto} pour le concert de Vicente Diablo est à payer au plus tard le {vence}. Vous pouvez le payer ici. {url}",
      saldoVencido: "Bonjour {nombre}. Le solde de {monto} pour le concert de Vicente Diablo était à payer au plus tard le {vence}. Vous pouvez le payer ici. {url}",
      saldoFuera: "Bonjour {nombre}. Il reste le solde de {monto} pour le concert de Vicente Diablo, à payer au plus tard le {vence}. Vous trouvez le détail ici. {url}",
      sitio: "Bonjour {nombre}. Merci de vouloir Vicente Diablo à votre événement du {fecha}. La date est réservée dès que l’acompte de {monto} est payé. Si vous avez une question, écrivez-nous ici. Vous pouvez terminer votre réservation avec ce lien. {url}",
      caducada: "Bonjour {nombre}. Merci de vouloir Vicente Diablo à votre événement du {fecha}. Votre réservation n’a pas été payée et son lien ne fonctionne plus. Voulez-vous que nous vous envoyions un nouveau devis ?",
      vencida: "Bonjour {nombre}. Le devis de Vicente Diablo pour le {fecha} a expiré. Voulez-vous que nous vous en envoyions un nouveau ?",
      pagada: "Bonjour {nombre}. Votre paiement est arrivé et Vicente Diablo vous réserve le {fecha}. Si vous voulez nous en dire plus sur l’événement, écrivez-nous ici.",
      cambio: "Bonjour {nombre}. Le concert de Vicente Diablo est maintenant prévu le {fecha}{hora}, {lugar}. Ce que vous avez déjà payé reste valable. Vous trouvez le détail ici. {url}",
      cancelada: "Bonjour {nombre}. Le concert de Vicente Diablo du {fecha} est annulé. Vous trouvez ici le détail et ce que devient ce que vous avez payé. {url}",
      otraFecha: "Bonjour {nombre}. Merci de vouloir Vicente Diablo à votre événement du {fecha}. Cette date n’est plus disponible. Voulez-vous que nous en cherchions une autre ?",
      otroDia: "Bonjour {nombre}. L’un des jours que vous vouliez avec Vicente Diablo n’est plus disponible. Voulez-vous que nous en cherchions un autre ?" },
  };
  const A_LAS = { es: " a las ", en: " at ", nl: " om ", fr: " à " };
  function mensaje(c, tipo) {
    const i = MENSAJES[c.idioma] ? c.idioma : "es";
    const saldo = tipo === "saldo", vencido = saldo && !c.fuera && c.factura_vence < D.hoy;
    // El saldo va con la dirección del sitio: la de la factura en Stripe caduca.
    const v = { nombre: c.nombre, lugar: c.lugar, fecha: varios(c) ? c.dicho : fechaLarga(c.fecha, i), hora: c.hora ? A_LAS[i] + c.hora : "", vence: fechaLarga(c.factura_vence, i), monto: dinero(saldo ? saldoDe(c) : c.anticipo, c.moneda, i), url: completo(saldo && !c.fuera ? `/api/saldo?c=${encodeURIComponent(c.id)}` : c.url) };
    return MENSAJES[i][vencido ? "saldoVencido" : saldo && c.fuera ? "saldoFuera" : tipo === "otraFecha" && varios(c) ? "otroDia" : tipo].replace(/\{(\w+)\}/g, (_, k) => v[k]);
  }
  /* Lo que toca decirle a quien no ha pagado; a un enlace que ya no sirve no se le manda. */
  const pendienteDe = (c) => (c.caducada ? (delSitio(c) ? "caducada" : "vencida") : delSitio(c) ? "sitio" : "recordar");
  const ASUNTO = { es: "Tu cotización de Vicente Diablo", en: "Your quote for Vicente Diablo", nl: "Je offerte voor Vicente Diablo", fr: "Votre devis pour Vicente Diablo" };
  const conCorreo = (a, asunto, texto) => `mailto:${encodeURIComponent(a).replace("%40", "@")}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
  /*
   * Los botones para escribirle a un cliente. El correo va primero: es por donde la página promete contestar, y WhatsApp enseña el número
   * de quien responde. Sin correo queda WhatsApp, que pide elegir el contacto si tampoco dejó teléfono.
   */
  function escribirle(c, tipo, dice, clase = "enlace") {
    const texto = mensaje(c, tipo), asunto = delSitio(c) || /^(pagada|cambio|cancelada|saldo)$/.test(tipo) ? "Vicente Diablo" : ASUNTO[c.idioma] || ASUNTO.es;
    const wa = h("a", { class: c.correo && clase === "boton" ? "boton-claro" : clase, href: whatsapp(texto, c.telefono), ...afuera }, `${dice} por WhatsApp`);
    if (!c.correo) return [wa];
    const correo = h("a", { class: clase, href: conCorreo(c.correo, asunto, texto) }, `${dice} por correo`);
    return c.telefono ? [correo, wa] : [correo];
  }
  const avisoClave = (c) => (claveDudosa(c) ? " Su teléfono no trae la clave de país y aquí se le puso la de México. Revísalo antes de escribirle." : "");

  /* ---------- Hoy ---------- */
  const cobrosApagados = () => D.modo === "real" && !D.cobros;
  const nadiePaga = () => cobrosApagados() || D.modo === "sin_llave";
  const sinCobro = () => nadiePaga() && h("p", { class: "nota" }, "Los cobros están apagados. Tu cliente verá el detalle, pero todavía no podrá pagar en línea. Si te paga por transferencia, márcalo en su contrato y la fecha queda apartada. ", h("a", { href: "#ajustes/cobros" }, "Ir a Cobros en línea"));
  async function mandarFactura(c, id, boton) {
    await trabajando(boton, async () => {
      try {
        const salio = await api("POST", "factura", { id: c.id }).catch((e) => { if (e.codigo !== "estado") throw e; });
        await releer();
        resultado(id, salio ? `Se mandó la factura del saldo a ${c.nombre}. Le llega por correo.` : `Ya no hacía falta mandarla porque el contrato de ${c.nombre} cambió.`);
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
  /* Transferencia, depósito o efectivo: aparta la fecha o cierra el saldo igual que un pago en línea. */
  async function pagoPorFuera(c, que, id, boton) {
    const anticipo = que === "anticipo", monto = dinero(anticipo ? c.anticipo : saldoDe(c), c.moneda);
    if (!await confirmar(`¿${c.nombre} ya te pagó ${monto}?`, anticipo ? `Se anota que pagó el anticipo por transferencia, depósito o efectivo. El ${elDe(c)} ${varios(c) ? "quedan apartados" : "queda apartado"} y su enlace ya no cobra.` : `Se anota que pagó el saldo por transferencia, depósito o efectivo${c.factura && !c.fuera ? " y su factura queda pagada en Stripe" : ""}. Ya no debe nada.`, "Sí, ya me pagó")) return;
    guardar(id, boton, () => api("POST", "pagado", { id: c.id, que, estado: c.estado, fecha: c.fecha }), anticipo ? `El ${elDe(c)} ${varios(c) ? "quedaron apartados" : "quedó apartado"} para ${c.nombre}.` : `${c.nombre} ya pagó todo.`);
  }
  const botonPagado = (c, que, id) => h("button", { type: "button", class: "enlace", "data-foco": `p-${c.id}`, onclick: (e) => pagoPorFuera(c, que, id, e.currentTarget) }, "Ya me pagó por fuera");
  /* La comprobación renglón por renglón. */
  const pasosDe = ({ pasos = [], advertencias = [] }) => (pasos.length + advertencias.length > 0) && h("ul", { class: "comprobado" },
    pasos.map((p) => h("li", { class: p.bien ? "bien" : "mal" }, h("span", { class: "oculto" }, p.bien ? "Bien. " : "Falla. "), p.texto)),
    advertencias.map((x) => h("li", { class: "ojo" }, h("span", { class: "oculto" }, "Revisa. "), x)));
  async function comprobarCobros(boton) {
    await trabajando(boton, async () => {
      try {
        const r = await api("POST", "cobros", { comprobar: true }), revisar = r.advertencias?.length > 0;
        resultado("cobros", !r.ok ? "Hay algo que arreglar antes de cobrar." : `${revisar ? "Se puede cobrar, y hay algo por revisar." : "Todo funciona."}${cobrosApagados() ? " Los cobros siguen apagados hasta que los enciendas." : ""}`, { mal: !r.ok, extra: () => pasosDe(r) });
      } catch (e) { if (e.codigo !== "sesion") resultado("cobros", explicar(e), { mal: true }); }
    });
  }
  /* Lo que conviene tener antes de cobrarle a alguien de verdad. No impide encender, pero se dice. */
  function faltaAntesDeCobrar() {
    const q = D.cuestionario, r = q?.respuestas || {}, descuenta = (Array.isArray(r.rebaja?.ops) ? r.rebaja.ops : []).filter((x) => x !== "Ninguno").map((x) => x.charAt(0).toLowerCase() + x.slice(1));
    return [
      !q?.terminado ? "Vicente no ha mandado el cuestionario." : ["trato", "trato_cancelas", "tabla", "permiso"].some((k) => r[k]?.ok !== true) && "Vicente no ha aceptado todo lo del cuestionario.",
      // La reserva en línea no conoce estas reglas suyas: mientras tanto, se dicen y se cuidan a mano.
      Object.values(r.aviso || {}).includes("1 mes") && "Vicente pide un mes de aviso para algunos formatos, y en línea se puede apartar con 15 días.",
      r.ritmo?.semana?.length > 0 && !r.ritmo.semana.includes("Ninguno") && `Vicente no toca en ${VD_REGLAS.unir(r.ritmo.semana.map((x) => x.toLowerCase()))}. Bloquea esos días en la agenda.`,
      r.ritmo?.fijas?.length > 0 && !r.ritmo.fijas.includes("Ninguno") && "Vicente ya toca cada semana en algún lugar. Bloquea esos días en la agenda.",
      r.fechas_altas?.ops?.length > 0 && !r.fechas_altas.ops.includes("Ninguna") && "En las fechas en que Vicente cobra más, en línea se aparta al precio normal. Bloquéalas en la agenda y contéstalas tú.",
      descuenta.length > 0 && `Vicente descuenta ${r.rebaja.cuanto || "algo"} ${VD_REGLAS.unir(descuenta).replace("me contrató", "lo contrató")}, y en línea se aparta al precio normal. Dalo tú en una cotización.`,
      /más$/.test(r.fechas_altas?.adelante) && `Para fechas de 2028 Vicente cobra ${r.fechas_altas.adelante}, y en línea se aparta al precio de hoy. Cambia los precios antes de que lleguen esas fechas.`,
      r.zona_costa?.ops?.length > 0 && r.zona_costa.ops.length < 6 && `En línea cualquier lugar de la costa se aparta al mismo precio, y Vicente solo lo da en ${VD_REGLAS.unir(["Puerto Escondido", ...r.zona_costa.ops.filter((x) => x !== "Solo Puerto Escondido")])}. Si es en otro, arréglalo antes del evento.`,
      /más|doble/.test(r.precio_costa?.gente) && "Vicente cobra más si van más de 150 personas, y en línea se aparta al mismo precio. Pregúntalo antes del evento.",
      !D.ajustes.domicilio && "Falta poner el domicilio de Vicente, que la ley pide mostrar antes de que alguien pague. Va en Ajustes.",
      !D.ajustes.telefono && "Falta un teléfono para aclaraciones, que la ley también pide. Pon uno de trabajo, no el personal de Vicente. Va en Ajustes.",
      !D.ajustes.tarifas && "No has guardado sus precios, así que en el sitio no se podrá reservar.",
    ].filter(Boolean);
  }
  async function cambiarCobros(activo, id, boton) {
    if (activo && D.modo === "real" && !await confirmar("¿Encender los cobros?", `Desde ese momento se cobra de verdad. ${faltaAntesDeCobrar().join(" ")}`, "Sí, encender")) return;
    await trabajando(boton, async () => {
      try {
        const r = await api("POST", "cobros", { activo });
        await releer();
        $("#precios-como")?.replaceChildren(comoVanPrecios()); quitarResultado("tarifas");
        resultado(id, activo ? "Cobros encendidos. Ya se puede dejar propina y pagar anticipos." : "Cobros apagados. En el sitio la gente deja su solicitud y te llega aquí.",
          { extra: r.advertencias?.length > 0 && (() => pasosDe({ advertencias: r.advertencias })) });
      } catch (e) {
        if (e.codigo === "sesion") return;
        if (e.codigo !== "stripe") return resultado(id, explicar(e), { mal: true });
        const detalle = typeof e.datos.detalle === "string" ? e.datos.detalle : "";
        if (/^Falta /.test(detalle)) return resultado(id, `Los cobros siguen apagados. ${detalle} Se agrega en Cloudflare, en las variables del proyecto.`, { mal: true });
        resultado(id, e.datos.inactiva ? "Los cobros siguen apagados. Tu cuenta de Stripe todavía no puede cobrar. Entra a Stripe, completa lo que te pida (negocio, identificación, banco) y vuelve a encenderlos aquí."
          : "Los cobros siguen apagados. Stripe no pasó la comprobación. Abajo dice qué falló.", { mal: true, extra: () => [
          e.datos.inactiva && h("p", {}, h("a", { class: "boton", href: "https://dashboard.stripe.com/account/onboarding", ...afuera }, "Completar la cuenta en Stripe")),
          pasosDe(e.datos),
        ] });
      }
    });
  }

  /* La ciudad de una presentación se escribe a mano: se reconocen los países y las ciudades de Europa donde suele tocar. */
  const LEJOS = /\b(la haya|the hague|den haag|la haye|amsterdam|rotterdam|utrecht|groningen|eindhoven|paris|lyon|madrid|barcelona|mallorca|berlin|bruselas|brussels|bruxelles|amberes|antwerpen|londres|london|dahab|egipto|estados unidos|canada|usa)\b/;
  const junto = (c) => [masDias(c.fecha, -1), masDias(c.fecha, 1)];
  /* Se anuncia fuera de México y los días de junto siguen libres: alguien podría apartarlos en la costa. */
  const sinViaje = (c) => c.fecha > D.hoy && (enEuropa(c.fecha) || [LEJOS, DE_EUROPA].some((x) => x.test(llano(c.ciudad)))) && junto(c).every((f) => f >= D.hoy && !bloqueoDe(f) && !vendida(f) && !tocaEn(f));
  const marcarViaje = (c, boton) => guardar("atencion", boton, async () => { for (const f of junto(c)) await api("POST", "bloqueo", { desde: f, motivo: `Viaje a ${c.ciudad}` }); }, `Bloqueaste el ${losDias(junto(c))} por el viaje a ${c.ciudad}. Si Vicente necesita más días, bloquéalos en Fechas.`);

  const corrigio = (q) => Boolean(q?.terminado) && q.actualizado > q.terminado; // cambió algo después de enviarlo

  armar.atencion = () => {
    const filas = [];
    const pon = (titulo, texto, ...acciones) => filas.push(h("li", {}, h("div", {}, h("p", {}, h("strong", {}, titulo)), h("p", {}, texto)), acciones.length > 0 && h("div", { class: "acciones" }, acciones)));
    const irA = (texto, hash) => h("a", { class: "enlace", href: hash }, texto);
    if (D.modo === "sin_llave") pon("El sitio no está conectado a Stripe.", "Mientras tanto no puede cobrar. Falta poner la llave de Stripe en Cloudflare.");
    if (cobrosApagados()) pon("Los cobros están apagados.", "Nadie puede dejar propina ni pagar un anticipo en línea.", h("button", { type: "button", class: "boton", "data-foco": "cobros", onclick: (e) => cambiarCobros(true, "atencion", e.currentTarget) }, "Encender cobros"));
    if (D.pausada) pon("Stripe pausó tu cuenta.", "Nadie puede pagar en el sitio por ahora. Entra a Stripe para ver qué te pide. Si va a tardar, apaga los cobros y la gente podrá dejar su solicitud.",
      h("a", { class: "enlace", href: "https://dashboard.stripe.com/account/onboarding", ...afuera }, "Abrir Stripe"), h("button", { type: "button", class: "enlace", "data-foco": "cobros", onclick: (e) => cambiarCobros(false, "atencion", e.currentTarget) }, "Apagar cobros"));
    const porFecha = [...D.cotizaciones].sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const c of porFecha.filter((x) => x.estado === "conflicto")) pon(doble(c) ? `${c.nombre} pagó dos veces.` : `${c.nombre} pagó y su fecha no quedó apartada.`,
      doble(c) ? `Son ${dinero(c.anticipo, c.moneda)} de más por el ${elDe(c)}. Devuélvelos en Stripe.` : `Es el ${elDe(c)}. Ponte de acuerdo en otra fecha y pónsela en su contrato, o devuélvele su dinero en Stripe.`,
      irA("Ver contrato", `#contratos/${c.id}`), h("a", { class: "enlace", href: pagoEnStripe(c), ...afuera }, "Abrir el pago en Stripe"), botonResuelto(c, "atencion"));
    for (const c of porFecha.filter(pendiente)) pon(`La contratación de ${c.nombre} se canceló.`, `${loQueFalta(c)} Era para el ${elDe(c)}.`,
      irA("Ver contrato", `#contratos/${c.id}`), enlacesDevolver(c, "enlace"), botonSaldado(c, "atencion"));
    // Se le devolvió el dinero en Stripe y nadie canceló: el día sigue ocupado.
    for (const c of porFecha.filter((x) => /apartada|liquidada/.test(x.estado) && ultimo(x) >= D.hoy && quedo(x.anticipo, movimientos(x)[0]) <= 0)) pon(`El anticipo de ${c.nombre} se devolvió y su contrato sigue en pie.`,
      `Es el ${elDe(c)}, y en el sitio ${varios(c) ? "esos días siguen ocupados" : "ese día sigue ocupado"}. Si ya no va, cancélalo.`, irA("Ver contrato", `#contratos/${c.id}`));
    // Lo que corre contra el reloj: si no se contesta a tiempo, el banco regresa el dinero.
    const delDia = (momento) => elDia(momento).replace(/^el /, "del ").replace(/^(?=hoy|ayer)/, "de ");
    const deQuien = ({ x, que }) => (x.importe ? `Es una propina de ${dinero(x.importe, x.moneda)} ${delDia(x.creado)}${x.nombre && x.nombre !== BORRADOS ? `, de ${x.nombre}` : ""}.` : `Es ${que} de ${x.nombre}, para el ${elDe(x)}.`);
    const pagos = [...porFecha, ...D.propinas.lista].flatMap(movimientos);
    const abrirPago = (m, texto) => [h("a", { class: "enlace", href: pagoEnStripe(m.x, m.pago), ...afuera }, texto), !m.x.importe && irA("Ver contrato", `#contratos/${m.x.id}`)];
    for (const m of pagos.filter(porContestar)) pon("Un banco reclama este pago.", `${deQuien(m)} Contesta en Stripe${m.vence ? ` antes del ${fechaCorta(m.vence)}` : ""}.`, ...abrirPago(m, "Contestar en Stripe"));
    for (const m of pagos.filter((p) => p.devuelto > 0 && -faltan(diaMexico(p.x.devuelto_el)) <= DIAS_DEVUELTO)) pon(`Devuelto ${dinero(m.devuelto, m.x.moneda)}.`, deQuien(m), ...abrirPago(m, "Abrir el pago en Stripe"));
    for (const c of porFecha.filter(sinFactura)) pon(`La factura de ${c.nombre} no ha salido.`, `Pagó el anticipo, pero no le ha llegado la factura del saldo, de ${dinero(saldoDe(c), c.moneda)}.`, botonFactura(c, "atencion"));
    for (const c of porFecha.filter((x) => debe(x) && (x.factura_url || x.fuera) && x.factura_vence && (x.estado === "cancelada" || faltan(x.factura_vence) <= DIAS_AVISO))) {
      const n = faltan(c.factura_vence), monto = dinero(saldoDe(c), c.moneda);
      if (c.estado === "cancelada") {
        pon(`La contratación de ${c.nombre} se canceló y queda saldo por cobrar.`, `${monto}, con límite el ${fechaCorta(c.factura_vence)}. Era para el ${elDe(c)}.${avisoClave(c)}`,
          escribirle(c, "saldo", "Recordar"), botonPagado(c, "saldo", "atencion"), botonPerdonar(c, "atencion"));
        continue;
      }
      pon(n < 0 ? `El saldo de ${c.nombre} ya venció.` : `El saldo de ${c.nombre} vence ${n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`}.`, `${monto}, con límite el ${fechaCorta(c.factura_vence)}. ${ultimo(c) < D.hoy ? "Tocó" : "Toca"} el ${elDe(c)}.${n < 0 && ultimo(c) >= D.hoy ? " Si no paga, Vicente puede no presentarse. Se cancela desde su contrato." : ""}${avisoClave(c)}`,
        escribirle(c, "saldo", "Recordar"),
        botonPagado(c, "saldo", "atencion"), irA("Ver contrato", `#contratos/${c.id}`));
    }
    // Pagó en línea y quizá nadie se ha dado cuenta: se queda aquí una semana.
    const hace = (momento) => -faltan(diaMexico(momento));
    for (const c of porFecha.filter((x) => !x.fuera && /apartada|liquidada/.test(x.estado) && ultimo(x) >= D.hoy && hace(x.anticipo_pagado) <= 7)) pon(`${c.nombre} apartó el ${elDe(c)}${c.origen === "sitio" ? " desde el sitio" : ""}.`,
      `Es en ${c.lugar}${c.hora ? `, a las ${c.hora}` : ""}. Pagó ${dinero(c.anticipo, c.moneda)} ${elDia(c.anticipo_pagado)}.${avisoClave(c)}`,
      escribirle(c, "pagada", "Escribirle"), irA("Ver contrato", `#contratos/${c.id}`));
    // Pagó cuando la presentación ya se había anunciado, o se anunció después: en las del panel Vicente ya sabía de las dos.
    for (const c of porFecha.filter((x) => x.origen === "sitio" && /apartada|liquidada/.test(x.estado) && tocaEn(x.fecha))) pon(`El ${fechaCorta(c.fecha)} tienes dos compromisos.`,
      `${c.nombre} apartó ese día en el sitio y también anuncias ${tocaEn(c.fecha).lugar}. Revisa si alcanzas a hacer los dos.`, irA("Ver contrato", `#contratos/${c.id}`), irA("Ver presentaciones", "#fechas/conciertos"));
    // El día se bloqueó, se apartó o se anunció otra cosa: esa persona sigue esperando y su enlace ya no cobra.
    for (const c of porFecha.filter((x) => x.fecha >= D.hoy && ocupadaPorOtro(x) && !suOtraReserva(x))) pon(varios(c) ? `${noSePueden(fechasDe(c)).length > 1 ? `${noSePueden(fechasDe(c)).length} de los días que cotizaste a ${c.nombre} ya no están libres` : `Uno de los días que cotizaste a ${c.nombre} ya no está libre`}.` : `La fecha que ${delSitio(c) ? "pidió" : "cotizaste a"} ${c.nombre} ya no está libre.`,
      `${varios(c) ? avisosDe(noSePueden(fechasDe(c)), "", true).join(" ") : `Es el ${fechaCorta(c.fecha)}.`} Su enlace ya no sirve para pagar.${avisoClave(c)}`, escribirle(c, "otraFecha", "Ofrecerle otra fecha"), irA("Ver contrato", `#contratos/${c.id}`));
    const enSuEnlace = nadiePaga() ? " Los cobros están apagados y en su enlace todavía no puede pagar." : "";
    for (const c of porFecha.filter(porPagar)) {
      const falta = `${dinero(c.anticipo, c.moneda)} para apartar el ${elDe(c)}.`;
      if (delSitio(c)) pon(`${c.nombre} quiso reservar en el sitio y no ha pagado.`, `${falta} Lo pidió ${elDia(c.creado)}.${c.caducada ? " Su enlace ya no sirve para pagar." : enSuEnlace}${avisoClave(c)}`, escribirle(c, pendienteDe(c), "Escribirle"), irA("Ver los datos", `#contratos/${c.id}`));
      else if (c.caducada) pon(`La cotización de ${c.nombre} venció.`, `Era para el ${elDe(c)} y se podía pagar hasta el ${fechaCorta(c.vale)}. Su enlace ya no sirve.`, escribirle(c, pendienteDe(c), "Escribirle"), irA("Ver los datos", `#contratos/${c.id}`));
      else if (enSuEnlace) pon(`${c.nombre} no ha pagado el anticipo.`, `${falta}${enSuEnlace}`, irA("Ver contrato", `#contratos/${c.id}`));
      else pon(`${c.nombre} no ha pagado el anticipo.`, `${falta} Puede pagarlo hasta el ${fechaCorta(c.vale)}.`, escribirle(c, pendienteDe(c), "Recordar"));
    }
    // El sitio deja de recibir cuando hay demasiadas sin atender: quien escriba ahora no llega.
    for (const b of D.buzones || []) pon(b.lleno ? `El sitio dejó de recibir ${b.aparte ? "dudas" : "solicitudes"}.` : `Ya casi no caben más ${b.aparte ? "dudas" : "solicitudes"}.`,
      `Hay ${b.todas} sin atender, ${b.hoy} del último día. ${b.lleno ? "Márcalas como atendidas o borra las que no sirvan para que vuelvan a entrar." : "Si se juntan más, el sitio deja de recibirlas. Atiende o borra las que puedas."}`, irA("Ver las solicitudes", "#contratos/propuestas"));
    const nuevas = propuestas().filter((p) => !p.atendida);
    const llego = { fiesta: (p) => `Piden precio para una fiesta en ${p.ciudad}.`, duda: (p) => (p.datos?.motivo ? `Aclaración. ${p.datos.motivo}.` : "Llegó una duda."), propina: (p) => `Alguien quiere dejar ${p.datos?.presupuesto || "una propina"}.`, disquera: (p) => `Llegó una propuesta de ${deDonde(p)}.` };
    for (const p of nuevas.slice(0, 3)) pon(llego[p.para]?.(p) || `${deDonde(p)}, pide una cotización.`, `La mandó ${sinPuesto(p) || p.correo} ${elDia(p.creado)}.`, irA(p.para === "disquera" ? "Ver la propuesta" : "Ver la solicitud", `#contratos/${p.id}`));
    if (nuevas.length > 3) pon(nuevas.length === 4 ? "Hay otra solicitud sin atender." : `Hay otras ${nuevas.length - 3} solicitudes sin atender.`, "Están en Contratos, de la más nueva a la más vieja.", irA("Ver las solicitudes", "#contratos/propuestas"));
    for (const c of D.conciertos.filter(sinViaje)) pon(`${c.lugar}, ${c.ciudad}, no tiene días de viaje.`, `Es el ${fechaCorta(c.fecha)}. En el sitio todavía se puede apartar el ${losDias(junto(c))}, y Vicente va a estar en camino.`,
      h("button", { type: "button", class: "boton", "data-foco": `v-${c.id}`, onclick: (e) => marcarViaje(c, e.currentTarget) }, "Bloquear esos días"), irA("Ver la agenda", "#fechas"));
    const q = D.cuestionario;
    if (!q?.terminado) pon(q && (q.personales?.cuantas || Object.keys(q.respuestas || {}).some((k) => k[0] !== "_")) ? "Vicente empezó el cuestionario y falta que lo envíe." : "Vicente no ha contestado el cuestionario.", "De ahí salen su historia, sus precios y sus días ocupados.", irA("Ir al cuestionario", "#ajustes/cuestionario"));
    else for (const [id, titulo] of [["trato", "Vicente no ha dicho que sí al trato con quien lo contrata."], ["trato_cancelas", "Vicente no ha dicho que sí a lo que pasa si él cancela."], ["tabla", "Vicente no ha aprobado sus precios."], ["permiso", "Vicente no ha dado permiso de usar su nombre, sus fotos y su música."]]) {
      if (q.respuestas[id]?.ok !== true) pon(titulo, q.respuestas[id]?.texto || "Dejó esa pregunta sin contestar. Háblalo con él antes de encender los cobros.", irA("Ver sus respuestas", "#ajustes/cuestionario"));
    }
    if (corrigio(q) && hace(q.actualizado) <= 7) pon("Vicente cambió sus respuestas.", `Fue ${elDia(q.actualizado)}, después de enviar el cuestionario. Revisa si hay que corregir algo en el sitio.`, irA("Ver sus respuestas", "#ajustes/cuestionario"));
    return filas.length ? h("ul", { class: "filas atender" }, filas) : h("p", { class: "vacio" }, "Todo al corriente.");
  };

  armar.recibido = () => {
    const mes = D.hoy.slice(0, 7), vacio = () => ({ usd: 0, mxn: 0, eur: 0 }), contratos = { hoy: vacio(), mes: vacio() };
    const suma = (momento, c, importe) => { const f = momento && diaMexico(momento); if (!f || !(importe > 0)) return; if (f.slice(0, 7) === mes) contratos.mes[c.moneda] += importe; if (f === D.hoy) contratos.hoy[c.moneda] += importe; };
    for (const c of D.cotizaciones) { const [a, s] = movimientos(c); suma(c.anticipo_pagado, c, quedo(c.anticipo, a)); suma(c.saldo_pagado, c, quedo(saldoDe(c), s)); }
    const celda = (t) => { const partes = ["usd", "mxn", "eur"].filter((m) => t?.[m] > 0); return h("td", {}, partes.length ? partes.map((m) => h("span", { class: "monto" }, dinero(t[m], m))) : h("span", { class: "nada" }, "Nada")); };
    return [h("table", { class: "recibido" }, h("thead", {}, h("tr", {}, h("td", {}), h("th", { scope: "col" }, "Hoy"), h("th", { scope: "col" }, "Este mes"))), h("tbody", {},
      h("tr", {}, h("th", { scope: "row" }, "Propinas"), celda(D.propinas.hoy), celda(D.propinas.mes)),
      h("tr", {}, h("th", { scope: "row" }, "Contratos"), celda(contratos.hoy), celda(contratos.mes)))),
      h("p", { class: "nota" }, "Es lo que se cobró, sin lo devuelto y antes de descuentos. ", h("a", { href: enStripe("balance/overview"), ...afuera }, "Ver toda la cuenta en Stripe"))];
  };

  async function olvidarPropina(p, boton) {
    if (!await confirmar(`¿Borrar el nombre y el mensaje${p.nombre ? ` de ${p.nombre}` : ""}?`, `La propina de ${dinero(p.importe, p.moneda)} sigue contando. No se puede deshacer. En Stripe quedan los datos de su pago.`, "Sí, borrar")) return;
    guardar("propinas", boton, () => api("POST", "olvidar", { propina: p.id }), "Listo, se borraron el nombre y el mensaje.");
  }
  armar.propinas = () => {
    const { lista = [], total = {}, cuantas = 0 } = D.propinas;
    if (!lista.length) return h("p", { class: "vacio" }, "Todavía no hay propinas. Cuando llegue una aparece aquí con su mensaje.");
    const fila = (p) => h("li", {}, h("p", { class: "renglon" }, h("span", {}, p.nombre || "Sin nombre"), h("strong", { class: "monto" }, dinero(p.importe, p.moneda))), p.mensaje && h("p", { class: "mensaje" }, p.mensaje), h("div", { class: "pie" }, h("p", { class: "nota" }, `${mayuscula(cuando(p.creado))}${despues(movimientos(p)[0])}`),
      (p.mensaje || (p.nombre && p.nombre !== BORRADOS)) && h("button", { type: "button", class: "enlace", "aria-label": `Borrar nombre y mensaje${p.nombre ? ` de ${p.nombre}` : ""}`, onclick: (e) => olvidarPropina(p, e.currentTarget) }, "Borrar nombre y mensaje")));
    const todo = enLista(["usd", "mxn", "eur"].filter((m) => total[m] > 0).map((m) => dinero(total[m], m)));
    return [
      h("ul", { class: "filas" }, lista.slice(0, 6).map(fila)),
      lista.length > 6 && h("details", { class: "mas" }, h("summary", {}, "Ver más propinas"), h("ul", { class: "filas" }, lista.slice(6).map(fila)), cuantas > lista.length && h("p", { class: "nota" }, "En Stripe están los pagos anteriores, sin nombre ni mensaje.")),
      todo && h("p", { class: "nota" }, `En total, ${todo} en ${cuantas} ${cuantas === 1 ? "propina" : "propinas"}.`),
    ];
  };

  const verHoy = () => [
    h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Hoy"), h("p", { class: "nota" }, mayuscula(fechaCorta(D.hoy)))),
    h("p", { class: "nota", id: "invitacion", hidden: !faltanAvisos() }, "Este teléfono todavía no te avisa cuando llega algo. ", h("a", { href: "#ajustes/avisos" }, "Activar los avisos")),
    h("div", { class: "dos" }, h("div", {}, bloque("recibido", "Lo que entró"), bloque("atencion", "Por atender")), h("div", {}, bloque("propinas", "Propinas y mensajes"))),
  ];

  /* ---------- Contratos ---------- */
  let abierta = ""; // contrato desplegado
  const urlDe = (c) => completo(c.url || `/cotizacion/?c=${encodeURIComponent(c.id)}`);

  /* Cancela un contrato o cierra el aviso de un pago que hubo que devolver; el servidor hace lo mismo en los dos casos. */
  async function cancelar(c, id, boton) {
    if (c.estado === "conflicto") {
      if (!await confirmar(...(doble(c) ? [`¿Ya devolviste el pago de más de ${c.nombre}?`, "Se quita este aviso. Su contrato no cambia.", "Sí, quitar el aviso"]
        : [`¿Ya quedó resuelto lo de ${c.nombre}?`, "Se cierra este aviso y la fecha sigue como está. El dinero no se devuelve solo. Si le toca devolución, la haces en Stripe.", "Sí, cerrar el aviso"]))) return;
      return guardar(id, boton, () => api("POST", "cancelar", { id: c.id, estado: c.estado, fecha: c.fecha }), doble(c) ? `Quitaste el aviso del pago de más de ${c.nombre}. Su contrato sigue igual.` : `Cerraste el aviso de ${c.nombre}.`);
    }
    const quedan = fechasDe(c).filter((f) => f >= D.hoy), cerrados = quedan.filter((f) => motivoDe(f) || tocaEn(f));
    const laFecha = varios(c) ? `${quedan.length < fechasDe(c).length ? "Los días que faltan" : "Sus días"} quedan libres en el sitio${cerrados.length ? ", menos los que tienes bloqueados o con una presentación" : ""}.`
      : motivoDe(c.fecha) ? "La fecha sigue bloqueada en Fechas." : tocaEn(c.fecha) ? "En el sitio la fecha sigue ocupada por la presentación que anuncias." : "La fecha queda libre en el sitio.";
    if (!c.si_cancela) {
      if (!await confirmar(`¿Cancelar la contratación de ${c.nombre}?`, "Su enlace deja de servir para pagar. No se le avisa, escríbele tú.", "Sí, cancelar")) return;
      return guardar(id, boton, () => api("POST", "cancelar", { id: c.id, estado: c.estado, fecha: c.fecha }), (r) => (r.devolver ? `${c.nombre} acababa de pagar ${dinero(r.devolver, c.moneda)}. Quedó por atender para devolvérselo o ponerle otra fecha.` : `Cancelaste la contratación de ${c.nombre}.`));
    }
    // Quién cancela decide el dinero; el reparto lo calcula el servidor con las reglas de las condiciones.
    const eligio = await confirmar(`¿Quién canceló la contratación de ${c.nombre}?`, "De eso depende cuánto se devuelve. Si fue por algo que nadie puede evitar, como un huracán, una enfermedad o un accidente comprobados, elige la última.", "Canceló el cliente", { vicente: "Canceló Vicente", nadie: "Nadie tuvo la culpa" });
    if (!eligio) return;
    const quien = eligio === true ? "cliente" : eligio, toca = c.si_cancela[quien], tarde = toca.regla === "total" && debe(c);
    const regresa = toca.devolver > 0 ? dinero(toca.devolver, c.moneda) : "";
    const n = faltan(c.fecha), plazo = `${n > 1 ? `Faltan ${n} días` : n === 1 ? "Es mañana" : n === 0 ? "Es hoy" : varios(c) ? "Ya empezó" : "La fecha ya pasó"}${varios(c) && n > 1 ? " para el primero" : ""}`;
    // Las condiciones hablan del contrato completo: lo que ya tocó se arregla hablando.
    const tocados = fechasDe(c).filter((f) => f < D.hoy).length, aMedias = tocados && ultimo(c) >= D.hoy ? ` Ya ${tocados === 1 ? "pasó uno" : `pasaron ${tocados}`} de sus ${fechasDe(c).length} días y esta cuenta es por el contrato completo. Acuerda con el cliente qué pasa con lo que ya tocó.` : "";
    const lePasa = {
      cinco: `Está en los primeros cinco días hábiles, así que se le devuelve todo, ${regresa}.`,
      tiempo: `${plazo}. Se le devuelven ${regresa}, menos gastos que ya hayas hecho con terceros y puedas comprobar. Si prefiere otra fecha en los próximos seis meses, lo pagado se queda y se la pones desde su contrato.`,
      anticipo: `${plazo}. Vicente se queda con ${saldoDe(c) > 0 ? "el anticipo y el resto ya no se debe" : "lo pagado, que es todo"}.${regresa ? ` Se le devuelven ${regresa} del saldo.` : ""}`,
      total: tarde ? `${plazo} y todavía debe el saldo de ${dinero(saldoDe(c), c.moneda)}. Por las condiciones paga el precio completo, pero puedes ${c.fuera ? "perdonárselo o dejarlo por cobrar" : "anular su factura o dejarla por cobrar"}.` : `${plazo}. Por las condiciones no se le devuelve nada.`,
      vicente: `Se le devuelve lo que pagó, ${regresa}, y además le tocan ${dinero(toca.compensar, c.moneda)} porque canceló Vicente.`,
      nadie: `Nadie paga penas. Se le devuelven ${regresa}, menos gastos que ya hayas hecho con terceros y puedas comprobar, o buscan otra fecha en los próximos seis meses y se la pones desde su contrato.`,
    };
    // Ya se le había devuelto todo desde Stripe.
    const sinNada = `Ya no hay nada que devolverle.${toca.compensar ? ` Le tocan ${dinero(toca.compensar, c.moneda)} porque canceló Vicente.` : ""}`;
    const cuenta = !regresa && /cinco|tiempo|vicente|nadie/.test(toca.regla) ? sinNada : lePasa[toca.regla];
    const recuerda = !regresa ? "" : c.fuera ? " Devuélveselo por donde te pagó. Aquí se queda pendiente hasta que lo marques." : " La devolución se hace en Stripe y aquí se queda pendiente hasta que la hagas.";
    const eleccion = await confirmar(`¿Cancelar la contratación de ${c.nombre}?`, `${cuenta}${aMedias} ${debe(c) && !tarde && !c.fuera ? "Se anula la factura del saldo. " : ""}${laFecha}${recuerda} No se le avisa, escríbele tú.`,
      ...(!tarde ? ["Sí, cancelar"] : c.fuera ? ["Cancelar y perdonarlo", "Cancelar y dejarlo por cobrar"] : ["Cancelar y anular la factura", "Cancelar y dejarla por cobrar"]));
    if (!eleccion) return;
    const saldo = eleccion === "otra" ? "cobrar" : "anular";
    guardar(id, boton, () => api("POST", "cancelar", { id: c.id, estado: c.estado, fecha: c.fecha, quien, saldo }), (r) => {
      const queda = D.cotizaciones.find((x) => x.id === c.id) || { ...c, estado: "cancelada" };
      return {
        texto: `Cancelaste la contratación de ${c.nombre}.${r.por_cobrar ? ` ${c.fuera ? "Su saldo" : "Su factura"} de ${dinero(saldoDe(c), c.moneda)} sigue ${c.fuera ? "pendiente" : "abierta"} y aquí te avisa hasta que lo pague.` : r.devolver ? ` Falta devolverle ${dinero(r.devolver, c.moneda)}.` : ""}`,
        extra: () => h("div", { class: "acciones" }, r.devolver > 0 && enlacesDevolver(queda), escribirle(queda, "cancelada", "Avisarle", "boton-claro")),
      };
    });
  }

  /* De qué pago sale lo que falta devolver: primero el saldo, que fue lo último que pagó, y lo demás del anticipo. */
  function deDondeSale(c) {
    const [a, s] = movimientos(c), saldo = c.saldo_pagado ? Math.min(c.falta_devolver, quedo(saldoDe(c), s)) : 0;
    return { saldo, anticipo: Math.min(c.falta_devolver - saldo, quedo(c.anticipo, a)) };
  }
  /* Cada pago que hay que devolver, con su enlace en Stripe. */
  const enlacesDevolver = (c, clase = "boton-claro") => {
    const { anticipo, saldo } = deDondeSale(c), enlace = (href, texto) => h("a", { class: clase, href, ...afuera }, texto);
    return !c.fuera && [anticipo > 0 && enlace(pagoEnStripe(c), c.saldo_pagado ? "Abrir el anticipo en Stripe" : "Abrir el pago en Stripe"), saldo > 0 && c.factura && enlace(facturaEnStripe(c), "Abrir el saldo en Stripe")];
  };
  const pendiente = (c) => c.falta_devolver > 0 || (c.estado === "cancelada" && c.compensar > 0);
  /* «Falta devolverle $4,500 y pagarle $4,500 porque canceló Vicente.» */
  const loQueFalta = (c) => `Falta ${[c.falta_devolver > 0 && `devolverle ${dinero(c.falta_devolver, c.moneda)}${((d) => (!c.saldo_pagado ? "" : d.saldo > 0 && d.anticipo > 0 ? `, ${dinero(d.anticipo, c.moneda)} del anticipo y ${dinero(d.saldo, c.moneda)} del saldo` : d.saldo > 0 ? " del saldo" : " del anticipo"))(deDondeSale(c))}`, c.compensar > 0 && `pagarle ${dinero(c.compensar, c.moneda)} porque canceló Vicente`].filter(Boolean).join(" y ")}.`;
  async function saldado(c, id, boton) {
    if (!await confirmar(`¿Ya quedó arreglado lo de ${c.nombre}?`, `${loQueFalta(c)} Si ya lo hiciste o quedaron en otra cosa, se quita este pendiente.${c.fuera ? "" : " Las devoluciones que haces en Stripe se marcan solas."}`, "Sí, quitar el pendiente")) return;
    guardar(id, boton, () => api("POST", "cancelar", { id: c.id, resuelto: true }), `Quitaste el pendiente de ${c.nombre}.`);
  }
  const botonSaldado = (c, id) => h("button", { type: "button", class: "enlace", "data-foco": `s-${c.id}`, onclick: (e) => saldado(c, id, e.currentTarget) }, "Ya quedó");

  /* Una cancelada a última hora que ya no se va a cobrar: se anula la factura que había quedado abierta. */
  async function perdonar(c, id, boton) {
    if (!await confirmar(`¿Dejar de cobrarle a ${c.nombre}?`, `${c.fuera ? "Deja de contar el saldo" : "Se anula la factura del saldo"}, de ${dinero(saldoDe(c), c.moneda)}. El contrato sigue cancelado.`, c.fuera ? "Sí, perdonarlo" : "Sí, anular la factura")) return;
    guardar(id, boton, () => api("POST", "cancelar", { id: c.id, saldo: "anular" }), c.fuera ? `Perdonaste el saldo de ${c.nombre}.` : `Anulaste la factura del saldo de ${c.nombre}.`);
  }
  const botonPerdonar = (c, id) => h("button", { type: "button", class: "enlace", "data-foco": `n-${c.id}`, onclick: (e) => perdonar(c, id, e.currentTarget) }, "Ya no se lo cobro");

  async function olvidarCliente(c, boton) {
    if (!await confirmar(`¿Borrar los datos de ${c.nombre}?`, `Se borran su nombre, correo, teléfono, lugar${c.formato ? " y hora" : ", hora y lo que escribiste en «Qué incluye»"}. La fecha y los importes se quedan.${propuestas().some((p) => deLaMisma(p, c)) ? " También se borra completa la solicitud que mandó." : ""} No se puede deshacer.${c.pago && !c.fuera ? " En Stripe quedan los datos de su pago." : ""}`, "Sí, borrar")) return;
    guardar("lista", boton, () => api("POST", "olvidar", { contrato: c.id }), `Listo, se borraron los datos de ${c.nombre}.`);
  }

  const TOPE_DIAS = 120; // los que caben en una contratación, igual que en el servidor
  const SEMANA = ["Los lunes", "Los martes", "Los miércoles", "Los jueves", "Los viernes", "Los sábados", "Los domingos"];
  const deSemana = (f) => (dia(f).getUTCDay() + 6) % 7; // 0 es lunes
  /* De un día al otro; `cuales` deja solo esos días de la semana. */
  function entreDias(a, z, cuales = []) {
    const dias = [];
    for (let f = a; f <= z && dias.length <= TOPE_DIAS; f = masDias(f, 1)) if (!cuales.length || cuales.includes(deSemana(f))) dias.push(f);
    return dias;
  }
  const unicos = (dias) => [...new Set(dias.filter(esFecha))].sort();
  /*
   * Los días además del primero, cada uno con su botón para quitarlo, y un renglón para agregar más. Cambia la misma lista `dias`, que
   * lee quien la usa, y avisa con `alCambiar`. Los que ya pasaron se quedan. `suyo` es el contrato al que pertenecen, si ya existe.
   */
  function masFechas(id, dias, alCambiar, suyo) {
    const titulo = h("summary", { "data-foco": id }), lista = h("ul", { class: "dias-elegidos" }), limpia = h("p", {}), dicho = h("p", { class: "nota", "aria-live": "polite", hidden: true });
    const de = campo({ id: `${id}-de`, name: null, etiqueta: "Desde", type: "date", min: masDias(D.hoy, 1) }), a = campo({ id: `${id}-a`, name: null, etiqueta: "Hasta (opcional)", type: "date", min: masDias(D.hoy, 1) });
    const que = campo({ id: `${id}-que`, name: null, etiqueta: "Cuáles", opciones: [["", "Todos los días"], ...SEMANA.map((x, i) => [String(i), x])] });
    const control = (x) => $("input, select", x);
    const poner = (nuevos, texto) => { dias.splice(0, dias.length, ...unicos(nuevos)); pintarDias(); dicho.textContent = texto; dicho.hidden = !texto; alCambiar(); };
    const quitar = (...lista) => { poner(dias.filter((x) => !lista.includes(x)), `Quitaste el ${losDias(lista)}.`); titulo.focus({ preventScroll: true }); }; // el botón que se tocó ya no existe
    function pintarDias() {
      const mal = noSePueden(dias, suyo);
      titulo.textContent = dias.length ? `Más días (${dias.length})` : "Agregar más días";
      lista.replaceChildren(...dias.map((f) => h("li", {}, h("span", { class: mal.includes(f) ? "mal" : null }, `${mayuscula(fechaCorta(f))}${mal.includes(f) ? ", ya no está libre" : f < D.hoy ? ", ya pasó" : ""}`),
        f >= D.hoy && h("button", { type: "button", class: "enlace", "aria-label": `Quitar ${fechaCorta(f)}`, onclick: () => quitar(f) }, "Quitar"))));
      limpia.replaceChildren(...(mal.length > 1 ? [h("button", { type: "button", class: "enlace", onclick: () => quitar(...mal) }, "Quitar los que ya no están libres")] : []));
      limpia.hidden = mal.length < 2;
    }
    function agregar() {
      const uno = control(de).value, fin = control(a).value || uno, cual = control(que).value, nuevos = esFecha(uno) && esFecha(fin) ? entreDias(uno, fin, cual === "" ? [] : [Number(cual)]) : [], todos = unicos([...dias, ...nuevos]);
      if (!revisar([
        [control(de), !uno ? "Elige el día." : uno <= D.hoy ? "Tiene que ser de mañana en adelante." : !nuevos.length && fin >= uno ? "Entre esas fechas no cae ese día." : ""],
        [control(a), fin < uno ? "Va antes del primero." : todos.length >= TOPE_DIAS ? `Caben ${TOPE_DIAS} días. Haz otra cotización para los demás.` : ""],
      ])) return;
      control(de).value = control(a).value = "";
      poner(todos, nuevos.length === 1 ? `Agregaste el ${fechaCorta(nuevos[0])}.` : `Agregaste ${nuevos.length} días.`);
    }
    pintarDias();
    return h("details", { class: "mas dias-mas", open: dias.length > 0 && dias.length < 7 }, titulo, lista, limpia,
      // Enter agrega el día en lugar de mandar el formulario a medias.
      h("div", { class: "formulario", onkeydown: (e) => { if (e.key === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); agregar(); } } }, h("div", { class: "par" }, de, a), que,
        h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", id: `${id}-agregar`, onclick: agregar }, "Agregar"))), dicho);
  }
  /* Por qué no se pueden poner esos días, o nada. */
  const porQueNo = (fechas, suyo, conNombre = fechas.length > 1) => {
    const no = noSePueden(fechas, suyo);
    return !no.length ? "" : conNombre ? `El ${losDias(no)} ya no ${no.length > 1 ? "están libres. Quítalos" : "está libre. Quítalo"} para seguir.`
      : motivoDe(no[0]) ? "Ese día está bloqueado. Libéralo en Fechas o elige otro." : "Ese día ya está apartado por otro cliente.";
  };

  /* Contrato pagado que cambia de días, hora o lugar: lo pagado se conserva y, si falta el saldo, sale otra factura. Sirve también para quien pagó y se quedó sin fecha, o canceló y va a usar lo pagado en otra. */
  function formularioCambio(c) {
    const sinFecha = /conflicto|cancelada/.test(c.estado);
    const id = (k) => `m-${k}-${c.id}`, choque = h("p", { class: "nota", "aria-live": "polite", hidden: true });
    // De uno que ya empezó, el primer día no se mueve.
    const suyas = fechasDe(c), demas = suyas.slice(1), empezo = !sinFecha && c.fecha < D.hoy;
    const f = h("form", { novalidate: true, class: "formulario" },
      h("div", { class: "par" },
        campo({ id: id("fecha"), etiqueta: varios(c) ? "Primer día" : "Fecha", type: "date", min: empezo ? c.fecha : D.hoy, readonly: empezo, value: c.fecha }),
        campo({ id: id("hora"), etiqueta: "Hora", type: "time", value: c.hora || "" })),
      varios(c) && masFechas(id("mas"), demas, () => alCambiar(), c.id),
      choque,
      campo({ id: id("lugar"), etiqueta: "Lugar y ciudad", maxlength: 160, autocomplete: "off", value: c.lugar }),
      h("div", { class: "acciones" }, h("button", { class: "boton-claro", type: "submit" }, "Guardar el cambio")));
    const [fecha, hora, lugar] = ["fecha", "hora", "lugar"].map((k) => f.elements[id(k)]);
    const fechas = () => unicos([fecha.value, ...demas]), nuevas = () => fechas().filter((x) => sinFecha || !suyas.includes(x));
    const alCambiar = () => {
      f.setAttribute("data-escrito", ""); // quitar un día no escribe nada en un campo, y tampoco se debe perder
      choque.textContent = avisosDe(nuevas(), c.id, varios(c)).join(" ");
      choque.hidden = !choque.textContent;
    };
    f.addEventListener("input", alCambiar);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = { fechas: fechas(), hora: hora.value, lugar: lugar.value.trim() }, otroDia = String(v.fechas) !== String(suyas), [primero] = v.fechas;
      const igual = !sinFecha && !otroDia && v.hora === (c.hora || "") && v.lugar === c.lugar;
      if (!revisar([
        [fecha, !fecha.value ? "Elige la fecha." : primero < D.hoy && (sinFecha || !suyas.includes(primero)) ? "Esa fecha ya pasó." : nuevas().some((x) => x === D.hoy && !suyas.includes(x)) ? "Elige un día a partir de mañana." : porQueNo(nuevas(), c.id, varios(c)) || (igual ? "Todavía no cambias nada." : "")],
        [lugar, v.lugar.length > 1 ? "" : "Escribe dónde es."],
      ])) return;
      const queda = `${losDias(v.fechas)}${v.hora ? `, a las ${v.hora}` : ""}, en ${v.lugar}`, libres = otroDia && !sinFecha ? suyas.filter((x) => !v.fechas.includes(x) && !tocaEn(x) && !motivoDe(x)) : [];
      const seCuenta = v.fechas.length !== suyas.length ? ` Antes eran ${suyas.length === 1 ? "un día" : `${suyas.length} días`} y ahora ${v.fechas.length === 1 ? "es uno" : `son ${v.fechas.length}`}; el precio no cambia.` : "";
      if (!await confirmar(`¿Cambiar la contratación de ${c.nombre}?`, `Queda para el ${queda}.${seCuenta} Lo que ya pagó se conserva.${c.fuera ? "" : c.estado === "apartada" && primero > D.hoy ? " La factura del saldo se anula y le llega otra por correo." : sinFecha && saldoDe(c) > 0 && !c.saldo_pagado ? " Le llega por correo la factura del saldo." : ""}${libres.length ? ` El ${losDias(libres)} ${libres.length > 1 ? "vuelven a estar libres" : "vuelve a estar libre"} en el sitio.` : ""} ${c.estado === "cancelada" && c.compensar > 0 ? `También se quita el pendiente de pagarle ${dinero(c.compensar, c.moneda)} porque canceló Vicente. Hazlo solo si está de acuerdo o si ya se los pagaste. ` : ""}No se le avisa del cambio; escríbele tú.`, "Sí, cambiar")) return;
      guardar("lista", $("button[type=submit]", f), () => api("POST", "mover", { id: c.id, ...v, antes: { estado: c.estado, fechas: suyas, hora: c.hora, lugar: c.lugar } }), () => {
        const n = D.cotizaciones.find((x) => x.id === c.id) || { ...c, ...v, fecha: primero }, sinSalir = n.estado === "apartada" && !n.factura_url && !n.fuera;
        return { texto: `La contratación de ${c.nombre} quedó para el ${queda}.${sinSalir ? " La factura nueva no salió. Mándala desde aquí." : ""}`, mal: sinSalir,
          extra: () => h("div", { class: "acciones" }, sinSalir && botonFactura(n, "lista"), escribirle(n, "cambio", "Avisarle", "boton-claro")) };
      });
    });
    return f;
  }

  /* Lo que ya se sabe de un contrato, para hacerle otra cotización sin escribirlo de nuevo. */
  const otraVez = (c) => { const [fecha = "", ...mas] = fechasDe(c).filter((f) => f > D.hoy && !noSePueden([f]).length); return { nombre: c.nombre, correo: c.correo, telefono: c.telefono, lugar: c.lugar, hora: c.hora || "", detalle: c.detalle || "", total: c.origen === "sitio" ? "" : String(c.total / 100), moneda: c.moneda, idioma: c.idioma, porcentaje: String(Math.round((c.anticipo * 100) / c.total)), fecha, mas, fiscal: c.fiscal || undefined }; };
  /* Los datos de la factura, para completarlos cuando el cliente los mande. Se usan fuera del sitio: el recibo de Stripe no es un CFDI. */
  const FISCAL = { razon: "Razón social", rfc: "RFC o número fiscal", regimen: "Régimen fiscal", cp: "Código postal fiscal", cfdi: "Uso del CFDI", orden: "Orden de compra" };
  function formularioFiscal(c) {
    const id = (k) => `f-${k}-${c.id}`, d = c.fiscal || {}, suyo = (k, mas) => campo({ id: id(k), etiqueta: FISCAL[k], autocomplete: "off", value: d[k] || "", ...mas });
    return h("form", { novalidate: true, class: "formulario", onsubmit(e) {
      e.preventDefault();
      const f = e.currentTarget, fiscal = { ...d, ...Object.fromEntries(["razon", "rfc", "regimen", "cp", "cfdi"].map((k) => [k, f.elements[id(k)].value.trim()])) };
      guardar("lista", $("button[type=submit]", f), () => api("POST", "fiscal", { id: c.id, fiscal }), `Guardaste los datos de la factura de ${c.nombre}.`);
    } }, h("div", { class: "par" }, suyo("razon", { maxlength: 120 }), suyo("rfc", { maxlength: 20, autocapitalize: "characters" })), h("div", { class: "par" }, suyo("regimen", { maxlength: 80 }), suyo("cp", { maxlength: 10 })), suyo("cfdi", { maxlength: 80 }),
      h("div", { class: "acciones" }, h("button", { class: "boton-claro", type: "submit" }, "Guardar los datos"),
        c.fiscal && h("button", { type: "button", class: "enlace", onclick: (e) => guardar("lista", e.currentTarget, () => api("POST", "fiscal", { id: c.id, fiscal: null }), `${c.nombre} ya no necesita factura.`) }, "Ya no la necesita")));
  }
  function fichaContrato(c) {
    const [estado, tono] = estadoDe(c), saldo = saldoDe(c), porCobrar = debe(c), [delAnticipo, delSaldo] = movimientos(c).map(despues);
    const par = (a, b) => b && h("div", {}, h("dt", {}, a), h("dd", {}, b));
    const pagoAnticipo = c.anticipo_pagado ? `, pagado${c.fuera ? " por fuera" : ""} (${cuando(c.anticipo_pagado)})` : "";
    const activa = porPagar(c), sitio = delSitio(c), otra = suOtraReserva(c);
    return h("li", {}, h("details", { open: abierta === c.id, id: `c-${c.id}`, ontoggle: (e) => { if (e.currentTarget.open) abierta = c.id; else if (abierta === c.id) abierta = ""; } },
      h("summary", { "data-foco": c.id },
        h("span", { class: "quien" }, c.nombre), h("span", { class: "monto" }, dinero(c.total, c.moneda)),
        h("span", { class: "donde" }, [mayuscula(elDe(c)), c.lugar].filter(Boolean).join(", ")), h("span", { class: `como ${tono}` }, sitio && h("span", { class: "distintivo" }, "Desde el sitio · sin pagar"), !(sitio && activa) && h("span", {}, estado))),
      h("dl", { class: "ficha" },
        varios(c) && par("Días", [c.cuando || mayuscula(elDe(c)), fechasDe(c).length > 4 && h("details", { class: "mas" }, h("summary", { "data-foco": `t-${c.id}` }, "Ver todos"), h("ul", {}, fechasDe(c).map((f) => h("li", {}, mayuscula(fechaCorta(f))))))]),
        par("Hora", c.hora), par("Incluye", c.detalle),
        par("Anticipo", `${dinero(c.anticipo, c.moneda)}${pagoAnticipo}${delAnticipo}`),
        saldo > 0 && par("Saldo", `${dinero(saldo, c.moneda)}${c.saldo_pagado ? `, pagado (${cuando(c.saldo_pagado)})${delSaldo}` : c.factura_vence && (porCobrar || c.estado !== "cancelada") ? `, ${c.factura_vence < D.hoy ? "venció" : "vence"} el ${fechaCorta(c.factura_vence)}` : ""}`),
        par("Teléfono", c.telefono && h("a", { href: `tel:${numeroWhatsapp(c.telefono) ? `+${numeroWhatsapp(c.telefono)}` : c.telefono.replace(/\D/g, "")}` }, c.telefono)),
        par("Correo", c.correo),
        c.fiscal && par("Factura", cfdi(c.fiscal, c.fiscal_falta)), Object.entries(FISCAL).map(([k, nombre]) => par(nombre, c.fiscal?.[k])),
        sitio && par("Lo pidió", mayuscula(elDia(c.creado))),
        activa && c.vale && !c.caducada && par("Vale", `hasta el ${fechaCorta(c.vale)}`)),
      activa && (c.caducada ? h("p", { class: "nota" }, `Su enlace ya no sirve para pagar porque ${sitio ? "cambiaste o quitaste los precios, o faltan menos de 15 días" : "cada cotización vale 30 días y a más tardar hasta un día antes del evento"}. Si todavía quiere, `, h("a", { href: "#contratos/nueva", onclick: () => { borrador = { ...otraVez(c), ajeno: true }; } }, "hazle una cotización nueva"), ".") : sinCobro()),
      c.estado === "pendiente" && varios(c) && ocupadaPorOtro(c) && c.fecha >= D.hoy && h("p", { class: "nota" }, `${avisosDe(noSePueden(fechasDe(c)), "", true).join(" ")} Su enlace ya no cobra. Con los días que siguen libres, `, h("a", { href: "#contratos/nueva", onclick: () => { borrador = { ...otraVez(c), ajeno: true }; } }, "hazle una cotización nueva"), "."),
      claveDudosa(c) && h("p", { class: "nota" }, avisoClave(c).trim()),
      c.telefono && !numeroWhatsapp(c.telefono) && h("p", { class: "nota" }, "El teléfono no trae la clave de su país. Al abrir WhatsApp vas a tener que elegir el contacto."),
      sinFactura(c) && h("p", { class: "nota" }, "La factura del saldo no ha salido."),
      c.estado === "cancelada" && c.pago && !doble(c) && h("p", { class: "nota" }, porCobrar ? "Se canceló a última hora y el saldo quedó por cobrar." : pendiente(c) ? `${loQueFalta(c)}${c.falta_devolver > 0 && c.puede_volver ? " Si prefiere otra fecha, pónsela aquí abajo y lo pagado se conserva." : ""}` : `${{ cliente: "Canceló el cliente.", vicente: "Canceló Vicente.", nadie: "Se canceló sin culpa de nadie." }[c.cancelo] || "Se canceló."} No falta devolverle nada.`),
      h("div", { class: "acciones" },
        otra ? h("a", { class: "boton", href: `#contratos/${otra.id}` }, "Ver la que pagó")
          : sitio ? escribirle(c, activa ? pendienteDe(c) : "otraFecha", activa ? "Escribirle" : "Ofrecerle otra fecha", "boton")
          : activa && escribirle(c, c.caducada ? "vencida" : "nueva", c.caducada ? "Escribirle" : "Enviar", "boton"),
        sinFactura(c) && botonFactura(c, "lista"),
        porCobrar && (c.factura_url || c.fuera) && escribirle(c, "saldo", "Recordar el saldo", "boton"),
        c.estado !== "cancelada" && botonCopiar("Copiar enlace", urlDe(c)),
        h("a", { class: "boton-claro", href: urlDe(c), ...afuera }, "Ver como cliente"),
        porCobrar ? botonPagado(c, "saldo", "lista") : activa && botonPagado(c, "anticipo", "lista"),
        pendiente(c) && botonSaldado(c, "lista"),
        c.pago && !c.fuera && h("a", { class: "enlace", href: pagoEnStripe(c), ...afuera }, c.saldo_pagado ? "Abrir el anticipo en Stripe" : "Abrir el pago en Stripe"),
        c.saldo_pagado && c.factura && h("a", { class: "enlace", href: facturaEnStripe(c), ...afuera }, "Abrir el saldo en Stripe"),
        porCobrar && c.estado === "cancelada" && botonPerdonar(c, "lista"),
        c.estado === "conflicto" ? botonResuelto(c, "lista") : c.estado !== "cancelada" && h("button", { type: "button", class: "enlace peligro", "data-foco": `x-${c.id}`, onclick: (e) => cancelar(c, "lista", e.currentTarget) }, "Cancelar contratación"),
        seOlvida(c) && h("button", { type: "button", class: "enlace peligro", "data-foco": `o-${c.id}`, onclick: (e) => olvidarCliente(c, e.currentTarget) }, "Borrar datos del cliente")),
      (c.estado === "conflicto" ? !doble(c) : c.puede_volver || (/apartada|liquidada/.test(c.estado) && enPie(c) && ultimo(c) >= D.hoy)) && h("details", { class: "mas" }, h("summary", { "data-foco": `m-${c.id}` }, /conflicto|cancelada/.test(c.estado) ? "Ponerle otra fecha" : "Cambiar fecha, hora o lugar"), formularioCambio(c)),
      c.nombre !== BORRADOS && !/cancelada|conflicto/.test(c.estado) && h("details", { class: "mas" }, h("summary", { "data-foco": `q-${c.id}` }, c.fiscal ? "Completar los datos de la factura" : "Necesita factura"), formularioFiscal(c))));
  }
  armar.lista = () => {
    const viva = (c) => c.estado !== "cancelada" && ultimo(c) >= D.hoy || c.estado === "conflicto" || debe(c) || pendiente(c);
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
    // Una solicitud sin atender va primero: es lo que trae a la gente aquí desde el aviso.
    const partes = [bloque("lista", "Contrataciones"), bloque("propuestas", "Solicitudes")];
    return [h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Contratos"), h("a", { class: "boton", href: "#contratos/nueva", onclick: () => { if (borrador.ajeno) borrador = {}; } }, "Nueva cotización")), ...(propuestas().some((p) => !p.atendida) ? partes.reverse() : partes)];
  };

  /* ---------- Solicitudes: precios para fiestas, propuestas de negocios, dudas y propinas pendientes ---------- */
  const PARA = { fiesta: "Fiesta particular", festival: "Festival o foro", casino: "Casino u hotel", bar: "Bar o antro", marca: "Marca o empresa", gobierno: "Gobierno o causa", disquera: "Disquera o editora", duda: "Duda o aclaración", propina: "Propina" };
  /* Lo que hace falta para la factura lo dice el servidor: a una empresa de otro país no se le piden el régimen ni el uso del CFDI. */
  const PIDELE = { rfc: "RFC o número fiscal", razon: "razón social", regimen: "régimen fiscal", cp: "código postal fiscal", cfdi: "uso del CFDI" };
  const cfdi = (d, falta = []) => `La necesita${falta.length ? `. ${d.rfc || d.razon ? "Falta pedirle" : "Antes de que pague, pídele"} ${enLista(falta.map((k) => PIDELE[k]))}` : " y ya mandó sus datos"}.${d.rfc && !d.regimen && !falta.includes("regimen") ? " Su número fiscal es de otro país, así que no lleva régimen." : ""} El recibo de Stripe no es una factura fiscal.`;
  const PIDE = { motivo: "Motivo", interes: "Interés", cancion: "Canción", uso: "Uso", zona: "Zona", desde: "Primer día", hasta: "Último día", dias: "Días", hora: "Hora", formato: "Formato", duracion: "Tiempo", aforo: "Público", entrada: "Entrada", espacio: "Escenario", sonido: "Sonido y luces", hospedaje: "Viaje y hospedaje", imagen: "Grabación e imagen", exclusividad: "Exclusividad", trato: "Pago", porciento: "Porcentaje", boleto: "Boleto", plazo: "Cuándo paga", presupuesto: "Ofrece", moneda: "Moneda", razon: "Razón social", rfc: "RFC o número fiscal", regimen: "Régimen fiscal", cp: "Código postal", cfdi: "Uso del CFDI", orden: "Orden de compra" };
  /** Lo que escribió, renglón por renglón y con las fechas en palabras. La moneda sola se dice si no puso una cantidad. */
  const loPedido = (d, sin = []) => Object.entries(PIDE).filter(([k]) => d[k] && !sin.includes(k) && !(k === "moneda" && d.presupuesto)).map(([k, nombre]) => [k === "presupuesto" && d.desde ? "Ofrece por día" : nombre, esFecha(d[k]) ? mayuscula(fechaCorta(d[k])) : d[k]]);
  /* [saludo, asunto] según lo que pidió. {de} es la empresa o, en una fiesta, el lugar. */
  const GRACIAS = {
    es: { negocio: ["Hola, {nombre}. Recibimos tu solicitud de cotización de Vicente Diablo para {de}. Gracias por escribir. Te mandamos la cotización con el enlace para apartar la fecha.", "Tu solicitud de cotización de Vicente Diablo"], disquera: ["Hola, {nombre}. Recibimos tu propuesta de {de} para Vicente Diablo. Gracias por escribir. La revisamos y te contestamos por este medio.", "Tu propuesta para Vicente Diablo"], fiesta: ["Hola, {nombre}. Recibimos tu solicitud para llevar a Vicente Diablo a {de}. Gracias por escribir.", "Vicente Diablo en tu fiesta"], duda: ["Hola, {nombre}. Recibimos tu mensaje sobre Vicente Diablo. Gracias por escribir.", "Tu mensaje sobre Vicente Diablo"], propina: ["Hola. Ya puedes dejarle tu propina a Vicente Diablo aquí {enlace}", "Tu propina para Vicente Diablo"] },
    en: { negocio: ["Hello, {nombre}. We received your request for a Vicente Diablo quote for {de}. Thank you for writing. We will send you the quote with a link to book the date.", "Your quote request for Vicente Diablo"], disquera: ["Hello, {nombre}. We received your proposal from {de} for Vicente Diablo. Thank you for writing. We will review it and reply here.", "Your proposal for Vicente Diablo"], fiesta: ["Hello, {nombre}. We received your request to have Vicente Diablo play in {de}. Thank you for writing.", "Vicente Diablo at your party"], duda: ["Hello, {nombre}. We received your message about Vicente Diablo. Thank you for writing.", "Your message about Vicente Diablo"], propina: ["Hello. You can now leave Vicente Diablo your tip here {enlace}", "Your tip for Vicente Diablo"] },
    nl: { negocio: ["Hallo {nombre}. We hebben je aanvraag voor een offerte van Vicente Diablo voor {de} ontvangen. Bedankt voor je bericht. We sturen je de offerte met een link om de datum vast te leggen.", "Je offerteaanvraag voor Vicente Diablo"], disquera: ["Hallo {nombre}. We hebben je voorstel van {de} voor Vicente Diablo ontvangen. Bedankt voor je bericht. We bekijken het en antwoorden je hier.", "Je voorstel voor Vicente Diablo"], fiesta: ["Hallo {nombre}. We hebben je aanvraag voor een optreden van Vicente Diablo in {de} ontvangen. Bedankt voor je bericht.", "Vicente Diablo op je feest"], duda: ["Hallo {nombre}. We hebben je bericht over Vicente Diablo ontvangen. Bedankt voor je bericht.", "Je bericht over Vicente Diablo"], propina: ["Hallo. Je kunt Vicente Diablo nu hier je fooi geven {enlace}", "Je fooi voor Vicente Diablo"] },
    fr: { negocio: ["Bonjour {nombre}. Nous avons bien reçu votre demande de devis de Vicente Diablo pour {de}. Merci de nous avoir écrit. Nous vous enverrons le devis avec un lien pour réserver la date.", "Votre demande de devis pour Vicente Diablo"], disquera: ["Bonjour {nombre}. Nous avons bien reçu votre proposition de {de} pour Vicente Diablo. Merci de nous avoir écrit. Nous l’étudions et vous répondons ici.", "Votre proposition pour Vicente Diablo"], fiesta: ["Bonjour {nombre}. Nous avons bien reçu votre demande pour faire venir Vicente Diablo à {de}. Merci de nous avoir écrit.", "Vicente Diablo à votre fête"], duda: ["Bonjour {nombre}. Nous avons bien reçu votre message au sujet de Vicente Diablo. Merci de nous avoir écrit.", "Votre message au sujet de Vicente Diablo"], propina: ["Bonjour. Tu peux maintenant laisser ton pourboire à Vicente Diablo ici {enlace}", "Ton pourboire pour Vicente Diablo"] },
  };
  const propuestas = () => D.propuestas || [];
  const deDonde = (p) => [p.empresa, p.ciudad].filter(Boolean).join(", ");
  const sinPuesto = (p) => p.nombre.split(/[,(]/)[0].trim() || p.nombre; // el sitio pide nombre y puesto en el mismo renglón
  const deQuien = (p) => p.empresa || sinPuesto(p) || p.correo;
  const cuandoDe = (p) => (esFecha(p.cuando) ? mayuscula(fechaCorta(p.cuando)) : p.cuando); // de una fiesta llega el día elegido en el calendario
  const deLaMisma = (p, c) => Boolean((c.correo && c.correo === p.correo) || (digitos(c.telefono).length >= 8 && digitos(c.telefono) === digitos(p.telefono))); // igual que el servidor
  async function borrarPropuesta(p, boton) {
    if (!await confirmar(`¿Borrar la solicitud de ${deQuien(p)}?`, "Se borran sus datos y lo que escribió. No se puede deshacer.", "Sí, borrar")) return;
    guardar("propuestas", boton, () => api("DELETE", "propuesta", { id: p.id }), `Borraste la solicitud de ${deQuien(p)}.`);
  }
  const marcar = (p, atendida, boton) => guardar("propuestas", boton, () => api("POST", "propuesta", { id: p.id, atendida }), () => ({
    texto: atendida ? `La solicitud de ${deQuien(p)} quedó como atendida.` : `La solicitud de ${deQuien(p)} volvió a quedar sin atender.`,
    extra: atendida ? () => h("button", { type: "button", class: "enlace", onclick: (e) => marcar(p, false, e.currentTarget) }, "Deshacer") : null,
  }));
  const llano = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  /* Los días que pidió: uno, del primero al último o, cada semana, los que marcó entre esas fechas. Los de antes solo traen los nombres en «cuándo». */
  function diasPedidos(p) {
    const d = p.datos || {}, a = [p.cuando, d.desde].find(esFecha);
    if (!a) return [];
    if (!esFecha(d.desde)) return [a];
    const dichos = llano(d.dias || (p.cuando || "").split(/,? del? \d|,? desde el /)[0]), cuales = SEMANA.map((x, i) => [llano(x.replace("Los ", "")).slice(0, 5), i]).filter(([x]) => dichos.includes(x)).map(([, i]) => i);
    const z = esFecha(d.hasta) ? d.hasta : cuales.length ? masDias(d.desde, 6) : d.desde, dias = entreDias(d.desde, z, cuales);
    return (esFecha(d.hasta) ? dias : dias.slice(0, 1)).filter((f) => f > D.hoy); // sin último día no se sabe cuántos son
  }
  /* En qué moneda se le cotiza: la que eligió, la de su presupuesto, la de la zona o el país, y luego la que digan juntos su teléfono y su idioma. Vacía si queda duda. */
  const DE_EUROPA = /\b(espana|spain|spanje|espagne|francia|france|frankrijk|paises bajos|holanda|holland|netherlands|nederland|pays-bas|belgica|belgium|belgie|belgique|alemania|germany|duitsland|deutschland|allemagne|italia|italy|italie|portugal|austria|irlanda|ireland|grecia|greece|luxemburgo|luxembourg|finlandia|finland)\b/;
  const DE_MEXICO = /\b(mexico|mexique|cdmx|oaxaca|puerto escondido|mazunte|zipolite|huatulco)\b/;
  function monedaDe(p) {
    const d = p.datos || {}, de = (...l) => l.map((x) => /\b(MXN|USD|EUR)$/.exec(x || "")?.[1].toLowerCase()).find(Boolean), escrita = de(d.presupuesto, d.boleto), dicha = escrita || de(d.moneda);
    // En español el formulario ya trae pesos: sin una cantidad escrita y con el evento en Europa, puede que no los haya elegido.
    if (dicha === "mxn" && !escrita && DE_EUROPA.test(llano(p.ciudad))) return "";
    if (dicha) return dicha;
    const zona = llano(d.zona), lugar = llano(p.ciudad);
    if (zona === "europa" || DE_EUROPA.test(lugar)) return "eur";
    if (/costa|mexico/.test(zona) || DE_MEXICO.test(lugar)) return "mxn";
    const n = claveDudosa({ ...p, moneda: "mxn" }) ? "" : numeroWhatsapp(p.telefono);
    const dicen = [/^52/.test(n) ? "mxn" : /^1\d{10}$/.test(n) ? "usd" : /^(3[0-4]|39|43|49|35[1-3]|358)/.test(n) ? "eur" : "", /^(nl|fr)$/.test(p.idioma) ? "eur" : ""].filter(Boolean);
    return dicen.every((x) => x === dicen[0]) ? dicen[0] || "" : "";
  }

  /* Lo que ya se sabe de la solicitud entra a la cotización, en el idioma de quien la va a leer. El precio siempre se escribe a mano. */
  const OPCIONES = {
    tiempo: ["30 minutos", "45 minutos", "1 hora", "1 hora y media", "2 horas", "3 horas", "Más de 3 horas"],
    sonido: ["Los ponen ellos", "Ponen una parte", "Que los lleve Vicente"], hospedaje: ["Los cubren ellos", "Cubren una parte", "Que vayan en el precio"], exclusividad: ["Dos semanas", "Un mes", "Tres meses"],
    imagen: ["Sin grabar", "Fragmentos en redes", "Todo el show, grabado o en vivo", "En anuncios pagados", "Solo en el evento", "En redes de la marca"], // las dos últimas, del formulario anterior
  };
  const INCLUYE = {
    es: { quien: "Para {x}.", solo: "Vicente Diablo solo", duo: "Vicente Diablo a dúo", trio: "Vicente Diablo en trío", banda: "Vicente Diablo con banda", libre: "Presentación de Vicente Diablo", tiempo: ["30 minutos", "45 minutos", "1 hora", "1 hora y media", "2 horas", "3 horas", "más de 3 horas"], diario: " cada día", una: "una presentación cada día",
      sonido: ["El sonido y las luces los pone quien contrata.", "Quien contrata pone una parte del sonido y las luces.", "Vicente lleva el sonido y las luces."], hospedaje: ["El viaje y el hospedaje los cubre quien contrata.", "Quien contrata cubre una parte del viaje y el hospedaje.", "El precio incluye viaje y hospedaje."],
      exclusividad: ["Exclusividad de dos semanas en la ciudad.", "Exclusividad de un mes en la ciudad.", "Exclusividad de tres meses en la ciudad."],
      imagen: ["Sin grabación.", "Se pueden grabar fragmentos para redes.", "Se puede grabar o transmitir todo el show.", "Su imagen se puede usar en anuncios pagados.", "Su imagen se usa solo en el evento.", "Su imagen se puede usar en las redes de la marca."],
      antes: "Todo se paga antes del evento.", boleto: ", con boletos de {x}", entrada: "Además, el {p} % de la entrada{boleto}, que se paga al cerrar la noche.", venta: "Además, el {p} % de la venta, que se paga al cerrar la noche." },
    en: { quien: "For {x}.", solo: "Vicente Diablo solo", duo: "Vicente Diablo as a duo", trio: "Vicente Diablo as a trio", banda: "Vicente Diablo with his band", libre: "Performance by Vicente Diablo", tiempo: ["30 minutes", "45 minutes", "1 hour", "an hour and a half", "2 hours", "3 hours", "more than 3 hours"], diario: " each day", una: "one show each day",
      sonido: ["The client provides the sound and lights.", "The client provides part of the sound and lights.", "Vicente brings the sound and lights."], hospedaje: ["The client covers travel and lodging.", "The client covers part of the travel and lodging.", "Travel and lodging are included in the price."],
      exclusividad: ["Two weeks of exclusivity in the city.", "One month of exclusivity in the city.", "Three months of exclusivity in the city."],
      imagen: ["No recording.", "Clips may be recorded for social media.", "The full show may be recorded or streamed.", "His image may be used in paid ads.", "His image is used only at the event.", "His image may be used on the brand’s social media."],
      antes: "Everything is paid before the event.", boleto: ", with tickets at {x}", entrada: "Plus {p}% of the door{boleto}, paid at the end of the night.", venta: "Plus {p}% of sales, paid at the end of the night." },
    nl: { quien: "Voor {x}.", solo: "Vicente Diablo solo", duo: "Vicente Diablo als duo", trio: "Vicente Diablo als trio", banda: "Vicente Diablo met band", libre: "Optreden van Vicente Diablo", tiempo: ["30 minuten", "45 minuten", "1 uur", "anderhalf uur", "2 uur", "3 uur", "meer dan 3 uur"], diario: " per dag", una: "één optreden per dag",
      sonido: ["De opdrachtgever regelt het geluid en het licht.", "De opdrachtgever regelt een deel van het geluid en het licht.", "Vicente neemt het geluid en het licht mee."], hospedaje: ["De opdrachtgever betaalt reis en verblijf.", "De opdrachtgever betaalt een deel van reis en verblijf.", "Reis en verblijf zitten in de prijs."],
      exclusividad: ["Twee weken exclusiviteit in de stad.", "Eén maand exclusiviteit in de stad.", "Drie maanden exclusiviteit in de stad."],
      imagen: ["Geen opnames.", "Er mogen fragmenten worden opgenomen voor sociale media.", "De hele show mag worden opgenomen of live uitgezonden.", "Zijn beeld mag in betaalde advertenties worden gebruikt.", "Zijn beeld wordt alleen op het evenement gebruikt.", "Zijn beeld mag op de sociale media van het merk worden gebruikt."],
      antes: "Alles wordt vóór het evenement betaald.", boleto: ", met kaartjes van {x}", entrada: "Daarnaast {p}% van de entree{boleto}, te betalen aan het eind van de avond.", venta: "Daarnaast {p}% van de omzet, te betalen aan het eind van de avond." },
    fr: { quien: "Pour {x}.", solo: "Vicente Diablo en solo", duo: "Vicente Diablo en duo", trio: "Vicente Diablo en trio", banda: "Vicente Diablo avec son groupe", libre: "Concert de Vicente Diablo", tiempo: ["30 minutes", "45 minutes", "1 heure", "1 heure et demie", "2 heures", "3 heures", "plus de 3 heures"], diario: " par jour", una: "un concert par jour",
      sonido: ["Le son et les lumières sont fournis par l’organisateur.", "L’organisateur fournit une partie du son et des lumières.", "Vicente apporte le son et les lumières."], hospedaje: ["Le voyage et l’hébergement sont à la charge de l’organisateur.", "L’organisateur prend en charge une partie du voyage et de l’hébergement.", "Le voyage et l’hébergement sont compris dans le prix."],
      exclusividad: ["Deux semaines d’exclusivité dans la ville.", "Un mois d’exclusivité dans la ville.", "Trois mois d’exclusivité dans la ville."],
      imagen: ["Aucun enregistrement.", "Des extraits peuvent être enregistrés pour les réseaux sociaux.", "Le concert entier peut être enregistré ou diffusé en direct.", "Son image peut être utilisée dans des publicités payantes.", "Son image n’est utilisée que pendant l’événement.", "Son image peut être utilisée sur les réseaux sociaux de la marque."],
      antes: "Tout est payé avant l’événement.", boleto: ", avec des billets à {x}", entrada: "En plus, {p} % des entrées{boleto}, à régler en fin de soirée.", venta: "En plus, {p} % des ventes, à régler en fin de soirée." },
  };
  const conPorcentaje = (d) => /orcentaje/.test(d.trato || ""), porciento = (d) => parseInt(d.porciento, 10) || 0;
  const formatoDe = (d) => ["solo", "duo", "trio", "banda"].find((f) => new RegExp(`\\b${f}$`).test(llano(d.formato)));
  /* Lo que el sitio cobra hoy por lo que pidió para su fiesta. Null si no hay precio publicado. */
  function publicado(p) {
    const d = p?.datos || {}, t = p?.para === "fiesta" && D.ajustes.tarifas, zona = { "Costa de Oaxaca": "costa", "Otra parte de México": "mexico", Europa: "europa" }[d.zona], f = formatoDe(d), precio = t && zona && f && t.precios?.[zona]?.[f];
    if (!precio) return null;
    const base = zona === "europa" ? "eur" : "mxn", vio = monedaDe(p) || base; // en la moneda en que lo va a pagar, con la misma cuenta del sitio
    return { precio: enOtraMoneda(precio, base, vio, t.cambio), moneda: vio, horas: t.formatos?.[f]?.horas, sonido: t.sonido };
  }
  /* A una marca o a un gobierno no se les conoce por el lugar: su nombre va en lo que incluye y no en «Lugar y ciudad». */
  const ajena = (p) => ["marca", "gobierno"].includes(p.para);
  /* Un renglón por cada cosa que dijo. De cuándo paga solo entra «Todo antes», que es como cobra el sitio: lo demás se avisa junto al anticipo. */
  function loQueIncluye(p, dias) {
    const d = p.datos || {}, l = INCLUYE[p.idioma] || INCLUYE.es, formato = formatoDe(d);
    const elegida = (que, dato = d[que]) => l[que][OPCIONES[que].indexOf(dato)], tiempo = elegida("tiempo", d.duracion) || l.tiempo[[.5, .75, 1, 1.5, 2, 3].indexOf(publicado(p)?.horas)], muchos = dias > 1;
    const toca = tiempo ? `${formato ? l[formato] : l.libre}, ${tiempo}${muchos ? l.diario : ""}` : muchos ? `${formato ? l[formato] : "Vicente Diablo"}, ${l.una}` : formato && l[formato];
    const parte = conPorcentaje(d) && porciento(d) > 0 && l[/venta/.test(d.trato) ? "venta" : "entrada"].replace("{p}", porciento(d)).replace("{boleto}", d.boleto ? l.boleto.replace("{x}", d.boleto) : "");
    const pide = [toca && `${toca}.`, elegida("sonido"), elegida("hospedaje"), elegida("imagen"), elegida("exclusividad"), parte, d.plazo === "Todo antes" && l.antes].filter(Boolean);
    if (pide.length && ajena(p) && p.empresa) pide.unshift(l.quien.replace("{x}", () => p.empresa)); // solo, el nombre no dice qué incluye
    return pide.join("\n");
  }
  function borradorDe(p) {
    const d = p.datos || {}, dias = diasPedidos(p), [fecha, ...mas] = dias.slice(0, TOPE_DIAS);
    return {
      de: p.id, ajeno: true, nombre: sinPuesto(p), correo: p.correo, telefono: p.telefono, lugar: [!ajena(p) && p.empresa, d.espacio, p.ciudad].filter(Boolean).join(", ").slice(0, 160), idioma: p.idioma,
      ...(fecha && { fecha }), mas, ...(/^\d\d:\d\d$/.test(d.hora || "") && { hora: d.hora }), moneda: monedaDe(p), detalle: loQueIncluye(p, dias.length),
      ...(d.factura && { fiscal: Object.fromEntries(Object.keys(FISCAL).filter((k) => d[k]).map((k) => [k, d[k]])) }),
    };
  }
  /* Lo que quien cotiza tiene que saber de sus días antes de ponerle precio. */
  function sobreSusDias(p) {
    const d = p.datos || {}, dias = diasPedidos(p), libres = dias.length - noSePueden(dias).length;
    return [
      dias.length > 1 && `Son ${dias.length > TOPE_DIAS ? `más de ${TOPE_DIAS}` : dias.length} días${libres < dias.length ? `, y ${libres ? `${libres} siguen libres` : "ninguno está libre"}` : ""}.`, ...avisosDe(dias),
      d.dias && !d.hasta && "No dijo hasta cuándo, así que la cotización abre con el primer día. Agrega los demás.", dias.length > TOPE_DIAS && `En una cotización caben ${TOPE_DIAS}. Haz otra para los demás.`,
    ].filter(Boolean).join(" ");
  }
  function fichaPropuesta(p) {
    const par = (a, b) => b && h("div", {}, h("dt", {}, a), h("dd", {}, b)), d = p.datos || {}, contrato = d.contrato && D.cotizaciones.find((c) => c.id === d.contrato);
    // Con una disquera se acuerdan derechos, no un día: la cotización del panel aparta fechas y es un contrato de presentación.
    const cobrable = !["duda", "propina"].includes(p.para), seCotiza = cobrable && p.para !== "disquera";
    const [saludo, asunto] = (GRACIAS[p.idioma] || GRACIAS.es)[GRACIAS.es[p.para] ? p.para : "negocio"];
    const hola = saludo.replace("{nombre}", () => sinPuesto(p)).replace("{de}", () => p.empresa || p.ciudad).replace("{enlace}", () => `${location.origin}/${GRACIAS[p.idioma] ? p.idioma : "es"}/`);
    const deDias = cobrable && !p.atendida && sobreSusDias(p), cotizar = (clase) => h("a", { class: clase, href: "#contratos/nueva", onclick: () => { if (borrador.de !== p.id) borrador = borradorDe(p); } }, "Hacer cotización");
    const enPesos = { ...p, moneda: "mxn" }; // aquí todavía no hay moneda: solo cuenta el idioma para dudar de la clave de país
    return h("li", {}, h("details", { open: abierta === p.id, id: `c-${p.id}`, ontoggle: (e) => { if (e.currentTarget.open) abierta = p.id; else if (abierta === p.id) abierta = ""; } },
      h("summary", { "data-foco": p.id }, h("span", { class: "quien" }, deQuien(p)), h("span", { class: "donde" }, [p.ciudad, cuandoDe(p), d.motivo, p.para === "propina" && d.presupuesto].filter(Boolean).join(". ")), h("span", { class: "como" }, PARA[p.para] || "")),
      h("dl", { class: "ficha" },
        loPedido(d).map(([a, b]) => par(a, b)), d.factura && par("Factura", cfdi(d, p.fiscal_falta)), par(p.para === "duda" ? "Escribió" : "Agrega", d.mas),
        d.contrato && par("Contratación", contrato ? h("a", { href: `#contratos/${contrato.id}` }, `${contrato.nombre}, ${fechaCorta(contrato.fecha)}`) : "La que trae no está en tus contratos."),
        par(p.para === "duda" ? "Nombre" : "Escribe", [p.nombre, d.puesto].filter(Boolean).join(", ")), par("Correo", p.correo),
        par("Teléfono", p.telefono && h("a", { href: `tel:${numeroWhatsapp(p.telefono) ? `+${numeroWhatsapp(p.telefono)}` : p.telefono.replace(/\D/g, "")}` }, p.telefono)),
        par("Llegó", mayuscula(elDia(p.creado))), p.atendida && par("Atendida", mayuscula(elDia(p.atendida)))),
      deDias && h("p", { class: "nota" }, deDias),
      p.para === "propina" && h("p", { class: "nota" }, cobrosApagados() ? "Quiso dejarla con los cobros apagados. Escríbele cuando los enciendas." : "Quiso dejarla con los cobros apagados. Ya puedes mandarle el enlace."),
      claveDudosa(enPesos) && h("p", { class: "nota" }, avisoClave(enPesos).trim()),
      p.telefono && !numeroWhatsapp(p.telefono) && h("p", { class: "nota" }, "El teléfono no trae la clave de su país. Al abrir WhatsApp vas a tener que elegir el contacto."),
      h("div", { class: "acciones" },
        // La página promete contestar por correo, y lo que cierra el trato es la cotización: WhatsApp va al final.
        seCotiza && cotizar("boton"),
        h("a", { class: seCotiza ? "boton-claro" : "boton", href: conCorreo(p.correo, asunto, hola) }, "Correo"),
        p.telefono && h("a", { class: "boton-claro", href: whatsapp(hola, p.telefono), ...afuera }, "WhatsApp"),
        h("button", { type: "button", class: "enlace", "data-foco": `a-${p.id}`, onclick: (e) => marcar(p, !p.atendida, e.currentTarget) }, p.atendida ? "Regresar a sin atender" : "Atendida"),
        h("button", { type: "button", class: "enlace peligro", "data-foco": `b-${p.id}`, onclick: (e) => borrarPropuesta(p, e.currentTarget) }, "Borrar"))));
  }
  armar.propuestas = () => {
    const todas = propuestas(), nuevas = todas.filter((p) => !p.atendida), vistas = todas.filter((p) => p.atendida);
    if (!todas.length) return h("p", { class: "vacio" }, "Todavía no hay solicitudes. Aquí llega lo que la gente pide en el sitio, sea el precio de una fiesta, la propuesta de un bar, un festival o una marca, o una duda.");
    return [
      nuevas.length ? h("ul", { class: "filas contratos" }, nuevas.map(fichaPropuesta)) : h("p", { class: "vacio" }, "No hay solicitudes sin atender."),
      vistas.length > 0 && h("details", { class: "mas", open: vistas.some((p) => p.id === abierta) }, h("summary", {}, `Atendidas (${vistas.length})`), h("ul", { class: "filas contratos" }, vistas.map(fichaPropuesta))),
      h("p", { class: "nota" }, "Cada solicitud se borra sola a los 12 meses de recibida."),
    ];
  };

  let borrador = {}, recien = null; // lo escrito en la cotización nueva y la que se acaba de crear
  armar.nueva = () => {
    if (recien) {
      const c = recien;
      return h("div", { class: "lista-ya" }, sinCobro() || h("p", {}, `Mándale el enlace. Ahí ve el detalle y paga el anticipo de ${dinero(c.anticipo, c.moneda)}. ${varios(c) ? "Sus días se apartan juntos" : "La fecha se aparta"} cuando paga.${c.vale ? ` Puede pagar hasta el ${fechaCorta(c.vale)}.` : ""}`),
        h("p", { class: "direccion" }, urlDe(c)),
        h("div", { class: "acciones" }, escribirle(c, "nueva", "Enviar", "boton"), botonCopiar("Copiar enlace", urlDe(c)), h("a", { class: "boton-claro", href: urlDe(c), ...afuera }, "Ver como cliente")),
        h("p", {}, h("a", { class: "enlace", href: "#contratos" }, "Ver todos los contratos")));
    }
    const b = borrador, manda = h("p", { class: "nota", id: "reparto", "aria-live": "polite" }), choque = h("p", { class: "nota", "aria-live": "polite" });
    const boton = h("button", { class: "boton", type: "submit" }, "Crear cotización"), dia1 = campo({ id: "fecha", etiqueta: "Fecha", type: "date", min: masDias(D.hoy, 1), value: b.fecha || "" });
    // Viene de una solicitud: lo que pidieron queda a la vista mientras se le pone precio.
    const pedida = propuestas().find((p) => p.id === b.de), pide = pedida?.datos || {}, mas = [...(b.mas || [])], enSitio = publicado(pedida), resto = { de: b.de, ajeno: b.ajeno, fiscal: b.fiscal, mas }, dato = (a, x) => x && h("div", {}, h("dt", {}, a), h("dd", {}, x));
    const aparte = [pide.exclusividad && "exclusividad en la ciudad", /anuncios/.test(pide.imagen || "") && "usar su imagen en anuncios pagados", /^Todo el show/.test(pide.imagen || "") && "grabar o transmitir todo el show"].filter(Boolean);
    const f = h("form", { novalidate: true, class: "formulario" }, sinCobro(),
      pedida && h("details", { class: "mas pedida", open: true }, h("summary", {}, `Lo que pidió ${deQuien(pedida)}`), h("dl", { class: "ficha" }, dato("Cuándo", cuandoDe(pedida)), loPedido(pide, ["desde", "hasta", "dias"]).map(([a, x]) => dato(a, x)), pide.factura && dato("Factura", cfdi(pide, pedida.fiscal_falta)), dato("Agrega", pide.mas))),
      campo({ id: "nombre", etiqueta: "Cliente", ayuda: "Como quieres que lo lea en su cotización.", maxlength: 80, autocomplete: "off", value: b.nombre || "" }),
      h("div", { class: "par" },
        dia1,
        campo({ id: "hora", etiqueta: "Hora", type: "time", value: b.hora || "" })),
      masFechas("mas", mas, () => { borrador = { ...borrador, mas }; f.setAttribute("data-escrito", ""); cuentas(); }),
      choque,
      campo({ id: "lugar", etiqueta: "Lugar y ciudad", maxlength: 160, autocomplete: "off", value: b.lugar || "" }),
      campo({ id: "detalle", etiqueta: "Qué incluye", ayuda: "Formato, horas, sonido y traslado, si van en el precio.", rows: pedida ? 6 : 3, maxlength: 1000, value: b.detalle || "" }),
      h("div", { class: "par" },
        campo({ id: "total", etiqueta: "Precio total", inputmode: "decimal", autocomplete: "off", value: b.total || "" }),
        campo({ id: "moneda", etiqueta: "Moneda", opciones: [...(b.moneda === "" ? [["", "Elige la moneda"]] : []), ["mxn", "Pesos"], ["usd", "Dólares"], ["eur", "Euros"]], value: b.moneda ?? "mxn" })),
      enSitio && h("p", { class: "nota" }, `En el sitio esto cuesta ${dinero(enSitio.precio, enSitio.moneda)}${enSitio.horas ? `, ${enSitio.horas} ${enSitio.horas === 1 ? "hora" : "horas"}` : ""}${{ incluido: " y con el sonido incluido", aparte: " y con el sonido aparte", cliente: " y el sonido lo pone quien contrata" }[enSitio.sonido] || ""}.`),
      aparte.length > 0 && h("p", { class: "nota" }, `Pidió ${enLista(aparte)}. Se cobra aparte, así que súmalo al precio o quítalo de «Qué incluye».`),
      conPorcentaje(pide) && h("p", { class: "nota" }, `Pidió ${porciento(pide) ? `el ${porciento(pide)} %` : "un porcentaje"} de la ${/venta/.test(pide.trato) ? "venta" : "entrada"}. Aquí va la cantidad garantizada, que es lo que se cobra en línea. El porcentaje ${porciento(pide) ? "queda escrito" : "escríbelo"} en «Qué incluye».`),
      h("div", { class: "par" },
        campo({ id: "porcentaje", etiqueta: "Anticipo (%)", inputmode: "numeric", maxlength: 3, value: b.porcentaje || "50" }),
        campo({ id: "idioma", etiqueta: "Idioma del cliente", opciones: [["es", "Español"], ["en", "Inglés"], ["nl", "Neerlandés"], ["fr", "Francés"]], value: b.idioma || "es" })),
      manda,
      /^(Mitad antes|A \d)/.test(pide.plazo || "") && h("p", { class: "nota" }, `Pidió pagar ${pide.plazo.charAt(0).toLowerCase()}${pide.plazo.slice(1)}. En línea el anticipo y el saldo se cobran antes del evento. Ponte de acuerdo antes de mandarla.`),
      campo({ id: "correo", etiqueta: "Correo del cliente (opcional)", ayuda: "Solo para tenerlo a la mano. El cliente escribe el suyo al pagar.", type: "email", maxlength: 200, autocomplete: "off", value: b.correo || "" }),
      campo({ id: "telefono", etiqueta: "Teléfono del cliente (opcional)", ayuda: "Con él, WhatsApp abre directo su conversación.", type: "tel", maxlength: 30, autocomplete: "off", value: b.telefono || "" }),
      h("div", { class: "acciones" }, boton, h("a", { class: "enlace", href: "#contratos" }, "Volver sin crear")));
    const e = f.elements;
    // El saldo vence 7 días antes o, si ya no se alcanza, al día siguiente del anticipo.
    const fechas = () => unicos([e.fecha.value, ...mas]);
    const limite = () => { const [f] = fechas(); if (!f || f < D.hoy) return "7 días antes del evento"; const v = masDias(f, -7); return v > masDias(D.hoy, 1) ? `el ${fechaCorta(v)}` : "al día siguiente"; };
    const primerDia = $("label", dia1);
    const cuentas = () => {
      const total = centavos(e.total.value), p = Number(e.porcentaje.value);
      const anticipo = Math.round((total * p) / 100), saldo = total - anticipo;
      manda.textContent = total > 0 && e.moneda.value && Number.isInteger(p) && p >= 10 && p <= 100 ? `Paga ${dinero(anticipo, e.moneda.value)} para apartar${saldo > 0 ? ` y ${dinero(saldo, e.moneda.value)} a más tardar ${limite()}.` : ". No queda saldo."}` : "";
      const dias = fechas(), otras = D.cotizaciones.filter((c) => vigente(c) && fechasDe(c).some((x) => dias.includes(x))), suyos = dias.filter((x) => otras.some((c) => fechasDe(c).includes(x)));
      primerDia.textContent = mas.length ? "Primer día" : "Fecha";
      choque.textContent = [...avisosDe(dias), otras.length && `${dias.length > 1 ? `El ${losDias(suyos)}` : "Ese día"} también ${suyos.length > 1 ? "están cotizados" : "está cotizado"} a ${otras.map((c) => c.nombre).join(" y a ")}. Lo${suyos.length > 1 ? "s" : ""} aparta quien pague primero.`].filter(Boolean).join(" ");
      choque.hidden = !choque.textContent; manda.hidden = !manda.textContent;
    };
    f.addEventListener("input", () => { borrador = { ...Object.fromEntries(new FormData(f)), ...resto }; cuentas(); });
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim()])), total = centavos(v.total), p = Number(v.porcentaje), dias = fechas();
      if (!revisar([
        [e.nombre, v.nombre.length > 1 ? "" : "Escribe el nombre del cliente."],
        [e.fecha, !v.fecha ? "Elige la fecha." : dias[0] < D.hoy ? "Esa fecha ya pasó." : dias[0] === D.hoy ? "Tiene que ser de mañana en adelante. Se paga a más tardar un día antes." : dias.length > TOPE_DIAS ? `Caben ${TOPE_DIAS} días. Haz otra cotización para los demás.` : porQueNo(dias)],
        [e.lugar, v.lugar.length > 1 ? "" : "Escribe dónde es."],
        [e.detalle, v.detalle.length > 1 ? "" : "Escribe qué incluye el precio."],
        [e.total, total > 0 ? "" : "Escribe solo la cantidad, por ejemplo 12000."],
        [e.moneda, v.moneda ? "" : "Elige la moneda."],
        [e.porcentaje, Number.isInteger(p) && p >= 10 && p <= 100 ? "" : "Entre 10 y 100."],
        [e.correo, !v.correo || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.correo) ? "" : "Ese correo no está completo."],
      ])) return;
      await trabajando(boton, async () => {
        const envio = { ...v, fechas: dias, total, porcentaje: p, ...(b.fiscal && { fiscal: b.fiscal }) };
        if (!v.correo) delete envio.correo;
        let r;
        try { r = await api("POST", "cotizacion", envio); } catch (falla) {
          if (falla.codigo === "sesion") return;
          if (falla.codigo === "fecha_ocupada") return revisar([[e.fecha, dias.length > 1 && falla.datos.ocupadas ? `Ya ${falla.datos.ocupadas.length > 1 ? "no están libres" : "no está libre"} el ${losDias(falla.datos.ocupadas)}.` : FALLAS.fecha_ocupada]]);
          const campos = (falla.datos.campos || []).filter((k) => e[k]);
          if (campos.length) return revisar(campos.map((k) => [e[k], k === "porcentaje" ? "Con ese porcentaje queda una parte demasiado chica para cobrarla." : "Revisa este dato."]));
          return resultadoSinBorrar("nueva", explicar(falla));
        }
        // Ya se le contestó: la solicitud de la que salió deja de estar por atender.
        if (b.de) await api("POST", "propuesta", { id: b.de, atendida: true }).catch(() => {});
        await traerDatos().catch(() => {});
        if (!D) return;
        recien = D.cotizaciones.find((c) => c.id === r.id) || { ...envio, id: r.id, url: r.url, fecha: dias[0], dicho: r.dicho, anticipo: Math.round((total * p) / 100), estado: "pendiente" };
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
    return { apartada: vendida(f), bloqueo: motivoDe(f), europa: enEuropa(f), viaje: viajeDe(f), cotizada: D.cotizaciones.find((c) => vigente(c) && fechasDe(c).includes(f)), concierto: tocaEn(f) };
  }
  const haySeccion = (zona) => Object.values((D.ajustes.tarifas || D.ajustes.tarifas_prueba)?.precios?.[zona] || {}).some((x) => x !== null);
  /* Marcó Europa encima de una contratación en México: no alcanza a estar en los dos lados. */
  const enMexico = (a, z) => {
    const enEsos = (c) => fechasDe(c).filter((f) => f >= a && f <= z);
    const suyos = D.cotizaciones.filter((c) => c.region !== "europa" && /apartada|liquidada/.test(c.estado) && enEsos(c).length).map((c) => `${c.nombre}, el ${losDias(enEsos(c))}`);
    return suyos.length ? ` Revisa, porque en esos días ya tienes contratos. ${enLista(suyos)}.` : "";
  };
  async function tocarDia(f) {
    const { apartada } = diaEstado(f), anterior = bloqueoDe(f) || null, largo = fechaCorta(f);
    enfocado = f;
    if (apartada) return resultado("calendario", `El ${largo} está apartado por ${apartada.nombre}. Para liberarlo hay que cambiar la fecha del contrato o cancelarlo.`, { extra: () => h("p", {}, h("a", { class: "enlace", href: `#contratos/${apartada.id}` }, "Ver el contrato")) });
    const nuevo = anterior ? null : { fecha: f, motivo: "", abierto: "" };
    await cambiarDia(f, nuevo, anterior, () => h("button", { type: "button", class: "enlace", onclick: () => cambiarDia(f, anterior, nuevo) }, "Deshacer"));
  }
  /* Cambia un día al momento (`nuevo` vacío lo libera) y, si el servidor no lo acepta, lo regresa como estaba. */
  let turno = Promise.resolve(); // un cambio a la vez: dos toques seguidos llegan al servidor en orden
  async function cambiarDia(f, nuevo, anterior, deshacer) {
    const antes = D.bloqueos, largo = fechaCorta(f), viaje = viajeDe(f);
    D.bloqueos = [...antes.filter((b) => b.fecha !== f), ...(nuevo ? [nuevo] : [])];
    const libre = tocaEn(f) ? "En el sitio sigue ocupado por la presentación que anuncias." : viaje ? `En el sitio sigue ocupado, porque ese día viajas por el contrato de ${viaje.nombre}.` : "Ya se puede pedir en el sitio.";
    resultado("calendario", nuevo?.abierto ? `El ${largo} estás en Europa. Allá sí se puede apartar.` : nuevo ? `Bloqueaste el ${largo}. En el sitio aparece ocupado.`
      : anterior?.abierto ? `El ${largo} ya no estás en Europa. ${libre}` : `Liberaste el ${largo}${anterior?.motivo ? ` (${anterior.motivo})` : ""}. ${libre}`, { extra: deshacer });
    const envio = turno.then(() => api(nuevo ? "POST" : "DELETE", "bloqueo", nuevo ? { desde: f, motivo: nuevo.motivo, abierto: nuevo.abierto } : { fecha: f }));
    turno = envio.catch(() => {});
    try { await envio; leido = 0; } catch (e) {
      if (e.codigo === "sesion") return;
      D.bloqueos = [...D.bloqueos.filter((b) => b.fecha !== f), ...antes.filter((b) => b.fecha === f)];
      resultado("calendario", `${e.codigo === "corte" ? "" : `El ${largo} quedó como estaba. `}${explicar(e)}`, { mal: true });
    }
  }
  /* Deshace un cambio de varios días: libera los que estaban libres y a los demás los deja como estaban. */
  async function regresarDias(a, z, antes, boton) {
    const pasos = [];
    for (let f = a; f <= z; f = masDias(f, 1)) {
      const b = antes.find((x) => x.fecha === f), ahora = bloqueoDe(f);
      if (!b && !ahora) continue;
      // Un motivo vacío no borra el que hay y Europa no abre un día cerrado: en esos casos se quita el día y se pone otra vez.
      const quitar = ["DELETE", { fecha: f }], poner = ["POST", { desde: f, motivo: b?.motivo, abierto: b?.abierto }], mismaZona = b && ahora && (b.abierto || "") === (ahora.abierto || "");
      if (!b) pasos.push([quitar]); else if (!mismaZona || b.motivo !== ahora.motivo) pasos.push(mismaZona && b.motivo ? [poner] : [quitar, poner]);
    }
    await trabajando(boton, async () => {
      let falla = "";
      try {
        while (pasos.length) await Promise.all(pasos.splice(0, 10).map(async (serie) => { for (const [metodo, x] of serie) await api(metodo, "bloqueo", x); }));
      } catch (e) { if (e.codigo === "sesion") return; falla = "No se pudo deshacer completo. Intenta de nuevo."; }
      await traerDatos().catch(() => {});
      if (D) resultado("calendario", falla || "Listo. Esos días quedaron como estaban.", { mal: !!falla, extra: falla && (() => botonDeshacer(a, z, antes)) });
    });
  }
  const botonDeshacer = (a, z, antes) => h("button", { type: "button", class: "enlace", onclick: (e) => regresarDias(a, z, antes, e.currentTarget) }, "Deshacer");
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
      const cotizado = e.cotizada ? `, cotizado a ${e.cotizada.nombre} sin pagar` : "", motivo = (e.bloqueo || e.europa)?.motivo;
      const [clase, dicho] = e.apartada ? ["apartado", `apartado por ${e.apartada.nombre}`] : e.bloqueo ? ["bloqueado", `bloqueado${motivo ? `, ${motivo}` : ""}`]
        : e.europa ? ["europa", `en Europa${motivo ? `, ${motivo}` : ""}${cotizado}`] : e.viaje ? ["viaje", `ocupado en el sitio, viaje por el contrato de ${e.viaje.nombre}${cotizado}`]
        : e.cotizada ? ["cotizado", `libre${cotizado}`] : ["", e.concierto ? "ocupado en el sitio" : "libre"];
      return h("button", { type: "button", class: `dia ${clase}${f === D.hoy ? " hoy" : ""}`, style: i === 0 && hueco ? `grid-column-start:${hueco + 1}` : null, disabled: f < D.hoy, "data-foco": f, tabindex: f === primerActivo ? "0" : "-1",
        "aria-label": `${mayuscula(fechaCorta(f))}, ${dicho}${e.concierto ? ", con presentación anunciada" : ""}`, onclick: () => tocarDia(f) }, String(i + 1), e.concierto && h("span", { class: "punto" }));
    });
    const deMes = (x) => fechasDe(x).some((f) => f.startsWith(mes)), leyenda = [];
    if (D.cotizaciones.some((c) => deMes(c) && /apartada|liquidada/.test(c.estado))) leyenda.push(["apartado", "Apartado por contrato"]);
    if (D.bloqueos.some((b) => deMes(b) && !b.abierto)) leyenda.push(["bloqueado", "Bloqueado"]);
    if (D.bloqueos.some((b) => deMes(b) && b.abierto)) leyenda.push(["europa", "En Europa"]);
    if (casillas.some((x) => / viaje/.test(x.getAttribute("class")))) leyenda.push(["viaje", "Viaje por un contrato"]);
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
      h("details", { class: "mas" }, h("summary", { "data-foco": "varios" }, "Bloquear varios días o marcar Europa"),
        h("form", { novalidate: true, class: "formulario", onsubmit(e) {
          e.preventDefault();
          const f = e.currentTarget.elements, a = f.desde.value, z = f.hasta.value, motivo = f.motivo.value.trim(), abierto = f.abierto.value;
          if (!revisar([[f.desde, !a ? "Elige el primer día." : a < D.hoy ? "Esa fecha ya pasó." : ""], [f.hasta, !z ? "Elige el último día." : z < a ? "Va antes del primer día." : z > masDias(a, 119) ? "Son más de 120 días. Hazlo en dos partes." : ""]])) return;
          const antes = D.bloqueos.filter((b) => b.fecha >= a && b.fecha <= z);
          guardar("calendario", $("button[type=submit]", e.currentTarget), () => api("POST", "bloqueo", { desde: a, hasta: z, motivo, abierto }), (r) => {
            mes = a.slice(0, 7);
            const tramo = `el ${fechaCorta(a)} al ${fechaCorta(z)}`, n = r.cerrados?.length;
            const siguen = !n ? "" : n === 1 ? " Un día ya estaba bloqueado y sigue así. Para abrirlo allá, libéralo antes." : ` ${n} días ya estaban bloqueados y siguen así. Para abrirlos allá, libéralos antes.`;
            return { texto: abierto ? `Del${tramo.slice(2)} estás en Europa. ${haySeccion("europa") ? "Esos días solo se puede apartar allá." : "Todavía no hay precios para Europa, así que por ahora piden el precio y te llega aquí. Se ponen en Ajustes."}${siguen}${enMexico(a, z)}` : `Bloqueaste d${tramo}. Los días con contrato siguen apartados.`,
              extra: () => botonDeshacer(a, z, antes) };
          });
        } }, h("div", { class: "par" }, desde, hasta), campo({ id: "abierto", etiqueta: "Esos días", opciones: [["", "Ocupado"], ["europa", "En Europa (allá sí se puede apartar)"]], value: "" }), campo({ id: "motivo", etiqueta: "Motivo (opcional)", ayuda: "Solo se ve en el panel.", maxlength: 80 }), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Guardar estos días")))),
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
            const son = (lista) => enLista(lista.map((x) => `el ${conFormato(x, { day: "numeric", month: "long" })}`));
            return { texto: [`${v.lugar} ya se anuncia en el sitio. Ese día aparece ocupado para quien quiera contratar.`,
              r.viaje.length && `Por viaje también ${r.viaje.length === 1 ? "se bloqueó" : "se bloquearon"} ${son(r.viaje)}.`,
              r.ocupados.length && `${mayuscula(son(r.ocupados))} ya ${r.ocupados.length === 1 ? "estaba bloqueado o apartado y se quedó" : "estaban bloqueados o apartados y se quedaron"} igual.`].filter(Boolean).join(" ") };
          });
        } },
          h("div", { class: "par" }, campo({ id: "p-fecha", etiqueta: "Fecha", type: "date", min: D.hoy }), campo({ id: "p-hora", etiqueta: "Hora", type: "time" })),
          campo({ id: "p-lugar", etiqueta: "Lugar", maxlength: 100 }), campo({ id: "p-ciudad", etiqueta: "Ciudad", maxlength: 80 }),
          campo({ id: "p-enlace", etiqueta: "Enlace para boletos o detalles (opcional)", inputmode: "url", autocapitalize: "off", maxlength: 300 }),
          h("div", { class: "par" }, [["antes", "Días de viaje antes"], ["despues", "Días de viaje después"]].map(([k, etiqueta]) => campo({ id: `p-${k}`, etiqueta, type: "number", inputmode: "numeric", min: 0, max: 7, value: "1" }))),
          h("p", { class: "nota" }, "Los días de viaje se bloquean para que nadie contrate en ellos. Si no hacen falta, pon 0."),
          h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Anunciar en el sitio")))),
    ];
  };
  const verFechas = () => [h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Fechas")), h("div", { class: "dos" }, h("div", {}, bloque("calendario", "Disponibilidad")), h("div", {}, bloque("conciertos", "Presentaciones que se anuncian")))];

  /* ---------- Ajustes ---------- */
  armar.cobros = () => {
    if (D.modo === "sin_llave") return h("p", {}, "El sitio no está conectado a Stripe, así que no puede cobrar. Falta poner la llave de Stripe en Cloudflare.");
    const comprobar = h("button", { type: "button", class: "boton-claro", "data-foco": "comprobar", onclick: (e) => comprobarCobros(e.currentTarget) }, "Comprobar");
    if (D.modo === "prueba") return [h("p", {}, "Están abiertos en modo de prueba. Se puede recorrer todo el pago, pero no se mueve dinero. Al conectar la cuenta real quedan apagados hasta que los enciendas aquí."), h("div", { class: "acciones" }, comprobar)];
    return [
      h("p", {}, D.cobros ? "Están encendidos. Cualquiera puede dejar propina y tus clientes pagan su anticipo en línea." : "Están apagados. No se puede dejar propina ni pagar anticipos en línea. Quien quiera hacerlo deja su solicitud y te llega aquí. Quien ya tenía abierta la página de pago todavía puede terminar, y los saldos que ya se mandaron sí se pueden pagar."),
      h("div", { class: "acciones" }, h("button", { type: "button", class: D.cobros ? "boton-claro" : "boton", "data-foco": "cobros", onclick: (e) => cambiarCobros(!D.cobros, "cobros", e.currentTarget) }, D.cobros ? "Apagar cobros" : "Encender cobros"), comprobar),
      h("p", { class: "nota" }, "Comprobar revisa la conexión con Stripe de principio a fin. No cobra, no manda correos y no cambia nada."),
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
  const FORMATOS = { solo: "Solo", duo: "Dúo", trio: "Trío", banda: "Banda" };
  const ZONAS = { costa: ["Costa de Oaxaca", "mxn"], mexico: ["Resto de México", "mxn"], europa: ["Europa", "eur"] };
  const POR_FORMATO = { horas: ["Horas", 12, "Escribe cuántas horas son, hasta 12. Puede llevar media, por ejemplo 1.5.", 0.5], musicos: ["Músicos, contando a Vicente", 15, "Escribe cuántos músicos son, de 1 a 15.", 1] };
  const ANCHO = Object.keys(FORMATOS).length; // columnas de la tabla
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
    if (!D.ajustes?.tarifas) return `${D.modo === "prueba" ? "Aún no guardas precios. En modo de prueba el sitio usa los de ejemplo; con la cuenta real, la gente pide el precio y te llega aquí." : "Aún no guardas precios, así que la gente pide el precio y te llega aquí."} Con precios guardados y cobros encendidos, reserva y paga el 50 % ahí mismo.`;
    if (cobrosApagados() || D.modo === "sin_llave") return "Tus precios están guardados, pero los cobros están apagados y la gente sigue pidiendo el precio. Al encender los cobros, reserva y paga el 50 % ahí mismo.";
    return "Con estos precios la gente reserva en el sitio y paga el 50 % ahí mismo. Si los quitas, vuelve a pedir el precio.";
  }
  const SONIDO = { "": "Elige", incluido: "Vicente, y ya va en el precio", aparte: "Quien contrata, o Vicente cobrándolo aparte", cliente: "Quien contrata" };
  let sinGuardar = {}; // precios escritos y aún no guardados: siguen ahí al volver de otra pestaña
  armar.tarifas = () => {
    const guardadas = D.ajustes?.tarifas || null, ejemplo = guardadas ? null : D.ajustes?.tarifas_prueba;
    const ej = (texto) => (texto == null ? null : `Ej. ${texto}`);
    const ofrecido = (k) => Object.keys(ZONAS).some((z) => guardadas?.precios[z][k] != null);
    // Un formato que no se ofrece se guarda con números de relleno, aquí 1 y 1 y en el servidor los de ejemplo: se ve vacío.
    const relleno = (x, k) => [{ horas: 1, musicos: 1 }, D.ajustes?.tarifas_prueba?.formatos[k]].some((r) => r?.horas === x.horas && r.musicos === x.musicos);
    const valorDe = (k, que) => { const x = guardadas?.formatos[k]; return !x || (!ofrecido(k) && relleno(x, k)) ? "" : String(x[que]); };
    const casilla = (id, nombre, atributos, ...debajo) => h("td", {}, h("div", { class: "campo" }, h("label", { class: "oculto", for: id }, nombre), h("input", { id, name: id, autocomplete: "off", ...atributos }), debajo));
    const grupo = (id, titulo, celdas) => h("tbody", {}, h("tr", {}, h("th", { scope: "rowgroup", colspan: ANCHO }, titulo)), h("tr", {}, celdas), h("tr", {}, h("td", { class: "aviso", colspan: ANCHO }, h("p", { class: "falla", id: `${id}-falla`, hidden: true }))));
    const f = h("form", { novalidate: true, class: "formulario" },
      h("table", { class: "precios" },
        h("thead", {}, h("tr", {}, Object.values(FORMATOS).map((x) => h("th", { scope: "col" }, x)))),
        Object.entries(POR_FORMATO).map(([que, [nombre]]) => grupo(que, nombre, Object.entries(FORMATOS).map(([k, x]) => casilla(`${que}-${k}`, `${nombre}: ${x}`, { inputmode: que === "horas" ? "decimal" : "numeric", maxlength: que === "horas" ? 4 : 2, value: valorDe(k, que), placeholder: ej(ejemplo?.formatos[k][que]), "aria-describedby": `${que}-falla` })))),
        Object.entries(ZONAS).map(([z, [zona, m]]) => grupo(z, `${zona}, ${MONEDAS[m].toLowerCase()}`, Object.entries(FORMATOS).map(([k, x]) => {
          const id = `${z}-${k}`, n = guardadas?.precios[z][k], muestra = ejemplo?.precios[z][k];
          return casilla(id, `${zona}, ${MONEDAS[m].toLowerCase()}: ${x}`, { inputmode: "decimal", maxlength: 12, value: n == null ? "" : cifra(n), placeholder: ej(muestra == null ? null : cifra(muestra)), "aria-describedby": `${id}-vista ${z}-falla` }, h("p", { class: "vista", id: `${id}-vista` }));
        })))),
      campo({ id: "sonido", etiqueta: "¿Quién pone el sonido?", ayuda: "Se le dice a quien reserva antes de pagar y queda en su contrato.", opciones: Object.entries(SONIDO), value: guardadas?.sonido || "" }),
      h("div", { class: "par" }, Object.entries(CAMBIO).map(([m, etiqueta]) => campo({ id: `cambio-${m}`, etiqueta, inputmode: "decimal", autocomplete: "off", maxlength: 12, value: guardadas ? cifra(guardadas.cambio[m]) : "", placeholder: ej(ejemplo && cifra(ejemplo.cambio[m])) }))),
      h("p", { class: "nota" }, "Con ese cambio se calcula el precio en las otras monedas, redondeado hacia arriba a decenas. No se actualiza solo. Revísalo de vez en cuando."),
      h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Guardar precios"), guardadas && h("button", { type: "button", class: "enlace peligro", onclick: (e) => quitar(e.currentTarget) }, "Quitar precios")));
    const e = f.elements, escrito = (id) => e[id].value.trim();
    const leerCambio = () => Object.fromEntries(Object.keys(CAMBIO).map((m) => [m, tipoDeCambio(escrito(`cambio-${m}`))]));

    const vistaPrevia = () => {
      const cambio = leerCambio(), hayCambio = Object.values(cambio).every(cambioBien);
      for (const [z, [, m]] of Object.entries(ZONAS)) for (const k of Object.keys(FORMATOS)) {
        const vista = $(`#${z}-${k}-vista`, f), n = centavos(escrito(`${z}-${k}`));
        vista.replaceChildren(...(!escrito(`${z}-${k}`) ? ["No se ofrece"] : !(n > 0 && n <= PRECIO_MAXIMO) ? [] : !hayCambio ? ["Falta el cambio"]
          : Object.keys(MONEDAS).filter((x) => x !== m).map((x) => h("span", { class: "monto" }, dinero(enOtraMoneda(n, m, x, cambio), x).replace("\u00a0MXN", "")))));
      }
    };
    f.addEventListener("input", ({ target }) => {
      sinGuardar[target.id] = target.value;
      const nota = $(`#${target.id.split("-")[0]}-falla`, f);
      target.removeAttribute("aria-invalid"); if (nota) nota.hidden = true;
      vistaPrevia();
    });
    for (const [k, v] of Object.entries(sinGuardar)) if (e[k]) e[k].value = v;
    vistaPrevia();

    const mandar = (boton, tarifas, dicho) => guardar("tarifas", boton, async () => { const r = await api("POST", "ajustes", { tarifas }); sinGuardar = {}; return r; }, dicho);
    const yaGuardado = () => ({ texto: `Precios guardados. ${cobrosApagados() || D.modo === "sin_llave" ? "Falta encender los cobros para que la gente reserve en el sitio." : "Ya se puede reservar en el sitio con ellos."}` });
    const quitar = (boton) => mandar(boton, null, () => ({
      texto: `Quitaste los precios. ${D.modo === "prueba" ? "En modo de prueba el sitio vuelve a usar los de ejemplo." : "La gente vuelve a pedir el precio."}`,
      extra: () => h("button", { type: "button", class: "enlace", onclick: (x) => mandar(x.currentTarget, { formatos: guardadas.formatos, precios: guardadas.precios, cambio: guardadas.cambio, sonido: guardadas.sonido }, yaGuardado) }, "Deshacer"),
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
      for (const [que, [, tope, aviso, paso]] of Object.entries(POR_FORMATO)) renglon(que, claves.map((k) => {
        const x = escrito(`${que}-${k}`).replace(",", "."), n = !x && !conPrecio(k) ? 1 : /^\d*\.?\d+$/.test(x) ? Number(x) : 0;
        formatos[k][que] = n;
        return [e[`${que}-${k}`], n > 0 && n <= tope && Number.isInteger(n / paso) ? "" : aviso];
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
      faltaEn(e.sonido, escrito("sonido") ? "" : "Elige quién lo pone.");
      if (!escrito("sonido")) primero ||= e.sonido;
      for (const m of Object.keys(CAMBIO)) {
        const control = e[`cambio-${m}`], bien = cambioBien(cambio[m]);
        faltaEn(control, bien ? "" : cambio[m] == null ? "Escribe solo la cantidad, por ejemplo 18.45." : "Va de 5 a 100 pesos.");
        if (!bien) primero ||= control;
      }
      if (primero) { quitarResultado("tarifas"); return primero.focus(); }
      mandar($("button[type=submit]", f), { formatos, precios, cambio, sonido: escrito("sonido") }, yaGuardado);
    });
    return [h("p", { id: "precios-como" }, comoVanPrecios()),
      h("p", { class: "nota" }, `Cada precio es el total que paga el cliente, con impuestos, traslado, hospedaje y comidas. Eso promete el sitio y así lo contesta Vicente en el cuestionario. Deja vacío lo que no ofrece. El de Europa solo sale en el sitio en los días que marques en Fechas como «En Europa».${ejemplo ? " Lo que dice «Ej.» es solo un ejemplo y no se guarda." : ""}`), f];
  };

  armar.correo = () => h("form", { novalidate: true, class: "formulario", onsubmit(e) {
    e.preventDefault();
    const f = e.currentTarget.elements, c = f.publico, correo = c.value.trim(), telefono = f.telefono.value.trim(), cifras = telefono.replace(/\D/g, "").length, domicilio = f.domicilio.value.replace(/\s+/g, " ").trim();
    if (!revisar([[f.domicilio, !domicilio || (domicilio.length >= 15 && /\b\d{5}\b/.test(domicilio)) ? "" : "Escríbelo completo, con código postal."], [c, !correo || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo) ? "" : "Ese correo no está completo."], [f.telefono, !telefono || (cifras >= 10 && cifras <= 15) ? "" : "Escríbelo completo, con clave de país."]])) return;
    const puestos = [correo && "el correo", telefono && "el teléfono", domicilio && "el domicilio"].filter(Boolean);
    guardar("correo", $("button[type=submit]", e.currentTarget), () => api("POST", "ajustes", { correo, telefono, domicilio }), puestos.length ? `Guardado. En el sitio ${puestos.length > 1 ? "aparecen" : "aparece"} ${enLista(puestos)}.` : "Guardado. El sitio no muestra correo, teléfono ni domicilio.");
  } }, campo({ id: "publico", etiqueta: "Correo", ayuda: "Se ve al pie del sitio y en los avisos legales. Déjalo vacío para no mostrarlo.", type: "email", autocomplete: "email", maxlength: 200, value: D.ajustes?.correo || "" }),
    campo({ id: "telefono", etiqueta: "Teléfono para aclaraciones", ayuda: "La ley pide mostrar uno antes de que alguien pague. Usa uno de trabajo, que contestes tú. El personal de Vicente no aparece en el sitio.", type: "tel", autocomplete: "off", maxlength: 30, value: D.ajustes?.telefono || "" }),
    campo({ id: "domicilio", etiqueta: "Domicilio de Vicente", ayuda: "La ley pide que lo vea quien contrata antes de pagar. Se ve en la reserva, en las cotizaciones y en los avisos legales. Puede ser cualquiera donde él reciba avisos.", autocomplete: "off", maxlength: 300, value: D.ajustes?.domicilio || "" }),
    h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Guardar")));

  armar.cartel = () => [h("p", {}, "Una hoja con el código para que el público deje propina desde su teléfono. Imprímela o muéstrala en una pantalla cuando toque."), h("div", { class: "acciones" }, h("a", { class: "boton-claro", href: "/cartel/", target: "_blank", rel: "noopener" }, "Abrir el cartel"))];

  /* Enlace recién creado: solo se puede ver una vez, porque el servidor guarda únicamente su huella. */
  const entregar = (url, texto) => () => [h("p", { class: "direccion" }, url), h("div", { class: "acciones" }, h("a", { class: "boton", href: whatsapp(texto), ...afuera }, "Enviar por WhatsApp"), botonCopiar("Copiar enlace", url))];

  armar.cuestionario = () => {
    // Lo personal no llega aquí: el servidor solo dice cuántas respuestas son y cuándo se borran.
    const enlace = D.cuestionario_enlace, q = D.cuestionario, personales = q?.personales?.cuantas || 0, contestadas = q ? VD_PREGUNTAS.filter((p) => VD_ENPALABRAS(p, q.respuestas?.[p.id], q.respuestas)) : [];
    const respuesta = (p) => q.respuestas[p.id], visto = (p) => respuesta(p).dato || p.dato || []; // lo que se le mostró al contestar
    const precios = deRespuestas("VD_TARIFAS_DE"), dias = diasDichos();
    const texto = () => contestadas.map((p) => [p.pregunta, ...visto(p), VD_ENPALABRAS(p, respuesta(p), q.respuestas)].join("\n")).join("\n\n");
    return [
      h("p", {}, q?.terminado ? `Vicente lo envió (${cuando(q.terminado)}).${corrigio(q) ? ` Cambió sus respuestas ${elDia(q.actualizado)}.` : ""}` : contestadas.length + personales ? `Va en ${contestadas.length + personales} ${contestadas.length + personales === 1 ? "respuesta" : "respuestas"}; la última la guardó ${/^(hoy|ayer)$/.test(cuando(q.actualizado)) ? cuando(q.actualizado) : `el ${cuando(q.actualizado)}`}. Falta que lo envíe.` : "Las contesta en su teléfono, en ratos, y solo le salen las que le tocan. Lo personal no llega a este panel."),
      contestadas.length > 0 && h("details", { class: "mas" }, h("summary", { "data-foco": "respuestas" }, "Ver respuestas"),
        h("dl", { class: "respuestas" }, contestadas.map((p) => h("div", {}, h("dt", {}, p.pregunta), visto(p).length > 0 && h("dd", { class: "nota" }, visto(p).join("\n")), h("dd", {}, VD_ENPALABRAS(p, respuesta(p), q.respuestas)), p.id === "domicilio" && h("dd", { class: "nota" }, "Escríbelo en Ajustes, en «Contacto y domicilio», para que lo vea quien contrata.")))),
        h("div", { class: "acciones" }, botonCopiar("Copiar todas las respuestas", texto))),
      personales > 0 && h("div", { class: "con-quitar" }, h("p", { class: "nota" }, `Hay ${personales === 1 ? "una respuesta personal, que lee Claude y aquí no sale." : `${personales} respuestas personales, que lee Claude y aquí no salen.`} ${q.personales.borra ? `Se ${personales === 1 ? "borra" : "borran"} el ${fechaCorta(q.personales.borra)} o antes, cuando ya se hayan usado.` : "Se borran después de usarse."}`),
        q.terminado && h("button", { type: "button", class: "enlace peligro", "data-foco": "q-personal", async onclick(e) {
          const b = e.currentTarget;
          if (await confirmar("¿Borrar lo personal que contestó Vicente?", "Hazlo cuando Claude te diga que ya lo usó, y borra también la conversación donde lo leyó. No se puede deshacer. Sus precios, sus días y los acuerdos se quedan.", "Sí, borrar")) guardar("cuestionario", b, () => api("DELETE", "cuestionario", { personal: true }), "Lo personal ya se borró. Lo demás sigue aquí.");
        } }, "Ya se usaron, borrar")),
      q?.respuestas?._borrado && h("p", { class: "nota" }, `Lo personal se borró ${elDia(q.respuestas._borrado)}.`),
      precios && h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", onclick: () => pasarPrecios(precios) }, "Pasar a mis precios")),
      dias.length > 0 && h("details", { class: "mas" }, h("summary", { "data-foco": "agenda" }, "Agregar a la agenda"), bloque("agenda", "")),
      !resultados.cuestionario && h("p", { class: "nota" }, enlace?.vence < D.hoy ? `El enlace que creaste venció el ${fechaCorta(enlace.vence)}. Crea otro para que Vicente entre; sus respuestas siguen guardadas.` : enlace ? `El enlace que ya creaste ${enlace.vence ? `sirve hasta el ${fechaCorta(enlace.vence)}` : "sigue abierto"}. Si creas otro, ese deja de servir. Sus respuestas siguen guardadas.` : "El enlace sirve 60 días. Las respuestas se guardan solas."),
      h("div", { class: "acciones" }, h("button", { type: "button", class: contestadas.length ? "boton-claro" : "boton", "data-foco": "q-crear", async onclick(e) {
        const b = e.currentTarget;
        await trabajando(b, async () => {
          try {
            const r = await api("POST", "cuestionario", {}), url = completo(r.url);
            D.cuestionario_enlace = { vence: r.vence };
            resultado("cuestionario", `Enlace listo. Mándaselo a Vicente. Sirve hasta el ${fechaCorta(r.vence)}.`, { extra: entregar(url, `Hola, Vicente. Te paso unas preguntas para que tu página ya trabaje por ti. Casi todo es tocar una opción, se guarda solo y puedes hacerlo en ratos. Ábrelo siempre en el mismo teléfono, porque lo personal solo se vuelve a abrir ahí. El enlace es nada más para ti.\n${url}`) });
          } catch (x) { if (x.codigo !== "sesion") resultadoSinBorrar("cuestionario", explicar(x)); }
        });
      } }, q || enlace ? "Crear otro enlace" : "Crear enlace para Vicente"),
        enlace && h("button", { type: "button", class: "enlace peligro", "data-foco": "q-cerrar", async onclick(e) {
          const b = e.currentTarget;
          if (await confirmar("¿Cerrar el enlace del cuestionario?", "Vicente ya no podrá abrirlo. Sus respuestas se quedan aquí y puedes crear otro enlace cuando quieras.", "Sí, cerrar")) guardar("cuestionario", b, () => api("DELETE", "cuestionario", {}), "Enlace cerrado. Las respuestas siguen aquí.");
        } }, "Cerrar enlace")),
    ];
  };

  /* ---------- Del cuestionario a los precios y a la agenda ---------- */
  /* Las dos lecturas viven en preguntas.js. Si no están, o una respuesta no se deja leer, solo faltan estos botones. */
  function deRespuestas(funcion) {
    try { return (D.cuestionario?.respuestas && window[funcion]?.(D.cuestionario.respuestas)) || null; } catch { return null; }
  }
  /* Escribe en el formulario de precios lo que contestó Vicente, sin guardarlo. Lo que no dijo queda vacío: así no se ofrece algo que ya no hace. */
  function pasarPrecios({ formatos, precios, sonido, notas }) {
    resultado("tarifas", "Estos son los precios que contestó Vicente. Todavía no se guardan. Revísalos y toca «Guardar precios».", { extra: notas?.length ? () => h("ul", {}, notas.map((x) => h("li", { class: "nota" }, x))) : null });
    const f = $("#b-tarifas form"), poner = (id, v) => { const c = f.elements[id]; if (c) sinGuardar[id] = c.value = v == null ? "" : String(v); };
    for (const [k, x] of Object.entries(formatos || {})) { poner(`horas-${k}`, x?.horas); poner(`musicos-${k}`, x?.musicos); }
    for (const [z, porFormato] of Object.entries(precios || {})) for (const [k, n] of Object.entries(porFormato || {})) poner(`${z}-${k}`, n == null ? null : cifra(n));
    poner("sonido", sonido);
    $("input", f).dispatchEvent(new Event("input", { bubbles: true })); // calcula las otras monedas y cuida que nada repinte lo escrito
    const caja = $("#b-tarifas .resultado");
    $("#b-tarifas .cuerpo").prepend(caja); // el formulario es largo: el aviso va donde se empieza a leer
    $("#b-tarifas").scrollIntoView({ block: "start", behavior: "instant" });
    caja.focus({ preventScroll: true });
  }

  const QUE = { publico: "Presentación", privado: "Evento privado", europa: "Europa", descanso: "Descanso" };
  const esFecha = (f) => /^\d{4}-\d\d-\d\d$/.test(f || "") && !isNaN(dia(f));
  /* Los días que contestó Vicente y no han pasado; de un rango que ya empezó, lo que falta. */
  const diasDichos = () => [deRespuestas("VD_DIAS_DE") || []].flat().map((d) => ({ ...d, hasta: d.hasta || d.desde }))
    .filter((d) => QUE[d.que] && esFecha(d.desde) && esFecha(d.hasta) && d.hasta >= D.hoy && d.desde <= d.hasta && d.hasta <= masDias(D.hoy, 1100))
    .map((d) => ({ ...d, desde: d.desde < D.hoy ? D.hoy : d.desde }));
  /* Lo que falta por agregar. Una presentación pública solo repite a otra del mismo día; lo demás sobra si el día ya está ocupado. */
  function diasPorAgregar(d) {
    const faltan = [];
    for (let f = d.desde; f <= d.hasta; f = masDias(f, 1)) if (!(d.que === "publico" ? tocaEn(f) : motivoDe(f) || (d.que === "europa" && enEuropa(f)) || vendida(f) || tocaEn(f))) faltan.push(f);
    return faltan;
  }
  /* Junta días seguidos en tramos de hasta 120, que es lo que se puede bloquear de una vez. */
  function enTramos(fechas) {
    const tramos = [];
    for (const f of fechas) { const t = tramos.at(-1); if (t && t.at(-1) === masDias(f, -1) && t.length < 120) t.push(f); else tramos.push([f]); }
    return tramos.map((t) => [t[0], t.at(-1)]);
  }
  const fechaDia = (f, otra) => conFormato(f, { day: "numeric", month: "long", ...(f.slice(0, 4) !== otra.slice(0, 4) && { year: "numeric" }) }); // el año, solo si cambia
  const rango = (d) => (d.desde === d.hasta ? fechaCorta(d.desde) : `Del ${fechaDia(d.desde, d.hasta)} al ${fechaDia(d.hasta, D.hoy)}`);
  const agregarDias = (d, boton) => guardar("agenda", boton, async () => {
    await traerDatos(); // pudo agregarse desde otro teléfono, o a medias en un intento anterior
    const faltan = diasPorAgregar(d), motivo = [QUE[d.que], d.lugar, d.ciudad].filter(Boolean).join(", ");
    const { antes = 0, despues = 0 } = d, enlace = /^https:\/\/\S+$/.test(d.enlace || "") ? d.enlace : ""; // uno mal escrito no impide anunciarla
    if (d.que === "publico") { for (const fecha of faltan) await api("POST", "concierto", { fecha, hora: d.hora || "", lugar: d.lugar, ciudad: d.ciudad, enlace, antes, despues }); return; }
    for (const [desde, hasta] of enTramos(faltan)) await api("POST", "bloqueo", { desde, hasta, motivo, ...(d.que === "europa" && { abierto: "europa" }) });
    // Los días de camino, si siguen libres.
    const camino = [];
    for (let f = masDias(d.desde, -antes); f <= masDias(d.hasta, despues); f = masDias(f, 1)) if ((f < d.desde || f > d.hasta) && f >= D.hoy && !(motivoDe(f) || vendida(f) || tocaEn(f))) camino.push(f);
    for (const [desde, hasta] of enTramos(camino)) await api("POST", "bloqueo", { desde, hasta, motivo: ["Viaje", d.ciudad && `a ${d.ciudad}`].filter(Boolean).join(" ") });
  }, d.que === "publico" ? `${mayuscula(rango(d))} ya se anuncia en el sitio.` : `${mayuscula(rango(d))} ya está en la agenda.`);
  armar.agenda = () => h("ul", { class: "filas" }, diasDichos().map((d) => {
    const faltan = diasPorAgregar(d).length, sin = d.que !== "publico" ? "" : !(d.lugar?.length > 1) ? "Falta el lugar." : !(d.ciudad?.length > 1) ? "Falta la ciudad." : "", dias = faltan && 1 + Math.round((dia(d.hasta) - dia(d.desde)) / 864e5);
    return h("li", { class: "con-quitar" },
      h("div", {}, h("p", {}, h("strong", {}, mayuscula(rango(d)))), h("p", { class: "nota" }, [QUE[d.que], d.lugar, d.ciudad, d.hora, d.antes > 0 && `${d.antes} ${d.antes === 1 ? "día" : "días"} para llegar`, d.despues > 0 && `${d.despues} para regresar`].filter(Boolean).join(", "), faltan > 0 && sin && `. ${sin}`, faltan > 0 && faltan < dias && `. ${faltan === 1 ? "Falta un día" : `Faltan ${faltan} días`}, los demás ya están ocupados.`)),
      !faltan ? h("p", { class: "nota" }, "Ya está") : sin ? h("a", { class: "enlace", href: "#fechas/conciertos" }, "Ponerla en Fechas")
        : h("button", { type: "button", class: "enlace", "aria-label": `Agregar ${rango(d)}`, onclick: (e) => agregarDias(d, e.currentTarget) }, "Agregar"));
  }));

  /* ---------- Avisos en este teléfono ---------- */
  /*
   * El navegador solo pide permiso cuando la persona toca «Avisarme aquí». `avisos` es lo que se sabe de este aparato: «no» (el navegador
   * no puede), «instalar» (iPhone sin el panel en la pantalla de inicio), «bloqueado», «apagado», «activo» o «error»; vacío mientras se revisa.
   */
  const ua = navigator.userAgent || "", esApple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), esTelefono = esApple || /Android|Mobile/.test(ua);
  const esteAparato = esTelefono ? "este teléfono" : "esta computadora";
  const comoApp = () => navigator.standalone === true || Boolean(window.matchMedia?.("(display-mode: standalone)").matches);
  let avisos = "", llaveAvisos = "", otrosConAvisos = [];
  const faltanAvisos = () => esTelefono && (avisos === "apagado" || avisos === "instalar");
  const suscripcion = async () => (await navigator.serviceWorker.getRegistration("/panel/"))?.pushManager.getSubscription();
  function verAvisos(como) {
    avisos = como;
    repintar("avisos");
    const invita = $("#invitacion");
    if (invita) invita.hidden = !faltanAvisos();
  }
  async function revisarAvisos() {
    if (!(navigator.serviceWorker && window.PushManager && window.Notification)) return verAvisos(esApple && !comoApp() ? "instalar" : "no");
    if (Notification.permission === "denied") return verAvisos("bloqueado");
    try {
      const r = await api("GET", "avisos");
      llaveAvisos = r.llave; otrosConAvisos = r.otros;
      verAvisos(r.este && Notification.permission === "granted" && await suscripcion() ? "activo" : "apagado");
    } catch (e) { if (e.codigo !== "sesion") verAvisos("error"); }
  }
  const activarAvisos = (boton) => trabajando(boton, async () => {
    try {
      const permiso = await Notification.requestPermission(); // va primero: Safari solo pregunta justo después de tocar el botón
      if (permiso !== "granted") { avisos = permiso === "denied" ? "bloqueado" : "apagado"; return resultado("avisos", "No se dio el permiso, así que aquí no van a llegar.", { mal: true }); }
      const registro = await navigator.serviceWorker.register("/panel/sw.js", { scope: "/panel/" });
      await navigator.serviceWorker.ready;
      await (await registro.pushManager.getSubscription())?.unsubscribe(); // la anterior puede estar dada de baja
      const llave = Uint8Array.from(atob(llaveAvisos.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0));
      const { endpoint, keys } = (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave })).toJSON();
      await api("POST", "avisos", { endpoint, p256dh: keys.p256dh, auth: keys.auth });
      avisos = "activo";
      resultado("avisos", "Listo. Manda uno de prueba para ver que sí llegan.");
    } catch (e) {
      if (e.codigo === "sesion") return;
      resultadoSinBorrar("avisos", e.codigo === "datos" ? "Este navegador manda sus avisos por un servicio que el panel no conoce. Prueba con Chrome, Firefox o Safari." : e.codigo ? explicar(e) : "El navegador no pudo activarlos. Si estás en modo incógnito, abre el panel en una ventana normal.");
    }
  });
  const probarAvisos = (boton) => trabajando(boton, async () => {
    try {
      await api("POST", "avisos", { prueba: true });
      resultado("avisos", `Va en camino. Si en un minuto no llega, revisa que ${esteAparato} no esté en silencio ni en «No molestar».`);
    } catch (e) {
      if (e.codigo === "sin_registro") avisos = "apagado";
      if (e.codigo !== "sesion") resultado("avisos", explicar(e), { mal: true });
    }
  });
  const quitarAvisos = (boton) => trabajando(boton, async () => {
    try {
      await api("DELETE", "avisos", {});
      await olvidarSuscripcion();
      avisos = "apagado";
      resultado("avisos", `Listo. A ${esteAparato} ya no le llegan avisos.`);
    } catch (e) { if (e.codigo !== "sesion") resultadoSinBorrar("avisos", explicar(e)); }
  });
  /* Del lado del navegador; si no se puede, no importa: el servidor ya no manda nada aquí. */
  const olvidarSuscripcion = async () => { try { await (navigator.serviceWorker && await suscripcion())?.unsubscribe(); } catch { /* se queda como está */ } };
  armar.avisos = () => {
    if (!avisos) return h("p", { class: "nota" }, "Revisando…");
    if (avisos === "no") return h("p", {}, esApple ? "Este iPhone no puede recibirlos. Hace falta iOS 16.4 o más nuevo." : "Este navegador no puede recibirlos. Prueba con Chrome, Firefox o Safari.");
    if (avisos === "error") return [h("p", {}, "No se pudo revisar si están activos."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", onclick: (e) => trabajando(e.currentTarget, revisarAvisos) }, "Intentar de nuevo"))];
    if (avisos === "instalar") return [h("p", {}, "En Safari toca Compartir, luego «Agregar a Inicio», y abre el panel desde el icono nuevo."),
      h("p", {}, "Si ahí te pide entrar, crea un enlace en «Quién puede entrar», cópialo y pégalo.")];
    if (avisos === "bloqueado") return h("p", {}, "Están bloqueados. ", esApple ? "Entra a Configuración, Notificaciones, busca Vicente Diablo y permítelas." : comoApp() ? "Mantén presionado el icono del panel, abre la información de la app y permite las notificaciones." : "Toca el icono que está junto a la dirección del sitio, abre los permisos y permite las notificaciones.", " Después vuelve a abrir el panel.");
    const otros = otrosConAvisos.length > 0 && h("p", { class: "nota" }, `También ${otrosConAvisos.length === 1 ? "le" : "les"} llegan a ${enLista(otrosConAvisos.map((x) => `«${x}»`))}.`);
    if (avisos === "activo") return [h("p", {}, `Están activos. ${mayuscula(esteAparato)} te avisa cuando llega algo, aunque el panel esté cerrado.`), otros,
      h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", "data-foco": "probar", onclick: (e) => probarAvisos(e.currentTarget) }, "Mandar uno de prueba"), h("button", { type: "button", class: "enlace", "data-foco": "avisos", onclick: (e) => quitarAvisos(e.currentTarget) }, "Quitar"))];
    return [h("p", {}, `Cuando llegue algo por atender, ${esteAparato} te avisa aunque el panel esté cerrado.`), otros,
      h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", "data-foco": "avisos", onclick: (e) => activarAvisos(e.currentTarget) }, "Avisarme aquí"))];
  };
  /* Tocó un aviso con el panel ya abierto: lo lleva al apartado con datos recién leídos. */
  navigator.serviceWorker?.addEventListener("message", ({ data }) => {
    if (typeof data?.ruta !== "string" || data.ruta[0] !== "#") return;
    leido = 0;
    if (location.hash === data.ruta) ponerAlDia(); else location.hash = data.ruta;
  });

  armar.dispositivos = () => {
    const faltaOtro = () => {
      $("#b-dispositivos .mas").open = true;
      resultadoSinBorrar("dispositivos", FALLAS.ultimo);
    };
    const quitar = async (d, boton) => {
      if (d.actual && D.dispositivos.length === 1) return faltaOtro();
      if (!await confirmar(d.actual ? "¿Salir en este dispositivo?" : `¿Quitar «${d.nombre}»?`, d.actual ? "Para volver a entrar vas a necesitar un enlace nuevo, creado desde otro dispositivo que siga dentro." : "Deja de entrar al panel de inmediato y para volver necesita un enlace nuevo. También dejan de servir los enlaces de acceso que nadie ha usado.", d.actual ? "Sí, salir" : "Sí, quitar")) return;
      if (!d.actual) return guardar("dispositivos", boton, () => api("DELETE", "dispositivo", { id: d.id }), `«${d.nombre}» ya no puede entrar.`);
      await trabajando(boton, async () => { try { await api("POST", "salir", {}); olvidarSuscripcion(); D = null; entrada("Saliste del panel en este dispositivo."); } catch (e) { if (e.codigo === "ultimo") faltaOtro(); else if (e.codigo !== "sesion") resultadoSinBorrar("dispositivos", explicar(e)); } });
    };
    return [
      h("ul", { class: "filas" }, D.dispositivos.map((d) => h("li", { class: "con-quitar" }, h("div", {}, h("p", {}, h("strong", {}, d.nombre)), h("p", { class: "nota" }, d.actual ? "Es este dispositivo" : `Entró por última vez ${elDia(d.visto)}`)), h("button", { type: "button", class: "enlace", "aria-label": d.actual ? "Salir en este dispositivo" : `Quitar ${d.nombre}`, onclick: (e) => quitar(d, e.currentTarget) }, d.actual ? "Salir" : "Quitar")))),
      D.dispositivos.length === 1 && h("p", { class: "nota" }, "Solo este dispositivo puede entrar. Dale acceso a otro, por si este se pierde."),
      h("details", { class: "mas" }, h("summary", { "data-foco": "dar" }, "Dar acceso a otro dispositivo"),
        h("form", { novalidate: true, class: "formulario", onsubmit(e) {
          e.preventDefault();
          const f = e.currentTarget, c = f.elements.quien, nombre = c.value.trim();
          if (!revisar([[c, nombre ? "" : "Escribe de quién es."]])) return;
          trabajando($("button[type=submit]", f), async () => {
            try {
              const url = completo((await api("POST", "acceso", { nombre })).url);
              resultado("dispositivos", `Enlace listo para «${nombre}». Sirve una sola vez y vence en 24 horas. Ábrelo en el dispositivo que va a entrar.`, { extra: entregar(url, `Este enlace te da acceso al panel de Vicente Diablo. Sirve una sola vez y vence en 24 horas. ${url}`) });
            } catch (x) { if (x.codigo !== "sesion") resultadoSinBorrar("dispositivos", explicar(x)); }
          });
        } }, campo({ id: "quien", etiqueta: "¿De quién es?", ayuda: "Por ejemplo, iPhone de Vicente. Quien entre puede ver y cambiar todo lo de este panel.", maxlength: 60, autocomplete: "off" }), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Crear enlace de acceso")))),
    ];
  };

  const verAjustes = () => [
    h("div", { class: "titulo" }, h("h1", { tabindex: "-1" }, "Ajustes")),
    h("div", { class: "ajustes" }, bloque("cobros", "Cobros en línea"), bloque("tarifas", "Precios para reservar en línea"), bloque("cantidades", "Propinas sugeridas"), bloque("cartel", "Cartel con código QR"), bloque("cuestionario", "Cuestionario de Vicente"), bloque("avisos", `Avisos en ${esteAparato}`), bloque("correo", "Contacto y domicilio"), bloque("dispositivos", "Quién puede entrar")),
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
      D.modo === "prueba" && h("p", { class: "modo" }, "Modo de prueba. No es dinero real."),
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
    const pedir = "Para entrar necesitas un enlace de acceso. Pídeselo a alguien que ya use el panel. Lo crea en Ajustes, en «Quién puede entrar», y te lo manda.";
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
    ] : [antes && h("p", {}, h("strong", {}, antes)), h("p", {}, pedir), comoApp() && pegarEnlace()].filter(Boolean)));
    if (antes) { $("h1", contenido).focus({ preventScroll: true }); decir(antes); }
  }
  /* Abierto desde el icono no hay barra de direcciones, y en iPhone la sesión de Safari puede no pasar al icono: el enlace se pega aquí. */
  const pegarEnlace = () => h("form", { novalidate: true, class: "formulario", onsubmit(e) {
    e.preventDefault();
    const c = e.currentTarget.elements.enlace, token = /(?:^|#)([A-Za-z0-9_-]{43})$/.exec(c.value.trim())?.[1];
    if (revisar([[c, token ? "" : "Pega el enlace completo, como te lo mandaron."]])) entrada("", token);
  } }, campo({ id: "enlace", etiqueta: "Tu enlace de acceso", inputmode: "url", autocomplete: "off", autocapitalize: "off", spellcheck: "false" }), h("div", { class: "acciones" }, h("button", { class: "boton", type: "submit" }, "Seguir")));
  async function abrir(token) {
    try { await traerDatos(); } catch (e) {
      if (e.codigo === "sesion") return entrada("", token);
      contenido.setAttribute("aria-busy", "false");
      return contenido.replaceChildren(h("h1", {}, "El panel no abrió"), h("p", {}, e.codigo === "red" ? "No hay conexión." : "El servidor no respondió bien. Espera un momento."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: (x) => trabajando(x.currentTarget, () => abrir(token)) }, "Intentar de nuevo")));
    }
    mostrar(false);
    revisarAvisos();
  }

  abrir(tomarToken());
})();
