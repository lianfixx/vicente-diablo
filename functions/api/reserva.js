/*
 * POST /api/reserva · reserva desde la portada: guarda la fila y abre la página de pago del 50 %.
 *
 * El precio sale del panel; `total`, `horas` y `musicos` son lo que la persona vio y solo se comparan. `clave` identifica
 * el intento: un doble clic o volver y corregir algo no crea otra reserva ni deja dos páginas de pago abiertas.
 */
import { exigirAbierto } from "../_estado.js";
import { ritmo } from "../_ritmo.js";
import { idiomaValido } from "../_stripe.js";
import { tarifasVigentes, precioEn, anticipoDe, describir, REGIONES, FORMATOS, MONEDAS, MINIMO_DIAS, MAXIMO_DIAS } from "../_tarifas.js";
import { fechaCerrada, CERRADA_NUEVA } from "../_agenda.js";
import { buscar, desdeAbiertas, limpiarReservas, PAGINAS } from "../_cotizacion.js";
import { abrirAnticipo, cerrarAnterior, conStripe } from "../_pago.js";
import { json, manejar, exigirMismoSitio, leerJSON, texto, limpiarCorreo, correoValido, horaValida, fechaReal, hoyMexico, sumarDias, ahoraISO, aleatorio, enSegundoPlano, Falla } from "../_util.js";

/** Una página de pago abierta hace menos de esto se aprovecha: todavía le quedan 20 minutos. */
const REUSAR = 10 * 60_000;
/** Lo que la persona puede cambiar entre un intento y otro. */
const CAMPOS = ["nombre", "correo", "telefono", "fecha", "hora", "lugar", "region", "formato", "horas", "musicos", "sonido", "detalle", "moneda", "total", "anticipo", "idioma"];

export const onRequestPost = manejar(async (contexto) => {
  const { request, env } = contexto;
  exigirMismoSitio(request);
  const tarifas = tarifasVigentes(env, await exigirAbierto(env));
  if (!tarifas) throw new Falla("cerrado", 503);
  await ritmo(request, env, "reserva");
  const d = await leerJSON(request);
  if (d.sitio) throw new Falla("solicitud", 400); // campo oculto: solo lo llenan los robots

  const idioma = idiomaValido(d.idioma);
  const [region, formato, moneda] = [[REGIONES, d.region], [FORMATOS, d.formato], [MONEDAS, d.moneda]].map(([lista, v]) => (lista.includes(v) ? v : null));
  const total = region && formato && moneda ? precioEn(tarifas, region, formato, moneda) : null;
  const ofrecido = !region || !formato || tarifas.precios[region][formato] !== null;
  const [nombre, lugar, hora, correo] = [texto(d.nombre, 80), texto(d.lugar, 160), texto(d.hora, 5), limpiarCorreo(d.correo)];
  const telefono = texto(d.telefono, 31); // uno más del máximo: recortarlo guardaría un número equivocado
  const digitos = telefono.replace(/\D/g, "").length;
  const campos = [
    !region && "region",
    !(formato && ofrecido) && "formato",
    !moneda && "moneda",
    !fechaReal(d.fecha) && "fecha",
    hora && !horaValida(hora) && "hora",
    lugar.length < 2 && "lugar",
    nombre.length < 2 && "nombre",
    !correoValido(correo) && "correo",
    !(digitos >= 8 && digitos <= 15 && telefono.length <= 30) && "telefono",
    d.acepto !== true && "acepto",
  ].filter(Boolean);
  if (campos.length) throw new Falla("datos", 422, { campos });
  // Vicente cambió el precio o lo que incluye con la página abierta: se le enseña lo nuevo antes de cobrar.
  const { horas, musicos } = tarifas.formatos[formato], { sonido } = tarifas;
  const cambio = (visto, vigente) => visto !== undefined && visto !== vigente;
  if (d.total !== total || cambio(d.horas, horas) || cambio(d.musicos, musicos) || cambio(d.sonido, sonido)) throw new Falla("precio", 409, { total, horas, musicos, sonido });
  const hoy = hoyMexico();
  if (d.fecha < sumarDias(hoy, MINIMO_DIAS) || d.fecha > sumarDias(hoy, MAXIMO_DIAS)) throw new Falla("fecha_fuera", 409);

  const datos = {
    nombre, correo, telefono, fecha: d.fecha, hora, lugar, region, formato, horas, musicos, sonido,
    detalle: describir(idioma, { region, formato, horas, musicos, sonido }), moneda, total, anticipo: anticipoDe(total), idioma,
  };
  const clave = typeof d.clave === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(d.clave) ? d.clave : null;
  return json(await conStripe(() => reservar(contexto, datos, clave)));
});

