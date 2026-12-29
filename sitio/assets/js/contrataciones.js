/*
 * Vicente Diablo · /contrataciones/: la propuesta de un festival, casino, bar, marca o disquera, y lo que hace falta para anunciarlo.
 * La propuesta se guarda en el panel (POST /api/propuesta). Las opciones viajan en español porque quien las lee es Vicente.
 */
(function () {
  "use strict";
  const VD = window.VD, forma = document.getElementById("propuesta-forma");
  if (!VD || !forma) return;
  const { $, $$, t, estado, enPalabras, pintores } = VD;
  const campo = (n) => document.getElementById(`p-${n}`);
  const boton = $("#p-enviar"), falla = $("#p-falla"), listo = $("#p-listo");
  const DATOS = ["formato", "duracion", "aforo", "sonido", "espacio", "hospedaje", "trato", "interes", "cancion", "uso", "presupuesto"];
  let enviando = false, clave = "", mandada = null;

  const para = () => $("input[name=para]:checked", forma).value;
  const elegir = (valor) => { const r = $$("input[name=para]", forma).find((x) => x.value === valor); if (r) r.checked = true; return Boolean(r); };
  const sirve = (n) => { const c = campo(n).closest("[data-para]"); return !c || c.dataset.para.split(" ").includes(para()); };
  const valor = (n) => (sirve(n) ? campo(n).value.trim() : "");

  /* ---------- Lo que se pide cambia con quien escribe ---------- */
  function pintar() {
    const p = para(), disquera = p === "disquera", marca = p === "marca";
    $$("[data-para]", forma).forEach((e) => { e.hidden = !e.dataset.para.split(" ").includes(p); });
    $("#p-ayuda").textContent = t(`prop.ayuda.${p}`);
    const rotulo = (n, texto) => { $(`label[for=p-${n}]`, forma).textContent = t(texto); };
    rotulo("empresa", `prop.empresa.${p}`);
    rotulo("cuando", disquera ? "prop.cuando.disquera" : "prop.cuando");
    rotulo("aforo", marca ? "prop.aforo.marca" : "prop.aforo");
    rotulo("uso", marca ? "prop.uso.marca" : "prop.uso");
    $("#p-cuando-a").textContent = t(`prop.cuando.ej.${p}`);
    $("#p-uso-a").textContent = t(marca ? "prop.uso.marca.ej" : "prop.uso.ej");
    campo("cuando").setAttribute("aria-required", String(!disquera));
    boton.textContent = t(enviando ? "prop.enviando" : "prop.enviar"); boton.setAttribute("aria-busy", String(enviando));
    if (mandada) $("#p-avisar").href = porWhatsApp("prop.wa.aviso");
  }

  /* ---------- Errores ---------- */
  const mal = {
    empresa: () => valor("empresa").length < 2,
    ciudad: () => valor("ciudad").length < 2, cuando: () => valor("cuando").length < 2,
    interes: () => !valor("interes"), nombre: () => valor("nombre").length < 2,
    correo: () => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor("correo")),
    telefono: () => { const n = valor("telefono").replace(/\D/g, "").length; return Boolean(valor("telefono")) && (n < 8 || n > 15); },
  };
  const revisar = () => (para() === "disquera" ? ["interes", "empresa", "nombre", "correo", "telefono"] : ["empresa", "ciudad", "cuando", "nombre", "correo", "telefono"]);
  function marcar(n, esta) {
    const p = $(`#p-${n}-f`);
    campo(n).setAttribute("aria-invalid", String(esta)); p.hidden = !esta;
    p.textContent = esta ? t(/^(nombre|correo|telefono)$/.test(n) ? `contratar.falta.${n}` : `prop.falta.${n}`) : "";
  }
  /** «Ana López, gerente» se presenta como Ana López. */
  const sinPuesto = () => valor("nombre").split(/[,(]/)[0].trim();
  function porWhatsApp(texto) {
    const dia = valor("cuando").replace(/[.\s]+$/, "");
    const v = mandada || { nombre: sinPuesto(), empresa: valor("empresa"), ciudad: valor("ciudad"), cuando: dia.charAt(0).toUpperCase() + dia.slice(1) };
    return VD.wa(t(texto || (para() === "disquera" ? "prop.wa.disquera" : "prop.wa.lugar"), v));
  }
  function decir(texto) {
    falla.dataset.clave = texto; falla.hidden = !texto; falla.textContent = texto ? t(texto) : "";
    if (texto) falla.append(" ", Object.assign(document.createElement("a"), { textContent: t("prop.error.wa"), href: porWhatsApp(), target: "_blank", rel: "noopener" }));
  }
  Object.keys(mal).forEach((n) => campo(n).addEventListener("input", () => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, mal[n]()); }));
  forma.addEventListener("change", (e) => {
    if (e.target.name !== "para") return;
    Object.keys(mal).forEach((n) => marcar(n, false)); decir(""); pintar();
  });

  /* ---------- Mandar ---------- */
  /** Una clave por propuesta: si la respuesta no llega y se manda otra vez, no se guarda dos veces. */
  const nuevaClave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  forma.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (enviando) return;
    decir("");
    const faltan = revisar().filter((n) => mal[n]());
    revisar().forEach((n) => marcar(n, faltan.includes(n)));
    if (faltan.length) { campo(faltan[0]).focus(); return; }
    enviando = true; clave = clave || nuevaClave(); pintar();
    try {
      await VD.enviar("/api/propuesta", {
        para: para(), empresa: valor("empresa"), ciudad: valor("ciudad"), cuando: valor("cuando"), nombre: valor("nombre"), correo: valor("correo"), telefono: valor("telefono"),
        datos: { ...Object.fromEntries(DATOS.map((n) => [n, valor(n)]).filter(([, v]) => v)), factura: sirve("factura") && campo("factura").checked, mas: valor("mas") },
        idioma: VD.idioma, sitio: $("#p-sitio").value, clave,
      });
      mandada = { nombre: sinPuesto(), empresa: valor("empresa") };
      enviando = false; clave = ""; pintar();
      forma.hidden = true; listo.hidden = false; $("h3", listo).focus({ preventScroll: true }); listo.scrollIntoView({ block: "center" });
    } catch (error) {
      enviando = false; pintar();
      const campos = (error.cuerpo?.campos || []).filter((n) => mal[n]);
      if (error.codigo === "datos" && campos.length) { campos.forEach((n) => marcar(n, true)); campo(campos[0]).focus(); return; }
      decir(error.codigo === "ritmo" ? "prop.error.ritmo" : "prop.error"); falla.scrollIntoView({ block: "center" });
    }
  });
  const otra = () => {
    mandada = null; listo.hidden = true; forma.hidden = false;
    // Quien escribe es la misma persona: se quedan su nombre y sus datos de contacto.
    ["empresa", "ciudad", "cuando", "mas", ...DATOS].forEach((n) => { campo(n).value = ""; });
    campo("factura").checked = false;
  };
  $("#p-otra").addEventListener("click", () => { otra(); campo("empresa").focus(); });
  // Los demás botones que llevan al formulario también lo vuelven a abrir.
  $$("a[href='#propuesta']").forEach((a) => a.addEventListener("click", () => { if (!listo.hidden) otra(); }));

  /* ---------- Enlaces de la página ---------- */
  elegir(VD.consulta.get("para"));
  $$("[data-elige]").forEach((a) => a.addEventListener("click", () => { if (elegir(a.dataset.elige)) { decir(""); pintar(); } }));
  $$("[data-copiar]").forEach((b) => b.addEventListener("click", async () => {
    const p = document.getElementById(b.dataset.copiar);
    let bien = true;
    try { await navigator.clipboard.writeText(p.textContent); } catch {
      getSelection().selectAllChildren(p); bien = document.execCommand("copy"); // navegadores sin permiso para copiar
      if (bien) getSelection().removeAllRanges(); // si tampoco se puede, queda seleccionado para copiarlo a mano
    }
    if (bien) { b.textContent = t("neg.copiado"); setTimeout(() => { b.textContent = t("neg.copiar"); }, 2000); }
  }));

  /* ---------- Las fechas que se cargan en el panel se suman a la lista sin repetir las que ya están ---------- */
  const lista = $("#donde-lista"), escritas = $$("[data-fecha]", lista).map((e) => e.dataset.fecha);
  function pintarFechas() {
    $$(".del-panel", lista).forEach((e) => e.remove());
    lista.prepend(...estado.conciertos.filter((c) => !escritas.includes(c.fecha)).map((c) => {
      const li = document.createElement("li"), a = document.createElement(/^https:\/\//.test(c.enlace || "") ? "a" : "div"), b = document.createElement("b"), s = document.createElement("span");
      li.className = "del-panel"; b.textContent = `${c.lugar}, ${c.ciudad}`; s.textContent = enPalabras(c.fecha, { day: "numeric", month: "long", year: "numeric" });
      if (a.tagName === "A") { a.href = c.enlace; a.target = "_blank"; a.rel = "noopener"; }
      a.append(b, s); li.append(a); return li;
    }));
  }

  pintores.push(() => {
    pintar(); pintarFechas();
    $("#fotos-pedir").href = VD.wa(t("neg.mensaje"));
    if (!falla.hidden) decir(falla.dataset.clave);
    Object.keys(mal).forEach((n) => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, true); });
  });
})();
