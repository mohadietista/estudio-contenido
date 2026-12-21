#!/bin/sh
# Copia de la app en modo demo (config.js vacío, sin Supabase) para revisarla en el navegador.
# La sirve la configuración «estudio-revision» de .claude/launch.json de la bóveda (puerto 8830).
# No toca el config.js del repo. Uso: sh pruebas/preparar_demo.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p pruebas/.demo
rsync -a --delete --exclude config.js app/ pruebas/.demo/
printf "window.ESTUDIO_CONFIG = { url: '', clave_publica: '' };\n" > pruebas/.demo/config.js
echo "Demo lista en pruebas/.demo ($(cat VERSION))"
