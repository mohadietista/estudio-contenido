# Editor automático instalable (fase 3, paso 3) · diseño

> **Estado (0.14.0): fases A y B hechas.** A: parte 17, función `editor`, «Mi editor automático» en Ajustes. B: el programa
> (`editor/estudio_editor`, guía en `editor/LEEME.md`) y la parte 17b; probado en Mac, y para Windows el código y
> `docs/EDITOR-WINDOWS-COMPROBAR.md`. **Fase C** (0.15.0): el instalador guiado de Mac y Windows (`instalador/`, «La A» que eligió Moha) y la guía para quien lo
> instala (`docs/Instalar-el-editor-automatico.pdf`); falta probarlo en un Windows de verdad. En la B, Claude no ejecuta nada:
> decide el montaje en un plan y el programa lo monta con ffmpeg (así sigue restringido como el del trabajador). Al hacerla cambió una cosa del diseño (§2): el token se comprueba en cada función de la parte 17,
> en vez de cambiarse por un JWT de la persona. Diseño original: rama `instalable-diseno`. Encargo en la bóveda: «Fase 3 - Encargo», sección «Mac y
> Windows». Moha: «no es solo MAC también para Windows habría que quitar esos avisos de Mac».

## 0. Qué es

Un programa que **cada persona instala en su ordenador** (Mac o Windows) para tener **su propio editor automático**: recoge
los brutos que sube a su Drive, edita las piezas que le encargan **a su editor** (`piezas.editor_auto_de` = esa persona,
parte 13) con **su propio Claude** (su suscripción), sube las vistas previas y cuenta en ConteniOS qué está haciendo. Es lo
mismo que hoy hace el trabajador del ordenador de Moha, pero por persona, sin la clave maestra y en los dos sistemas.

El de Moha sigue funcionando como hoy (con la clave del trabajador) hasta que se pase al instalable, sin prisa.

## 1. Qué hace, vuelta a vuelta

| Cada | Qué |
|---|---|
| 15 s | Latido (como mucho cada 100 s), mira si hay pedidos para su editor y si han llegado brutos |
| Al haber bruto | Espera a que termine de subir, lo lleva a su carpeta de trabajo, transcribe el principio y lo une a su pieza (de las de su dueño o encargadas a su editor) |
| Al haber pedido con bruto | Edita con Claude Code (restringido, como hoy), deja los pasos y la vista previa, y la pieza pasa a «Para revisar» |
| 1 h | Limpia sus vistas previas viejas |

No hace: copias de seguridad de ConteniOS, métricas, el chat con Claude de la app ni nada de otros editores (eso sigue en el
del dueño del espacio o en Supabase).

## 2. La identidad: un token de editor, nunca la clave maestra

Hoy el trabajador usa la clave secreta del proyecto porque escribe cosas que la app no puede (estado del editor, pasos,
vistas previas, `bruto_ruta`, `editar`). El instalable no la tendrá nunca. En su lugar:

1. **Dar de alta el editor** (en la app, Ajustes → «Mi editor automático» → «Instalar en este ordenador»): la app enseña un
   **código de un solo uso** (10 min). El instalador lo pide y lo cambia por un **token de editor** de ese ordenador.
2. **El token** se guarda en el llavero del sistema (Llavero en Mac, Administrador de credenciales en Windows; con la
   biblioteca `keyring`), nunca en un archivo de texto. En la base solo su **huella** (como el token personal del conector,
   `CONECTOR.md` §10b), con nombre del ordenador, sistema (`mac`/`windows`), creado, último uso y revocado.
3. **Cada petición** del editor va a la función `editor` con ese token, que lo pasa a las funciones de la parte 17; cada una
   comprueba la huella y que la pieza está encargada a su editor. **Hecho así (0.14.0) en vez de con un JWT corto de la
   persona**: fabricarlo exigiría guardar en la función el secreto del proyecto (vale para cualquier rol) y un JWT de la
   persona dejaría hacer todo lo que ella puede en la app; así el token solo sirve para editar, y se quita al momento.
4. **Revocar**: en Ajustes, «Quitar este ordenador»; deja de valer al momento. Al quitar a alguien de un espacio, su editor
   deja de ver ese espacio (la RLS ya no le deja).

### Parte 17 (SQL, hecha en la 0.14.0; en el diseño era la 14): lo que un editor puede hacer y nada más

Funciones `security definer` que comprueban que el token es de editor (`client_id` empieza por `editor:`) y que la pieza
está encargada **a su editor** (`asignado_claude and editor_auto_de = auth.uid()`):
- `editor_latido(sistema)` → `editores_auto` (alta y latido de su editor) y `editor_estado` solo de sus espacios.
- `editor_cola()` → sus pedidos, por orden.
- `editor_recoger(pieza, ruta)` → pone `bruto_ruta` (solo si la pieza es suya o está encargada a su editor).
- `editor_empezar(pieza)`, `editor_paso(pieza, texto)`, `editor_fin(pieza, hecho|dudas|error, dudas)`.
- `editor_previa(pieza)` → una URL firmada de subida al cubo `previas`, ruta `espacio/pieza/…` de esa pieza.
- Nada de borrar, ni de tocar piezas que no le han encargado, ni el chat, ni el equipo. Pruebas RLS para cada una.

## 3. Carpetas de Drive, creadas solas

Cada persona usa **su** Drive (Google Drive para ordenador existe en Mac y en Windows y sincroniza una carpeta local):
- El instalador busca la carpeta de Drive: Mac `~/Library/CloudStorage/GoogleDrive-<cuenta>/Mi unidad` (o «My Drive»);
  Windows, la unidad de Drive (normalmente `G:\Mi unidad`) o `%USERPROFILE%\Google Drive`. Si hay varias o ninguna, la pregunta.
