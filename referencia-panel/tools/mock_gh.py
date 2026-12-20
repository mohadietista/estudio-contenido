import http.server, json, base64, hashlib, os, sys, urllib.parse, subprocess
VAULT=os.path.expanduser(os.environ.get('PKM_DIR','~/Proyectos/PKM')); APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files=[p for p in subprocess.run(['git','-C',VAULT,'ls-files','-z','--cached','--others','--exclude-standard'],capture_output=True).stdout.decode().split('\0') if p and os.path.isfile(os.path.join(VAULT,p))]
EDITOR_RAMA=os.path.expanduser(os.environ.get('EN_DIRECTO_DIR','~/Proyectos/Herramientas/editor/.directo'))
mem={}  # escrituras en memoria (no toca la bóveda)
gone=set()  # movidos o borrados con la API de git (moveFiles), también en memoria
def content(p):
    if p in mem: return mem[p]
    return open(os.path.join(VAULT,p),'rb').read()
def sha(b): return hashlib.sha1(b).hexdigest()
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=APP,**k)
    def cors(s):
        s.send_header('Access-Control-Allow-Origin','*'); s.send_header('Access-Control-Allow-Headers','*'); s.send_header('Access-Control-Allow-Methods','GET,PUT,POST,PATCH,OPTIONS')
    def js(s,o,code=200):
        b=json.dumps(o).encode(); s.send_response(code); s.cors(); s.send_header('Content-Type','application/json'); s.end_headers(); s.wfile.write(b)
    def do_OPTIONS(s): s.send_response(204); s.cors(); s.end_headers()
    def do_GET(s):
        u=urllib.parse.urlparse(s.path); p=urllib.parse.unquote(u.path)
        if not p.startswith('/repos/'): return super().do_GET()
        if '/git/ref/heads/' in p: return s.js({'object':{'sha':'mockhead'}})
        if '/git/commits/' in p: return s.js({'tree':{'sha':'mocktree'}})
        if '/git/trees/' in p:  # la lista se rehace en cada lectura: la bóveda puede cambiar mientras el simulador corre
            vivos=[q for q in subprocess.run(['git','-C',VAULT,'ls-files','-z','--cached','--others','--exclude-standard'],capture_output=True).stdout.decode().split('\0') if q and os.path.isfile(os.path.join(VAULT,q))]
            files[:]=vivos+[q for q in mem if q not in vivos]
            return s.js({'sha':'mock'+str(len(mem)+len(gone)),'tree':[{'path':f,'type':'blob','sha':sha(content(f)),'mode':'100644'} for f in files if f not in gone]})
        if '/git/blobs/' in p:
            h=p.rsplit('/',1)[1]
            for f in files:
                c=content(f)
                if sha(c)==h: return s.js({'content':base64.b64encode(c).decode()})
            return s.js({'message':'nf'},404)
        if '/contents/' in p and 'ref=editor' in u.query:  # rama `editor` (3.3.0): la copia local de en_directo.py
            f=p.split('/contents/',1)[1]; fp=os.path.join(EDITOR_RAMA,f)
            if not os.path.isfile(fp): return s.js({'message':'Not Found'},404)
            b=open(fp,'rb').read(); s.send_response(200); s.cors()
            s.send_header('Content-Type','video/mp4' if f.endswith('.mp4') else 'application/json'); s.send_header('Content-Length',str(len(b))); s.end_headers(); return s.wfile.write(b)
        if '/contents/' in p:
            f=p.split('/contents/',1)[1]
            if f not in mem and os.path.isdir(os.path.join(VAULT,f)):  # listado de una carpeta (moveFiles)
                return s.js([{'path':q,'type':'file','sha':sha(content(q))} for q in files if q not in gone and q.rsplit('/',1)[0]==f])
            c=content(f); return s.js({'sha':sha(c),'content':base64.b64encode(c).decode()})
        s.js({'message':'?'},404)
    def do_PUT(s):
        p=urllib.parse.unquote(urllib.parse.urlparse(s.path).path); f=p.split('/contents/',1)[1]
        body=json.loads(s.rfile.read(int(s.headers['Content-Length']))); c=base64.b64decode(body['content']); mem[f]=c
        if f not in files: files.append(f)
        sys.stderr.write('PUT '+f+'\n'); s.js({'content':{'sha':sha(c)}})
    def do_POST(s):  # árboles y commits de moveFiles: se aplican al momento, en memoria
        p=urllib.parse.unquote(urllib.parse.urlparse(s.path).path); body=json.loads(s.rfile.read(int(s.headers['Content-Length'])))
        if p.endswith('/git/trees'):
            byhash={}
            for f in files:
                if f not in gone: byhash[sha(content(f))]=f
            for e in body['tree']:
                if e['sha'] is None: gone.add(e['path'])
                else:
                    mem[e['path']]=content(byhash[e['sha']]); gone.discard(e['path'])
                    if e['path'] not in files: files.append(e['path'])
                sys.stderr.write(('DEL ' if e['sha'] is None else 'MOVE→ ')+e['path']+'\n')
            return s.js({'sha':'t2'})
        if p.endswith('/git/commits'): return s.js({'sha':'c2'})
        s.js({'message':'?'},404)
    def do_PATCH(s): s.rfile.read(int(s.headers['Content-Length'])); s.js({})
    def log_message(s,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',8787),H).serve_forever()
