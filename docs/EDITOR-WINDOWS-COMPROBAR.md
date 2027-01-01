# Editor automático en Windows · lo que hay que comprobar en un Windows de verdad

El programa (`editor/estudio_editor`) está escrito para Mac y Windows y probado entero en Mac (`pruebas/editor_programa_prueba.py`,
contra la función `editor` en local). En Windows no se ha podido probar aquí. Esta es la lista para hacerlo en un ordenador
Windows 10 u 11 de prueba (o una máquina virtual), **antes de dárselo a nadie**. Apuntar al lado de cada punto: bien / mal y qué pasó.

## 0. Preparar (hasta que esté el instalador de la fase C)

- [ ] Python 3.9 o más nuevo, con «Add to PATH». Comprobar `py -V` y que existe `pythonw.exe` junto a `python.exe`.
- [ ] `py -m pip install keyring faster-whisper` (el llavero de Windows y el transcriptor).
- [ ] ffmpeg y ffprobe (binarios estáticos) en el PATH: `ffmpeg -version`, y que `ffmpeg -filters` tiene `subtitles` (libass).
- [ ] Node y Claude Code: `npm i -g @anthropic-ai/claude-code`, `claude login` **con la cuenta de esa persona**, y `claude --version`.
- [ ] Google Drive para ordenador, con la cuenta de esa persona, y ver en el Explorador su unidad (normalmente `G:\Mi unidad`).
- [ ] Copiar la carpeta `editor` del repositorio a, por ejemplo, `%LOCALAPPDATA%\EstudioEditor\programa`.

## 1. Instalar

- [ ] En la app, Ajustes → «Mi editor automático» → «Instalar en este ordenador»: sale el código (10 minutos).
- [ ] `cd %LOCALAPPDATA%\EstudioEditor\programa` y `py -m estudio_editor instalar --codigo ABCDE-FGHIJ`.
  - [ ] Si hay una sola unidad de Drive, la encuentra sola; si no, pide `--drive "G:\Mi unidad"`.
  - [ ] Crea `G:\Mi unidad\Estudio\1 · Brutos`, `2 · Editados para revisar` y `3 · Brutos ya usados` (con el «·»: comprobar
        que el nombre se ve bien en el Explorador y en drive.google.com).
  - [ ] El token queda en el **Administrador de credenciales** de Windows (Credenciales de Windows → genéricas: «ConteniOS ·
        editor automático»). **No** debe haber ningún archivo con el token en `%LOCALAPPDATA%\EstudioEditor`.
  - [ ] `config.json` solo tiene la URL, la carpeta de Drive, el id y el nombre del ordenador.
  - [ ] En la app sale el ordenador con «Windows» y su última señal.
- [ ] El arranque: en el **Programador de tareas** aparece «ConteniOS - editor automatico», al iniciar sesión, oculta.
  - [ ] Cerrar sesión y volver a entrar: el editor arranca **sin abrir ninguna ventana** (ni negra ni de PowerShell).
  - [ ] Matar `pythonw.exe` en el Administrador de tareas: en un minuto vuelve a arrancar.
  - [ ] `%LOCALAPPDATA%\EstudioEditor\registros\editor.log` se va escribiendo.

## 2. Un bruto y una edición

- [ ] Encargar una pieza en la app «a su editor automático» y «Mandar a editar».
- [ ] Subir el bruto a `1 · Brutos` con el título de la pieza en el nombre. A los 30-60 s (cuando Drive termina de subirlo):
  - [ ] Pasa a `3 · Brutos ya usados` y la pieza dice que tiene bruto.
  - [ ] La ruta de trabajo de la pieza es `C:\Users\…\AppData\Local\EstudioEditor\trabajo\<pieza>` (con barras de Windows).
