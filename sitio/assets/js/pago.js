/*
 * Vicente Diablo · regreso del pago
 * El procesador de pagos redirige aquí: /pago?estado=gracias (pago completado) o
 * /pago?estado=cancelado (la persona salió). El sitio no verifica pagos: el comprobante
 * válido es el que envía el procesador por correo.
 */
(() => {
  "use strict";
  const { t } = window.VD;
  const estado = new URLSearchParams(location.search).get("estado");
  const titulo = document.querySelector(".payment-result h1");
  const texto = document.querySelector(".payment-result h1 + p");
  const volver = document.querySelector("[data-volver-apoyo]");
  function pintar() {
    if (estado === "gracias") {
      titulo.textContent = t("Gracias por apoyar la música.");
      texto.textContent = t("Conserva tu comprobante. Si necesitas ayuda, contacta al equipo.");
    } else if (estado === "cancelado") {
      titulo.textContent = t("Saliste del pago.");
      texto.textContent = t("No se realizó ningún cargo. Puedes elegir una aportación cuando quieras.");
    } else {
      titulo.textContent = t("Estamos comprobando el pago.");
      texto.textContent = t("Revisa el comprobante que te envió el procesador de pagos. Si no lo recibiste, contacta al equipo antes de pagar de nuevo.");
    }
    volver.hidden = estado === "gracias";
  }
  document.addEventListener("vd:idioma", pintar);
  pintar();
})();
