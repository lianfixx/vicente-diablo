/*
 * Vicente Diablo · código común a todas las páginas
 * Tema claro/oscuro, idioma (es, en, nl, fr), cabecera, textos legales configurables y
 * animación de entrada. Sin dependencias. Las páginas con lógica propia escuchan «vd:idioma».
 */
(() => {
  "use strict";

  const IDIOMAS = [["es", "Español"], ["en", "English"], ["nl", "Nederlands"], ["fr", "Français"]];
  const POSICION = { en: 0, nl: 1, fr: 2 };
  const LOCALES = { es: "es-MX", en: "en-GB", nl: "nl-NL", fr: "fr-FR" };
  const TEXTOS = (window.VD_I18N && window.VD_I18N.textos) || {};
  const PAGINAS = (window.VD_I18N && window.VD_I18N.paginas) || {};
  const CONFIG = window.VD_CONFIG || {};
  const raiz = document.documentElement;
  const pagina = document.body.dataset.pagina || "";

  const leer = (clave) => { try { return localStorage.getItem(clave); } catch { return null; } };
  const guardar = (clave, valor) => { try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ } };

  let idioma = IDIOMAS.some(([c]) => c === leer("vd-locale")) ? leer("vd-locale") : "es";
  let tema = leer("vd-theme-version") === "coastal-1" && ["dark", "light"].includes(leer("vd-theme")) ? leer("vd-theme") : "light";

  /* Traduce un texto en español al idioma activo; si no hay traducción, devuelve el original.
     Las flechas, asteriscos y símbolos de los extremos («Contratar ↗», «Nombre *») se conservan. */
  function t(es, clave) {
    if (idioma === "es") return es;
    const fila = TEXTOS[clave || es];
    if (fila) return fila[POSICION[idioma]] || es;
    const partes = es.match(/^([↑↗↻▶*\s]*)(.+?)([\s↗↑↻▶*]*)$/u);
    if (partes && partes[2] !== es && TEXTOS[partes[2]]) return partes[1] + (TEXTOS[partes[2]][POSICION[idioma]] || partes[2]) + partes[3];
    return es;
  }

  /* ---------- Traducción del documento ---------- */
  const originales = new WeakMap();
  const ATRIBUTOS = ["aria-label", "alt", "placeholder", "title"];

  function traducirNodo(nodo, clave) {
    if (!originales.has(nodo)) originales.set(nodo, nodo.nodeValue);
    const base = originales.get(nodo);
    const limpio = base.trim();
    if (!limpio) return;
    const traducido = t(limpio, clave);
    nodo.nodeValue = base.replace(limpio, traducido);
  }

  function traducir(contenedor = document.body) {
    const recorrido = document.createTreeWalker(contenedor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(n) {
        if (n.nodeType === 1) return n.closest("[data-sin-traducir], script, style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let nodo;
    while ((nodo = recorrido.nextNode())) {
      const clave = nodo.parentElement && nodo.parentElement.dataset.t ? nodo.parentElement.dataset.t : undefined;
      traducirNodo(nodo, clave);
    }
    contenedor.querySelectorAll("*").forEach((el) => {
      if (el.closest("[data-sin-traducir]")) return;
      ATRIBUTOS.forEach((atributo) => {
        if (!el.hasAttribute(atributo)) return;
        const guardado = "vdOrig" + atributo.replace(/-./g, (m) => m[1].toUpperCase());
        if (!(guardado in el.dataset)) el.dataset[guardado] = el.getAttribute(atributo);
        el.setAttribute(atributo, t(el.dataset[guardado]));
      });
    });
    const meta = PAGINAS[pagina] && PAGINAS[pagina][idioma];
    if (meta) {
      document.title = meta[0];
      const descripcion = document.querySelector('meta[name="description"]');
      if (descripcion && meta[1]) descripcion.setAttribute("content", meta[1]);
    }
  }

  /* ---------- Cabecera: tema e idioma ---------- */
  const SOL = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1"></path></svg>';
  const LUNA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 15.6A8.5 8.5 0 0 1 8.4 4a8.5 8.5 0 1 0 11.6 11.6Z"></path></svg>';

  function aplicarTema() {
    raiz.dataset.theme = tema;
    const boton = document.querySelector(".header-actions .icon-button");
    if (boton) boton.innerHTML = tema === "light" ? LUNA : SOL;
    guardar("vd-theme", tema);
    guardar("vd-theme-version", "coastal-1");
  }

  function cambiarIdioma(nuevo) {
    idioma = nuevo;
    raiz.lang = idioma;
    guardar("vd-locale", idioma);
    const boton = document.querySelector(".language-button");
    if (boton) boton.firstChild.nodeValue = idioma.toUpperCase() + " ";
    traducir();
    rellenarResponsable();
    document.dispatchEvent(new CustomEvent("vd:idioma", { detail: idioma }));
  }

  function prepararCabecera() {
    const cabecera = document.querySelector(".site-header");
    if (!cabecera) return;
    const medir = () => raiz.style.setProperty("--header", cabecera.getBoundingClientRect().height + "px");
    new ResizeObserver(medir).observe(cabecera);
    medir();

    const botonTema = cabecera.querySelector(".header-actions .icon-button");
    if (botonTema) botonTema.addEventListener("click", () => { tema = tema === "light" ? "dark" : "light"; aplicarTema(); });

    const selector = cabecera.querySelector(".language-switch");
    const botonIdioma = selector && selector.querySelector(".language-button");
    if (!botonIdioma) return;
    const cerrar = (enfocar) => {
      const lista = selector.querySelector("#language-options");
      if (lista) lista.remove();
      botonIdioma.setAttribute("aria-expanded", "false");
      if (enfocar) botonIdioma.focus();
    };
    botonIdioma.addEventListener("click", () => {
      if (selector.querySelector("#language-options")) return cerrar(false);
      const lista = document.createElement("div");
      lista.id = "language-options";
      lista.className = "language-options";
      IDIOMAS.forEach(([codigo, nombre]) => {
        const opcion = document.createElement("button");
        opcion.lang = codigo;
        opcion.setAttribute("aria-pressed", String(codigo === idioma));
        opcion.append(nombre);
        const marca = document.createElement("span");
        marca.textContent = codigo === idioma ? "✓" : "";
        opcion.append(marca);
        opcion.addEventListener("click", () => { cerrar(true); cambiarIdioma(codigo); });
        lista.append(opcion);
      });
      selector.append(lista);
      botonIdioma.setAttribute("aria-expanded", "true");
    });
    selector.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(true); });
    document.addEventListener("pointerdown", (e) => { if (!selector.contains(e.target)) cerrar(false); });
  }

  /* ---------- Datos del responsable en textos legales ---------- */
  const valor = (ruta) => ruta.split(".").reduce((o, k) => (o && o[k] !== undefined ? o[k] : ""), CONFIG);

  function responsablePublicado() {
    const op = (CONFIG.responsable && CONFIG.responsable.operador) || {};
    return Boolean(op.nombre && op.domicilio && op.correo);
  }

  /* Propinas: solo con pagos.activo, enlaces de pago y datos del responsable publicados. */
  function propinasHabilitadas() {
    const pagos = CONFIG.pagos || {};
    return Boolean(pagos.activo) && responsablePublicado() && Object.values(pagos.enlaces || {}).some(Boolean);
  }

  function rellenarResponsable() {
    document.querySelectorAll("[data-config]").forEach((el) => {
      const dato = valor(el.dataset.config);
      if (el.tagName === "A") {
        if (dato) el.href = (el.dataset.config.endsWith("correo") ? "mailto:" : "tel:") + dato;
        else el.removeAttribute("href");
      }
      const enEspanol = el.closest('[lang="es"][data-sin-traducir]');
      el.textContent = dato || (enEspanol ? "pendiente de publicar" : t("pendiente de publicar"));
      el.classList.toggle("dato-pendiente", !dato);
    });
    const estado = document.querySelector("[data-estado-legal]");
    if (estado) {
      estado.textContent = propinasHabilitadas()
        ? t("Solicitudes por WhatsApp · Propinas habilitadas")
        : t("Solicitudes por WhatsApp · Propinas aún no habilitadas");
    }
  }

  /* ---------- Animación de entrada ---------- */
  function revelar() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    document.querySelectorAll("[data-revelar]").forEach((el) => {
      const observador = new IntersectionObserver((entradas) => {
        if (!entradas[0].isIntersecting) return;
        el.animate([{ transform: "translateY(22px)", opacity: 0.4 }, { transform: "translateY(0)", opacity: 1 }], { duration: 650, easing: "cubic-bezier(.22,1,.36,1)" });
        observador.disconnect();
      }, { threshold: 0.08 });
      observador.observe(el);
    });
  }

  /* ---------- Enlaces de contacto ---------- */
  function enlacesWhatsApp() {
    if (!CONFIG.whatsapp) return;
    document.querySelectorAll("[data-whatsapp]").forEach((a) => { a.href = "https://wa.me/" + CONFIG.whatsapp; });
  }

  window.VD = { t, idioma: () => idioma, locale: () => LOCALES[idioma], config: CONFIG, traducir, responsablePublicado, propinasHabilitadas, guardar, leer };

  raiz.lang = idioma;
  aplicarTema();
  prepararCabecera();
  enlacesWhatsApp();
  if (idioma !== "es") cambiarIdioma(idioma);
  else rellenarResponsable();
  revelar();
  const anio = document.querySelector("[data-anio]");
  if (anio) anio.textContent = String(new Date().getFullYear());
})();
