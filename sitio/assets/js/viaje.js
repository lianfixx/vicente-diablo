/*
 * Vicente Diablo · la ruta: la cola del Diablo une las paradas y se dibuja al bajar. También mece el papel picado.
 * El trazo se calcula con la posición real de cada señal, así que sirve igual en celular y en escritorio.
 */
(function () {
  "use strict";
  const VD = window.VD, ruta = document.getElementById("ruta");
  if (!VD || !ruta) return;
  const svg = document.getElementById("ruta-cola"), [fondo, linea, punta] = svg.children, paradas = [...ruta.querySelectorAll(".parada")];
  let largo = 0, tope = [], total = 1, pendiente = false;

  function trazar() {
    const r = ruta.getBoundingClientRect(), ancho = matchMedia("(min-width: 60rem)").matches;
    const p = paradas.map((x) => { const s = x.querySelector(".senal").getBoundingClientRect(); return [s.left + s.width / 2 - r.left, s.top + s.height / 2 - r.top]; });
    let d = ancho ? `M${p[0][0]} -10` : `M${p[0][0]} ${p[0][1]}`, previo = ancho ? [p[0][0], -10] : p[0];
    (ancho ? p : p.slice(1)).forEach((q, i) => {
      const alto = q[1] - previo[1], lado = ancho ? (i % 2 ? -1 : 1) * Math.min(130, r.width * 0.09) : (i % 2 ? -1 : 1) * 9;
      d += `C${previo[0] + lado} ${previo[1] + alto * 0.36} ${q[0] + lado} ${q[1] - alto * 0.36} ${q[0]} ${q[1]}`;
      previo = q;
    });
    svg.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
    fondo.setAttribute("d", d); linea.setAttribute("d", d);
    largo = linea.getTotalLength(); total = r.height;
    linea.style.strokeDasharray = `${largo} ${largo}`;
    // A qué altura de la ruta corresponde cada tramo del trazo: la punta sigue el centro de la pantalla.
    tope = Array.from({ length: 121 }, (_, i) => linea.getPointAtLength(largo * i / 120).y);
    mover();
  }
  function mover() {
    pendiente = false;
    if (!tope.length) return; // todavía no se traza: al recargar a media página, el desplazamiento llega antes
    const r = ruta.getBoundingClientRect(), meta = Math.min(total, innerHeight * 0.6 - r.top);
    let i = tope.findIndex((y) => y >= meta); if (i < 0) i = 120;
    const previo = tope[i - 1] ?? tope[0], fraccion = i ? Math.min(1, Math.max(0, (meta - previo) / (tope[i] - previo || 1))) : 0;
    const l = VD.quieto.matches ? largo : Math.min(largo, Math.max(1, largo * (Math.max(0, i - 1) + fraccion) / 120));
    linea.style.strokeDashoffset = largo - l;
    const a = linea.getPointAtLength(l), b = linea.getPointAtLength(Math.max(0, l - 6)), g = Math.atan2(a.y - b.y, a.x - b.x) * 180 / Math.PI;
    punta.setAttribute("d", "M-6 -15L24 0L-6 15Z");
    punta.setAttribute("transform", `translate(${a.x} ${a.y}) rotate(${l < 3 ? 90 : g})`);
    punta.style.display = l >= largo - 4 ? "none" : "";
    paradas.forEach((p) => { const s = p.querySelector(".senal").getBoundingClientRect(); p.classList.toggle("aqui", s.top + s.height / 2 - r.top <= a.y + 4); });
  }

  /* ---------- Papel picado: el viento es la velocidad con que se baja ---------- */
  const picado = document.getElementById("picado"), colores = ["#F9D45F", "#fff", "#0B7F7A", "#FF7EA8", "#F9D45F", "#FF9A3D"];
  picado.innerHTML = Array.from({ length: 24 }, (_, i) => `<svg viewBox="0 0 200 234" style="color:${colores[i % 6]};--k:${(0.7 + (i * 37 % 10) / 16).toFixed(2)}"><use href="/assets/img/papel.svg#picado${i % 5 + 1}"/></svg>`).join("");
  let ultimo = scrollY, viento = 0, giro = 0, cuadro = 0, cerca = false;
  function soplar() {
    cuadro = 0;
    viento += (scrollY - ultimo) * 0.05 - giro * 0.09 - viento * 0.07; ultimo = scrollY;
    giro = Math.max(-8, Math.min(8, giro + viento)); // con más giro, las hojas de papel se enciman
    picado.style.setProperty("--viento", `${giro.toFixed(2)}deg`);
    if (cerca && (Math.abs(viento) > 0.02 || Math.abs(giro) > 0.05)) cuadro = requestAnimationFrame(soplar);
  }
  new IntersectionObserver(([x]) => { cerca = x.isIntersecting; ultimo = scrollY; }).observe(picado);

  addEventListener("scroll", () => {
    if (!pendiente) { pendiente = true; requestAnimationFrame(mover); }
    if (cerca && !cuadro && !VD.quieto.matches) cuadro = requestAnimationFrame(soplar);
  }, { passive: true });
  new ResizeObserver(trazar).observe(ruta);
  document.fonts?.ready.then(trazar);
})();
