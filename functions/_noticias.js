/*
 * Vicente Diablo · lo que se avisa a los teléfonos del panel, en palabras. Cada aviso se manda una sola vez: quien llama
 * comprueba antes que el hecho sea nuevo. No llevan el nombre de nadie, porque se leen con el teléfono bloqueado.
 */
import { avisar } from "./_avisos.js";
import { fechasDe, diasCortos } from "./_dias.js";
import { fechaLarga, hoyMexico } from "./_util.js";

/** Manda el aviso sin que nadie lo espere. `fondo` es `enSegundoPlano(contexto)`; sin él no se manda. */
export const contar = (env, fondo, aviso) => { if (fondo) fondo(avisar(env, aviso)); };

function dinero(centavos, moneda) {
  const n = new Intl.NumberFormat("es-MX", { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(centavos / 100);
  return { usd: `US$${n}`, eur: `€${n}` }[moneda] || `$${n} MXN`;
}
const dia = (fecha) => fechaLarga(fecha, "es");
const dias = (c) => diasCortos(fechasDe(c), "es");
const donde = (c) => `${dias(c)}${c.lugar ? ` en ${c.lugar}` : ""}`;
const saldo = (c) => dinero(c.total - c.anticipo, c.moneda);
const diaDe = (momento) => dia(hoyMexico(new Date(momento)));

/** Una reclamación que ya no se puede contestar. */
const CERRADAS = {
  won: ["El banco te dio la razón", "El dinero se queda contigo."],
  lost: ["El banco le devolvió el dinero a quien pagó", "Ya no se puede contestar."],
  warning_closed: ["El banco cerró su reclamación", "No hubo que devolver nada."],
  prevented: ["El banco cerró su reclamación", "Revisa en Stripe si se devolvió el dinero."],
};

export const noticias = {
  propina: (p) => ({ tipo: "propina", titulo: `Propina de ${dinero(p.importe, p.moneda)}`, texto: `La dejaron el ${diaDe(p.creado)}.`, ruta: "#hoy" }),
  apartada: (c) => ({
    tipo: "apartada", titulo: `Apartaron el ${dias(c)}`,
    texto: `Pagaron ${dinero(c.anticipo, c.moneda)} para que toques en ${c.lugar}${c.hora ? ` a las ${c.hora}` : ""}.`,
    ruta: c.origen === "sitio" ? "#hoy" : "#contratos",
  }),
  conflicto: (c) => ({
    tipo: "conflicto", titulo: `Pagaron ${dinero(c.anticipo, c.moneda)} y la fecha no quedó apartada`,
    texto: `Era para el ${donde(c)}. Ponle otra fecha a su contrato o devuelve el dinero en Stripe.`, ruta: "#hoy",
  }),
  doble: (c) => ({ tipo: "conflicto", titulo: `Pagaron dos veces ${dinero(c.anticipo, c.moneda)}`, texto: `Es por el ${donde(c)}. Devuelve uno de los pagos en Stripe.`, ruta: "#hoy" }),
  saldoSinContrato: (c) => ({ tipo: "conflicto", titulo: `Pagaron ${saldo(c)} de un contrato cancelado`, texto: `Era el saldo del ${donde(c)}. Devuélvelo en Stripe o ponle fecha al contrato.`, ruta: "#hoy" }),
  saldo: (c) => ({ tipo: "saldo", titulo: `Pagaron el saldo de ${saldo(c)}`, texto: `Es del ${donde(c)}. Ya no debe nada.`, ruta: "#contratos" }),
  factura: (c) => ({ tipo: "factura", titulo: `No salió la factura de ${saldo(c)}`, texto: `Es el saldo del ${donde(c)}. Mándala desde el panel.`, ruta: "#hoy" }),
  devolucion: (total, moneda, x) => ({ tipo: "devolucion", titulo: `Devuelto ${dinero(total, moneda)}`, texto: `${deQue(x)}.`, ruta: "#hoy" }),
  disputa(estado, vence, importe, moneda, x) {
    const contestar = vence ? ` Contesta en Stripe antes del ${dia(vence)}.` : "";
    const [titulo, texto] = CERRADAS[estado] || [`Un banco reclama ${dinero(importe, moneda)}`, `${deQue(x)}.${contestar}`];
    return { tipo: "disputa", titulo, texto: CERRADAS[estado] ? `Son ${dinero(importe, moneda)}. ${deQue(x)}. ${texto}` : texto, ruta: "#hoy" };
  },
  vencido: (lista) => (lista.length === 1
    ? { tipo: "vencido", titulo: `Venció un saldo de ${saldo(lista[0])}`, texto: `Es del ${donde(lista[0])} y se tenía que pagar el ${dia(lista[0].factura_vence)}.`, ruta: "#hoy" }
    : { tipo: "vencido", titulo: `Hay ${lista.length} saldos vencidos`, texto: `${lista.slice(0, 3).map((c) => `${saldo(c)} del ${dias(c)}`).join(", ")}${lista.length > 3 ? " y otros" : ""}.`, ruta: "#hoy" }),
};

/** De una propina solo se sabe el día; de un contrato, el evento. */
const deQue = (x) => (x.fecha ? `Es del contrato del ${donde(x)}` : `Es de una propina del ${diaDe(x.creado)}`);
