"""El efecto rojo o verde sobre una silueta (0.19.0): el caballo, ella, un pie, una mano, la rienda. Sin ningún modelo ni nada que instalar,
como se hizo en los reels de Moha («La fruta»): Claude mira los fotogramas y dibuja el contorno; aquí se ajusta el borde por el color y se
tiñe dejando ver la textura.

Se ejecuta aparte, con el Python que tiene numpy (el de transcribir):  python tinte.py <encargo.json>
encargo: {video, ffmpeg, ancho, alto, fps, inicio, fotogramas, color:[r,g,b], claves:[{n, poligonos:[[[x,y]…]], quitar:[…]}], salida, hoja}
Los puntos van de 0 a 1 (fracción del ancho y del alto). La salida es un .mov transparente del tamaño del vídeo."""
import json
import subprocess
import sys

CURVA = (0.35, 0.70, 0.85, 0.85, 0.85, 0.80, 0.70, 0.55, 0.40, 0.25, 0.12)   # entra en 2 fotogramas y se va suave, como en el de Moha


def fuerza(i, n):
    """La curva de los reels de Moha, estirada a lo que dure: el centro se alarga, la entrada y la salida no."""
    if n <= len(CURVA):
        return CURVA[round(i * (len(CURVA) - 1) / max(1, n - 1))]
    fin = len(CURVA) - 5
    return CURVA[i] if i < 5 else CURVA[len(CURVA) - (n - i)] if n - i <= fin else 0.85


def entre(claves, i):
    """Los polígonos del fotograma i: si los de antes y después tienen los mismos puntos, a medio camino; si no, los del más cercano."""
    antes = [c for c in claves if c["n"] <= i] or claves[:1]
    despues = [c for c in claves if c["n"] >= i] or claves[-1:]
    a, b = antes[-1], despues[0]
    if a is b or a["n"] == b["n"]:
        return a["poligonos"], a.get("quitar") or []
    t = (i - a["n"]) / (b["n"] - a["n"])
    def mezcla(p, q):
        if [len(x) for x in p] != [len(x) for x in q]:
            return p if t < 0.5 else q
        return [[[u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t] for u, v in zip(x, y)] for x, y in zip(p, q)]
    return mezcla(a["poligonos"], b["poligonos"]), mezcla(a.get("quitar") or [], b.get("quitar") or [])


