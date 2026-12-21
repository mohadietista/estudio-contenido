# ConteniOS

(Antes «Estudio de contenido». Desde la 0.13.0 tiene nombre y marca propios: `docs/MARCA.md`. La dirección, el repositorio y los nombres internos siguen siendo «estudio».)

App para producir contenido entre varias personas: espacios de trabajo, personas con rol y permisos, piezas asignadas a una persona o a Claude, revisión con correcciones por minuto y chat por pieza. Es **aparte de la app Panel**, que no se toca (Moha, 20-12-2026: «de momento no toques esta aplicación. Esta déjamela a mí»). Diseño y decisiones: nota de la bóveda `04 Proyectos/Otros/Estudio de contenido/`.

Versión: ver `VERSION` y `CHANGELOG.md`. Publicada en https://estudio.mohadietista.com (GitHub Pages, rama `main`, dominio en `CNAME`) y conectada al Supabase de ConteniOS. Publica la sesión principal, con el visto bueno de Moha.

## Documentación

| Documento | Para qué |
|---|---|
| [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) | De qué se compone (app, Supabase, trabajador del Mac, Drive, rutinas) y por dónde pasa cada cosa: edición, chat, métricas, traspaso, copias. |
| [docs/MARCA.md](docs/MARCA.md) | El nombre, el logotipo, los iconos y los colores (MZ1 · Noche y lima), y su contraste. |
| [docs/DATOS.md](docs/DATOS.md) | Cada tabla y campo, los roles y permisos, y quién puede leer o escribir qué (RLS), en palabras sencillas. |
| [docs/OPERACION.md](docs/OPERACION.md) | El día a día: LaunchAgent, registros, qué hacer si se cae el Mac, Supabase o Drive, restaurar copias, cambiar la clave, altas, dominio y cuotas. |
| [docs/SEGURIDAD.md](docs/SEGURIDAD.md) | El modelo de seguridad: roles, invitaciones, Claude restringido y lo que nunca hace, protecciones de la app y de los datos. |
| [docs/PRUEBAS.md](docs/PRUEBAS.md) | Todas las pruebas, cómo pasarlas y el revisor en el navegador; lista para antes de publicar. |
| [docs/CLI.md](docs/CLI.md) | La orden `estudio` (crear y cambiar piezas desde Claude y las skills), con ejemplos. |
| [docs/VERSIONES.md](docs/VERSIONES.md) | Resumen de cada versión (el detalle, en `CHANGELOG.md`). |
| [docs/Cómo crear el Supabase del Estudio.md](docs/Cómo%20crear%20el%20Supabase%20del%20Estudio.md) | Montar Supabase desde cero (partes 1 a 11, hook, ajustes). |
| [docs/Cómo crear la clave del trabajador.md](docs/Cómo%20crear%20la%20clave%20del%20trabajador.md) | La clave secreta del trabajador del Mac. |
| [trabajador/LEEME.md](trabajador/LEEME.md) | El trabajador del Mac en detalle: órdenes, chat, copias, métricas, copia a Obsidian, instalar. |

## Carpetas

- `app/`: la app (web instalable sin compilar). `index.html`, `app.js` (interfaz), `datos.js` (datos y permisos, modo de prueba y Supabase), `iconos.js`, `estilos.css`, `tema.js`, `sw.js`, `config.js` (vacío = modo de prueba) y `vendor/` (la biblioteca de Supabase).
- `supabase/`: el SQL por partes (1 a 11) y `pruebas_rls.sql`.
- `trabajador/`: el trabajador del Mac (`estudio_trabajador.py`), la orden `estudio` (`estudio_cli.py` y su atajo `estudio`), el puente para la edición (`directo_estudio.py`), su LaunchAgent preparado y `LEEME.md`.
- `herramientas/traspaso_panel.py`: genera el SQL del traspaso de la app Panel (ver abajo).
- `pruebas/`: pruebas de la app (sin navegador) y del trabajador y la orden `estudio` (sin red). Ver `docs/PRUEBAS.md`.
- `docs/`: la documentación de arriba y `correos/` (plantillas de los correos de Supabase).
- `referencia-panel/`: copia de la app Panel 3.7.1, **solo de consulta** (diseño y piezas que se reaprovechan).

## Probar en el Mac (modo de prueba)

```bash
cd ~/Proyectos/Apps/estudio-contenido/app && python3 -m http.server 8820 --bind 127.0.0.1
```

Abrir http://127.0.0.1:8820 y elegir usuario: **Moha** (dueño), **Ayman** (editor) o **Sara** (colaboradora, persona de prueba). Todo se guarda en ese navegador; en Ajustes, «Reiniciar datos de prueba». Con dos ventanas (Moha y Ayman) los cambios de una aparecen en la otra. En la bóveda, la configuración `estudio-demo` de `.claude/launch.json` hace lo mismo.

Prueba automática del motor demo: `node pruebas/recorrido-demo.mjs`.

## Permisos

