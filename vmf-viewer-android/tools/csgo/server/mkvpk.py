import os,struct,zlib,collections
import sys
R=sys.argv[1].rstrip('/')+'/' # srv/csgo: everything loose there into one pak01
T=collections.defaultdict(lambda:collections.defaultdict(list)); arc=0; data=open(R+'pak01_000.vpk','wb'); off=0; n=0; whole=0 # a new archive every GB: the server reads past 2 GB wrongly
for top in('materials','models','particles','scripts','resource','sound','expressions','cfg'):
    for d,_,fs in os.walk(R+top):
        for f in fs:
            p=os.path.relpath(os.path.join(d,f),R).lower(); dn,fn=os.path.split(p); b,e=os.path.splitext(fn); x=open(os.path.join(d,f),'rb').read()
            if off+len(x)>1<<30: data.close(); arc+=1; off=0; data=open(R+'pak01_%03d.vpk'%arc,'wb')
            T[e[1:] or ' '][dn or ' '].append((b or ' ',zlib.crc32(x),off,len(x),arc)); data.write(x); off+=len(x); whole+=len(x); n+=1
o=b''
for e,D in T.items():
    o+=e.encode()+b'\0'
    for d,F in D.items():
        o+=d.encode()+b'\0'
        for b,c,a,l,r in F: o+=b.encode('latin1','replace')+b'\0'+struct.pack('<IHHIIH',c,0,r,a,l,0xffff)
        o+=b'\0'
    o+=b'\0'
o+=b'\0'
open(R+'pak01_dir.vpk','wb').write(struct.pack('<III',0x55aa1234,1,len(o))+o); print(n,whole/1e6)
