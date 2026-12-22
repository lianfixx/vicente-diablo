/*
 * Vicente Diablo · acceso al panel sin contraseñas: enlace de un solo uso (24 h) → cookie de 180 días.
 * Enlaces y sesiones son 32 bytes aleatorios; en D1 solo se guarda su huella SHA-256.
 */
import { aleatorio, huella, ahoraISO, Falla } from "./_util.js";

const DIAS = 180;
const HORAS_ENLACE = 24;
const enMs = (dias) => dias * 86_400_000;

/** En http://localhost no hay cookies Secure: se usa otro nombre, solo para pruebas. */
function cookieDe(url) {
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  return local ? { nombre: "vd", seguro: "" } : { nombre: "__Host-vd", seguro: " Secure;" };
}

export function ponerCookie(url, token) {
  const { nombre, seguro } = cookieDe(url);
  return `${nombre}=${token}; Path=/; Max-Age=${token ? DIAS * 86_400 : 0}; HttpOnly;${seguro} SameSite=Strict`;
}

function leerCookie(request, url) {
  const { nombre } = cookieDe(url);
  const par = (request.headers.get("Cookie") || "").split(";").map((p) => p.trim()).find((p) => p.startsWith(`${nombre}=`));
  const token = par?.slice(nombre.length + 1) || "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

/** Crea un enlace de un solo uso y limpia los vencidos. */
export async function crearEnlace(env, origen, nombre) {
  const token = aleatorio(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM accesos WHERE vence < ?").bind(ahoraISO()),
    env.DB.prepare("INSERT INTO accesos (huella, nombre, vence) VALUES (?, ?, ?)")
      .bind(await huella(token), nombre, new Date(Date.now() + HORAS_ENLACE * 3_600_000).toISOString()),
  ]);
  return `${origen}/panel/#${token}`;
}

/** Registra el dispositivo y gasta el enlace, todo o nada: dos usos a la vez no ganan ambos y un fallo no lo gasta. */
export async function usarEnlace(env, token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const enlace = await huella(token);
  const sesion = aleatorio(32);
  const [alta] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO dispositivos (huella, id, nombre, creado, visto)
       SELECT ?1, ?2, nombre, ?3, ?3 FROM accesos WHERE huella = ?4 AND vence >= ?3 RETURNING id`,
    ).bind(await huella(sesion), aleatorio(9), ahoraISO(), enlace),
    env.DB.prepare("DELETE FROM accesos WHERE huella = ?").bind(enlace),
  ]);
  return alta.results.length ? sesion : null;
}

/**
 * Cierra la sesión de un dispositivo, siempre que quede otro vigente: sin ninguno nadie podría volver a entrar.
 * Con `enlaces` también anula los que nadie ha usado, porque pudo crearlos ese dispositivo.
 */
export async function quitarDispositivo(env, id, { enlaces = false } = {}) {
  const pasos = [
    env.DB.prepare("DELETE FROM dispositivos WHERE id = ?1 AND EXISTS (SELECT 1 FROM dispositivos WHERE id <> ?1 AND visto >= ?2)")
      .bind(id, new Date(Date.now() - enMs(DIAS)).toISOString()),
    env.DB.prepare("SELECT 1 AS si FROM dispositivos WHERE id = ?").bind(id),
  ];
  if (enlaces) pasos.push(env.DB.prepare("DELETE FROM accesos WHERE NOT EXISTS (SELECT 1 FROM dispositivos WHERE id = ?)").bind(id));
  const [, sigue] = await env.DB.batch(pasos);
  if (sigue.results.length) throw new Falla("ultimo", 409);
}

/**
 * Dispositivo de esta solicitud o null. `renovar` trae la cookie nueva cuando toca extender la sesión:
 * «visto» se escribe como mucho una vez al día y la sesión vence a los 180 días sin usarse.
 */
export async function dispositivoDe(request, env, url) {
  const token = leerCookie(request, url);
  if (!token) return null;
  const d = await env.DB.prepare("SELECT huella, id, nombre, visto FROM dispositivos WHERE huella = ?").bind(await huella(token)).first();
  if (!d) return null;
  const sinUso = Date.now() - Date.parse(d.visto);
  if (sinUso > enMs(DIAS)) {
    await env.DB.prepare("DELETE FROM dispositivos WHERE huella = ?").bind(d.huella).run();
    return null;
  }
  let renovar = null;
  if (sinUso > enMs(1)) {
    await env.DB.prepare("UPDATE dispositivos SET visto = ? WHERE huella = ?").bind(ahoraISO(), d.huella).run();
    renovar = ponerCookie(url, token);
  }
  return { id: d.id, nombre: d.nombre, renovar };
}
