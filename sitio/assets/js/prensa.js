/* Vicente Diablo · prensa: copiar la biografía y pedir fotos con el mensaje ya escrito. */
(function () {
  "use strict";
  const VD = window.VD;
  if (!VD || !document.querySelector("[data-prensa]")) return;
  const { $, $$, t, pintores } = VD;
  $$("[data-copiar]").forEach((b) => b.addEventListener("click", async () => {
    const p = document.getElementById(b.dataset.copiar);
    try { await navigator.clipboard.writeText(p.textContent); b.textContent = t("prensa.copiado"); setTimeout(() => { b.textContent = t("prensa.copiar"); }, 2000); }
    catch { getSelection().selectAllChildren(p); } // sin permiso para copiar: queda seleccionado
  }));
  pintores.push(() => { $("#prensa-fotos").href = VD.wa(t("prensa.mensaje")); });
})();
