"""Voice-over for ad script 2 («gestión del negocio»)."""
import json, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
from kokoro_onnx.config import EspeakConfig
cfg = EspeakConfig(lib_path="/usr/lib/x86_64-linux-gnu/libespeak-ng.so.1", data_path="/usr/lib/x86_64-linux-gnu/espeak-ng-data")
k = Kokoro("models/kokoro-v1.0.onnx", "models/voices-v1.0.bin", espeak_config=cfg)
LINES = [
  ("hook", "¿Sabes cuánto gana de verdad tu negocio cada mes?"),
  ("brand", "Con Caja Máster lo sabes al momento."),
  ("gastos", "Anota tus gastos y obtén tu registro de ingresos y gastos, con los impuestos calculados."),
  ("reports", "Informes en PDF y Excel, en el ordenador, la tableta o el teléfono."),
  ("sync", "Varios equipos conectados: lo que vende uno, lo ven todos."),
  ("secure", "Cada vendedor entra con su PIN. Tu caja, siempre segura."),
  ("ai", "Y la inteligencia artificial te explica tus números. Hasta en voz alta."),
  ("cta", "Caja Máster. Escríbenos por guasap o Telegrám, y actívala hoy."),
]
out = {}
for voice in ["ef_dora", "em_alex"]:
    out[voice] = {}
    for key, text in LINES:
        s, sr = k.create(text, voice=voice, speed=1.05, lang="es-419")
        idx = np.where(np.abs(s) > 0.01)[0]
        s = s[max(0, idx[0] - 800): idx[-1] + 2400]
        sf.write(f"vo2_{voice}_{key}.wav", s, sr)
        out[voice][key] = round(len(s) / sr, 3)
json.dump(out, open("vo2_durations.json", "w"), indent=1)
keys = [k_ for k_, _ in LINES]
pad = {"hook": 0.8, "brand": 0.7, "gastos": 0.7, "reports": 1.2, "sync": 0.9, "secure": 0.8, "ai": 0.8, "cta": 3.2}
scenes = []; t = 0.0
for key in keys:
    dur = round(max(out["ef_dora"][key], out["em_alex"][key]) + 0.3 + pad[key], 2)
    scenes.append({"key": key, "start": round(t, 2), "dur": dur}); t += dur
json.dump({"scenes": scenes, "total": round(t, 2)}, open("timeline2.json", "w"), indent=1)
print(scenes, round(t, 2))
