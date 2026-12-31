import re,json
s=open('./x/csgo/scripts/items/items_game.txt',encoding='utf8',errors='replace').read()
tok=re.compile(r'"((?:[^"\\]|\\.)*)"|([{}])|//[^\n]*')
def parse(it):
    o={}
    k=None
    for m in it:
        if m.group(2)=='{': 
            v=parse(it); 
            if k in o and isinstance(o[k],dict): 
                for a,b in v.items():
                    if a in o[k] and isinstance(b,dict) and isinstance(o[k][a],dict): o[k][a].update(b)
                    else: o[k][a]=b
            else: o[k]=v
            k=None
        elif m.group(2)=='}': return o
        elif m.group(1) is not None:
            if k is None: k=m.group(1)
            else: o[k]=m.group(1); k=None
    return o
d=parse(tok.finditer(s))['items_game']; P=d['prefabs']
json.dump(P,open('./prefabs.json','w'))
def res(n,seen=()):
    p=P.get(n,{}); o={'attributes':{},'visuals':{}}
    for q in p.get('prefab','').split():
        b=res(q); 
        for k in('attributes','visuals'): o[k].update(b.pop(k))
        o.update(b)
    for k,v in p.items():
        if k in('attributes',) or k.startswith('visuals'): o['attributes' if k=='attributes' else 'visuals'].update(v)
        else: o[k]=v
    return o
W={}
for n in P:
    if re.fullmatch(r'weapon_\w+_prefab',n):
        r=res(n)
        if 'damage' in r['attributes'] or 'in game price' in r['attributes']: W[n[7:-7]]=r
json.dump(W,open('./weapons.json','w'),indent=1)
print(len(W),' '.join(W))
a=W['ak47']; print(json.dumps(a,indent=0)[:4200])
