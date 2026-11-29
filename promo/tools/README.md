# Herramientas del anuncio (voz, música y pantallas)

Scripts en Python que preparan los recursos del anuncio (`AnuncioA` y `AnuncioB`). Se ejecutan en este orden, en una carpeta de trabajo con las imágenes de Nano Banana:

1. **`vo.py`**: locución con Kokoro (código abierto, licencia Apache 2.0).
   - Voces: `ef_dora` (femenina) y `em_alex` (masculina).
   - Acento: pronunciación latinoamericana (`es-419`).
   - Necesita: `pip install kokoro-onnx==0.4.9 soundfile`, el paquete del sistema `libespeak-ng1` y los modelos `kokoro-v1.0.onnx` y `voices-v1.0.bin` (página de releases de `thewh1teagle/kokoro-onnx` en GitHub).
2. **`timeline.py`**: calcula la duración de cada escena a partir de la locución → `timeline.json`. Cópialo como `src/ad-timeline.json`.
3. **`music.py`**: música compuesta por código, 100 % libre de derechos.
   - `son`: piano montuno, tumbao, clave y maracas.
   - `moderno`: pads, arpegios y bombo.
4. **`comp.py`**: coloca las capturas reales de la app sobre las pantallas verdes de las imágenes (perspectiva y limpieza del verde) con OpenCV.
5. **`mix.py`**: mezcla voz y música; la música baja cuando habla la voz.
   - Resultado: `mix_A.wav` (Dora + son) y `mix_B.wav` (Alex + moderno).
   - Convertir a MP3 en `public/ad/`.

Después: `npm run render` genera `out/CajaMaster-AnuncioA.mp4` y `out/CajaMaster-AnuncioB.mp4`.
