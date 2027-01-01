import ftplib, ssl, os, sys, json, io, re, hashlib, tempfile, posixpath
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[2]
TARGET = "/carifive.de"
class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
        self.ids=set()
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if a.get("id"): self.ids.add(a["id"])
        for attr in ("href","src"):
            if a.get(attr): self.links.append(a[attr])

def release_files():
    c=json.loads((ROOT/"catalogue.json").read_text())
    if len(c["entries"]) != 58 or len({e["url"] for e in c["entries"]}) != 58:
        raise RuntimeError("Catalogue count mismatch")
    files=set()
    for name in ("index.html","styles.css","editorial-header.css","site-shell.css","favicon.svg","sitemap.xml","robots.txt","catalogue.json","pricing.json","home.js","playbook-ui.js","pdf-lib.min.js"):
        if (ROOT/name).is_file(): files.add(name)
    if (ROOT/"data"/"playbooks.json").is_file(): files.add("data/playbooks.json")
    for folder in ("industries","start","find-your-business","intake","audit","checklist","consulting-brief","onboarding","kit","journey","chat","imprint","privacy","terms","faq","admin","activate","signup","pricing","dashboard"):
        for p in (ROOT/folder).rglob("*"):
            if p.is_file() and p.suffix.lower() in {".html",".css",".js",".svg",".png",".jpg",".jpeg",".webp",".ico",".woff2"} and not any(x.startswith(".") for x in p.relative_to(ROOT).parts):
                if p.is_symlink(): raise RuntimeError("Symlink in release")
                files.add(p.relative_to(ROOT).as_posix())
    for item in c["entries"]:
        url=item["url"]
        if not re.fullmatch(r"/industries/[a-z0-9-]+/[a-z0-9-]+/[a-z0-9-]+/",url): raise RuntimeError("Invalid catalogue URL")
        for i in (3,4,5):
            if "/".join(url.strip("/").split("/")[:i-1])+"/index.html" not in files:
                raise RuntimeError("Missing catalogue parent or page: "+url)
    required={"index.html","styles.css","editorial-header.css","home.js","pdf-lib.min.js","start/index.html","start/start.js","sitemap.xml","find-your-business/index.html","pricing.json","intake/index.html","audit/index.html","checklist/index.html","consulting-brief/index.html","onboarding/index.html","kit/index.html","kit/kit.js","journey/engine.js","journey/marketing.js","journey/document.css","chat/index.html","faq/index.html","imprint/index.html","privacy/index.html","terms/index.html","data/playbooks.json","signup/index.html","signup/signup.js","pricing/index.html","dashboard/index.html","dashboard/dashboard.js"}
    if not required<=files: raise RuntimeError("Missing required release files")
    parsers={}
    for f in files:
        if f.endswith(".html"):
            h=Links()
            h.feed((ROOT/f).read_text(encoding="utf-8"))
            parsers[f]=h
    for f,h in parsers.items():
        for u in h.links:
            a=urlsplit(u)
            if a.scheme or a.netloc: continue
            path=unquote(a.path)
            if path.startswith("/"): dest=path.lstrip("/")
            elif path: dest=posixpath.normpath(posixpath.join(posixpath.dirname(f),path))
            else: dest=f
            if dest=="" or dest.endswith("/"): dest+="index.html"
            elif dest+"/index.html" in files: dest+="/index.html"
            if dest not in files: raise RuntimeError("Missing local link: "+f+" -> "+u)
            if a.fragment and dest in parsers and a.fragment not in parsers[dest].ids:
                raise RuntimeError("Missing local anchor: "+f+" -> "+u)
    print(f"Validated {len(files)} release files, {len(parsers)} HTML pages, 58 catalogue entries.")
    return sorted(files,key=lambda p:(p=="index.html",p))

def remote_exists(ftp,name):
    parent,leaf=posixpath.split(name)
    old=ftp.pwd()
    try:
        try: ftp.cwd(parent or ".")
        except ftplib.error_perm as e:
            if str(e).startswith("550"): return False
            raise
        return any(n==leaf for n,_ in ftp.mlsd())
    finally: ftp.cwd(old)

def mkdirs(ftp,path):
    for i in range(1,len(path.split("/"))):
        part="/".join(path.split("/")[:i+1])
        if not part: continue
        try: ftp.mkd(part)
        except ftplib.error_perm:
            old=ftp.pwd()
            try: ftp.cwd(part)
            finally: ftp.cwd(old)

def get_bytes(ftp,path):
    b=io.BytesIO()
    ftp.retrbinary("RETR "+path,b.write)
    return b.getvalue()

def upload(ftp,path,data):
    ftp.storbinary("STOR "+path,io.BytesIO(data))
    if hashlib.sha256(get_bytes(ftp,path)).digest()!=hashlib.sha256(data).digest():
        raise RuntimeError("Remote verification failed: "+path)

def release(files):
    host=os.environ["FTP_SERVER"]
    user=os.environ["FTP_USERNAME"]
    password=os.environ["FTP_PASSWORD"]
    if not all((host,user,password)): raise RuntimeError("Missing FTPS secrets")
    if host!="ftp.nahow.de": raise RuntimeError("Unexpected deployment host")
    with ftplib.FTP_TLS(context=ssl.create_default_context(),timeout=30) as ftp:
        ftp.connect(host,21)
        ftp.login(user,password)
        ftp.prot_p()
        ftp.cwd(TARGET)
        target=ftp.pwd()
        if target not in (TARGET,"/home/duy6zx6o0x4d/carifive.de"): raise RuntimeError("Unexpected remote directory")
        if not remote_exists(ftp,target+"/index.html"): raise RuntimeError("Existing website index missing; aborting")
        previous=get_bytes(ftp,target+"/index.html")
        if b"carifive" not in previous.lower(): raise RuntimeError("Existing index does not identify CariFive")
        print("FTPS authenticated; CariFive directory and existing index confirmed.")
        if os.environ.get("PUBLISH","").lower()!="true":
            print("Read-only connection check complete; no files changed.")
            return
        run=os.environ["GITHUB_RUN_ID"]+"-"+os.environ["GITHUB_RUN_ATTEMPT"]
        # Private sibling directory, not served by the website.
        backup=posixpath.dirname(target)+"/.carifive-backup-"+run
        ftp.mkd(backup)
        saved=[]
        for f in files:
            dest=target+"/"+f
            if remote_exists(ftp,dest):
                original=get_bytes(ftp,dest)
                bp=backup+"/"+f
                mkdirs(ftp,posixpath.dirname(bp))
                upload(ftp,bp,original)
                saved.append(f)
        upload(ftp,backup+"/manifest.json",json.dumps({"target":target,"commit":os.environ["GITHUB_SHA"],"existing_files":saved,"release_files":files}).encode())
        print(f"Verified server-side backup of {len(saved)} existing files.")
        for f in files:
            dest=target+"/"+f
            mkdirs(ftp,posixpath.dirname(dest))
            upload(ftp,dest,(ROOT/f).read_bytes())
        print(f"Published and verified {len(files)} files via FTPS; no remote files deleted.")

if __name__=="__main__":
    files=release_files()
    if sys.argv[1]=="release": release(files)
