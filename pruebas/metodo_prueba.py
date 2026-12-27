#!/usr/bin/env python3
"""Prueba del método de la 0.19.0 (trabajador/estudio_metodo.py) sin Claude: los cortes en pausas reales con la transcripción
por palabra, las muletillas del gancho, las cifras, el texto en pantalla y el juez (5 como mucho, de mejor a peor; si no pasa
ninguna, por qué). Uso: python3 pruebas/metodo_prueba.py"""
import json
import re
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_metodo as M  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


def palabras_de(frases):
    """Palabras con su segundo, repartidas en cada frase (con una pausa de 0,5 s entre frases)."""
    out = []
    for a, b, t in frases:
        ws = t.split()
        for k, w in enumerate(ws):
            out.append((round(a + (b - a - 0.5) * k / len(ws), 2), w))
    return out


FR = [(0, 4, "Muchas veces me cuentan el problema de que no me da tiempo a desayunar."),
      (4.5, 9, "Entonces lo que hago es preparar algo rápido, una tostada o"),
      (9.6, 14, "no pasa nada si empiezas poco a poco."),
      (14.5, 20, "Así que deja el desayuno hecho la noche antes.")]
tx = M.Tx([(a, b, t) for a, b, t in FR], palabras_de(FR))

print("Cortes con la transcripción por palabra")
aj = M.ajustar_a_pausas(1.8, 4, tx, texto="no me da tiempo a desayunar")
ok(aj and M.dicho_entre(tx, *aj).startswith("no me da tiempo"), f"el tramo puede empezar en la cita («no me da tiempo…»), dentro de una frase más larga · {aj}")
aj = M.ajustar_a_pausas(0, 3.6, tx)
ok(aj and M.dicho_entre(tx, *aj).endswith("desayunar."), f"el final va al final de la frase, no a mitad · {aj and M.dicho_entre(tx, *aj)[-20:]}")
aj = M.ajustar_a_pausas(4.5, 9, tx)
ok(aj is None or not M.dicho_entre(tx, *aj).endswith(" o"), "nunca se corta en una pausa que deja la frase colgada («…una tostada o»)")
ok(M.ajustar_a_pausas(40, 50, tx) is None, "fuera del vídeo (sin frases cerca), nada")

print("Tramos que se repiten")
base = {"titulo": "Sin tiempo", "problema": "p", "solucion": "s", "gancho_pantalla": "Algo que te pasa siempre"}
p_, mot = M.limpiar_clip({**base, "tramos": [{"desde": 14.5, "hasta": 20, "texto": FR[3][2]}, {"desde": 0, "hasta": 4, "texto": FR[0][2]}, {"desde": 14.5, "hasta": 20, "texto": FR[3][2]}]}, tx, 20)
ok(mot == [] or all("solapan" not in m for m in mot), f"un tramo idéntico a otro se quita (no se suspende por eso) · {mot}")
FRS = [(i * 10.0, i * 10.0 + 9.5, f"Esta es la frase {['uno', 'dos', 'tres', 'cuatro'][i]} y se entiende sola.") for i in range(4)]
txs = M.Tx(FRS, palabras_de(FRS))
p_, mot = M.limpiar_clip({**base, "tramos": [{"desde": 0, "hasta": 19.6, "texto": FRS[0][2] + " " + FRS[1][2]}, {"desde": 10, "hasta": 29.6, "texto": FRS[1][2] + " " + FRS[2][2]}]}, txs, 40)
ok(p_ is None and any("se solapan" in m for m in mot), f"dos tramos que se solapan a medias: suspende (se oiría dos veces) · {mot}")
r_ = M.limpiar_clip({**base, "tramos": [{"desde": 0, "hasta": 20, "texto": " ".join(t for _, _, t in FR)}, {"desde": 4.5, "hasta": 9, "texto": FR[1][2]}]}, tx, 20)
ok(not any("solapan" in m for m in r_[1]) and (r_[0] is None or len(r_[0]["tramos"]) == 1), f"un tramo dentro de otro se quita · {r_[1]}")
print("El gancho")
for t in ("Por ejemplo, el café", "O sea, que no", "Y aquí te pongo", "Entonces lo que hago", "Así que cena antes", "Luego, otro error", "Como he dicho antes"):
    ok(M.empieza_a_medias(t), f"«{t}…» empieza a medias")
