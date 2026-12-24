-- Reservas hechas desde el sitio. origen: panel o sitio. clave: la genera el navegador en cada intento de reservar.
ALTER TABLE cotizaciones ADD COLUMN telefono TEXT NOT NULL DEFAULT '';
ALTER TABLE cotizaciones ADD COLUMN origen TEXT NOT NULL DEFAULT 'panel';
ALTER TABLE cotizaciones ADD COLUMN clave TEXT;
-- Lo que se reservó, para comprobar al pagar que ese precio sigue vigente. En las del panel queda vacío.
ALTER TABLE cotizaciones ADD COLUMN region TEXT NOT NULL DEFAULT '';
ALTER TABLE cotizaciones ADD COLUMN formato TEXT NOT NULL DEFAULT '';
ALTER TABLE cotizaciones ADD COLUMN horas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cotizaciones ADD COLUMN musicos INTEGER NOT NULL DEFAULT 0;

-- Un intento es una sola fila mientras siga pendiente; pagada o cancelada, la misma clave puede crear otra.
CREATE UNIQUE INDEX cotizaciones_clave ON cotizaciones (clave) WHERE clave IS NOT NULL AND estado = 'pendiente';
