/*
 * Vicente Diablo · cuestionario (/cuestionario/#token). Una pregunta por pantalla; las preguntas están en preguntas.js.
 * Guarda solo después de cada cambio y manda nada más las preguntas que cambiaron aquí, para no borrar lo que se
 * contestó en otra ventana. Si se va la conexión, lo escrito se queda en este teléfono hasta que se pueda guardar.
 * El token se queda en la dirección a propósito: con el mismo enlace se vuelve y se sigue.
 */
(() => {
  "use strict";
  const $ = (s, en = document) => en.querySelector(s);
  const contenido = $("#contenido"), sigue = $("#sigue"), atras = $("#atras");
  const PENDIENTE = "vd-cuestionario-cambios";
  const token = location.hash.slice(1);
  let R = {}, terminado = false; // respuestas y si ya las envió
  let servidor = {};             // lo último que se sabe que tiene el servidor
  let pendientes = {};           // pregunta → { valor (null si se borró), antes: [lo que tenía o pudo quedar en el servidor] }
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
  /* Respaldo en este teléfono. Otra ventana puede tener ahí lo suyo, así que cada quien toca solo sus preguntas. */
  const local = {
    leer() { try { return JSON.parse(localStorage.getItem(PENDIENTE)) || {}; } catch { return {}; } },
    poner(v) { try { if (Object.keys(v).length) localStorage.setItem(PENDIENTE, JSON.stringify(v)); else localStorage.removeItem(PENDIENTE); } catch { /* sin almacenamiento: queda en memoria */ } },
    respaldar() { this.poner({ ...this.leer(), ...pendientes }); },
    quitar(ids) { const v = this.leer(); for (const id of ids) delete v[id]; this.poner(v); },
  };
  /* Compara respuestas sin importar el orden de sus campos. */
  const enOrden = (v) => (Array.isArray(v) ? v.map(enOrden) : v && typeof v === "object" ? Object.keys(v).sort().map((k) => [k, enOrden(v[k])]) : v ?? null);
  const igual = (a, b) => JSON.stringify(enOrden(a)) === JSON.stringify(enOrden(b));
  const contestada = (p) => !!VD_ENPALABRAS(p, R[p.id], R);

  /* ---------- Guardado ---------- */
  let enCurso = null, espera, reintento;
  let dudoso = false; // falló un envío: antes del siguiente se vuelve a leer lo que tiene el servidor
  const hayPendientes = () => Object.keys(pendientes).length > 0;
  const estado = (texto, mal) => { const g = $("#guardado"); if (g.textContent !== texto) g.textContent = texto; g.classList.toggle("mal", !!mal); };
  const sinAcceso = (r) => r.status === 401 || r.status === 404;
  /* Trae lo guardado; devuelve false si el enlace ya no sirve. */
  async function leerServidor() {
    const r = await fetch("/api/cuestionario", { headers: { Authorization: `Bearer ${token}` } });
    if (sinAcceso(r)) return false;
    if (!r.ok) throw new Error(String(r.status));
    const { respuestas, terminado: ya } = await r.json();
    servidor = respuestas && typeof respuestas === "object" && !Array.isArray(respuestas) ? respuestas : {};
    terminado ||= !!ya;
    return true;
  }
  /* Lo que faltó guardar vale solo si nadie cambió esa pregunta desde otro lado. La que está a la vista sí se conserva. */
  function conciliar(lista, aLaVista) {
    R = { ...servidor }; pendientes = {};
    for (const [id, p] of Object.entries(lista)) {
      const cambiada = !p.antes?.some((v) => igual(servidor[id], v));
      if (igual(servidor[id], p.valor) || (cambiada && id !== aLaVista)) { local.quitar([id]); continue; }
      pendientes[id] = p;
      if (p.valor == null) delete R[id]; else R[id] = p.valor;
    }
  }
  function enviar(lista, { fin, ...mas } = {}) {
    const cambios = {};
    for (const [id, p] of Object.entries(lista)) {
      cambios[id] = p.valor;
      p.antes = [p.antes[0], ...p.antes.slice(1).slice(-2), p.valor]; // aunque no llegue la respuesta, pudo guardarse
    }
    return fetch("/api/cuestionario", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ cambios, ...(fin && { terminado: true }) }), ...mas });
  }
  function cambio(id) {
    if (!pendientes[id] && igual(R[id] ?? null, servidor[id] ?? null)) return; // eligió otra vez lo mismo
    pendientes[id] = { valor: R[id] ?? null, antes: pendientes[id]?.antes || [servidor[id] ?? null] };
    clearTimeout(espera); espera = setTimeout(guardar, 900);
  }
  /* Devuelve true si todo lo escrito quedó en el servidor. Con «fin» además avisa que ya terminó. */
  async function guardar({ fin } = {}) {
    clearTimeout(espera); clearTimeout(reintento);
    while (enCurso) await enCurso;
    if (!hayPendientes() && !fin) return true;
    enCurso = mandar(fin);
    const bien = await enCurso;
    enCurso = null;
    return bien && hayPendientes() ? guardar() : bien;
  }
  async function mandar(fin) {
    const noSirvio = () => { local.respaldar(); estado("Este enlace ya no sirve. Pide otro.", true); return false; };
    let lista;
    try {
      if (dudoso) { if (!await leerServidor()) return noSirvio(); conciliar(pendientes, paso); }
      lista = { ...pendientes };
      const r = await enviar(lista, { fin });
      if (sinAcceso(r)) return noSirvio();
      if (r.status === 413) { local.respaldar(); estado("Escribiste más de lo que cabe. Acorta la última respuesta.", true); return false; }
      if (!r.ok) throw new Error(String(r.status));
    } catch {
      dudoso = true; local.respaldar();
      estado("Sin conexión, falta guardar", true);
      reintento = setTimeout(guardar, 8000);
      return false;
    }
    dudoso = false;
    for (const [id, p] of Object.entries(lista)) {
      servidor[id] = p.valor;
      // Si se siguió escribiendo mientras se guardaba, esa pregunta queda pendiente.
      if (pendientes[id] === p) delete pendientes[id]; else pendientes[id].antes = [p.valor];
    }
    local.quitar(Object.keys(lista)); if (hayPendientes()) local.respaldar();
    estado("Guardado");
    return true;
  }
  addEventListener("online", () => guardar());
  /* Al esconderse la página puede cerrarse: se manda sin esperar respuesta y se respalda. */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden || !hayPendientes()) return;
    if (!dudoso) enviar(pendientes, { keepalive: true }).catch(() => {});
    local.respaldar();
  });

  /* ---------- Controles ---------- */
  const LARGO = 1500;
  function poner(p, valor) {
    if (valor == null || valor === "" || (Array.isArray(valor) && !valor.length)) delete R[p.id]; else R[p.id] = valor;
    cambio(p.id); rotular();
  }
  const parte = (p, clave, valor) => { const v = { ...(R[p.id] || {}) }; if (valor === "" || valor == null || (Array.isArray(valor) && !valor.length)) delete v[clave]; else v[clave] = valor; poner(p, Object.keys(v).length ? v : null); };

  function escrito({ id, etiqueta, oculta, ayuda, largo, formato, autocompletar, valor, alCambiar, descrito }) {
    const datos = { id, value: valor || "", "aria-describedby": [ayuda && `${id}-ayuda`, descrito].filter(Boolean).join(" ") || null, autocomplete: autocompletar || "off", maxlength: largo ? LARGO : 200, oninput: (e) => alCambiar(e.currentTarget.value) };
    const c = largo ? h("textarea", { rows: 4, ...datos })
      : h("input", { type: formato === "email" ? "email" : "text", inputmode: formato === "numero" ? "decimal" : formato === "email" ? "email" : null, autocapitalize: formato === "email" ? "off" : null, ...datos });
    return h("div", { class: "campo" }, h("label", { for: id, class: oculta ? "oculto" : null }, etiqueta), ayuda && h("p", { class: "ayuda", id: `${id}-ayuda` }, ayuda), c);
  }
  const mas = (p) => p.mas && escrito({ id: "mas", ...p.mas, valor: R[p.id]?.mas, alCambiar: (v) => parte(p, "mas", v) });

  const dibujar = {
    texto: (p) => [p.fotos && h("div", { class: "fotos" }, p.fotos.map(([src, alt]) => h("img", { src, alt, width: 300, height: 300 }))),
      escrito({ id: "r", etiqueta: p.pregunta, oculta: true, largo: true, descrito: p.ayuda && "ayuda", valor: R[p.id], alCambiar: (v) => poner(p, v) })],
    confirma: (p) => {
      const [bien, mal] = p.botones || ["Sí, está bien", "Corregir"];
      const hueco = h("div", {}), si = h("button", { type: "button", class: "boton" }, bien), no = h("button", { type: "button", class: "boton-claro" }, mal);
      const pinta = (foco) => {
        const ok = R[p.id]?.ok;
        si.setAttribute("aria-pressed", String(ok === true)); no.setAttribute("aria-pressed", String(ok === false));
        hueco.hidden = ok !== false;
        hueco.replaceChildren(ok === false ? escrito({ id: "r", etiqueta: p.corregir, largo: true, valor: R[p.id]?.texto, alCambiar: (v) => parte(p, "texto", v) }) : "");
        if (foco && ok === false) $("textarea", hueco).focus();
      };
      si.addEventListener("click", () => { poner(p, { ok: true, dato: p.dato }); pinta(); avanzar(); });
      no.addEventListener("click", () => { poner(p, { ...R[p.id], ok: false, dato: p.dato }); pinta(true); });
      pinta();
      return [h("ul", { class: "conocido" }, p.dato.map((x) => h("li", {}, x))), p.enlace && h("p", {}, h("a", { href: p.enlace[0], target: "_blank", rel: "noopener" }, p.enlace[1])),
        h("div", { class: "par-botones", role: "group", "aria-label": "Tu respuesta" }, si, no), hueco];
    },
    una: (p) => h("div", { class: "opciones", role: "radiogroup", "aria-labelledby": "titulo" }, p.opciones.map((o) => h("label", {}, h("input", { type: "radio", name: "r", value: o, checked: R[p.id]?.op === o, onchange: () => parte(p, "op", o) }), o))),
    varias: (p) => h("div", { class: "opciones", role: "group", "aria-labelledby": "titulo" }, p.opciones.map((o) => h("label", {}, h("input", { type: "checkbox", value: o, checked: R[p.id]?.ops?.includes(o), onchange: (e) => { const a = R[p.id]?.ops || []; parte(p, "ops", p.opciones.filter((x) => (x === o ? e.currentTarget.checked : a.includes(x)))); } }), o))),
    grupo: (p) => p.campos.filter((c) => !c.si || c.si(R)).map((c) => escrito({ ...c, id: `r-${c.id}`, valor: R[p.id]?.[c.id], alCambiar: (v) => parte(p, c.id, v) })),
  };

  /* ---------- Pantallas ---------- */
  const actual = () => VD_PREGUNTAS.find((p) => p.id === paso);
  function rotular() {
    const p = actual();
    if (!p) return;
    sigue.textContent = desdeRevision ? "Volver a la revisión" : contestada(p) ? "Siguiente" : "Saltar";
    sigue.className = desdeRevision || contestada(p) ? "boton" : "boton-claro"; // saltar nunca llama más que contestar
    if (p.mas?.si) $("#mas").closest(".campo").hidden = !p.mas.si(R[p.id]);
  }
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
    const todas = VD_PREGUNTAS, p = actual();
    if (paso === "inicio") {
      const hechas = todas.filter(contestada).length, sigueEn = todas.find((x) => x.id === R._paso) || todas.find((x) => !contestada(x));
      return pantalla({}, h("h1", {}, "Hola, Vicente"), h("div", { class: "pregunta" },
        hechas ? h("p", {}, `Llevas ${hechas} de ${todas.length}. Sigue donde te quedaste.`) : h("p", {}, `Son ${todas.length} preguntas para completar tu página. Varias se contestan con un toque.`),
        h("p", {}, "Se guarda solo: puedes dejarlo a medias y volver con este mismo enlace. Lo que no sepas, sáltalo."),
        h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: () => ir(hechas && sigueEn ? sigueEn.id : hechas ? "revision" : todas[0].id) }, hechas ? "Seguir" : "Empezar"),
          hechas > 0 && h("button", { type: "button", class: "enlace", onclick: () => ir("revision") }, "Ver lo que llevo"))));
    }
    if (paso === "fin") {
      return pantalla({}, h("h1", {}, "Gracias, Vicente. Ya lo recibimos"), h("div", { class: "pregunta" },
        h("p", {}, "Si tienes fotos recientes o un video en vivo que te guste, mándaselos a Emi por WhatsApp."),
        h("p", {}, "Y si cierras una fecha por tu lado o alguien te cancela, avísale el mismo día para que tu calendario esté al corriente."),
        h("div", { class: "acciones" }, h("button", { type: "button", class: "boton-claro", onclick: () => ir("revision") }, "Ver o cambiar mis respuestas"))));
    }
    if (paso === "revision") {
      const falla = h("p", { class: "falla", role: "alert", hidden: true }), faltan = todas.filter((x) => !contestada(x)).length;
      $("#donde").textContent = "Revisión"; $("#barra").value = 1;
      const boton = h("button", { type: "button", class: "boton", async onclick() {
        if (boton.getAttribute("aria-busy")) return;
        boton.setAttribute("aria-busy", "true"); falla.hidden = true;
        const bien = await guardar({ fin: true });
        boton.removeAttribute("aria-busy");
        if (bien) { terminado = true; return ir("fin"); }
        falla.textContent = "No se pudo enviar. Tus respuestas siguen en este teléfono; revisa la conexión e intenta de nuevo."; falla.hidden = false;
      } }, terminado ? "Enviar los cambios" : "Enviar");
      return pantalla({ avance: true }, h("h1", {}, "Revisa y envía"), h("p", { class: "nota" }, faltan ? `Dejaste ${faltan} sin contestar. Puedes enviarlo así.` : "Contestaste todo."),
        h("div", { class: "revision" }, todas.map((x) => {
          const r = VD_ENPALABRAS(x, R[x.id], R);
          return h("div", { class: "con-quitar" }, h("div", {}, h("p", {}, x.pregunta), h("p", { class: r ? null : "sin" }, r || "Sin contestar")), h("button", { type: "button", class: "enlace", "aria-label": `${r ? "Cambiar" : "Contestar"}: ${x.pregunta}`, onclick: () => ir(x.id, true) }, r ? "Cambiar" : "Contestar"));
        })),
        h("div", { class: "pregunta" }, falla, boton));
    }
    const i = todas.indexOf(p);
    if (i < 0) return ir(todas[0].id);
    $("#donde").textContent = `${i + 1} de ${todas.length}`; $("#barra").value = (i + 1) / (todas.length + 1);
    if (R._paso !== p.id) { R._paso = p.id; cambio("_paso"); }
    pantalla({ avance: true, pie: true }, h("h1", {}, p.pregunta), p.ayuda && h("p", { class: "nota", id: "ayuda" }, p.ayuda),
      h("form", { id: "pregunta", class: "pregunta", novalidate: true, onsubmit: (e) => { e.preventDefault(); if (correoBien()) avanzar(); } }, dibujar[p.tipo](p), mas(p)));
    rotular();
  }
  /* Un correo sin forma de correo se avisa una vez; si lo deja igual, avanza. */
  let correoAvisado = "";
  function correoBien() {
    const c = $("input[type=email]", contenido), v = c?.value.trim();
    if (!v || v === correoAvisado || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return true;
    correoAvisado = v;
    $("#correo-falla")?.remove();
    c.setAttribute("aria-invalid", "true"); c.after(h("p", { class: "falla", id: "correo-falla", role: "alert" }, "Ese correo no está completo."));
    c.addEventListener("input", () => { c.removeAttribute("aria-invalid"); $("#correo-falla")?.remove(); }, { once: true });
    c.focus();
    return false;
  }
  function ir(destino, revisando = false) {
    paso = destino; desdeRevision = revisando;
    history.pushState({ paso, desdeRevision }, "");
    pintar(); guardar();
  }
  function avanzar() {
    if (desdeRevision) return ir("revision");
    ir(VD_PREGUNTAS[VD_PREGUNTAS.indexOf(actual()) + 1]?.id || "revision");
  }
  atras.addEventListener("click", () => {
    if (desdeRevision) return ir("revision");
    ir(VD_PREGUNTAS[VD_PREGUNTAS.indexOf(actual()) - 1]?.id || "inicio");
  });
  addEventListener("popstate", (e) => { if (!e.state) return; ({ paso, desdeRevision } = e.state); pintar(); });
  addEventListener("hashchange", () => location.reload()); // otro enlace: empieza de nuevo con él

  async function abrir() {
    if (!token) return noSirve();
    try {
      if (!await leerServidor()) return noSirve();
    } catch {
      return pantalla({}, h("h1", {}, "No se pudieron abrir las preguntas"), h("div", { class: "pregunta" }, h("p", {}, "Revisa tu conexión. Lo que ya contestaste está guardado."), h("div", { class: "acciones" }, h("button", { type: "button", class: "boton", onclick: abrir }, "Intentar de nuevo"))));
    }
    conciliar(local.leer());
    guardar();
    paso = terminado ? "fin" : "inicio";
    history.replaceState({ paso, desdeRevision }, "");
    pintar();
  }
  function noSirve() { pantalla({}, h("h1", {}, "Este enlace no sirve"), h("div", { class: "pregunta" }, h("p", {}, "Puede que esté incompleto o que ya te hayan mandado otro más nuevo. Pide uno a quien te lo pasó."))); }
  abrir();
})();
