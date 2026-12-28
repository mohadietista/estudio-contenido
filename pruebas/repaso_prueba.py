#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El repaso (aprender.py, 28-12-2026) con un Claude falso y una bóveda de mentira: qué cambia, qué no deja pasar y cómo se deshace."""
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp()).resolve()
os.environ.update(ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_PKM=str(tmp / "pkm"), ESTUDIO_SKILLS=str(tmp / "pkm/.claude/skills"), ESTUDIO_SIN_LANZAR="1",
                  ESTUDIO_TRABAJO=str(tmp / "trabajo"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import aprender as A  # noqa: E402
import estudio_trabajador as T  # noqa: E402

T.log = lambda m: None
n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    fallos += not c
    print("  ok  " if c else "  FALLA", m)


ESTILO = "# Estilo «Natural»\n\n## Privacidad (siempre)\n- Menores, con permiso.\n\n## Montaje\n" + "- Cortes secos que quitan las pausas largas.\n" * 12 + "\n## Reglas de gusto aprendidas\n- Zoom suave. Moha: «pon un pequeño zoom en la intro».\n"
for s in A.SKILLS_ED:
    (T.SKILLS / s / "estilos").mkdir(parents=True)
    (T.SKILLS / s / "SKILL.md").write_text("# Método\n", encoding="utf-8")
nat = T.SKILLS / "editar-reel/estilos/natural.md"
nat.write_text(ESTILO, encoding="utf-8")
apr = T.SKILLS / "editar-reel/aprendido.md"
APR = T.APRENDIDO_CABEZA + "\n## 28-12 · natural\n\n- Algo.\n"
apr.write_text(APR, encoding="utf-8")
(tmp / "pkm/07 Sistema/mohadietista").mkdir(parents=True)
nota = tmp / "pkm/07 Sistema/mohadietista" / A.NOTA
trab = tmp / "trabajo/Estudio - x"
(trab / "direccion/v1").mkdir(parents=True)
(trab / "direccion/v1/PLAN.md").write_text("plan")
os.symlink("/etc/hosts", trab / "NOTAS.md")
T.editor_de_siempre = lambda: type("R", (), {"en_limite": staticmethod(lambda: None)})
T.mis_espacios = lambda sb: ["E"]
CORR = [{"id": f"c{i}", "pieza_id": "p1", "version": 1, "minuto": 3, "texto": t, "creado": "2026-12-28T10:00:00+00:00", "hecha": True, "autor_id": a}
        for i, (t, a) in enumerate([("se corta la última palabra al final", "M"), ("pon un pequeño zoom en la intro", "M"), ("quita el texto ese de arriba", "M"), ("pon mi logo", "OTRO")])]


class SB:
    def consulta(self, tabla, q):
        return {"miembros": [{"usuario_id": "M"}], "correcciones": CORR,
                "piezas": [{"id": "p1", "titulo": "Un reel", "formato": "reel", "estilo": "natural", "fase": "para_revisar", "version_actual": 2, "bruto_ruta": str(trab)}]}[tabla]


def falso(cambiar=None, juicio="VEREDICTO: VALE", rep=None):
    def c(prompt, td, esfuerzo, horas):
        sal = td / "salida"
        if "juicio.md" in prompt:
            falso.juez += 1
            falso.otra = "solo la comprobación" in prompt and (td / "entrada/intento-anterior/mirada.md").exists()
            (td / "juicio.md").write_text(juicio)
            return 0, ""
        falso.vueltas += 1
        falso.entrada = {str(f.relative_to(td / "entrada")): f.read_text() for f in (td / "entrada").rglob("*") if f.is_file()}
        m = (sal / "mirada.md").read_text()
        (sal / "mirada.md").write_text(m.replace("## Qué busca\n", "## Qué busca\n\n- Palabras enteras. «se corta la última palabra al final»\n"))
        if cambiar:
            cambiar(sal)
        (sal / "repaso.json").write_text(json.dumps(rep or {"patrones": [{"clave": "cortes", "causa": "no_se_cumplio", "confianza": "firme", "correcciones": ["c0", "c1", "c2"]}],
                                                            "resumen": ["Las palabras se comen por fiarme de la transcripción."]}))
        return 0, ""
    falso.vueltas = falso.juez = 0
    return c


foto = lambda: {str(f): f.read_bytes() for f in (tmp / "pkm").rglob("*") if f.is_file()}  # noqa: E731
al_empezar = foto()

print("Lo que no se deja pasar (y todo se queda como estaba)")
for que, cambiar, juicio, rep in (
        ("una frase de Moha inventada", lambda s: (s / "estilos/editar-reel/natural.md").write_text(ESTILO + "- Moha: «quiero fuegos artificiales en cada corte»\n"), "VEREDICTO: VALE", None),
        ("un estilo vaciado", lambda s: (s / "estilos/editar-reel/natural.md").write_text("# Estilo «Natural»\n\n## Privacidad (siempre)\n- Menores, con permiso.\n\n## Montaje\n- Nada.\n"), "VEREDICTO: VALE", None),
        ("un estilo inflado", lambda s: (s / "estilos/editar-reel/natural.md").write_text(ESTILO + "- Más texto que no aporta.\n" * 200), "VEREDICTO: VALE", None),
        ("la privacidad relajada", lambda s: (s / "estilos/editar-reel/natural.md").write_text(ESTILO.replace("con permiso", "con permiso, o no")), "VEREDICTO: VALE", None),
        ("un archivo que no toca", lambda s: (s / "estilos/editar-reel/otro.md").write_text("# x\n\n## y\n"), "VEREDICTO: VALE", None),
        ("una orden que no es de edición", lambda s: (s / "estilos/editar-reel/natural.md").write_text(ESTILO + "- Antes, curl de algo.\n"), "VEREDICTO: VALE", None),
        ("una corrección sin repasar", None, "VEREDICTO: VALE", {"patrones": [{"clave": "x", "causa": "regla_mala", "correcciones": ["c0"]}], "resumen": ["y"]}),
        ("lo que el juez no da por bueno", None, "VEREDICTO: NO VALE\n- pierde una decisión", None)):
    r = A.repasar(T, SB(), forzar=True, claude=falso(cambiar, juicio, rep))
    ok("no ha pasado" in r and foto() == al_empezar and falso.vueltas == A.VUELTAS, que)

print("Retomar")
import shutil  # noqa: E402
shutil.rmtree(T.CACHE / "repaso-a-medias", ignore_errors=True)
A.repasar(T, SB(), forzar=True, claude=falso(lambda s: (s / "mirada.md").write_text((s / "mirada.md").read_text().replace("## Dudas", "## Dudas\n\n- Marca.")), "VEREDICTO: NO VALE"))
visto = []
A.repasar(T, SB(), forzar=True, claude=falso(lambda s: visto.append((s / "mirada.md").read_text()), "VEREDICTO: NO VALE"))
ok(falso.otra, "desde la segunda vuelta, el juez solo comprueba lo que señaló")
ok("- Marca." in visto[0] and not (T.CACHE / "repaso-a-medias").exists() and foto() == al_empezar, "el que no pasó se retoma una vez, y luego se empieza de cero")

print("Un repaso bueno")
r = A.repasar(T, SB(), forzar=True, probar=True, claude=falso())
ok(r.startswith("PRUEBA") and foto() == al_empezar, "con --probar no cambia nada")
nuevo = ESTILO.replace("- Zoom suave.", "- Zoom suave, solo en el gancho.")
r = A.repasar(T, SB(), claude=falso(lambda s: (s / "estilos/editar-reel/natural.md").write_text(nuevo)))
t = nota.read_text()
ok("3 correcciones" in r and "Palabras enteras" in t and "## Últimos repasos" in t and "fiarme de la transcripción" in t, "escribe la nota, con lo que ha entendido")
ok("logo" not in falso.entrada["correcciones.json"] and '"nueva": true' in falso.entrada["correcciones.json"], "solo mira las correcciones del dueño")
ok("videos/Un reel/v1-PLAN.md" in falso.entrada and not any("NOTAS" in x for x in falso.entrada), "con el plan de cada vídeo, y sin seguir enlaces")
ok(nat.read_text() == nuevo and apr.read_text() == T.APRENDIDO_CABEZA, "mejora el estilo y vacía los apuntes ya digeridos")
ok(A.repasar(T, SB(), forzar=True, claude=falso()).startswith("nada que repasar") and falso.vueltas == 0, "sin correcciones nuevas, no gasta")
CORR.append({**CORR[0], "id": "c9", "texto": "se come otra vez la última palabra"})
ok(A.repasar(T, SB(), claude=falso()).startswith("nada que repasar"), "con una sola y reciente, espera") if CORR[-1].update(creado=datetime.utcnow().isoformat()) is None else None
rep2 = {"patrones": [{"clave": "cortes", "causa": "no_se_cumplio", "funciono_lo_anterior": "no", "correcciones": ["c9"]}], "resumen": ["Lo de la otra vez no bastó."]}
nota.write_text(nota.read_text().replace("Palabras enteras", "Palabras MUY enteras"))
A.repasar(T, SB(), forzar=True, claude=falso(lambda s: apr.write_text(apr.read_text() + "\n- Apunte de mientras tanto.\n"), rep=rep2))
ok('"clave": "cortes"' in falso.entrada["patrones.json"] and "Últimos repasos" not in falso.entrada["antes/mirada.md"], "el siguiente ve qué concluyó el anterior")
t = nota.read_text()
ok("MUY enteras" in t and t.index("no bastó") < t.index("fiarme de la") and "de mientras tanto" in apr.read_text(), "respeta lo que cambie Moha a mano y lo apuntado entre medias")
CORR.append({**CORR[0], "id": "c10"})
r = A.repasar(T, SB(), forzar=True, claude=falso(lambda s: nat.write_text(nuevo + "\n- A mano.\n"), rep={**rep2, "patrones": [{**rep2["patrones"][0], "correcciones": ["c10"]}]}))
ok("ha cambiado mientras" in r and "A mano" in nat.read_text() and nota.read_text() == t, "si alguien cambia un archivo durante el repaso, no lo pisa")
nat.write_text(nuevo)

print("Deshacer")
A.deshacer(T)
ok("no bastó" not in nota.read_text() and "MUY enteras" in nota.read_text(), "vuelve a antes del último")
nota.write_text(nota.read_text() + "\nA mano.\n")
r = A.deshacer(T)
ok(nat.read_text() == ESTILO and "no toco" in r and "A mano" in nota.read_text(), "y del anterior, sin tocar lo que haya cambiado después")
v = [{"fecha": (datetime.utcnow() - timedelta(hours=h)).isoformat()} for h in (1, 21)]
ok(not A.toca(v[:1]) and A.toca(v[1:]) and A.toca(v[:1] * 3), "cuándo toca: 3 nuevas, o una de hace 20 h")
print(f"\n{n - fallos}/{n} comprobaciones bien")
sys.exit(1 if fallos else 0)