ok(not M.empieza_a_medias("No me da tiempo a desayunar"), "«No me da tiempo…» no")
c = {"titulo": "No te da tiempo a desayunar", "problema": "No desayuna por las prisas", "solucion": "Dejarlo hecho la noche antes", "gancho_pantalla": "Sales de casa sin desayunar",
     "tramos": [{"desde": 1.8, "hasta": 4, "texto": "no me da tiempo a desayunar."}, {"desde": 4.5, "hasta": 20, "texto": "x"}]}
p, motivos = M.limpiar_clip({**c, "gancho_pantalla": "no me da tiempo a desayunar"}, tx, 20)
ok(p is None and any("repite lo que se oye" in m for m in motivos), "el texto en pantalla no puede repetir lo que se oye")
p, motivos = M.limpiar_clip({**c, "titulo": "Desayuna 500 kcal"}, tx, 20)
ok(p is None and any("cifras" in m for m in motivos), "una cifra que no se dice en el vídeo, fuera")

print("El juez (sin Claude): 5 como mucho, de mejor a peor; las suspendidas se rehacen una vez")
td = Path(tempfile.mkdtemp(prefix="metodo-prueba-"))
FR2 = [(i * 10.0, i * 10.0 + 9.5, f"Frase número {chr(97 + i) * 3} con su problema y su solución.") for i in range(21)]
tx2 = M.Tx(FR2, palabras_de(FR2))
(td / "transcripcion.txt").write_text("x")
LLAMADAS = []


class T:
    PKM = td

    @staticmethod
    def ajeno(e, t, n=0):
        return f"<<<DATOS · {e}\n{t}\n<<<FIN>>>"

    @staticmethod
    def lanzar_chat(prompt, carpeta, base, horas):
        LLAMADAS.append(prompt[:20])
        if prompt.startswith("Eres el juez"):
            ent = json.loads(Path(re.search(r"Están en `(.+?)`", prompt).group(1)).read_text())
            Path(re.search(r"Escribe SOLO `(.+?)`", prompt).group(1)).write_text(json.dumps(
                [{"id": e["id"], "aprobado": True, "puntos": {k: 3 + ("ABCDEFG".index(e["titulo"][-1]) % 3) for k in ("gancho", "problema", "solucion", "solo", "cierre")}} for e in ent]))
            return 0, "ok"
        sal = re.search(r"Escribe `(.+?propuestas_\d\.json)`", prompt).group(1)
        Path(sal).write_text(json.dumps([{"titulo": f"Propuesta {'ABCDEFG'[k]}", "problema": "p", "solucion": "s", "gancho_pantalla": "Algo que te pasa siempre",
                                          "tramos": [{"desde": (3 * k + j) * 10.0, "hasta": (3 * k + j) * 10.0 + 9.4} for j in range(3)]} for k in range(7)]))
        return 0, "ok"


aprob, susp, _ = M.metodo(T, "clip", td, "Vídeo", 210, tx2, [])
pts = [sum(x["juez"]["puntos"].values()) for x in aprob]
ok(len(aprob) == 5 and pts == sorted(pts, reverse=True), f"aprueba 7 y enseña 5, de mejor a peor · {pts}")
ok(LLAMADAS == ["Eres el editor de Mo", "Eres el juez de cont"], "sin suspendidas, no hay segunda ronda")
# 27-12-2026 · rodeos y material repetido (casos reales de esa semana)
for t in ("Un error muy común es añadir frutos secos.", "Aquí tengo que ser sincero contigo, porque como dietista", "¿Qué hacemos para tener energía?",
          "Si eres de los que toma Aquarius para hidratarse después de un entrenamiento, te voy a contar una cosa."):
    ok(M.rodeo(t), f"«{t[:40]}…» da un rodeo")
for t in ("No puedes acabar el entrenamiento de pesas más cansado de lo que lo has empezado.", "Mañana por la mañana quiero ir a un open mat.",
          "Tres señales de que estás en la categoría de peso equivocada.", "Si te comes un cocido y te vas a hacer jiu-jitsu"):
    ok(not M.rodeo(t), f"«{t[:40]}…» no")
T_ = lambda *xs: [{"desde": a, "hasta": b} for a, b in xs]  # noqa: E731
V16 = [{"titulo": "báscula 1", "gancho": "Como limpio", "tramos": T_((0, 6.95), (89.56, 97.03), (104.72, 112.35), (293.94, 326.33))},
       {"titulo": "pesas", "gancho": "No puedes acabar", "tramos": T_((767, 820.47))},
       {"titulo": "verdura", "gancho": "Si tú eres", "tramos": T_((523.02, 553.67), (563.58, 587.05))},
       {"titulo": "líquidas", "gancho": "no soy capaz", "tramos": T_((438.32, 447.17), (480.48, 520.11))},
       {"titulo": "báscula 2", "gancho": "oye, estoy comiendo", "tramos": T_((85.92, 89.53), (293.94, 339.89))}]
