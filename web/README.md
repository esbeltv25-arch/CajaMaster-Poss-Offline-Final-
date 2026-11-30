# Sitio web de CajaMaster

Página de presentación para clientes: funciones, dueño a distancia, precios, cómo comprar y preguntas frecuentes.
Es estática: un `index.html`, `styles.css`, la tipografía en `fonts/`, imágenes WebP en `img/` y un vídeo ligero en `video/`.
No necesita compilarse.

## Publicarla gratis en Cloudflare Pages

1. Crea una cuenta gratuita en https://dash.cloudflare.com.
2. Ve a **Workers y Pages → Crear → Pages → Conectar con Git** y autoriza GitHub.
3. Elige el repositorio `CajaMaster-Poss-Offline-Final-` y la rama `main`.
4. Configuración de compilación:
   - Framework: **Ninguno**
   - Comando de compilación: *(vacío)*
   - Directorio de salida: **`web`**
5. Nombre del proyecto: `cajamaster` (la dirección será `https://cajamaster.pages.dev`, si está libre).
6. Pulsa **Guardar e implementar**. Cada cambio que se fusione en `main` se publica solo.

Para usar más adelante un dominio propio (.com): en el proyecto de Pages, **Dominios personalizados → Configurar dominio**.

## Cambiar precios o textos

Todo está en `index.html` (sección `id="precios"`). Los enlaces de WhatsApp llevan el mensaje ya escrito.

## Ver la página en tu ordenador

Abre `web/index.html` con doble clic, o desde la carpeta `web`:

```bash
python3 -m http.server 8080
```

y entra en http://localhost:8080.
