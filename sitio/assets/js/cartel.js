/* Vicente Diablo · cartel: botón para imprimir. Sin JavaScript no aparece y se imprime desde el navegador. */
const boton = document.querySelector("[data-imprimir]");
boton.hidden = false;
boton.addEventListener("click", () => window.print());
