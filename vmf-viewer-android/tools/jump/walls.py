# Which walls of a jump map's room take rockets, by height: walls no func_nogrenades covers and whose texture is named ...80 (that is how
# jump_attached3_final marks them; other maps may differ). Needs numpy. The map file is the user's or Tempus's (static.tempus2.xyz), never in this repository.
# usage: python3 walls.py <map.bsp> <x,y,z inside the room> <min x,y,z> <max x,y,z>   (box corners on multiples of 32; every opening of the room must be inside)
# e.g. Recovery Hell: walls.py jump_attached3_final.bsp -640,12960,-63 -1888,12704,-12608 608,15584,256
import struct,re,lzma,json,collections
import numpy as np
import sys,math
b=open(sys.argv[1],'rb').read()
def lump(i):
    o,l=struct.unpack('<ii',b[8+i*16:16+i*16]);d=b[o:o+l]
    if d[:4]==b'LZMA':
        a,c=struct.unpack('<II',d[4:12]);d=lzma.LZMADecompressor(lzma.FORMAT_ALONE).decompress(d[12:17]+struct.pack('<Q',a)+d[17:17+c])
    return d
E=[re.findall(r'"([^"]*)" "([^"]*)"',x) for x in re.findall(r'\{([^{}]*)\}',lump(0).decode('latin1'))]
M=[struct.unpack('<9f',lump(14)[i:i+36]) for i in range(0,len(lump(14)),48)]
L=[]
for p in E:
    e=dict(p);e['_']=[(k,v) for k,v in p if re.match(r'On[A-Z]',k)];m=e.get('model','')
    if m[:1]=='*':
        q=M[int(m[1:])];o=[float(x) for x in e.get('origin','0 0 0').split()];e['b']=[round(q[i]+o[i%3]) for i in range(6)]
    L.append(e)
import struct,collections
mdl=[struct.unpack('<9f3i',lump(14)[i:i+48]) for i in range(0,len(lump(14)),48)]
nodes=lump(5);leafs=lump(10);lb=lump(17);br=lump(18);bs=lump(19);pl=lump(1)
V=struct.unpack('<i',b[4:8])[0]
def brushes(head):
    out=set();st=[head]
    while st:
        n=st.pop()
        if n>=0:
            c=struct.unpack('<3i',nodes[n*32:n*32+12]);st+=c[1:]
        else:
            o=(-n-1)*32;f,c=struct.unpack('<HH',leafs[o+24:o+28])
            for i in range(f,f+c):out.add(struct.unpack('<H',lb[i*2:i*2+2])[0])
    return out
def planes(i):
    f,n,c=struct.unpack('<3i',br[i*12:i*12+12]);r=[]
    for k in range(f,f+n):
        p,=struct.unpack('<H',bs[k*8:k*8+2]);r.append(struct.unpack('<4f',pl[p*20:p*20+16]))
    return r,c
def box(P):
    m=[-1e9]*3;M=[1e9]*3
    for a in P:
        for k in range(3):
            if a[k]>.999:M[k]=min(M[k],a[3])
            if a[k]<-.999:m[k]=max(m[k],-a[3])
    return [round(x) for x in m+M]
