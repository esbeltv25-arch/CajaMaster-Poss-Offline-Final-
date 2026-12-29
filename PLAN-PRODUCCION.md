# Plan para terminar CajaMaster y sacar la APK de producción

Marca cada punto con `[x]` cuando esté comprobado. Si algo falla, anota qué pasó (con captura si puedes) y lo arreglamos antes de seguir.

---

## Fase 1 — Revisión completa en el teléfono (tú)

Hazla en la **versión 1.6.79**: Ajustes debe mostrar «1.6.79». Si no, cierra la app del todo y ábrela para que se actualice.

### Ventas y caja
- [x] **Venta en efectivo** con cambio; el recibo se ve bien. ✅ 14/12 (ticket #36: 2.000, entregó 15.000, cambio 13.000)
- [x] **Venta por Transfermóvil** (marcar pagado). ✅ 14/12: QR con importe, datos para dictar, transferencia real en Cuba (llegó el SMS), «Registrar pendiente» → «Marcar pagado». *(Falta: que en Cuba paguen escaneando el QR, y probar EnZona.)*
- [x] **Venta mixta** (parte efectivo, parte transferencia). ✅ 15/12 (ticket #41 en 1.6.42: «Pagado en efectivo 5.000» + «Por transferencia 15.000 PENDIENTE», total «TOTAL A PAGAR»; tras «Marcar pagado»: «TOTAL PAGADO», COMPLETADO)
- [x] **Venta en USD** (u otra moneda): se convierte a CUP con la tasa del día. ✅ 15/12 (ticket #42: 1.000 CUP = USD 1,03 a 970, entregó USD 5,00, cambio USD 3,97; la tasa coincide con elTOQUE). En 1.6.43 la app ignora tasas absurdas de elTOQUE (ese día MLC = 18 CUP) y avisa; en 1.6.44, si la tasa en uso ya era mala (MLC 35,21), se marca en rojo y no deja cobrar en MLC hasta ponerla en «Manual».
- [x] **Recibo**: compartir por WhatsApp, Telegram y PDF. ✅ 14/12 *(imprimir queda pendiente hasta tener impresora)*
- [x] **Mesas / cuentas abiertas**: abrir una cuenta, añadir productos, cobrarla. ✅ 14/12 (Mesa 2, ticket #36)
- [x] **Anular una venta** desde el historial (🧾): pide motivo, devuelve el producto al stock, el recibo pone «ANULADA» y deja de contar en el cierre. Con usuarios, solo el administrador puede anular. ✅ 15/12 (ticket #38: motivo, «VENTA ANULADA» en el recibo y «Devolución (+) 33 → 34» en el Kardex)

### Inventario
- [x] **Crear un producto con foto** (cámara). ✅ 14/12 (Beer Socks)
- [x] **Entrada de mercancía** con costo y **merma**. ✅ 14/12 (lote L001 + baja como merma)
- [x] **Aviso de stock bajo**. ✅ 15/12 (Audífonos umbral 5: al vender 6→5 sonó, vibró, aviso «Stock Crítico», campana 1, Centro de Alertas y «Stock Bajo (1)» en STOCK). En 1.6.45 la alerta de prueba ya no usa un producto real. *(Falta: notificación del sistema Android con la app cerrada.)*
- [x] **Escáner con la cámara (1.6.36)**: el producto se añade una sola vez; para sumar otro, apartar y volver a enfocar. ✅ 14/12
- [x] **Código desconocido → «Crear producto»** con el código ya escrito. ✅ 14/12
- [x] ➡️ **Pistola lectora USB/Bluetooth**: revisada y probada con una pistola simulada (1.6.61). Se probará en la tienda: ver «Pendiente en el sitio» al final de la Fase 1.
- [x] **Caducidad y lote (1.6.37)**: entrada con fecha y lote, aviso «Productos por vencer», lista y «Dar de baja» como merma. ✅ 14/12

### Cierre, informes y ONAT
- [x] **Cierre de caja (Z)** con efectivo contado y descuadre; PDF. Al cerrar **no** debe abrirse «compartir»: la copia se guarda sola en Documentos. ✅ 14/12 (contado y diferencia, PDF, y no se abrió «compartir»)
- [x] El **Z por WhatsApp** dice lo mismo que la pantalla: Fondo + Ventas en efectivo − Gastos de la caja = **Debe haber en la caja**. ✅ 14/12 (1.000 + 27.000 = 28.000, igual que la pantalla; el turno marca los dos días)
- [x] El Z muestra el **movimiento del inventario del turno** (había, entró, vendido, merma, queda). ✅ 14/12 (Beer Socks: 0 + 23 − 3 = 20)
- [x] **Cierre olvidado (1.6.38)**: si pasa la medianoche sin cerrar, sale el aviso y el Z incluye las ventas pendientes. ✅ 14/12: «Este turno viene del jueves, 10/12, 19:55 y no se cerró», 3 tickets (el del 10/12 + #36 + #37) = 47.000, efectivo 27.000 + fondo 1.000 = 28.000. *(Falta el caso real en Cuba y el aviso en CAJA.)*
- [x] **Exportar el Cierre Z a Excel** y abrirlo (es el que nunca se confirmó en un teléfono). ✅ 15/12 (Z de La Bodeguita de las 12:25 exportado desde el móvil: columnas y tildes bien, datos fiscales, caja cuadrada, venta anulada #38). Arreglado en 1.6.46: sin «ISO-POS»; en 1.6.47: las ventas reenviadas por la Caja Central ya no salen como ajuste en el Kardex ni inflan «Había al empezar».
- [x] **IPV** de un período: PDF y Excel. ✅ 15/12 (diciembre en 1.6.50: final 17/34/14/13/11 = 89 u y 669.500 CUP a costo, igual que el inventario del Z de las 12:25; vendido 383.000 = 303.000 efectivo + 80.000 transferencias). Arreglos por el camino: 1.6.48–1.6.49 (productos creados en otro equipo), 1.6.50 (botones PDF/Excel en el móvil), 1.6.51 (Excel con NIT, licencia y cuenta fiscal).
- [x] **Gastos**: anotar uno con comprobante y otro sin él. ✅ 15/12 (Z de las 14:54: fondo 1.000 + ventas en efectivo 28.000 − «Gastos pagados de la caja» 500 = 28.500, contado 28.500, cuadra; inventario 89 − 4 = 85 u y 669.500 − 19.500 = 650.000 CUP). *(Con/sin comprobante se comprueba en el RIG: aviso del 80 %.)*
- [x] **Registro de Ingresos y Gastos (RIG)** del mes: PDF y Excel; aviso del 80 % de comprobantes; límite anual TCP. ✅ 15/12 (diciembre: ingresos 411.000 = IPV 383.000 + 28.000 del Z de las 14:54; el 15/12 = 131.000 + 0 + 28.000 = 159.000 (119.000 efectivo + 40.000 transferencia); gastos 360.500, de ellos 352.500 de compras de mercancía; comprobantes 81 % sobre los gastos que no son mercancía, cumple el 80 %; el anexo trae la foto del Hielo). *(El límite anual TCP sale solo en la pantalla del RIG, no en el PDF: falta mirarlo ahí.)*

### Seguridad y datos
- [x] ✅ **Usuarios con PIN**: crear un vendedor, cambiar de turno, bloqueo automático. *(✅ 15/12: al cerrar el turno sale «Turno cerrado» y luego pide el PIN (1.6.41); vendedor Pedro creado, turno de 15:06 a 15:07 con 2 tickets y 35.000, PIN incorrecto rechazado. Arreglado en 1.6.52: el vendedor veía Ajustes, IPVE y costos → ahora no; Stock en solo lectura; espera tras 5 PIN incorrectos. ✅ en el teléfono 15/12: Pedro solo ve CAJA, STOCK, ENVÍOS y CIERRE; Stock en «Modo vendedor» sin costos; «Te quedan 2 intentos». En 1.6.53 el vendedor tampoco da de baja lotes ni cambia o borra gastos. ✅ 17/12 con 1.6.58: el bloqueo automático por tiempo funciona (1 min sin tocar → pide PIN; también al volver a la app; también con el vendedor Pedro).)*
- [x] **Registro de auditoría** (Ajustes): pone «✓ Íntegro»; exportar a Excel. ✅ 15/12 («✓ Íntegro · 34 registros»; el Excel trae las pruebas #31 cambio de precio de Gafas 20.000 → 21.000, #32 merma −1 u, #33 ticket #51 anulado, #34 gasto borrado, todo a nombre de Esbell, y el cierre de Pedro #30 a su nombre). En 1.6.53 también anota usuarios, cambios de PIN y PIN bloqueado, y las fechas van en dd/mm.
- [x] **Datos fiscales** ✅ 14/12 en pantalla, PDF, WhatsApp y Telegram *(impresora pendiente)* (titular, NIT, licencia, cuenta fiscal, régimen, dirección, teléfono, correo) salen en el recibo: pantalla, PDF, WhatsApp, Telegram e impresora. El régimen sale cuando lo eliges en Gastos → RIG.
- [x] **Aviso de vencimiento de la licencia** (poner una fecha cercana para probar). ✅ Comprobado antes por el usuario con una fecha de prueba: salió el aviso amarillo y, al pasar la fecha, el rojo «venció hace N días». *(Al pasar a producción: poner la fecha real o dejarla vacía.)*
- [x] ✅ **Paso a la base de datos interna (1.6.4)**: al actualizar, todos tus productos, fotos, ventas y cierres siguen ahí; «Información del equipo» → «Almacén de datos» dice «Base de datos interna». **Haz una copia de seguridad antes de actualizar.** *(21/12: «Base de datos interna · 297 KB · sin límite práctico», 5 de 5 fotos, 59 ventas / 24 cierres.)*
- [x] **Copia de seguridad**: crearla, enviártela y **restaurarla** en otro teléfono o tras borrar datos. Es crítica para pasar a producción. ✅ 15/12: restaurada en el teléfono de la colaboradora en Brasil (1.6.53). Salieron los usuarios Esbell y Pedro con sus PIN (Pedro solo ve CAJA, STOCK, ENVÍOS y CIERRE), los 5 productos con sus fotos y existencias (Gafas 9, Beer Socks 13, Audífonos 32, Teléfono 13, Ratón 13), 51 tickets y la auditoría «✓ Íntegro». Venta nueva #52 con recibo y datos fiscales. Arreglado en 1.6.54: tras restaurar, el aviso de elTOQUE decía que la tasa buena (MLC 698) «tampoco es buena». Arreglado en 1.6.55: al volver a sus propios datos (copia sin usuarios), se quedaban Esbell y Pedro; ahora el teléfono queda sin usuarios, como en su copia.
- [x] ✅ **Información del equipo** (Ajustes): se ve el modelo y Android; «WhatsApp» la envía. Pídesela a cada persona que pruebe en otro teléfono. *(21/12: SM-S928B, Android 17, WebView 159, APK 1.4.9 con funciones completas, licencia permanente; elTOQUE y servidor «Sí»; «WhatsApp» abre el chat con la ficha escrita y «Correo» ofrece Gmail/Outlook/Yahoo.)*
- [x] ✅ **Sin internet**: con el modo avión, vender, cerrar caja y sacar informes. *(17/12 en modo avión: la app abre y pide el PIN; venta en efectivo #52 (1.000) y por Transfermóvil #53 (15.000, ref. MTS1234) con recibo; Z del turno 15/12 15:07 → 17/12 09:26 con 3 tickets y 17.000, caja 3.000 = 3.000, cuadra; inventario 82 → 78; las tasas se mantienen sin conexión; tras volver a conectar, 53 ventas. Arreglado en 1.6.56: la pantalla de Cierre decía «desde el 15/12, 15:41» y el Z «desde el 15/12 15:07». Los PDF y Excel del Z y del IPV también salen sin conexión. Arreglado en 1.6.57: la tarjeta de tasas no daba ninguna señal sin internet (ahora avisa «📡 Sin conexión» y explica cómo usar «Manual»), y el IPV calculaba el importe con el precio de hoy (Gafas 8 × 21.000 en vez de 20.000) y repartía efectivo/transferencias con decimales. Comprobado en el teléfono con 1.6.57: IPV 478.000 = efectivo 383.000 + transferencias 95.000, Gafas 8 × 20.000; tasas en «Manual» se guardan en modo avión. Arreglado en 1.6.58: Android dice «hay internet» aunque esté en modo avión, así que el aviso «📡 Sin conexión» no salía; ahora se detecta cuando no responde ningún servidor.)*

### Funciones con internet
- [x] ✅ **Varios equipos** (por la nube): dos teléfonos sincronizados (por wifi local y por la nube); una venta en uno aparece en el otro. *(17/12: Mac (web) como Caja Central + móvil como terminal, por la nube: ✅ vinculados con el QR, venta del móvil (#54) llega al Mac y la del Mac (#55) al móvil. Arreglado en 1.6.59: «Marcar pagado» en el Mac no pasaba al móvil (la venta seguía «PENDIENTE»), y el móvil no veía a la Caja Central en «Equipos Conectados». ✅ Con 1.6.59 (17/12): el móvil ve a la Caja Central en «Equipos Conectados (2)»; la #55 se puso al día sola (COMPLETADO); «Marcar pagado» pasa del Mac al móvil (#56) y del móvil al Mac (#57); venta sin conexión, anulación y Cierre del Mac con las ventas del móvil, bien. Pendiente: la Wi-Fi local, cuando haya dos equipos con la app instalada.)*
- [x] ✅ **Dueño a distancia**: el código abre el panel en otro equipo; gráficos y «Cobrado por moneda». _(1.6.60: «Actualizar» con aviso «Pidiendo datos…»/resultado; el enlace viejo avisa «Este código ya no es válido» al cambiar el código o «desactivado»; a los 20 s sin datos explica qué revisar. Comprobado: datos iguales al teléfono, por conexión alternativa en el Mac.)_
- [x] ✅ **Analista con IA** (con tu clave de Z.ai): responde y lee en voz alta. Probado el 21/12/2026 en la 1.6.64: responde y genera el PDF. Los modelos gratuitos de Z.ai a veces están saturados (429 1305); desde la 1.6.65 el servidor reintenta por turnos durante unos 50 s. **Decisión:** CajaMaster IA se ofrece como regalo beta incluido en la licencia (30 consultas al mes), sin cobrar, hasta ver cómo se comporta.
- [ ] ➡️ **Tasas de elTOQUE** se actualizan, **también en un teléfono en Cuba** (en Ajustes debe poner «vía servidor CajaMaster» si elTOQUE está bloqueado). En «Información del equipo» → Conexiones se ve si elTOQUE y el servidor responden.

### Activación y contacto
- [x] En la pantalla de activación, **«Enviar por WhatsApp»** abre tu WhatsApp con el ID ya escrito. ✅ (probado antes; confirmado el 17/12)
- [x] **«Enviar por Telegram»** abre @CajaMaster_POSBot y el bot responde con tu ID. ✅ (probado antes; confirmado el 17/12)
- [x] Pegar una **licencia nueva** activa la app; al caducar vuelve a la activación **sin perder datos**. ✅ (probado antes; confirmado el 17/12)
- [x] **Aviso de renovación de CajaMaster**: con una licencia que vence en pocos días (Generador → «Otra fecha»), aparece el aviso morado con «Renovar por WhatsApp / Telegram». ✅ (probado antes; confirmado el 17/12)

### Canales de venta
- [x] ✅ **Web** cajamasterpos.com: precios nuevos, vídeo, botones de WhatsApp, Telegram y correo. *(21/12: probada en el teléfono y el Mac; precios con «Regalo: CajaMaster IA (beta)», vídeo, menú, FAQ y botones bien.)*
- [x] ✅ **WhatsApp Business**: bienvenida automática a un contacto nuevo; respuestas rápidas con `/`. Textos de referencia en `WHATSAPP-BUSINESS.md`. *(Ya configurado y funcionando; confirmado el 21/12. Los botones de la web abren el chat con el mensaje del plan escrito.)*
- [x] ✅ **Bot de Telegram**: responde a la persona de Cuba; te llega el aviso 🔔 (tras guardar tu `/id`). *(21/12: responde al instante con la prueba gratis y los botones, y llega el aviso 🔔. Falta solo verlo desde un teléfono en Cuba: va con «Pendiente en el sitio».)*
- [x] ✅ **Correo**: un Gmail o iCloud que escribe a contacto@ recibe la respuesta automática. *(Probado antes; confirmado el 21/12: el botón de la web abre el correo a contacto@ con asunto y plantilla.)*

### Envíos a domicilio (auditoría del 21/12, versión 1.6.68)
- [x] ✅ **Pedido entregado = venta**: al marcarlo «Entregado» descuenta stock y sale en Cierre, IPV y RIG; «Cobrado/Pendiente» se sincroniza; cancelarlo o volver atrás anula la venta y devuelve el stock. *(Probado en el navegador: 19/19; migración, fijos y mensaje al repartidor: 7/7.)*
- [x] ✅ **Agencias**: fuera las de demostración y el «Simular API»; vienen Mandao Express, Tu Mensajero, Correos de Cuba · Mensajería, Manso Express y Cubapack con aviso «⚠️ Sin verificar» (datos de tu PDF verificado el 21/12).
- [x] ✅ **Despacho**: mensaje listo para el repartidor o la agencia (WhatsApp, llamada si es fijo, o su web) y aviso al cliente. Textos en español y ejemplos neutros (no de comida).
- [ ] En el teléfono: crear un pedido con un producto real (p. ej. Ratón), despacharlo, marcarlo «Entregado» y ver que el stock baja y el Cierre lo cuenta.
- [x] ✅ **Agencias de demostración que volvían** (22/12, 1.6.68 en el teléfono): llegaban por la sincronización desde otro equipo sin actualizar. Desde la 1.6.69 se limpian también al sincronizar y al restaurar una copia antigua. *(Pruebas: 4/4.)*
- [x] ✅ **Agencias reales en el teléfono** (23/12, 1.6.69): salen las 5, con su aviso, y Cubapack con «Llamar».
- [x] ✅ **Lector de pedidos** (1.6.70): el pago en efectivo ya no sale como EnZona si el cliente se llama Pérez, Gómez…; los teléfonos extranjeros se leen completos; saca el nombre de «Hola, soy Juan Pérez». Textos sin «comandas» y ejemplos de Cuba. *(Pruebas: 5/5, 4/4, 19/19 y pegar WhatsApp → entregado → Cierre: 6/6.)*
- [x] ✅ **Cierre: vista previa y pedidos sin cobrar** (1.6.71): «CERRAR DÍA» abre primero la vista previa del Informe Z; la ✕ o «Volver sin cerrar» no cierran nada, solo «Confirmar y cerrar el turno». El efectivo de pedidos a domicilio entregados sin cobrar no cuenta en «debe haber en la caja» (línea «Efectivo por cobrar»); «✓ Marcar cobrado» en el historial, y si se cobra en otro turno se suma a esa caja. El ticket ya no dice «Efectivo entregado» si no se cobró. Al sincronizar, los pedidos y repartidores se juntan por id y no se borran. *(Pruebas: vista previa → cobro en el turno siguiente 15/15, sincronización 4/4, Envíos 19/19 y 6/6.)* *(Probado en el teléfono: vista previa sin cerrar, «Efectivo por cobrar» 31,300, «Marcar cobrado» en #61 y #62.)*
- [x] ✅ **Ajustes tras la prueba** (1.6.72): la copia automática del cierre guarda ya ese cierre (antes se guardaba el estado de justo antes); los pedidos no repiten número aunque se pierdan (mira también el «pedido #N» de las ventas); el paso «Entregado» cabe en una línea; la auditoría menciona el efectivo por cobrar.
- [x] ✅ **Datos a salvo al actualizar** (1.6.73): tras actualizar se perdieron los cierres de las 13:23 y 14:00. Causa posible: si al reiniciar el almacén no responde en 4 s, la app usa una copia de reserva, y en el siguiente arranque esa copia (más nueva, pero más pobre) pisaba los datos sin guardarlos. Ahora: 3 intentos antes de usar la reserva; aviso para cerrar y abrir la app; una copia con menos cierres o ventas nunca pisa los datos; lo descartado queda en «Copias apartadas automáticamente» (Copia de seguridad → Restaurar → Revisar); el diagnóstico muestra los últimos arranques. *(Pruebas: 7/7 y recarga con cierres 2→2.)*
- Pendiente para más adelante: los pedidos a domicilio aún no se sincronizan entre equipos (las ventas que generan sí).

---

### Pendiente en el sitio (cuando haya pistola e impresora)
Revisado y dejado a punto en la app; solo falta probarlo con el aparato real.
- **elTOQUE en un teléfono en Cuba** (cuando haya contacto con Cuba o con la colaboradora de Brasil): pulsar «Actualizar ahora» en Moneda y tipos de cambio; si elTOQUE está bloqueado debe poner «vía servidor CajaMaster». En «Información del equipo» → Conexiones, elTOQUE y Servidor CajaMaster. *(En Europa, 21/12 con la 1.6.64: v2 con «(mediana)», «Otras (solo referencia)» y MLC manual: bien.)*
- **Pistola lectora** (USB con OTG o Bluetooth): en «CAJA» dispara a un producto con código → «✓ … añadido (1)» y pitido; otra vez → «(2)». En «STOCK» → abre la entrada de ese producto. Un código nuevo → «Crear producto». Si salen símbolos en vez de números, en el manual de la pistola escanear «US keyboard». *(Simulado: con y sin Enter, Bluetooth con pausas y cursor en el buscador: 17/17.)*
- **Impresora térmica** (Bluetooth clásico, BLE, Wi-Fi o la del sistema): Ajustes → Impresoras → «Vincular Nueva» → «Probar»: el ticket de prueba debe salir con acentos (si salen símbolos raros, quitar «Acentos») y la regla de ancho en una sola línea (si no, cambiar 58/80 mm). Después imprimir un recibo (con los datos fiscales), un Z y un IPV; probar corte y cajón si los tiene. *(Comprobado sin aparato: bytes ESC/POS, acentos CP850, corte, cajón y ancho de línea: 11/11.)*

## Fase 2 — APK de producción (juntos)

> **Comprobado el 23/12/2026:** el límite de GitHub que se llenó en diciembre era el **almacenamiento de Actions** (0,5 GB, se reinicia el 1/1/2027), **no** las compilaciones. Desde la PR #80 las compilaciones no guardan nada ahí (0 copias), el repositorio es público (minutos gratis) y el APK se publica en **Releases**, que no cuenta en ese límite. Las compilaciones de hoy terminaron bien, así que **no hace falta esperar a enero**.
>
> **Orden para el 24/12:**
> 1. Copia de seguridad total en cada teléfono de prueba (Ajustes → Copia de seguridad → Respaldo total) y mandarla fuera del teléfono (correo o Drive).
> 2. Crear la contraseña (gestor de contraseñas, 20+ caracteres) y guardarla en GitHub → Settings → Secrets and variables → Actions → `ANDROID_KEYSTORE_PASSWORD`. Nunca en el chat.
> 3. Actions → «Compilar APK Android» → «Run workflow» en `main`. Crea la llave (un commit del bot en `main`) y publica `CajaMaster-<versión>-produccion.apk` en Releases. Anotar la huella SHA-256 del resumen.
> 4. En un teléfono: desinstalar la app de prueba (Android no deja instalar encima una APK con otra firma), instalar la de producción, restaurar la copia y mirar Play Protect, el ID del equipo y la licencia.
> 5. Si el ID cambia: licencia nueva para ese ID con el generador.

1. ✅ **Contraseña de la llave de firma.** Tú la inventas y la guardas en un sitio seguro (gestor de contraseñas y una copia en papel), y la pones en GitHub → Settings → Secrets → Actions con el nombre `ANDROID_KEYSTORE_PASSWORD`. **No se puede perder nunca**: sin ella no se pueden publicar actualizaciones. Nunca la escribas en el chat. Como el repositorio es **público**, la llave (`cajamaster-release.p12`) quedará a la vista protegida solo por esa contraseña: que sea **larga y aleatoria** (20 caracteres o más, generada por el gestor de contraseñas). La llave se crea una sola vez y solo desde `main` (al fusionar o con «Run workflow» en Actions).
2. ✅ **Generar la primera APK de producción** (24/12/2026): `CajaMaster-1.6.73-produccion.apk`, release `apk-v1.6.73-348`, huella SHA-256 `C0:48:88:8A:CD:06:91:63:52:D3:0D:6A:CE:AD:2E:9B:E2:1F:AC:FF:4E:21:DB:E5:9B:5E:64:17:C0:4F:68:1B`. Play Protect no mostró ningún aviso. La contraseña la creó el Claude del Mac sin mostrarla (llavero del Mac + secreto de GitHub + copia del usuario).
3. ✅ **Pasar tus teléfonos de prueba a producción** (teléfono principal hecho el 24/12: 55 ventas, 1 cierre y 5 productos restaurados; el ID cambió y se generó licencia nueva). Ojo: `adb install` instala también en Dual Messenger (sale un segundo icono con burbuja azul); usar `adb install --user 0`. Los pasos: copia de seguridad → desinstalar la app de prueba → instalar la de producción → restaurar la copia. Comprobar si el ID del equipo cambia; si cambia, generar una licencia nueva para ese ID.
4. ✅ **Enlace de descarga: `https://cajamasterpos.com/descargar`** (página que descarga el APK y explica cómo instalarlo; apunta a `releases/latest/download/CajaMaster.apk`, que siempre es la última de producción: comprobado con la 1.6.74). Puesto en la web (botón «Descargar para Android» y paso 1 de «Cómo comprar»), en las respuestas automáticas del correo, en el bot de Telegram y en `/prueba` de WhatsApp (`WHATSAPP-BUSINESS.md`). Web y Workers publicados y respuestas rápidas de WhatsApp Business cambiadas. **Probado por dos colaboradores como clientes** (Cuba y Brasil, 12/2026): descarga, instalación, envío del ID y activación correctos.
5. **Mover de Vercel a Cloudflare** (Vercel no permite uso comercial en el plan gratuito):
   - ✅ **Tasas de elTOQUE:** ya en Cloudflare (`api-worker/`, `api.cajamasterpos.com`, 1.6.7). La app usa primero elTOQUE directo y, si falla, este servidor; la ruta `/api/eltoque` de Vercel queda como respaldo hasta la mudanza.
   - ✅ **CajaMaster IA y dueño a distancia:** preparados en el mismo Worker (1.6.9): `/api/ai/chat` (consultas contadas en la base de datos gratuita D1) y `/api/owner`. La app usa primero `api.cajamasterpos.com` y, si no responde, Vercel. Publicado el 6/12/2026 (base de datos `cajamaster-api-db` y clave de Z.ai como secreto `AI_UPSTREAM_API_KEY`). Probado con un código CMIA real: «20 de 20» y, tras una pregunta, «19 de 20».
   - **Coste: 0 €.** Todo cabe en el plan gratuito de Cloudflare (100 000 peticiones al día; D1: 100 000 escrituras al día, y cada consulta de IA usa 2). No hace falta el plan de 5 $/mes. Los modelos de Z.ai que usamos (`glm-4.7-flash`, `glm-4.5-flash`) son gratuitos.
   - 🔶 La **versión de escritorio** (la web de la app) a **`app.cajamasterpos.com`** (1.6.75): Worker `cajamaster-app` con `app-site/wrangler.jsonc` (sirve `dist/`, sin `server.cjs`). El enlace del dueño a distancia ya apunta ahí. Publicada (1.6.79 el 29/12/2026, a mano por el Claude del Mac); `/server.cjs` no se publica. Workers Builds conectado en el panel por el usuario (29/12), con «Build command» `npm ci && npm run build` y «Deploy command» `npx wrangler deploy -c app-site/wrangler.jsonc` (¡no al revés!; las ramas que no son `main` usan `npx wrangler versions upload -c app-site/wrangler.jsonc`). Las compilaciones de rama siguieron fallando sin registro visible, así que **la publicación pasa a GitHub Actions** (`.github/workflows/deploy-app-web.yml`, en cada fusión en `main` y con «Run workflow»). Necesita el secreto `CLOUDFLARE_API_TOKEN` (plantilla «Edit Cloudflare Workers»); después, desconectar Workers Builds de `cajamaster-app` en el panel. Falta: comprobar esa publicación automática, abrir `?dueno` en un navegador y, al final, apagar Vercel.
   - ✅ **Clave de elTOQUE del servidor:** guardada en Cloudflare como secreto `ELTOQUE_TOKEN` (comprobado el 29/12/2026, junto con `AI_UPSTREAM_API_KEY`); `/health` y `/eltoque` responden bien.
   - **Ojo con los datos del escritorio:** el navegador guarda los datos por dirección web. En la dirección nueva la app empezará vacía. Antes de cambiar: **copia de seguridad en la versión de Vercel → restaurarla en la nueva**. Los teléfonos no se ven afectados.
6. ~~**Guardar los datos en un almacén más grande.**~~ Hecho en la 1.6.4: datos y fotos en la base de datos interna del teléfono (sin el límite de 5 MB).
7. **Probar en 2–3 teléfonos distintos**, al menos uno barato o antiguo sin Play Store, mirando la «Información del equipo» de cada uno.
   - ✅ **Teléfono del dueño** (1.6.73): instalación, restauración de la copia y licencia nueva.
   - ✅ **Colaborador en Cuba:** descarga rápida con conexión; pidió permitir «instalar apps desconocidas»; ID enviado por WhatsApp desde la app.
   - ✅ **Colaborador en Brasil** (Samsung SM-A715F, Android 13, 1.6.75): instalación, activación y restauración de copia correctas. Encontró el fallo de la primera tasa de elTOQUE (corregido en la 1.6.77).
   - ⚠️ **Verificación de desarrollador de Google:** en Brasil (desde el 30/9/2026; Indonesia, Singapur y Tailandia también) Android bloquea las apps de desarrolladores no verificados: «No se puede verificar el desarrollador». Se pudo instalar tras «Analizar app» → «Esta aplicación parece segura». Google lo extenderá a todo el mundo en 2027. **Pendiente:** registrarse como desarrollador verificado en la Android Developer Console (25 $, verificación de identidad) y registrar `com.cajamaster.pos` con la huella SHA-256 de la firma.
   - Falta: uno barato o antiguo sin Play Store.
8. **Limpieza técnica:** el `vite` duplicado en `package.json`, y la caché de npm del Mac que apunta al disco CajaBuild.

## Fase 3 — Lanzamiento

1. **Apklis** (tienda cubana): darse de alta y subir la APK.
2. **Redes sociales**: ver la Fase 4.
3. *(Opcional, de pago)* Cloudflare **Workers Paid** (5 USD/mes) para que la respuesta automática del correo llegue también a Yahoo y similares.

---

## Fase 4 — Redes sociales: Facebook, Instagram y TikTok

**A quién nos dirigimos:**
- **Dueños de negocios en Cuba:** cafeterías, restaurantes, tiendas, MIPYMES y TCP. Usan sobre todo **Facebook** y **WhatsApp**.
- **Cubanos fuera de Cuba** (Miami, España, México…) que tienen o financian un negocio allí. Para ellos el gancho es el **dueño a distancia**: «controla tu negocio en Cuba desde donde estés». Usan **Instagram**, **TikTok** y Facebook.

### 4.1 Crear las cuentas (gratis)
- [ ] **Un mismo nombre en todas** (comprobar que esté libre): por ejemplo `@cajamasterpos`, igual que el dominio.
- [ ] **Página de Facebook** de empresa: categoría «Software», con el logo, la portada, la web, WhatsApp y el correo.
- [ ] **Instagram** como cuenta de empresa, vinculada a la página de Facebook. Así se gestionan juntas desde **Meta Business Suite** (gratis), que permite programar publicaciones en las dos a la vez.
- [ ] **TikTok** como cuenta de empresa (TikTok Business, gratis).
- [ ] **Canal de Telegram** (opcional): novedades y consejos; enlaza con @CajaMaster_POSBot.
- [ ] **Biografía** en todas, con el enlace **cajamasterpos.com** y el **botón de WhatsApp** (Facebook e Instagram lo permiten).

### 4.2 Contenido para empezar (con lo que ya tenemos)
- [ ] Los **7 vídeos promocionales** (ya llevan la web al final), adaptados a cada red: Reels, TikTok e historias.
- [ ] **Publicaciones fijas**: «Qué es CajaMaster», «Precios y prueba gratis» y «Cómo funciona el dueño a distancia».
- [ ] **Vídeos cortos de una sola función**, de 15 a 30 segundos: cerrar la caja en 1 minuto, cobrar en USD, sacar el IPV, vender sin internet, ver tu negocio desde Miami…
- [ ] **Calendario sencillo**: 3 publicaciones por semana, las mismas en las tres redes.
- [ ] **Textos y etiquetas** preparados para cada publicación (#Cuba #MIPYME #emprendedorescubanos #negociosencuba…).

### 4.3 Difusión gratuita
- [ ] **Grupos de Facebook** de emprendedores, MIPYMES y compraventa en Cuba, y de cubanos en el exterior. Respetar las normas de cada grupo.
- [ ] **Estados de WhatsApp Business** con los vídeos.
- [ ] **Recomendaciones**: pedir a los primeros clientes una reseña o un vídeo corto. Valorar un descuento por recomendar a otro negocio.

### 4.4 Publicidad de pago (opcional, más adelante)
- **Meta** (Facebook e Instagram) **no permite anuncios dirigidos a Cuba** por las sanciones de EE. UU., pero **sí a los cubanos de fuera** (Miami, España…). Es la vía de pago con más sentido.
- **TikTok:** en Cuba llega poco (hace falta VPN), pero funciona bien fuera.
- Empezar con poco presupuesto, solo cuando la APK de producción y el enlace de descarga estén listos.

### Lo que preparo yo
- Textos de las biografías y de las primeras publicaciones.
- Versiones de los vídeos para cada red (cuadrado, vertical y con subtítulos).
- Portada de Facebook e imágenes para las publicaciones fijas, con las capturas reales de la app.
- Un mes de publicaciones listo para programar en Meta Business Suite y TikTok.
