import json,re,runpy,io,contextlib,sys,collections
script=sys.argv[1] if len(sys.argv)>1 else 'build_fb.py'
with contextlib.redirect_stdout(io.StringIO()):
    g=runpy.run_path(script)
L=g['L']; spans=g['spans']; mons={m['name']:m for m in g['monsters']}
STOP={'melee','weapon','attack','ranged','hit','spell','recharge','actions','action','bonus','reactions','legendary','costs'}
def n(s): return re.sub(r'[^a-z]','',re.sub(r'\{@\w+ ?([^|}]*)[^}]*\}',r'\1',s).lower())
def words(s): return [w for w in re.findall(r'[a-z]{3,}',re.sub(r'\{@\w+ ?([^|}]*)[^}]*\}',r'\1',s).lower()) if w not in STOP]
bad=0
for sp in spans:
    m=mons[sp['name']]
    seg='\n'.join(L[sp['start']:sp['end']])
    names=[re.sub(r'\s*\(recharge[^)]*\)','',x.strip(' .'),flags=re.I) for x in re.findall(r'(?m)^(?:[-*]\s+)?\*\*\*?([^*\n]{2,80}?)\*?\*\*\*?\s*\.',seg)]
    js=json.dumps({k:v for k,v in m.items() if k in ('trait','action','bonus','reaction','legendary','legendaryHeader','spellcasting','_copy')},ensure_ascii=False)
    jn=n(js)
    miss=[x for x in names if n(x) and n(x) not in jn]
    ch=next((i for i in range(sp['start'],sp['end']) if 'Challenge' in L[i]),sp['start'])
    bw=words(re.sub(r'!\[[^\]]*\]\([^)]*\)','','\n'.join(L[ch+1:sp['end']])))
    jw=set(words(js)); lost=[w for w in bw if w not in jw]; cov=1-len(lost)/max(1,len(bw))
    if miss or cov<0.95:
        bad+=1; print(sp['name'], 'missing names:',miss[:5], 'coverage %.3f'%cov, collections.Counter(lost).most_common(8))
print('flagged',bad,'of',len(spans))
