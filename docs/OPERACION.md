# Operación del Estudio de contenido

El día a día: qué está en marcha, dónde mirar cuando algo falla y cómo recuperarse. Las órdenes se escriben en la Terminal
del Mac de Moha. Lo que cambia datos de verdad (SQL, claves, DNS) lo hace la sesión principal o Moha, nunca a ciegas.

## 1. Qué está en marcha

| Qué | Dónde | Cómo se ve si va bien |
|---|---|---|
| La app | GitHub Pages, rama `main` del repositorio, con dominio propio (archivo `CNAME`) | Abre y enseña la versión en el pie del menú (`vX.Y.Z`). |
| Supabase | Proyecto propio del Estudio (panel de Supabase) | La app entra con el código del correo y carga las piezas. |
| El trabajador del Mac | LaunchAgent `com.mohadietista.estudio-trabajador`, cada 15 s, a través de `~/Applications/Estudio Trabajador.app` (un AppleScript: así macOS le deja leer Drive) | Pestaña **Editor**: «Ordenador encendido · comprobado hace …». |
| La orden `estudio` | `~/.local/bin/estudio` (enlace a `trabajador/estudio`) | `estudio piezas` lista las piezas. |

### 1.1 Publicar una versión de la app

1. Todas las pruebas en verde (`PRUEBAS.md`) y, si hay SQL nuevo, ejecutado en Supabase y `pruebas_rls.sql` sin FALLA.
2. `VERSION`, `CHANGELOG.md`, `VERSION` dentro de `app/app.js` y la caché de `app/sw.js` (`estudio-app-X.Y.Z`) con el mismo número.
3. Unir a `main` y subir. GitHub Pages publica en uno o dos minutos; el service worker trae la versión nueva al recargar.

**Regla de oro:** el Mac ejecuta el código de `main` en vivo. Nada que necesite SQL nuevo entra en `main` antes de ejecutar
ese SQL (se trabaja en una rama y un worktree aparte).

### 1.2 El LaunchAgent

```bash
launchctl print gui/$(id -u)/com.mohadietista.estudio-trabajador | head -20
```

- Pararlo: `launchctl bootout gui/$(id -u)/com.mohadietista.estudio-trabajador`.
- Ponerlo otra vez: `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.mohadietista.estudio-trabajador.plist`.
- Instalación desde cero: `trabajador/LEEME.md` («Antes de instalarlo» e «Instalar»).
- Comprobar sin cambiar nada: `python3 ~/Proyectos/Apps/estudio-contenido/trabajador/estudio_trabajador.py comprobar`
  (clave, conexión y espacios) y `… ver` (estado del editor).

## 2. Registros

| Archivo | Qué lleva |
|---|---|
| `~/Library/Logs/estudio-trabajador.log` | Todo lo que hace el trabajador (una línea por cosa). Rota solo. Los errores repetidos se apuntan como mucho una vez por hora. |
| `~/Library/Logs/estudio-trabajador.salida.log` | Lo que sale por pantalla al lanzarlo el LaunchAgent (errores de Python antes de empezar). |
| `~/Library/Caches/estudio-trabajador/` | Estado de trabajo: cerrojos, marcas de cuándo se hizo cada cosa, caché de espacios, firma de los JSON de métricas, estado de la copia a Obsidian. Se puede borrar: se rehace. |
| En la app, pestaña **Editor** → Actividad | Lo que ha hecho el editor automático, con hora. |
| En Supabase → Logs | Errores de la base, de Auth y del tiempo real. |

Ver lo último: `tail -50 ~/Library/Logs/estudio-trabajador.log`.

## 3. Si algo se cae

### El Mac está apagado o dormido
- La app sigue funcionando entera (es Supabase). Lo que se para: el editor automático, el chat con Claude, las métricas y
  las copias. La pestaña Editor dice «Ordenador sin señal» a los 10 min.
- Al encenderlo, sigue donde lo dejó: la cola, las preguntas a Claude pendientes y la copia del día.

### Supabase no responde
- La app enseña el error al cargar; no hay datos en el navegador que se puedan perder (en modo real no se guarda nada local
  salvo borradores de texto).
- El trabajador apunta el error una vez por hora y vuelve a intentarlo cada 15 s; no hay que hacer nada.
- Mirar el estado en status.supabase.com y en el panel del proyecto (pausas por inactividad o por cuota, ver §8).

### Drive no sincroniza
- Los brutos no llegan a «1 · Brutos ESTUDIO» en el Mac, o se quedan «Subiéndose». El trabajador espera a que un archivo
  termine de subir antes de recogerlo; si Drive está parado, no recoge nada y no rompe nada.
- Las copias en Drive fallan pero las locales se hacen igual.
- Arreglo: abrir Google Drive en el Mac y comprobar que está sincronizando.

### El chat con Claude no contesta
- Mirar el registro (`chat:`). Las causas típicas: el Mac apagado, el token de Claude caducado o el límite de uso.
- En la app, «Reintentar» vuelve a pedirlo.

### La edición automática se queda en «Editando»
- `estudio_trabajador.py ver` dice qué está haciendo y el registro, en qué paso va. Si el proceso murió (por ejemplo, se apagó
  el Mac a media edición), «Quitar de la cola» en la ficha y volver a mandarla.

## 4. Copias de seguridad y restaurar

Se hacen solas una vez al día (`vuelta` lanza `respaldo`): todas las tablas (también métricas) y las cuentas (id y correo), en
`~/Library/Application Support/estudio-respaldos/AAAA-MM-DD/` (archivos `.json.gz` con permisos 600 y `manifiesto.json`),
y las 30 últimas también en Drive («COPIAS DE SEGURIDAD/Estudio de contenido»). Se guardan 14 diarias, 8 semanales y 12
mensuales. Hacer una a mano: `python3 trabajador/estudio_trabajador.py respaldo`.

