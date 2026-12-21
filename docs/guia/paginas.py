# Busca en el PDF las anclas invisibles «QQ<id>QQ» de cada título y devuelve {id: página} en JSON.
import sys, json, re, fitz
doc = fitz.open(sys.argv[1]); out = {}
for i, page in enumerate(doc):
    for m in re.finditer(r"QQ([a-z0-9]+)QQ", page.get_text()):
        out.setdefault(m.group(1), i + 1)
print(json.dumps({"paginas": out, "total": doc.page_count}))
