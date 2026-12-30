# Revisión jurídica · 30 de noviembre de 2026, actualizada el 29 de diciembre de 2026

> Las secciones 1 y 2 son la revisión del 30 de noviembre, hecha sobre el sitio anterior; donde citan
> `config.js`, `/contratar`, `/epk` o `sitio/legal/apoyo/` hablan de archivos que ya no existen. Su
> fundamento sigue vigente. La sección 3 recoge lo que cambió con el sitio nuevo y la 4, lo pendiente.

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

## 3. Lo nuevo del 22 de diciembre de 2026

Artículos cotejados el 22/12/2026 en los textos vigentes: LFPC (última reforma DOF 12/12/2025), LFPDPPP
(última reforma DOF 14/11/2025, que solo toca el art. 4), Ley Monetaria y RMF 2026, y en la lista de
negocios restringidos de Stripe (versión del 22/09/2026).

### La propina no es un donativo
- El botón del sitio puede decir «Donar», pero el cobro, el recibo y las condiciones dicen «propina».
- **Fiscal:** solo son deducibles los donativos a donatarias autorizadas (LISR art. 151 fr. III). Las
  condiciones lo dicen en una frase.
- **Stripe** acepta propinas por algo ya prestado, incluido el contenido. Un donativo exige un fin
  benéfico concreto y no se puede recibir a nombre de otra persona. Por eso el texto la define como una
  forma de agradecer la música ya compartida.
- **Reembolso:** 30 días si fue un error. Ninguna ley fija ese plazo para una propina; es un
  compromiso del sitio.

### Precio en dólares
- **LFPC art. 34:** la publicidad y las etiquetas expresan el precio «en moneda nacional», aunque
  además se muestre en otra. La propina la elige quien da y no es el precio de algo, pero el sitio
  ofrece también pesos, y así debe seguir.
- **Ley Monetaria art. 8:** una deuda en moneda extranjera que se paga en México se cumple entregando su
  equivalente en pesos al tipo de cambio del día y lugar del pago.
- **Regla práctica:** los eventos en México se cotizan en pesos. Dólares y euros, solo para eventos
  fuera del país. Si algo para México se paga en dólares o euros, se muestra también el total en
  pesos junto al precio, antes de pagar.
- El monto total con impuestos y cargos se informa antes de pagar (LFPC art. 7 Bis).

### Sistemas Digitales cobra por encargo de Vicente
- **Frente al público** ya se cumple lo básico: el sitio, las condiciones y la página de pago dicen
  quién toca y quién cobra.
- **Regla de Stripe.** Entre los negocios restringidos, que requieren revisión previa, está «Payment
  facilitation and aggregation (including receiving settlement proceeds for goods or services that you
  did not provide, on behalf of one or multiple third-party sellers)». Entre los usos prohibidos está
  cobrar «on behalf of another undisclosed merchant» o por servicios que no se declararon al abrir la
  cuenta. Cobrar las propinas y presentaciones de Vicente en la cuenta de Emi puede caer ahí. Stripe
  podría pedir explicaciones, retener pagos o cerrar la cuenta.
- **Qué hacer antes de cobrar:** describir la actividad tal cual es al activar la cuenta (cobro de
  propinas y presentaciones de un músico, por encargo suyo) y preguntar a Stripe por escrito si la
  acepta. Si dice que no, la salida es que Vicente tenga su propia cuenta, sola o conectada.
- **Entre Emi y Vicente** falta un acuerdo por escrito: qué cobra Sistemas Digitales, qué descuenta,
  cuándo entrega el dinero y quién responde por devoluciones y contracargos.
- **Fiscal** (revisado el 25/12/2026 con las leyes vigentes y la RMF 2026, que rige hasta el 31/12/2026).
  El CFDI lo emite quien presta el servicio: Vicente al cliente, por cada pago, dentro de las 24 horas. Le
  basta estar dado de alta, tener e.firma y usar «Genera tu factura», gratis (regla 2.2.8). Quien cobra por
  su encargo también puede emitirlo a nombre de él con «A cuenta de terceros», si hay contrato (regla
  2.7.1.3). Lo que nadie factura va en un CFDI global (regla 2.7.1.21; LISR art. 113-G fr. V).
- **Por consultar al SAT:** si un sitio de un solo artista cuenta como intermediación (LIVA arts. 1o.-A BIS,
  18-B fr. II y 18-J; criterio 40/IVA/N del Anexo 7) y qué IVA llevan las propinas por internet.
- **La factura de Stripe no es un CFDI.** Lo dicen las condiciones, el contrato y el modelo de cotización.
  La cotización en línea pide avisar antes de pagar si se necesita CFDI, y en español el sitio ya no llama
  «factura» al cobro del saldo, sino «enlace para pagar el saldo».

### Contratación a distancia y cotización en línea
- **Cuándo hay contrato:** cuando el cliente acepta la cotización y se confirma el anticipo. La base
  guarda el momento en que aceptó.
- **Cinco días hábiles para revocar, LFPC art. 56:** cuentan desde el pago. No aplica si el evento es
  dentro de diez días hábiles o menos.
- **Quién ofrece, LFPC art. 76 Bis fr. III:** antes de contratar hay que dar domicilio físico, teléfono y
  un medio para reclamar. El domicilio se escribe en el panel y sale en la reserva, en cada
  cotización y en los textos legales. Mientras no esté, el sitio da la ciudad y ofrece el domicilio a
  quien lo pida, y el panel lo pide antes de encender los cobros.
- **Si Vicente falla, LFPC arts. 92 Bis y 92 Ter:** la bonificación mínima es el 20 % de lo pagado, sin
  perjuicio de los daños. Las condiciones y el contrato decían cosas distintas sobre la pena y los
  daños; ahora dicen lo mismo.

