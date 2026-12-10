# Servidor de CajaMaster en Cloudflare (`api.cajamasterpos.com`)

Worker `cajamaster-api`, en el **plan gratuito** (no hace falta el de 5 $/mes). Da:

- las **tasas de elTOQUE**;
- **CajaMaster IA** (`/api/ai/chat`), con las consultas contadas en la base de datos gratuita **D1**;
- el respaldo por HTTPS del **dueño a distancia** (`/api/owner`);
- el **relé de sincronización** entre equipos (`/sync`), para redes que bloquean MQTT y WebRTC.

Límites gratuitos que nos afectan: 100 000 peticiones al día al Worker y a los Durable Objects (en el relé, cada 20 mensajes recibidos cuentan como 1 petición: un equipo conectado todo el día gasta unas 400, así que alcanza para unos 200 equipos sincronizando a la vez durante todo el día; con más, el plan de 5 $/mes); D1, 100 000 escrituras y 5 millones de lecturas al día (cada pregunta a la IA usa 2 escrituras). Habría que pagar solo con miles de clientes activos a diario.

## Para qué sirve

La app intenta primero hablar **directamente con elTOQUE**. Si no puede, pide las tasas a este servidor, que está fuera de Cuba y consulta elTOQUE con la clave guardada aquí. Eso pasa cuando:

- elTOQUE está bloqueado desde Cuba;
- el teléfono no tiene clave;
- la clave no es válida.

| Dirección | Respuesta |
|---|---|
| `GET /eltoque` | Tasas con la clave del servidor. La respuesta se guarda 10 minutos: aunque haya miles de teléfonos, solo se consulta a elTOQUE unas pocas veces por hora. Si elTOQUE está caído, devuelve la última respuesta guardada. |
| `GET /eltoque` con `Authorization: Bearer <clave>` | Tasas con la clave del usuario (sin guardar). |
| `GET /eltoque?check=1` | `{"serverKey": true/false}`: dice si el servidor tiene clave, **nunca la clave**. |
| `GET /health` | `{"ok": true}`. Lo usa la prueba de conexión de «Información del equipo». |
| `POST /api/ai/chat` | CajaMaster IA: comprueba el código CMIA del cliente, cuenta la consulta (por minuto y por mes) y pregunta a Z.ai con la clave del servidor. El cliente nunca ve esa clave. |
| `GET /api/owner?tag=…` · `POST /api/owner` | Dueño a distancia: lee o publica el resumen **cifrado** en el broker MQTT (el servidor no puede leerlo). Habla con el broker por TCP+TLS (`broker.hivemq.com:8883`). |
| `wss://…/sync?room=<etiqueta>` | Relé de sincronización (WebSocket, puerto 443). Un **Durable Object** («SyncRoom») por sala copia cada mensaje a los demás equipos de la sala, nunca al que lo envía. Los mensajes llegan **cifrados** con la clave de la sala (el servidor no puede leerlos). Máximo 40 equipos por sala y 900 KB por mensaje; `ping` → `pong`. |
| `GET /sync?room=<etiqueta>` (sin WebSocket) | `{"ok":true,"relay":true}` si el relé está activo. |

Las páginas web solo pueden usarlo desde las direcciones de CajaMaster. Los teléfonos lo usan con la conexión nativa de Android.

## Ponerlo en marcha (una vez)

Desde esta carpeta, con la sesión de Cloudflare iniciada:

1. **Subir el programa:** `npx wrangler deploy`. Así se crea el Worker con la dirección `api.cajamasterpos.com`.
2. **Guardar la clave de elTOQUE como secreto** (nunca en el chat ni en el código). Copia la clave al portapapeles y ejecuta:
   ```bash
   pbpaste | npx wrangler secret put ELTOQUE_TOKEN
   ```
3. **Base de datos de CajaMaster IA (D1, gratis):** ya creada (`cajamaster-api-db`, su ID está en `wrangler.jsonc`). La tabla se crea sola con la primera consulta.
4. **Clave de Z.ai como secreto** (cópiala al portapapeles):
   ```bash
   pbpaste | npx wrangler secret put AI_UPSTREAM_API_KEY
   ```
5. **Relé de sincronización:** no necesita nada más. `npx wrangler deploy` crea los Durable Objects «SyncRoom» (clase SQLite, permitida en el plan gratuito) la primera vez, gracias a la migración `v1-sync-rooms` de `wrangler.jsonc`.
6. **Comprobar:**
   - `https://api.cajamasterpos.com/health` debe mostrar `{"ok":true}`;
   - `https://api.cajamasterpos.com/eltoque?check=1` debe mostrar `{"serverKey":true}`;
   - `https://api.cajamasterpos.com/eltoque` debe mostrar las tasas del día;
   - `https://api.cajamasterpos.com/api/owner?tag=000000000000000000000000` debe mostrar `{"box":null}` (llega al broker);
   - `https://api.cajamasterpos.com/sync?room=0908f34d7a3a0b3e08c1c0c6` debe mostrar `{"ok":true,"relay":true}`;
   - `curl -s -X POST https://api.cajamasterpos.com/api/ai/chat -H 'Content-Type: application/json' -d '{"action":"status","deviceId":"AAAA-BBBB-CCCC","code":"CMIA-X"}'` debe responder `403` con «El código de CajaMaster IA no es válido» (el servidor funciona; con un código real responde las consultas que quedan).

## Pruebas

```bash
npm install   # una vez: instala el broker MQTT de prueba
npm test
```
Prueban las tasas, la IA (con SQLite en lugar de D1 y un Z.ai falso), el dueño a distancia (con un broker MQTT real en local) y el relé de sincronización (con sockets simulados).

El punto de entrada del Worker es `src/worker.ts`: solo exporta los manejadores (el runtime trata cada exportación como un punto de entrada). La lógica está en `src/index.ts`.
