# Sitio web de CajaMaster

Página de presentación para clientes: funciones, dueño a distancia, precios, cómo comprar y preguntas frecuentes.
Es estática: un `index.html`, `styles.css`, la tipografía en `fonts/`, imágenes WebP en `img/` y un vídeo ligero en `video/`.
No necesita compilarse.

## Publicarla gratis en Cloudflare

El proyecto está creado en Cloudflare como **Worker** conectado a GitHub (`cajamaster-poss-offline-final`).
Configuración de compilación (Configuración → Compilación):

- Directorio raíz: **`web`**
- Comando de compilación: *(vacío)*
- Comando de despliegue: **`npx wrangler deploy`**

`wrangler.jsonc` indica que esta carpeta se publica como sitio estático; `.assetsignore` deja fuera este README y la configuración.
Cada cambio que se fusione en `main` se publica solo.

Para usar más adelante un dominio propio (.com): en el proyecto de Pages, **Dominios personalizados → Configurar dominio**.

## Cambiar precios o textos

Todo está en `index.html` (sección `id="precios"`). Los enlaces de WhatsApp llevan el mensaje ya escrito.

## Ver la página en tu ordenador

Abre `web/index.html` con doble clic, o desde la carpeta `web`:

```bash
python3 -m http.server 8080
```

y entra en http://localhost:8080.
