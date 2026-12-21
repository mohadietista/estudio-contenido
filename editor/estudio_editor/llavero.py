"""El token de este ordenador, en el llavero del sistema (nunca en un archivo de texto).

- Con la biblioteca `keyring` (la que pone el instalador): Llavero en Mac, Administrador de credenciales en Windows.
- Sin ella, en Mac, la orden `security` del sistema (el mismo Llavero).
- Las pruebas usan FALSO (un diccionario en memoria).
"""
import os

from .sistema import ES_MAC, correr

SERVICIO = "ConteniOS · editor automático"
CUENTA = "token"
FALSO = {} if os.environ.get("ESTUDIO_EDITOR_LLAVERO_FALSO") else None   # las pruebas ponen aquí un dict (o esa variable, en un proceso aparte)


class SinLlavero(RuntimeError):
    pass


def _keyring():
    try:
        import keyring   # noqa: PLC0415
        return keyring
    except ImportError:
        return None


def guardar(token):
    if FALSO is not None:
        FALSO[CUENTA] = token
        return
    k = _keyring()
    if k:
        k.set_password(SERVICIO, CUENTA, token)
    elif ES_MAC:
        r = correr(["security", "add-generic-password", "-U", "-s", SERVICIO, "-a", CUENTA, "-w", token])
        if r.returncode:
            raise SinLlavero("No he podido guardar el token en el Llavero: " + (r.stderr or "").strip()[:200])
    else:
        raise SinLlavero("Falta la biblioteca «keyring» para guardar el token en el llavero del sistema (la pone el instalador).")


def leer():
    if FALSO is not None:
        return FALSO.get(CUENTA)
    k = _keyring()
    if k:
        return k.get_password(SERVICIO, CUENTA)
    if ES_MAC:
        r = correr(["security", "find-generic-password", "-s", SERVICIO, "-a", CUENTA, "-w"])
        return r.stdout.strip() if r.returncode == 0 else None
    return None


def borrar():
    if FALSO is not None:
        FALSO.pop(CUENTA, None)
        return
    k = _keyring()
    if k:
        try:
            k.delete_password(SERVICIO, CUENTA)
        except Exception:   # noqa: BLE001  ya no estaba
            pass
    elif ES_MAC:
        correr(["security", "delete-generic-password", "-s", SERVICIO, "-a", CUENTA])
