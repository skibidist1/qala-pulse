import pandas as pd, json, sys, re
base=sys.argv[1]
def norm(s): return re.sub(r'[^a-z]','',str(s).lower().replace('а','a').replace('к','k').replace('о','o').replace('м','m').replace('е','e'))
def table(f, title_re):
    xs=pd.read_excel(f,sheet_name=None,header=None)
    for k,v in xs.items():
        if any(re.search(title_re,str(x)) for x in v.iloc[:2,0].tolist()): return v
    raise SystemExit('no table '+title_re+' in '+f)
out={}
for per in ['q1','h1','m9','y']:
    v=table(f'{base}/{per}.xls', r'Main indicators of accommodation places for')
    for i in range(4,len(v)):
        name=v.iloc[i,0]
        if not isinstance(name,str) or not name.strip(): continue
        key=norm(name)
        try: row=dict(visitors=float(v.iloc[i,2]), rooms=float(v.iloc[i,5]), occ_rooms=float(v.iloc[i,12]), rented=float(v.iloc[i,13]), price=float(v.iloc[i,15]), places=float(v.iloc[i,1]))
        except Exception as e: continue
        out.setdefault(key,{'name':name.strip()})[per]=row
print(json.dumps(out,ensure_ascii=False)[:600])
json.dump(out,open(f'{base}/regions_raw.json','w'),ensure_ascii=False,indent=1)
