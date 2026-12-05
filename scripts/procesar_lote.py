# Procesa TODOS los lotes de lotes/ (limpieza equivalente a la del Colab 1), aplica el modelo guardado (Colab 2)
# y deja en salida/ los archivos que usan el dashboard y Evidently.
# Uso: python scripts/procesar_lote.py [lotes] [salida]
import json, re, shutil, sys
from pathlib import Path
import numpy as np, pandas as pd, joblib
RAIZ = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(RAIZ / "scripts"))
from validar_lote import parse_precio, cargar_config
CFG = cargar_config()
FLAGS = ["incluye_impuestos", "frenado_emergencia", "control_estabilidad", "alerta_colision_frontal", "alerta_cambio_carril",
         "control_crucero_adaptativo", "camara_360", "sensores_reversa", "sensores_delanteros", "asistente_pendiente",
         "monitor_presion_neumaticos", "isofix", "techo_panoramico", "carplay_android_auto", "carga_inalambrica",
         "encendido_remoto", "llave_inteligente", "freno_mano_electrico", "faros_led", "rieles_techo", "mantenimiento_prepagado"]
NUM = ["anio_modelo", "precio_lista_usd", "descuento_usd", "precio_final_usd", "cuota_mensual_usd", "plazo_meses", "cilindrada_cc",
       "potencia_hp", "torque_nm", "n_cilindros", "consumo_km_l", "n_velocidades", "plazas", "maletero_litros", "largo_mm", "ancho_mm",
       "alto_mm", "distancia_ejes_mm", "tanque_litros", "peso_kg", "altura_libre_mm", "n_airbags", "n_funciones_adas", "pantalla_pulgadas",
       "n_parlantes", "aro_pulgadas", "garantia_anios", "garantia_km", "colores_disponibles"] + FLAGS
TXT = ["empresa", "fuente_url", "actor_apify", "precio_publicado_texto", "marca", "modelo", "version", "carroceria", "segmento",
       "moneda_original", "combustible", "tipo_motor", "transmision", "traccion", "modos_manejo", "tapiceria", "climatizador",
       "audio_marca", "tipo_aro", "neumatico", "disponibilidad", "tipo_registro"]
RANGOS = {"anio_modelo": (2023, 2028), "potencia_hp": (50, 600), "torque_nm": (80, 900), "cilindrada_cc": (800, 4000), "n_cilindros": (3, 8),
          "consumo_km_l": (5, 40), "n_velocidades": (4, 10), "plazas": (2, 9), "maletero_litros": (100, 1200), "largo_mm": (3500, 5500),
          "ancho_mm": (1600, 2100), "alto_mm": (1350, 2000), "distancia_ejes_mm": (2300, 3100), "tanque_litros": (30, 100),
          "peso_kg": (900, 2600), "altura_libre_mm": (120, 260), "n_airbags": (0, 12), "n_funciones_adas": (0, 40),
          "pantalla_pulgadas": (5, 20), "n_parlantes": (2, 16), "aro_pulgadas": (14, 22), "garantia_anios": (1, 10),
          "garantia_km": (10000, 300000), "colores_disponibles": (1, 15)}
AUX = ("fila_excel", "archivo_lote")

def txt(x): return re.sub(r"\s+", " ", x).strip() if isinstance(x, str) else x
def canonico(s):
    k = s.str.casefold(); mapa = s.groupby(k).agg(lambda x: x.value_counts().index[0]); return k.map(mapa).where(s.notna())
def z_rob(s):
    m = s.median(); mad = (s - m).abs().median()
    return pd.Series(0.0, index=s.index) if (len(s) < 5 or mad == 0) else 0.6745 * (s - m) / mad

