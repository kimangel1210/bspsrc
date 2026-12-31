import struct,re,subprocess,sys
p=sys.argv.pop(1); b=open(p,'rb').read()  # usage: dis.py <32-bit .so> <from hex> <to hex>: with the numbers it uses
def dis(s,e,pat=None):
    o=subprocess.run(['objdump','-d','-M','intel','--no-show-raw-insn',f'--start-address={s}',f'--stop-address={e}',p],capture_output=True,text=True).stdout.split('\n')
    for l in o:
        m=re.search(r'(?:ds:|\+|,)(0x[0-9a-f]{6,7})\b',l); v=''
        if m and re.search(r'ss|sd|fld|fmul|fadd|fsub|fdiv|comi',l):
            a=int(m[1],16)
            if a+8<len(b): v=' ;f=%g d=%g'%(struct.unpack_from('<f',b,a)[0],struct.unpack_from('<d',b,a)[0])
        l=re.sub(r'<.*?>','',l.strip()).replace('DWORD PTR ','').replace('BYTE PTR ','b:')
        if ':\t' in l and not re.search(r'\t(lea +e[sd]i,\[e[sd]i|nop|xchg +ax,ax)',l) and (not pat or re.search(pat,l)): print(re.sub(r'\s+',' ',l)+v)
if __name__=='__main__': dis(int(sys.argv[1],16),int(sys.argv[2],16),sys.argv[3] if len(sys.argv)>3 else None)
