# Operación de ConteniOS

El día a día: qué está en marcha, dónde mirar cuando algo falla y cómo recuperarse. Las órdenes se escriben en la Terminal
del Mac de Moha. Lo que cambia datos de verdad (SQL, claves, DNS) lo hace la sesión principal o Moha, nunca a ciegas.

## 1. Qué está en marcha

| Qué | Dónde | Cómo se ve si va bien |
|---|---|---|
| La app | GitHub Pages, rama `main` del repositorio, con dominio propio (archivo `CNAME`) | Abre y enseña la versión en el pie del menú (`vX.Y.Z`). |
| Supabase | Proyecto propio de ConteniOS (panel de Supabase) | La app entra con el código del correo y carga las piezas. |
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

### La carpeta de un vídeo de YouTube (0.22.0)
- «2 · Editados para revisar/<título del vídeo>/»: el editado, «Miniaturas» y «Recursos». La crea el Mac al editar el vídeo o al subir una
  miniatura; también vale una hecha a mano con el título del vídeo.
- Una miniatura de la carpeta no sale en la ficha: el nombre de la carpeta no es el título de ningún vídeo sin publicar (lo dice el
  registro), la ficha ya tiene 4, o Drive aún la está subiendo.
- Qué carpeta es de qué vídeo y qué miniaturas han entrado: `carpetas-videos.json` y `miniaturas-vistas.json`, en la caché del trabajador.

### «5 · Subidos» (0.25.0)
- El Mac mira cada 2 minutos. Qué ha movido y de dónde venía: `subidos-drive.json`, en la caché del trabajador. El registro lo cuenta con `subidos:`.
- Una publicada no se mueve si le falta una red, si se está editando, si no se sabe cuál es su carpeta de la 4 (dos con el mismo título) o si
  su sitio en la 5 ya está ocupado. La carpeta se reconoce por el enlace de la ficha, el título o el día, la hora y tres palabras.
- La cuenta es el **nombre del canal**: el de YouTube y el de Instagram de la misma marca tienen que llamarse igual para ir a la misma carpeta.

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
y las 30 últimas también en Drive («COPIAS DE SEGURIDAD/ConteniOS»). Se guardan 14 diarias, 8 semanales y 12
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

| Qué | Límite orientativo | Qué lo gasta en ConteniOS |
|---|---|---|
| Base de datos | 500 MB | Piezas, chat, historial y métricas: muy poco. |
| Almacenamiento (cubo `previas`) | 1 GB | Vistas previas: una por pieza. Desde la 0.10.1, la final se queda hasta 30 días después de publicarse (ver abajo). |
| Tráfico de salida | 5 GB/mes | La app (tiempo real filtrado por espacio, sin recargas completas) y el trabajador en reposo (2 peticiones por vuelta). |
| Proyecto inactivo | Se pausa tras días sin uso | Con el trabajador en marcha no pasa. |

### Las vistas previas (desde la 0.10.1)

La ficha enseña el vídeo en cualquier fase, así que la **previa final** de cada pieza se guarda mientras no sale y **30 días
después de publicarse**; las previas a medias (corte, montaje, la versión anterior) se siguen borrando a los 7 días. Una por
pieza, como siempre. Lo hace la limpieza de cada hora del editor automático.

**Cuánto ocupa** (estimación, 21-12-2026; hoy se usan 0,01 GB):
- Una previa ligera de reel (540 px, crf 30): unos 7 MB por minuto → un reel de 45-60 s, 5-8 MB.
- De un vídeo largo (360p, crf 33): unos 4 MB por minuto → uno de 12 min, unos 45 MB (el límite por archivo es 50 MB).
- Al ritmo de ahora (unas 2 piezas al día y un largo a la semana): ~60 reels y ~4-5 largos publicados en 30 días, más lo que
  está en marcha → **unos 0,7 GB**. Cerca del gigabyte gratis.
