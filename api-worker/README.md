# Servidor de CajaMaster en Cloudflare (`api.cajamasterpos.com`)

Worker `cajamaster-api` (plan gratuito). Hoy da las **tasas de elTOQUE**; más adelante recibirá también los servidores de la IA y del «dueño a distancia», que ahora están en Vercel (ver `PLAN-PRODUCCION.md`, Fase 2).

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

Las páginas web solo pueden usarlo desde las direcciones de CajaMaster. Los teléfonos lo usan con la conexión nativa de Android.

## Ponerlo en marcha (una vez)

Desde esta carpeta, con la sesión de Cloudflare iniciada:

1. **Subir el programa:** `npx wrangler deploy`. Así se crea el Worker con la dirección `api.cajamasterpos.com`.
2. **Guardar la clave de elTOQUE como secreto** (nunca en el chat ni en el código). Copia la clave al portapapeles y ejecuta:
   ```bash
   pbpaste | npx wrangler secret put ELTOQUE_TOKEN
   ```
3. **Comprobar:**
   - `https://api.cajamasterpos.com/health` debe mostrar `{"ok":true}`;
   - `https://api.cajamasterpos.com/eltoque?check=1` debe mostrar `{"serverKey":true}`;
   - `https://api.cajamasterpos.com/eltoque` debe mostrar las tasas del día.

## Pruebas

```bash
npm test
```
