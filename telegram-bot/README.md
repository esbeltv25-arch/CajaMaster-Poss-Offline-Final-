# Bot de Telegram de CajaMaster (@CajaMasterBot)

Responde **al instante** a los clientes en Telegram, con los mismos textos aprobados para WhatsApp Business,
y con botones: «🎁 Prueba gratis», «💰 Planes», «💳 Cómo pagar», «✨ CajaMaster IA», «👤 Hablar con una persona» (abre @CajaMaster) y «🌐 Ver la web».
Por cada cliente, el dueño recibe un aviso en Telegram con lo que pide (y el ID del equipo si lo envió desde la app).

Funciona en Cloudflare (Worker `cajamaster-telegram`, gratis) en la dirección `bot.cajamasterpos.com`.
Los datos de pago **nunca** los envía el bot: los manda el dueño en privado.

## Enlaces directos (para la web y la app)

| Enlace | Responde |
|---|---|
| `t.me/<bot>?start=prueba` | Prueba gratis |
| `t.me/<bot>?start=mensual` / `semestral` / `anual` / `siempre` | Ese plan |
| `t.me/<bot>?start=ia` | CajaMaster IA |
| `t.me/<bot>?start=pago` | Cómo pagar |
| `t.me/<bot>?start=info` | Información general |
| `t.me/<bot>?start=lic_CM-XXXX-XXXX-XXXX` | Solicitud de licencia con el ID (desde la app) |
| `t.me/<bot>?start=ia_CM-XXXX-XXXX-XXXX` | CajaMaster IA con el ID (desde la app) |

Si el cliente escribe texto libre, el bot detecta lo que pide (prueba, plan, precio, pago, licencia con ID, IA) y responde lo que corresponde.

## Ponerlo en marcha (una vez)

1. **Crear el bot:** en Telegram, abre **@BotFather** → `/newbot` → nombre `CajaMaster` → usuario (por ejemplo `CajaMasterBot`). Copia la **clave (token)** que te da. No la compartas.
2. **Subir el programa** (desde esta carpeta, con la sesión de Cloudflare iniciada):
   ```bash
   npx wrangler deploy
   ```
3. **Guardar la clave del bot** en Cloudflare → Workers y Pages → `cajamaster-telegram` → Configuración → Variables y secretos → Agregar → tipo **Secreto**: nombre `TELEGRAM_BOT_TOKEN`, valor = el token de BotFather.
4. **Crear el secreto del webhook** (un texto aleatorio largo) y configurar el bot:
   ```bash
   openssl rand -hex 24 | tee /dev/stderr | npx wrangler secret put WEBHOOK_SECRET
   ```
   Luego abre en el navegador `https://bot.cajamasterpos.com/setup?key=<ese texto>`: debe decir «✅ Bot configurado».
5. **Avisos para el dueño:** escribe `/id` al bot, copia el número y guárdalo como secreto `OWNER_CHAT_ID`
   (igual que en el paso 3, o con `npx wrangler secret put OWNER_CHAT_ID`).

## Probar

```bash
npm test
```
