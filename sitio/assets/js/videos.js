/* Vicente Diablo · los videos se abren en la misma página, en la portada y en /contrataciones/. YouTube solo carga al tocar uno. */
(function () {
  "use strict";
  const VD = window.VD, ventana = document.getElementById("video");
  if (!VD || !ventana?.showModal) return; // sin ventana, el enlace lleva a YouTube
  const { $, $$, t, pintores } = VD, marco = $("#video-marco"), videos = $$("a[data-video]");
  const titulo = (a) => $("span", a).textContent.replace(/\u00a0/g, " ");
  videos.forEach((a) => a.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); dispatchEvent(new Event("vd-video"));
    const f = document.createElement("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${a.dataset.video}?autoplay=1&rel=0&hl=${VD.idioma}`;
    f.title = titulo(a); f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin";
    marco.replaceChildren(f); ventana.setAttribute("aria-label", f.title); ventana.showModal();
  }));
  ventana.addEventListener("close", () => marco.replaceChildren());
  $("#video-cerrar").addEventListener("click", () => ventana.close());
  ventana.addEventListener("click", (e) => { if (e.target === ventana) ventana.close(); });
  pintores.push(() => videos.forEach((a) => { a.setAttribute("role", "button"); a.setAttribute("aria-label", t("musica.ver", { titulo: titulo(a) })); }));
})();
