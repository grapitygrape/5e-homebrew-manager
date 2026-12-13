import json,re,sys
def n(s): return re.sub(r'[^a-z]','',s.lower())
def pdf_blocks(path):
    pages=open(path).read().replace('−','-').replace('–','-').split('\f')
    out=[]
    for pi,p in enumerate(pages):
        ls=p.split('\n')
        for i,l in enumerate(ls):
            for m in re.finditer(r'Armor Class',l):
                c=m.start()
                sl=lambda x: x[max(0,c-4):c+58]
                head=[sl(x).strip() for x in ls[max(0,i-4):i]]
                body=' '.join(sl(x) for x in ls[i:i+30])
                out.append({'page':pi+1,'head':head,'body':re.sub(r'\s+',' ',body)})
    return out
def check(jsonpath, pdftxt):
    d=json.load(open(jsonpath)); B=pdf_blocks(pdftxt)
    flagged=[]
    for m in d['monster']:
        if '_copy' in m: continue
        cand=[b for b in B if any(n(m['name']) == n(h) or (len(n(m['name']))>4 and n(m['name']) in n(h)) for h in b['head'])]
        if not cand: flagged.append((m['name'],'no pdf block')); continue
        b=cand[0]['body']
        ac=re.search(r'Armor Class (\d+)',b); hp=re.search(r'Hit Points (\d+)',b); cr=re.search(r'Challenge ([\d/½¼⅛]+)',b)
        ab=re.findall(r'(\d+) ?\( ?([+-]?\d+) ?\)',b)[:6]
        jac=m['ac'][0] if isinstance(m['ac'][0],int) else m['ac'][0].get('ac')
        jcr=m['cr'] if isinstance(m['cr'],str) else m['cr']['cr']
        diffs=[]
        if ac and int(ac.group(1))!=jac: diffs.append(f'AC pdf {ac.group(1)} json {jac}')
        if hp and m['hp'].get('average')!=int(hp.group(1)): diffs.append(f"HP pdf {hp.group(1)} json {m['hp'].get('average')}")
        if cr and cr.group(1).replace('½','1/2').replace('¼','1/4').replace('⅛','1/8')!=jcr: diffs.append(f'CR pdf {cr.group(1)} json {jcr}')
        if len(ab)==6:
            pa=[int(a) for a,_ in ab]; ja=[m.get(k) for k in ('str','dex','con','int','wis','cha')]
            if pa!=ja: diffs.append(f'abil pdf {pa} json {ja}')
        if diffs: flagged.append((m['name'],cand[0]['page'],diffs))
    return flagged
if __name__=='__main__':
    f=check(sys.argv[1],sys.argv[2])
    for x in f: print(x)
    print(len(f),'flagged')
