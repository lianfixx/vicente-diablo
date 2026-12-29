/*
 * Vicente Diablo · avisos al teléfono de quien usa el panel (Web Push), directo al servicio de cada navegador y sin terceros.
 *
 * El contenido viaja cifrado para ese teléfono (RFC 8291 y 8188, aes128gcm) y la solicitud va firmada (VAPID, RFC 8292, ES256).
 * El par de llaves se genera una sola vez y vive en el ajuste `avisos_llaves`: ninguna respuesta lleva la privada.
 */

/** A quién puede escribirle el servicio de avisos si algo va mal: el sitio, no un correo. */
const CONTACTO = "https://vicente-diablo.pages.dev";
/** Con el teléfono apagado, el servicio guarda el aviso hasta tres días. */
const GUARDAR = 3 * 86_400;
const ESPERA = 8000;
/** Cuántos teléfonos a la vez: Cloudflare permite 50 llamadas por solicitud y un pago ya puede gastar unas 40. */
export const TELEFONOS = 8;

/* ---------- base64url ---------- */
const texto = new TextEncoder();
const a64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const de64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const junta = (...partes) => new Uint8Array(partes.flatMap((p) => [...p]));

/* ---------- registros ---------- */

/** Servicios de avisos de Chrome y Android, Firefox, Apple y Windows. A cualquier otra dirección no se le manda nada. */
const SERVICIOS = /^(fcm\.googleapis\.com|web\.push\.apple\.com|([\w-]+\.)+push\.services\.mozilla\.com|([\w-]+\.)+notify\.windows\.com)$/;
function direccionValida(v) {
  if (typeof v !== "string" || v.length > 1000) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && SERVICIOS.test(u.hostname);
  } catch {
    return false;
  }
}
const bytesDe = (v) => { try { return de64(v); } catch { return []; } };
const llavePublica = (bytes) => crypto.subtle.importKey("raw", bytes, { name: "ECDH", namedCurve: "P-256" }, true, []);

/** Copia limpia de lo que da el navegador al registrarse, o null si algo no vale. */
export async function registroValido({ endpoint, p256dh, auth }) {
  if (!direccionValida(endpoint) || typeof p256dh !== "string" || typeof auth !== "string") return null;
  const [punto, secreto] = [bytesDe(p256dh), bytesDe(auth)];
  if (punto.length !== 65 || secreto.length !== 16) return null;
  try { await llavePublica(punto); } catch { return null; } // 65 bytes que no son un punto de la curva
  return { endpoint: new URL(endpoint).href, p256dh: a64(punto), auth: a64(secreto) };
}

/* ---------- cifrado ---------- */

async function derivar(material, sal, info, bytes) {
  const llave = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, llave, bytes * 8));
}

/** Cifra un mensaje para un teléfono, en un solo bloque. La sal y el par de un solo uso se pueden dar para comprobarlo con el ejemplo del RFC 8291. */
export async function cifrar(mensaje, { p256dh, auth }, { sal = crypto.getRandomValues(new Uint8Array(16)), par } = {}) {
  par ||= await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const suya = de64(p256dh), mia = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await llavePublica(suya) }, par.privateKey, 256));
  const material = await derivar(comun, de64(auth), junta(texto.encode("WebPush: info\0"), suya, mia), 32);
  const llave = await derivar(material, sal, texto.encode("Content-Encoding: aes128gcm\0"), 16);
  const vez = await derivar(material, sal, texto.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", llave, "AES-GCM", false, ["encrypt"]);
  // El 2 marca el último bloque.
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv: vez }, aes, junta(texto.encode(mensaje), [2]));
  // Cabecera: sal, tamaño de bloque (4096), largo de la llave y la llave pública de un solo uso.
  return junta(sal, [0, 0, 16, 0, mia.length], mia, new Uint8Array(cifrado));
}

/* ---------- firma ---------- */

