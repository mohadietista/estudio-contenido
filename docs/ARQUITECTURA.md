# Arquitectura del Estudio de contenido

Cómo está hecho el Estudio, de qué piezas se compone y por dónde pasa cada cosa. Para el detalle de las tablas, `DATOS.md`;
para el día a día, `OPERACION.md`; para la seguridad, `SEGURIDAD.md`.

## 1. Las piezas del sistema

```
                 ┌──────────────────────────── navegador / móvil ────────────────────────────┐
                 │  App (app/): HTML + JS sin compilar, instalable (service worker)          │
                 │  Moha (dueño) · Ayman (editor) · colaboradores                            │
                 └───────────────┬───────────────────────────────────────▲───────────────────┘
                                 │ HTTPS (clave pública + sesión)        │ tiempo real (websocket)
                                 ▼                                       │
          ┌──────────────────────────────────── Supabase ───────────────┴──────────────────┐
          │  Postgres con RLS (supabase/parte1…11) · Auth (código por correo, hook de altas)│
          │  Storage: cubo privado «previas» (vistas previas cortas de las ediciones)       │
          └───────────────▲────────────────────────────────────────────────────────────────┘
                          │ HTTPS con la CLAVE SECRETA (solo en el Mac, archivo 600)
          ┌───────────────┴─────────────── Mac de Moha ─────────────────────────────────────┐
          │  LaunchAgent cada 15 s → trabajador/estudio_trabajador.py vuelta                │
          │   · latido y estado del editor     · cola de edición    · chat con Claude       │
          │   · recoger brutos y editar (Claude Code + editor de vídeo)                     │
          │   · métricas y lo publicado (lee los JSON de la Panel)  · copias de seguridad   │
          │   · copia a Obsidian (apagada)      · orden `estudio` para Claude y las skills  │
          └──────┬───────────────────────────────────┬──────────────────────────────────────┘
                 │ Google Drive (carpeta sincronizada) │ la bóveda de Obsidian (solo lee los JSON
                 ▼                                     ▼ de la Panel; escribe la copia si se enciende)
     «1 · Brutos ESTUDIO» → brutos             07 Sistema/Panel/*.json · 04 Proyectos/…/Estudio (copia)
     editados, copias de seguridad
```

| Pieza | Dónde | Qué hace |
|---|---|---|
| **App** | `app/` (GitHub Pages, dominio propio) | Toda la interfaz: Te toca, Tablero, Calendario, ficha de cada pieza, Editor, Métricas, Claude, Equipo y Ajustes. Sin compilar: módulos ES (`app.js` interfaz, `datos.js` datos y permisos, `iconos.js`, `estilos.css`, `tema.js`, `sw.js`). `config.js` vacío = **modo de prueba** (datos inventados en el navegador). |
| **Supabase** | Proyecto propio, aparte de Nutri OS | Base de datos con RLS (cada persona ve y cambia solo lo que su rol permite), cuentas con código por correo, tiempo real y el cubo privado `previas`. |
| **Trabajador del Mac** | `trabajador/estudio_trabajador.py` | El único que usa la clave secreta. Hace el trabajo de fondo (ver §3). |
| **Orden `estudio`** | `trabajador/estudio_cli.py` (+ `trabajador/estudio`) | Crear y cambiar piezas desde Claude y sus skills, con las mismas comprobaciones que el chat. Ver `CLI.md`. |
| **Google Drive** | Carpeta del editor, sincronizada en el Mac | Los vídeos (brutos, editados) viven aquí, nunca en Supabase. Las copias de seguridad también se guardan aquí. |
| **La bóveda (Obsidian)** | Fuera del repositorio | La Panel (app anterior, ahora de respaldo) y sus tareas escriben ahí `Publicaciones.json`, `Metricas.json` y `Estadisticas.json`; el trabajador los **lee**. |
| **Rutinas** | Nube (rutina de la Panel) y Mac (tarea de los domingos) | Calculan lo publicado y las métricas (YouTube por su API, Instagram por Metricool). El Estudio no llama a esas APIs. |

## 2. Modos de la app

- **Modo de prueba** (`config.js` sin dirección): el motor `motorDemo` de `datos.js` guarda todo en el `localStorage` del
  navegador, con tres personas de prueba (dueño, editor, colaboradora) y datos inventados (también métricas). Sirve para
  enseñar y para las pruebas automáticas. Nada sale del navegador.
- **Modo real** (`config.js` con la dirección y la clave pública de Supabase): el motor `motorSupabase` habla con Supabase
  con la sesión de la persona. Si `config.js` tiene dirección pero la biblioteca de Supabase no carga, la app da error en vez
  de caer al modo de prueba.
- Los dos motores tienen **el mismo contrato** (mismas funciones), así la interfaz no sabe cuál usa.

## 3. Los flujos

### 3.1 Una pieza, de la idea a publicada

```
idea → guion → por grabar → grabado → editando → para revisar → listo → programado → publicado
 (dueño, colaborador,           (bruto)   (editor o     (el dueño     (aprobada)   (lo pone el trabajador
  skills con `estudio`)                    Claude)       corrige o                  al ver lo publicado)
                                                         aprueba)
```

- Cada pieza tiene canal (cuenta de YouTube o Instagram), formato (reel, vídeo largo, carrusel, clip), fecha y hora, quién la
  edita (una persona, el editor automático o nadie) y su guion (idea, gancho, desarrollo, CTA, indicaciones).
