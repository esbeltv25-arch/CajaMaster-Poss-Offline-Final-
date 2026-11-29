import json
d = json.load(open("vo_durations.json"))
keys = ["hook","brand","sell","modes","offline","control","close","cta"]
pad = {"modes":1.4,"hook":0.7,"brand":0.7,"sell":0.6,"offline":0.7,"control":0.6,"close":0.6,"cta":3.2}
scenes=[]; t=0.0
for k in keys:
    dur = round(max(d["ef_dora"][k], d["em_alex"][k]) + 0.3 + pad[k], 2)
    scenes.append({"key":k,"start":round(t,2),"dur":dur}); t+=dur
json.dump({"scenes":scenes,"total":round(t,2)}, open("timeline.json","w"), indent=1)
print(scenes, round(t,2))
