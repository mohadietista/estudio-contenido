#!/usr/bin/env python3
"""Cuánto habla el trabajador con Supabase en reposo (H3, auditoría del 21-12-2026): peticiones y bytes de cada `vuelta`
con un Supabase de juguete que lo cuenta todo. Sin red. Se le puede pasar otro estudio_trabajador.py para comparar:
  python3 pruebas/salida_prueba.py                      (el de esta carpeta; falla si una vuelta en reposo pasa de 3 peticiones)
  python3 pruebas/salida_prueba.py /ruta/otro/estudio_trabajador.py --medir   (solo mide, para el «antes»)"""
import importlib.util
import json
import os
import sys
import tempfile
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.dont_write_bytecode = True
AQUI = Path(__file__).resolve().parent.parent
ruta = Path(next((a for a in sys.argv[1:] if not a.startswith("--")), AQUI / "trabajador/estudio_trabajador.py"))
solo_medir = "--medir" in sys.argv
tmp = Path(tempfile.mkdtemp(prefix="estudio-salida-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U-MOHA\n")
os.environ.update(ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_SKILLS=str(tmp / "sin-skills"), ESTUDIO_ENTRADA=str(tmp / "no-existe"), ESTUDIO_DRIVE=str(tmp / "sin-drive"), ESTUDIO_PANEL_ESTADO=str(tmp / "panel.json"),
                  ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_RESPALDOS=str(tmp / "respaldos"), ESTUDIO_DRIVE_RESPALDOS=str(tmp / "drive"))
spec = importlib.util.spec_from_file_location("trabajador_medido", ruta)
T = importlib.util.module_from_spec(spec)
sys.path.insert(0, str(ruta.parent))
spec.loader.exec_module(T)


class Contador:
    """Supabase de juguete: responde con filas plausibles y cuenta peticiones y bytes (de ida y de vuelta)."""
    def __init__(self):
        pieza = {"id": "P1", "espacio_id": "E1", "titulo": "Una pieza con su título", "editar": None, "fase": "grabado"}
        self.t = {"miembros": [{"espacio_id": "E1", "usuario_id": "U-MOHA", "email": "dueno@prueba.test", "rol": "dueno"}],
                  "piezas": [dict(pieza, id=f"P{i}", titulo=f"Pieza {i} " + "x" * 40) for i in range(30)],
                  "editor_estado": [{"espacio_id": "E1", "que": "esperando", "pedidos": [], "hecho": [{"hora": "x", "texto": "y" * 80}] * 30}],
                  "editor_latido": [], "mensajes": [], "ediciones": [], "canales": []}
        self.n = self.bytes = 0
        self.log = []

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        self.n += 1
        u = urllib.parse.urlparse(ruta)
        tabla = u.path.rsplit("/", 1)[-1]
        q = dict(urllib.parse.parse_qsl(u.query))
        filas = [f for f in self.t.get(tabla, []) if all(str(f.get(k)) == v[3:] for k, v in q.items() if v.startswith("eq."))]
        for k, v in q.items():
            if v.startswith("in."):
                filas = [f for f in filas if str(f.get(k)) in v[4:-1].split(",")]
            elif v.startswith("is."):
                filas = [f for f in filas if f.get(k) is {"null": None, "true": True, "false": False}[v[3:]]]
            elif v.startswith("lt."):
                filas = [f for f in filas if f.get(k) is not None and str(f.get(k)) < urllib.parse.unquote(v[3:])]
        if q.get("limit"):
            filas = filas[:int(q["limit"])]
        sel = q.get("select")
        if sel and sel != "*":
            filas = [{k: f.get(k) for k in sel.split(",")} for f in filas]
        minimo = "return=minimal" in str((cab or {}).get("Prefer", ""))
        resp = None if metodo in ("PATCH", "POST") and minimo else (filas if metodo == "GET" else cuerpo)
        self.bytes += len(json.dumps(cuerpo or "")) + len(ruta) + (len(json.dumps(resp)) if resp is not None else 0)
        self.log.append(f"{metodo} {u.path.rsplit('/', 1)[-1]}")
        return resp


F = Contador()
sb = T.cliente(F)
lanzados = []
por_vuelta = []
for i in range(4):
    antes, b0 = F.n, F.bytes
    try:
        try:
            T.vuelta(sb, lanzar_trabajo=lambda: lanzados.append("trabajo"), lanzar_chat=lambda: lanzados.append("chat"), lanzar_respaldo=lambda: lanzados.append("respaldo"))
        except TypeError:
            T.vuelta(sb, lanzar_trabajo=lambda: lanzados.append("trabajo"), lanzar_chat=lambda: lanzados.append("chat"))
    except TypeError:
        T.vuelta(sb)
    por_vuelta.append((F.n - antes, F.bytes - b0, F.log[antes:]))
    # siguiente vuelta, como si pasaran 15 s (el latido sube como mucho cada 100 s)
    try:
        (Path(os.environ["ESTUDIO_CACHE"]) / "latido").write_text((datetime.now(timezone.utc) - timedelta(seconds=15 * (i + 1) - 99)).isoformat() if i == 0 else datetime.now(timezone.utc).isoformat())
    except OSError:
        pass
print(f"Trabajador: {ruta}")
for i, (n, b, l) in enumerate(por_vuelta, 1):
    print(f"  vuelta {i}: {n} peticiones, {b} bytes · {', '.join(l)}")
reposo = por_vuelta[1:]
media_n = sum(n for n, _, _ in reposo) / len(reposo)
media_b = sum(b for _, b, _ in reposo) / len(reposo)
print(f"  en reposo (vueltas 2-4): {media_n:.1f} peticiones y {media_b:.0f} bytes por vuelta · al mes, cada 15 s: {media_n * 172800:.0f} peticiones y {media_b * 172800 / 1e6:.0f} MB")
if solo_medir:
    sys.exit(0)
ok = all(n <= 3 for n, _, _ in reposo)
print(("  ok   " if ok else "  FALLA") + " una vuelta en reposo hace 3 peticiones o menos")
ok2 = not any("DELETE" in x for x in F.log)
print(("  ok   " if ok2 else "  FALLA") + " en reposo no borra nada")
ok = ok and ok2
sys.exit(0 if ok else 1)