- Por eso hay un **tope**: si la estimación (por la duración de cada previa) pasa de 700 MB, se borran primero las previas
  de lo publicado hace más tiempo. **Lo que aún no ha salido nunca se borra.** Si el tope salta a menudo, la ficha enseña
  entonces el editado de Drive o lo publicado (YouTube), que no ocupan cuota.
- Si un día se quiere más margen: bajar a 15 días (`DIAS_PUBLICADA`) o el tope (`TOPE_PREVIAS`) en el trabajador.

Mirarlo en Supabase → Usage. Si un mes se acerca al límite, lo primero es mirar el tiempo real y las previas.

## 9. Tareas periódicas

| Cuándo | Qué | Quién |
|---|---|---|
| Cada 15 s | Latido, cola, chat pendiente, trabajo pendiente | LaunchAgent |
| Cada minuto | ¿Cambiaron los JSON de la Panel? → métricas y lo publicado | Trabajador |
| Cada hora | Previas a medias de más de 7 días, previas finales de lo publicado hace más de 30 días (y el tope de 700 MB), papelera de más de 30 días, previas huérfanas | Trabajador |
| Cada día | Copia de seguridad | Trabajador |
| Cada 5 min (si se enciende) | Copia a Obsidian | Trabajador |
| Domingos | Controles de 7 y 28 días y estadísticas (genera los JSON) | Tarea de los domingos en el Mac |
| Varias veces al día | Lo publicado y programado (genera `Publicaciones.json`) | Rutina de la nube de la Panel |

## 9b. Archivos locales del Mac (fuera del repositorio, 0.18.0)

| Archivo | Qué es |
|---|---|
| `~/.config/mohadietista/estudio-clave-secreta` | La clave secreta del trabajador (§5) |
| `~/.config/mohadietista/estudio-fijado` | Para qué espacios y qué dueño trabaja el Mac |
| `~/.config/mohadietista/estudio-drive-ruta` | La carpeta «EDITOR DE VIDEOS» de Drive (primera línea). Sin él, la de la única cuenta de Drive del Mac |
| `~/.config/mohadietista/estudio-correo-dueno` | El correo del dueño, solo para `herramientas/traspaso_panel.py` |
| `~/.config/mohadietista/conteniOS-firma.key` | **La clave privada que firma el programa del editor instalable** (600). Guárdala también en un sitio seguro (gestor de contraseñas): sin ella no se publica una versión nueva del programa |

### Publicar una versión nueva del programa del editor (instalable)
`python3 instalador/preparar.py` rehace la lista, la **firma** con esa clave y mete la clave pública y el comprobador en los
instaladores; `python3 pruebas/instalador_prueba.py` lo comprueba. Si la clave no está en el Mac, `preparar.py` lo dice y no
firma (y los instaladores no aceptarían la lista).

## 10. Guion: pasar a claves de firma asimétricas (para el conector)

El servidor OAuth de Supabase (el del conector, `CONECTOR.md`) necesita que los tokens se firmen con claves asimétricas
(ES256 o RS256) en vez del secreto compartido de siempre (HS256). **Se hace un día tranquilo, con la copia del día y sin
prisa** (decidido: después de la semana de prueba de Moha). Afecta solo al proyecto de Supabase de ConteniOS: **Nutri OS es
otro proyecto y no se toca** (comprobar el nombre del proyecto arriba a la izquierda antes de cada paso).

### Qué usa cada cosa hoy (por eso es seguro si se sigue el orden)

| Quién | Qué clave | ¿Le afecta cambiar la firma? |
|---|---|---|
| La app (`app/config.js`) | La clave pública **antigua** `anon` (un JWT firmado con el secreto de siempre) | Sigue valiendo **mientras el secreto antiguo no se revoque**. |
| Las sesiones de quien ha entrado | Tokens de 1 h firmados con el secreto antiguo | Siguen valiendo hasta caducar; al renovarse salen ya con la clave nueva. No se cierra la sesión de nadie. |
| El trabajador (editor automático) | Una clave secreta **nueva** (`sb_secret_…`) | No: las claves nuevas no dependen de la firma. |
| La orden `estudio` | La misma del trabajador | No. |

