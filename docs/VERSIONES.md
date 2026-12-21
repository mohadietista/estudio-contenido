# Versiones del Estudio de contenido

Resumen de cada versión. El detalle está en `CHANGELOG.md`. Todas son de diciembre de 2026.

| Versión | Fecha | Fase | En una frase |
|---|---|---|---|
| 0.1.0 | 20-12 | Fase 1 | Ayman en el espacio de Moha: espacios, roles y permisos, piezas asignadas a una persona o a Claude, revisión con correcciones por minuto y chat por pieza. Modo de prueba y Supabase. |
| 0.2.0 | 20-12 | Fase 1.1 | Canales y cuentas en cada espacio (dos YouTube, Instagram…), con su estilo y su reparto por días. |
| 0.2.1 | 20-12 | | Entrar con un código por correo, sin contraseña. |
| 0.3.0 | 20-12 | Fase 1.2 | Traspaso de las fichas de la app Panel al Estudio (SQL repetible). |
| 0.4.0 | 20-12 | Fase 2a/2b | El editor del Mac en el Estudio: latido, qué hace, cola, pasos y vistas previas; «Mandar a editar» con estilo. |
| 0.4.1 | 21-12 | | Indicaciones al lado del botón de mandar a editar. |
| 0.4.2 | 21-12 | | Las piezas con bruto salen en «Te toca». |
| 0.5.0 | 21-12 | Fase 2c | Chat con Claude (general y por pieza), que puede actuar con comprobaciones. |
| 0.5.1 | 21-12 | | Diseño: calendario, fichas y barra lateral. |
| 0.5.2 | 21-12 | | Usabilidad: sin nombres internos, «Nueva pieza» más simple, calendario del móvil. |
| 0.5.3 | 21-12 | | 18 arreglos de la primera revisión en el navegador (Editor sin «ver todas», móvil, tablero, textos, «Deshacer»). |
| 0.5.4 | 21-12 | | Segunda revisión: mover con su fecha, publicada antes de su día, móvil, tablero y semana. |
| 0.5.5 | 21-12 | | Última ronda antes de publicar: botones escondidos de verdad, tablero sin cortes, correcciones cerradas al aprobar. |
| 0.6.0 | 21-12 | Seguridad | Registro cerrado, invitaciones que se aceptan, guardián de las piezas, papelera e historial, Claude restringido, copias de seguridad diarias con restaurar, menos tráfico. |
| 0.7.0 | 21-12 | Fase 2d | Métricas y lo publicado: lo publicado se une a su pieza y la pestaña Métricas compara cada pieza con su mediana. |
| 0.8.0 | 21-12 | Fase 2e | Una sola fuente: la orden `estudio` para Claude y las skills, y la copia de solo lectura en Obsidian (apagada). |
| 0.8.1 | 21-12 | | Lo publicado sin pieza recibe la suya; las skills de contenido escriben en el Estudio; documentación completa en `docs/`. |

## Cómo se numera

- **0.x.0**: una fase o una parte grande (suele traer SQL nuevo o cambios del trabajador).
- **0.x.y**: arreglos y mejoras sin cambio de modelo.
- La versión va en cuatro sitios a la vez: `VERSION`, `CHANGELOG.md`, `VERSION` en `app/app.js` y la caché de `app/sw.js`.

## Partes del SQL por versión

| Parte | Desde | Qué trae |
|---|---|---|
| 1-4 | 0.1.0 | Tablas, permisos (RLS), acciones y tiempo real |
| 5 | 0.2.0 | Canales y reparto |
| 6 | 0.3.0 | Traspaso de la Panel |
| 7-8 | 0.4.0 | Editor del Mac, vistas previas y mandar a editar |
| 9 | 0.5.0 | Chat con Claude |
| 10 | 0.6.0 | Seguridad y datos recuperables |
| 11 | 0.7.0 | Métricas |
