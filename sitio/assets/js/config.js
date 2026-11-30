/*
 * Vicente Diablo · configuración del sitio
 *
 * Es el único archivo que hay que editar para cambiar contacto, pagos, fechas o canciones.
 * No guardes aquí contraseñas, llaves ni datos privados: este archivo es público.
 * Después de editarlo: `python3 pruebas/verificar.py` y publicar.
 */
window.VD_CONFIG = {
  /* Número de WhatsApp del equipo, con lada internacional y sin espacios ni «+». */
  whatsapp: "529541257547",

  /*
   * Datos que exigen los textos legales. Mientras «nombre» esté vacío, el sitio muestra
   * «pendiente de publicar» y las propinas quedan apagadas aunque haya enlaces de pago.
   * «operador»: quien administra el sitio y recibe los pagos de propinas.
   * «artista»: quien presta las presentaciones. Pueden ser la misma persona.
   */
  responsable: {
    operador: { nombre: "Vicente García Torres", domicilio: "Puerto Escondido, Oaxaca (domicilio completo en el contrato de cada evento)", correo: "", telefono: "" },
    artista: { nombre: "Vicente García Torres", nombreArtistico: "Vicente Diablo" },
  },

  /*
   * Propinas con Stripe Payment Links (o cualquier enlace de pago).
   * Crea un enlace por importe y otro de «el cliente elige el importe»; en cada uno,
   * después del pago, redirige a https://<tu-dominio>/pago?estado=gracias
   * Deja "" lo que no exista. Con todo vacío, el sitio dice que no están habilitadas.
   */
  pagos: {
    activo: false,
    enlaces: { 75: "", 150: "", 300: "", libre: "" },
    minimo: 20,
    maximo: 10000,
  },

  /*
   * Agenda. Fechas con lugar abierto para contratar (aparecen marcadas en el calendario).
   * Formato: { dia: "2026-12-31", ciudad: "Puerto Escondido", destino: "coast" }
   */
  fechas: [],

  /* Destinos del globo. Vacío = Oaxaca y Países Bajos como referencia, sin botones. */
  destinos: [],

  /* Catálogo del reproductor. «spotify»: la parte final del enlace de Spotify (track/… o album/…). */
  musica: {
    recientes: [
      { titulo: "El Corrido del Pitufo", anio: "2025", imagen: "/images/el-corrido-del-pitufo.webp", spotify: "track/0KAqrmAUvuuFBDQ3gg7sDp" },
      { titulo: "Acompañándome", anio: "2023", imagen: "/images/acompanandome.webp", spotify: "track/66HvHJwrvl911i8CBeVYoS" },
      { titulo: "El Corrido de Moncada", anio: "2022", imagen: "/images/vicente-diablo-album.webp", spotify: "track/2OKFuSTaKffuVVNPI2hy2I" },
    ],
    propias: [
      { titulo: "El Corrido del Pitufo", anio: "2025", imagen: "/images/el-corrido-del-pitufo.webp", spotify: "track/0KAqrmAUvuuFBDQ3gg7sDp" },
      { titulo: "Acompañándome", anio: "2023", imagen: "/images/acompanandome.webp", spotify: "track/66HvHJwrvl911i8CBeVYoS" },
      { titulo: "El Corrido de Moncada", anio: "2022", imagen: "/images/vicente-diablo-album.webp", spotify: "track/2OKFuSTaKffuVVNPI2hy2I" },
      { titulo: "La Envoltura", anio: "2022", imagen: "/images/vicente-diablo-album.webp", spotify: "track/3Ls4PMvuZjcBOBFX48sHIy" },
      { titulo: "Jazzectro", anio: "2022", imagen: "/images/jazzectro.webp", spotify: "track/5ODj33fzH7vkzGx3URjkAR" },
      { titulo: "Hijo", anio: "2022", imagen: "/images/jazzectro.webp", spotify: "track/7M07stGlIhfOqtLnPGnx4v" },
    ],
  },
};
