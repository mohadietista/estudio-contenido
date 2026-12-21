# Hojas de contacto del PDF (8 páginas por imagen) en revision/, para revisar la maqueta de un vistazo.
import fitz, sys, os
doc=fitz.open(sys.argv[1] if len(sys.argv)>1 else 'Guía del Estudio de contenido.pdf'); os.makedirs('revision',exist_ok=True)
for f in os.listdir('revision'): os.remove(os.path.join('revision',f))
W,H=int(595*0.5),int(842*0.5)
for s in range(0,doc.page_count,8):
    sheet=fitz.open(); pg=sheet.new_page(width=W*4+50,height=H*2+30)
    for k,i in enumerate(range(s,min(s+8,doc.page_count))):
        x=(k%4)*(W+10)+10; y=(k//4)*(H+10)+10
        pg.show_pdf_page(fitz.Rect(x,y,x+W,y+H),doc,i)
        pg.draw_rect(fitz.Rect(x,y,x+W,y+H),color=(.7,.7,.7),width=.5)
        pg.insert_text((x+3,y+H-3),str(i+1),fontsize=9,color=(1,0,0))
    pg.get_pixmap(dpi=110).save(f'revision/hoja{s//8+1}.png')
