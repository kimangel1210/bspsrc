# Which ambient sound files the maps need from a TF2 install: writes <work>/ambfiles.txt ("archive path" a line).
# usage: python3 -I amblist.py <work folder>   with ents/ (map.txt entity texts), paks/ (ambpak.mjs) and
# amb/scripts/ (tfserver.mjs '^scripts/(soundscape|game_sounds|mvm_level_sounds)') in it; sizes from /home/user/vpkindex
import re,os,sys,gzip,collections as C
S=sys.argv[1].rstrip('/')+'/'
def kv(t):
    t=re.sub(r'//[^\n]*','',t);tok=re.findall(r'"([^"]*)"|([{}])|([^\s{}"]+)',t);tk=[(a or c,b) for a,b,c in tok];i=0
    def block():
        nonlocal i;out=[]
        while i<len(tk):
            v,b=tk[i];i+=1
            if b=='}':return out
            if b=='{':continue
            if i<len(tk) and tk[i][1]=='{': i+=1;out.append((v.lower(),block()))
            elif i<len(tk) and tk[i][0].startswith('[$'): i+=1
            elif i<len(tk): out.append((v.lower(),tk[i][0]));i+=1
        return out
    return block()
scapes={};snds={}
for f in sorted(os.listdir(S+'amb/scripts')):
    b=open(S+'amb/scripts/'+f,'rb').read();t=b.decode('utf-16' if b[:2] in(b'\xff\xfe',b'\xfe\xff') else 'latin1')
    try:
        r=kv(t);seen={n for n,v in r if isinstance(v,list)}
        cut=[x.start() for x in re.finditer(r'(?m)^"?[^\s"{}/][^"{}\n]*"?[ \t]*(//.*)?\r?\n\s*\{',t)]+[len(t)]
        lost=0
        for p,q in zip(cut,cut[1:]):  # a brace too many or too few in one entry hides the ones after it: read each alone too
            for n,v in kv(t[p:q])[:1]:
                if isinstance(v,list) and n not in seen: r.append((n,v));lost+=1
        if lost:print('hidden by a bad brace',f,lost)
    except Exception as e:print('bad',f,e);continue
    for n,v in r:
        if isinstance(v,list):
            if 'soundscape' in f: scapes.setdefault(n,v)
            else: snds.setdefault(n,v)
print('soundscapes defined',len(scapes),'sound scripts',len(snds))
wn=lambda s:re.sub(r'^[^a-z0-9_/.]+','',s.lower().replace('\\','/').strip()).lstrip('/').replace('//','/')

import json,base64,lzma,struct
wn=lambda s:re.sub(r'^[^a-z0-9_/.]+','',s.lower().replace('\\','/').strip()).lstrip('/').replace('//','/')
size={}
for v in('hl2','tf2'):
    for l in gzip.open(f'/home/user/vpkindex/{v}_sound_misc_index.tsv.gz','rt'):
        p,a,z=l.rstrip('\n').split('\t');size[p.lower()]=(v,int(z))