**Regla de oro:** no pulsar «Revoke» en la clave antigua (legacy) hasta que la app use la clave pública nueva
(`sb_publishable_…`), que es otro paso, otro día (abajo, «Más adelante»).

### Antes (10 min)
1. Copia del día: `python3 trabajador/estudio_trabajador.py respaldo` (y ver que sale «copia hecha»).
2. Comprobar que todo va: la app entra (Moha) y carga piezas; `python3 trabajador/estudio_trabajador.py comprobar` dice que
   la clave y la conexión van; `estudio piezas --desde <hoy>` lista piezas.
3. Apuntar la hora (por si hay que mirar los registros de Supabase).

### El cambio (5 min) · Supabase → proyecto de ConteniOS → Project Settings → **JWT Keys**

> Los nombres de los botones son los de la documentación de Supabase en diciembre de 2026 (*JWT Signing Keys*). Si el panel ha
> cambiado, leer su guía de ese día antes de pulsar nada; la idea es la misma: crear la clave nueva, ponerla en uso y **no revocar** la antigua.
1. Pestaña de las claves de firma (*JWT Signing Keys*): **Migrate JWT secret**. El secreto de siempre pasa a ser la clave
   «Legacy HS256» (en uso) y Supabase crea una clave nueva en espera (*standby*, ECC P-256 = ES256). Aún no cambia nada.
2. **Rotate keys**: la clave ES256 pasa a estar en uso (firma los tokens nuevos) y la «Legacy» queda como «previously used»
   (sigue sirviendo para comprobar los tokens que ya existen y la clave `anon` de la app). **No revocarla.**

### Después (10 min)
1. La app: recargar y entrar; abrir una pieza, mover una fecha y volverla a dejar. En otro navegador o en el móvil, entrar
   con el código del correo (sesión nueva, ya con la clave nueva).
2. El trabajador: `… comprobar` y, en la app, pestaña Editor: «Ordenador encendido · comprobado hace …» al minuto.
3. La orden `estudio`: `estudio piezas --desde <hoy>`.
4. Supabase → Logs (Auth y API): sin errores nuevos de «invalid JWT» desde la hora apuntada.
5. Nutri OS: abrirlo y ver que entra igual (no debería notar nada: es otro proyecto).

### Si algo va mal: volver atrás
- Mientras la clave «Legacy» no esté revocada, se vuelve en un minuto: JWT Keys → en la clave «Legacy HS256», **Move to
  standby** (o el menú de la clave) y **Rotate keys** otra vez, para que vuelva a estar en uso. Los tokens ES256 que ya se
  dieron dejan de valer al caducar (1 h como mucho); la gente vuelve a entrar con el código si hace falta.
- Si la app no carga datos: casi seguro es la clave `anon` (no debería pasar si no se revocó nada). Volver atrás y avisar.
- Si se revocó la «Legacy» por error: la app deja de entrar hasta cambiar `app/config.js` a la clave pública nueva
  (Project Settings → API Keys → *Publishable key*) y publicar. Por eso no se revoca.

### Después, el día del conector (paso 0 de `CONECTOR.md`)
1. Authentication → **OAuth Server**: activar; *Authorization Path* = la ruta de `app/conectar.html` sobre la Site URL;
   *Allow Dynamic OAuth Apps* = sí.
2. SQL: `supabase/parte12_conector.sql` y luego `pruebas_rls.sql` y `pruebas_conector.sql` (sin FALLA). Después, comprobar
   que la app sigue igual (la parte 12 pone un filtro antes de cada petición que solo actúa con tokens de un conector).
3. Edge Functions: desplegar `mcp` sin comprobación de JWT de la pasarela (`npx supabase functions deploy mcp --no-verify-jwt`).

### Más adelante (otro día): la app con la clave pública nueva
1. API Keys → copiar la *Publishable key* (`sb_publishable_…`), ponerla en `app/config.js`, publicar y comprobar que entra.
2. Solo entonces, si se quiere, revocar la clave «Legacy» (las claves antiguas `anon` y `service_role` dejan de valer).
