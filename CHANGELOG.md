# Cambios

## 0.1.0 · 20-12-2026 · Fase 1: Ayman en el espacio de Moha

Primera versión, en modo de prueba local (sin publicar; sin proyecto de Supabase todavía).

- **App nueva en `app/`**, aparte de la app Panel (copia de consulta en `referencia-panel/`). Web sin compilar con módulos JS, `supabase-js` 2.45.4 y la fuente Inter dentro del repositorio, CSP estricta, sin emojis (iconos SVG de la Panel).
- **Capa de datos con dos motores y el mismo contrato** (`app/datos.js`): demo (en el navegador, con Moha dueño, Ayman editor y Sara colaboradora, datos inventados) y Supabase.
- **Espacios, miembros y roles** (dueño, editor, colaborador), invitar por correo, cambiar rol y quitar acceso.
- **Permisos por miembro** (decisión de Moha del 20-12): `ver_todas_las_piezas`, `editar_calendario` y `asignar_piezas`, con valores por rol (editor: ver todo y mover el calendario; colaborador: nada) que el dueño cambia en Equipo. Aprobar y pedir correcciones es solo del dueño.
- **Piezas**: formato, nueve fases, fecha y hora, redes, idea, guion (gancho, desarrollo, CTA), indicaciones, a quién se asigna (persona o Claude, que editará desde la fase 2), bruto y editado por enlace de Drive, versiones, correcciones con el minuto y chat de la pieza.
- **Vistas**: «Te toca» o «Mis piezas» según el rol, tablero por fases, calendario por semana y por mes con quién edita cada pieza (se arrastran de día con «editar calendario»), ficha estilo Notion con vista previa, «Corregir aquí», Mandar correcciones, Aprobar, Listo para revisar y correcciones que se marcan como hechas.
- **Reparto de la semana** como plantilla (L, X y V edita Ayman; el resto, Claude) y botón «Rellenar con el reparto».
- **SQL por partes con seguridad por fila** (`supabase/`), funciones para cada acción con sus comprobaciones, tiempo real, y `pruebas_rls.sql` que lo comprueba sin dejar nada guardado.
- **Pruebas**: `node pruebas/recorrido-demo.mjs` (recorrido completo y permisos del motor demo).
- Guía para Moha: `docs/Cómo crear el Supabase del Estudio.md`.