def unz(me,u,b):
    b=base64.b64decode(b)
    if me==0:return b
    if me==8:
        import zlib;return zlib.decompress(b,-15)
    pr=b[4:9];d=pr[0];lc=d%9;d//=9
    return lzma.decompress(b[9:],lzma.FORMAT_RAW,filters=[dict(id=lzma.FILTER_LZMA1,dict_size=max(4096,struct.unpack('<I',pr[1:5])[0]),lc=lc,lp=d%5,pb=d//5)]) if 0 else lzma.LZMADecompressor(lzma.FORMAT_RAW,filters=[dict(id=lzma.FILTER_LZMA1,dict_size=max(4096,struct.unpack('<I',pr[1:5])[0]),lc=lc,lp=d%5,pb=d//5)]).decompress(b[9:],u)
dec=lambda b:b.decode('utf-16' if b[:2] in(b'\xff\xfe',b'\xfe\xff') else 'latin1')
need=C.defaultdict(set);packed=C.defaultdict(dict);missing=C.defaultdict(set);unsc=C.defaultdict(set);unsnd=C.defaultdict(set);bad=0;pscr=0;music=C.Counter()
for f in sorted(os.listdir(S+'ents')):
    m=f[:-4];ms=dict(scapes);mn=dict(snds);pk={}
    try:j=json.load(open(S+f'paks/{m}.json'))
    except FileNotFoundError:
        if not m.startswith(('css_','community_')):print('no pak',m)
        j={'all':[],'txt':{}}
    pk=dict(j['all'])
    for n,(me,u,b) in j['txt'].items():
        try:
            pscr+=1
            for a,v in kv(dec(unz(me,u,b))):
                if isinstance(v,list):(ms if 'soundscape' in n else mn)[a]=v
        except Exception as e:bad+=1;print('bad',m,n,me,repr(e)[:80])
    fs=set()
    def waves(v):
        for a,b in v:
            if a=='wave' and isinstance(b,str):fs.add(wn(b))
            if a=='rndwave' and isinstance(b,list):[fs.add(wn(y)) for x,y in b if x=='wave' and isinstance(y,str)]
    def scp(n,seen=()):
        if n in seen:return
        if n not in ms:unsc[n].add(m);return
        for k,v in ms[n]:
            if isinstance(v,list):
                waves(v)
                if k=='playsoundscape':[scp(b.lower(),seen+(n,)) for a,b in v if a=='name']
    for b in re.findall(r'\{([^{}]*)\}',open(S+'ents/'+f,encoding='latin1').read()):
        k={a.lower():v for a,v in re.findall(r'"([^"]*)"\s+"([^"]*)"',b)};c=k.get('classname','').lower()
        if c in('env_soundscape','env_soundscape_triggerable') and k.get('soundscape'):scp(k['soundscape'].lower())
        if c=='ambient_generic' and k.get('message'):
            s=k['message'].lower()
            if s in mn:waves(mn[s])
            elif re.search(r'\.(wav|mp3)$',s):fs.add(wn(s))
            else:unsnd[s].add(m)
    for x in fs:
        if 'sound/'+x in pk:packed[m][x]=pk['sound/'+x]
        elif 'sound/'+x in size:need[x].add(m)
        else:missing[x].add(m)
tot=C.Counter();cnt=C.Counter();top=C.Counter()
for x in need:v,z=size['sound/'+x];tot[v,x[-3:]]+=z;cnt[v,x[-3:]]+=1;top[x.split('/')[0]]+=z
print('packed scripts',pscr,'bad',bad);print('NEED from install',len(need),{k:(cnt[k],round(tot[k]/1e6,1)) for k in tot},'MB',round(sum(tot.values())/1e6,1));print('by folder MB',[(a,round(b/1e6,1)) for a,b in top.most_common(14)])
stock=set() # and what the game's own soundscapes name, for maps that are not on our list
for v in scapes.values():
    for k,b in v:
        for a,c in b if isinstance(b,list) else []:
            if a=='wave' and isinstance(c,str):stock.add(wn(c))
            if a=='rndwave' and isinstance(c,list):stock|={wn(y) for x,y in c if x=='wave' and isinstance(y,str)}
stock={x for x in stock if 'sound/'+x in size}-set(need);print('more for other maps',len(stock),round(sum(size['sound/'+x][1] for x in stock)/1e6,1),'MB')
print('packed in maps',sum(map(len,packed.values())),'on',len(packed),'maps')
off=lambda d:{k:v for k,v in d.items() if any(not x.startswith(('css_','community_')) for x in v)}
for t,d in(('missing files',missing),('undefined soundscapes',unsc),('undefined sounds',unsnd)):
    o=off(d);print(t,len(d),'official',len(o),list((k,len(v)) for k,v in o.items())[:14])
pm=sorted(((sum(size['sound/'+x][1] for x in need if m in need[x]),m) for m in {m for v in need.values() for m in v}));print('per map MB median',round(pm[len(pm)//2][0]/1e6,1),'max',[(round(a/1e6),b) for a,b in pm[-4:]])
open(S+'ambfiles.txt','w').write('\n'.join(sorted(size['sound/'+x][0]+'_sound_misc sound/'+x for x in set(need)|stock)))
