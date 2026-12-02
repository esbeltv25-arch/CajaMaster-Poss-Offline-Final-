# Plan para terminar CajaMaster y sacar la APK de producción

Marca cada punto con `[x]` cuando esté comprobado. Si algo falla, anota qué pasó (con captura si puedes) y lo arreglamos antes de seguir.

---

## Fase 1 — Revisión completa en el teléfono (tú)

Hazla en la **versión 1.6.0**: Ajustes debe mostrar «1.6.0». Si no, cierra la app del todo y ábrela para que se actualice.

### Ventas y caja
- [ ] **Venta en efectivo** con cambio; el recibo se ve bien.
- [ ] **Venta por Transfermóvil / EnZona** (marcar pagado).
- [ ] **Venta mixta** (parte efectivo, parte transferencia).
- [ ] **Venta en USD** (u otra moneda): se convierte a CUP con la tasa del día.
- [ ] **Recibo**: compartir por WhatsApp, Telegram y PDF; imprimir si tienes impresora.
- [ ] **Mesas / cuentas abiertas**: abrir una cuenta, añadir productos, cobrarla.
- [ ] **Anular una venta** desde el historial (🧾): pide motivo, devuelve el producto al stock, el recibo pone «ANULADA» y deja de contar en el cierre. Con usuarios, solo el administrador puede anular.

### Inventario
- [ ] **Crear un producto con foto** (cámara).
- [ ] **Entrada de mercancía** con costo y **merma**.
- [ ] **Aviso de stock bajo**.

### Cierre, informes y ONAT
- [ ] **Cierre de caja (Z)** con efectivo contado y descuadre; PDF.
- [ ] **Exportar el Cierre Z a Excel** y abrirlo (es el que nunca se confirmó en un teléfono).
- [ ] **IPV** de un período: PDF y Excel.
- [ ] **Gastos**: anotar uno con comprobante y otro sin él.
- [ ] **Registro de Ingresos y Gastos (RIG)** del mes: PDF y Excel; aviso del 80 % de comprobantes; límite anual TCP.

### Seguridad y datos
- [ ] **Usuarios con PIN**: crear un vendedor, cambiar de turno, bloqueo automático.
- [ ] **Registro de auditoría** (Ajustes): pone «✓ Íntegro»; exportar a Excel.
- [ ] **Datos fiscales** (NIT, cuenta fiscal, licencia) salen en el recibo.
- [ ] **Aviso de vencimiento de la licencia** (poner una fecha cercana para probar).
- [ ] **Copia de seguridad**: crearla, enviártela y **restaurarla** en otro teléfono o tras borrar datos. Es crítica para pasar a producción.
- [ ] **Sin internet**: con el modo avión, vender, cerrar caja y sacar informes.

### Funciones con internet
- [ ] **Varios equipos**: dos teléfonos sincronizados (por wifi local y por la nube); una venta en uno aparece en el otro.
- [ ] **Dueño a distancia**: el código abre el panel en otro equipo; gráficos y «Cobrado por moneda».
- [ ] **Analista con IA** (con tu clave de Z.ai): responde y lee en voz alta.
- [ ] **Tasas de elTOQUE** se actualizan (si lo usas).

### Activación y contacto
- [ ] En la pantalla de activación, **«Enviar por WhatsApp»** abre tu WhatsApp con el ID ya escrito.
- [ ] **«Enviar por Telegram»** abre @CajaMaster_POSBot y el bot responde con tu ID.
- [ ] Pegar una **licencia nueva** activa la app; al caducar vuelve a la activación **sin perder datos**.

### Canales de venta
- [ ] **Web** cajamasterpos.com: precios nuevos, vídeo, botones de WhatsApp, Telegram y correo.
- [ ] **WhatsApp Business**: bienvenida automática a un contacto nuevo; respuestas rápidas con `/`.
- [ ] **Bot de Telegram**: responde a la persona de Cuba; te llega el aviso 🔔 (tras guardar tu `/id`).
- [ ] **Correo**: un Gmail o iCloud que escribe a contacto@ recibe la respuesta automática.

---

## Fase 2 — APK de producción (juntos)

1. **Contraseña de la llave de firma.** Tú la inventas y la guardas en un sitio seguro (gestor de contraseñas y una copia en papel), y la pones en GitHub → Settings → Secrets → Actions con el nombre `ANDROID_KEYSTORE_PASSWORD`. **No se puede perder nunca**: sin ella no se pueden publicar actualizaciones. Nunca la escribas en el chat.
2. **Generar la primera APK de producción** (GitHub Actions) y comprobar que se instala bien y qué dice Play Protect.
3. **Pasar tus teléfonos de prueba a producción:** copia de seguridad → desinstalar la app de prueba → instalar la de producción → restaurar la copia. Comprobar si el ID del equipo cambia; si cambia, generar una licencia nueva para ese ID.
4. **Enlace de descarga** de la APK en la web («Descargar»), en las respuestas automáticas del correo, en el bot de Telegram y en la respuesta rápida `/prueba` de WhatsApp.
5. **Mover los servidores de la IA y del dueño a distancia** de Vercel (que no permite uso comercial en el plan gratuito) a Cloudflare. Para CajaMaster IA: tu clave de Z.ai en el servidor y la base de datos gratuita para contar consultas.
6. **Limpieza técnica:** el `vite` duplicado en `package.json`, y la caché de npm del Mac que apunta al disco CajaBuild.

## Fase 3 — Lanzamiento

1. **Apklis** (tienda cubana): darse de alta y subir la APK.
2. **Redes sociales** de CajaMaster (Facebook, Instagram, TikTok, canal de Telegram…) y publicaciones con los vídeos que ya tenemos.
3. *(Opcional, de pago)* Cloudflare **Workers Paid** (5 USD/mes) para que la respuesta automática del correo llegue también a Yahoo y similares.
