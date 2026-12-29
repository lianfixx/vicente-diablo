-- Propuestas de foros, casinos, bares, marcas y disqueras. clave: la genera el navegador en cada intento. datos: lo opcional, en JSON.
-- Se borran solas a los 12 meses de recibidas.
CREATE TABLE propuestas (
  id TEXT PRIMARY KEY,
  clave TEXT NOT NULL UNIQUE,
  creado TEXT NOT NULL,
  para TEXT NOT NULL,
  empresa TEXT NOT NULL,
  ciudad TEXT NOT NULL,
  cuando TEXT NOT NULL,
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL,
  telefono TEXT NOT NULL,
  datos TEXT NOT NULL,
  idioma TEXT NOT NULL,
  atendida TEXT                   -- cuándo se marcó como atendida
);
CREATE INDEX propuestas_creado ON propuestas (creado);

-- Teléfonos que reciben avisos del panel, uno por dispositivo con sesión. Al cerrarse la sesión, el registro se va con ella.
CREATE TABLE avisos (
  endpoint TEXT PRIMARY KEY,      -- dirección del servicio de avisos del navegador
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  nombre TEXT NOT NULL,
  dispositivo TEXT NOT NULL UNIQUE REFERENCES dispositivos (huella) ON DELETE CASCADE,
  creado TEXT NOT NULL
);
