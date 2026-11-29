# 🎬 Vídeo promocional de CajaMaster POS

Vídeo vertical (1080 × 1920, unos 48 s) para estados de WhatsApp, TikTok, Reels de Instagram y Facebook, y canales de Telegram. Está hecho con [Remotion](https://www.remotion.dev/) (vídeos escritos en React) y usa **capturas reales de la app**.

Esta carpeta **no forma parte de la app**: tiene sus propias dependencias y no entra en el APK ni en Vercel.

## Guion

| # | Escena | Mensaje |
| --- | --- | --- |
| 1 | Gancho | ¿Todavía cuadras la caja con libreta y calculadora? → ¡Se acabó! |
| 2 | Marca | CajaMaster POS: el punto de venta para tu negocio en el móvil |
| 3 | Vender | Vende en segundos (toques sobre productos reales) |
| 4 | Cobrar | Efectivo, Transfermóvil, EnZona o mixto · CUP, USD, EUR, MLC |
| 5 | Sin internet | Funciona sin internet |
| 6 | Inventario | Te avisa cuando un producto se está acabando |
| 7 | Informes | Cierre de caja e informe IPV en PDF |
| 8 | Sincronización | Varios teléfonos, una sola caja |
| 9 | IA | Pregúntale a tu negocio (analista con IA que lee la respuesta) |
| 10 | Más | PIN para vendedores, tickets, tasas del día, envíos, copias de seguridad, manual |
| 11 | Llamada a la acción | WhatsApp y Telegram +32 488 24 90 02 · Envíanos el ID de la app |

No lleva precios a propósito. El número está en `CONTACT_NUMBER`, en `src/Promo.tsx`.

## Cómo volver a generarlo

```bash
cd promo
npm install
npm run render          # crea out/CajaMaster-PromoVertical.mp4
npm run studio          # editor visual en el navegador, para cambiar textos y tiempos
```

- Textos, orden y duración de las escenas: `src/Promo.tsx` (lista `SCENES` al final).
- Capturas: `public/shots/`. Se sacaron con datos de ejemplo de una cafetería.

## Música

El vídeo sale **sin música**: así puedes poner una canción de moda desde TikTok, Instagram o los estados de WhatsApp, que ya tienen derechos para usarlas. Si lo vas a subir a otro sitio, usa música libre (por ejemplo, la biblioteca de audio de YouTube) o añádela con CapCut.

## Licencia de Remotion

Remotion es gratis para personas y empresas de hasta 3 trabajadores. Si un día la empresa crece más, revisa su licencia.
