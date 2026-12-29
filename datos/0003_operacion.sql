-- Operación diaria: temporada en Europa, devoluciones, reclamaciones, recordatorios del saldo y cancelaciones de última hora.

-- Zona en la que ese día sí se puede reservar en línea: 'europa' cuando Vicente está allá. Vacío: cerrado para todos.
ALTER TABLE bloqueos ADD COLUMN abierto TEXT NOT NULL DEFAULT '';

-- Lo que pasa con una propina después de pagarse. Stripe avisa con el id del pago, no con el de la sesión.
ALTER TABLE propinas ADD COLUMN pago TEXT;                          -- PaymentIntent
ALTER TABLE propinas ADD COLUMN devuelto INTEGER NOT NULL DEFAULT 0; -- total devuelto, en centavos
ALTER TABLE propinas ADD COLUMN devuelto_el TEXT;                   -- última devolución
ALTER TABLE propinas ADD COLUMN disputa TEXT;                       -- id de la reclamación en Stripe
ALTER TABLE propinas ADD COLUMN disputa_estado TEXT;                -- tal como lo dice Stripe
ALTER TABLE propinas ADD COLUMN disputa_vence TEXT;                 -- último día para contestarla
CREATE INDEX propinas_pago ON propinas (pago);

-- Lo mismo en un contrato, que puede tener dos pagos: el anticipo y el saldo.
ALTER TABLE cotizaciones ADD COLUMN devuelto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cotizaciones ADD COLUMN disputa TEXT;
ALTER TABLE cotizaciones ADD COLUMN disputa_estado TEXT;
ALTER TABLE cotizaciones ADD COLUMN disputa_vence TEXT;
ALTER TABLE cotizaciones ADD COLUMN saldo_pago TEXT;                -- PaymentIntent del saldo; se guarda si Stripe avisa algo de él
ALTER TABLE cotizaciones ADD COLUMN saldo_devuelto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cotizaciones ADD COLUMN saldo_disputa TEXT;
ALTER TABLE cotizaciones ADD COLUMN saldo_disputa_estado TEXT;
ALTER TABLE cotizaciones ADD COLUMN saldo_disputa_vence TEXT;
ALTER TABLE cotizaciones ADD COLUMN devuelto_el TEXT;               -- última devolución de cualquiera de los dos
CREATE INDEX cotizaciones_pago ON cotizaciones (pago);
CREATE INDEX cotizaciones_saldo_pago ON cotizaciones (saldo_pago);

ALTER TABLE cotizaciones ADD COLUMN sonido TEXT NOT NULL DEFAULT '';       -- quién pone el sonido: incluido, aparte o cliente; vacío si no se dijo
ALTER TABLE cotizaciones ADD COLUMN condiciones TEXT;               -- versión de las condiciones que aceptó (AAAA-MM-DD)
ALTER TABLE cotizaciones ADD COLUMN recordado INTEGER;              -- días que faltaban para vencer en el último correo de la factura
ALTER TABLE cotizaciones ADD COLUMN factura_fallo TEXT;             -- desde cuándo no sale la factura; vacío si salió
ALTER TABLE cotizaciones ADD COLUMN por_cobrar INTEGER NOT NULL DEFAULT 0; -- cancelada a última hora, con el saldo por cobrar
ALTER TABLE cotizaciones ADD COLUMN cancelo TEXT NOT NULL DEFAULT '';      -- cliente, vicente o nadie (fuerza mayor)
ALTER TABLE cotizaciones ADD COLUMN por_devolver INTEGER NOT NULL DEFAULT 0; -- cancelada: cuánto tiene que quedar devuelto en total
ALTER TABLE cotizaciones ADD COLUMN compensar INTEGER NOT NULL DEFAULT 0;  -- lo que además se le paga si canceló Vicente
