# Validador del lote de ENTRADA (datos originales). Se ejecuta ANTES de cualquier limpieza,
# para que un dato inválido haga fallar el CI y no sea corregido o descartado en silencio.
# Uso: python scripts/validar_lote.py lotes
import json, re, sys
from pathlib import Path
import numpy as np, pandas as pd
RAIZ = Path(__file__).resolve().parents[1]
REQ = ["fecha_captura", "empresa", "marca", "modelo", "version", "anio_modelo", "carroceria", "combustible",
       "precio_lista_usd", "moneda_original", "descuento_usd", "precio_final_usd", "precio_publicado_texto"]
NUMERICAS = ["anio_modelo", "precio_lista_usd", "descuento_usd", "precio_final_usd", "potencia_hp", "torque_nm", "plazas", "peso_kg"]

def cargar_config():
    return json.loads((RAIZ / "config.json").read_text(encoding="utf-8"))

def parse_precio(t):
    if not isinstance(t, str): return np.nan
    m = re.search(r"\d[\d.,]*", t)
    if not m: return np.nan
    s = m.group(0).rstrip(".,")
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+", s): return float(re.sub(r"[.,]", "", s))
    if re.fullmatch(r"\d+[.,]\d{1,2}", s): return float(s.replace(",", "."))
    return float(re.sub(r"[.,]", "", s))

def validar(df, cfg, nombre="lote"):
    """Devuelve la lista de incumplimientos (vacía si el lote es válido)."""
    v = []
    def add(regla, mask, col, detalle):
        for i in np.flatnonzero(np.asarray(mask, dtype=bool)):
            val = df[col].iloc[i] if col in df.columns else None
            v.append({"lote": nombre, "linea_csv": int(i) + 2, "regla": regla, "columna": col, "valor": val, "detalle": detalle})
    faltan = [c for c in REQ if c not in df.columns]
    if faltan:
        return [{"lote": nombre, "linea_csv": 1, "regla": "V01 columnas requeridas", "columna": ",".join(faltan), "valor": None, "detalle": "faltan columnas"}]
    if len(df) == 0:
        return [{"lote": nombre, "linea_csv": 1, "regla": "V00 lote vacío", "columna": "", "valor": None, "detalle": "sin filas"}]
    add("V02 fecha válida", pd.to_datetime(df["fecha_captura"], errors="coerce").isna(), "fecha_captura", "fecha ilegible o vacía")
    n = {c: pd.to_numeric(df[c], errors="coerce") for c in NUMERICAS if c in df.columns}
    for c, s in n.items():
        add("V03 numérico sin texto", df[c].notna() & s.isna(), c, "valor no numérico en columna numérica")
    p, d, f = n["precio_lista_usd"], n["descuento_usd"], n["precio_final_usd"]
    add("V04 precio presente", p.isna(), "precio_lista_usd", "precio de lista vacío")
    add("V05 precio positivo", p.notna() & (p <= 0), "precio_lista_usd", "precio de lista <= 0")
    add("V06 precio plausible", p.notna() & (p > 0) & ~p.between(cfg["precio_min_usd"], cfg["precio_max_usd"]), "precio_lista_usd",
        f"fuera de {cfg['precio_min_usd']}–{cfg['precio_max_usd']} USD")
    add("V07 moneda USD", df["moneda_original"].astype(str).str.upper().str.strip() != "USD", "moneda_original", "moneda distinta de USD")
    add("V08 descuento válido", d.notna() & ((d < 0) | (d > p.fillna(np.inf))), "descuento_usd", "descuento negativo o mayor que el precio")
    add("V09 precio final coherente", f.notna() & ((f - (p - d.fillna(0))).abs() > 1), "precio_final_usd", "final distinto de lista − descuento")
    pt = df["precio_publicado_texto"].map(parse_precio)
    add("V10 texto de precio coincide", pt.notna() & p.notna() & ((pt - p).abs() > 1), "precio_lista_usd", "no coincide con precio_publicado_texto")
    add("V11 año modelo", n["anio_modelo"].notna() & ~n["anio_modelo"].between(2023, 2028), "anio_modelo", "fuera de 2023–2028")
    add("V12 carrocería permitida", ~df["carroceria"].isin(cfg["carrocerias_alcance"]), "carroceria", "carrocería fuera del alcance")
    add("V13 potencia plausible", n["potencia_hp"].notna() & ~n["potencia_hp"].between(50, 600), "potencia_hp", "fuera de 50–600 hp")
    add("V14 plazas plausibles", n["plazas"].notna() & ~n["plazas"].between(2, 9), "plazas", "fuera de 2–9")
    add("V15 peso plausible", n["peso_kg"].notna() & ~n["peso_kg"].between(900, 2600), "peso_kg", "fuera de 900–2600 kg")
    add("V16 marca y modelo", df["marca"].isna() | df["modelo"].isna(), "modelo", "marca o modelo vacío")
    return v

def main(carpeta="lotes"):
    cfg = cargar_config(); archivos = sorted(Path(carpeta).glob("lote_*.csv"))
    if not archivos:
        print(f"ERROR: no hay archivos lote_*.csv en {carpeta}/"); return 1
    todo = []
    for a in archivos:
        viol = validar(pd.read_csv(a), cfg, a.name); todo += viol
        print(f"{'OK   ' if not viol else 'FALLA'} {a.name}: {len(viol)} incumplimientos")
    if todo:
        print("\nINCUMPLIMIENTOS (el lote NO se procesa ni se publica):")
        print(pd.DataFrame(todo).to_string(index=False)); return 1
    print(f"\nValidación correcta: {len(archivos)} lote(s)."); return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "lotes"))
