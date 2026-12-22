#!/usr/bin/env python3
"""Firma Ed25519 de la lista del programa del editor (0.18.0, revisión de seguridad del 22-12-2026).

Los instaladores bajan `editor/MANIFIESTO.txt` (la suma SHA-256 de cada archivo del programa) y su firma
`editor/MANIFIESTO.txt.firma`, y no usan la lista si la firma no vale con la clave PÚBLICA que llevan dentro. Así, aunque
alguien cambiara los archivos de la web (o el repositorio, que es público), no podría colar otro programa sin la clave
privada, que vive solo en el Mac de Moha (~/.config/mohadietista/conteniOS-firma.key, permisos 600, nunca en git).

  python3 instalador/firma.py nueva          crea la clave (si no existe) y escribe la pública en instalador/firma.pub
  python3 instalador/firma.py firmar <arch>  escribe <arch>.firma (base64) — lo hace instalador/preparar.py
  python3 instalador/firma.py comprobar <arch>
La clave privada nunca se imprime. Python puro (RFC 8032), sin nada que instalar.
"""
import base64
import hashlib
import os
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from verificar_firma import G, Q, _por, _suma, vale  # noqa: E402,F401

RAIZ = Path(__file__).resolve().parent.parent
CLAVE = Path(os.environ.get("CONTENIOS_FIRMA_CLAVE", Path.home() / ".config/mohadietista/conteniOS-firma.key"))
PUBLICA = RAIZ / "instalador" / "firma.pub"
P = 2 ** 255 - 19


def _comprimir(a):
    zi = pow(a[2], P - 2, P)
    x, y = a[0] * zi % P, a[1] * zi % P
    return int.to_bytes(y | ((x & 1) << 255), 32, "little")


def _expandir(semilla):
    h = hashlib.sha512(semilla).digest()
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    return a, h[32:]


def publica_de(semilla):
    return _comprimir(_por(_expandir(semilla)[0], G))


def firmar(semilla, mensaje):
    a, prefijo = _expandir(semilla)
    A = _comprimir(_por(a, G))
    r = int.from_bytes(hashlib.sha512(prefijo + mensaje).digest(), "little") % Q
    R = _comprimir(_por(r, G))
    h = int.from_bytes(hashlib.sha512(R + A + mensaje).digest(), "little") % Q
    return R + int.to_bytes((r + h * a) % Q, 32, "little")


def leer_semilla(ruta=None):
    ruta = Path(ruta or CLAVE)
    if (ruta.stat().st_mode & 0o077) != 0:
        raise SystemExit(f"La clave de firma {ruta} tiene permisos de más: chmod 600.")
    s = bytes.fromhex(ruta.read_text().strip())
    if len(s) != 32:
        raise SystemExit("La clave de firma no es válida.")
    return s


def publica():
    return bytes.fromhex(PUBLICA.read_text().split()[0])


def main(a):
    if not a or a[0] not in ("nueva", "firmar", "comprobar"):
        print(__doc__)
        return 1
    if a[0] == "nueva":
        if CLAVE.exists():
            print("La clave ya existe: no se toca.")
        else:
            CLAVE.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(CLAVE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as f:
                f.write(os.urandom(32).hex() + "\n")
        PUBLICA.write_text(publica_de(leer_semilla()).hex() + "\n")
        print(f"Clave pública: {PUBLICA.read_text().strip()} (en {PUBLICA.relative_to(RAIZ)}). La privada no se enseña.")
        return 0
    arch = Path(a[1])
    if a[0] == "firmar":
        s = leer_semilla()
        if publica_de(s) != publica():
            raise SystemExit("La clave privada no es la de instalador/firma.pub.")
        Path(str(arch) + ".firma").write_text(base64.b64encode(firmar(s, arch.read_bytes())).decode() + "\n")
        return 0
    ok = vale(publica(), arch.read_bytes(), base64.b64decode(Path(str(arch) + ".firma").read_text().strip()))
    print("firma: bien" if ok else "firma: NO VALE")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