- [ ] La edición:
  - [ ] Los pasos se ven en la app («Escuchando el bruto», «Decidiendo el montaje», «Montando», «Subiendo la vista previa»).
  - [ ] La transcripción con faster-whisper funciona (y cuánto tarda con un bruto de 1 minuto: ____).
  - [ ] **Claude**: que arranca con la cuenta de la persona, que escribe `plan.json` **solo en su carpeta** y que **no puede**
        ejecutar nada (ni Bash ni PowerShell) ni leer fuera. Las reglas de permisos usan rutas como `//C:/Users/…/**`:
        comprobar que Claude Code en Windows las entiende (si no, ver en la documentación de Claude Code cómo se escriben las
        rutas absolutas en Windows y cambiar `_absoluta()` en `editor/estudio_editor/claude.py`).
  - [ ] ffmpeg monta sin abrir ventanas y los subtítulos salen (el filtro `subtitles` con la ruta corta `subs.ass`).
  - [ ] La vista previa se ve en la app y el editado está en `2 · Editados para revisar`.
  - [ ] La pieza queda «Para revisar».
- [ ] Unas dudas (un bruto que no es de la pieza): la pieza vuelve con la pregunta.
- [ ] Sin Claude (`claude logout`): la pieza da un error claro y no se queda «Editando» para siempre.

## 3. Cerrojos, suspensión y red

- [ ] Lanzar a mano `py -m estudio_editor vuelta` mientras edita el de la tarea: no editan los dos a la vez (cerrojo con `msvcrt`).
- [ ] Suspender el ordenador a mitad de una edición y volver: sigue o da error, pero no se queda colgado.
- [ ] Sin red un rato: el registro lo dice y vuelve solo.

## 4. Quitar

- [ ] En la app, «Quitar este ordenador»: en la siguiente vuelta el registro dice que ya no tiene permiso y no hace nada más.
- [ ] `py -m estudio_editor desinstalar`: quita la tarea y la credencial; los vídeos se quedan.

## 5. Textos

- [ ] Nada de lo que ve la persona dice «Mac» ni sale en inglés.

## 6. El instalador (0.15.0, fase C)

Con un Windows 10 u 11 **limpio** (sin Python, ffmpeg, Git ni Claude Code), y la cuenta de ConteniOS de prueba:

- [ ] Descargar «Para Windows» desde Ajustes con Edge y con Chrome: qué avisa el navegador y que «Conservar» funciona.
- [ ] Doble clic: sale «Windows protegió su PC» → «Más información» → «Ejecutar de todas formas» (como dice la guía).
- [ ] La ventana se ve con tildes y «·» bien (UTF-8) y no se cierra sola en ningún caso.
- [ ] Paso 1-2: `uv` y Python 3.12 en `%LOCALAPPDATA%\EstudioEditor` (y nada en el PATH del sistema).
- Visto el 01-01-2027: con el Control inteligente de aplicaciones, Windows bloquea también el `.bat` con doble clic. No se desactiva: lo pasa Claude Code desde el panel Terminal, como en la primera instalación.
- Visto el 01-01-2027: el Control inteligente de aplicaciones bloquea las versiones muy recientes de `av`. Por eso va fijada (19.0.2).
- [ ] Paso 3: `faster-whisper` y `keyring` (cuánto tarda: ____).
- [ ] Paso 4: `static-ffmpeg` baja ffmpeg y ffprobe y arrancan.
- [ ] Paso 5: baja el programa y comprueba las sumas (`Get-FileHash`).
- [ ] Paso 6: Git con winget (sale el control de cuentas: «Sí»). **Comprobar si Claude Code de verdad necesita Git** en esta
      versión; si no, quitar el paso.
- [ ] Paso 7: Claude Code con su instalador oficial (en un PowerShell aparte) y `claude auth login` en el navegador.
- [ ] Paso 8: encuentra `G:\Mi unidad`; el código; queda la tarea «ConteniOS - editor automatico» y en la app sale el ordenador
      con «última señal».
- [ ] **La tarea encuentra `pythonw.exe`** en `%LOCALAPPDATA%\EstudioEditor\python\Scripts` (lo crea `uv venv`) y `claude.exe`
      en `%USERPROFILE%\.local\bin`.
- [ ] Repetirlo: todo «ya estaba», Intro en «¿Vincularlo con un código nuevo?» y la tarea vuelve a arrancar.
- [ ] Sin internet, sin Drive, con un código mal: el mensaje y el «Qué hacer» de cada caso.