- Crea dentro `Estudio/1 · Brutos`, `Estudio/2 · Editados para revisar` y `Estudio/3 · Brutos ya usados`, y guarda la ruta en
  su configuración. La carpeta «2» se puede compartir con el dueño del espacio desde Drive (el instalador explica cómo).
- Alternativa sin la app de Drive (más adelante): la API de Google Drive con el permiso de la persona.

## 4. Cómo se queda en marcha

| | Mac | Windows |
|---|---|---|
| Arranque | LaunchAgent en `~/Library/LaunchAgents` (como hoy), `KeepAlive` y al iniciar sesión | Tarea programada «al iniciar sesión» con reinicio si falla (`schtasks` o el Programador de tareas), ejecutando `pythonw` sin ventana |
| Bucle | El propio programa hace la vuelta cada 15 s (el Programador de tareas no baja de 1 min) | Igual |
| Permiso para leer Drive | Una app mínima (como `Estudio Trabajador.app`) para que macOS le dé acceso a la carpeta de Drive | No hace falta |
| Cerrojos entre procesos | `fcntl` (como hoy) | `msvcrt.locking` o un archivo de cerrojo con `portalocker` |
| Carpetas propias | `~/Library/Application Support/EstudioEditor`, registros en `~/Library/Logs` | `%LOCALAPPDATA%\EstudioEditor` (registros dentro) |
| Avisos | Nada de `osascript` | Nada de PowerShell visible |

## 5. Lo que necesita (y cómo se instala)

| Pieza | Mac | Windows |
|---|---|---|
| Python 3.11+ | El del sistema o el de python.org | Incluido en el instalador («embeddable») para no pedir nada |
| ffmpeg / ffprobe | Binario estático incluido | Binario estático incluido |
| Transcribir el principio | `mlx-whisper` en Apple Silicon; `faster-whisper` en Intel | `faster-whisper` (CPU; GPU si hay NVIDIA) |
| Claude Code | `npm i -g @anthropic-ai/claude-code` (necesita Node) y `claude login` con **su** cuenta | Igual (Node para Windows) |
| Edición (montaje, subtítulos, gráficos) | Lo que hoy usa el editor de siempre: hay que separar lo que es solo de Mac | Igual, sin dependencias de Mac |
| Estilos de edición | Del Estudio (paso 4: estilos por persona y biblioteca común) | Igual |

**Instalador**: `instalar.sh` (Mac) e `instalar.ps1` (Windows), o un paquete por sistema más adelante. Pide el código, crea las
carpetas de Drive, guarda el token en el llavero, instala lo que falte y deja el arranque puesto. `desinstalar` lo quita todo
menos los vídeos.

## 6. Lo que hay que cambiar del trabajador de hoy

El trabajador actual (`trabajador/estudio_trabajador.py`) es para el ordenador de Moha. Para el instalable:
- **Sin clave maestra**: un cliente nuevo que habla con la función `editor` (parte 14) en vez de PostgREST con la clave secreta.
- **Rutas**: nada fijo a `~/Library` ni a la cuenta de Drive de Moha (`DRIVE`, `LOG`, `CACHE`, `RESPALDOS`): todo desde la
  configuración del instalador y `pathlib` (que ya se usa).
- **Cerrojos**: `fcntl` solo existe en Mac/Linux → una capa pequeña que use `msvcrt` en Windows.
- **Editor de siempre**: hoy se importan piezas de `~/Proyectos/Herramientas/editor` (de Moha). El instalable lleva lo suyo
  dentro, sin depender de esa carpeta.
- **Token de Claude**: hoy se lee de un archivo de Moha; en el instalable, la sesión de `claude login` de cada persona.
- **Lo que se queda en el de Moha** (y no va al instalable): métricas, copias, copia a Obsidian, chat con Claude, la orden
  `estudio`.
- Los textos y los registros nunca dicen «Mac»: «tu ordenador» o «el editor automático».

## 7. Seguridad

- El token de editor solo vale para las funciones de editor, solo para lo encargado a su editor, y se revoca desde la app.
- Claude se lanza como hoy: modo restringido, sin terminal ni web, carpeta de trabajo propia, lectura limitada.
- El programa solo escribe en su carpeta de trabajo y en sus carpetas de Drive.
- El uso de Claude es de la suscripción de cada persona; las vistas previas ocupan cuota del proyecto de ConteniOS (una por
  pieza, se borran a los 7 días: ver `OPERACION.md` §8).

## 8. Pruebas

- Parte 14: `pruebas_rls.sql` con un token de editor: solo lo suyo, nada de borrar ni del equipo.
- El cliente del editor y la vuelta, sin red (como `trabajador_prueba.py`), en **Mac y en Windows** (máquina virtual o un
  ordenador Windows de prueba), también las rutas y los cerrojos.
- Un recorrido real: alta con el código, un bruto en su Drive, una edición, revocar.

## 9. Fases

1. **Parte 14 + función `editor`** (con sus pruebas).
2. **Separar el trabajador** en lo común (cola, recoger, editar) y lo de cada sistema; cliente con token.
3. **Instalador** Mac y Windows; probar en Windows de verdad.
4. **Moha lo prueba** en su ordenador (en paralelo al trabajador de siempre, con otra pieza); después, Ayman.
5. El trabajador de Moha se queda con métricas, copias y chat; la edición pasa al instalable si va bien.

## 10. Preguntas para Moha

- ¿Quién va a instalarlo primero además de él (Ayman, Amal) y en qué sistema?
- ¿Cada persona usa su propio Drive, o una carpeta compartida del espacio?
- ¿Un instalador sencillo (script) basta al principio, o hace falta una app con ventana?
