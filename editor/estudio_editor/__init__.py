"""Editor automático instalable de ConteniOS (fase B, 0.14.0).

El programa que cada persona instala en su ordenador (Mac o Windows) para tener SU editor automático: recoge los brutos que
sube a su Drive, edita con SU Claude lo que le encargan a su editor en ConteniOS, sube la vista previa y cuenta lo que hace.
Nunca tiene la clave maestra: habla solo con la función «editor» de Supabase con el token de este ordenador, que vive en el
llavero del sistema. Diseño: docs/EDITOR-INSTALABLE.md. Solo biblioteca estándar (y `keyring` en Windows).
"""
VERSION = "0.15.0"
