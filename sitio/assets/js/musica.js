/*
 * Vicente Diablo · discos con avance de 30 segundos.
 * El sonido viene de Apple y solo se pide cuando la persona lo pulsa.
 */
(function () {
  "use strict";
  const VD = window.VD, D = window.VD_DATOS, lista = document.getElementById("discos");
  if (!VD || !lista) return;
  const { $, t, pintores } = VD, NS = "http://www.w3.org/2000/svg";
  const crear = (etiqueta, clase, ...hijos) => { const e = document.createElement(etiqueta); if (clase) e.className = clase; e.append(...hijos); return e; };
  const icono = (d) => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s; };
  const TOCAR = "M7 4v16l13-8z", PAUSA = "M6 4h4v16H6zM14 4h4v16h-4z";
  const enlace = (texto, href) => Object.assign(crear("a"), { textContent: texto, href, target: "_blank", rel: "noopener" });

  /* ---------- Discos ---------- */
  const audio = new Audio(), falla = $("#musica-falla");
  audio.preload = "none";
  let actual = -1, conFalla = false;
  const discos = D.canciones.map((c, i) => {
    const img = Object.assign(crear("img"), { src: c.imagen, width: 640, height: 640, alt: "", loading: i < 3 ? "eager" : "lazy" });
    const cara = crear("span", "tocar", icono(TOCAR)), boton = crear("button", "disco-boton", crear("span", "vinilo"), img, cara);
    cara.insertAdjacentHTML("beforeend", '<svg class="aro" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.915"/></svg>');
    boton.type = "button";
    const anio = crear("p"), completa = crear("p", "completa"), ficha = crear("li", "disco", boton, Object.assign(crear("h3"), { textContent: c.titulo }), anio, completa);
    boton.addEventListener("click", () => (i === actual && !audio.paused ? audio.pause() : tocar(i)));
    lista.append(ficha);
    return { c, ficha, boton, cara, anio, completa };
  });
  const suena = (i) => i === actual && !audio.paused;
  function pintarDiscos() {
    discos.forEach(({ c, ficha, boton, cara, anio, completa }, i) => {
      anio.textContent = c.con ? t("musica.con", { anio: c.anio, con: new Intl.ListFormat(VD.local).format(c.con) }) : c.anio;
      const si = suena(i);
      ficha.classList.toggle("suena", si);
      ficha.classList.toggle("espera", i === actual && !si);
      boton.setAttribute("aria-label", t(si ? "musica.pausar" : "musica.escuchar", { titulo: c.titulo }));
      cara.firstChild.firstChild.setAttribute("d", si ? PAUSA : TOCAR);
      completa.replaceChildren(...(i === actual ? c.spotify ? [enlace(t("musica.completa", { donde: "Spotify" }), c.spotify), enlace("Apple Music", c.apple)] : [enlace(t("musica.completa", { donde: "Apple Music" }), c.apple)] : []));
    });
    falla.replaceChildren(...(conFalla ? [t("musica.error", { donde: "" }).replace(/[\s.]+$/, "") + " ", discos[actual].c.spotify ? enlace("Spotify", discos[actual].c.spotify) : enlace("Apple Music", discos[actual].c.apple)] : []));
    falla.hidden = !conFalla;
  }
  function tocar(i) {
    conFalla = false;
    if (i !== actual || audio.error) { discos[actual]?.cara.style.setProperty("--avance", 0); actual = i; audio.src = D.canciones[i].muestra; }
    audio.play().catch((e) => { if (e.name !== "AbortError") { audio.pause(); conFalla = true; pintarDiscos(); } });
    pintarDiscos();
    // Que el vinilo tenga a dónde salir: el disco que suena pasa al principio si no cabe entero.
    const r = discos[i].ficha.getBoundingClientRect(), borde = parseFloat(getComputedStyle(lista).paddingLeft);
    if (r.left < borde - 4 || r.left + r.width * 1.55 > innerWidth) lista.scrollBy({ left: r.left - borde, behavior: suave() });
  }
  ["play", "pause"].forEach((e) => audio.addEventListener(e, pintarDiscos));
  audio.addEventListener("timeupdate", () => discos[actual]?.cara.style.setProperty("--avance", audio.duration ? audio.currentTime / audio.duration : 0));
  audio.addEventListener("ended", () => { discos[actual].cara.style.setProperty("--avance", 0); audio.currentTime = 0; pintarDiscos(); });
  pintores.push(pintarDiscos);

  const antes = $("#discos-antes"), despues = $("#discos-despues");
  const paso = () => discos[0].ficha.getBoundingClientRect().width * 2;
  const orillas = () => { antes.setAttribute("aria-disabled", String(lista.scrollLeft < 8)); despues.setAttribute("aria-disabled", String(lista.scrollLeft > lista.scrollWidth - lista.clientWidth - 8)); };
  const suave = () => (VD.quieto.matches ? "auto" : "smooth");
  antes.addEventListener("click", () => lista.scrollBy({ left: -paso(), behavior: suave() }));
  despues.addEventListener("click", () => lista.scrollBy({ left: paso(), behavior: suave() }));
  lista.addEventListener("scroll", orillas, { passive: true }); new ResizeObserver(orillas).observe(lista);

  // Al abrir un video se calla el disco (videos.js avisa).
  addEventListener("vd-video", () => audio.pause());
})();
