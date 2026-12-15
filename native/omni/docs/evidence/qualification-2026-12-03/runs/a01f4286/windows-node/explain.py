"""Attribute archived p95 ranks to their original records. No command execution or verdict."""
from pathlib import Path
from collections import Counter
from statistics import mean
from hashlib import sha256
from datetime import datetime
import json

def sha(f):
    return sha256(f.read_bytes()).hexdigest()

def describe(x):
    p=sum(x['pidNs'])
    return dict(pair=x['pair'],total=x['totalNs'],pid=p,outside=x['totalNs']-p)

def attributes(rows,size):
    # Compare each archived confidence endpoint with the two rows defining it.
    n=1000
    seed=0x4b340001 ^ n ^ size
    blocks=n//size
    ordered=[sorted([r for r in rows if r['arm']==a],key=lambda r:-r['totalNs']) for a in ('std','probe')]
    def boundary(arm,w):
        k=n//20+1
        for r in arm:
            k-=w[(r['pair']-30)//size]
            if k<=0:return describe(r)
    draws=[]
    for i in range(4096):
        weights=[0]*blocks
        for _ in range(blocks):
            seed^=(seed<<13)&0xffffffff
            seed^=seed>>17
            seed^=(seed<<5)&0xffffffff
            weights[(seed*blocks)>>32]+=1
        ref,test=[boundary(a,weights) for a in ordered]
        draws.append(dict(delta=test['total']-ref['total'],index=i,ref=ref,test=test,
                          hotPairs=sum(weights[(p-30)//size] for p in range(180,210))))
    draws.sort(key=lambda d:d['delta'])
    over=[d for d in draws if d['delta']>3000000]
    ties=[d for d in draws if d['delta']==draws[3993]['delta']]
    peak=lambda r:180<=r["pair"]<=209
    def counts(group):
        return dict(draws=len(group),
                    fromPeakBoth=sum(peak(d['ref']) and peak(d['test']) for d in group),
                    fromPeakEither=sum(peak(d['ref']) or peak(d['test']) for d in group),
                    outsideDominant=sum(d['test']['outside']-d['ref']['outside']>d['test']['pid']-d['ref']['pid'] for d in group),
                    outsideOver3ms=sum(d['test']['outside']-d['ref']['outside']>3000000 for d in group))
    return dict(size=size,overSummary=counts(over),upperSummary=counts(ties),
                upperPairs=sorted(set((d["ref"]["pair"],d["test"]["pair"]) for d in ties)),low=draws[102]['delta'],upper=draws[3993],over=len(over),
                hottestPairsWeighted=mean(x['hotPairs'] for x in draws),
                hottestPairsWeightedOver=mean(x['hotPairs'] for x in over) if over else None,
                overByPeakWeight=sorted(Counter(x['hotPairs'] for x in over).items()),
                allByPeakWeight=sorted(Counter(x['hotPairs'] for x in draws).items()))
def summarize(folder):
    mode=folder.name.split('-')[-1]
    name='control-node-'+mode
    result=folder/(name+'.result.json')
    ident=json.loads((folder/'identity.json').read_bytes())
    v=json.loads(result.read_bytes())
    raw=folder/(name+'.jsonl')
    assert ident['result']==sha(result) and sha(raw)==v['rawHash'] and v['configHash']==sha(folder/(name+'.json'))
    assert v['samples']==1000 and v['phase']=='control' and v['result']['negative']['pass']
    full=list(map(json.loads,raw.read_bytes().splitlines()))
    assert len(full)==2063 and full[-1]=={'end':True}
    rows=full[60:-3]
    assert all(r['pair']==i//2+30 and r['matched'] and r['mode']==mode for i,r in enumerate(rows))
    arms=[[r for r in rows if r['arm']==a] for a in ('std','probe')]
    assert all(len(a)==1000 for a in arms)
    def ranked(a):return sorted(a,key=lambda r:r['totalNs'])[949]
    p95=[describe(ranked(a)) for a in arms]
    pooled=sorted(r['totalNs'] for r in rows)[1899]
    tail=[r for r in rows if r['totalNs']>pooled]
    hot=[r for r in rows if 180<=r['pair']<=209]
    dur=(datetime.fromisoformat(v['after']['time'].replace('Z','+00:00'))-datetime.fromisoformat(v['before']['time'].replace('Z','+00:00'))).total_seconds()
    def idle(k):return sum(cpu['idle'] for cpu in v[k]['usage'])
    def group(rr):
        return dict(n=len(rr),total=mean(r['totalNs'] for r in rr),pid=mean(sum(r['pidNs']) for r in rr),
                    outside=mean(r['totalNs']-sum(r['pidNs']) for r in rr))
    audit=folder.parent/folder.name.replace('wire','audit')/'audit.json'
    bands=[attributes(rows,b) for b in (10,20,50)] if mode=='parallel' else []
    if audit.exists():
        receipt=json.loads(audit.read_bytes())
        assert receipt['identity']==ident and receipt['result']['run']==v
        for b,m in zip(bands,receipt['result']['metrics'][1]['bands']):
            assert (b['low']-3000000)*20==m['lo'] and (b['upper']['delta']-3000000)*20==m['hi']
    return dict(origin=ident['origin'],host=ident['host'],raw=v['rawHash'],git=v['gitHash'],
                receipt=sha(audit) if audit.exists() else None,seconds=dur,
                busy=len(v['before']['usage'])-(idle('after')-idle('before'))/(dur*1000),
                p95=p95,pooledP95=pooled,tail=group(tail),others=group([r for r in rows if r['totalNs']<=pooled]),
                peakWindow=group(hot),peakTail=dict(Counter(r['arm'] for r in hot if r['totalNs']>pooled)),
                peakStartOffsetLowerSeconds=sum(r['totalNs'] for r in full[:360])/1e9,
                allOtherTimeSeconds=dur-sum(r['totalNs'] for r in full[:-1])/1e9,
                endpointRows=bands)
if __name__=='__main__':
    src=sorted(Path('.').glob('*/k4-wire-control-win32-x64-msvc-node-*'))
    Path('rank-evidence.json').write_text(json.dumps([summarize(f) for f in src],indent=2)+'\n')
