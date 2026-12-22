# Comprueba la firma Ed25519 (RFC 8032) de la lista del programa del editor (0.18.0). Python puro, sin nada que instalar: los
# instaladores lo llevan DENTRO (entre sus marcas VERIFICADOR) y lo ejecutan con el Python que acaban de poner, antes de usar
# ninguna línea de la lista. Uso: python verificar_firma.py <clave pública hex> <MANIFIESTO.txt> <MANIFIESTO.txt.firma>
# Sale con 0 si la firma vale; con 1 si no. instalador/preparar.py copia este archivo en los instaladores (no se edita allí).
import base64
import hashlib
import sys

P = 2 ** 255 - 19
Q = 2 ** 252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, P - 2, P) % P
RAIZ_M1 = pow(2, (P - 1) // 4, P)


def _suma(a, b):
    A, B = (a[1] - a[0]) * (b[1] - b[0]) % P, (a[1] + a[0]) * (b[1] + b[0]) % P
    C, E = 2 * a[3] * b[3] * D % P, 2 * a[2] * b[2] % P
    e, f, g, h = B - A, E - C, E + C, B + A
    return (e * f % P, g * h % P, f * g % P, e * h % P)


def _por(s, a):
    r = (0, 1, 1, 0)
    while s > 0:
        if s & 1:
            r = _suma(r, a)
        a, s = _suma(a, a), s >> 1
    return r


def _x(y, signo):
    if y >= P:
        return None
    x2 = (y * y - 1) * pow(D * y * y + 1, P - 2, P) % P
    if x2 == 0:
        return None if signo else 0
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P:
        x = x * RAIZ_M1 % P
    if (x * x - x2) % P:
        return None
    return P - x if (x & 1) != signo else x


def _punto(b):
    if len(b) != 32:
        return None
    y = int.from_bytes(b, "little")
    s, y = y >> 255, y & ((1 << 255) - 1)
    x = _x(y, s)
    return None if x is None else (x, y, 1, x * y % P)


_GY = 4 * pow(5, P - 2, P) % P
G = (_x(_GY, 0), _GY, 1, _x(_GY, 0) * _GY % P)


def _igual(a, b):
    return (a[0] * b[2] - b[0] * a[2]) % P == 0 and (a[1] * b[2] - b[1] * a[2]) % P == 0


def vale(publica, mensaje, firma):
    if len(publica) != 32 or len(firma) != 64:
        return False
    A, R = _punto(publica), _punto(firma[:32])
    s = int.from_bytes(firma[32:], "little")
    if A is None or R is None or s >= Q:
        return False
    h = int.from_bytes(hashlib.sha512(firma[:32] + publica + mensaje).digest(), "little") % Q
    return _igual(_por(s, G), _suma(R, _por(h, A)))


if __name__ == "__main__":
    try:
        pub = bytes.fromhex(sys.argv[1].strip())
        with open(sys.argv[2], "rb") as f:
            msg = f.read()
        with open(sys.argv[3], "rb") as f:
            firma = base64.b64decode(f.read().strip(), validate=True)
        ok = vale(pub, msg, firma)
    except Exception:   # noqa: BLE001  cualquier cosa rara es «no vale»
        ok = False
    print("firma: bien" if ok else "firma: NO VALE")
    sys.exit(0 if ok else 1)
