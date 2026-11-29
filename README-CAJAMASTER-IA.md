# ✨ CajaMaster IA: la IA como extra de la suscripción

Con **CajaMaster IA**, tus clientes usan el analista, las sugerencias de productos y el redactor de ofertas **sin crear cuentas ni claves**. Tú vendes el extra (por ejemplo, una cuota mensual) y les das un **código** que caduca y tiene un **límite de consultas al mes**.

## Cómo funciona

```
App del cliente ──(código CMIA + ID del dispositivo)──▶ Tu servidor (Vercel)  ──(TU clave)──▶ Z.ai / otra IA
                ◀──────────── respuesta + consultas que le quedan ◀────────────
```

- El **código CMIA-…** va firmado con tu misma clave privada de licencias. Solo tú puedes crearlo, y sirve para **un único dispositivo**.
- El código lleva la **fecha de caducidad** y las **consultas al mes** (0 = sin límite).
- Tu clave de la IA solo está en el servidor. Los clientes nunca la ven.
- Si una consulta falla, no se cuenta. Las consultas se renuevan el día 1 de cada mes.
- Límite anti-abuso: 8 consultas por minuto y dispositivo.

## 1. Poner en marcha el servicio (una sola vez)

El servicio ya está en el código (`api/ai/chat.ts`). Vercel lo publica solo con cada despliegue de `main`. Solo hay que darle tu clave de IA.

1. **Saca tu clave de Z.ai** (gratis): entra en z.ai, crea una cuenta y, en «API Keys», pulsa «Create API Key».
2. En **Vercel → tu proyecto → Settings → Environment Variables**, añade:

   | Nombre | Valor | ¿Obligatoria? |
   | --- | --- | --- |
   | `AI_UPSTREAM_API_KEY` | tu clave de Z.ai | **Sí** |
   | `AI_UPSTREAM_BASE_URL` | `https://api.z.ai/api/paas/v4` (valor por defecto) | No |
   | `AI_UPSTREAM_MODELS` | `glm-4.7-flash,glm-4.5-flash` (valor por defecto) | No |
   | `AI_BLOCKED_DEVICES` | IDs de dispositivo separados por comas, para cortar el servicio a alguien | No |

   Marca **Production** y guarda.
3. **Contador de consultas permanente (recomendado):** en Vercel → **Storage / Marketplace**, añade **Upstash Redis** (tiene plan gratuito) y conéctalo al proyecto. Crea solo las variables `KV_REST_API_URL` y `KV_REST_API_TOKEN`. Sin esto el contador vive en memoria y puede reiniciarse.
4. **Redeploy:** pestaña «Deployments» → los tres puntos del último despliegue → «Redeploy».
5. Comprueba la **dirección de producción** (Settings → Domains). La app usa por defecto `https://cajamaster-poss-offline-final.vercel.app`. Si tu dominio es otro, dímelo y lo cambio en la app (o cada cliente lo cambia en «Opciones avanzadas»).

### ¿Otra IA en lugar de Z.ai?

Sirve cualquier servicio «compatible con OpenAI». Cambia `AI_UPSTREAM_BASE_URL`, `AI_UPSTREAM_MODELS` y `AI_UPSTREAM_API_KEY`:

| Servicio | `AI_UPSTREAM_BASE_URL` | Modelo de ejemplo |
| --- | --- | --- |
| Z.ai (GLM) | `https://api.z.ai/api/paas/v4` | `glm-4.5-flash` |
| DeepSeek | `https://api.deepseek.com` | `deepseek-chat` |
| Qwen (Alibaba) | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen-flash` |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` |

Los nombres de modelos cambian con el tiempo. Si uno deja de existir, el servidor prueba el siguiente de la lista.

## 2. Vender el extra a un cliente

1. El cliente abre **Ajustes → Inteligencia Artificial → ✨ CajaMaster IA** y te envía el **ID del dispositivo** que aparece ahí (es el mismo de la licencia).
2. Abre `Generador_CajaMaster_POS.html`. En «¿Qué quieres generar?» elige **Suscripción «CajaMaster IA»**. Pon el ID, la duración (30 días…) y las **consultas al mes**, y pulsa **Generar código de IA**.
   - Con terminal: `npm run license -- ia CM-XXXX-XXXX-XXXX --days 31 --consultas 300 --cliente "Nombre"`
3. Envíale el código (botones de WhatsApp y Telegram). Él lo pega y pulsa **Probar Conexión**. Verá «¡Suscripción activa! 300 de 300 consultas disponibles este mes · válido hasta: …».
4. **Renovar:** genera un código nuevo con otra fecha y envíaselo.

## 3. Costes y precios (orientativo)

- Con los modelos **flash** gratuitos de Z.ai el coste puede ser 0, pero tienen límites de uso. Si creces, pasa a un modelo de pago barato (DeepSeek, Qwen) y ajusta el precio.
- Una consulta del analista son unos 2.000 a 4.000 tokens. Con modelos de pago baratos, 300 consultas al mes cuestan muy poco. Revisa los precios del proveedor que elijas.
- Ideas de planes: **Básico** 100 consultas/mes · **Pro** 300 · **Ilimitado** 0 (sin límite, con el anti-abuso por minuto).

## ⚠️ Para tener en cuenta

- Vercel y Google son empresas de EE. UU., con normas sobre países sancionados (entre ellos Cuba). Antes de cobrar el servicio a clientes en Cuba, conviene probarlo desde allí y consultar a alguien que conozca la parte legal. El servidor también funciona en `server.ts` (Node), por si un día lo alojas en otro sitio.
- Si alguien deja de pagar, no le renueves el código. Si hay que cortarlo antes, añade su ID a `AI_BLOCKED_DEVICES`.
