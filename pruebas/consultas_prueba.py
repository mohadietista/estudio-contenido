#!/usr/bin/env python3
"""Cada cuánto pregunta el trabajador a Supabase cuando no hay nada que hacer (28-12-2026). Cada consulta deja un registro, y
los registros tienen cuota. Sin red: un Supabase que solo cuenta. El reloj se adelanta envejeciendo las marcas de la caché.
Uso: python3 pruebas/consultas_prueba.py"""
import os
import shutil
import sys
import tempfile
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="estudio-consultas-"))
os.environ.update(ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_ESPACIOS="E1", ESTUDIO_DRIVE=str(tmp / "sin-drive"), ESTUDIO_ENTRADA=str(tmp / "entrada"), ESTUDIO_LOG=str(tmp / "log"))
(tmp / "cache").mkdir(); (tmp / "entrada").mkdir()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_trabajador as T  # noqa: E402

n = fallos = 0


def ok(c, t):
    global n, fallos
    n += 1
    fallos += not c
    print(("ok    " if c else "FALLA ") + t)


T.CACHE, T.ENTRADA = tmp / "cache", tmp / "entrada"
T.log = T.log_una_vez = lambda *a, **k: None
T.mis_espacios = lambda sb: ["E1"]
T.metricas_espacio = lambda sb: "E1"
T.copia_activa = lambda: False
T.trabajo_en_marcha = T.chat_en_marcha = T.peticiones_en_marcha = T.respaldo_en_marcha = lambda: False
for f in ("latido", "publicar_cola", "sincronizar_metricas", "miniaturas_a_drive", "recoger_miniaturas", "copiar_documentacion", "sincronizar_estilos"):
    setattr(T, f, lambda *a, **k: None)
T.limpiar_previas = T.purgar_papelera = T.previas_huerfanas = lambda *a: 0


class Cuenta:
    def __init__(self):
        self.c, self.piezas = Counter(), []

    def consulta(self, tabla, q=""):
        self.c[tabla + (":colgadas" if "trabajando" in q else "")] += 1
        return self.piezas if tabla == "piezas" else []


sb, lanzado = Cuenta(), []


def vueltas(cuantas):
    for _ in range(cuantas):
        for f in T.CACHE.iterdir():   # pasan 15 s
            s = f.stat()
            os.utime(f, (s.st_atime - 15, s.st_mtime - 15))
        nada = lambda: None   # noqa: E731
        T.vuelta(sb, lanzar_trabajo=lambda: lanzado.append("trabajo"), lanzar_chat=nada, lanzar_respaldo=nada, lanzar_peticiones=nada, lanzar_ejemplos=nada)


vueltas(1); sb.c.clear()   # la primera lo mira todo
vueltas(40)                # 10 minutos
c = sb.c
print("En 10 minutos sin nada que hacer:", dict(c), "· total", sum(c.values()))
ok(c["mensajes"] == 40, "el chat, cada 15 s, como siempre")
ok(all(c[t] == 10 for t in ("piezas", "clips_peticiones", "carruseles_peticiones", "estilos_peticiones")), "la cola, los clips, los carruseles y los estilos, una vez por minuto")
ok(c["clips_peticiones:colgadas"] == 2 and c["carruseles_peticiones:colgadas"] == 2, "las que se cortaron, cada 5 minutos")
ok(not lanzado, "sin nada pendiente no se lanza el trabajo")

sb.piezas = [{"id": "P1", "titulo": "Una", "editar": "pedido", "editar_pedido": "x", "formato": "reel", "bruto_ruta": "/x"}]
vueltas(4)
ok(lanzado == ["trabajo"], "«Mandar a editar»: el trabajo sale en un minuto como mucho, una vez")
sb.piezas = []; lanzado.clear(); vueltas(4); lanzado.clear()
(T.ENTRADA / "bruto.mp4").write_bytes(b"x")
vueltas(1)
ok(lanzado == ["trabajo"], "un bruto nuevo en Drive se ve en la siguiente vuelta (15 s)")

shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)