def limpiar(raw):
    rep = {"filas_entrada": int(len(raw))}; df = raw.copy()
    for c in NUM:
        if c in df: df[c] = pd.to_numeric(df[c], errors="coerce")
    df["fecha_captura"] = pd.to_datetime(df["fecha_captura"], errors="coerce")
    for c in TXT:
        if c in df: df[c] = df[c].map(txt)
    df["empresa_original"] = df["empresa"]; df["empresa"] = np.where(df["empresa"].str.startswith("Taiyo"), "Taiyo Motors", df["empresa"])
    for c in ["tipo_energia", "moneda_original", "traccion"]:
        if c in df: df[c] = df[c].map(lambda x: x.upper() if isinstance(x, str) else x)
    vacias = [c for c in df.columns if c not in AUX and df[c].isna().all()]; df = df.drop(columns=vacias)
    flags = [c for c in FLAGS if c in df.columns]
    dup = df.duplicated(subset=[c for c in df.columns if c not in AUX]); rep["duplicados_exactos"] = int(dup.sum()); df = df[~dup].copy()
    df["modelo"] = canonico(df["modelo"]); df["version"] = canonico(df["version"])
    gen = df["version"].str.contains(r"^versi[oó]n publicada|^no especificada|^sin especificar", case=False, regex=True, na=False)
    df["version_especifica"] = df["version"].notna() & ~gen; df["version_limpia"] = np.where(df["version_especifica"], df["version"], "sin especificar")
    df["precio_texto_usd"] = df["precio_publicado_texto"].map(parse_precio)
    sl = df["precio_lista_usd"].isna() & df["precio_texto_usd"].notna(); df.loc[sl, "precio_lista_usd"] = df.loc[sl, "precio_texto_usd"]
    df["precio_texto_coincide"] = (df["precio_texto_usd"] - df["precio_lista_usd"]).abs() < 1
    nu = df["precio_lista_usd"].notna() & (df["moneda_original"] != "USD")
    for c in ["precio_lista_usd", "descuento_usd", "precio_final_usd"]: df.loc[nu, c] = np.nan
    df.loc[df["precio_lista_usd"] <= 0, "precio_lista_usd"] = np.nan
    df.loc[df["descuento_usd"].notna() & ((df["descuento_usd"] < 0) | (df["descuento_usd"] > df["precio_lista_usd"].fillna(np.inf))), "descuento_usd"] = np.nan
    df["tiene_precio"] = df["precio_lista_usd"].notna(); df["tiene_descuento"] = df["descuento_usd"].notna()
    df["precio_final_calc_usd"] = np.where(df["tiene_precio"], df["precio_lista_usd"] - df["descuento_usd"].fillna(0), np.nan)
    df["descuento_pct"] = np.where(df["tiene_descuento"] & df["tiene_precio"], df["descuento_usd"] / df["precio_lista_usd"] * 100, np.nan)
    df["tipo_motor_limpio"] = [("Híbrido e-POWER" if isinstance(t, str) and "e-power" in t.lower() else c) for t, c in zip(df["tipo_motor"], df["combustible"])]
    df["transmision_limpia"] = df["transmision"].map(lambda t: np.nan if not isinstance(t, str) else ("CVT" if t.lower() == "cvt" else "Manual" if t.lower() == "manual" else "Automática"))
    df["traccion_grupo"] = df["traccion"].map(lambda x: np.nan if not isinstance(x, str) else ("AWD" if x.upper() in ("AWD", "4X4") else "2WD"))
    df["es_promocion"] = df["disponibilidad"].str.contains("promoci", case=False, na=False)
    df["disponibilidad_limpia"] = np.where(df["es_promocion"], "Promoción", df["disponibilidad"]); df.loc[df["disponibilidad"].isna(), "disponibilidad_limpia"] = np.nan
    df["condicion_precio"] = np.select([df["es_promocion"], df["disponibilidad"] == "Preventa"], ["promoción", "preventa"], "lista")
    for c, (lo, hi) in RANGOS.items():
        if c in df: df.loc[df[c].notna() & ~df[c].between(lo, hi), c] = np.nan
    for c in flags: df.loc[df[c].notna() & ~df[c].isin([0, 1]), c] = np.nan
    fuera = ~df["carroceria"].isin(CFG["carrocerias_alcance"]); rep["fuera_de_alcance"] = int(fuera.sum()); df = df[~fuera].copy()
    mapa = df.dropna(subset=["segmento"]).groupby(["marca", "modelo"])["segmento"].agg(lambda s: s.value_counts().index[0])
    df["segmento"] = [s if isinstance(s, str) else mapa.get((m, mo), np.nan) for s, m, mo in zip(df["segmento"], df["marca"], df["modelo"])]
    df["id_modelo"] = df["marca"] + " " + df["modelo"]
    df["id_producto"] = df["id_modelo"] + " | " + df["version_limpia"] + " | " + df["anio_modelo"].astype("Int64").astype(str)
    df["n_obs_mismo_dia"] = df.groupby(["fecha_captura", "id_producto"])["id_producto"].transform("size")
    df["z_precio_producto"] = df[df["tiene_precio"]].groupby("id_producto")["precio_lista_usd"].transform(z_rob); df["precio_atipico"] = df["z_precio_producto"].abs() > 3.5
    ctrl = ["fecha_captura", "empresa", "empresa_original", "fuente_url", "actor_apify", "precio_publicado_texto", "marca", "modelo", "version", "tipo_registro",
            "precio_lista_usd", "descuento_usd", "precio_final_usd", "moneda_original", "anio_modelo", "carroceria", "combustible", "tipo_energia"] + list(AUX)
    ficha = [c for c in df.columns if c in raw.columns and c not in ctrl]
    df["completitud_pct"] = (df[ficha].notna().mean(axis=1) * 100).round(1)
    df["n_equipamiento"] = df[flags].sum(axis=1, min_count=1); df["n_flags_informados"] = df[flags].notna().sum(axis=1)
    f_ref, f_act = pd.Timestamp(CFG["fecha_referencia"]), pd.Timestamp(CFG["fecha_actualizacion"])
    df["captura"] = df["fecha_captura"].map(lambda f: "inicial" if f == f_ref else ("actualizacion" if f == f_act else "intermedia"))
    df = df.sort_values(["fecha_captura", "empresa", "id_modelo", "fila_excel"]).reset_index(drop=True)
    df["id_fila"] = [f"{f:%Y%m%d}_{i:03d}" for i, f in zip(df.groupby("fecha_captura").cumcount() + 1, df["fecha_captura"])]
    rep["filas_salida"] = int(len(df)); return df, rep