/** El par de llaves del sitio; la primera vez lo crea. Si dos solicitudes lo crean a la vez, las dos usan el que quedó guardado. */
async function llavesDelSitio(env) {
  const leer = async () => JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'avisos_llaves'").first())?.valor || "null");
  const guardadas = await leer();
  if (guardadas) return guardadas;
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey("jwk", par.privateKey);
  const nuevas = JSON.stringify({ publica: a64(await crypto.subtle.exportKey("raw", par.publicKey)), privada: { kty, crv, x, y, d } });
  await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES ('avisos_llaves', ?) ON CONFLICT (clave) DO NOTHING").bind(nuevas).run();
  return leer();
}

/** La llave que el navegador necesita para registrarse. Es la única que sale de aquí. */
export const llaveDeAvisos = async (env) => (await llavesDelSitio(env)).publica;

/** Cabecera Authorization para un servicio de avisos; vale 12 horas. */
export async function firmar({ publica, privada }, endpoint, ahora = Date.now()) {
  const parte = (o) => a64(texto.encode(JSON.stringify(o)));
  const cuerpo = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 43_200, sub: CONTACTO })}`;
  const llave = await crypto.subtle.importKey("jwk", privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, llave, texto.encode(cuerpo));
  return `vapid t=${cuerpo}.${a64(firma)}, k=${publica}`;
}

/* ---------- envío ---------- */

const recorta = (v, max) => [...String(v ?? "")].slice(0, max).join("");

/**
 * Manda un aviso a un teléfono: «enviado», «baja» si ya no existe (y se borra su registro) o «falla». La dirección no se anota
 * en el registro de errores: quien la tenga podría escribirle a ese teléfono.
 */
export async function mandarA(env, registro, { tipo, titulo, texto: cuerpo, ruta }, llaves = llavesDelSitio(env)) {
  const servicio = new URL(registro.endpoint).hostname;
  try {
    const aviso = JSON.stringify({ tipo: tipo || "", titulo: recorta(titulo, 200), texto: recorta(cuerpo, 300), ruta: recorta(ruta || "#hoy", 120) });
    const r = await fetch(registro.endpoint, {
      method: "POST",
      headers: {
        Authorization: await firmar(await llaves, registro.endpoint),
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(GUARDAR), Urgency: "high",
      },
      body: await cifrar(aviso, registro),
      redirect: "manual",
      signal: AbortSignal.timeout(ESPERA),
    });
    await r.body?.cancel();
    if (r.status === 404 || r.status === 410) {
      await env.DB.prepare("DELETE FROM avisos WHERE endpoint = ?").bind(registro.endpoint).run();
      return "baja";
    }
    if (r.ok) return "enviado";
    console.error(`El aviso no salió: ${servicio} respondió ${r.status}`);
  } catch (e) {
    console.error(`El aviso no salió: ${servicio}, ${e?.name}`);
  }
  return "falla";
}

/**
 * Avisa a todos los teléfonos registrados. Nunca lanza un error: un aviso que no sale no debe romper lo que lo pidió.
 * `ruta` es el apartado del panel que se abre al tocarlo, por ejemplo «#contratos».
 */
export async function avisar(env, aviso) {
  try {
    // Quien lleva un año sin abrir el panel ya no tiene acceso, aunque su sesión siga anotada.
    const { results } = await env.DB.prepare(
      `SELECT a.endpoint, a.p256dh, a.auth FROM avisos a JOIN dispositivos d ON d.huella = a.dispositivo WHERE d.visto >= ? ORDER BY a.creado LIMIT ${TELEFONOS}`,
    ).bind(new Date(Date.now() - 365 * 86_400_000).toISOString()).all();
    if (!results.length) return;
    const llaves = await llavesDelSitio(env);
    await Promise.all(results.map((r) => mandarA(env, r, aviso, llaves)));
  } catch (e) {
    console.error(e?.message);
  }
}
