# Cómo crear el Supabase de ConteniOS

Para Moha. Son unos 15 minutos. Es un proyecto **nuevo y aparte** del de Nutri OS: aquí no entra ningún dato de clientes.

## 1. Crear el proyecto

1. Entra en [supabase.com](https://supabase.com) con tu cuenta → **New project**.
2. Nombre: `estudio-contenido`. Región: **Central EU (Frankfurt)** (datos en Europa).
3. Contraseña de la base de datos: genera una y guárdala en tu gestor de contraseñas (no la pegues en ningún chat ni nota).
4. Plan gratuito. **Create new project** y espera a que termine (1-2 minutos).

## 2. Pegar el SQL

En el proyecto: **SQL Editor → New query**. Pega y ejecuta (**Run**), uno detrás de otro, los archivos de la carpeta `supabase/` del repositorio:

1. `parte1_tablas.sql`
2. `parte2_permisos.sql`
3. `parte3_acciones.sql`
4. `parte4_tiempo_real.sql`
5. `parte5_canales.sql` (canales y cuentas de cada espacio, desde la 0.2.0)
6. `parte6_traspaso.sql` (para el traspaso de la app Panel, desde la 0.3.0). Después, si se quiere traer lo de la Panel, el `traspaso_generado.sql` que crea `herramientas/traspaso_panel.py`.
7. `parte7_editor.sql` (editor del Mac y vistas previas, desde la 0.4.0)
8. `parte8_editar.sql` (mandar a editar desde ConteniOS, desde la 0.4.0)
9. `parte9_chat_claude.sql` (chat con Claude, desde la 0.5.0)
10. `parte10_seguridad.sql` (seguridad y datos recuperables, desde la 0.6.0). Después:
    - en **Authentication → Hooks**, añadir el hook **Before User Created** de tipo *Postgres*, esquema `public`, función
      `hook_antes_de_crear_usuario`, y activarlo (cierra el registro: solo entra quien tiene una invitación o está en la lista);
    - en el editor de SQL, el correo del dueño en la lista cerrada (para que pueda volver a darse de alta y crear espacios):
      `insert into altas_permitidas (email, puede_crear_espacio) values ('<correo del dueño>', true) on conflict do nothing;`
    - en **Authentication → Sign In / Providers → Email**, la caducidad del código (*Email OTP Expiration*) a **600** segundos,
      y comprobar que el correo sale por el SMTP propio (*Authentication → Emails → SMTP Settings*).
11. `parte11_metricas.sql` (métricas y lo publicado, desde la 0.7.0). Sin pasos aparte: las tablas las llena el trabajador
    del Mac con lo que ya genera la Panel. Si el Mac trabaja para más de un espacio, añadir `metricas=<id del espacio>` al
    archivo fijado (`~/.config/mohadietista/estudio-fijado`).
12. `parte12_conector.sql` (el conector por persona, desde la 0.9.0) y, después, `pruebas_conector.sql`.
13. `parte13_editores.sql` (quién edita cada pieza y los editores automáticos por persona, desde la 0.10.0).
    Después, `parte13b_editores.sql` (cambiar quién edita saca la pieza de la cola).
14. `parte14_estilos.sql` (los estilos de edición y el de por defecto de cada canal, desde la 0.11.0). Sin pasos aparte:
    los sube el editor automático desde los archivos de estilo de las skills.
15. `parte15_estilos_gestion.sql` (gestionar los estilos desde ConteniOS: crear, mejorar, renombrar, editar, archivar y
    duplicar, desde la 0.12.0). Sin pasos aparte: cada petición la hace el editor automático del ordenador.
18. `parte18_corregir_hasta_publicar.sql` («Corregir aquí» hasta que se publica y «Editar» en lo aprobado, desde la
    0.13.4). No depende de la 17.
19. `parte19_orden_cola.sql` (elegir el orden de la cola de edición: adelantar, atrasar o que sea la siguiente, desde la
    0.13.5). No depende de la 17: se puede pasar antes o después.
20. `parte20_titulos_miniaturas.sql` (título y miniatura de los vídeos, con el cubo privado `miniaturas`, desde la 0.14.1).
21. `parte21_sacar_clips.sql` (sacar clips de un vídeo largo: peticiones, propuestas y clips elegidos, desde la 0.14.2).
15b. `parte15b_estilos_ejemplos.sql` (la ficha corta y los vídeos de ejemplo de cada estilo, con su cubo privado, desde la
    0.12.0). Después, una vez: `python3 trabajador/estudio_trabajador.py estilos-semilla` (lee la maqueta de
    `~/Proyectos/Apps/_material-estudio/estilos-diseno`; se le puede dar otra carpeta).
16. `parte16_instrucciones_ia.sql` (instrucciones para la IA del espacio y de cada persona, desde la 0.12.2). No depende
    de la 14 ni de la 15: se puede pasar en cuanto esté la 12.
17. `parte17_editor_instalable.sql` (el editor automático instalable: códigos de alta, ordenadores y lo que puede hacer
    un editor, desde la 0.13.0). Después, desplegar la función **`editor`** (`supabase/functions/editor/`, los dos archivos)
    con **«Verify JWT» apagado**: el editor no manda un JWT de Supabase sino su token, que comprueba la parte 17.
17b. `parte17b_editor_estilos.sql` (con qué estilo edita el editor instalable cada pieza, desde la 0.13.0). Volver a
    desplegar la función `editor` (tiene la acción «estilo»).

Cada uno debe terminar con «Success». Se pueden volver a ejecutar sin romper nada.

## 3. Comprobar los permisos

Pega y ejecuta `pruebas_rls.sql`. Saldrá **un mensaje en rojo a propósito** con la lista de comprobaciones: todas deben decir `OK` y ninguna `FALLA`. Es en rojo porque así Supabase deshace la prueba y no queda nada guardado. Si alguna dice `FALLA`, pásale a Claude el mensaje entero.

## 4. Entrar por enlace al correo

**Authentication → Sign In / Providers → Email**: deja activado *Email* y el inicio sin contraseña (*magic link*).
**Authentication → URL Configuration**: en *Site URL* y *Redirect URLs* pon la dirección donde se publique la app (Claude te la dará cuando se publique; para probar en el Mac, `http://127.0.0.1:8820`).

## 5. Pasarle a Claude dos datos (son públicos)

En **Project Settings → API**:
- **Project URL** (algo como `https://xxxx.supabase.co`)
- La clave **anon public**

Claude los pone en `app/config.js`. **Nunca** pases la clave `service_role` ni la contraseña de la base de datos: no hacen falta.

## 6. Primer uso

1. Entras en la app con tu correo, pulsas el enlace que te llega y creas el espacio `@mohadietista` (quedas como dueño).
2. En **Equipo** invitas a Ayman con su correo y el rol **Editor** (ve todas las piezas y puede mover el calendario; no aprueba ni asigna, salvo que le actives «Asignar piezas»).
3. Le dices que entre en la app con ese mismo correo: al entrar verá el espacio.
4. En **Equipo → Reparto de la semana** comprueba que lunes, miércoles y viernes son de Ayman.
