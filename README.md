# Estudio de contenido

App para producir contenido entre varias personas (espacios, roles, piezas asignadas, revisión con correcciones por minuto, chat por pieza). Aparte de la app Panel, que no se toca.

- `app/`: la app (web sin compilar, módulos JS). Motor **demo** por defecto (localStorage, usuarios de prueba Moha / Ayman / Sara). Motor **supabase** listo en `app/datos.js` cuando `app/config.js` tenga dirección y clave pública.
- `referencia-panel/`: copia de la Panel 3.7.1, solo de consulta.
- Probar: `cd app && python3 -m http.server 8820 --bind 127.0.0.1` y abrir http://127.0.0.1:8820 (o `estudio-demo` en `.claude/launch.json` de la bóveda).

Pendiente (0.1.0 sin cerrar): `supabase/*.sql` con RLS, guía «Cómo crear el Supabase del Estudio», CHANGELOG y la prueba del recorrido completo en el navegador.
