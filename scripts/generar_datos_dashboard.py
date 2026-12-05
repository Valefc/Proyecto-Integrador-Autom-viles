# Convierte las salidas de los Colabs (carpeta entrada/) en los JSON del dashboard (carpeta data/).
# Uso: python scripts/generar_datos_dashboard.py [entrada] [data]
import json, os, sys, datetime as dt
from pathlib import Path
import pandas as pd
IN = Path(sys.argv[1] if len(sys.argv) > 1 else "entrada"); OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "data")
OUT.mkdir(exist_ok=True)
def recs(df):
    return json.loads(df.astype(object).where(df.notna(), None).to_json(orient="records", force_ascii=False))
def save(n, o): (OUT / n).write_text(json.dumps(o, ensure_ascii=False, allow_nan=False), encoding="utf-8")
d = pd.read_csv(IN / "preparado_completo.csv")
save("datos_vehiculos.json", recs(d))
save("predicciones.json", recs(pd.read_csv(IN / "predicciones_dashboard.csv")))
save("metricas_modelo.json", json.loads((IN / "metricas_modelo.json").read_text(encoding="utf-8")))
save("shap_global.json", recs(pd.read_csv(IN / "shap_global.csv")))
def st(x):
    p = x.loc[x["precio_lista_usd"] > 0, "precio_lista_usd"]
    return {"n": int(len(x)), "marcas": int(x["marca"].nunique()), "modelos": int(x["id_modelo"].nunique()), "n_precio": int(len(p)),
            "precio_medio": float(p.mean()) if len(p) else None, "precio_mediana": float(p.median()) if len(p) else None,
            "precio_min": float(p.min()) if len(p) else None, "precio_max": float(p.max()) if len(p) else None}
ev = OUT.parent / "evidently" / "informe_evidently.html"
ind = {"fecha_generacion": dt.datetime.now().isoformat(timespec="seconds"), "commit": os.environ.get("GITHUB_SHA"),
       "repo": ("https://github.com/" + os.environ["GITHUB_REPOSITORY"]) if os.environ.get("GITHUB_REPOSITORY") else None,
       "evidently": "evidently/informe_evidently.html" if ev.exists() else None,
       "todos": st(d), "real": st(d[d["tipo_registro"] == "real"]), "sintetico": st(d[d["tipo_registro"] == "sintetico"])}
save("indicadores.json", ind)
print("OK ->", OUT, "| filas:", len(d))
