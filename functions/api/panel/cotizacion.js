/*
 * POST /api/panel/cotizacion · crea una cotización y devuelve la dirección que se manda al cliente. `fechas` son todos sus días, hasta
 * 120, o `fecha` si es uno; al pagar se apartan juntos. `fiscal` son los datos de la factura si la pidió. Si algún día ya no está
 * libre responde 409 y en `ocupadas` dice cuáles.
 */
import { COBRO_MINIMO, TOTAL_MAXIMO } from "../../_cotizacion.js";
import { diasOcupados } from "../../_agenda.js";
import { leerFechas, diasCortos, GUARDAR_DIAS } from "../../_dias.js";
import { fiscalLimpio } from "../../_fiscal.js";
import { json, manejar, leerJSON, esObjeto, texto, parrafo, limpiarCorreo, correoValido, horaValida, hoyMexico, ahoraISO, aleatorio, Falla } from "../../_util.js";

const IDIOMAS = ["es", "en", "nl", "fr"];

export const onRequestPost = manejar(async ({ request, env }) => {
  const d = await leerJSON(request);
  const c = {
    nombre: texto(d.nombre, 80), correo: limpiarCorreo(d.correo), hora: texto(d.hora, 5),
    lugar: texto(d.lugar, 160), detalle: parrafo(d.detalle, 1000), telefono: texto(d.telefono, 31), // uno más del máximo, como en la reserva
  };
  const hoy = hoyMexico(), fechas = leerFechas(d, (f) => f > hoy); // se paga a más tardar un día antes
  const digitos = c.telefono.replace(/\D/g, "").length;
  const porcentaje = d.porcentaje ?? 50;
  const idioma = d.idioma ?? "es";
  const moneda = typeof d.moneda === "string" && Object.hasOwn(COBRO_MINIMO, d.moneda) ? d.moneda : null;
  const minimo = COBRO_MINIMO[moneda];
  const totalBien = Boolean(moneda) && Number.isSafeInteger(d.total) && d.total >= minimo && d.total <= TOTAL_MAXIMO;
  const anticipo = Math.round((d.total * porcentaje) / 100);
  const saldo = d.total - anticipo;
  // Ni el anticipo ni el saldo pueden quedar por debajo de lo que Stripe acepta cobrar.
  const porcentajeBien = Number.isInteger(porcentaje) && porcentaje >= 10 && porcentaje <= 100
    && (!totalBien || (anticipo >= minimo && (saldo === 0 || saldo >= minimo)));
  const campos = [
    c.nombre.length < 2 && "nombre",
    c.correo && !correoValido(c.correo) && "correo",
    c.telefono && !(digitos >= 8 && digitos <= 15 && c.telefono.length <= 30) && "telefono",
    !fechas && "fecha",
    c.hora && !horaValida(c.hora) && "hora",
    c.lugar.length < 2 && "lugar",
    c.detalle.length < 2 && "detalle",
    !moneda && "moneda",
    !totalBien && "total",
    !porcentajeBien && "porcentaje",
    !IDIOMAS.includes(idioma) && "idioma",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  const ocupadas = await diasOcupados(env, fechas);
  if (ocupadas.length) throw new Falla("fecha_ocupada", 409, { ocupadas });

  const id = aleatorio(16);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO cotizaciones (id, creado, nombre, correo, telefono, fecha, hora, lugar, detalle, moneda, total, anticipo, idioma, fiscal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, ahoraISO(), c.nombre, c.correo, c.telefono, fechas[0], c.hora, c.lugar, c.detalle, moneda, d.total, anticipo, idioma, esObjeto(d.fiscal) ? JSON.stringify(fiscalLimpio(d.fiscal)) : null),
    env.DB.prepare(GUARDAR_DIAS).bind(id, JSON.stringify(fechas)),
  ]);
  return json({ id, url: `${new URL(request.url).origin}/cotizacion/?c=${id}`, fechas, dicho: diasCortos(fechas, idioma) });
});