- El **reparto** de cada canal decide quién edita según el día (p. ej. L/X/V una persona y el resto el editor automático);
  «Rellenar con el reparto» crea las piezas de la semana.
- Revisión: quien edita sube una versión (enlace de Drive); el dueño la ve, deja **correcciones por minuto** y la manda a
  corregir, o la aprueba. Al aprobar, lo que quedaba sin marcar se cierra («no hizo falta»).
- Borrar = **papelera** 30 días; después la limpieza horaria la borra del todo.

### 3.2 Edición automática (editor del Mac)

```
Dueño: «Mandar a editar» (estilo + indicaciones)  ──►  piezas.editar = pedido  ──►  cola (orden_edicion)
Moha sube el bruto a «1 · Brutos ESTUDIO» (Drive) ──►  trabajador `trabajo`: espera a que termine de subir,
     lo lleva a su carpeta de trabajo, transcribe el principio y un «juez» dice a qué pieza va
──►  edita con Claude Code (skills de edición) ──► pasos y vista previa en vivo (cubo «previas») ──► «Para revisar»
```

- El trabajador cuenta en `editor_estado` qué hace (latido, recogiendo, editando…), la cola y la actividad; la pestaña
  **Editor** lo enseña. Cada edición deja sus pasos en `ediciones`.
- Un bruto que no casa con ninguna pieza se queda esperando y se avisa; nada se borra de Drive.
- Lo pedido desde la Panel lo sigue haciendo el editor de siempre; lo pedido en el Estudio, este trabajador. Nunca los dos la
  misma pieza.

### 3.3 Chat con Claude

```
Dueño escribe a Claude (ficha o pestaña Claude) → mensajes.a_claude = true, claude_estado = pendiente
→ trabajador `chat` (cada vuelta mira si hay preguntas) → `claude -p` restringido con el contexto (calendario de 2 semanas,
  cola, la pieza y su chat) → respuesta + lista de acciones → aplicar_acciones (comprobadas) → «✓ / ✗» en el chat
```

- Claude corre en el Mac, en modo restringido: solo lee y escribe en una carpeta temporal; sin terminal, sin web, sin leer
  clientes ni configuración. Ver `SEGURIDAD.md`.
- Solo el dueño habla con Claude. «Reintentar» si algo falla.

### 3.4 Métricas y lo publicado

```
Rutina de la nube (YouTube API + Metricool) ─► Publicaciones.json ─┐
Tarea de los domingos (controles 7/28 días) ─► Metricas.json ──────┼─► (bóveda) ─► trabajador, cada minuto mira si cambian
                                           └─► Estadisticas.json ──┘                  │
   1. une lo publicado/programado a su pieza (fase hacia delante, enlace/fecha/hora si faltan)
   2. lo publicado sin pieza de los últimos 30 días recibe la suya (ya publicada)
   3. sube cada publicación con sus cifras a metricas_piezas y el resumen de la cuenta a metricas_cuenta
```

- La pestaña **Métricas** (dueño y editor con «ver todas») compara cada pieza con su mediana (por formato, a 7 días) y enseña
  la cuenta por semana o mes. El Estudio solo lee esos JSON: no llama a YouTube, Metricool ni vidIQ.

### 3.5 Traspaso desde la Panel

`herramientas/traspaso_panel.py` lee las fichas de contenido de la bóveda y genera un SQL (`traspaso_generado.sql`, fuera del
repositorio: lleva textos de Moha) que se pega en Supabase. Es repetible: une por `piezas.origen` (la ruta de la ficha) y,
desde la 0.6.0, **solo rellena lo vacío**. No toca lo creado en el Estudio ni lo que está en la papelera.

### 3.6 Copias de seguridad

```
Una vez al día: `respaldo` → baja todas las tablas (también métricas) y las cuentas (id y correo)
→ ~/Library/Application Support/estudio-respaldos/AAAA-MM-DD/<tabla>.json.gz (600) + manifiesto (filas, sha256, versión)
→ copia de las 30 últimas en Drive · se quedan 14 diarias, 8 semanales y 12 mensuales
→ aviso si una tabla baja a menos de la mitad
```

Restaurar todo o una pieza: `OPERACION.md`.

### 3.7 Una sola fuente (0.8)

- Las piezas viven en el Estudio. Claude y las skills que crean o cambian piezas usan la orden `estudio` (`CLI.md`).
- Obsidian puede recibir una **copia de solo lectura** de cada pieza (`04 Proyectos/@mohadietista/Estudio (copia)/AAAA-MM/`),
  apagada mientras convivan las fichas de la Panel.

## 4. Decisiones de diseño

- **Sin compilar ni dependencias en la app** (salvo la biblioteca de Supabase en `app/vendor/`): se publica copiando la carpeta.
- **Todo lo que cambia datos importantes pasa por funciones de la base** (RPC con sus comprobaciones), no por escrituras
  directas: así las reglas viven en un solo sitio y la app no puede saltárselas.
- **El trabajo pesado y las claves, en el Mac**: la app nunca ve la clave secreta ni los vídeos.
- **El código de `main` lo ejecuta el Mac en vivo**: nada que dependa de SQL sin ejecutar entra en `main` (se trabaja en ramas
  y se une después de pasar el SQL).
- **Nada se borra sin red**: papelera, copias diarias, historial de cambios por pieza (`piezas_historial`).