ok([p["titulo"] for p in M.sin_repetidas(V16, "clip")] == ["báscula 1", "pesas", "verdura", "líquidas"], "los dos clips de la báscula del V16 (misma explicación) son uno; los demás se quedan")

r = M.sin_repetidas([{"titulo": "A", "gancho": "No me da tiempo a desayunar.", "tramos": [{"desde": 438.3}]},
                     {"titulo": "B", "gancho": "No me da tiempo a desayunar.", "tramos": [{"desde": 438.3}]},
                     {"titulo": "C", "gancho": "Otra cosa distinta.", "tramos": [{"desde": 439.5}]},
                     {"titulo": "D", "gancho": "Y otra más.", "tramos": [{"desde": 600}]}], "clip")
ok([x["titulo"] for x in r] == ["A", "D"], f"dos con el mismo gancho o el mismo primer tramo son la misma: se queda la mejor · {[x['titulo'] for x in r]}")
r = M.sin_repetidas([{"tipo": "guardar", "titulo": "A", "problema_n": 2, "diapos": [{"titulo": "No me da tiempo a desayunar"}]},
                     {"tipo": "guardar", "titulo": "B", "problema_n": 2, "diapos": [{"titulo": "Salgo de casa sin desayunar"}]},
                     {"tipo": "frase", "titulo": "C", "problema_n": 2, "diapos": [{"arriba": "Otra portada"}]}], "carrusel")
ok([x["titulo"] for x in r] == ["A", "C"], f"dos carruseles del mismo tipo para el mismo problema: se queda el mejor · {[x['titulo'] for x in r]}")
print("Uno de cada diseño por vídeo")


def carr(tipo, titulo, n, nota):
    return {"tipo": tipo, "titulo": titulo, "problema": titulo, "problema_n": n, "juez": {"puntos": {"gancho": nota}}}


r = M.uno_de_cada([carr("guardar", "A", 1, 25), carr("guardar", "B", 2, 24), carr("guardar", "C", 3, 23), carr("guardar", "D", 4, 22), carr("guardar", "E", 5, 21), carr("frase", "F", 6, 18)])
ok([x["titulo"] for x in r][:3] == ["A", "F", "B"], f"los dos primeros, uno de texto y uno de pantalla dividida, aunque tenga menos nota · {[x['titulo'] for x in r]}")
r = M.uno_de_cada([carr("guardar", "A", 1, 25), carr("frase", "B", 1, 24), carr("frase", "C", 2, 20)])
ok([x["titulo"] for x in r] == ["A", "C", "B"], f"mejor de problemas distintos · {[x['titulo'] for x in r]}")
r = M.uno_de_cada([carr("guardar", "A", 1, 25), carr("guardar", "B", 2, 24)])
ok([x["titulo"] for x in r] == ["A", "B"], "si solo ha pasado un diseño, se queda como estaba: nada de relleno")
ok(M.faltan_disenos([carr("guardar", "A", 1, 25)]) == ["frase"] and M.faltan_disenos([]) == ["frase", "guardar"], "sabe qué diseño falta")
print("Carruseles (diseño 2): con sus palabras retocadas, el minuto del que sale cada diapositiva y los avisos del revisor")
FR3 = [(0, 5, "Muchas veces no me da tiempo a desayunar antes de clase."), (5.5, 10, "Entonces lo que hago es dejarlo preparado la noche antes, ¿vale?"),
       (10.5, 15, "No es lo mismo una tostada que un bocadillo entero."), (15.5, 20, "Así que mañana prepara una tostada con fruta.")]
tx3 = M.Tx(FR3, palabras_de(FR3))
car = {"tipo": "guardar", "titulo": "No te da tiempo a desayunar", "problema": "p", "solucion": "s", "pie": "Guárdalo.",
       "diapos": [{"titulo": "No te da tiempo a desayunar", "t": 2}, {"titulo": "Déjalo preparado la noche antes", "t": 7},
                  {"titulo": "Una tostada no es un bocadillo entero", "t": 12}, {"titulo": "Mañana, prepara una tostada con fruta", "t": 17}]}
