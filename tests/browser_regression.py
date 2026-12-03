"""Run: python tests/browser_regression.py [path-to-v0.7.html]. Requires Playwright + Chromium.
Uses set_content and injected storage because sandbox disallows file:// navigation.
"""
from pathlib import Path
import sys, os, json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text(encoding='utf-8')
checks=[]
def check(label, condition):
    assert condition,label
    checks.append(label); print('PASS',label,flush=True)
with sync_playwright() as pw:
    options={'headless':True,'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):options['executable_path']=os.environ['CHROMIUM_PATH']
    elif Path('/usr/bin/chromium').exists():options['executable_path']='/usr/bin/chromium'
    b=pw.chromium.launch(**options)
    errors=[]
    def load(content=html,stored=None):
        p=b.new_page(viewport={'width':1440,'height':1000});p.on('pageerror',lambda e: errors.append(str(e)));p.on('dialog',lambda d:d.accept())
        p.evaluate('data=>Object.defineProperty(window,"localStorage",{value:{data,getItem(k){return this.data[k]??null},setItem(k,v){this.data[k]=String(v)}}})',stored or {})
        p.set_content(content);return p
    p=load(); e=p.evaluate
    check('fresh startup + state invariants',e('validateState(D)') and not errors)
    names=e('navs.map(x=>x[0])')
    for name in names:
        p.locator('#nav button').filter(has_text=name).last.click() if name not in ['Supply Planning','Supply & Allocation'] else e('(name)=>go(name)',name)
        check('render '+name,p.locator('#app h1').count()==1 and not errors)
    signature='()=>({psi:aggregate(D),fund:tdFund(D,"2026-12"),life:tdLife(D,"X").t,source:D.resources.reduce((a,r)=>a+nSourceTotal(D,r),0)})'
    if len(sys.argv)>1 or (root/'tests/fixtures/v0.7.html').exists():
        old_path=Path(sys.argv[1]) if len(sys.argv)>1 else root/'tests/fixtures/v0.7.html'
        old=load(old_path.read_text(encoding='utf-8'))
        baseline=old.evaluate(signature);raw=old.evaluate('JSON.stringify(D)');old.close()
    else:
        fixture=json.loads((root/'tests/fixtures/v0.7-baseline.json').read_text(encoding='utf-8'))
        baseline=fixture['signature'];raw=fixture['state']
    check('v0.7 baseline PSI/fund/lifecycle/source exact match',baseline==e(signature))
    m=load(stored={'gtmos-demo-v070-20261203':raw})
    check('v0.7 storage migration is non-destructive',m.evaluate('localStorage.getItem(PREVIOUS_KEY)')==raw and m.evaluate('validateState(D)') and m.evaluate('localStorage.getItem(KEY)') is not None)
    m.close()
    check('read-only API returns detached copies',e('()=>{let a=GTMOS.getPSI();let b=a[0].si;a[0].si=999999;return GTMOS.getPSI()[0].si===b}') )
    check('unknown version rejected',e('()=>{try{GTMOS.getPSI({version:"nope"});return false}catch{return true}}'))
    check('new snapshot isolates actual history and hub state',e('()=>{let v=makeSnapshot(D,"TEST","x"),k=key("A","X1",-1),old=D.history[k].so;D.history[k].so++;let ok=v.history[k].so===old;D.history[k].so=old;return ok&&v.hub!==D.hub}'))
    check('failed transaction rolls back without committing',e('()=>{let s=JSON.stringify(D);let ok=commitDraft(d=>{d.resources[0].qty=-1},"bad","bad");return !ok&&s===JSON.stringify(D)}'))
    check('allocation preview/commit preserves PO and source quantity',e('()=>{let q=D.orders.reduce((a,o)=>a+o.qty,0),stock=D.resources.reduce((a,r)=>a+nSourceTotal(D,r),0);nPreview();let n=NA.preview.filter(x=>!x.unmatched).length;nCommitAllocation();return n>0&&validateState(D)&&q===D.orders.reduce((a,o)=>a+o.parts.reduce((n,p)=>n+p.qty,0),0)&&stock===D.resources.reduce((a,r)=>a+nSourceTotal(D,r),0)}'))
    e('resetDemo()');e('go("Product Trading");TD.tab="simulate";render()');p.get_by_role('button',name='Load sample actions').click();p.get_by_role('button',name='Simulate all actions').click()
    check('trade scenario baseline parity & isolation',e('()=>TD.preview&&TD.preview.before.so===27590&&TD.preview.after.so===27842&&TD.preview.spend===1567&&tdFingerprint(D)===TD.preview.signature'))
    check('scenario API matches UI calculation without mutating state',e('()=>{let before=tdFingerprint(D),r=GTMOS.simulateTrading({month:TD.month,actions:TD.actions});return r.after.so===TD.preview.after.so&&r.spend===TD.preview.spend&&tdFingerprint(D)===before&&!r.state}'))
    p.get_by_role('button',name='Save frozen simulation').click();sid=e('D.trade.scenarios[0].id');e('(id)=>tdOpen(id)',sid)
    check('scenario appears in PSI version picker',e('(id)=>filter.v===id&&Array.from(document.querySelectorAll("select option")).some(x=>x.value===id)',sid))
    e('filter.v="draft";go("Product Trading")');e('(id)=>tdApprove(id)',sid)
    check('approval writes draft once and preserves scenario',e('(id)=>D.trade.scenarios.find(x=>x.id===id).status==="Approved"&&D.trade.actions.length===3&&validateState(D)',sid))
    check('repeat approval cannot double spend',e('(id)=>{let n=D.trade.actions.length;tdApprove(id);return D.trade.actions.length===n}',sid))
    e('resetDemo();go("Order Tracker")');p.locator('button').filter(has_text='PO-DEMO-008').first.click();e('FX.expanded=["PO-DEMO-008"];render()');e('erpMode("mock")');p.locator('#nav button').filter(has_text='Order Tracker').click()
    e('fxDetail("PO-DEMO-008","PO-DEMO-008-F0")');p.get_by_role('button',name='Queue mock push',exact=True).click();eid=e('D.erp.tasks[0].id');e('(id)=>erpApprove(id)',eid)
    stock=e('D.resources.reduce((a,r)=>a+nSourceTotal(D,r),0)')
    e('''id=>{let t=erpFind(id),f=document.createElement('form');f.innerHTML='<input name="confirmed" value="80"><input name="date" value="'+t.request.plannedDeliveryDate+'"><input name="outcome" value="timeout">';erpSend(id,f)}''',eid)
    check('ERP timeout retains unknown task and one remote record',e('(id)=>erpFind(id).status==="Unknown result"&&Object.keys(D.erp.remote).length===1',eid))
    e('(id)=>erpLookup(id)',eid);e('(id)=>erpReconcile(id)',eid)
    check('partial ATP reconciliation conserves inventory and PO',e('()=>{let o=D.orders.find(x=>x.id==="PO-DEMO-008"),back=o.parts.find(x=>x.erpBackorder);return back.qty===20&&o.parts.find(p=>p.id==="PO-DEMO-008-F0").qty===80&&validateState(D)&&nMatchPlan(D).every(x=>x.pid!==back.id)}') and e('D.resources.reduce((a,r)=>a+nSourceTotal(D,r),0)')==stock)
    check('no duplicate ERP push on backorder',e('()=>{let o=D.orders.find(x=>x.id==="PO-DEMO-008"),p=o.parts.find(x=>x.erpBackorder),n=D.erp.tasks.length;fxPushOne(o.id,p.id);return D.erp.tasks.length===n}'))
    e('filter.v="V1";render()');check('frozen plan blocks writes',e('()=>{let before=JSON.stringify(D);erpMode("manual");return before===JSON.stringify(D)}'))
    # malicious imported user text is displayed as text, not markup
    e('filter.v="draft";D.plans[key("A","X1",0)].promo="<img src=x onerror=window.__xss=1>";filter.c="A";filter.s="X1";go("PSI Workspace")')
    check('promotion text HTML escaping',e('()=>!window.__xss&&!document.querySelector("img[src=x]")'))
    check('CSV formula injection guard',e('()=>csv([["=1+1",-5]]).startsWith("\\\"\'=1+1")'))
    corrupt=load(stored={'gtmos-demo-v080-20261203':'{bad'})
    check('invalid storage isolated, not overwritten',corrupt.evaluate('()=>!!loadWarning&&localStorage.getItem(KEY)==="{bad"&&validateState(D)'))
    check('no browser page exceptions',not errors)
    p.close();corrupt.close();b.close()
print(f'{len(checks)} browser regression checks passed')
