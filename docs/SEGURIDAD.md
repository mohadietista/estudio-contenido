# Seguridad de ConteniOS

Cómo está protegido ConteniOS: quién puede qué, cómo se entra, qué hace (y qué nunca hace) Claude, y cómo se recuperan los
datos. Las reglas exactas de la base están en `DATOS.md`. Este repositorio es **público**: aquí no hay claves, correos ni
fallos abiertos; las auditorías de seguridad se guardan fuera.

## 1. Principios

- **La base decide, no la app.** Todas las reglas viven en Supabase (RLS y funciones con sus comprobaciones). La app solo
  enseña lo que la base le deja ver y llama a funciones que comprueban otra vez quién eres. Una app modificada no puede
  saltárselas.
- **La clave secreta, solo en el Mac.** La app usa la clave pública (segura por diseño gracias a la RLS). La clave secreta la
  usa únicamente el trabajador, desde un archivo con permisos 600 que el código lee y nunca escribe ni imprime.
- **Nada se pierde sin red**: papelera de 30 días, historial de cada cambio de una pieza y copias diarias (local y Drive).
- **Datos separados**: ConteniOS es un proyecto de Supabase aparte; aquí no entra ningún dato de clientes de nutrición.

## 2. Quién puede qué

| | Dueño | Editor (por defecto) | Colaborador (por defecto) |
|---|---|---|---|
| Ver piezas | Todas | Todas, si tiene «Ver todas las piezas y las métricas» | Las que crea (y el calendario en lectura) |
| Crear piezas | Sí | No | Ideas |
| Mover fechas y horas | Sí | Sí («Editar el calendario») | No |
| Asignar quién edita | Sí | No («Asignar piezas») | No |
| Subir editado y mandar a revisar, cerrar correcciones | Sí | Sus piezas | No |
| Corregir y aprobar | **Solo el dueño** | No | No |
| Mandar al editor automático, chat con Claude | **Solo el dueño** | No | No |
| Equipo, roles, permisos, canales, reparto, papelera | **Solo el dueño** | No | No |
| Métricas | Sí | Con «ver todas» | No |

- Los permisos son interruptores por persona y espacio; el dueño los cambia en Equipo.
- Un espacio siempre tiene al menos un dueño.
- Lo que no es suyo, el editor sin «ver todas» no lo abre ni ve su título en el Editor (salvo lo que ya ve en el calendario).

## 3. Entrar y unirse

- **Sin contraseñas**: se entra con un código de un solo uso que llega por correo (caduca a los 10 min) desde el SMTP propio.
- **Registro cerrado**: el hook *Before User Created* solo deja crear cuenta a quien tiene una invitación pendiente o está en
  la lista `altas_permitidas`. Crear un espacio nuevo, solo para quien ya es dueño de uno o está en esa lista con permiso.
- **Unirse aceptando**: invitar no mete a nadie solo. La persona entra, ve «Te han invitado» y acepta o rechaza.
- **El Mac trabaja solo para espacios fijados**: el archivo local `estudio-fijado` dice para qué espacios y qué dueño trabaja
  el trabajador; nadie puede ponerlo a trabajar para otro espacio desde la app.

### Estilos: quién los crea y quién decide (parte 22, 0.16.0)

- **El dueño** gestiona los estilos de su espacio: crear, mejorar, aprobar un borrador, aceptar o descartar una propuesta,
  cambiar el nombre, editar, archivar, recuperar y duplicar.
- **Un editor con el interruptor «Crear y mejorar estilos»** (`crear_estilos`, apagado por defecto; lo enciende el dueño en
  Equipo) solo puede **pedir** un estilo nuevo o una mejora con vídeos, en ese espacio. Lo que pide queda en **borrador** (crear)
  o como **propuesta** (mejorar): no se puede elegir en las piezas ni cambia el estilo hasta que el dueño lo aprueba o la acepta.
  Ve solo sus peticiones. Lo comprueba `pedir_estilo` (security definer) y la RLS de `estilos_peticiones`.
- **Un colaborador**, nunca (aunque tuviera el interruptor).
- **Los borradores** los ven solo el dueño y el editor que los pidió, mientras tenga el interruptor (RLS de `estilos`, con
  `_lo_pedi_yo`); a los demás, ni con el enlace (la app los devuelve a la galería).
- **Mientras haya una propuesta de mejora sin decidir**, nadie pide otra de ese estilo (`pedir_estilo`).
- **Referencias**: el editor solo pone enlaces (YouTube, Instagram, TikTok o Google Drive compartido); la carpeta de
  referencias es del Drive del dueño y no la puede usar.
- El dueño se entera: aviso «Estilos por revisar» en Te toca, en Estilos y en Ajustes, con quién lo pidió.
- Pruebas: `pruebas_rls.sql` («22: …», los tres roles con el interruptor encendido y apagado, y por el conector).

## 4. Claude en ConteniOS

Claude interviene de dos formas, las dos en el Mac de Moha y con límites:

**El chat (pestaña Claude y chat de cada pieza)**
- Solo el dueño le escribe. Corre con `claude -p` en **modo restringido**: puede leer y escribir solo en una carpeta temporal
  de esa pregunta; **sin terminal, sin web**; no puede leer las carpetas de clientes, ni la configuración (`~/.config`), ni
  archivos `.env`; no escribe en la bóveda.
- Lo que escriben otras personas le llega marcado como ajeno y entre delimitadores (no son órdenes para él).
- No toca la base: devuelve una lista de acciones y el trabajador las **comprueba** una a una (`aplicar_acciones`): solo lo
  que el dueño podría hacer en la app y solo en su espacio. Aprobar, solo si el dueño lo pide con esas palabras.
