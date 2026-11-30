/*
 * Vicente Diablo · propinas
 * Abre el enlace de pago configurado en config.js (pagos.enlaces). Sin enlaces, sin datos del
 * responsable o con pagos.activo en false, los botones quedan deshabilitados y lo dice.
 * El sitio no procesa pagos ni ve datos de tarjeta: el pago ocurre en la página del procesador.
 */
(() => {
  "use strict";
  const { t, config } = window.VD;
  const pagos = config.pagos || {};
  const enlaces = pagos.enlaces || {};
  const minimo = pagos.minimo || 20;
  const maximo = pagos.maximo || 10000;
  const habilitado = window.VD.propinasHabilitadas();

  function abrir(enlace) { location.assign(enlace); }

  document.querySelectorAll(".support-form").forEach((formulario) => {
    const campos = formulario.querySelector("fieldset");
    const nota = formulario.querySelector(".form-note");
    const error = formulario.querySelector(".form-error");
    const enviar = formulario.querySelector(".support-submit");
    const importe = formulario.querySelector('input[type="number"]');

    const avisar = (texto) => { error.textContent = texto; error.hidden = !texto; };
    const pintar = () => {
      nota.textContent = habilitado
        ? t("Un toque abre el pago. Confirma con tu tarjeta o monedero disponible.")
        : t("Las aportaciones aún no están habilitadas.");
    };

    campos.disabled = !habilitado;
    enviar.disabled = !habilitado || !enlaces.libre;
    importe.min = String(minimo);
    importe.max = String(maximo);
    formulario.querySelectorAll(".amount-options button").forEach((boton) => {
      const enlace = enlaces[boton.dataset.importe];
      boton.disabled = !enlace;
      boton.addEventListener("click", () => { if (habilitado && enlace) abrir(enlace); });
    });
    formulario.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!habilitado || !enlaces.libre) return;
      const n = Number(importe.value);
      if (!Number.isFinite(n) || n < minimo || n > maximo) {
        return avisar(t("Elige entre $20 y $10,000 MXN."));
      }
      avisar("");
      nota.textContent = t("Abriendo pago…");
      abrir(enlaces.libre);
    });
    document.addEventListener("vd:idioma", pintar);
    pintar();
  });

  const compartir = document.querySelector("[data-compartir]");
  if (compartir) {
    const aviso = document.querySelector("[data-compartir-estado]");
    compartir.addEventListener("click", async () => {
      const url = new URL("/apoyar", location.origin).href;
      try {
        if (navigator.share) await navigator.share({ title: "Vicente Diablo", url });
        else { await navigator.clipboard.writeText(url); aviso.textContent = t("Enlace copiado"); }
      } catch {
        aviso.textContent = t("No se compartió el enlace. Puedes copiar la dirección del navegador.");
      }
    });
  }
})();
