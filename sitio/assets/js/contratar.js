/*
 * Vicente Diablo · contratar
 * Globo (cobe, WebGL, solo cuando está a la vista), calendario y formulario.
 * El formulario no envía nada: prepara el mensaje en el dispositivo y ofrece abrirlo en WhatsApp.
 * Fechas y destinos se editan en config.js.
 */
(() => {
  "use strict";
  const { t, config } = window.VD;
  const DESTINOS_BASE = [
    { id: "coast", nombre: "Oaxaca", latitud: 15.87, longitud: -97.07 },
    { id: "nl", nombre: "Nederland", latitud: 52.37, longitud: 4.9 },
  ];
  const destinos = Array.isArray(config.destinos) ? config.destinos : [];
  const fechas = Array.isArray(config.fechas) ? config.fechas : [];
  const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hoy = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  let destino = "";
  let dia = "";

  /* ---------- Globo ---------- */
  const globo = document.querySelector(".globe-shell");
  const lienzo = globo.querySelector("canvas");
  const vidrio = globo.querySelector(".globe-glass");
  const girar = vidrio.querySelector("button");
  const pestanas = globo.querySelector(".destination-tabs");
  const marcadores = destinos.length ? destinos : DESTINOS_BASE;
  let phi = 4.835;
  let theta = 0.22;
  let objetivo = null;
  let arrastre = null;
  let girando = false;
  let instancia = null;

  function apuntar() {
    const d = destinos.find((x) => x.id === destino);
    if (d) { objetivo = Math.PI - (d.longitud * Math.PI) / 180; theta = ((d.latitud * Math.PI) / 180) * 0.65; girando = false; }
    vidrio.querySelector("strong").textContent = d ? d.nombre : t("De costa a costa.");
    pintarGiro();
  }

  function pintarGiro() {
    const activo = girando && !reducido;
    girar.setAttribute("aria-pressed", String(activo));
    girar.firstChild.nodeValue = (activo ? t("Pausar giro") : t("Girar")) + " ";
  }

  function pintarPestanas() {
    const botones = [["", t("Todos los destinos")], ...destinos.map((d) => [d.id, d.nombre])];
    pestanas.replaceChildren(...botones.map(([id, nombre]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = nombre;
      b.setAttribute("aria-pressed", String(destino === id));
      b.addEventListener("click", () => { destino = id; apuntar(); pintarPestanas(); pintarCalendario(); });
      return b;
    }));
  }

  function avanzarGiro() {
    if (objetivo !== null) {
      const diferencia = (((objetivo - phi + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      phi += reducido ? diferencia : diferencia * 0.065;
      if (Math.abs(diferencia) < 0.001) objetivo = null;
    } else if (girando && !reducido && arrastre === null) phi += 0.002;
  }

  function sinWebGL() {
    lienzo.hidden = true;
    const aviso = document.createElement("p");
    aviso.className = "globe-fallback";
    aviso.textContent = t("Elige el destino abajo.");
    lienzo.after(aviso);
  }

  function crearGlobo() {
    let ancho = lienzo.clientWidth;
    new ResizeObserver((e) => { ancho = e[0].contentRect.width; }).observe(lienzo);
    import("/assets/vendor/cobe.js").then(({ default: crear }) => {
      try {
        instancia = crear(lienzo, {
          devicePixelRatio: Math.min(devicePixelRatio, 1.5), width: ancho * 1.5, height: ancho * 1.5,
          phi, theta, dark: 0, diffuse: 1.3, mapSamples: 14000, mapBrightness: 5.5,
          baseColor: [0.84, 0.87, 0.79], markerColor: [0.73, 0.27, 0.13], glowColor: [1, 1, 0.97],
          markers: marcadores.map((d) => ({ location: [d.latitud, d.longitud], size: d.id === destino ? 0.075 : 0.04 })),
          onRender: (estado) => { avanzarGiro(); estado.phi = phi; estado.theta = theta; estado.width = ancho * 1.5; estado.height = ancho * 1.5; },
        });
      } catch { sinWebGL(); }
    }).catch(sinWebGL);
  }

  if ("IntersectionObserver" in window) {
    const vista = new IntersectionObserver((e) => {
      if (e[0].isIntersecting && !instancia) { vista.disconnect(); crearGlobo(); }
    }, { rootMargin: "100px" });
    vista.observe(globo);
  }
  lienzo.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    objetivo = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") phi += e.key === "ArrowLeft" ? -0.18 : 0.18;
    else theta = Math.max(-1, Math.min(1, theta + (e.key === "ArrowUp" ? 0.1 : -0.1)));
    girando = false; pintarGiro();
  });
  lienzo.addEventListener("pointerdown", (e) => { arrastre = { x: e.clientX, y: e.clientY }; objetivo = null; girando = false; pintarGiro(); lienzo.setPointerCapture(e.pointerId); });
  lienzo.addEventListener("pointermove", (e) => {
    if (!arrastre) return;
    phi += (e.clientX - arrastre.x) / 180;
    if (e.pointerType !== "touch") theta = Math.max(-1, Math.min(1, theta + (e.clientY - arrastre.y) / 280));
    arrastre = { x: e.clientX, y: e.clientY };
  });
  ["pointerup", "pointercancel"].forEach((n) => lienzo.addEventListener(n, () => { arrastre = null; }));
  girar.disabled = reducido;
  girar.addEventListener("click", () => { objetivo = null; girando = !girando; pintarGiro(); });

  /* ---------- Calendario ---------- */
  const calendario = document.querySelector(".booking-calendar");
  const titulo = calendario.querySelector(".calendar-heading h2");
  const [anterior, siguiente] = calendario.querySelectorAll(".calendar-heading button");
  const semana = calendario.querySelector(".calendar-weekdays");
  const dias = calendario.querySelector(".calendar-days");
  const leyenda = calendario.querySelector(".calendar-key");
  let desplazamiento = 0;
  const clave = (a, m, d) => `${a}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  function pintarCalendario() {
    const locale = window.VD.locale();
    const ahora = new Date();
    const mes = new Date(ahora.getFullYear(), ahora.getMonth() + desplazamiento, 1, 12);
    const a = mes.getFullYear();
    const m = mes.getMonth();
    const total = new Date(a, m + 1, 0).getDate();
    const vacios = (mes.getDay() + 6) % 7;
    const minimo = hoy();
    const visibles = fechas.filter((f) => !destino || f.destino === destino);
    titulo.textContent = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(mes);
    anterior.disabled = desplazamiento === 0;
    semana.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const s = document.createElement("span");
      s.textContent = new Intl.DateTimeFormat(locale, { weekday: "short" }).format(new Date(2024, 0, 1 + i));
      return s;
    }));
    const celdas = Array.from({ length: vacios }, () => document.createElement("span"));
    for (let d = 1; d <= total; d++) {
      const k = clave(a, m, d);
      const abierta = visibles.some((f) => f.dia === k);
      const b = document.createElement("button");
      b.type = "button";
      b.disabled = k < minimo;
      if (abierta) b.className = "has-availability";
      b.setAttribute("aria-pressed", String(dia === k));
      b.setAttribute("aria-label", `${new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(new Date(a, m, d, 12))}. ${abierta ? t("Reserva disponible") : t("Consultar")}`);
      b.textContent = String(d);
      if (abierta) { const punto = document.createElement("span"); punto.setAttribute("aria-hidden", "true"); b.append(punto); }
      b.addEventListener("click", () => elegirDia(k));
      celdas.push(b);
    }
    dias.replaceChildren(...celdas);
    leyenda.querySelector("span").hidden = !fechas.length;
  }

  anterior.addEventListener("click", () => { desplazamiento = Math.max(0, desplazamiento - 1); pintarCalendario(); });
  siguiente.addEventListener("click", () => { desplazamiento += 1; pintarCalendario(); });

  /* ---------- Formulario ---------- */
  const formulario = document.querySelector(".booking-form");
  const campoFecha = formulario.querySelector('input[type="date"]');
  const duracion = formulario.querySelector('input[type="number"]');
  const boton = formulario.querySelector(".form-submit");
  const salida = formulario.querySelector("[data-mensaje]");
  const error = formulario.querySelector(".form-error");

  function elegirDia(k) {
    dia = k;
    campoFecha.value = k;
    const fecha = new Date(k + "T12:00:00");
    const ahora = new Date();
    desplazamiento = Math.max(0, (fecha.getFullYear() - ahora.getFullYear()) * 12 + fecha.getMonth() - ahora.getMonth());
    limpiarSalida();
    pintarCalendario();
  }

  function limpiarSalida() { salida.hidden = true; salida.removeAttribute("href"); boton.disabled = !dia; }

  const EXTRA = [["venue", "Recinto o empresa"], ["guests", "Personas invitadas"], ["schedule", "Horario previsto"], ["format", "Formato musical"], ["sound", "Equipo de sonido disponible"], ["budget", "Presupuesto y moneda"]];

  campoFecha.min = hoy();
  campoFecha.addEventListener("change", () => (campoFecha.value ? elegirDia(campoFecha.value) : (dia = "", limpiarSalida())));
  formulario.addEventListener("input", (e) => { if (e.target !== campoFecha) limpiarSalida(); });
  formulario.addEventListener("submit", (e) => {
    e.preventDefault();
    error.hidden = true;
    const datos = new FormData(formulario);
    if (datos.get("website")) return; /* campo trampa para robots */
    if (!config.whatsapp) { error.textContent = t("No fue posible enviar."); error.hidden = false; return; }
    const elegido = destinos.find((d) => d.id === destino);
    const detalles = [
      datos.get("details"),
      ...EXTRA.filter(([n]) => datos.get(n)).map(([n, etiqueta]) => `${t(etiqueta)}: ${datos.get(n)}`),
      elegido ? `${t("Destino")}: ${elegido.nombre}` : "",
      `${t("Duración solicitada")}: ${duracion.value || 90} min`,
    ].filter(Boolean).join("\n");
    const mensaje = [
      t("Hola, quiero contratar a Vicente Diablo."),
      `${datos.get("name")} · ${datos.get("email")}${datos.get("phone") ? " · " + datos.get("phone") : ""}`,
      `${dia} · ${datos.get("city")}`,
      String(datos.get("event")),
      detalles,
    ].join("\n");
    salida.href = "https://wa.me/" + config.whatsapp + "?text=" + encodeURIComponent(mensaje);
    salida.hidden = false;
    salida.focus();
  });

  document.addEventListener("vd:idioma", () => { apuntar(); pintarPestanas(); pintarCalendario(); });
  apuntar();
  pintarPestanas();
  pintarCalendario();
  limpiarSalida();
})();
