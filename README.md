# Estudio de contenido

App para producir contenido entre varias personas: espacios de trabajo, personas con rol y permisos, piezas asignadas a una persona o a Claude, revisión con correcciones por minuto y chat por pieza. Es **aparte de la app Panel**, que no se toca (Moha, 20-12-2026: «de momento no toques esta aplicación. Esta déjamela a mí»). Diseño y decisiones: nota de la bóveda `04 Proyectos/Otros/Estudio de contenido/`.

Versión: ver `VERSION` y `CHANGELOG.md`. Publicada en https://mohadietista.github.io/estudio-contenido/ (GitHub Pages, rama `main`) y conectada al Supabase del Estudio. Publica la sesión principal, con el visto bueno de Moha.

## Carpetas

- `app/`: la app (web instalable sin compilar). `index.html`, `app.js` (interfaz), `datos.js` (datos y permisos), `iconos.js`, `estilos.css`, `config.js` (vacío = modo de prueba), `vendor/` (supabase-js e Inter), `demo/muestra.mp4` (vídeo de prueba con contador).
- `supabase/`: el SQL por partes (tablas, permisos RLS, acciones, tiempo real, canales) y `pruebas_rls.sql`.
- `docs/`: «Cómo crear el Supabase del Estudio» (para Moha).
- `pruebas/recorrido-demo.mjs`: prueba del recorrido y de los permisos en el motor demo.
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
| Crear piezas | Sí | No | Ideas |
| Subir bruto | Sí | Sus piezas | Lo que ve |
| Subir editado, Listo para revisar, cerrar correcciones | Sí | Sus piezas | No |
| Corregir y aprobar | **Solo el dueño** | No | No |
| Ver los canales del espacio | Sí | Sí | Sí |
| Crear, cambiar y archivar canales (y su reparto) | **Solo el dueño** | No | No |
| Equipo, roles, permisos, reparto, carpetas | Sí | No | No |

Los interruptores son por persona (Equipo); el rol pone los valores por defecto. El motor demo (`app/datos.js`) y el SQL (`supabase/parte2_permisos.sql`, `parte3_acciones.sql`) aplican las mismas reglas.

## Canales y cuentas (0.2.0)

Cada espacio tiene sus canales (YouTube, Instagram, TikTok u otra), con nombre, cuenta, color, estilo de edición (texto libre de momento) y su propio reparto de la semana. Si el espacio tiene canales, cada pieza nueva va a uno (obligatorio). Tablero, calendario, «Te toca» y «Mis piezas» se filtran por canal (Todos por defecto, se recuerda por espacio) y cada tarjeta enseña su canal. «Rellenar con el reparto» rellena todos los canales o solo el filtrado. Archivar un canal no borra sus piezas. Preparado sin usar aún: `piezas.pieza_madre`, para la versión de una pieza en otro canal (el Short de un reel).

## Pasar a Supabase

Seguir `docs/Cómo crear el Supabase del Estudio.md` y poner la dirección y la clave **anon public** en `app/config.js`. Nunca la clave `service_role`.
