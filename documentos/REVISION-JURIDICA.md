# Revisión jurídica · 30 de noviembre de 2026

Revisión de los 3 textos legales del sitio publicado y de los 8 documentos del prototipo de Claude
Design (octubre de 2026). Agente: Claude Code. Fundamento verificado el 30/11/2026 en fuentes
oficiales (Cámara de Diputados, DOF, Congreso de Oaxaca, Profeco y documentación de Stripe). Esta es
una revisión de cumplimiento, no un dictamen firmado.

## 1. Resultado

| Documento | Antes | Ahora |
|---|---|---|
| Aviso de privacidad (sitio) | Describía un sistema con servidor, base de datos, reservas con pago y Cloudflare; responsable vacío | Reescrito para el sitio nuevo: `sitio/legal/privacidad/` |
| Condiciones de contratación (sitio) | Reserva inmediata con cobro y cálculo por región, funciones que el sitio no tiene | Reescritas: `sitio/legal/terminos/` |
| Condiciones del apoyo (sitio) | Correctas en lo esencial; destinatario vacío | Ajustadas: `sitio/legal/apoyo/` |
| Aviso simplificado | No existía | Añadido junto al formulario de `/contratar` (art. 16 LFPDPPP) |
| Contrato de presentación (prototipo) | Penas solo contra el cliente, renuncia de fuero, sin revocación | Corregido: `documentos/contrato-presentacion.md` |
| Cotización (prototipo) | Precio «más IVA» | Corregida, total con impuestos: `documentos/cotizacion.md` |
| Política de anticipos y cancelaciones (prototipo) | Documento aparte | Integrada al contrato (cláusulas 12 a 15) y a las condiciones del sitio |
| Rider de hospitalidad (prototipo) | Correcto | Ampliado con la parte técnica: `documentos/rider.md` |
| EPK (prototipo) | Biografía distinta a la publicada | Sustituido por la página `/epk` vigente |
| Aviso de privacidad, términos del sitio y términos de donaciones (prototipo) | Duplicaban los del sitio y hablaban de «donaciones» | Sustituidos por los 3 textos del sitio |

## 2. Cambios y fundamento

### Datos personales — LFPDPPP (DOF 20/03/2025, vigente desde el 21/03/2025)
- **Contenido mínimo del aviso integral, art. 15:**
  - I. identidad y domicilio del responsable;
  - II. datos tratados, señalando los sensibles;
  - III. finalidades, distinguiendo las que requieren consentimiento;
  - IV. opciones para limitar el uso o la divulgación;
  - V. medios para ejercer los derechos ARCO;
  - VI. cómo se comunican los cambios.

  El aviso nuevo cubre las seis. Además incluye la revocación del consentimiento (art. 7, último párrafo) y la cláusula sobre transferencias (art. 35).
- **Aviso simplificado, art. 16 fr. II:** cuando los datos se obtienen por medios electrónicos, debe darse un aviso simplificado con las fracciones I a IV del art. 15 y el lugar donde se consulta el integral. Se añadió en el formulario.
- **Transferencias sin consentimiento, art. 36:**
  - fr. IV y VII: músicos, técnicos y organizador del evento, por ser necesarias para el contrato celebrado en interés del titular y para la relación jurídica;
  - fr. I: autoridades, cuando una ley lo prevea;
  - fr. VI: defensa en juicio.

  Los proveedores que tratan datos por cuenta del responsable (alojamiento y Stripe) son «personas encargadas» (art. 2 fr. XII): no hay transferencia.
- **Derechos ARCO:**
  - requisitos de la solicitud: art. 28;
  - plazos de 20 y 15 días hábiles, ampliables una vez: art. 31 y art. 2 fr. VIII;
  - gratuidad: art. 34;
  - procedimiento ante la Secretaría Anticorrupción y Buen Gobierno: arts. 2 fr. XV y 38 a 40.
- **Datos financieros, art. 7:** requieren consentimiento expreso, salvo las excepciones de los arts. 9 y 36. Aquí aplica el art. 9 fr. IV, porque se requieren para cumplir la relación jurídica (cobro y facturación).
- **Ley anterior:** el aviso ya no cita la ley abrogada de 2010.
- **Reglamento:** no se confirmó si sigue vigente el Reglamento de 2011 ni sus Lineamientos de 2013. Por eso el aviso no se apoya en la figura de la «remisión».

