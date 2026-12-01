# Respuesta automática de contacto@cajamasterpos.com

Programa (Cloudflare Email Worker) que, por cada correo que llega a `contacto@cajamasterpos.com`:

1. **Lo reenvía** a tu buzón personal (siempre, pase lo que pase).
2. **Responde una vez, automáticamente**, según lo que pida el cliente:
   prueba gratis, un plan (mensual, 6 meses, anual, para siempre), licencia con ID, CajaMaster IA o información general.

No responde a correos automáticos, listas de correo, avisos de «no-reply» ni a otras respuestas automáticas (así nunca se crean bucles).

Los textos están en `src/replies.ts`. Si cambias los precios de la web, cámbialos también ahí.

## Ponerlo en marcha (una vez)

Desde esta carpeta, con la sesión de Cloudflare iniciada (`npx wrangler login`):

```bash
npm install
```

```bash
npx wrangler deploy
```

```bash
npx wrangler secret put FORWARD_TO
```

(cuando lo pida, escribe tu Gmail: es la dirección a la que se reenvían los correos; no se guarda en el repositorio).

Después, en Cloudflare: **Enrutamiento de correo electrónico → cajamasterpos.com → Reglas de enrutamiento**,
edita la regla de `contacto@cajamasterpos.com` y cambia la acción a **«Enviar a un Worker» → `cajamaster-email`**.

## Probar las respuestas

```bash
npm test
```