P={i:planes(i) for i in range(len(br)//12)}
W=[P[i][0] for i in brushes(mdl[0][9]) if P[i][1]&1]
NG=[]
for e in L:
    if e['classname']=='func_nogrenades':
        o=[float(v) for v in e.get('origin','0 0 0').split()];q=[[(a[0],a[1],a[2],a[3]+sum(a[k]*o[k] for k in range(3))) for a in P[i][0]] for i in brushes(mdl[int(e['model'][1:])][9])];NG+=q;pass
def near(B,lo,hi):
    r=[]
    for x in B:
        q=box(x)
        if all(q[k]<=hi[k] and q[k+3]>=lo[k] for k in range(3)):r.append(x)
    return r
start=[float(x) for x in sys.argv[2].split(',')];lo=np.array([int(x) for x in sys.argv[3].split(',')]);hi=np.array([int(x) for x in sys.argv[4].split(',')]);st=32;N=((hi-lo)//st).astype(int);ax=[lo[k]+st/2+st*np.arange(N[k]) for k in range(3)]
def vox(B,inf,clip=None):
    g=np.zeros(N,bool)
    for x in B:
        q=box(x);s=[];
        for k in range(3):
            a=max(0,int((q[k]-inf-lo[k])//st));z=min(N[k],int((q[k+3]+inf-lo[k])//st)+1);s.append(slice(a,max(a,z)))
        X=np.ix_(ax[0][s[0]],ax[1][s[1]],ax[2][s[2]]);m=np.ones([len(X[0]),X[1].shape[1],X[2].shape[2]],bool)
        for p in x:m&=p[0]*X[0]+p[1]*X[1]+p[2]*X[2]<=p[3]+inf
        g[tuple(s)]|=m
    return g
sol=vox(near(W,lo,hi),0.1);ng=vox(near(NG,lo,hi),17)
r=np.zeros(N,bool);c=((np.array(start)+[0,0,40]-lo)//st).astype(int);r[tuple(c)]=1;cnt=0
while 1:
    n=r.copy()
    for k in range(3):
        a=[slice(None)]*3;b2=a[:];a[k]=slice(1,None);b2[k]=slice(None,-1);n[tuple(a)]|=r[tuple(b2)];n[tuple(b2)]|=r[tuple(a)]
    n&=~sol
    if (s:=n.sum())==cnt:break
    cnt=s;r=n
print('open',cnt,'edges touched',r[0].any(),r[-1].any(),r[:,0].any(),r[:,-1].any())
D={'W':(0,-1),'E':(0,1),'S':(1,-1),'N':(1,1)}
ti=lump(6);td=lump(2);st0=lump(43);tt=lump(44)
def tex(i):
    if i<0 or i>=len(ti)//72:return '-',0
    fl,d=struct.unpack('<2i',ti[i*72+64:i*72+72]);s,=struct.unpack('<i',td[d*32+12:d*32+16]);o,=struct.unpack('<i',tt[s*4:s*4+4]);return st0[o:st0.index(b'\0',o)].decode().lower(),fl
idx=[i for i in brushes(mdl[0][9]) if P[i][1]&1 and all(box(P[i][0])[k]<=hi[k] and box(P[i][0])[k+3]>=lo[k] for k in range(3))]
from collections import Counter
C1=Counter();rows=[]
def face(p):  # texture of the solid side just touched
    for i in idx:
        f,nn,_=struct.unpack('<3i',br[i*12:i*12+12]);Q=[]
        for k in range(f,f+nn):
            a=struct.unpack('<4f',pl[struct.unpack('<H',bs[k*8:k*8+2])[0]*20:][:16]);Q.append((a[0]*p[0]+a[1]*p[1]+a[2]*p[2]-a[3],k))
        if all(q[0]<=0.01 for q in Q):
            m=max(Q);return tex(struct.unpack('<h',bs[m[1]*8+2:m[1]*8+4])[0])
prev=None
for z0 in range(N[2]-1,-1,-4):
    line=[]
    for nm,(k,d) in D.items():
        sh=(np.roll(sol,-d,axis=k)&r)[:,:,z0];q=np.argwhere(sh);G={}
        for v in q:
            p=[ax[0][v[0]],ax[1][v[1]],ax[2][z0]];p[k]+=d*17
            if ng[v[0],v[1],z0]:continue
            t=face(p)
            if t and '80' in t[0]: G.setdefault(int(p[k]),[]).append(int(p[1-k]))
        for f,a in sorted(G.items()):
            a.sort();s=[[a[0],a[0]]]
            for u in a[1:]:
                if u-s[-1][1]<=40:s[-1][1]=u
                else:s.append([u,u])
            line.append(f"{nm}{f}:"+','.join(f"{x-16}~{y+16}" for x,y in s))
    a=' '.join(line)
    if a!=prev:print(int(ax[2][z0]),a or '없음')
    prev=a