def main(ruta):
    import numpy as np
    e = json.load(open(ruta, encoding="utf-8"))
    W, H, n = e["ancho"], e["alto"], e["fotogramas"]
    w, h = W // 2, H // 2   # el borde se calcula a la mitad: de sobra, y cuatro veces más rápido

    def rellenar(poligonos):
        m = np.zeros((h, w), bool)
        for p in poligonos:
            p = np.array(p, float) * [w, h]
            x1, y1 = p[:, 0], p[:, 1]
            x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
            for y in range(max(0, int(y1.min())), min(h, int(y1.max()) + 1)):
                c = (y1 <= y) != (y2 <= y)
                xs = np.sort(x1[c] + (y - y1[c]) * (x2[c] - x1[c]) / (y2[c] - y1[c]))
                for a, b in zip(xs[::2], xs[1::2]):
                    m[y, max(0, int(round(a))):max(0, int(round(b)))] = True
        return m

    def media(a, r):
        a = a.astype(np.float32)
        for eje in (0, 1):
            s = np.cumsum(np.pad(a, [(r + 1, r) if k == eje else (0, 0) for k in (0, 1)], mode="edge"), axis=eje, dtype=np.float64)
            k = 2 * r + 1
            a = ((s[k:] - s[:-k]) if eje == 0 else (s[:, k:] - s[:, :-k])) / k
        return a

    def ajustar(img, m, r):
        """El contorno dibujado manda; en una franja de r píxeles a cada lado, decide el color: se parece más a lo de dentro o a lo de fuera."""
        ancho_ = media(m, r)
        dentro, fuera = ancho_ > 0.97, (ancho_ < 0.03) & (media(m, r * 4) > 0.01)
        franja = ~dentro & (ancho_ >= 0.03)
        if dentro.sum() < 200 or fuera.sum() < 200:
            return m
        q = (img // 16).astype(np.int32)
        idx = q[..., 0] * 256 + q[..., 1] * 16 + q[..., 2]
        def hist(z):
            x = np.bincount(idx[z], minlength=4096).reshape(16, 16, 16).astype(np.float32)
            y = np.pad(x, 1)   # se reparte entre colores vecinos: el vídeo nunca da dos veces el mismo
            return (sum(y[1 + a:17 + a, 1 + b:17 + b, 1 + c:17 + c] for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1)) + 0.5).ravel() / (x.sum() + 2048)
        fd, ff = hist(dentro), hist(fuera)
        if np.minimum(fd / fd.sum(), ff / ff.sum()).sum() > 0.6:
            return m   # mismos colores dentro y fuera: el color no ayuda, vale lo dibujado
        p = fd[idx] / (fd[idx] + ff[idx])
        # cerca de la línea dibujada basta un poco; en el filo de la franja hace falta estar muy claro
        p = media(p, 2) * 0.7 + np.clip(ancho_, 0, 1) * 0.3
        return dentro | (franja & (media(p > 0.5, 2) > 0.5))

    leer = subprocess.Popen([e["ffmpeg"], "-v", "error", "-ss", f"{max(0, e['inicio'] - 0.5 / e['fps']):.4f}", "-i", e["video"], "-frames:v", str(n), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    fil = ["-vf", "format=yuva444p10le"]
    escribir = subprocess.Popen([e["ffmpeg"], "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(e["fps"]), "-i", "-", *fil, "-c:v", "prores_ks", "-profile:v", "4444", e["salida"]], stdin=subprocess.PIPE)
    col, hechos, muestras = np.array(e["color"], np.float32), 0, []
    for i in range(n):
        b = leer.stdout.read(W * H * 3)
        if len(b) < W * H * 3:
            break
        img = np.frombuffer(b, np.uint8).reshape(H, W, 3)
        pol, quitar = entre(e["claves"], i)
        m = rellenar(pol)
        if quitar:
            m &= ~rellenar(quitar)
        m = ajustar(img[:h * 2:2, :w * 2:2], m, max(4, round(w * 0.016)))
        a = np.clip(media(m, 1), 0, 1)
        a = np.repeat(np.repeat(a, 2, 0), 2, 1)
        a = media(np.pad(a, ((0, H - a.shape[0]), (0, W - a.shape[1])), mode="edge"), 1)
        luz = (img @ np.array([0.30, 0.59, 0.11], np.float32))[..., None] / 255   # la textura se sigue viendo
        tinte = np.clip(col * (0.45 + 0.9 * luz) + 255 * np.clip(luz - 0.75, 0, 1) * 0.9, 0, 255)
        al = a * fuerza(i, n)
        escribir.stdin.write(np.dstack([tinte, al * 255]).astype(np.uint8).tobytes())
        if i in {round(k * (n - 1) / 5) for k in range(6)}:
            muestras.append((img * (1 - 0.85 * a[..., None]) + tinte * 0.85 * a[..., None])[::3, ::3].astype(np.uint8))
        hechos += 1
    escribir.stdin.close()
    leer.stdout.close()
    leer.wait()
    if escribir.wait() or hechos == 0:
        sys.exit("No se ha podido hacer el efecto.")
    hoja = np.hstack(muestras)
    subprocess.run([e["ffmpeg"], "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{hoja.shape[1]}x{hoja.shape[0]}", "-i", "-", "-frames:v", "1", "-q:v", "3", e["hoja"]], input=hoja.tobytes(), check=True)


if __name__ == "__main__":
    main(sys.argv[1])
