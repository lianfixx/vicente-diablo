/*
 * Vicente Diablo · el cielo de la portada y de /contrataciones/. WebGL 2 directo, sin librerías: es un solo dibujo y three.js pesaría 50 veces más.
 * Anillos de papel recortado que salen del sol con cuernos. Cuanto más se da, más se ondulan y más se hace de noche.
 * Sin WebGL quedan los anillos fijos del CSS; con movimiento reducido se dibuja un solo cuadro.
 */
(function () {
  "use strict";
  const VD = window.VD, lienzo = document.getElementById("cielo");
  if (!VD || !lienzo) return;
  const raiz = document.documentElement, seccion = lienzo.closest("section"), sol = document.getElementById("sol");
  const gl = lienzo.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });

  // Cinco cielos: amanecer, mañana, mediodía, atardecer y noche. En los dos últimos los tonos son oscuros para que el título claro se lea.
  const CIELOS = [
    { c: ["#FFF2CC", "#FFE7A8", "#FFDD8C", "#FFEBBB", "#FFD9A0", "#FFF6DE"], onda: 0.25, meta: "#FFE7A8" },
    { c: ["#FBDD7C", "#F9D45F", "#FCE49A", "#F8CB4A", "#FBDD7C", "#FDEBB2"], onda: 0.4, meta: "#F9D45F" },
    { c: ["#F9D45F", "#F7C23E", "#FBDD7C", "#F5AE33", "#FACB4A", "#FCE49A"], onda: 0.6, meta: "#F9D45F" },
    { c: ["#CC0033", "#A80C46", "#D9242E", "#8A0F4F", "#B8003A", "#C43A1E"], onda: 1.1, meta: "#A80C46" },
    { c: ["#2A0A2E", "#5A0F45", "#1B1440", "#8A0F3C", "#0D3B4A", "#3A0C3C"], onda: 1.9, meta: "#2A0A2E" },
    // Los de /contrataciones/, de 5 a 8: dorado suave, rojos de casino, noche de bar y casi negro. Franjas parecidas entre sí y menos sombra, para que mande la foto.
    { c: ["#FDE8AC", "#FCE29A", "#FDEBB8", "#FBDF90", "#FDE6A4", "#FEEFC6"], onda: 0.4, sombra: 0.1, meta: "#FCE49A" },
    { c: ["#B0002B", "#A60029", "#B8002E", "#9C0026", "#AB002A", "#A20028"], onda: 0.6, sombra: 0.13, meta: "#A60029" },
    { c: ["#2C1244", "#261040", "#33164E", "#210D38", "#2F1348", "#28103F"], onda: 0.8, sombra: 0.14, meta: "#28103F" },
    { c: ["#1F0B12", "#1A0910", "#251018", "#17080D", "#210D14", "#1C0A11"], onda: 0.5, sombra: 0.16, meta: "#1C0A11" },
  ];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const PALETAS = CIELOS.map((x) => x.c.flatMap(rgb));
  const actual = Float32Array.from(PALETAS[Number(raiz.dataset.nivel)]);
  const SOMBRA = 0.17;
  let onda = CIELOS[raiz.dataset.nivel].onda, sombra = CIELOS[raiz.dataset.nivel].sombra ?? SOMBRA, golpe = 9, cuadro = 0, visible = true, antes = 0, reloj = 0;
  let raton = [0, 0], mira = [0, 0];

  let dibujar = () => {};
  if (gl) {
    const VERTICE = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
    const FRAGMENTO = `#version 300 es
precision highp float;
uniform vec2 centro; uniform float alto, tiempo, onda, golpe, sombra; uniform vec3 color[6];
out vec4 salida;
float azar(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 p = (gl_FragCoord.xy - centro) / alto;
  float r = length(p), a = atan(p.y, p.x);
  float w = sin(a * 5. + tiempo * .21) * .030 + sin(a * 9. - tiempo * .16 + r * 7.) * .018 + sin(r * 10. - tiempo * .5 + a * 2.) * .022;
  float d = (r + w * onda * smoothstep(.05, .7, r)) * 7.4 - tiempo * .16;
  d -= .8 * exp(-pow((r - golpe) * 7., 2.));
  float i = floor(d), f = d - i, borde = fwidth(d) * 1.2;
  vec3 este = color[int(mod(i, 6.))], antes = color[int(mod(i - 1., 6.))];
  vec3 c = mix(antes, este, smoothstep(0., borde, f));
  c *= 1. - sombra * exp(-f * 7.) * smoothstep(0., borde, f);   // sombra del papel de encima
  c += .025 * smoothstep(.9, 1., f);                          // canto que recibe luz
  c += (azar(floor(gl_FragCoord.xy * .75)) - .5) * .028;      // grano del papel
  salida = vec4(c, 1.);
}`;
    const pieza = (tipo, fuente) => { const s = gl.createShader(tipo); gl.shaderSource(s, fuente); gl.compileShader(s); return s; };
    const programa = gl.createProgram();
    gl.attachShader(programa, pieza(gl.VERTEX_SHADER, VERTICE)); gl.attachShader(programa, pieza(gl.FRAGMENT_SHADER, FRAGMENTO)); gl.linkProgram(programa);
    if (gl.getProgramParameter(programa, gl.LINK_STATUS)) {
      gl.useProgram(programa);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(programa, "p"); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      const U = Object.fromEntries(["centro", "alto", "tiempo", "onda", "golpe", "sombra", "color"].map((n) => [n, gl.getUniformLocation(programa, n)]));
      let centro = [0, 0], alto = 1;
      const medir = () => {
        const r = lienzo.getBoundingClientRect(), s = sol.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5);
        lienzo.width = Math.max(1, Math.round(r.width * k)); lienzo.height = Math.max(1, Math.round(r.height * k));
        gl.viewport(0, 0, lienzo.width, lienzo.height);
        centro = [(s.left + s.width / 2 - r.left) * k, (r.bottom - s.top - s.height * .55) * k];
        alto = Math.max(r.height * .82, r.width * .5) * k;
        dibujar();
      };
      dibujar = () => {
        gl.uniform2f(U.centro, centro[0] + raton[0] * 14, centro[1] - raton[1] * 10); gl.uniform1f(U.alto, alto);
        gl.uniform1f(U.tiempo, reloj); gl.uniform1f(U.onda, onda); gl.uniform1f(U.golpe, golpe); gl.uniform1f(U.sombra, sombra); gl.uniform3fv(U.color, actual);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      new ResizeObserver(medir).observe(lienzo);
      medir();
      lienzo.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lienzo.style.display = "none"; });
    } else lienzo.style.display = "none";
  } else lienzo.style.display = "none";

  function paso(ahora) {
    cuadro = 0;
    const s = Math.min(0.05, (ahora - antes) / 1000); antes = ahora; reloj += s;
    const nivel = CIELOS[raiz.dataset.nivel] ? Number(raiz.dataset.nivel) : 2, meta = PALETAS[nivel], k = 1 - Math.exp(-s * 3.2);
    for (let i = 0; i < 18; i++) actual[i] += (meta[i] - actual[i]) * k;
    onda += (CIELOS[nivel].onda - onda) * k; sombra += ((CIELOS[nivel].sombra ?? SOMBRA) - sombra) * k;
    if (golpe < 3) golpe += s * 1.5;
    raton = raton.map((v, i) => v + (mira[i] - v) * (1 - Math.exp(-s * 5)));
    seccion.style.setProperty("--mx", `${(raton[0] * 12).toFixed(1)}px`); seccion.style.setProperty("--my", `${(raton[1] * 9).toFixed(1)}px`);
    dibujar(); seguir();
  }
  const seguir = () => { if (!cuadro && visible && lienzo.style.display !== "none" && !document.hidden && !VD.quieto.matches) cuadro = requestAnimationFrame(paso); };
  const tema = document.querySelector('meta[name="theme-color"]');
  function tenir() {
    const nivel = Number(raiz.dataset.nivel);
    if (tema) tema.content = CIELOS[nivel].meta;
    if (VD.quieto.matches) { actual.set(PALETAS[nivel]); onda = CIELOS[nivel].onda; sombra = CIELOS[nivel].sombra ?? SOMBRA; dibujar(); }
  }
  new MutationObserver(tenir).observe(raiz, { attributeFilter: ["data-nivel"] });
  new IntersectionObserver(([x]) => { visible = x.isIntersecting; antes = performance.now(); seguir(); }).observe(lienzo.parentElement);
  document.addEventListener("visibilitychange", () => { antes = performance.now(); seguir(); });
  VD.quieto.addEventListener?.("change", seguir);
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) seccion.addEventListener("pointermove", (e) => { mira = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; });
  VD.cielo = { pulso() { golpe = 0.1; seguir(); } };
  tenir(); antes = performance.now(); seguir();
})();
