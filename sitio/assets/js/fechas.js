/* Vicente Diablo · próximas fechas, en la portada y en prensa. Se cargan desde el panel; sin fechas, la sección no aparece. */
(function () {
  "use strict";
  const VD = window.VD, seccion = document.getElementById("fechas");
  if (!VD || !seccion) return;
  const { $, t, pintores, enPalabras } = VD;
  const crear = (etiqueta, texto, clase) => { const e = document.createElement(etiqueta); if (texto) e.textContent = texto; if (clase) e.className = clase; return e; };
  // Las fechas y los precios llegan después de que el navegador se acomodó, y empujan lo de abajo. Si nadie ha tocado nada:
  // quien recargó o regresó vuelve a la altura en que estaba, y quien llegó por #el o #contratar vuelve a saltar ahí.
  let tocada = false, altura = null;
  const guardada = () => `vd-altura:${location.pathname}`;
  try { if (/^(reload|back_forward)$/.test(performance.getEntriesByType("navigation")[0]?.type)) altura = sessionStorage.getItem(guardada()); } catch { /* sin almacenamiento */ }
  addEventListener("pagehide", () => { try { sessionStorage.setItem(guardada(), Math.round(scrollY)); } catch { /* sin almacenamiento */ } });
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach((e) => addEventListener(e, () => { tocada = true; }, { once: true, passive: true }));
  pintores.push(() => {
    const { conciertos, leido } = VD.estado, aparece = seccion.hidden && conciertos.length;
    seccion.hidden = !conciertos.length;
    if (leido && altura !== null) {
      const y = Number(altura); altura = null;
      if (!tocada) requestAnimationFrame(() => scrollTo({ top: y, behavior: "instant" }));
    } else if (aparece && !tocada && /^#(el|contratar)$/.test(location.hash)) requestAnimationFrame(() => $(location.hash)?.scrollIntoView({ behavior: "instant" }));
    $("#fechas-lista").replaceChildren(...conciertos.map((c) => {
      const li = crear("li", "", "boleto"), dia = crear("time"), datos = crear("div", "", "boleto-datos");
      dia.dateTime = c.fecha;
      dia.append(crear("b", String(Number(c.fecha.slice(8)))), crear("span", enPalabras(c.fecha, { month: "short" }).replace(".", "")));
      datos.append(crear("strong", `${c.lugar}, ${c.ciudad}`), crear("span", enPalabras(c.fecha, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + (c.hora ? `, ${c.hora}` : "")));
      if (/^https:\/\//.test(c.enlace || "")) { const a = crear("a", t("fechas.enlace")); a.href = c.enlace; a.target = "_blank"; a.rel = "noopener"; datos.append(a); }
      li.append(dia, datos); return li;
    }));
  });
})();
