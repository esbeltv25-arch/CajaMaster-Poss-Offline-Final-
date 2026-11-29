import json, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
from kokoro_onnx.config import EspeakConfig
cfg = EspeakConfig(lib_path="/usr/lib/x86_64-linux-gnu/libespeak-ng.so.1", data_path="/usr/lib/x86_64-linux-gnu/espeak-ng-data")
k = Kokoro("models/kokoro-v1.0.onnx", "models/voices-v1.0.bin", espeak_config=cfg)
LINES = [
  ("hook", "¿Tienes un negocio en Cuba y todavía cuadras la caja con libreta y calculadora?"),
  ("brand", "Llegó Caja Máster: el punto de venta en tu teléfono."),
  ("sell", "Vende en segundos y cobra en efectivo, Transfermóvil o EnZona, en pesos, dólares o euros."),
  ("modes", "Úsala en el teléfono, en la tableta o en el ordenador."),
  ("offline", "Y funciona sin internet. Incluso en un apagón."),
  ("control", "Controla tu inventario y tus gastos, y pregúntale a la inteligencia artificial cómo vender más."),
  ("close", "Al final del día, tu cierre de caja listo. Sin libreta y sin errores."),
  ("cta", "Caja Máster. Escríbenos por guasap o Telegrám, y actívala hoy."),
]
out = {}
for voice in ["ef_dora", "em_alex"]:
    out[voice] = {}
    for key, text in LINES:
        s, sr = k.create(text, voice=voice, speed=1.05, lang="es-419")
        # trim silence
        idx = np.where(np.abs(s) > 0.01)[0]
        s = s[max(0, idx[0]-800): idx[-1]+2400]
        sf.write(f"vo_{voice}_{key}.wav", s, sr)
        out[voice][key] = round(len(s)/sr, 3)
        print(voice, key, out[voice][key])
json.dump(out, open("vo_durations.json", "w"), indent=1)
