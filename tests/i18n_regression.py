"""Language regression: no translations reach the business state or control values."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    options={'headless':True,'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):options['executable_path']=os.environ['CHROMIUM_PATH']
    elif Path('/usr/bin/chromium').exists():options['executable_path']='/usr/bin/chromium'
    b=pw.chromium.launch(**options);p=b.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.evaluate('Object.defineProperty(window,"localStorage",{value:{data:{},getItem(k){return this.data[k]??null},setItem(k,v){this.data[k]=String(v)}}})')
    p.set_content((root/'index.html').read_text(encoding='utf-8'));e=p.evaluate
    def check(label,x):
        assert x,label;print('PASS',label)
    before=e('JSON.stringify(D)');metrics=e('JSON.stringify(GTMOS.getPSI())');
    e('setUiLanguage("zh-CN")')
    check('Chinese locale and preference',e('document.documentElement.lang==="zh-CN" && localStorage.getItem(UI_LANG_KEY)==="zh-CN"'))
    for name in e('navs.map(x=>x[0])'):
        e('(name)=>go(name)',name);check('Chinese page '+name,e('/[\\u3400-\\u9fff]/.test(document.querySelector("#app h1").textContent)'))
    check('switching and navigation do not alter business state',before==e('JSON.stringify(D)') and metrics==e('JSON.stringify(GTMOS.getPSI())'))
    e('go("Data Hub")');e('document.querySelector("#app textarea").value="Example PO / SKU"');v=e('document.querySelector("#app textarea").value');e('setUiLanguage("en")');check('typed input preserved and English restored',v==e('document.querySelector("#app textarea").value') and p.locator('#app h1').inner_text()=='Data Hub')
    e('go("PSI Workspace")');vals=e('[...document.querySelectorAll("#app select option")].map(o=>o.value)');e('setUiLanguage("zh-CN")');check('option values unchanged',vals==e('[...document.querySelectorAll("#app select option")].map(o=>o.value)'))
    e('go("Product Trading");TD.tab="simulate";render()');p.get_by_role('button',name='加载示例动作',exact=True).click();p.get_by_role('button',name='模拟全部动作',exact=True).click();check('Chinese trading simulation parity',e('TD.preview.after.so===27842 && TD.preview.spend===1567'))
    e('go("Order Tracker");erpMode("mock");fxDetail("PO-DEMO-008","PO-DEMO-008-F0")');p.get_by_role('button',name='排队模拟推单',exact=True).click();check('Chinese mock push queues original ERP operation',e('D.erp.tasks.length===1 && validateState(D)'))
    e('notify("Published versions are read-only. Switch to Live draft.",true)');check('localized toast','实时草稿' in p.locator('#toast').inner_text());check('no page errors',not errors);b.close()
