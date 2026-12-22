-- Vicente Diablo · base de datos D1 (Cloudflare). Importes en centavos. Fechas AAAA-MM-DD; momentos en ISO UTC.
CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);

-- Propinas pagadas (las registra el webhook o /api/gracias al comprobar el pago en Stripe).
CREATE TABLE propinas (
  id TEXT PRIMARY KEY,            -- id de la sesión de Checkout
  creado TEXT NOT NULL,
  importe INTEGER NOT NULL,
  moneda TEXT NOT NULL,
  nombre TEXT NOT NULL DEFAULT '',
  mensaje TEXT NOT NULL DEFAULT ''
);
CREATE INDEX propinas_creado ON propinas (creado);

-- Cotizaciones que crea el panel; el id es aleatorio y es la dirección que recibe el cliente.
CREATE TABLE cotizaciones (
  id TEXT PRIMARY KEY,
  creado TEXT NOT NULL,
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL DEFAULT '',
  fecha TEXT NOT NULL,
  hora TEXT NOT NULL DEFAULT '',
  lugar TEXT NOT NULL,
  detalle TEXT NOT NULL,
  moneda TEXT NOT NULL,
  total INTEGER NOT NULL,
  anticipo INTEGER NOT NULL,
  idioma TEXT NOT NULL DEFAULT 'es',
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','apartada','liquidada','cancelada','conflicto')),
  aceptado TEXT,                  -- cuándo aceptó las condiciones
  sesion TEXT,                    -- última sesión de Checkout del anticipo
  pago TEXT,                      -- PaymentIntent del anticipo
  cliente TEXT,                   -- cliente de Stripe
  anticipo_pagado TEXT,
  factura TEXT,                   -- factura de Stripe del saldo
  factura_url TEXT,
  factura_vence TEXT,
  saldo_pagado TEXT
);
-- Una fecha no se puede vender dos veces.
CREATE UNIQUE INDEX cotizaciones_fecha ON cotizaciones (fecha) WHERE estado IN ('apartada','liquidada');

CREATE TABLE bloqueos (fecha TEXT PRIMARY KEY, motivo TEXT NOT NULL DEFAULT '');

-- Presentaciones públicas que se anuncian en el sitio.
CREATE TABLE conciertos (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  hora TEXT NOT NULL DEFAULT '',
  lugar TEXT NOT NULL,
  ciudad TEXT NOT NULL,
  enlace TEXT NOT NULL DEFAULT ''
);

-- Acceso al panel: enlaces de un solo uso y dispositivos con sesión. Solo se guarda la huella SHA-256.
CREATE TABLE accesos (huella TEXT PRIMARY KEY, nombre TEXT NOT NULL, vence TEXT NOT NULL);
CREATE TABLE dispositivos (huella TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, creado TEXT NOT NULL, visto TEXT NOT NULL);

-- Respuestas de Vicente al cuestionario (una sola fila).
CREATE TABLE cuestionario (id INTEGER PRIMARY KEY CHECK (id = 1), respuestas TEXT NOT NULL, actualizado TEXT NOT NULL, terminado TEXT);

-- Freno de abusos: cuenta por huella diaria de la IP y ventana de 10 minutos.
CREATE TABLE ritmo (clave TEXT NOT NULL, ventana INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (clave, ventana));
