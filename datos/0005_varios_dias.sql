-- Contratos de varios días y datos para la factura.

-- Los días además del primero, que sigue en cotizaciones.fecha. Una contratación tiene un solo total, un anticipo y un saldo.
CREATE TABLE cotizacion_dias (
  cotizacion TEXT NOT NULL REFERENCES cotizaciones (id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,
  PRIMARY KEY (cotizacion, fecha)
);
CREATE INDEX cotizacion_dias_fecha ON cotizacion_dias (fecha);

ALTER TABLE cotizaciones ADD COLUMN movido TEXT;                    -- marca del último cambio de días, hora o lugar: dos cambios a la vez no se mezclan
ALTER TABLE cotizaciones ADD COLUMN fiscal TEXT;                    -- pidió factura: sus datos, en JSON; vacío si no la pidió