/** Crea la fila o retoma la del mismo intento, y devuelve su página de pago. */
async function reservar(contexto, datos, clave) {
  const { env } = contexto;
  const valores = CAMPOS.map((k) => datos[k]);
  // Se repite solo si en medio se ocupó el día u otra solicitud del mismo intento cambió la fila.
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const previa = clave && (await env.DB.prepare("SELECT * FROM cotizaciones WHERE clave = ? AND estado = 'pendiente'").bind(clave).first());
    const pagina = previa?.sesion ? await buscar(env, `/v1/checkout/sessions/${previa.sesion}`) : null;
    // Primero lo ya pagado; cambiar la fila con un pago hecho apartaría otro día.
    if (pagina?.status === "complete") await cerrarAnterior(contexto, previa);
    // Volvió con «Atrás» después de pagar: el día está ocupado por su propia reserva.
    if (!previa && clave && (await env.DB.prepare("SELECT 1 AS si FROM cotizaciones WHERE clave = ? AND fecha = ? AND pago IS NOT NULL AND estado <> 'cancelada'").bind(clave, datos.fecha).first())) throw new Falla("pagada", 409);
    if (await fechaCerrada(env, datos.fecha, datos.region)) throw new Falla("fecha_ocupada", 409);

    let fila;
    if (!previa) {
      await hacerLugar(contexto);
      fila = await env.DB.prepare(
        `INSERT INTO cotizaciones (id, creado, origen, clave, ${CAMPOS.join(", ")}) SELECT ?3, ?4, 'sitio', ?5, ${CAMPOS.map((_, i) => `?${i + 6}`).join(", ")}
         WHERE NOT ${CERRADA_NUEVA} ON CONFLICT DO NOTHING RETURNING *`,
      ).bind(datos.fecha, datos.region, aleatorio(16), ahoraISO(), clave, ...valores).first();
    } else if (CAMPOS.every((k) => previa[k] === datos[k])) {
      // Cerrarla dejaría sin página a quien ya va en camino a pagar por el primer clic.
      if (pagina?.status === "open" && Date.now() - Date.parse(previa.aceptado) < REUSAR) return { url: pagina.url, id: previa.id };
      fila = previa;
    } else {
      await cerrarAnterior(contexto, previa);
      fila = await env.DB.prepare(
        `UPDATE cotizaciones SET ${CAMPOS.map((k, i) => `${k} = ?${i + 5}`).join(", ")}, sesion = NULL, aceptado = NULL, condiciones = NULL
         WHERE id = ?3 AND estado = 'pendiente' AND sesion IS ?4 AND NOT ${CERRADA_NUEVA} RETURNING *`,
      ).bind(datos.fecha, datos.region, previa.id, previa.sesion, ...valores).first();
    }
    if (fila) return { url: await abrirAnticipo(contexto, fila, datos.correo), id: fila.id };
  }
  throw new Falla("estado", 409);
}

/**
 * Antes de guardar una reserva nueva: borra las que ya nadie usa y corta con 429 «lleno» si hay demasiadas recientes sin
 * pagar en todo el sitio. Sin ese tope, un abuso desde muchas redes llenaría la cuenta de Stripe y el panel.
 */
async function hacerLugar(contexto) {
  const { request, env } = contexto;
  const fondo = enSegundoPlano(contexto);
  fondo(limpiarReservas(env, new URL(request.url).origin, fondo));
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM cotizaciones WHERE origen = 'sitio' AND estado = 'pendiente' AND (creado >= ?1 OR aceptado >= ?1)").bind(desdeAbiertas()).first();
  if (n >= PAGINAS) throw new Falla("lleno", 429);
}