| | Dueño | Editor (por defecto) | Colaborador (por defecto) |
|---|---|---|---|
| Ver piezas | Todas | Todas (`ver_todas_las_piezas`) | Las suyas (ideas que crea); el calendario entero en lectura |
| Mover fechas y horas | Sí | Sí (`editar_calendario`) | No |
| Asignar quién edita | Sí | No (`asignar_piezas`) | No |
| Pedir estilos nuevos y mejoras | Sí | Si se lo enciende el dueño (`crear_estilos`); queda en borrador o propuesta | No |
| Crear piezas | Sí | No | Ideas |
| Subir bruto | Sí | Sus piezas | Lo que ve |
| Subir editado, Listo para revisar, cerrar correcciones | Sí | Sus piezas | No |
| Corregir y aprobar | **Solo el dueño** | No | No |
| Ver los canales del espacio | Sí | Sí | Sí |
| Crear, cambiar y archivar canales (y su reparto) | **Solo el dueño** | No | No |
| Equipo, roles, permisos, reparto, carpetas | Sí | No | No |
| Papelera (recuperar lo borrado, 30 días) | **Solo el dueño** | No | No |
| Métricas (la cuenta y los resultados de cada pieza) | Sí | Con `ver_todas_las_piezas` | No |

Los interruptores son por persona (Equipo); el rol pone los valores por defecto. El motor demo (`app/datos.js`) y el SQL (`supabase/parte2_permisos.sql`, `parte3_acciones.sql`) aplican las mismas reglas.

## Canales y cuentas (0.2.0)

Cada espacio tiene sus canales (YouTube, Instagram, TikTok u otra), con nombre, cuenta, color, estilo de edición (texto libre de momento) y su propio reparto de la semana. Si el espacio tiene canales, cada pieza nueva va a uno (obligatorio). Tablero, calendario, «Te toca» y «Mis piezas» se filtran por canal (Todos por defecto, se recuerda por espacio) y cada tarjeta enseña su canal. «Rellenar con el reparto» rellena todos los canales o solo el filtrado. Archivar un canal no borra sus piezas. Preparado sin usar aún: `piezas.pieza_madre`, para la versión de una pieza en otro canal (el Short de un reel).

## Traspaso de la app Panel (0.3.0)

```bash
cd ~/Proyectos/Apps/estudio-contenido && python3 herramientas/traspaso_panel.py
```

Genera `supabase/traspaso_generado.sql` (en `.gitignore`: lleva títulos y textos de Moha; nunca se sube). Se pega en Supabase → SQL Editor (rol postgres) **después** de `parte6_traspaso.sql`. Se puede repetir cuantas veces haga falta: la clave es `piezas.origen` (ruta de la ficha).

Qué fichas: `tipo: contenido` de `04 Proyectos` y `01 Entrada`, sin plantillas, las que enseña la Panel (`redDeNota`) más la del canal Moha Zouri. No pasan los artículos ni los mensajes de WhatsApp (la Panel tampoco los enseña), los derivados que se quedaron en `Publicados/` sin publicar (igual que en la Panel) ni lo **aparcado** (ConteniOS no tiene esa fase).

| Panel | ConteniOS |
|---|---|
| idea, validacion, investigacion, borrador, por_revisar (o sin fase) | idea |
| guion · por_grabar | guion · por_grabar |
| por_editar, indicaciones | grabado |
| montaje | editando |
| para_revisar | para_revisar |
| programar | listo |
| programado | programado |
| publicado, analizado | publicado |
| aparcado | no se pasa |

- **Canal**: `canal: mohazouri` → «Moha Zouri» YouTube; plataforma YouTube (largos, y también los Shorts y clips publicados en YouTube) → «@mohadietista» YouTube; Instagram (reels, clips y carruseles) → «@mohadietista» Instagram.
- **Formato**: reel/vertical → reel; largo; carrusel; clip y short → clip. **Redes**: según la plataforma y las casillas `instagram`, `youtube_shorts` y `tiktok` de la ficha.
- **Título**: `titulo_publicado` o el nombre de la ficha sin «Reel - », «Short - », «Clip - », «Carrusel - » ni la fecha delante.
- **Fecha y hora**: `fecha_publicacion`/`hora_publicacion` si ya salió; si no, `fecha_objetivo`/`hora_objetivo`.
- **Textos**: idea = «**Idea:**»; de la sección «🎬 Guion», el gancho (### Gancho o **Gancho:**), la llamada a la acción (### CTA, **CTA:** o **Cierre:**) y el resto como desarrollo; indicaciones = «### Indicaciones para el editor» (y el `estilo` de la ficha delante).
- **Enlaces**: bruto solo si es `https://` (las rutas del Mac no); `editado_url`; publicado = `url`, `url_youtube` o `url_instagram`.
- **Quién edita**: Ayman donde la ficha dice que lo edita él, si ya es miembro (si no, sin asignar; al repetir el traspaso después de que entre, se le asigna); si no, Claude en reels y largos, y sin asignar en clips y carruseles.
- **Al repetir** (desde la 0.6.0): solo se rellena lo que en ConteniOS está vacío; nada escrito allí se pisa. La fase solo avanza si la Panel dice que ya está programada o publicada. Lo que está en la papelera y las piezas creadas en ConteniOS (sin origen) no se tocan.

## Pasar a Supabase

Seguir `docs/Cómo crear el Supabase del Estudio.md` y poner la dirección y la clave **anon public** en `app/config.js`. Nunca la clave `service_role`.
