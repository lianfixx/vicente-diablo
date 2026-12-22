/*
 * Vicente Diablo · cuestionario (/cuestionario/#token). Una pregunta por pantalla; las preguntas están en preguntas.js.
 * Guarda solo después de cada cambio. Si se va la conexión, lo escrito se queda en este teléfono hasta que se pueda guardar.
 * El token se queda en la dirección a propósito: con el mismo enlace se vuelve y se sigue.
 */
(() => {
  "use strict";
  const $ = (s, en = document) => en.querySelector(s);
  const contenido = $("#contenido"), sigue = $("#sigue"), atras = $("#atras");
  const PENDIENTE = "vd-cuestionario-pendiente";
  const token = location.hash.slice(1);
  let R = {}, terminado = false; // respuestas y si ya las envió
  let paso = "inicio";           // "inicio", el id de una pregunta, "revision" o "fin"
  let desdeRevision = false;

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
  const local = {
    leer() { try { return JSON.parse(localStorage.getItem(PENDIENTE)); } catch { return null; } },
    poner(v) { try { localStorage.setItem(PENDIENTE, JSON.stringify(v)); } catch { /* sin almacenamiento: queda en memoria */ } },
    borrar() { try { localStorage.removeItem(PENDIENTE); } catch { /* nada que borrar */ } },
  };
  const aplican = () => VD_PREGUNTAS.filter((p) => !p.si || p.si(R));
  const contestada = (p) => !!VD_ENPALABRAS(p, R[p.id]);

  /* ---------- Guardado ---------- */
  let cambios = 0, guardados = 0, enCurso = null, espera, reintento;
  const estado = (texto, mal) => { const g = $("#guardado"); if (g.textContent !== texto) g.textContent = texto; g.classList.toggle("mal", !!mal); };
  const enviar = (mas = {}) => fetch("/api/cuestionario", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ respuestas: R, terminado }), ...mas });
  function cambio() { cambios++; clearTimeout(espera); espera = setTimeout(guardar, 900); }
  /* Devuelve true si todo lo escrito quedó en el servidor. */
  async function guardar() {
    clearTimeout(espera); clearTimeout(reintento);
    if (enCurso) { await enCurso; if (guardados === cambios) return true; }
    if (guardados === cambios) return true;
    const version = cambios;
    let bien = false;
    enCurso = (async () => {
      try {
        const r = await enviar();
        if (r.status === 401 || r.status === 404) { local.poner(R); estado("Este enlace ya no sirve. Pide otro.", true); return; }
        if (r.status === 413) { local.poner(R); estado("Escribiste más de lo que cabe. Acorta la última respuesta.", true); return; }
        if (!r.ok) throw new Error(String(r.status));
        bien = true; guardados = version;
        if (guardados === cambios) local.borrar();
        estado("Guardado");
      } catch {
        local.poner(R);
        estado("Sin conexión, falta guardar", true);
        reintento = setTimeout(guardar, 8000);
      }
    })();
    await enCurso; enCurso = null;
    return bien && guardados === cambios ? true : bien ? guardar() : false;
  }
  addEventListener("online", guardar);
  document.addEventListener("visibilitychange", () => { if (document.hidden && guardados !== cambios) { local.poner(R); enviar({ keepalive: true }).then((r) => { if (r.ok) local.borrar(); }).catch(() => {}); } });

  /* ---------- Controles ---------- */
  const LARGO = 1500;
  function poner(p, valor) {
    if (valor == null || valor === "" || (Array.isArray(valor) && !valor.length)) delete R[p.id]; else R[p.id] = valor;
    cambio(); rotular();
  }
  const parte = (p, clave, valor) => { const v = { ...(R[p.id] || {}) }; if (valor === "" || valor == null || (Array.isArray(valor) && !valor.length)) delete v[clave]; else v[clave] = valor; poner(p, Object.keys(v).length ? v : null); };

  function escrito({ id, etiqueta, oculta, ayuda, largo, formato, maximo, autocompletar, opciones, valor, alCambiar, descrito }) {
    const datos = { id, value: valor || "", "aria-describedby": [ayuda && `${id}-ayuda`, descrito].filter(Boolean).join(" ") || null, autocomplete: autocompletar || "off", maxlength: maximo || (largo ? LARGO : 200), oninput: (e) => alCambiar(e.currentTarget.value) };
    let c;
    if (opciones) c = h("select", { id, value: valor || "", onchange: (e) => alCambiar(e.currentTarget.value) }, h("option", { value: "" }, "Elige"), opciones.map((o) => h("option", {}, o)));
    else if (largo) c = h("textarea", { rows: 4, ...datos });
    else if (formato === "date" || formato === "time") c = h("input", { type: formato, ...datos, maxlength: null });
    else c = h("input", { type: formato === "email" ? "email" : "text", inputmode: formato === "numero" ? "decimal" : formato === "email" ? "email" : null, autocapitalize: formato === "email" ? "off" : null, ...datos });
    if (opciones) c.value = valor || "";
    return h("div", { class: "campo" }, h("label", { for: id, class: oculta ? "oculto" : null }, etiqueta), ayuda && h("p", { class: "ayuda", id: `${id}-ayuda` }, ayuda), c);
  }
  const mas = (p) => p.mas && escrito({ id: "mas", ...p.mas, valor: R[p.id]?.mas, alCambiar: (v) => parte(p, "mas", v) });
  const lista = (dato) => h("ul", { class: "conocido", id: "conocido" }, dato.map((x) => h("li", {}, x)));

  const dibujar = {
    corto: (p) => escrito({ id: "r", etiqueta: p.pregunta, oculta: true, formato: p.formato, descrito: p.ayuda && "ayuda", valor: R[p.id], alCambiar: (v) => poner(p, v) }),
    texto: (p) => {
      const cuenta = p.maximo && h("p", { class: "contador", id: "contador" });
      const contar = () => { if (cuenta) cuenta.textContent = `Te quedan ${p.maximo - (R[p.id] || "").length} letras`; };
      contar();
      return [p.fotos && h("div", { class: "fotos" }, p.fotos.map(([src, alt]) => h("img", { src, alt, width: 300, height: 300 }))),
        escrito({ id: "r", etiqueta: p.pregunta, oculta: true, largo: true, maximo: p.maximo, descrito: p.ayuda && "ayuda", valor: R[p.id], alCambiar: (v) => { poner(p, v); contar(); } }), cuenta];
    },
    confirma: (p) => {
      const hueco = h("div", {}), si = h("button", { type: "button", class: "boton-claro" }, "Sí, está bien"), no = h("button", { type: "button", class: "boton-claro" }, "Corregir");
      const pinta = (foco) => {
        const ok = R[p.id]?.ok;
        si.setAttribute("aria-pressed", String(ok === true)); no.setAttribute("aria-pressed", String(ok === false));
        hueco.hidden = ok !== false;
        hueco.replaceChildren(ok === false ? escrito({ id: "r", etiqueta: p.corregir, largo: true, valor: R[p.id]?.texto, alCambiar: (v) => parte(p, "texto", v) }) : "");
        if (foco && ok === false) $("textarea", hueco).focus();
      };
      si.addEventListener("click", () => { parte(p, "texto", ""); parte(p, "ok", true); pinta(); if (!p.mas) avanzar(); });
      no.addEventListener("click", () => { parte(p, "ok", false); pinta(true); });
      pinta();
      return [lista(p.dato), h("div", { class: "par-botones", role: "group", "aria-label": "Tu respuesta" }, si, no), hueco, mas(p)];
    },
    una: (p) => [h("div", { class: "opciones", role: "radiogroup", "aria-labelledby": "titulo" }, p.opciones.map((o) => h("label", {}, h("input", { type: "radio", name: "r", value: o, checked: R[p.id]?.op === o, onchange: () => parte(p, "op", o) }), o))), mas(p)],
    varias: (p) => [h("div", { class: "opciones", role: "group", "aria-labelledby": "titulo" }, p.opciones.map((o) => h("label", {}, h("input", { type: "checkbox", value: o, checked: R[p.id]?.ops?.includes(o), onchange: (e) => { const a = R[p.id]?.ops || []; parte(p, "ops", p.opciones.filter((x) => (x === o ? e.currentTarget.checked : a.includes(x)))); } }), o))), mas(p)],
    grupo: (p) => p.campos.map((c) => escrito({ ...c, id: `r-${c.id}`, valor: R[p.id]?.[c.id], alCambiar: (v) => parte(p, c.id, v) })),
    filas: (p) => {
      const caja = h("div", { class: "pregunta" });
      const filas = R[p.id]?.length ? R[p.id].map((f) => ({ ...f })) : [{}];
      const guarda = () => poner(p, filas.filter((f) => Object.values(f).some(Boolean)));
      const pinta = (foco) => {
        caja.replaceChildren(...filas.map((f, i) => h("fieldset", { class: "fila" }, filas.length > 1 && h("legend", {}, `${p.fila} ${i + 1}`),
          h("div", { class: "par" }, p.campos.map((c) => escrito({ ...c, id: `f${i}-${c.id}`, valor: f[c.id], alCambiar: (v) => { if (v) f[c.id] = v; else delete f[c.id]; guarda(); } }))),
          filas.length > 1 && h("button", { type: "button", class: "enlace", onclick: () => { filas.splice(i, 1); guarda(); pinta(Math.max(0, i - 1)); } }, `Quitar ${p.fila.toLowerCase()} ${i + 1}`))),
          h("div", {}, filas.length < 12 && h("button", { type: "button", class: "boton-claro", onclick: () => { const { formato, region, moneda, horas } = filas[filas.length - 1]; filas.push(p.id === "precios" ? JSON.parse(JSON.stringify({ formato, region, moneda, horas })) : {}); guarda(); pinta(filas.length - 1); } }, p.agregar)));
        if (foco != null) $(`#f${foco}-${p.campos[0].id}`, caja)?.focus();
      };
      pinta();
      return caja;
    },
  };

  /* ---------- Pantallas ---------- */
  const actual = () => VD_PREGUNTAS.find((p) => p.id === paso);
  function rotular() { const p = actual(); if (p) sigue.textContent = desdeRevision ? "Volver a la revisión" : contestada(p) ? "Siguiente" : "Saltar"; }
  function pantalla({ avance, pie }, ...hijos) {
    $("#avance").hidden = !avance; $("#pasos").hidden = !pie;
    contenido.replaceChildren(...hijos.flat(Infinity).filter(Boolean));
    contenido.setAttribute("aria-busy", "false");
    const t = $("h1", contenido); t.tabIndex = -1; t.id = "titulo";
    scrollTo({ top: 0, behavior: "instant" });
    if (listo) t.focus({ preventScroll: true });
    listo = true;
  }
  let listo = false;

  function pintar() {
    const todas = aplican(), p = actual();
    if (paso === "inicio") {
      const hechas = todas.filter(contestada).length, sigueEn = todas.find((x) => x.id === R._paso) || todas.find((x) => !contestada(x));
      return pantalla({}, h("h1", {}, "Hola, Vicente"), h("div", { class: "pregunta" },
        hechas ? h("p", {}, `Llevas ${hechas} de ${todas.length}. Sigue donde te quedaste.`) : h("p", {}, "Son unas preguntas para dejar lista tu página y tener a la mano lo que necesitas cuando te contratan. Te toma unos 10 minutos."),
        h("p", {}, "Se guarda solo. Puedes dejarlo a medias y volver con este mismo enlace. Lo que no sepas, sáltalo."),
        h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: () => ir(hechas && sigueEn ? sigueEn.id : hechas ? "revision" : todas[0].id) }, hechas ? "Seguir" : "Empezar"),
          hechas > 0 && h("button", { type: "button", class: "enlace", onclick: () => ir("revision") }, "Ver lo que llevo"))));
    }
    if (paso === "fin") {
      return pantalla({}, h("h1", {}, "Gracias, Vicente. Ya lo recibimos"), h("div", { class: "pregunta" }, h("p", {}, "Si te acuerdas de algo o quieres cambiar una respuesta, entra con este mismo enlace. No olvides mandar las fotos y el video por WhatsApp."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", onclick: () => ir("revision") }, "Ver mis respuestas"))));
    }
    if (paso === "revision") {
      const falla = h("p", { class: "falla", role: "alert", hidden: true }), faltan = todas.filter((x) => !contestada(x)).length;
      $("#donde").textContent = "Revisión"; $("#barra").value = 1;
      const boton = h("button", { type: "button", class: "boton", async onclick() {
        if (boton.getAttribute("aria-busy")) return;
        boton.setAttribute("aria-busy", "true"); falla.hidden = true;
        const antes = terminado; terminado = true; cambios++;
        const bien = await guardar();
        boton.removeAttribute("aria-busy");
        if (bien) return ir("fin");
        terminado = antes; falla.textContent = "No se pudo enviar. Tus respuestas siguen en este teléfono; revisa la conexión e intenta de nuevo."; falla.hidden = false;
      } }, terminado ? "Enviar los cambios" : "Enviar");
      const temas = [...new Set(todas.map((x) => x.tema))];
      return pantalla({ avance: true }, h("h1", {}, "Revisa y envía"), h("p", { class: "nota" }, faltan ? `Dejaste ${faltan} sin contestar. Puedes enviarlo así.` : "Contestaste todo."),
        h("div", { class: "revision" }, temas.map((tema) => [h("h2", {}, tema), todas.filter((x) => x.tema === tema).map((x) => {
          const r = VD_ENPALABRAS(x, R[x.id]);
          return h("div", { class: "con-quitar" }, h("div", {}, h("p", {}, x.pregunta), h("p", { class: r ? null : "sin" }, r || "Sin contestar")), h("button", { type: "button", class: "enlace", "aria-label": `${r ? "Cambiar" : "Contestar"}: ${x.pregunta}`, onclick: () => ir(x.id, true) }, r ? "Cambiar" : "Contestar"));
        })])),
        h("div", { class: "pregunta" }, falla, boton));
    }
    const i = todas.indexOf(p);
    if (i < 0) return ir(todas[0].id);
    $("#donde").textContent = `${p.tema}, ${i + 1} de ${todas.length}`; $("#barra").value = (i + 1) / (todas.length + 1);
    if (R._paso !== p.id) { R._paso = p.id; cambio(); }
    pantalla({ avance: true, pie: true }, h("h1", {}, p.pregunta), p.ayuda && h("p", { class: "nota", id: "ayuda" }, p.ayuda),
      h("form", { id: "pregunta", class: "pregunta", novalidate: true, onsubmit: (e) => { e.preventDefault(); avanzar(); } }, dibujar[p.tipo](p)));
    rotular();
  }
  function ir(destino, revisando = false) {
    paso = destino; desdeRevision = revisando;
    history.pushState({ paso, desdeRevision }, "");
    pintar(); if (guardados !== cambios) guardar();
  }
  function avanzar() {
    if (desdeRevision) return ir("revision");
    const todas = aplican(), i = todas.findIndex((p) => p.id === paso);
    ir(todas[i + 1]?.id || "revision");
  }
  atras.addEventListener("click", () => {
    if (desdeRevision) return ir("revision");
    const todas = aplican(), i = todas.findIndex((p) => p.id === paso);
    ir(todas[i - 1]?.id || "inicio");
  });
  addEventListener("popstate", (e) => { if (!e.state) return; ({ paso, desdeRevision } = e.state); pintar(); });
  addEventListener("hashchange", () => location.reload()); // otro enlace: empieza de nuevo con él

  async function abrir() {
    if (!token) return noSirve();
    try {
      const r = await fetch("/api/cuestionario", { headers: { Authorization: `Bearer ${token}` } });
      if (r.status === 401 || r.status === 404) return noSirve();
      if (!r.ok) throw new Error(String(r.status));
      const datos = await r.json();
      R = datos.respuestas && typeof datos.respuestas === "object" && !Array.isArray(datos.respuestas) ? datos.respuestas : {};
      terminado = !!datos.terminado;
    } catch {
      return pantalla({}, h("h1", {}, "No se pudieron abrir las preguntas"), h("div", { class: "pregunta" }, h("p", {}, "Revisa tu conexión. Lo que ya contestaste está guardado."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: abrir }, "Intentar de nuevo"))));
    }
    const pendiente = local.leer();
    if (pendiente) { R = { ...R, ...pendiente }; cambios++; guardar(); }
    paso = terminado ? "fin" : "inicio";
    history.replaceState({ paso, desdeRevision }, "");
    pintar();
  }
  function noSirve() { pantalla({}, h("h1", {}, "Este enlace no sirve"), h("div", { class: "pregunta" }, h("p", {}, "Puede que esté incompleto o que ya te hayan mandado otro más nuevo. Pide uno a quien te lo pasó."))); }
  abrir();
})();
