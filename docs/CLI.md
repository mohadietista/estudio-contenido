# La orden `estudio`

Para trabajar con las piezas de ConteniOS desde la Terminal, desde Claude y desde las skills (desde la 0.8.0: «una sola
fuente»). Usa la clave del trabajador del Mac y trabaja **solo en el espacio de Moha** (el del archivo fijado). Todo pasa por
las mismas comprobaciones que el chat con Claude y queda en el historial de cada pieza. **Nunca borra**: como mucho, a la
papelera (30 días para recuperarla).

## Instalar

```bash
ln -s ~/Proyectos/Apps/estudio-contenido/trabajador/estudio ~/.local/bin/estudio
```

Necesita la clave del trabajador (`docs/Cómo crear la clave del trabajador.md`) y el archivo fijado. Ayuda: `estudio --help`
y `estudio <orden> --help`.

## Órdenes

### Ver

```bash
estudio piezas                                   # todas, por fecha
estudio piezas --desde 2026-12-22 --hasta 2026-12-28
estudio piezas --fase guion --canal @mohadietista
estudio piezas --canal youtube --json            # en JSON (para otra herramienta)
estudio pieza "creatina"                         # por una parte del título
estudio pieza 3f2a1b9c                           # o por el principio del id
```

Cada línea: id corto, fecha y hora, fase, formato, canal, título y quién la edita. Si un título casa con varias piezas, las
enseña y pide el id.

### Crear

```bash
estudio crear --titulo "Hidratos el día del pesaje" --canal @mohadietista --formato reel --fase guion \
  --fecha 2026-12-28 --hora 20:00 --idea "Qué comer entre el pesaje y el combate. Formato: natural" \
  --gancho "El error que veo en cada torneo…" --desarrollo "1. … 2. …" --cta "Escríbeme PESAJE"

estudio crear --json '{"titulo": "Corte de peso seguro", "canal": "youtube", "formato": "largo", "fase": "idea"}'
echo '{"titulo": "…", "canal": "@mohadietista"}' | estudio crear --json -
```

- `--canal` es obligatorio si el espacio tiene canales: por su nombre, su cuenta o su plataforma («youtube», si solo hay uno).
  Si falta o no existe, dice cuáles valen.
- Una pieza nueva empieza en `idea`, `guion` o `por_grabar`. Formatos: `reel`, `largo`, `carrusel`, `clip`.
- En JSON valen también los nombres cortos `gancho`, `desarrollo` y `cta`. Campos que no son de una pieza nueva: error.
- Al crearla, dice su id.

### Cambiar

```bash
estudio actualizar <id> --gancho "…" --desarrollo "…" --cta "…" --fase guion
estudio actualizar <id> --titulo "Título elegido"
estudio actualizar <id> --añadir-indicaciones "Música suave al final"     # añade, no borra
estudio actualizar <id> --indicaciones "…"                               # sustituye
estudio mover <id> --fecha 2026-12-30 --hora 19:30
estudio mover <id> --sin-fecha
estudio mandar-editar <id> --estilo natural      # natural, lista, clon, testimonio o pizarra
estudio papelera <id> --si                       # a la papelera (sin --si, solo avisa)
```

- **Fase a mano**: solo entre `idea`, `guion`, `por_grabar` y `grabado`, y no si está en la cola del editor. Editar, revisar,
  aprobar y publicar van por sus botones o los pone el trabajador.
- Fecha `AAAA-MM-DD`, hora `HH:MM`. Si no valen, no cambia nada.
- Lo ya editado (para revisar, listo, publicado) no se manda a editar.

### Copia a Obsidian

```bash
estudio copia --probar     # cuántas notas escribiría, sin escribir nada
estudio copia              # escribe ahora (solo si está encendida: copia_obsidian=si)
```

## Respuestas y salida

- Cada cambio responde con una línea **«✓ …»** (hecho) o **«✗ No he podido: … (motivo)»**.
- Código de salida: `0` todo bien · `1` algo no se pudo (y dice por qué) · `2` falta la clave o el espacio.
- Cada cambio queda en el registro del trabajador (`estudio <orden>: …`) y en el historial de la pieza («trabajador»).

## Cómo lo usan las skills

| Skill | Qué hace con `estudio` |
|---|---|
| `redactar-guion-adaptado` | Busca la pieza del reel (`pieza`); si no existe, la crea con el guion en fase guion (`crear`); si existe, `actualizar`. |
| `idear-videos-youtube` | Solo cuando Moha valida una idea: `crear --formato largo --fase idea`. |
| `guionizar-video-youtube` | Copia el guion final a la pieza (`actualizar --gancho --desarrollo --cta --fase guion`). La nota del vídeo sigue en la bóveda. |
| `paquetizar-video-youtube` | Solo el título elegido (`actualizar --titulo`). |
| `investigar-tema-nutricion` | Si crea la nota del vídeo, crea también la pieza (`crear --formato largo --fase idea`). |

## Problemas típicos

- **«no sé cuál es el espacio de Moha»**: falta el archivo fijado, o el Mac trabaja para varios espacios y falta `metricas=`.
- **«Sin clave»**: falta el archivo de la clave del trabajador o tiene permisos abiertos.
- **«hay varias piezas así»**: usar el id corto que enseña.