p_, mot = M.limpiar_carrusel(car, tx3, 20)
ok(p_ and not mot, f"retocado («No te da tiempo…», «Déjalo…»), pero con sus palabras y cerca del minuto que pone: vale · {mot}")
p_, mot = M.limpiar_carrusel({**car, "diapos": car["diapos"][:3] + [{"titulo": "Y toma creatina todos los días", "t": 17}]}, tx3, 20)
ok(p_ is None and any("no se dice cerca" in m for m in mot), "añadir lo que no dice (la creatina), fuera")
p_, mot = M.limpiar_carrusel({**car, "diapos": car["diapos"][:3] + [{"titulo": "Mañana, prepara una tostada con fruta"}]}, tx3, 20)
ok(p_ is None and any("de qué segundo" in m for m in mot), "cada diapositiva dice de qué segundo sale")
p_, mot = M.limpiar_carrusel({**car, "diapos": car["diapos"][:3] + [{"titulo": "Prepara 3 tostadas con fruta", "t": 17}]}, tx3, 20)
ok(p_ is None and any("cifras" in m for m in mot), "una cifra que no se dice, fuera")
td2 = Path(tempfile.mkdtemp(prefix="metodo-carr-"))
(td2 / "transcripcion.txt").write_text("x")


class T2(T):
    @staticmethod
    def lanzar_chat(prompt, carpeta, base, horas):
        LLAMADAS.append(prompt[:20])
        if prompt.startswith("Eres el juez"):
            assert "LEE LAS DIAPOSITIVAS SEGUIDAS" in prompt and "AVISO" in prompt
            ent = json.loads(Path(re.search(r"Están en `(.+?)`", prompt).group(1)).read_text())
            Path(re.search(r"Escribe SOLO `(.+?)`", prompt).group(1)).write_text(json.dumps(
                [{"id": e["id"], "aprobado": True, "puntos": {k: 4 for k in ("gancho", "problema", "solucion", "solo", "cierre")},
                  "avisos": [{"diapo": 3, "aviso": "Falta decir de qué tamaño"}, {"diapo": "x", "aviso": "mal"}]} for e in ent]))
            return 0, "ok"
        Path(re.search(r"Escribe `(.+?propuestas_\d\.json)`", prompt).group(1)).write_text(json.dumps([car]))
        return 0, "ok"


LLAMADAS.clear()
aprob, susp, _ = M.metodo(T2, "carrusel", td2, "Vídeo", 20, tx3, [], ficha="ficha.md")
ok(len(aprob) == 1 and aprob[0]["avisos"] == [{"diapo": 3, "aviso": "Falta decir de qué tamaño"}], f"los avisos del revisor (cifras o comparaciones a las que les falta una condición) quedan en la propuesta · {aprob and aprob[0].get('avisos')}")
ok(any(x.startswith("Eres el juez de los ") for x in LLAMADAS), "el juez de los carruseles lee las diapositivas seguidas (su propio criterio)")
frase = {"tipo": "frase", "titulo": "Desayuna sin prisa", "problema": "q", "solucion": "s", "pie": "Guárdalo.", "diapos": [
    {"arriba": "Muchas veces no te da tiempo", "abajo": "a desayunar antes de clase.", "t_arriba": 1, "t_abajo": 3}, {"arriba": "Lo que hago es", "abajo": "dejarlo preparado la noche antes.", "t_arriba": 6, "t_abajo": 8},
    {"arriba": "No es lo mismo una tostada", "abajo": "que un bocadillo entero.", "t_arriba": 11, "t_abajo": 13}, {"arriba": "Mañana prepara", "abajo": "una tostada con fruta.", "t_arriba": 16, "t_abajo": 18}]}
PEDIDOS = []


class T3(T2):
    @staticmethod
    def lanzar_chat(prompt, carpeta, base, horas):
        r = T2.lanzar_chat(prompt, carpeta, base, horas)
        if not prompt.startswith("Eres el juez"):
            PEDIDOS.append(prompt)
            if "no hay ningún carrusel de" in prompt:
                Path(re.search(r"Escribe `(.+?propuestas_\d\.json)`", prompt).group(1)).write_text(json.dumps([frase]))
        return r


aprob, _, _ = M.metodo(T3, "carrusel", td2, "Vídeo", 20, tx3, [], ficha="ficha.md")
ok(len(PEDIDOS) == 2 and "«pantalla dividida» (\"frase\")" in PEDIDOS[1] and "REHAZ" not in PEDIDOS[1] and [x["tipo"] for x in aprob] == ["guardar", "frase"],
   f"si en la primera ronda solo pasa texto, en la segunda pide uno con su cara · {[x['tipo'] for x in aprob]}")
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)
