# What the files packed in a CS:GO map weigh, and what they would weigh packed otherwise (same picture). usage: python3 packsize.py <map.bsp>
import struct,zlib,zipfile,io,glob,collections,os,sys
from concurrent.futures import ProcessPoolExecutor
G=lambda d:len(zlib.compress(d,6))
def tr(d,n): return b''.join(d[i::n] for i in range(n))  # byte planes, lossless
import numpy as np
def delta(d):
    a=np.frombuffer(d,np.uint8); return np.diff(a,prepend=np.uint8(0)).astype(np.uint8).tobytes()
def one(t):
    n,d=t; r={'was':G(d)}
    if n.endswith('.vvd'):
        vs,ts=struct.unpack('<ii',d[56:64]); v=d[vs:ts]; r['no tangents']=G(d[:ts]); r['planes']=G(d[:vs])+G(delta(tr(v,48)))
    elif n.endswith('.vhv'):
        nm=struct.unpack('<i',d[20:24])[0] if len(d)>24 else 0; body=d[40+0:]; r['planes']=G(delta(tr(body,12)))+40
        # mean of the three colours only (what the viewer draws)
        q=np.frombuffer(body[:len(body)//12*12],np.uint8).reshape(-1,3,4)[:,:,:3].astype(float); m=np.round(((q/255)**2.2).mean(1)**(1/2.2)*255).astype(np.uint8).tobytes()
        r['one colour']=G(delta(tr(bytes(m),3)))
    elif n.endswith('.vtx'): r['planes']=G(tr(d,2))
    return n.rsplit('.',1)[-1],len(d),r
if __name__=='__main__':
    f=sys.argv[1]; b=open(f,'rb').read(); o,ln=struct.unpack('<2i',b[648:656]); z=zipfile.ZipFile(io.BytesIO(b[o:o+ln]))
    L=[x for x in z.infolist() if x.filename.lower().endswith(('.vvd','.vhv','.vtx'))]; k=1
    tot=collections.defaultdict(collections.Counter)
    with ProcessPoolExecutor() as ex:
        for e,s,r in ex.map(one,[(x.filename.lower(),z.read(x)) for x in L],chunksize=8):
            tot[e]['raw']+=s
            for a,v in r.items(): tot[e][a]+=v
    for e,c in tot.items(): print(e,{a:round(v*k/1e6,1) for a,v in c.items()},)
