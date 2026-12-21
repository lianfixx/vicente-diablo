/*
 * Vicente Diablo · catálogo de contrataciones y reglas de cobro (fuente única, del lado del servidor).
 *
 * El navegador lo lee en /api/catalogo; los precios que se cobran salen SOLO de aquí,
 * nunca de lo que envíe el navegador.
 *
 * Precios en la unidad mínima de la moneda (centavos): 600000 = $6,000.00 MXN.
 * Son precios totales con IVA incluido (LFPC art. 7 Bis).
 *
 * PRUEBA: mientras `prueba` sea true, el sitio avisa que son precios de prueba.
 * Cambiar por los precios de Vicente (cuestionario, pregunta 15) y poner `prueba: false`
 * antes de cobrar en modo real.
 */
export const CATALOGO = {
  prueba: true,

  /* Solo se aplica si se usa una cuenta conectada (STRIPE_CUENTA_VICENTE); hoy no se usa.
     En puntos base: 1500 = 15 %. */
  comision: { reserva: 1500, propina: 500 },

  /* Porcentaje que se paga al reservar; el saldo llega como factura de Stripe. */
  anticipo: 5000,
  /* Días antes del evento en que vence la factura del saldo. */
  saldoDiasAntes: 7,
  /* Anticipación mínima para reservar en línea (días). Menos: por WhatsApp. */
  minimoDias: 15,
  /* Máximo hacia adelante (días). */
  maximoDias: 365,

  /* Código fiscal de Stripe Tax para presentaciones en vivo (servicio general). */
  codigoFiscal: "txcd_20030000",

  /* Fechas que Vicente ya tiene ocupadas fuera del sitio (AAAA-MM-DD). */
  fechasOcupadas: [],

  regiones: [
    {
      id: "costa",
      moneda: "mxn",
      paquetes: [
        { id: "costa-solo", formato: "solo", horas: 2, musicos: 1, precio: 600000 },
        { id: "costa-duo", formato: "duo", horas: 2, musicos: 2, precio: 950000 },
        { id: "costa-banda", formato: "banda", horas: 3, musicos: 4, precio: 1800000 },
      ],
    },
    {
      id: "mexico",
      moneda: "mxn",
      paquetes: [
        { id: "mexico-solo", formato: "solo", horas: 2, musicos: 1, precio: 900000 },
        { id: "mexico-duo", formato: "duo", horas: 2, musicos: 2, precio: 1400000 },
        { id: "mexico-banda", formato: "banda", horas: 3, musicos: 4, precio: 2600000 },
      ],
    },
    {
      id: "europa",
      moneda: "eur",
      paquetes: [
        { id: "europa-solo", formato: "solo", horas: 2, musicos: 1, precio: 60000 },
        { id: "europa-duo", formato: "duo", horas: 2, musicos: 2, precio: 95000 },
        { id: "europa-banda", formato: "banda", horas: 3, musicos: 4, precio: 180000 },
      ],
    },
  ],

  propina: { moneda: "mxn", minimo: 2000, maximo: 1000000, sugeridos: [7500, 15000, 30000] },
};

export function buscarPaquete(id) {
  for (const region of CATALOGO.regiones) {
    const paquete = region.paquetes.find((p) => p.id === id);
    if (paquete) return { region, paquete };
  }
  return null;
}