def main(carpeta="lotes", salida="salida"):
    carpeta, salida = Path(carpeta), Path(salida); salida.mkdir(exist_ok=True)
    arch = sorted(carpeta.glob("lote_*.csv")); assert arch, f"No hay lotes en {carpeta}/"
    partes = []
    for a in arch:
        d = pd.read_csv(a); d["fila_excel"] = d.index + 2; d["archivo_lote"] = a.name; partes.append(d)
    df, rep = limpiar(pd.concat(partes, ignore_index=True)); rep["lotes"] = [a.name for a in arch]
    meta = json.loads((RAIZ / "modelos" / "metadata_modelo.json").read_text(encoding="utf-8"))
    falt = [c for c in meta["predictoras"] if c not in df.columns]
    if falt: raise SystemExit(f"ERROR: faltan predictoras del modelo tras la limpieza: {falt}")
    modelo = joblib.load(RAIZ / "modelos" / "modelo_precio_pipeline.joblib")
    df.to_csv(salida / "preparado_completo.csv", index=False, encoding="utf-8")
    for nombre, cap in [("preparado_captura_inicial.csv", "inicial"), ("preparado_actualizacion.csv", "actualizacion")]:
        df[df["captura"] == cap].to_csv(salida / nombre, index=False, encoding="utf-8")
    p = df.copy(); p["prediccion_usd"] = modelo.predict(p[meta["predictoras"]]).round(0)
    p["precio_real_usd"] = np.where(p["tiene_precio"], p["precio_lista_usd"], np.nan)
    p["error_usd"] = (p["prediccion_usd"] - p["precio_real_usd"]).round(0); p["error_pct"] = (p["error_usd"] / p["precio_real_usd"] * 100).round(1)
    p["precio_esperado_fuera_modelo_usd"] = p["prediccion_usd"]; p["vs_esperado_pct"] = ((p["precio_real_usd"] / p["prediccion_usd"] - 1) * 100).round(1)
    sep = meta["separacion"]; mapa = {m: c for c, ms in [("entrenamiento", sep["entrenamiento"]), ("validacion", sep["validacion"]), ("prueba", sep["prueba"])] for m in ms}
    p["conjunto"] = p["id_modelo"].map(mapa).fillna("lote_nuevo")
    p["tipo_prediccion"] = p["conjunto"].map({"prueba": "evaluable (modelo no vio este vehículo)", "validacion": "usada para validar/ajustar",
                                              "entrenamiento": "dentro de muestra (optimista)", "lote_nuevo": "modelo nuevo no evaluado"})
    cols = ["id_fila", "fecha_captura", "captura", "empresa", "marca", "modelo", "id_modelo", "id_producto", "version_limpia", "anio_modelo", "combustible",
            "carroceria", "condicion_precio", "tiene_descuento", "descuento_pct", "potencia_hp", "completitud_pct", "precio_real_usd", "prediccion_usd",
            "error_usd", "error_pct", "precio_esperado_fuera_modelo_usd", "vs_esperado_pct", "conjunto", "tipo_prediccion"]
    p[cols].to_csv(salida / "predicciones_dashboard.csv", index=False, encoding="utf-8")
    shutil.copy(RAIZ / "modelos" / "metricas_modelo.json", salida / "metricas_modelo.json"); shutil.copy(RAIZ / "modelos" / "shap_global.csv", salida / "shap_global.csv")
    (salida / "reporte_procesamiento.json").write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    print("OK:", rep)

if __name__ == "__main__":
    main(*(sys.argv[1:3]))