- Lo que hace queda en el chat («✓» hecho, «✗» y por qué no) y en el historial de la pieza.

**El editor automático y la orden `estudio`**
- Edita vídeos que el dueño le manda, en una carpeta de trabajo por pieza dentro de la carpeta de ConteniOS; los nombres de
  archivo se limpian antes de usarse.
- La orden `estudio` (para Claude y las skills) pasa por las mismas comprobaciones que el chat y **nunca borra**: como mucho,
  a la papelera.

**Lo que nunca hace**: publicar en redes, escribir o mandar mensajes a nadie, cambiar permisos o el equipo, borrar de verdad,
aprobar sin que el dueño lo pida, leer datos de clientes ni enseñar claves.

## 5. Protecciones de la app

- Cabecera CSP estricta: solo carga código propio y solo habla con el Supabase de ConteniOS.
- No se deja pintar dentro de otra página (evita que la incrusten para engañar clics).
- Todo texto de personas se escapa antes de pintarlo.
- Al salir, se borra lo guardado en el navegador de ConteniOS.
- Tiempo real filtrado por espacio: cada persona solo recibe avisos de su espacio.

## 6. Protecciones de los datos

- **Guardián de las piezas**: aunque la RLS deje escribir en la tabla, un disparador impide cambiar a mano lo que solo ponen
  los botones o el trabajador (versión, editado, estado de la edición, cola, bruto recogido, papelera, origen).
- **Historial**: cada cambio de una pieza (quién, cómo y qué cambió) queda en `piezas_historial`, que solo ve el dueño.
- **Papelera**: borrar es mandar a la papelera (30 días); solo el dueño la ve y recupera.
- **Tamaños máximos** en textos y datos grandes, para que nada llene la base.
- **Funciones**: ninguna se puede llamar sin sesión; las internas no se pueden llamar desde la app.
- **Copias** diarias con huella (sha256) y aviso si una tabla baja a la mitad (`OPERACION.md`).
- **Instrucciones para la IA (parte 16)**: las del espacio las leen sus miembros (no son secretas: dicen cómo se trabaja ahí) y las escribe solo el dueño; las de cada persona solo las ve ella. **Ningún conector las puede cambiar**: una IA no reescribe las instrucciones que la guían. Las generales del conector están en el código y no llevan datos de nadie.
- **Estilos de edición (parte 14, decidido en la revisión de la 0.11.0)**: la tabla `estilos` la puede **leer cualquier miembro**
  del espacio, también el colaborador. Es a propósito: un estilo dice cómo se edita (ritmo, subtítulos, reglas aprendidas), no
  tiene datos de clientes ni nada sensible, y quien trabaja en una pieza tiene que poder entender con qué estilo se edita. Que el
  colaborador (y el editor sin «ver todas») no tenga la pestaña «Estilos» es una decisión de la interfaz, no de seguridad: desde
  sus piezas abre, solo para leer, el estilo que usan. Nadie los escribe desde la app ni desde el conector; solo el editor
  automático, desde los archivos. El estilo por defecto de un canal lo cambia solo el dueño (`estilo_por_defecto`), y el
  conector no.

## 6b. El editor automático instalable (parte 17)

- El programa que cada persona instala **nunca tiene la clave maestra**: tiene un **token de su ordenador**, que sale una vez al canjear un código de un solo uso de la app (10 minutos) y se guarda en el llavero del sistema. En la base solo queda su huella.
- El token **no es una sesión**: no sirve para la API ni para la app; solo para las funciones del editor, que solo ejecuta la función `editor` (con la clave de servicio, que no sale de Supabase). Cada función comprueba el token y que la pieza está encargada a **su** editor (o, para recoger un bruto, que es de un espacio del que es dueño). Nada de borrar, del chat ni del equipo.
- Se quita desde la app («Quitar este ordenador») y deja de valer al momento. Si la persona sale de un espacio, su editor deja de verlo. Si no le queda ningún ordenador, su editor sale «sin ordenador» y no se le encarga nada (salvo el editor de siempre del dueño, que va con su clave).
- **Solo el dueño o un editor** tienen editor automático: un colaborador no pide código, no canjea uno, no sale para elegir ni se le encarga nada (su token leería guiones y notas). Lo comprueban el código, el canje, cada pieza, su cola y `asignar_editor`; y si alguien pasa a colaborador, lo encargado a su editor vuelve a «sin asignar».
- **Límites**: como mucho 3 códigos vivos por persona (con un cerrojo por persona, para que dos peticiones a la vez no lo salten); y con 5 códigos que no valen en 15 minutos desde una misma IP (o 200 entre todas), no se canjea nada hasta que pasen. De la IP solo se guarda su huella, un día. Un código son 10 caracteres de 32 (unos 10^15 posibles) y vale 10 minutos.
- Mientras una pieza se edita, su bruto no se cambia.
- Por qué no un JWT de la persona: haría falta guardar en la función el secreto del proyecto (vale para cualquier rol) y el JWT dejaría hacer todo lo que la persona puede en la app.

## 7. Qué hacer si…

- **Se ha visto la clave secreta**: cambiarla (`OPERACION.md` §5) y revocar la antigua.
- **Alguien no debería estar en el equipo**: Equipo → quitar; y, si hace falta, borrar su cuenta en Supabase → Authentication.
- **Algo se borró**: Ajustes → Papelera; si ya no está, restaurar la pieza desde la copia (`OPERACION.md` §4).
- **Se detecta un fallo de seguridad**: se apunta fuera del repositorio (es público), se arregla en una rama, se prueba
  (`pruebas_rls.sql` y las pruebas de la app) y se publica.
