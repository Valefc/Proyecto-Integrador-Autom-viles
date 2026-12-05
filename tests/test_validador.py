# Pruebas del validador: se ejecutan en el CI antes de validar el lote real.
import sys
from pathlib import Path
import pandas as pd, pytest
RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "scripts"))
from validar_lote import validar, cargar_config
CFG = cargar_config()

@pytest.fixture
def lote():
    return pd.read_csv(sorted((RAIZ / "lotes_listos").glob("lote_*.csv"))[0])

def reglas(df): return {x["regla"] for x in validar(df, CFG)}

def test_lote_valido_pasa(lote): assert validar(lote, CFG) == []
def test_precio_negativo(lote): lote.loc[3, "precio_lista_usd"] = -500; assert "V05 precio positivo" in reglas(lote)
def test_precio_absurdo(lote): lote.loc[3, "precio_lista_usd"] = 9_999_999; assert "V06 precio plausible" in reglas(lote)
def test_precio_vacio(lote): lote.loc[3, "precio_lista_usd"] = None; assert "V04 precio presente" in reglas(lote)
def test_moneda(lote): lote.loc[3, "moneda_original"] = "BOB"; assert "V07 moneda USD" in reglas(lote)
def test_descuento_mayor_que_precio(lote): lote.loc[3, "descuento_usd"] = 10**7; assert "V08 descuento válido" in reglas(lote)
def test_texto_no_coincide(lote): lote.loc[3, "precio_lista_usd"] = lote.loc[3, "precio_lista_usd"] + 5000; assert "V10 texto de precio coincide" in reglas(lote)
def test_columna_faltante(lote): assert "V01 columnas requeridas" in reglas(lote.drop(columns=["marca"]))
def test_texto_en_numerica(lote):
    lote["potencia_hp"] = lote["potencia_hp"].astype(object); lote.loc[3, "potencia_hp"] = "abc"; assert "V03 numérico sin texto" in reglas(lote)
def test_carroceria_fuera_de_alcance(lote): lote.loc[3, "carroceria"] = "Pickup"; assert "V12 carrocería permitida" in reglas(lote)
