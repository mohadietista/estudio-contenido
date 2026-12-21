# Editor automático instalable (fase B, 0.14.0)

El programa que cada persona instala en su ordenador para tener **su** editor automático. Diseño: `docs/EDITOR-INSTALABLE.md`.
Hasta que esté el instalador (fase C), se usa así.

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

## Lo que falta (fase C)

- El instalador con Python, ffmpeg, whisper y Claude Code dentro, y la guía para alguien que no es técnico.
- En Mac, una app mínima para que el sistema le dé permiso de leer la carpeta de Drive cuando arranca solo.
- Probarlo en un Windows de verdad: `docs/EDITOR-WINDOWS-COMPROBAR.md`.
