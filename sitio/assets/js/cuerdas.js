/*
 * Vicente Diablo · las cuerdas de la portada.
 * Cada cantidad es una cuerda. Al pulsarla se dibuja la vibración real de una cuerda punteada
 * (suma de sus primeros armónicos según el punto donde se toca) y suena su nota, generada al
 * momento con el método de Karplus y Strong: sin archivos de audio ni librerías.
 */
(function () {
  "use strict";
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const PUNTOS = 48, DURA = 1500;
  let audio;

  /** Nota de cuerda punteada. Solo suena cuando la persona elige una cuerda, no al deslizar la página. */
  function sonar(frecuencia) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const hz = audio.sampleRate, largo = Math.floor(hz * 1.6), n = Math.round(hz / frecuencia);
      const buffer = audio.createBuffer(1, largo, hz), d = buffer.getChannelData(0);
      let previo = 0;
      for (let i = 0; i < n; i++) { previo = previo * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = previo; }
      for (let i = n; i < largo; i++) d[i] = 0.4975 * (d[i - n] + d[i - n + 1]);
      const fuente = audio.createBufferSource(), volumen = audio.createGain(), ahora = audio.currentTime;
      fuente.buffer = buffer;
      volumen.gain.setValueAtTime(0.32, ahora);
      volumen.gain.exponentialRampToValueAtTime(0.0001, ahora + 1.5);
      fuente.connect(volumen).connect(audio.destination);
      fuente.start();
    } catch { /* Sin audio la cuerda solo vibra. */ }
  }

  class Cuerda {
    constructor(svg, { frecuencia, vueltas }) {
      this.svg = svg; this.trazos = svg.querySelectorAll("path");
      this.frecuencia = frecuencia; this.vueltas = vueltas; this.cuadro = 0;
      new ResizeObserver(() => this.medir()).observe(svg);
      this.medir();
    }
    medir() {
      const r = this.svg.getBoundingClientRect();
      this.ancho = Math.max(1, r.width); this.alto = Math.max(1, r.height);
      this.svg.setAttribute("viewBox", `0 0 ${this.ancho} ${this.alto}`);
      if (!this.cuadro) this.dibujar(() => 0);
    }
    dibujar(altura) {
      const medio = this.alto / 2;
      let d = `M0 ${medio}`;
      for (let i = 1; i <= PUNTOS; i++) {
        const x = i / PUNTOS;
        d += `L${(x * this.ancho).toFixed(1)} ${(medio + altura(x)).toFixed(2)}`;
      }
      this.trazos.forEach((t) => t.setAttribute("d", d));
    }
    /** @param punto 0 a 1, dónde se toca · @param fuerza 0 a 1 */
    pulsar(punto = 0.7, fuerza = 1) {
      if (quieto.matches) return;
      const p = Math.min(0.92, Math.max(0.08, punto));
      const armonicos = [1, 2, 3, 4, 5].map((n) => Math.sin(n * Math.PI * p) / (n * n));
      const amplitud = Math.min(this.alto * 0.42, 17) * fuerza;
      const inicio = performance.now();
      cancelAnimationFrame(this.cuadro);
      const paso = (t) => {
        const s = (t - inicio) / 1000;
        if (t - inicio > DURA) { this.cuadro = 0; this.dibujar(() => 0); return; }
        const fases = armonicos.map((a, i) => a * Math.exp(-s * (2.6 + i * 1.5)) * Math.cos(2 * Math.PI * this.vueltas * (i + 1) * s));
        this.dibujar((x) => amplitud * fases.reduce((suma, f, i) => suma + f * Math.sin((i + 1) * Math.PI * x), 0));
        this.cuadro = requestAnimationFrame(paso);
      };
      this.cuadro = requestAnimationFrame(paso);
    }
  }

  /** Prepara las cuerdas dentro de `caja`; devuelve la lista para pulsarlas desde fuera. */
  window.VD_CUERDAS = function (caja) {
    // Las tres cuerdas primeras de una guitarra: mi, si y sol.
    const notas = [{ frecuencia: 329.63, vueltas: 13 }, { frecuencia: 246.94, vueltas: 10.5 }, { frecuencia: 196, vueltas: 8.5 }];
    const filas = [...caja.querySelectorAll(".cuerda")];
    const cuerdas = filas.map((f, i) => new Cuerda(f.querySelector(".cuerda-hilo"), notas[i]));
    const lugar = (i, x) => { const r = filas[i].querySelector(".cuerda-hilo").getBoundingClientRect(); return (x - r.left) / r.width; };
    filas.forEach((f, i) => {
      f.addEventListener("pointerdown", (e) => cuerdas[i].pulsar(lugar(i, e.clientX)));
      // «click» también llega con las flechas del teclado (detail 0): ahí se queda en silencio.
      f.querySelector("input").addEventListener("click", (e) => { if (e.detail) sonar(notas[i].frecuencia); });
      // Pasar el cursor por encima las roza, en silencio.
      f.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !e.buttons) cuerdas[i].pulsar(lugar(i, e.clientX), 0.35); });
    });
    // Al llegar, un rasgueo.
    if (!quieto.matches) cuerdas.forEach((c, i) => setTimeout(() => c.pulsar(0.72, 0.8), 450 + i * 110));
    return cuerdas;
  };
})();
