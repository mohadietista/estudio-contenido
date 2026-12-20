# Trabajador del Mac del Estudio

`estudio_trabajador.py` cuenta en el Estudio lo que hace el editor del Mac (latido, qué hace, cola, actividad) y, de cada
edición, sus pasos y la vista previa (cubo privado `previas` de Supabase). Es el equivalente de `en_directo.py` (rama
`editor` de la app Panel) para el Estudio. **El editor de siempre y la app Panel no cambian**: este trabajador solo importa
`ligera()` de `en_directo.py` para hacer la previa igual. Lo pedido en el Estudio lo edita este trabajador (paso 2b); lo
pedido en la Panel, el editor de siempre.

## Antes de instalarlo

1. Supabase con las partes 1 a 7 ejecutadas (`supabase/parte7_editor.sql` crea las tablas y el cubo).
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

- `vuelta` (la del LaunchAgent, cada 30 s): latido de los espacios de Moha (como mucho cada 100 s) y, una vez por hora,
  borra las previas de más de 7 días.
- `editor '{"que":"editando","detalle":"…","pieza_id":"…","evento":"…"}'`, `inicio <pieza> [vN]`, `paso <pieza> "texto"`,
  `previa <pieza> <video> [corte|montaje|final]`, `fin <pieza> <hecho|dudas|error|espera>`: los usará la edición del 2b
  (como hoy `en_directo.py`). Solo una previa por pieza: al subir una nueva se borra la anterior.
- `ver [espacio]` y `comprobar`: solo leen.

Sin la clave, se para: no hace nada y lo apunta en el registro como mucho una vez por hora. Nunca imprime la clave.

## Prueba sin red

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_prueba.py
```
