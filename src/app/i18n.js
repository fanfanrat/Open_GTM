/* Presentation-only localization. Business keys, data, handlers and exports stay canonical. */
const UI_LANG_KEY = 'gtmos-ui-language';
let uiLanguage = 'en';
try { if(localStorage.getItem(UI_LANG_KEY)==='zh-CN') uiLanguage='zh-CN'; } catch (_) {}
const uiOriginal = new WeakMap();
function uiTranslate(value) {
    if(uiLanguage!=='zh-CN'||typeof value!=='string') return value;
    const t=value.trim(); if(!t) return value;
    let out=Object.hasOwn(ZH_UI,t)?ZH_UI[t]:null;
    if(out===null){
        const rules=[
            [/^GTM OS Prototype 0\.8\.0 · Architecture Foundation · Synthetic France workspace · Planning cycle (.*?) · (.*?) · Updated (.*?) · Not connected to SAP$/,(_,cycle,version,time)=>`GTM OS 原型 0.8.0 · 架构基础 · 法国模拟工作区 · 计划周期 ${cycle} · ${uiTranslate(version)} · 更新 ${time} · 未连接 SAP`],
            [/^(.*?) frozen$/,(_,v)=>`${v} · 已冻结`],
            [/^(V\d+|TD-[\w-]+) · (Published|Trading simulation)$/,(_,id,st)=>`${id} · ${st==='Published'?'已发布':'操盘仿真'}`],
            [/^Stockout risk · (W\d+)$/,(_,w)=>`缺货风险 · ${w}`],
            [/^(.*?) · ([\d,]+) units projected net shortage$/,(_,scope,n)=>`${scope} · 预计净缺货 ${n} 台`],
            [/^([\d,]+) units projected net shortage$/,(_,n)=>`预计净缺货 ${n} 台`],
            [/^· (\d{4}-W\d+) → (\d{4}-W\d+) · (\d+\/\d+) lifecycle weeks have PSI data\. Full configured horizon covered\. Current W49 is a full-week forecast except reviewed channel\/SKU pairs with confirmed final actuals\.$/,(_,a,b,n)=>`· ${a} → ${b} · ${n} 个生命周期周有 PSI 数据。完整覆盖配置范围。W49 为整周预测，已确认最终实际的复盘组合除外。`],
            [/^Weekly gross SI request · shortage ([\d,]+)$/,(_,n)=>`周度 SI 总需求 · 缺口 ${n}`],
            [/^M\+(\d+) · (Jan|Feb|Mar)$/,(_,n,m)=>`M+${n} · ${uiTranslate(m)}`],
            [/^Units · (.+)$/,(_,w)=>`台数 · ${w}`],
            [/^(PO-[\w-]+) · ([\d,]+) units · (.+)$/,(_,id,n,detail)=>`${id} · ${n} 台 · ${uiTranslate(detail)}`],
            [/^Open risks: (\d+)$/,(_,n)=>`未结风险：${n}`],
            [/^PO × SKU · (\d+) matching fragments$/,(_,n)=>`PO × SKU · ${n} 条匹配交付行`],
            [/^(.*?) · (\d+) matched fragments$/,(_,s,n)=>`${s} · ${n} 条已匹配交付行`],
            [/^Matched ([\d,]+) · POD ([\d,]+) · Open ([\d,]+)$/,(_,a,b,c)=>`已匹配 ${a} · POD ${b} · 未结 ${c}`],
            [/^Record push \((\d+)\)$/,(_,n)=>`记录推单（${n}）`],
            [/^Lifecycle total target ([\d,]+)$/,(_,n)=>`生命周期总目标 ${n}`],
            [/^(€[\d,.]+) gross profit$/,(_,n)=>`${n} 毛利`],
            [/^Lag (\d+)(?: weeks?)?$/,(_,n)=>`提前 ${n} 周`],
            [/^(\d+) weeks?$/,(_,n)=>`${n} 周`],
            [/^([\d,]+) units$/,(_,n)=>`${n} 台`],
            [/^([\d,.]+) days of supply$/,(_,n)=>`${n} 天库存覆盖`],
            [/^([\d,.]+) days vs ([\d,.]+) target threshold$/,(_,n,k)=>`${n} 天 / 阈值 ${k} 天`],
            [/^([\d,]+) units of SI demand uncovered$/,(_,n)=>`${n} 台 SI 需求未覆盖`],
            [/^Queue (\d+) local mock tasks for review\?$/,(_,n)=>`将 ${n} 个本地模拟任务加入审核队列？`],
            [/^Record push for (\d+) fragments\? No ERP action will be sent\.$/,(_,n)=>`记录 ${n} 条交付行的推单？不会发送 ERP 操作。`],
            [/^Queue mock push \((\d+)\)$/,(_,n)=>`排队模拟推单（${n}）`],
            [/^([\d,]+) covered-week units$/,(_,n)=>`${n} 台（覆盖周）`],
            [/^([\d,]+) \/ ([\d,]+) units$/,(_,a,b)=>`${a} / ${b} 台`],
            [/^Baseline (.+)$/,(_,n)=>`基准 ${n}`],
            [/^Frozen headroom (.+)$/,(_,n)=>`冻结可用额度 ${n}`],
            [/^([\d,]+) · (Ready to Push|Not Due|Shortage)$/,(_,n,st)=>`${n} · ${uiTranslate(st)}`],
            [/^(\d+) candidate combinations tested; (\d+) feasible\. SO remains a forecast; incremental units are capped by modeled stock, baseline shortages are not silently erased\. No self-funded uplift\.$/,(_,n,f)=>`测试 ${n} 个候选组合；${f} 个可行。SO 仍是预测；增量受模型库存限制，不会隐去基准缺货，不依赖假设增量自我融资。`],
            [/^(\d{4}) business plan · monthly attainment · (.+)$/,(_,yr,sc)=>`${yr} 年经营计划 · 月度达成 · ${uiTranslate(sc)}`],
            [/^Operation rejected: (.*)$/,(_,s)=>`操作被拒绝：${s}`],
            [/^Baseline ([\d,]+) · Δ ([-+\d,]+)$/,(_,n,d)=>`基准 ${n} · 变化 ${d}`],
            [/^(Channel performance|Channel demand|Allocation matrix|Estimated gross margin|Weekly sales by channel and SKU|Supply request & forecast changes|Country → category → product|Monthly product performance|Candidate actions|Lifecycle trading sheet) · (.+)$/,(_,name,scope)=>`${uiTranslate(name)} · ${scope}`],
        ];
        for(const [re,fn] of rules){if(re.test(t)){out=t.replace(re,fn);break;}}
    }
    return out===null?value:value.replace(t,()=>out);
}
function uiLocalize(root) {
    if(!root)return;
    // Native controls without explicit value must keep their original value when a label changes.
    for(const o of root.querySelectorAll('option:not([value])')) o.value=o.value;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
        if(!node.parentElement||node.parentElement.closest('script,style,pre,code,textarea,[contenteditable], [data-no-i18n]'))continue;
        let saved=uiOriginal.get(node);
        let original=saved&&node.nodeValue===saved.display?saved.original:node.nodeValue;
        let display=uiTranslate(original);
        if(display!==node.nodeValue)node.nodeValue=display;
        uiOriginal.set(node,{original,display});
    }
    for(const el of root.querySelectorAll('[title],[placeholder],[aria-label]')){
        if(el.closest('[data-no-i18n]'))continue;
        let attrs=uiOriginal.get(el)||{};
        for(const name of ['title','placeholder','aria-label'])if(el.hasAttribute(name)){
            let current=el.getAttribute(name), saved=attrs[name], original=saved&&saved.display===current?saved.original:current;
            let display=uiTranslate(original); if(display!==current)el.setAttribute(name,display);
            attrs[name]={original,display};
        }
        uiOriginal.set(el,attrs);
    }
}
function applyUiLanguage(){
    document.documentElement.lang=uiLanguage;
    document.title=uiLanguage==='zh-CN'?'GTM OS | 供应与需求运营':'GTM OS | Product Lifecycle & Trading Preview';
    const picker=document.getElementById('ui-language');if(picker)picker.value=uiLanguage;
    uiLocalize(document.body);
}
function setUiLanguage(language){
    if(!['en','zh-CN'].includes(language))return;
    uiLanguage=language;
    try{localStorage.setItem(UI_LANG_KEY,language);}catch(_){}
    applyUiLanguage(); // No rerender: preserves entered fields, active tab, drawer and scroll position.
}
function uiConfirm(message){return window.confirm(uiTranslate(message));}
