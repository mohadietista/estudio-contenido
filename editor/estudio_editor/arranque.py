"""Que el editor arranque solo al iniciar sesión y se reinicie si se cae: un LaunchAgent en Mac y una tarea programada en
Windows (con `pythonw`, sin ventana). Las funciones `plist` y `tarea_xml` solo devuelven el texto (se prueban sin instalar
nada); `poner` y `quitar` lo instalan de verdad y solo los llama la orden «instalar» / «desinstalar».

En Mac (0.15.0), lanzado directamente con python3, macOS no le deja leer la carpeta de Google Drive («Operation not
permitted»). Por eso, como el trabajador de siempre, el LaunchAgent abre una app mínima (`~/Applications/Editor
ConteniOS.app`, un AppleScript que llama al programa) y la primera vez macOS pregunta si le deja acceder a Google Drive."""
import os
import sys
from pathlib import Path
from xml.sax.saxutils import escape

from .sistema import ES_MAC, ES_WINDOWS, carpeta_propia, carpeta_registros, correr

ETIQUETA = "com.estudiocontenido.editor"
TAREA = "ConteniOS - editor automatico"
NOMBRE_APP = "Editor ConteniOS.app"


def app_mac():
    return Path.home() / "Applications" / NOMBRE_APP


def _cadena(x):
    """Un texto entre comillas de AppleScript."""
    return '"' + str(x).replace("\\", "\\\\").replace('"', '\\"') + '"'


def applescript(python=None):
    """El guion de la app de Mac: el bucle del editor, con su PATH y sus registros (sin ventanas ni avisos)."""
    python = python or sys.executable
    ruta_ = ":".join([str(Path.home() / ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])
    return (f"set paquete to {_cadena(_paquete())}\n"
            f"set py to {_cadena(python)}\n"
            f"set registro to {_cadena(carpeta_registros() / 'salida.log')}\n"
            f"do shell script \"cd \" & quoted form of paquete & \" && PATH=\" & quoted form of {_cadena(ruta_)} & \" PYTHONPATH=\" & quoted form of paquete & \" \" & quoted form of py & \" -m estudio_editor bucle >> \" & quoted form of registro & \" 2>&1\"\n")


def plist_app(app=None):
    """El LaunchAgent cuando hay app: la abre en segundo plano al iniciar sesión y, si se ha cerrado, cada minuto (si ya está
    abierta, `open` no hace nada)."""
    v = lambda x: escape(str(x))   # noqa: E731
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{ETIQUETA}</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/open</string><string>-g</string><string>-a</string><string>{v(app or app_mac())}</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>60</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>{v(carpeta_registros() / 'arranque.log')}</string>
  <key>StandardErrorPath</key><string>{v(carpeta_registros() / 'arranque.log')}</string>
</dict>
</plist>
"""


def hacer_app(python=None):
    """Crea (o rehace) la app mínima de Mac. Devuelve (bien, mensaje)."""
    import plistlib   # noqa: PLC0415
    import tempfile   # noqa: PLC0415
    app = app_mac()
    app.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        guion = Path(td) / "editor.applescript"
        guion.write_text(applescript(python), encoding="utf-8")
        if app.exists():
            correr(["rm", "-rf", str(app)])
        r = correr(["osacompile", "-o", str(app), str(guion)])
    if r.returncode or not app.exists():
        return False, "no he podido crear la app del editor: " + (r.stderr or "").strip()[:200]
    info = app / "Contents" / "Info.plist"
    with open(info, "rb") as f:
        d = plistlib.load(f)
    d.update({"CFBundleIdentifier": ETIQUETA, "CFBundleName": "Editor ConteniOS", "LSUIElement": True})
    with open(info, "wb") as f:
        plistlib.dump(d, f)
    correr(["codesign", "--force", "--deep", "--sign", "-", str(app)])
    return True, str(app)


def _paquete():
    return Path(__file__).resolve().parent.parent   # la carpeta que tiene «estudio_editor» dentro


def plist(python=None):
    python = python or sys.executable
    ruta_ = ":".join([str(Path.home() / ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])
    v = lambda x: escape(str(x))   # noqa: E731
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{ETIQUETA}</string>
  <key>ProgramArguments</key>
  <array><string>{v(python)}</string><string>-m</string><string>estudio_editor</string><string>bucle</string></array>
  <key>WorkingDirectory</key><string>{v(_paquete())}</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>{v(ruta_)}</string><key>PYTHONPATH</key><string>{v(_paquete())}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>{v(carpeta_registros() / 'salida.log')}</string>
  <key>StandardErrorPath</key><string>{v(carpeta_registros() / 'errores.log')}</string>
</dict>
</plist>
"""


def tarea_xml(pythonw=None, usuario=None):
    """La tarea de Windows: al iniciar sesión, sin ventana, reinicio si falla y sin límite de tiempo."""
    pythonw = pythonw or str(Path(sys.executable).with_name("pythonw.exe"))
    usuario = usuario or (os.environ.get("USERDOMAIN", "") + "\\" + os.environ.get("USERNAME", "")).strip("\\")
    v = lambda x: escape(str(x))   # noqa: E731
    return f"""<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Editor automático de ConteniOS</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>{v(usuario)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>{v(usuario)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Hidden>true</Hidden>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
    <StartWhenAvailable>true</StartWhenAvailable>
  </Settings>
  <Actions Context="Author">
    <Exec><Command>{v(pythonw)}</Command><Arguments>-m estudio_editor bucle</Arguments><WorkingDirectory>{v(_paquete())}</WorkingDirectory></Exec>
  </Actions>
</Task>
"""


def poner():
    """Instala el arranque de verdad (solo desde «instalar»)."""
    carpeta_registros().mkdir(parents=True, exist_ok=True)
    if ES_MAC:
        destino = Path.home() / "Library" / "LaunchAgents" / f"{ETIQUETA}.plist"
        destino.parent.mkdir(parents=True, exist_ok=True)
        correr(["pkill", "-f", "estudio_editor bucle"])   # el bucle de antes (si lo había): así arranca el programa nuevo
        hecha, _ = hacer_app()
        destino.write_text(plist_app() if hecha else plist(), encoding="utf-8")
        dominio = f"gui/{os.getuid()}"
        correr(["launchctl", "bootout", dominio, str(destino)])
        r = correr(["launchctl", "bootstrap", dominio, str(destino)])
        return r.returncode == 0, str(destino)
    if ES_WINDOWS:
        destino = carpeta_propia() / "tarea.xml"
        destino.write_text(tarea_xml(), encoding="utf-16")
        r = correr(["schtasks", "/Create", "/TN", TAREA, "/XML", str(destino), "/F"])
        if r.returncode == 0:
            correr(["schtasks", "/Run", "/TN", TAREA])
        return r.returncode == 0, TAREA
    return False, "En Linux, arráncalo con: python3 -m estudio_editor bucle"


def quitar():
    if ES_MAC:
        destino = Path.home() / "Library" / "LaunchAgents" / f"{ETIQUETA}.plist"
        correr(["launchctl", "bootout", f"gui/{os.getuid()}", str(destino)])
        destino.unlink(missing_ok=True)
        correr(["pkill", "-f", "estudio_editor bucle"])
        if app_mac().exists():
            correr(["rm", "-rf", str(app_mac())])
    elif ES_WINDOWS:
        correr(["schtasks", "/End", "/TN", TAREA])
        correr(["schtasks", "/Delete", "/TN", TAREA, "/F"])
