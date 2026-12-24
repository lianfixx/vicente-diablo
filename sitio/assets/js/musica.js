/*
 * Vicente Diablo · discos con avance de 30 segundos, videos en vivo y próximas fechas.
 * El sonido viene de Apple y el video de YouTube, y solo se piden cuando la persona los pulsa.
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
    const completa = crear("p", "completa"), ficha = crear("li", "disco", boton, Object.assign(crear("h3"), { textContent: c.titulo }), Object.assign(crear("p"), { textContent: c.anio }), completa);
    boton.addEventListener("click", () => (i === actual && !audio.paused ? audio.pause() : tocar(i)));
    lista.append(ficha);
    return { c, ficha, boton, cara, completa };
  });
  const suena = (i) => i === actual && !audio.paused;
  function pintarDiscos() {
    discos.forEach(({ c, ficha, boton, cara, completa }, i) => {
      const si = suena(i);
      ficha.classList.toggle("suena", si);
      ficha.classList.toggle("espera", i === actual && !si);
      boton.setAttribute("aria-label", t(si ? "musica.pausar" : "musica.escuchar", { titulo: c.titulo }));
      cara.firstChild.firstChild.setAttribute("d", si ? PAUSA : TOCAR);
      completa.replaceChildren(...(i === actual ? [enlace(t("musica.completa", { donde: "Spotify" }), c.spotify || D.spotify), enlace("Apple Music", c.apple)] : []));
    });
    falla.replaceChildren(...(conFalla ? [t("musica.error", { donde: "" }).replace(/[\s.]+$/, "") + " ", enlace("Spotify", discos[actual].c.spotify || D.spotify)] : []));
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
  const orillas = () => { antes.disabled = lista.scrollLeft < 8; despues.disabled = lista.scrollLeft > lista.scrollWidth - lista.clientWidth - 8; };
  const suave = () => (VD.quieto.matches ? "auto" : "smooth");
  antes.addEventListener("click", () => lista.scrollBy({ left: -paso(), behavior: suave() }));
  despues.addEventListener("click", () => lista.scrollBy({ left: paso(), behavior: suave() }));
  lista.addEventListener("scroll", orillas, { passive: true }); new ResizeObserver(orillas).observe(lista);

  /* ---------- Videos ---------- */
  const ventana = $("#video"), marco = $("#video-marco");
  const videos = D.videos.map((v) => {
    const img = Object.assign(crear("img"), { src: v.imagen, width: 1000, height: 562, alt: "", loading: "lazy" });
    const boton = crear("button", "video-boton", img, Object.assign(crear("span"), { textContent: v.titulo }), crear("i", "", icono(TOCAR)));
    boton.type = "button";
    boton.addEventListener("click", () => {
      audio.pause();
      const f = document.createElement("iframe");
      f.src = `https://www.youtube-nocookie.com/embed/${v.youtube}?autoplay=1&rel=0&hl=${VD.idioma}`;
      f.title = v.titulo; f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin";
      marco.replaceChildren(f); ventana.showModal();
    });
    $("#videos").append(crear("li", "", boton));
    return { v, boton };
  });
  ventana.addEventListener("close", () => marco.replaceChildren());
  $("#video-cerrar").addEventListener("click", () => ventana.close());
  ventana.addEventListener("click", (e) => { if (e.target === ventana) ventana.close(); });
  pintores.push(() => videos.forEach(({ v, boton }) => boton.setAttribute("aria-label", t("musica.ver", { titulo: v.titulo }))));

  /* ---------- Próximas fechas ---------- */
  pintores.push(() => {
    const { conciertos } = VD.estado;
    $("#fechas").hidden = !conciertos.length;
    $("#fechas-lista").replaceChildren(...conciertos.map((c) => {
      const f = crear("time"), datos = crear("div", "boleto-datos");
      f.dateTime = c.fecha;
      f.append(Object.assign(crear("b"), { textContent: Number(c.fecha.slice(8)) }), Object.assign(crear("span"), { textContent: VD.enPalabras(c.fecha, { month: "short" }).replace(".", "") }));
      datos.append(Object.assign(crear("strong"), { textContent: `${c.lugar}, ${c.ciudad}` }), Object.assign(crear("span"), { textContent: VD.enPalabras(c.fecha, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + (c.hora ? `, ${c.hora}` : "") }));
      if (/^https:\/\//.test(c.enlace || "")) datos.append(enlace(t("fechas.enlace"), c.enlace));
      return crear("li", "boleto", f, datos);
    }));
  });
})();