### Protección al consumidor — LFPC (última reforma DOF 12/12/2025)
- **Precio total con impuestos, art. 7 Bis:** está en la cotización y en las condiciones.
- **Comercio electrónico, art. 76 Bis fr. III:** el proveedor debe informar su domicilio, teléfono y medios de reclamación antes de contratar. Los textos los toman de `config.js`.
- **Revocación de 5 días hábiles, art. 56:** aplica a ventas fuera del establecimiento o a distancia, incluidos los servicios (arts. 51 y 53). No aplica si el servicio es dentro de 10 días hábiles o menos. Se incluyó en el contrato y en las condiciones.
- **Servicio no prestado, arts. 92 Bis y 92 Ter:** si no se presta o es deficiente por causa del proveedor, hay bonificación de al menos el 20 % del precio, además de los daños. Se incluyó.
- **Cláusulas que no valen en contratos de adhesión, art. 90:**
  - no hay modificación unilateral;
  - no hay exclusión de responsabilidad;
  - no hay renuncia a la ley ni a la Procuraduría.

  Se quitó la «renuncia a cualquier otro fuero» frente a consumidores.
- **Penas equitativas:** son recíprocas entre artista y cliente (NOM-174-SCFI-2007, num. 5.1.14).

### Código Civil
- **Las penas no exceden la obligación principal:**
  - Oaxaca: arts. 1721 a 1728, en especial 1724;
  - federal: art. 1843.
- **No hay pena en caso fortuito o fuerza mayor:**
  - Oaxaca: arts. 1728 y 1988;
  - federal: arts. 1847 y 2111.

### Derechos de autor — LFDA
- **Regalía por ejecución pública, art. 26 bis:** la paga «quien realice la comunicación o transmisión pública». El contrato la asigna al contratante o al recinto, salvo pacto distinto. La ley no dice expresamente cuál de los dos es; por eso queda por contrato.

### Propinas
- **Deducibilidad:** solo son deducibles los donativos no onerosos a donatarias autorizadas (LISR art. 151 fr. III). La propina no lo es. Se dejó de llamar «donación».
- **Requisito de Stripe:** «a tip must be given for a good or service that has been provided». El texto la define como pago por la música ya compartida.
- **Stripe Payment Links:**
  - permiten que el cliente elija el importe con mínimo y máximo, y redirigir al terminar;
  - «Adaptive Pricing» siempre está activo, por lo que el pagador puede ver su moneda local. Se avisa en las condiciones.

## 3. Pendientes que no se pueden cerrar desde aquí

1. **Datos del responsable** en `sitio/assets/js/config.js` (nombre, domicilio, correo): sin ellos los avisos quedan incompletos (art. 15 fr. I y LFPC art. 76 Bis) y las propinas se mantienen apagadas. El responsable es quien opera el sitio y recibe los pagos; si las propinas entran a una cuenta distinta a la de Vicente, ese titular es quien debe figurar y quien declara el ingreso.
2. **Registro ante Profeco:** la NOM-174-SCFI-2007 exige registrar los contratos de adhesión de proveedores de «eventos sociales». No está confirmado que un músico contratado para una fiesta quede dentro; tampoco si es proveedor mercantil (LFPC art. 5; Código de Comercio art. 75 fr. XI). Conviene consultarlo a Profeco o registrar el contrato de forma preventiva. Actualización 30/11/2026: Emi indicó que las contrataciones se acordarán por separado y sin contrato; las condiciones del sitio ya no exigen contrato firmado (la fecha se aparta al aceptar la cotización por escrito y pagar el anticipo). Sin un contrato tipo, el riesgo de registro se reduce, aunque las condiciones publicadas podrían considerarse de adhesión.
3. **Términos de anticipo y cancelación:** los porcentajes (50 %, 30 y 7 días) son la propuesta del prototipo; Vicente los confirma en el cuestionario.
4. **Fiscal:** la propina cobrada por Stripe es ingreso de quien la recibe. Si se requieren comprobantes, el titular debe estar en un régimen que los emita.
5. **Reglamento de la LFPDPPP:** revisar si se publica uno nuevo y ajustar el aviso.
