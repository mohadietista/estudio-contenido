"""El montaje con ffmpeg a partir del plan que decide Claude: los trozos que se quedan, los subtítulos y los textos, al
tamaño del formato (1080×1920 vertical, 1920×1080 largo), y la vista previa ligera para el Estudio."""
import json
from pathlib import Path

from .sistema import correr

TAMANOS = {"vertical": (1080, 1920), "largo": (1920, 1080)}
MAX_PREVIA = 50e6   # el límite por archivo del plan gratuito de Supabase


class PlanNoVale(ValueError):
    pass


def duracion(video, ffprobe="ffprobe"):
    r = correr([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", video], timeout=120)
    try:
        return float(r.stdout.strip())
    except ValueError:
        raise RuntimeError("No he podido leer la duración del vídeo.") from None


def validar(plan, dur):
    """El plan de Claude, limpio: trozos dentro del vídeo, en orden, sin solaparse y de 0,3 s o más; textos cortos."""
    if not isinstance(plan, dict):
        raise PlanNoVale("El plan no es un objeto.")
    cortes = []
    for c in (plan.get("cortes") or [])[:600]:
        try:
            a, b = max(0.0, float(c["desde"])), min(dur, float(c["hasta"]))
        except (KeyError, TypeError, ValueError):
            continue
        if b - a >= 0.3:
            cortes.append([a, b])
    cortes.sort()
    juntos = []
    for a, b in cortes:
        if juntos and a < juntos[-1][1]:
            juntos[-1][1] = max(juntos[-1][1], b)
        else:
            juntos.append([a, b])
    if not juntos:
        raise PlanNoVale("El plan no deja ningún trozo del bruto.")
    es = plan.get("estilo_subtitulos") or {}
    try:
        tam = int(es.get("tamano") or 64)
    except (TypeError, ValueError):
        tam = 64
    textos = []
    for t in (plan.get("textos") or [])[:40]:
        try:
            textos.append({"desde": float(t["desde"]), "hasta": float(t["hasta"]), "texto": str(t["texto"])[:80], "posicion": t.get("posicion") if t.get("posicion") in ("arriba", "centro", "abajo") else "arriba"})
        except (KeyError, TypeError, ValueError):
            continue
    return {"cortes": juntos, "subtitulos": plan.get("subtitulos", True) is not False, "textos": textos,
            "sub": {"tamano": max(28, min(120, tam)), "posicion": es.get("posicion") if es.get("posicion") in ("pecho", "abajo") else "pecho", "mayusculas": bool(es.get("mayusculas"))},
            "titulo": str(plan.get("titulo") or "")[:70]}


def remapear(palabras, cortes):
    """Las palabras que quedan, con su tiempo en el vídeo montado."""
    out, base = [], 0.0
    for a, b in cortes:
        for w in palabras:
            if w["t0"] >= a - 0.05 and w["t1"] <= b + 0.05:
                out.append({"t0": max(0.0, w["t0"] - a) + base, "t1": min(b, w["t1"]) - a + base, "w": w["w"]})
        base += b - a
    return out


def _t(s):
    s = max(0.0, s)
    return f"{int(s // 3600)}:{int(s % 3600 // 60):02d}:{s % 60:05.2f}"


def _esc(t):
    return str(t).replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


def ass(palabras, plan, formato):
    """Los subtítulos (de 2-3 palabras) y los textos, en ASS al tamaño del vídeo final."""
    ancho, alto = TAMANOS[formato]
    sub = plan["sub"]
    margen_sub = int(alto * (0.30 if (sub["posicion"] == "pecho" and formato == "vertical") else 0.08))
    cab = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {ancho}
PlayResY: {alto}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,Arial,{sub['tamano']},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,3,2,2,60,60,{margen_sub},1
Style: Texto,Arial,{int(sub['tamano'] * 1.1)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,4,2,8,60,60,{int(alto * 0.08)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lineas = []
    if plan["subtitulos"]:
        grupo = []
        for i, w in enumerate(palabras):
            grupo.append(w)
            fin_frase = w["w"].endswith((".", "?", "!", ","))
            pausa = i + 1 < len(palabras) and palabras[i + 1]["t0"] - w["t1"] > 0.35
            if len(grupo) >= 3 or fin_frase or pausa or i == len(palabras) - 1:
                txt = " ".join(x["w"] for x in grupo)
                txt = txt.upper() if sub["mayusculas"] else txt.lower()
                fin = max(grupo[-1]["t1"], grupo[0]["t0"] + 0.4)
                lineas.append(f"Dialogue: 0,{_t(grupo[0]['t0'])},{_t(fin)},Sub,,0,0,0,,{_esc(txt)}")
                grupo = []
    alineacion = {"arriba": 8, "centro": 5, "abajo": 2}
    for t in plan["textos"]:
        if t["hasta"] > t["desde"]:
            lineas.append(f"Dialogue: 1,{_t(t['desde'])},{_t(t['hasta'])},Texto,,0,0,0,,{{\\an{alineacion[t['posicion']]}}}{_esc(t['texto'])}")
    return cab + "\n".join(lineas) + "\n"


def montar(bruto, plan, palabras, destino, formato, carpeta, ffmpeg="ffmpeg"):
    """Corta, junta, encuadra al tamaño del formato y quema los subtítulos y textos. ffmpeg corre en `carpeta` (rutas cortas
    y sin «C:» en el filtro de subtítulos, que en Windows da guerra)."""
    carpeta, destino = Path(carpeta), Path(destino)
    carpeta.mkdir(parents=True, exist_ok=True)
    destino.parent.mkdir(parents=True, exist_ok=True)
    (carpeta / "subs.ass").write_text(ass(remapear(palabras, plan["cortes"]), plan, formato), encoding="utf-8")
    ancho, alto = TAMANOS[formato]
    partes, ins = [], []
    for i, (a, b) in enumerate(plan["cortes"]):
        partes.append(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}];[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[a{i}]")
        ins.append(f"[v{i}][a{i}]")
    filtro = ";".join(partes) + f";{''.join(ins)}concat=n={len(plan['cortes'])}:v=1:a=1[vj][aj];" \
        f"[vj]scale={ancho}:{alto}:force_original_aspect_ratio=decrease,pad={ancho}:{alto}:(ow-iw)/2:(oh-ih)/2,setsar=1,subtitles=subs.ass[vo]"
    (carpeta / "filtro.txt").write_text(filtro, encoding="utf-8")
    r = correr([ffmpeg, "-v", "error", "-y", "-i", Path(bruto).resolve(), "-filter_complex_script", "filtro.txt", "-map", "[vo]", "-map", "[aj]",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
                destino.resolve()], cwd=str(carpeta), timeout=6 * 3600)
    if r.returncode or not destino.exists():
        raise RuntimeError("El montaje con ffmpeg no ha salido: " + (r.stderr or "").strip()[-300:])
    return destino


def ligera(video, destino, formato, ffmpeg="ffmpeg"):
    """La vista previa para el Estudio: 720 px de alto (o de ancho en vertical), sin pasar de 50 MB."""
    esc = "scale=720:-2" if formato == "vertical" else "scale=-2:720"
    for crf in (28, 32, 36):
        r = correr([ffmpeg, "-v", "error", "-y", "-i", video, "-vf", esc, "-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf), "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", destino], timeout=3 * 3600)
        if r.returncode == 0 and Path(destino).exists() and Path(destino).stat().st_size <= MAX_PREVIA:
            return Path(destino)
    raise RuntimeError("La vista previa no baja de 50 MB (el límite del plan gratuito): no se sube.")


def leer_plan(ruta):
    try:
        return json.loads(Path(ruta).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
