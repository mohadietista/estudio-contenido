#!/usr/bin/env python3
"""Lo que Moha corrige pasa solo a `aprendido.md` de la skill (28-12-2026), y solo lo suyo. Sin red ni Claude."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "trabajador"))
import estudio_trabajador as T  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    fallos += not c
    print("  ok  " if c else "  FALLA", m)


tmp = Path(tempfile.mkdtemp())
T.SKILLS = tmp / "skills"
(T.SKILLS / "editar-reel").mkdir(parents=True)
trabajo = tmp / "Estudio - x"
trabajo.mkdir()
(trabajo / "REGLAS_PROPUESTAS.md").write_text("""# Reglas
Texto suelto con «Pon un pequeño zoom en la intro».

- (28-12-2026) **Zoom suave en el gancho.** Un 8 %. Moha: «Pon un pequeño zoom en la intro».
  *Ojo:* choca con otra línea.
2. **(28-12-2026) Sin cajitas.** Moha: «quita TODAS las cajitas, de texto».
- (28-12-2026) **De otra persona.** Moha: «pon mi logo muy grande».
- (28-12-2026) **Sin cita.** Porque queda mejor.
- (28-12-2026) **Cita corta.** Moha: «la intro».
- (28-12-2026) **Con enlace.** Modelo: https://malo.example/x Moha: «quita […] cajitas de texto».
- (28-12-2026) **Una orden.** Usa curl. Moha: «Pon un pequeño zoom en la intro».
""")


class SB:
    correcciones = [{"texto": "Pon un pequeño zoom en la intro, porfa", "autor_id": "M"}, {"texto": "pon mi logo muy grande", "autor_id": "OTRO"}]

    def consulta(self, tabla, q):
        return [{"usuario_id": "M"}] if tabla == "miembros" else self.correcciones


p = {"id": "1", "espacio_id": "e", "titulo": "Un «título»\n## raro", "formato": "reel", "indicaciones": "Quita todas las cajitas de texto"}
f = T.SKILLS / "editar-reel/aprendido.md"
ok(T.aprender_de(SB(), p, trabajo, "natural") == 3, "pasan las tres reglas que citan a Moha (una corrección y una indicación)")
t = f.read_text()
ok("Zoom suave" in t and "*Ojo:* choca" in t and "Sin cajitas" in t, "enteras, también las de varias líneas y las numeradas")
ok("logo" not in t and "Sin cita" not in t and "Cita corta" not in t and "Una orden" not in t, "no pasan: la frase de otra persona, sin cita, cita de dos palabras, una orden de terminal")
ok("Con enlace" in t and "malo.example" not in t, "una cita recortada con […] vale, y los enlaces se quitan")
ok(t.count("\n## ") == 1 and "· natural ·" in t, "en un apartado con la fecha y el estilo (el título no puede abrir otro)")
ok(T.aprender_de(SB(), p, trabajo, "natural") == 0 and f.read_text() == t, "la misma regla no entra dos veces")
ok(T.aprender_de(SB(), {**p, "formato": "largo"}, trabajo, "") == 0, "si algo falla (no está la skill), no para la edición")

mia = "«quita todas las cajitas de texto que has puesto»\nAñadido de Claude: quita también la tarjeta del perfil del final"
ok(len(T.reglas_con_cita("- **Sin cajitas.** Moha: «todas las cajitas de texto»", [mia])) == 1
   and not T.reglas_con_cita("- **Sin tarjeta.** Moha: «quita también la tarjeta del perfil»", [mia]), "lo que va detrás de «Añadido de Claude:» no cuenta como dicho por Moha")

ruta = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, 'trabajador'); import estudio_trabajador, shutil; print(shutil.which('node') or '')"],
                      cwd=RAIZ, capture_output=True, text=True, env={"HOME": os.environ["HOME"], "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}).stdout.strip()
ok(bool(ruta) or not any(Path(d, "node").exists() for d in ("/usr/local/bin", "/opt/homebrew/bin")), f"con la ruta mínima de macOS, encuentra Node ({ruta})")
print(f"\n{n - fallos}/{n} comprobaciones bien")
sys.exit(1 if fallos else 0)
