/*
 * Vicente Diablo · /contacto/: dudas, aclaraciones, quejas y datos personales. Llegan al panel (POST /api/propuesta).
 * ?motivo=2 deja elegido el motivo y ?c=ID liga el mensaje con su contratación.
 */
(function () {
  "use strict";
  const VD = window.VD, forma = document.getElementById("duda");
  if (!VD || !forma) return;
  const { $, t, pintores, consulta } = VD;
  const CAMPOS = ["mensaje", "nombre", "correo", "telefono"], campo = (n) => $(`#d-${n}`), valor = (n) => campo(n).value.trim();
  const boton = $("#d-enviar"), falla = $("#d-falla"), listo = $("#d-listo");
  const contrato = /^[\w-]{6,40}$/.test(consulta.get("c") || "") ? consulta.get("c") : "";
  let enviando = false, clave = "";

  const mal = {
    mensaje: () => valor("mensaje").length < 2, nombre: () => valor("nombre").length < 2,
    correo: () => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor("correo")),
    telefono: () => { const n = valor("telefono").replace(/\D/g, "").length; return Boolean(valor("telefono")) && (n < 8 || n > 15); },
  };
  function marcar(n, esta) {
    const p = $(`#d-${n}-f`);
    campo(n).setAttribute("aria-invalid", String(esta)); p.hidden = !esta;
    p.textContent = esta ? t(n === "mensaje" ? "duda.falta.mensaje" : `contratar.falta.${n}`) : "";
  }
  const decir = (texto) => { falla.dataset.clave = texto; falla.hidden = !texto; falla.textContent = texto ? t(texto) : ""; };
  function pintar() {
    $("#d-listo-p").textContent = t("duda.listo.p", { correo: valor("correo") }); // la confirmación también cambia de idioma
    boton.textContent = t(enviando ? "contratar.mandando" : "duda.enviar"); boton.setAttribute("aria-busy", String(enviando));
    $("#d-precio").hidden = campo("motivo").selectedIndex !== 0; // quien pregunta antes de contratar casi siempre busca el precio
    $("#d-ligada").hidden = !contrato || campo("motivo").selectedIndex !== 1;
  }
  campo("motivo").selectedIndex = Math.min(5, Math.max(0, (Number(consulta.get("motivo")) || (contrato ? 2 : 1)) - 1));
  // Lo escrito no se pierde al recargar. Vive en esta pestaña y se borra al mandarlo o al cerrarla. El motivo del enlace por el que se llega manda.
  const LLAVE = "vd-duda", enlace = `${consulta.get("motivo") || ""}|${contrato}`;
  const guardar = () => { try { sessionStorage.setItem(LLAVE, JSON.stringify({ clave, enlace, motivo: campo("motivo").selectedIndex, ...Object.fromEntries(CAMPOS.map((n) => [n, campo(n).value])) })); } catch { /* sin almacenamiento */ } };
  const olvidar = () => { try { sessionStorage.removeItem(LLAVE); } catch { /* sin almacenamiento */ } };
  try {
    const g = JSON.parse(sessionStorage.getItem(LLAVE) || "null");
    if (g) { clave = g.clave || ""; CAMPOS.forEach((n) => { if (typeof g[n] === "string") campo(n).value = g[n]; }); if (campo("motivo").options[g.motivo] && (enlace === "|" || enlace === g.enlace)) campo("motivo").selectedIndex = g.motivo; }
  } catch { /* nada guardado */ }
  ["input", "change"].forEach((e) => forma.addEventListener(e, guardar));
  campo("motivo").addEventListener("change", pintar);
  CAMPOS.forEach((n) => campo(n).addEventListener("input", () => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, mal[n]()); }));

  forma.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (enviando) return;
    decir("");
    const faltan = CAMPOS.filter((n) => mal[n]());
    CAMPOS.forEach((n) => marcar(n, faltan.includes(n)));
    if (faltan.length) { campo(faltan[0]).focus(); return; }
    enviando = true; pintar();
    clave = clave || Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    guardar();
    try {
      await VD.enviar("/api/propuesta", {
        para: "duda", nombre: valor("nombre"), correo: valor("correo"), telefono: valor("telefono"),
        datos: { motivo: campo("motivo").value, ...(contrato && { contrato }), mas: valor("mensaje") },
        idioma: VD.idioma, sitio: $("#d-sitio").value, clave,
      });
      enviando = false; clave = ""; olvidar(); pintar();
      forma.hidden = true; $(".duda > .entrada").hidden = true; listo.hidden = false; $("h2", listo).focus({ preventScroll: true }); scrollTo({ top: 0, behavior: "instant" });
    } catch (error) {
      enviando = false; pintar();
      const campos = (error.cuerpo?.campos || []).map((n) => (n === "mas" ? "mensaje" : n)).filter((n) => mal[n]);
      if (error.codigo === "datos" && campos.length) { campos.forEach((n) => marcar(n, true)); campo(campos[0]).focus(); return; }
      decir({ ritmo: "contratar.error.ritmo", lleno: "contratar.error.buzon" }[error.codigo] || "contratar.error.pide"); falla.scrollIntoView({ block: "center" });
    }
  });
  pintores.push(() => {
    pintar();
    if (!falla.hidden) decir(falla.dataset.clave);
    CAMPOS.forEach((n) => { if (campo(n).getAttribute("aria-invalid") === "true") marcar(n, true); });
  });
})();
