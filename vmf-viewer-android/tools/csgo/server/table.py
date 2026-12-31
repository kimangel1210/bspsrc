import re,json,math
W=json.load(open('weapons.json'));Q=math.exp(-4.5/64)
p=re.compile(r'T (\d+) weapon_(\w+) (\w+?)(\d) t (\d+) clip (-?\d+) shot (\d) punch (\S+) (\S+) pv (\S+) (\S+) view (\S+) (\S+) pen (\S+) idx (\S+) sf (\d+) vel (\S+) (\S+) (\S+) fl (\d+)')
D={}
for k in range(4):
    for l in open(f'rec2/m{k}.txt',errors='replace'):
        m=p.match(l)
        if m: D.setdefault((m[2],m[3]),[]).append((int(m[5]),int(m[6]),int(m[7]),float(m[10]),float(m[11]),float(m[12]),float(m[13]),float(m[14]),float(m[15]),[float(m[i]) for i in(17,18,19)],int(m[20]),float(m[8]),float(m[9])))
def kicks(r):
    o=[];pt=None
    for q in r:
        if q[2]:
            n=(q[0]-pt[0]) if pt else 0; b=(pt[3]*Q**n,pt[4]*Q**n) if pt else (0,0); o.append((q[0],round(q[3]-b[0],2),round(q[4]-b[1],2),q[8],q[7]))
        pt=q
    return o
json.dump({' '.join(k):v for k,v in D.items()},open('rec2/all.json','w')); T={}
for (g,h),r in sorted(D.items()):
    if h!='stand': continue
    k=kicks(r); a=W[g]['attributes']; auto=a.get('is full auto')=='1'; mags=[round(math.hypot(x[1],x[2]),1) for x in k]; same=''
    if (g,'duck') in D:
        k2=kicks(D[(g,'duck')]); same=max([abs(x[1]-y[1])+abs(x[2]-y[2]) for x,y in zip(k,k2)] or [9])
    print(g,'auto' if auto else 'semi',len(k),'gap',(k[1][0]-k[0][0]) if len(k)>1 else '-','cycle',a['cycletime'],'mag',a.get('recoil magnitude'),a.get('recoil magnitude alt'),'seen',min(mags,default=0),max(mags,default=0),'duck differs',round(same,2) if same!='' else '')
    if auto: T[g]=[[x[1],x[2]] for x in k]
json.dump(T,open('rec2/kicks.json','w'))
