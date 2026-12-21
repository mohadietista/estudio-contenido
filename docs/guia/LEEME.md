# Guía de ConteniOS (PDF)

Fuentes de «Guía de ConteniOS.pdf» (versión de la app 0.13.0, ConteniOS, 21-12-2026).

- `guia.html` y `guia.css`: el texto y el diseño de la guía (A4, Inter, paleta MZ1 «Noche y lima»).
- `capturar.mjs`: hace las 46 capturas en `capturas/` con la app en **modo de prueba** (datos inventados, nunca la cuenta de verdad) y guarda la posición de las marcas numeradas en `capturas/marcas.js`. Node 24 sin dependencias + Google Chrome.
- `genera.mjs`: imprime `guia.html` a PDF con Chrome sin ventana, en dos pasadas (la segunda pone los números de página del índice, que calcula `paginas.py`).
- `paginas.py` (PyMuPDF): busca en el PDF las anclas invisibles `QQ<id>QQ` de cada título.
- `revisar.py` (PyMuPDF): hojas de contacto del PDF en `revision/` para revisar la maqueta.
- `fuentes/`: Inter (copiada de `app/vendor/fuentes`).

## Volver a generarla (nueva versión de la app)

```bash
sh ~/Proyectos/Apps/estudio-contenido/pruebas/preparar_demo.sh        # copia demo con config.js vacío
rsync -a --delete ~/Proyectos/Apps/estudio-contenido/pruebas/.demo/ app-demo/
node capturar.mjs                      # todas las capturas (o: node capturar.mjs 25 26 → solo esas)
node genera.mjs                        # PDF; dice el número de páginas y si el índice cuadra
python3 revisar.py                     # opcional: revision/hoja*.png
cp "Guía de ConteniOS.pdf" ../   # al repo (docs/); el trabajador la copia sola a la bóveda
```

- Nunca copiar el `config.js` de verdad a `app-demo/`: las capturas deben ser del modo de prueba. La pantalla de entrar con correo y código sale de una copia `app-login/` que crea el propio script con un servidor que no existe (sin red).
- `capturar.mjs` usa los puertos 8841 (servidor local, solo 127.0.0.1) y 9241; `genera.mjs`, el 9242.
- Si cambia la app: revisar los selectores de `capturar.mjs` (avisa «sin marca para …» si una marca no encuentra su elemento), la versión y la fecha de la portada en `guia.html`, y que el texto siga describiendo lo que hace el código.
- Las marcas numeradas de cada captura siguen el orden de `marcas: [...]` de su `foto(...)`; los pies de foto de `guia.html` los citan por número.
- En las capturas se esconde lo que solo existe en el modo de prueba (la banda «Modo de prueba», «Reiniciar datos de prueba», el vídeo de muestra). Las respuestas de Claude de las capturas 31 y 32 son ejemplos escritos en los datos de prueba.
- Texto neutral de sistema: nada de «el Mac»; «tu ordenador» o «el ordenador del dueño que tiene el editor automático» (Moha, 21-12-2026: «no es solo MAC también para Windows»).

## Guía del instalador del editor (0.15.0)

`instalar-editor.html` → `../Instalar-el-editor-automatico.pdf` (una sola pasada, sin capturas ni índice; la enlaza Ajustes →
«Mi editor automático»). Rehacerla si cambian los pasos o los avisos del instalador:

```bash
cd docs/guia && "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer \
  --print-to-pdf=../Instalar-el-editor-automatico.pdf "file://$PWD/instalar-editor.html"
```
