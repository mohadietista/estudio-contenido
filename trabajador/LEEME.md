# Trabajador del Mac del Estudio

`estudio_trabajador.py` cuenta en el Estudio lo que hace el editor del Mac (latido, qué hace, cola, actividad) y, de cada
edición, sus pasos y la vista previa (cubo privado `previas` de Supabase). Es el equivalente de `en_directo.py` (rama
`editor` de la app Panel) para el Estudio. **El editor de siempre y la app Panel no cambian**: este trabajador solo importa
`ligera()` de `en_directo.py` para hacer la previa igual. Lo pedido en el Estudio lo edita este trabajador (paso 2b); lo
pedido en la Panel, el editor de siempre.

## Mandar a editar (paso 2b)

1. En la ficha de una pieza, el dueño elige el estilo y pulsa **Mandar a editar** (usa las indicaciones de la pieza).
2. El bruto se sube a la carpeta de Drive **«EDITOR DE VIDEOS/1 · Brutos ESTUDIO»** (la crea Moha; mejor con el título de
   la pieza en el nombre del archivo; una subcarpeta = varias tomas de un mismo vídeo). El editor de siempre no mira esa
   carpeta: así nunca cogen los dos el mismo bruto. Lo de la Panel se sigue subiendo a sus carpetas de siempre.
3. `vuelta` (cada 15 s) lanza `trabajo` aparte cuando hay algo: recoge UN bruto (a `~/Proyectos/Contenido/Estudio/Estudio - …/`,
   el original a «3 · Brutos ya usados», unido a su pieza con el juez de siempre) y edita el siguiente pedido con
   `recoger_brutos.py` importado sin cambiarlo (mismos PROMPT, director → montador → revisión). El editado va a
   «2 · Editados para revisar» con «Estudio - » delante y la pieza queda «Para revisar» con su previa.
4. Si el editor de siempre está con algo de la Panel, espera; si Claude está en el límite de uso, también (el mismo aviso).

Probar sin cambiar nada: `python3 estudio_trabajador.py trabajo --probar` (apunta en el registro lo que haría). Ver la cola:
`python3 estudio_trabajador.py cola`.

**Permisos de Drive (resuelto el 20-12-2026):** lanzado directamente con `python3`, macOS daba «Operation not permitted» al
leer Drive. Por eso el LaunchAgent abre `~/Applications/Estudio Trabajador.app` (un AppleScript, como `Editor Brutos.app`
del editor de siempre) y la app llama a `estudio_trabajador.py vuelta`. Rehacer la app si se pierde:

```bash
echo 'do shell script "/usr/bin/python3 /Users/moha/Proyectos/Apps/estudio-contenido/trabajador/estudio_trabajador.py vuelta >> /Users/moha/Library/Logs/estudio-trabajador.salida.log 2>&1"' > /tmp/estudio.applescript && osacompile -o ~/Applications/"Estudio Trabajador.app" /tmp/estudio.applescript
```

(Después: `CFBundleIdentifier` = `com.mohadietista.estudio-trabajador` y `LSUIElement` = true en su Info.plist, y `codesign --force --sign -`.)

## Chat con Claude (paso 2c, 0.5.0)

1. El dueño pregunta a Claude en el chat de una pieza («Preguntar a Claude», o un mensaje que empiece por «Claude,») o en el
   chat general de la pestaña **Claude**. El mensaje queda `a_claude` y `claude_estado = pendiente`.
2. `vuelta` (cada 15 s) lanza `chat` aparte, **con su propio cerrojo** (`chat.lock`, distinto del de `trabajo`): una
   edición de horas no lo retrasa. `chat` junta las preguntas pendientes de cada hilo, las pone en `pensando` (la app enseña
   «Claude está escribiendo…») y lanza `claude -p` con `lanzar()` del editor de siempre (sin cambiarlo), esfuerzo medio y la
   bóveda como carpeta de trabajo (CLAUDE.md, Perfil de voz, notas de criterio). Contexto ya preparado: la pieza (campos,
   versiones, correcciones, pasos de la edición, NOTAS.md), la cola, las piezas de las próximas 2 semanas y la conversación.
3. Claude **no escribe en Supabase**: deja la respuesta en `respuesta.md` y lo que haya que hacer en `acciones.json`. El
   trabajador lo comprueba (solo lo que el dueño podría hacer en la app y solo en su espacio) y lo aplica: correcciones con
   minuto (y la pieza vuelve a la cola del Mac), indicaciones, mandar a editar con estilo, aprobar, mover fecha y hora,
   reordenar la cola, crear una pieza y cambiar campos de texto. Cada acción sale en el chat con «✓»; lo que no pasa la
   comprobación, con «✗» y el motivo. Nunca: publicar, escribir a nadie, borrar piezas, tocar la Panel ni su rama `editor`.
4. Sin respuesta, la pregunta queda en `error` y la app enseña «Reintentar». Si el chat se corta (Mac dormido), lo que quedó
   en `pensando` se vuelve a contestar en la vuelta siguiente. Solo contesta a los dueños.

Probar sin cambiar nada: `python3 estudio_trabajador.py chat --probar`.

**Al recargarlo:** el LaunchAgent del repo pasa a `StartInterval` 15 (antes 30). El latido sigue subiendo como mucho cada 100 s.

## Antes de instalarlo

1. Supabase con las partes 1 a 9 ejecutadas (`parte7_editor.sql` crea las tablas y el cubo; `parte9_chat_claude.sql`, el chat con Claude).
2. La clave secreta guardada por Moha: `docs/Cómo crear la clave del trabajador.md`.
3. Comprobar (no cambia nada):

```bash
python3 ~/Proyectos/Apps/estudio-contenido/trabajador/estudio_trabajador.py comprobar
```

## Instalar (lo hace la sesión principal, cuando lo haya comprobado)

```bash
cp ~/Proyectos/Apps/estudio-contenido/trabajador/com.mohadietista.estudio-trabajador.plist ~/Library/LaunchAgents/
```

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.mohadietista.estudio-trabajador.plist
```

Pararlo: `launchctl bootout gui/$(id -u)/com.mohadietista.estudio-trabajador`. Registro: `~/Library/Logs/estudio-trabajador.log`.
No toca `com.mohadietista.editor-brutos` ni `com.mohadietista.editor-chat`.

## Órdenes

- `vuelta` (la del LaunchAgent, cada 15 s): latido de los espacios de Moha (como mucho cada 100 s), lanza `chat` aparte si
  hay preguntas a Claude, la cola en el estado del editor, una vez por hora borra las previas de más de 7 días y, si hay
  brutos o pedidos, lanza `trabajo` aparte.
- `chat [--probar]`: ver «Chat con Claude».
- `trabajo [--probar]` y `cola`: ver arriba.
- `editor '{"que":"editando","detalle":"…","pieza_id":"…","evento":"…"}'`, `inicio <pieza> [vN]`, `paso <pieza> "texto"`,
  `previa <pieza> <video> [corte|montaje|final]`, `fin <pieza> <hecho|dudas|error|espera>`: los usará la edición del 2b
  (como hoy `en_directo.py`). Solo una previa por pieza: al subir una nueva se borra la anterior.
- `ver [espacio]` y `comprobar`: solo leen.

Sin la clave, se para: no hace nada y lo apunta en el registro como mucho una vez por hora. Nunca imprime la clave.

## Prueba sin red

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_prueba.py
```

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_edicion_prueba.py
```

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_chat_prueba.py
```
