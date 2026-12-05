# Dashboard SUV y Crossovers · Bolivia (IMCRUZ vs Nissan/Taiyo Motors)
Flujo automático: **lote CSV → validador → limpieza → modelo guardado → JSON del dashboard → GitHub Pages**.

## Estructura (mantén estos nombres)
```
index.html, css/styles.css, js/app.js      dashboard (se publica)
config.json                                fechas de referencia/actualización, carrocerías y límites de precio
lotes/            lote_AAAA-MM-DD.csv      LOTES ACTIVOS (lo que procesa el flujo)
lotes_listos/     lote_AAAA-MM-DD.csv      copias VÁLIDAS de cada captura (no se procesan; sirven para restaurar)
modelos/          modelo_precio_pipeline.joblib, metadata_modelo.json, metricas_modelo.json, shap_global.csv   ← del Colab 2
scripts/          validar_lote.py, procesar_lote.py, generar_datos_dashboard.py, informe_evidently.py
tests/            test_validador.py
.github/workflows/pipeline.yml             CI + CD
requirements.txt
```
`salida/` y `_site/` se generan solos (están en .gitignore). Los lotes deben llamarse `lote_AAAA-MM-DD.csv` y tener las mismas columnas que `Datos_Autos.xlsx`.

## Preparación (una sola vez)
1. Copia a `modelos/` los 4 archivos del Colab 2 (ver `modelos/LEEME.txt`).
2. En GitHub crea el repositorio y activa **Settings → Pages → Source: GitHub Actions** (antes del primer push).
3. Reproducir local: `pip install -r requirements.txt scikit-learn==<versión de metadata_modelo.json>`, luego
   `python -m pytest -q` · `python scripts/validar_lote.py lotes` · `python scripts/procesar_lote.py lotes salida` · `python scripts/generar_datos_dashboard.py salida data`
   y abre con Live Server (el dashboard lee `data/`).

## Los 4 escenarios (un commit distinto por escenario)
Primer push (una vez): `git init && git branch -M main && git remote add origin <URL>`.
| # | Qué hacer | Comandos | Resultado esperado |
|---|---|---|---|
| 1 Publicación inicial | Solo la captura inicial | `copy lotes_listos\lote_2026-11-28.csv lotes\` (Linux/Mac: `cp`) → `git add . && git commit -m "Escenario 1: publicación inicial" && git push -u origin main` | CI ✔, CD ✔, sitio con el commit del escenario 1 |
| 2 Actualización válida | Añadir la captura posterior | `copy lotes_listos\lote_2026-12-01.csv lotes\` → commit "Escenario 2…" → push | CI ✔, CD ✔, indicadores y predicciones actualizados, informe de Evidently disponible |
| 3 Error controlado | Dañar UN valor del lote (no el original) | `python -c "import pandas as pd; d=pd.read_csv('lotes/lote_2026-12-01.csv'); d.loc[10,'precio_lista_usd']=-5000; d.to_csv('lotes/lote_2026-12-01.csv',index=False)"` → commit "Escenario 3…" → push | CI ✘ (validador), CD omitido, el sitio conserva el commit del escenario 2 |
| 4 Recuperación | Restaurar el dato válido | `copy lotes_listos\lote_2026-12-01.csv lotes\` (sobrescribe) → commit "Escenario 4…" → push | CI ✔, CD ✔, nuevo commit visible en el sitio |
Antes de cada escenario guarda capturas: pestaña **Actions** (ejecución y su estado), **Pages** (URL), el pie del dashboard (sección *Data Sources & Methodology*: commit, fecha, Evidently) y `<URL del sitio>/version.json` (commit publicado).

## Tabla de evidencias (complétala para el informe)
| Escenario | Cambio | Resultado esperado | Resultado observado | CI | CD | Commit visible en Pages | Enlace a Actions |
|---|---|---|---|---|---|---|---|

## Qué valida el flujo
Pruebas del validador (pytest) → validación del lote **antes** de limpiar (precio ausente/≤0/fuera de 5 000–300 000 USD, moneda ≠ USD, descuento inválido, final ≠ lista − descuento, texto de precio ≠ número, año, carrocería, potencia, plazas, peso, columnas) → limpieza → modelo → JSON → publicación solo si todo pasó. Para cambiar límites edita `config.json`.

## Notas
- El modelo se entrena en Colab; el flujo solo lo aplica. La versión de scikit-learn se toma de `metadata_modelo.json`.
- En lotes nuevos, `precio_esperado` = predicción del modelo guardado (en el Colab era "dejar un modelo fuera"); el dashboard muestra `conjunto` y `tipo_prediccion` para no confundirlas.
- Un cambio entre capturas (Evidently) no demuestra por sí solo pérdida de desempeño del modelo.
- Los precios son publicados (referenciales); no se conocen ventas, inventario, demanda ni rentabilidad.
