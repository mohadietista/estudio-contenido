"""El cliente de la función «editor» de Supabase (la única puerta del programa). Sin clave maestra: solo el token."""
import json
import urllib.error
import urllib.request

URL_FUNCION = "https://wewmxwjcamoeidnjggwn.supabase.co/functions/v1/editor"   # el proyecto del Estudio (público, como la app)


class ErrorEstudio(RuntimeError):
    def __init__(self, mensaje, estado=0):
        super().__init__(mensaje)
        self.estado = estado


class TokenNoVale(ErrorEstudio):
    """Este ordenador ya no tiene permiso (se quitó en la app o el token no es bueno): hay que volver a instalarlo."""


class SinRed(ErrorEstudio):
    pass


def _red(metodo, url, cuerpo=None, cabeceras=None, tiempo=60):
    req = urllib.request.Request(url, data=cuerpo, method=metodo, headers=cabeceras or {})
    try:
        with urllib.request.urlopen(req, timeout=tiempo) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except (urllib.error.URLError, OSError) as e:
        raise SinRed(f"Sin conexión con ConteniOS ({e.__class__.__name__}).") from None


class Cliente:
    def __init__(self, url=URL_FUNCION, token=None, transporte=None):
        self.url, self.token, self._t = url, token, transporte or _red

    def _pedir(self, cuerpo, con_token=True):
        cab = {"content-type": "application/json"}
        if con_token:
            if not self.token:
                raise TokenNoVale("Este ordenador no tiene token: instálalo con el código de la app.", 401)
            cab["authorization"] = "Bearer " + self.token
        estado, crudo = self._t("POST", self.url, json.dumps(cuerpo).encode(), cab)
        try:
            j = json.loads(crudo.decode() or "{}")
        except ValueError:
            j = {}
        if estado == 401:
            raise TokenNoVale(j.get("error") or "Este ordenador ya no tiene permiso: vuelve a instalarlo desde la app.", 401)
        if estado >= 400 or not j.get("ok"):
            raise ErrorEstudio(j.get("error") or f"ConteniOS ha contestado {estado}.", estado)
        return j.get("datos")

    # el alta (sin token)
    def canjear(self, codigo, nombre, sistema):
        return self._pedir({"accion": "canjear", "codigo": codigo, "nombre": nombre, "sistema": sistema}, con_token=False)

    # lo que hace el editor, vuelta a vuelta
    def latido(self, sistema):
        return self._pedir({"accion": "latido", "sistema": sistema})

    def cola(self):
        return self._pedir({"accion": "cola"}) or []

    def candidatas(self):
        return self._pedir({"accion": "candidatas"}) or []

    def recoger(self, pieza, ruta):
        return self._pedir({"accion": "recoger", "pieza": pieza, "ruta": str(ruta)})

    def subido(self, clave, titulo, formato, pieza=None):
        return self._pedir({"accion": "subido", "clave": clave, "titulo": str(titulo)[:200], "formato": formato, "pieza": pieza})

    def empezar(self, pieza, version):
        return self._pedir({"accion": "empezar", "pieza": pieza, "version": version})

    def sigue(self, pieza):
        """¿Se sigue editando, o la persona la ha cancelado? Con una función antigua, que no lo sabe, sigue."""
        try:
            return self._pedir({"accion": "sigue", "pieza": pieza}) is not False
        except TokenNoVale:
            raise
        except ErrorEstudio:
            return True

    def enlaces(self, pieza, bruto=None, editado=None, otros=()):
        return self._pedir({"accion": "enlaces", "pieza": pieza, "bruto": bruto, "editado": editado, "otros": list(otros)})

    def paso(self, pieza, texto):
        return self._pedir({"accion": "paso", "pieza": pieza, "texto": str(texto)[:300]})

    def estilo(self, pieza, elegido=None):
        """El estilo de la pieza; o, si lo decide el editor, los que hay en `opciones`. Con `elegido`, deja apuntado ese."""
        return self._pedir({"accion": "estilo", "pieza": pieza, **({"elegido": elegido} if elegido else {})}) or {}

    def ficha(self, pieza, antes, ficha):
        return self._pedir({"accion": "ficha", "pieza": pieza, "antes": str(antes)[:200], "ficha": ficha})

    def previa_bruto(self, pieza, archivo, seg):
        p = self._pedir({"accion": "previa_bruto", "pieza": pieza})
        self.subir(p["subida"], archivo)
        return self._pedir({"accion": "previa_bruto_lista", "pieza": pieza, "ruta": p["ruta"], "seg": seg})

    def aprender(self, pieza, reglas):
        return self._pedir({"accion": "aprender", "pieza": pieza, "reglas": reglas})

    def ejemplo(self, clave=None, pieza=None):
        return self._pedir({"accion": "ejemplo", "clave": clave, "pieza": pieza})

    def ejemplo_listo(self, clave, video, poster, titulo="", pieza=None, bytes_=0):
        return self._pedir({"accion": "ejemplo_listo", "clave": clave, "video": video, "poster": poster, "titulo": str(titulo)[:200], "pieza": pieza, "bytes": bytes_})

    def estilo_importar(self, estilo):
        return self._pedir({"accion": "estilo_importar", "estilo": estilo})

    def estilo_pedido(self):
        """La siguiente petición de estilo de sus espacios, ya en marcha; o None."""
        return self._pedir({"accion": "estilo_pedido"})

    def estilo_paso(self, peticion, texto):
        return self._pedir({"accion": "estilo_paso", "peticion": peticion, "texto": str(texto)[:300]})

    def estilo_fin(self, peticion, estilo=None, error=""):
        return self._pedir({"accion": "estilo_fin", "peticion": peticion, "estilo": estilo, "error": str(error)[:1000]})

    def fin(self, pieza, resultado, dudas="", url=None, nota=""):
        return self._pedir({"accion": "fin", "pieza": pieza, "resultado": resultado, "dudas": str(dudas or "")[:4000], "url": url, "nota": str(nota or "")[:300]})

    def previa(self, pieza):
        return self._pedir({"accion": "previa", "pieza": pieza})

    def previa_lista(self, pieza, ruta, tipo="final", seg=None):
        return self._pedir({"accion": "previa_lista", "pieza": pieza, "ruta": ruta, "tipo": tipo, "seg": seg})

    def subir(self, url_subida, archivo, tipo="video/mp4"):
        """La vista previa, a la subida firmada que da la función (solo vale para esa ruta y durante 2 h)."""
        datos = open(archivo, "rb").read()
        estado, crudo = self._t("PUT", url_subida, datos, {"content-type": tipo, "x-upsert": "true"})
        if estado >= 400:
            raise ErrorEstudio(f"No se ha podido subir la vista previa ({estado}).", estado)
