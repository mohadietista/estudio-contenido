# Editor automático instalable (fase B, 0.14.0)

El programa que cada persona instala en su ordenador para tener **su** editor automático. Diseño: `docs/EDITOR-INSTALABLE.md`.
Desde la 0.15.0 se instala con el instalador (`instalador/`, se descarga desde Ajustes → «Mi editor automático»; guía para quien lo instala: `docs/Instalar-el-editor-automatico.pdf`). A mano, así:

## Qué hace

Cada 15 segundos (`bucle`):
1. Da señal al Estudio (como mucho cada 100 s).
2. Mira `Estudio/1 · Brutos` de su Drive. Cuando un vídeo termina de subir (quieto 30 s y del mismo tamaño dos vueltas
   seguidas), lo une a su pieza por el título del archivo, lo copia a su carpeta de trabajo y pasa el original a
   `3 · Brutos ya usados`. Si no sabe de qué pieza es, lo deja y lo dice en el registro.
3. Si no está editando, coge la primera pieza de **su** cola con el bruto en este ordenador y la edita en un hilo aparte:
   transcribe → **Claude** (su cuenta, restringido: solo lee y escribe un `plan.json` en su carpeta, sin terminal ni web)
   decide los cortes, los subtítulos y los textos con el **estilo de la pieza** (leído de la fila de ConteniOS) → **ffmpeg**
   lo monta a 1080×1920 o 1920×1080 → sube la vista previa → deja el editado en `2 · Editados para revisar` → «Para revisar».
   Si Claude tiene dudas, la pieza vuelve con su pregunta; si llega al límite de uso, queda en espera.

Nunca tiene la clave maestra: habla solo con la función `editor` con el token de este ordenador, que está en el llavero.

## Carpeta única (0.16.0)

Con `"carpeta": "<nombre>"` en `config.json`, usa `<nombre>/1 · Brutos`, `2 · …` y `3 · …` de su Drive en vez de `Estudio`, y se
trae lo que hubiera allí. Se lee en cada vuelta: no hay que reiniciar. Cambia esto (`recoger_unica` en `bucle.py`):
- Lo que sube crea su pieza en ConteniOS (acción `subido`, parte 29) o va a la que se llame igual. `registro.json` recuerda cuál es.
- Un vídeo suelto de pie se recoge ya. Una carpeta o un vídeo tumbado espera en Brutos hasta que la pieza esté en la cola (y la
  carpeta, cinco minutos sin cambios).
- El editado va a `2 · Editados para revisar/<Cuenta · Título>/`.

## El método (0.18.0)

Director → montador → animador → revisión, hasta dos rondas de cambios (`metodo.py`). Cada Claude solo lee y escribe en
`trabajo/<pieza>/direccion/<versión>/`; este programa hace lo demás: `montaje.py` (fotogramas, montaje y medidas) y `graficos.py`
(Hyperframes, con Node; sin Node, tarjetas sencillas). `tinte.py` pinta siluetas de rojo o verde.
`estilos.py` crea los estilos que pide la persona y carga los escritos.
Letras propias para los subtítulos: `.ttf` en la carpeta `letras` del editor.

## Órdenes

```sh
cd editor
python3 -m estudio_editor instalar --codigo ABCDE-FGHIJ          # el código de la app: Ajustes → «Mi editor automático»
python3 -m estudio_editor estado
python3 -m estudio_editor vuelta --esperar                       # una vuelta a mano
python3 -m estudio_editor desinstalar
```

`instalar` busca la carpeta de Drive (`--drive` si hay varias), guarda el token en el llavero (Mac: Llavero, con `keyring` o
la orden `security`; Windows: Administrador de credenciales, con `keyring`), crea las carpetas y deja el arranque puesto
(Mac: LaunchAgent `com.estudiocontenido.editor`; Windows: tarea programada con `pythonw`, sin ventana). `--sin-arranque` para no
dejarlo puesto; `--python-transcribir` para el Python que tenga `mlx-whisper` o `faster-whisper`.

## Dónde guarda lo suyo

| | Mac | Windows |
|---|---|---|
| Configuración y trabajo | `~/Library/Application Support/EstudioEditor` | `%LOCALAPPDATA%\EstudioEditor` |
| Registros | `~/Library/Logs/EstudioEditor` | `%LOCALAPPDATA%\EstudioEditor\registros` |

## El instalador (fase C, 0.15.0)

- `instalador/Instalar editor ConteniOS.command` (Mac, se descarga dentro de `ConteniOS-editor-Mac.zip`) e
  `instalador/instalar-windows.ps1` (Windows, se descarga dentro de `Instalar-editor-ConteniOS.bat`). Instalan en la carpeta
  propia del editor: `uv`, Python 3.12, el transcriptor, ffmpeg (si no lo hay), Git (Windows) y Claude Code; bajan el
  programa de la web comprobando `editor/MANIFIESTO.txt` y llaman a `instalar` (o, si ya estaba vinculado, a `configurar` y
  `arrancar`). Órdenes para el instalador: `drives`, `instalado`, `configurar`, `arrancar`.
- **Después de cambiar el programa o un instalador: `python3 instalador/preparar.py`** (rehace la lista, el zip y el .bat;
  `pruebas/instalador_prueba.py` falla si no está al día). La web los sirve en cuanto se publica `main`.
- En Mac, el arranque abre `~/Applications/Editor ConteniOS.app` (un AppleScript que lanza el bucle) para que macOS le deje
  leer Google Drive.
- Falta probarlo en un Windows de verdad: `docs/EDITOR-WINDOWS-COMPROBAR.md` (§6, el instalador).
