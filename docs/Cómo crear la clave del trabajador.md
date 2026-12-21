# Cómo crear la clave del trabajador

Para Moha, 2 minutos. El trabajador del Mac habla con el Supabase de ConteniOS con una **clave secreta** que solo está en
tu Mac. Claude no la ve ni la escribe: la creas tú y la guardas tú.

1. Entra en https://supabase.com → proyecto **estudio-contenido** → **Project Settings → API Keys**.
2. En **Secret keys**, pulsa **+ New secret key**, ponle de nombre `trabajador-mac` y créala. Cópiala (empieza por `sb_secret_`).
3. En el Mac, abre **Terminal**, pega esta línea y pulsa Enter. Te pedirá la clave: pégala (no se ve al pegarla, es a propósito) y pulsa Enter:

```bash
read -rs "K?Pega la clave y pulsa Enter: " && mkdir -p ~/.config/mohadietista && (umask 077 && printf '%s\n' "$K" > ~/.config/mohadietista/estudio-clave-secreta) && chmod 600 ~/.config/mohadietista/estudio-clave-secreta && unset K && echo " Guardada"
```

4. Comprueba que funciona (no cambia nada ni enseña la clave):

```bash
python3 ~/Proyectos/Apps/estudio-contenido/trabajador/estudio_trabajador.py comprobar
```

Debe decir el nombre de tu espacio. Si algún día crees que la clave se ha visto, bórrala en Supabase (la misma pantalla)
y crea otra: el trabajador lee siempre la del archivo.

**No** la pegues en el chat, en la bóveda ni en la app: esta clave se salta los permisos de la base de datos.
