# Informe de Evidently: captura inicial (referencia) vs actualización. Si falta alguna captura, se omite sin error.
# Uso: python scripts/informe_evidently.py [salida] [carpeta_html]
import sys
from pathlib import Path
import pandas as pd
IN = Path(sys.argv[1] if len(sys.argv) > 1 else "salida"); OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "_site/evidently")
try:
    ref = pd.read_csv(IN / "preparado_captura_inicial.csv"); act = pd.read_csv(IN / "preparado_actualizacion.csv")
except Exception as e:
    print("Sin captura inicial o sin actualización; informe omitido:", e); sys.exit(0)
if ref.empty or act.empty:
    print("Referencia o actualización vacía; informe omitido."); sys.exit(0)
cols = [c for c in ["empresa", "marca", "combustible", "carroceria", "transmision_limpia", "precio_lista_usd", "descuento_pct", "potencia_hp",
                    "peso_kg", "n_equipamiento", "completitud_pct"] if ref[c].notna().any() and act[c].notna().any()]
OUT.mkdir(parents=True, exist_ok=True); ruta = OUT / "informe_evidently.html"
try:
    try:   # API nueva (>= 0.7)
        from evidently import Report
        from evidently.presets import DataDriftPreset
        Report([DataDriftPreset()]).run(current_data=act[cols], reference_data=ref[cols]).save_html(str(ruta))
    except ImportError:   # API anterior (0.4.x)
        from evidently.report import Report
        from evidently.metric_preset import DataDriftPreset
        r = Report(metrics=[DataDriftPreset()]); r.run(reference_data=ref[cols], current_data=act[cols]); r.save_html(str(ruta))
    print("Informe guardado en", ruta)
except Exception as e:
    print("No se pudo generar el informe de Evidently:", type(e).__name__, e); sys.exit(1)