### 4.1 Devolver UNA pieza (la más habitual)
1. Si está en la papelera (30 días): Ajustes → Papelera → **Recuperar**. No hace falta nada más.
2. Si ya no está: buscar su id (en una copia: `zcat ~/Library/Application\ Support/estudio-respaldos/AAAA-MM-DD/piezas.json.gz | python3 -m json.tool | grep -n "<parte del título>"`).
3. `python3 trabajador/estudio_trabajador.py respaldo restaurar AAAA-MM-DD --pieza <id>`: la devuelve con sus versiones,
   correcciones, chat y edición, **sin pisar** lo que ya exista. Dice cuántas filas ha devuelto.

### 4.2 Restaurarlo TODO (desastre)
1. Si el proyecto de Supabase se perdió: crear uno nuevo con `docs/Cómo crear el Supabase del Estudio.md` (partes 1 a 11 y
   el hook), y apuntar la app y el trabajador a él (`app/config.js`, clave secreta nueva).
2. `python3 trabajador/estudio_trabajador.py respaldo restaurar AAAA-MM-DD` escribe `restaurar.sql` junto a la copia (no lo
   ejecuta).
3. Pegarlo en Supabase → SQL Editor. Carga sin disparadores y sin pisar nada (`on conflict do nothing`), cuentas incluidas.
4. Pasar `supabase/pruebas_rls.sql` y comprobar las cifras con el manifiesto de la copia.
5. Avisar al equipo: cada persona entra otra vez con el código del correo.

Una vez por trimestre conviene probar una restauración completa en un Postgres local.

## 5. Cambiar la clave secreta del trabajador

Si se sospecha que la clave se ha visto, o como mantenimiento:
1. Supabase → Project Settings → API Keys → crear una **clave secreta nueva**.
2. Guardarla en el Mac, en el mismo archivo y con permisos 600 (guía: `docs/Cómo crear la clave del trabajador.md`). Solo Moha
   la escribe; el código solo la lee y nunca la imprime.
3. `python3 trabajador/estudio_trabajador.py comprobar`.
4. Borrar (revocar) la clave antigua en Supabase.
La clave pública de `app/config.js` es pública por diseño (la protege la RLS); no hace falta cambiarla.

## 6. Altas: el hook y la lista cerrada

- El registro está **cerrado**: solo crea cuenta quien tiene una invitación pendiente o está en la tabla `altas_permitidas`.
  Lo impone el hook **Before User Created** (función `hook_antes_de_crear_usuario`), que hay que tener activado en
  Supabase → Authentication → Hooks (paso de la parte 10).
- Invitar a alguien al equipo: en la app, Equipo → Invitar (correo, nombre y rol). La persona entra con su correo, ve «Te han
  invitado» y acepta.
- Dejar que alguien cree **su propio espacio** (p. ej. otro creador): en el SQL Editor,
  `insert into altas_permitidas (email, puede_crear_espacio) values ('<correo>', true) on conflict do nothing;`
- Quitar a alguien: Equipo → quitar. Su cuenta no se borra (sus mensajes se quedan, sin autor, si un día se borra la cuenta).
- Código del correo: caduca a los 600 s; el correo sale por el SMTP propio configurado en Supabase.

## 7. Dominio y DNS

- La app se publica en GitHub Pages; el archivo `CNAME` de la raíz lleva el dominio propio. **No borrarlo**: sin él, la
  dirección vuelve a la de GitHub.
- En el proveedor del dominio: un registro `CNAME` del subdominio a la dirección de GitHub Pages del usuario. En GitHub →
  Settings → Pages: el dominio y «Enforce HTTPS».
- Si se cambia el dominio: añadirlo en Supabase → Authentication → URL Configuration (Site URL y Redirect URLs) y en la
  cabecera CSP de `app/index.html` no hace falta (solo lista Supabase).

## 8. Cuotas de Supabase (plan gratuito)

| Qué | Límite orientativo | Qué lo gasta en el Estudio |
|---|---|---|
| Base de datos | 500 MB | Piezas, chat, historial y métricas: muy poco. |
| Almacenamiento (cubo `previas`) | 1 GB | Vistas previas: una por pieza, se borran a los 7 días. |
| Tráfico de salida | 5 GB/mes | La app (tiempo real filtrado por espacio, sin recargas completas) y el trabajador en reposo (2 peticiones por vuelta). |
| Proyecto inactivo | Se pausa tras días sin uso | Con el trabajador en marcha no pasa. |

Mirarlo en Supabase → Usage. Si un mes se acerca al límite, lo primero es mirar el tiempo real y las previas.

## 9. Tareas periódicas

| Cuándo | Qué | Quién |
|---|---|---|
| Cada 15 s | Latido, cola, chat pendiente, trabajo pendiente | LaunchAgent |
| Cada minuto | ¿Cambiaron los JSON de la Panel? → métricas y lo publicado | Trabajador |
| Cada hora | Previas de más de 7 días, papelera de más de 30 días, previas huérfanas | Trabajador |
| Cada día | Copia de seguridad | Trabajador |
| Cada 5 min (si se enciende) | Copia a Obsidian | Trabajador |
| Domingos | Controles de 7 y 28 días y estadísticas (genera los JSON) | Tarea de los domingos en el Mac |
| Varias veces al día | Lo publicado y programado (genera `Publicaciones.json`) | Rutina de la nube de la Panel |
