# La marca de ConteniOS

Desde la 0.13.0 la app se llama **ConteniOS** (antes «Estudio de contenido»). Moha eligió el logotipo y los colores **MZ1 · Noche y lima**, los del canal Moha Zouri.

## Qué cambia y qué no

- **Cambia** el nombre en todo lo que se ve: título, pantalla de inicio, iconos, barra lateral, entrar, Ajustes, textos, el conector (sus instrucciones, el nombre del servidor MCP y su `initialize`), el correo del código, la guía en PDF y estos documentos.
- **No cambia** lo interno: la dirección `estudio.mohadietista.com` (Moha: «Déjala como está»), el repositorio, las carpetas, las tablas, las carpetas de Drive, el LaunchAgent y la orden `estudio`. Los textos de error que salen de la base todavía dicen «el Estudio»: la app y el conector los cambian a ConteniOS al enseñarlos, hasta que se cambien en una parte de SQL.

## Archivos

| Archivo | Qué es |
|---|---|
| `app/icon.svg`, `app/icon-512.png`, `app/icon-192.png` | El icono: fondo negro `#0A0A0A` (desde la 0.22.2; antes, noche violeta), la C en lavanda clara y el play en lima. 192 y 512 sirven también como «maskable». |
| `app/apple-touch-icon.png` (180), `app/favicon-32.png` | El icono del iPhone y el de la pestaña (además de `icon.svg`). |
| `app/marca/logotipo-claro.svg`, `logotipo-oscuro.svg` | El logotipo con «OS» en su caja: en la barra lateral, al entrar y en la portada de la guía. |
| `app/marca/simbolo-claro.svg`, `simbolo-oscuro.svg` | Solo el símbolo, de una tinta. |

Origen: `_material-estudio/conteniOS-logo/mohazouri/MZ1 - Noche y lima/`, fuera del repositorio.

## Colores

| Nombre | Color | Dónde |
|---|---|---|
| Noche violeta | `#130E1F` | Tinta en claro; fondo en oscuro; botón principal y pestaña activa en claro |
| Resplandor | `#2A1D45` | Botón al pasar por encima en claro; avisos en oscuro |
| Lavanda clara | `#EFEBF7` | Texto en oscuro; fondos suaves en claro |
| Lima | `#C8F031` | Solo el play del icono, la caja «OS» y, en oscuro, el botón principal y la pestaña activa (con texto noche). **Nunca de fondo grande.** |
| Lavanda | `#A895DB` | Detalles y etiquetas; los enlaces en oscuro |
| Violeta de enlace | `#5A3FA6` | Enlaces y detalles en claro (el lavanda no llega a AA sobre blanco: 2,6:1) |

Los colores de las fases, de YouTube y de Instagram, y el verde, el rojo y el naranja de los avisos son de significado: se quedan, solo un poco más oscuros donde no llegaban a AA. Las iniciales de las personas van en blanco sobre colores más oscuros que antes, para pasar AA.

## Contraste

Lo comprueba `pruebas/marca_contraste_prueba.mjs`: pinta todas las pantallas con los tres roles, en claro y en oscuro, a 1440 y a 390 px, y mide cada texto sobre su fondo de verdad (4,5:1; 3:1 el texto grande). Los pares principales:

| | Claro | Oscuro |
|---|---|---|
| Texto sobre el fondo | 18,0:1 | 16,1:1 |
| Texto secundario | 6,7:1 | 8,1:1 |
| Texto tenue | 5,4:1 | 5,6:1 |
| Enlace | 7,4:1 | 7,2:1 |
| Botón principal | 18,9:1 (blanco sobre noche) | 14,4:1 (noche sobre lima) |
| Pestaña activa | 14,8:1 (noche) | 11,2:1 (lima) |