### Datos personales en la base del sitio
- El sitio anterior no guardaba datos. El nuevo guarda en Cloudflare D1 propinas con nombre y mensaje
  opcionales, y cotizaciones con nombre, correo, lugar y pagos. No guarda tarjetas. Para frenar abusos
  guarda por poco tiempo una huella de la dirección IP, no la dirección.
- El aviso cubre todo lo que se escribe en los formularios de la página (LFPDPPP arts. 14 y 15).
- **Encargados** (art. 2 fr. XII): Sistemas Digitales, Cloudflare y Stripe tratan datos por cuenta de
  Vicente. No son transferencias (art. 2 fr. XX).
- **Seguridad, arts. 18 y 19:** el panel solo abre en dispositivos autorizados y las copias de la base no
  van al repositorio. Si hubiera una filtración que afecte de forma significativa a las personas, hay
  que avisarles.
- **Aviso simplificado, art. 16 fr. II:** en la cotización hay una nota junto al correo con responsable,
  finalidad y cómo limitar el uso; en el mensaje de la propina, quién lo lee y cómo pedir que se borre.
  Ambas enlazan el aviso completo. Falta el domicilio completo del responsable (sección 5).

## 4. Lo nuevo del 29 de diciembre de 2026

Artículos cotejados ese día en los textos vigentes de la Cámara de Diputados.

- **Quién vende y dónde (LFPC art. 76 Bis fr. III).** Junto al botón de pagar se dice con quién se contrata,
  su domicilio y quién cobra por su encargo. La página de pago de Stripe también dice quién cobra.
- **Sonido.** Antes de pagar se dice quién lo pone, y queda en el contrato. Sin ese dato no se guardan precios.
- **Total en pesos.** Si el evento es en México y se paga en dólares o euros, se muestra también el total en
  pesos.
- **Cancelaciones.** El panel calcula lo que toca devolver con las mismas reglas de las condiciones: cinco
  días hábiles, más de 30 días, entre 30 y 8, 7 o menos, y lo que nadie puede evitar.
- **Enfermedad o accidente comprobados.** Cuentan como caso fortuito en las condiciones y en el contrato.
- **Imagen y voz (LFDA arts. 87, 118 y 121; reforma del 14/05/2026).** Una grabación profesional, una
  transmisión en vivo o un uso en publicidad se acuerdan antes y por escrito. Nadie puede imitar la voz o la
  imagen de Vicente con inteligencia artificial sin su permiso.
- **Propuestas de negocios (LFPDPPP arts. 15 y 16 fr. II).** El formulario lleva el aviso simplificado. Se
  borran a los 12 meses, igual que las cotizaciones que nadie pagó. El aviso al teléfono no lleva el nombre
  de quien escribe.
- **Personas en Europa.** El aviso de privacidad termina con un resumen en inglés, neerlandés y francés. El
  documento completo sigue en español.
- **Noches fijas.** Tocar cada semana en el mismo lugar, con horario y órdenes del dueño, puede ser relación
  de trabajo aunque el papel diga otra cosa (LFT arts. 20, 21, 304 y 305). La plantilla de contrato es para
  un evento suelto; para una temporada hace falta otra.

- **Medio de contacto (30/12/2026).** La página ya no publica el teléfono personal de Vicente. Las dudas, las
  aclaraciones, las cancelaciones y los derechos sobre los datos se piden en `/contacto/`, que guarda la
  solicitud y la pone en el panel. La ley pide además un teléfono para aclaraciones, así que el panel lo exige
  en Ajustes y avisa si falta antes de encender los cobros.
- **Forma de pago con negocios (LFPC art. 58).** Los descuentos y recargos del cuestionario se aplican parejo a
  quien cumpla la condición, no según quién pregunta.

## 5. Pendientes que no se pueden cerrar desde aquí

1. **Domicilio completo de Vicente** para el aviso y las condiciones (LFPDPPP art. 15 fr. I; LFPC art.
   76 Bis fr. III). Se pregunta en el cuestionario. Las dudas y las
   aclaraciones se reciben en la página, en `/contacto/`. Falta un teléfono de trabajo, que la misma
   fracción III pide; se escribe en el panel (Ajustes, «Contacto y domicilio») y ahí mismo sale.
2. **Quién es Sistemas Digitales.** Falta el nombre de su titular, su domicilio y su régimen fiscal. No se
   inventaron: los da Emi.
3. **Stripe:** confirmar por escrito que acepta cobrar por encargo de Vicente. La cuenta ya está activa
   (sección 3).
4. **Acuerdo entre Emi y Vicente** sobre los cobros, por escrito y con fecha cierta, y las dos consultas al
   SAT de la sección 3. Releer las reglas cuando salga la RMF 2027.
5. **Registro ante Profeco:** la NOM-174-SCFI-2007 exige registrar los contratos de adhesión de
   proveedores de «eventos sociales». No está confirmado que un músico contratado para una fiesta quede
   dentro, ni si es proveedor mercantil (LFPC art. 5; Código de Comercio art. 75 fr. XI). Emi indicó el
   30/11/2026 que se contrata sin contrato firmado, lo que reduce el riesgo, aunque las condiciones
   publicadas podrían considerarse de adhesión. Conviene consultarlo a Profeco.
6. **Anticipo y cancelación:** los porcentajes (50 %, 30 y 7 días) son una propuesta; Vicente los confirma
   en el cuestionario. Si una cotización pide un anticipo mayor al 50 %, cancelar entre 30 y 8 días antes
   cuesta más que la mitad del precio, y con el 100 %, el precio completo.
7. **Reglamento de la LFPDPPP:** revisar si se publica uno nuevo y ajustar el aviso.
