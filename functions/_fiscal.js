/*
 * Vicente Diablo · datos para la factura (CFDI) de una contratación. Llegan con la solicitud o se escriben en el panel y viven
 * mientras viva el contrato. «Borrar datos del cliente» se los lleva.
 */
import { texto } from "./_util.js";

/** Lo que se guarda y su tope; los mismos que en la solicitud. `orden` es si el negocio necesita orden de compra. */
const CAMPOS = { razon: 120, rfc: 20, regimen: 80, cp: 10, cfdi: 80, orden: 40 };
const esRFC = (v) => /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(String(v).replace(/[\s.-]/g, ""));

/** Copia limpia. Vacía también sirve: quiere decir que la pidió y todavía no manda nada. */
export const fiscalLimpio = (v) => Object.fromEntries(Object.entries(CAMPOS).map(([k, max]) => [k, texto(v?.[k], max)]).filter(([, x]) => x));

/**
 * Lo que falta para hacerla. El régimen y el uso del CFDI son de México: a una empresa con número fiscal de otro país no se le
 * piden, ni a quien todavía no manda el suyo y escribe en neerlandés o en francés.
 */
export function faltaFiscal(f, idioma) {
  const mexicana = f.rfc ? esRFC(f.rfc) : !["nl", "fr"].includes(idioma);
  return ["rfc", "razon", ...(mexicana ? ["regimen"] : []), "cp", ...(mexicana ? ["cfdi"] : [])].filter((k) => !f[k]);
}

/** Lo guardado en una contratación: null si no pidió factura. */
export const fiscalDe = (c) => (c.fiscal ? JSON.parse(c.fiscal) : null);
