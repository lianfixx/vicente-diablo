/*
 * Vicente Diablo · el pacto: zona, formato, día y pago de la mitad en la misma sección.
 * Los precios y los días ocupados vienen de /api/estado; el servidor vuelve a calcular el precio antes de cobrar.
 * Si no hay precios publicados, los cobros están apagados, falta poco, es otro país o quien contrata quiere algo distinto,
 * el mismo formulario pide el precio: la solicitud llega al panel (POST /api/propuesta) y de ahí sale su cotización.
 * Festivales, casinos, bares, marcas y disqueras tienen su propia página, /contrataciones/.
 */
(function () {
  "use strict";
  const VD = window.VD, forma = document.getElementById("reserva");
  if (!VD || !forma) return;
  const { $, $$, t, estado, dinero, enPalabras, pintores } = VD;
  // Los enlaces de antes traían la respuesta puesta: /?quien=festival#contratar
  if (/^(marca|festival)$/.test(VD.consulta.get("quien"))) { location.replace(`/contrataciones/?para=${VD.consulta.get("quien")}`); return; }
  const FORMATOS = ["solo", "duo", "trio", "banda"];
  const ZONA = { es: "costa", en: "costa", nl: "europa", fr: "europa" };
  const CAMPOS = ["lugar", "hora", "nombre", "correo", "telefono", "acepto"], DE_FACTURA = ["rfc", "cp"], PEDIR = [...CAMPOS.slice(0, -1), ...DE_FACTURA];
  const FISCAL = ["razon", "rfc", "regimen", "cp", "cfdi"]; // los mismos datos que pide /contrataciones/
  const campo = (n) => document.getElementById(`r-${n}`);
  const boton = $("#r-pagar"), falla = $("#r-falla"), aviso = $("#trato-aviso"), cuentas = $("#trato-cuentas"), sinDia = $("#r-dia"), enEuropa = $("#r-temporada");
  const cuerpo = $("#calendario tbody"), semana = $("#calendario thead tr"), listo = $("#r-listo"), cotizar = $("#r-cotizar button");
  // pidiendo: se puede pagar aquí, pero prefiere una cotización. mesTocado: ya movió el calendario, y ese mes se respeta.
  let fecha = "", mes = "", mesTocado = false, enviando = false, zonaTocada = false, clave = "", foco = "", pidiendo = false;

  /* ---------- Fechas: todo en AAAA-MM-DD, sin horas ni zonas que muevan el día ---------- */
  // La Ciudad de México está en UTC-6 todo el año. (Intl con «en-CA» da otro orden en algunos navegadores de 2023.)
  const hoy = () => estado.reserva?.hoy || new Date(Date.now() - 216e5).toISOString().slice(0, 10);
  /** Escribe solo si cambió: los lectores de pantalla repiten lo que se vuelve a escribir. */
  const poner = (e, texto) => { if (e.textContent !== texto) e.textContent = texto; };
  const sumar = (f, dias) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
  const mesMas = (m, n) => { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const limiteDias = () => sumar(hoy(), estado.reserva?.maximoDias || 540);
  const elegido = (n) => $(`input[name=${n}]:checked`, forma).value;
  /** La misma regla que aplica el servidor (functions/_agenda.js): lo ocupado, sus días de viaje y la temporada en Europa. */
  function ocupada(f) {
    const zona = elegido("region"), viaje = estado.reserva?.viaje?.[zona] || 0, estaAlla = estado.temporada.includes(f);
    if (estado.ocupadas.includes(f) || (estaAlla && /^(costa|mexico)$/.test(zona))) return true;
    if (zona === "europa" && !estaAlla && FORMATOS.some((x) => estado.reserva?.precios?.europa?.[x])) return true;
    for (let i = -viaje; i <= viaje; i += 1) if (i && estado.comprometidas.includes(sumar(f, i))) return true;
    return false;
  }
  const enPlazo = (f) => f > hoy() && f <= limiteDias();
  const libre = (f) => enPlazo(f) && !ocupada(f);
  const precio = (formato) => estado.reserva?.precios?.[elegido("region")]?.[formato]?.[VD.moneda] ?? null;
  /** Sin precio en ninguna zona, las horas y los músicos que guarda el panel son relleno: no se publican. */
  const conPrecio = (formato) => Object.values(estado.reserva?.precios || {}).some((zona) => zona[formato]);
  const minimo = () => sumar(hoy(), estado.reserva?.minimoDias || 15);
  const pronto = () => fecha && fecha < minimo();
  /** Se puede pagar aquí si hay precio para esa zona y ese formato, y el día no está encima. */
  const sePuedePagar = () => Boolean(precio(elegido("formato"))) && !pronto();
  const enLinea = () => sePuedePagar() && !pidiendo;

  /* ---------- Calendario ---------- */
  const tieneLibres = (m) => { for (let f = `${m}-01`; f.slice(0, 7) === m; f = sumar(f, 1)) if (libre(f)) return true; return false; };
  /** Abre en un mes con días libres para esa zona: en Europa, en cuanto Vicente está allá y no en un mes todo tachado. */
  function mesDeInicio() {
    const m = (fecha || minimo()).slice(0, 7);
    if (tieneLibres(m)) return m;
    for (let f = sumar(hoy(), 1); enPlazo(f); f = sumar(f, 1)) if (libre(f)) return f.slice(0, 7);
    return m;
  }
  /** De qué día a qué día está en Europa. Un día que ya vendió allá no parte la temporada en dos. */
  function temporada() {
    const tramos = [];
    estado.temporada.forEach((f) => {
      const ultimo = tramos[tramos.length - 1];
      let sigue = ultimo && sumar(ultimo[1], 1);
      while (sigue && sigue < f && estado.ocupadas.includes(sigue)) sigue = sumar(sigue, 1);
      if (sigue === f) ultimo[1] = f; else tramos.push([f, f]);
    });
    const larga = { day: "numeric", month: "long", year: "numeric" }, partes = tramos.map(([a, b]) => {
      if (a === b) return t("contratar.tramo.1", { a: enPalabras(a, larga) });
      // «Del 5 al 25 de mayo»: el mes se dice una vez. En inglés va antes del número y se repite.
      const dia = Number(a.slice(8)), uno = a.slice(0, 7) === b.slice(0, 7) && VD.idioma !== "en";
      return t("contratar.tramo", { a: uno ? (dia === 1 && VD.idioma === "fr" ? "1er" : dia) : enPalabras(a, { ...larga, year: a.slice(0, 4) === b.slice(0, 4) ? undefined : "numeric" }), b: enPalabras(b, larga) });
    });
    try { return new Intl.ListFormat(VD.local).format(partes); } catch { return partes.join(", "); }
  }
  function pintarCalendario() {
    const min = hoy().slice(0, 7), max = limiteDias().slice(0, 7);
    mes = mesTocado && mes >= min && mes <= max ? mes : mesDeInicio();
    // Con `aria-disabled` y no `disabled`: al llegar a la orilla, el teclado no pierde su lugar.
    $("#mes-antes").setAttribute("aria-disabled", String(mes <= min)); $("#mes-despues").setAttribute("aria-disabled", String(mes >= max));
    poner($("#mes-nombre"), enPalabras(`${mes}-15`, { month: "long", year: "numeric" }));
    // El 4 de enero de 2027 fue lunes: de ahí salen los nombres de los días en cada idioma.
    semana.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const th = document.createElement("th"), f = sumar("2027-01-04", i);
      th.scope = "col"; th.abbr = enPalabras(f, { weekday: "long" }); th.textContent = enPalabras(f, { weekday: "narrow" }); return th;
    }));
    const primero = new Date(`${mes}-01T12:00:00Z`), hueco = (primero.getUTCDay() + 6) % 7, dias = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();
    const fechas = Array.from({ length: dias }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
    // Un solo día recibe el tabulador; con las flechas se recorre el resto.
    const ancla = fechas.includes(foco) ? foco : fechas.includes(fecha) ? fecha : fechas.find(libre) || fechas[0];
    const filas = [];
    for (let i = 0; i < hueco + dias; i += 7) {
      const tr = document.createElement("tr");
      for (let k = i; k < i + 7; k++) {
        const td = document.createElement("td"), f = fechas[k - hueco];
        if (f) {
          const b = document.createElement("button");
          b.type = "button"; b.textContent = Number(f.slice(8)); b.dataset.fecha = f; b.tabIndex = f === ancla ? 0 : -1;
          b.setAttribute("aria-pressed", String(f === fecha));
          const tachado = enPlazo(f) && ocupada(f);
          b.setAttribute("aria-label", enPalabras(f, { weekday: "long", day: "numeric", month: "long" }) + (tachado ? `, ${t("contratar.dia.ocupado")}` : ""));
          if (!libre(f)) b.setAttribute("aria-disabled", "true");
          if (tachado) b.className = "ocupado";
          td.append(b);
        }
        tr.append(td);
      }
      filas.push(tr);
    }
    cuerpo.replaceChildren(...filas);
  }
  function irA(f) {
    if (f < hoy()) f = hoy(); if (f > limiteDias()) f = limiteDias();
    foco = f; mes = f.slice(0, 7); mesTocado = true; pintarCalendario();
    $(`[data-fecha="${f}"]`, cuerpo)?.focus();
  }
  cuerpo.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.getAttribute("aria-disabled")) { decirDia(b.matches(".ocupado") ? "contratar.dia.no" : ""); return; }
    fecha = foco = b.dataset.fecha; zonaTocada = mesTocado = true; decir(""); decirDia(""); pintar(); guardar();
    $(`[data-fecha="${fecha}"]`, cuerpo)?.focus({ preventScroll: true });
  });
  cuerpo.addEventListener("keydown", (e) => {
    const f = e.target.dataset?.fecha, salto = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!f) return;
    if (salto) { e.preventDefault(); irA(sumar(f, salto)); }
    if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); irA(`${mesMas(f.slice(0, 7), e.key === "PageUp" ? -1 : 1)}-01`); }
  });
  const pasarMes = (n) => { mes = mesMas(mes, n); mesTocado = true; foco = ""; pintarCalendario(); };
  [["#mes-antes", -1], ["#mes-despues", 1]].forEach(([id, n]) => $(id).addEventListener("click", (e) => { if (e.currentTarget.getAttribute("aria-disabled") !== "true") pasarMes(n); }));

  /* ---------- Pantalla ---------- */
  /** Lo que falta o no se puede del día se dice junto al calendario, que es donde se corrige. */
  const decirDia = (claveTexto) => { sinDia.dataset.clave = claveTexto; sinDia.hidden = !claveTexto; sinDia.textContent = claveTexto ? t(claveTexto) : ""; }; // primero a la vista: así lo lee un lector de pantalla
  /** Lo pedido en un renglón: es lo que se repite al confirmar. */
  const enUnRenglon = () => `${[t(`formato.${elegido("formato")}`), campo("lugar").value.trim(), fecha && enPalabras(fecha, { day: "numeric", month: "long", year: "numeric" }), campo("hora").value, campo("factura").checked && t("contratar.confactura")].filter(Boolean).join(", ")}.`;
  function pintar() {
    if (fecha && !libre(fecha)) { if (ocupada(fecha)) decirDia("contratar.dia.no"); fecha = ""; }
    pintarCalendario();
    const r = estado.reserva, region = elegido("region"), formato = elegido("formato"), total = precio(formato), linea = enLinea();
    const hayPrecios = FORMATOS.some(precio); // si en esta zona no hay ninguno, basta con decirlo una vez abajo
    FORMATOS.forEach((f) => {
      const d = r?.formatos?.[f], c = precio(f);
      $(`[data-detalle=${f}]`).textContent = d && conPrecio(f) ? t(f === "banda" && d.musicos > 1 ? "formato.detalle" : "formato.detalle.1", { horas: d.horas.toLocaleString(VD.local), musicos: d.musicos }) : "";
      $(`[data-precio=${f}]`).textContent = c ? dinero(c, VD.moneda) : hayPrecios ? t("formato.no") : "";
    });
    enEuropa.hidden = region !== "europa" || !estado.temporada.length; enEuropa.textContent = enEuropa.hidden ? "" : t("contratar.temporada", { fechas: temporada() });
    $("#contratar-bajada").textContent = t(sePuedePagar() || !estado.leido ? "contratar.bajada" : "contratar.bajada.pide");
    // Si el precio está publicado se queda a la vista aunque se pida una cotización: es la referencia.
    cuentas.hidden = !total; $("#trato-titulo").textContent = t(linea ? "contratar.trato" : "contratar.referencia");
    aviso.textContent = linea ? "" : region === "otro" ? t("contratar.otro") : pronto() ? t("contratar.pronto") : total ? t("contratar.cotiza") : r ? t("contratar.sin") : "";
    aviso.hidden = !aviso.textContent;
    $("#r-cotizar").hidden = !sePuedePagar(); cotizar.textContent = t(pidiendo ? "contratar.enlinea" : "contratar.cotizar");
    const mitad = total ? Math.round(total * r.anticipo / 100) : 0;
    if (total) {
      $("#trato-resumen").textContent = [t(`formato.${formato}`), t(`zona.${region}`), fecha && enPalabras(fecha, { day: "numeric", month: "long", year: "numeric" })].filter(Boolean).join(", ");
      $("#trato-total").textContent = dinero(total, VD.moneda); poner($("#trato-hoy"), dinero(mitad, VD.moneda)); $("#trato-resto").textContent = dinero(total - mitad, VD.moneda);
      // En México el precio también se dice en pesos: es la moneda en que cobra un banco de aquí.
      const pesos = VD.moneda !== "mxn" && region !== "europa" && r.precios[region][formato].mxn;
      $("#trato-pesos").textContent = pesos ? t("contratar.pesos", { monto: dinero(pesos, "mxn") }) : ""; $("#trato-pesos").hidden = !pesos;
      $("#trato-sonido").textContent = t(`contratar.sonido.${r.sonido}`);
      $("#trato-prueba").hidden = !r.prueba;
    }
    if (linea) boton.textContent = enviando ? t("donar.abriendo") : fecha ? t("contratar.boton", { monto: dinero(mitad, VD.moneda) }) : t("contratar.boton.fecha");
    else boton.textContent = t(enviando ? "contratar.mandando" : total ? "contratar.boton.cotiza" : "contratar.boton.pide");
    $$("[data-pago]", forma).forEach((e) => { e.hidden = !linea; });
    $$("[data-pide]", forma).forEach((e) => { e.hidden = linea; });
    $("#r-fiscal").hidden = linea || !campo("factura").checked;
    campo("telefono").setAttribute("aria-required", String(linea));
    boton.classList.toggle("quieto", linea && !fecha);
    boton.setAttribute("aria-busy", String(enviando));
    $("#r-listo-r").textContent = enUnRenglon(); $("#r-listo-p").textContent = t(fecha ? "contratar.listo.p" : "contratar.listo.p.sin", { correo: campo("correo").value.trim() }); // la confirmación también cambia de idioma
  }
  function decir(claveTexto) {
    falla.textContent = claveTexto ? t(claveTexto) : ""; falla.dataset.clave = claveTexto; falla.hidden = !claveTexto;
    if (!/^contratar\.error(\.pagada|\.pide)?$/.test(claveTexto)) return;
    falla.append(" ", Object.assign(document.createElement("a"), { textContent: t("pie.dudas"), href: "/contacto/" }));
  }
  function marcar(n, mal) {
    const p = document.getElementById(`r-${n}-f`), c = campo(n);
    c.setAttribute("aria-invalid", String(mal)); p.textContent = mal ? t(`contratar.falta.${n}${DE_FACTURA.includes(n) && !mexicana() ? ".otro" : ""}`) : ""; p.hidden = !mal;
  }
  /** El RFC y el código postal de una factura mexicana, o los de otro país, que solo se revisan por encima. Es la misma regla de contrataciones.js y del servidor. */
  const FORMA = { rfc: [/^[A-ZÑ&]{3,4}\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{2}[A\d]$/, /^(?=(.*\d){5})[A-Z\d][A-Z\d .\/-]{5,18}[A-Z\d]$/i], cp: [/^\d{5}$/, /^[A-Z\d][A-Z\d -]{1,8}[A-Z\d]$/i] };
  const mexicana = () => (!cuentas.hidden && VD.moneda === "mxn") || Boolean(campo("regimen").value || campo("cfdi").value);
  const deAqui = (n, v) => FORMA[n][0].test(n === "rfc" ? v.replace(/[\s-]/g, "").toUpperCase() : v);
  const fiscalMal = (n) => { const v = campo(n).value.trim(); return !$("#r-fiscal").hidden && Boolean(v) && !deAqui(n, v) && (mexicana() || !FORMA[n][1].test(v)); };
  /** El número como se manda, o "" si le falta la clave de país. Diez dígitos en español, para una fiesta en México, son de México; el servidor solo cuenta dígitos. */
  function telefono() {
    const v = campo("telefono").value.trim(), n = v.replace(/\D/g, "");
    if (/^(\+|00)/.test(v)) return n.length >= 8 && n.length <= 15 ? v : "";
    if (n.length === 10 && VD.idioma === "es" && /^(costa|mexico)$/.test(elegido("region")) && n[0] !== "0") return `+52 ${v}`;
    return n.length >= 11 && n.length <= 15 && n[0] !== "0" ? `+${n}` : "";
  }
  const mal = {
    lugar: () => campo("lugar").value.trim().length < 2, nombre: () => campo("nombre").value.trim().length < 2,
    hora: () => campo("hora").validity.badInput,
    telefono: () => !telefono() && (enLinea() || Boolean(campo("telefono").value.trim())), // para pedir el precio basta el correo
    correo: () => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(campo("correo").value.trim()), acepto: () => !campo("acepto").checked,
    rfc: () => fiscalMal("rfc"), cp: () => fiscalMal("cp"),
  };
  [...CAMPOS, ...DE_FACTURA].forEach((n) => campo(n).addEventListener("input", () => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, mal[n]()); }));
  // Con algo ya elegido o escrito, cambiar de idioma no mueve la zona ni, con ella, el precio.
  forma.addEventListener("input", () => { zonaTocada = true; guardar(); });
  forma.addEventListener("change", (e) => {
    if (e.target.name === "region") mesTocado = mesTocado && tieneLibres(mes);
    if (["region", "formato"].includes(e.target.name)) { decir(""); decirDia(""); pintar(); }
    if (e.target.name === "factura") pintar();
    guardar();
  });

  /** Una clave por intento: si se pulsa dos veces o se vuelve de Stripe, el servidor reconoce que es la misma reserva. */
  const nuevaClave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  /** Quien quiere factura o algo distinto cambia el pago por una cotización, y puede volver. */
  cotizar.addEventListener("click", () => { pidiendo = !pidiendo; decir(""); decirDia(""); [...CAMPOS, ...DE_FACTURA].forEach((n) => marcar(n, false)); pintar(); guardar(); campo("lugar").focus({ preventScroll: true }); $(".datos", forma).closest(".paso").scrollIntoView({ block: "start" }); });

  /** Pide el precio o una cotización: las opciones viajan en español porque quien las lee es Vicente. */
  const EN_ESPANOL = { costa: "Costa de Oaxaca", mexico: "Otra parte de México", europa: "Europa", otro: "Otro país", solo: "Vicente solo", duo: "A dúo", trio: "En trío", banda: "Con banda" };
  async function pedir() {
    enviando = true; pintar(); clave = clave || nuevaClave(); guardar();
    const fiscal = campo("factura").checked ? Object.fromEntries(FISCAL.map((n) => [n, campo(n).value.trim()]).filter(([, v]) => v)) : {};
    try {
      await VD.enviar("/api/propuesta", {
        para: "fiesta", ciudad: campo("lugar").value.trim(), cuando: fecha, nombre: campo("nombre").value.trim(), correo: campo("correo").value.trim(), telefono: telefono(),
        datos: { zona: EN_ESPANOL[elegido("region")], formato: EN_ESPANOL[elegido("formato")], hora: campo("hora").value, ...(!cuentas.hidden && { moneda: VD.moneda.toUpperCase() }), factura: campo("factura").checked, ...fiscal, mas: campo("mas").value.trim() },
        idioma: VD.idioma, sitio: $("#r-sitio").value, clave,
      });
      enviando = false; clave = ""; olvidar(); pintar();
      forma.hidden = true; listo.hidden = false; $("h3", listo).focus({ preventScroll: true }); listo.scrollIntoView({ block: "center" });
    } catch (error) {
      enviando = false; pintar();
      const campos = (error.cuerpo?.campos || []).map((n) => (n === "ciudad" ? "lugar" : n)).filter((n) => PEDIR.includes(n));
      if (error.codigo === "datos" && campos.length) { campos.forEach((n) => marcar(n, true)); campo(campos[0]).focus(); return; }
      decir({ ritmo: "contratar.error.ritmo", lleno: "contratar.error.buzon" }[error.codigo] || "contratar.error.pide"); falla.scrollIntoView({ block: "center" });
    }
  }
  $("button", listo).addEventListener("click", () => { listo.hidden = true; forma.hidden = false; fecha = ""; mesTocado = false; campo("mas").value = ""; pintar(); $(".cuando").scrollIntoView({ block: "center" }); $("[tabindex='0']", cuerpo)?.focus({ preventScroll: true }); });

  /**
   * Vicente cambió el precio o lo que incluye mientras la página estaba abierta. Se vuelve a leer todo, porque también cambió en las
   * otras monedas; si esa lectura falla o llega vieja, manda lo que contestó el servidor y las demás monedas se quitan.
   */
  async function precioNuevo(c, region, formato) {
    await VD.leerEstado();
    const r = estado.reserva, zona = r?.precios?.[region];
    if (!zona || !Number.isInteger(c.total)) return;
    if (zona[formato]?.[VD.moneda] !== c.total) zona[formato] = { [VD.moneda]: c.total };
    Object.assign(r.formatos[formato], { horas: c.horas, musicos: c.musicos }); r.sonido = c.sonido;
  }

  forma.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (enviando) return;
    decir("");
    if (!fecha && enLinea()) { // solo hace falta el día para pagar aquí: el precio se puede pedir sin tenerlo
      decirDia("contratar.falta.fecha");
      sinDia.scrollIntoView({ block: "end" }); // el aviso abajo y el calendario completo arriba de él
      $("[tabindex='0']", cuerpo)?.focus({ preventScroll: true });
      return;
    }
    const linea = enLinea(), revisar = linea ? CAMPOS : PEDIR;
    const faltan = revisar.filter((n) => mal[n]());
    revisar.forEach((n) => marcar(n, faltan.includes(n)));
    if (faltan.length) { campo(faltan[0]).focus(); return; }
    if (!linea) { pedir(); return; }
    const formato = elegido("formato");
    enviando = true; pintar(); VD.cubrir(boton);
    clave = clave || nuevaClave(); guardar();
    try {
      const { url } = await VD.enviar("/api/reserva", {
        region: elegido("region"), formato, moneda: VD.moneda, total: precio(formato), fecha, hora: campo("hora").value,
        horas: estado.reserva.formatos[formato].horas, musicos: estado.reserva.formatos[formato].musicos, sonido: estado.reserva.sonido,
        lugar: campo("lugar").value.trim(), nombre: campo("nombre").value.trim(), correo: campo("correo").value.trim(), telefono: telefono(),
        idioma: VD.idioma, acepto: true, sitio: $("#r-sitio").value, clave,
      });
      guardar(); location.assign(url);
    } catch (error) {
      const { codigo, cuerpo: c = {} } = error;
      if (codigo === "precio") await precioNuevo(c, elegido("region"), formato);
      enviando = false; VD.descubrir();
      if (codigo === "precio") decir("contratar.error.precio"); // se muestra lo nuevo y se vuelve a pedir el pago
      else if (["ritmo", "pagada"].includes(codigo)) { if (codigo === "pagada") olvidar(); decir(`contratar.error.${codigo}`); }
      else if (codigo === "lleno") { pidiendo = true; decir("contratar.error.lleno"); } // con lo que ya escribió, solo le falta mandarlo
      else if (codigo === "fecha_fuera") { estado.reserva.hoy = sumar(fecha, 1 - estado.reserva.minimoDias); decir("contratar.pronto"); } // la página quedó abierta de un día para otro: ese día ya se pide
      else if (codigo === "fecha_ocupada") { estado.ocupadas = [...estado.ocupadas, fecha]; fecha = ""; decir("contratar.error.ocupada"); }
      else if (codigo === "cerrado") { estado.reserva = null; clave = ""; decir("contratar.error.lleno"); }
      else if (codigo === "datos" && c.campos?.includes("formato")) { estado.reserva.precios[elegido("region")][formato] = null; decir("contratar.error.precio"); } // Vicente dejó de ofrecerlo
      else if (codigo === "datos" && c.campos?.some((n) => CAMPOS.includes(n))) { c.campos.filter((n) => CAMPOS.includes(n)).forEach((n) => marcar(n, true)); }
      else decir("contratar.error");
      pintar();
      if (falla.hidden) $("[aria-invalid='true']", forma)?.focus(); else falla.scrollIntoView({ block: "center" });
    }
  });
  addEventListener("pageshow", (e) => { if (e.persisted) { enviando = false; pintar(); } });

  /*
   * Lo escrito no se pierde al recargar ni al volver de Stripe o de /cotizacion/. Vive en esta pestaña y se borra al mandarlo, al
   * quedar pagado (app.js, en /gracias/) o al cerrarla. Lleva la clave, para no abrir otra reserva; no lleva la casilla de aceptar.
   */
  const LLAVE = "vd-reserva", ESCRITOS = ["lugar", "hora", "nombre", "correo", "telefono", "mas", ...FISCAL];
  function guardar() {
    try { sessionStorage.setItem(LLAVE, JSON.stringify({ clave, fecha, region: elegido("region"), formato: elegido("formato"), pidiendo, factura: campo("factura").checked, ...Object.fromEntries(ESCRITOS.map((n) => [n, campo(n).value])) })); } catch { /* sin almacenamiento */ }
  }
  function olvidar() { try { sessionStorage.removeItem(LLAVE); } catch { /* sin almacenamiento */ } }
  try {
    const g = JSON.parse(sessionStorage.getItem(LLAVE) || "null");
    if (g) {
      zonaTocada = true; clave = g.clave || ""; pidiendo = g.pidiendo === true; campo("factura").checked = g.factura === true;
      if (/^\d{4}-\d\d-\d\d$/.test(g.fecha)) fecha = g.fecha;
      ESCRITOS.forEach((n) => { if (typeof g[n] === "string") campo(n).value = g[n]; });
      ["region", "formato"].forEach((n) => { const x = $$(`input[name=${n}]`, forma).find((r) => r.value === g[n]); if (x) x.checked = true; });
    }
  } catch { /* nada guardado */ }

  let idiomaPintado = "";
  pintores.push(() => {
    if (!zonaTocada && idiomaPintado !== VD.idioma) $(`input[name=region][value=${ZONA[VD.idioma]}]`, forma).checked = true;
    idiomaPintado = VD.idioma;
    pintar();
    if (!falla.hidden) decir(falla.dataset.clave);
    if (!sinDia.hidden) decirDia(sinDia.dataset.clave);
    [...CAMPOS, ...DE_FACTURA].forEach((n) => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, true); });
  });
})();
