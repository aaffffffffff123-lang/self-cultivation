// Only translate at the point where players see or hear a string.
const GameLocale = (() => {
  const tags = ['ko','en','ja','zh-Hans','zh-Hant'];
  const key = document.currentScript.dataset.game + '.language';
  const originals = new WeakMap(), attributes = new WeakMap(), cache = new Map();
  let preference = 'auto';
  try { const value=localStorage.getItem(key); if(tags.includes(value)) preference=value; } catch {}
  function match(tag) {
    const parts = String(tag).toLowerCase().split(/[-_]/);
    if(parts[0] === 'zh'){
      if(parts.includes('hans')) return 'zh-Hans';
      if(parts.includes('hant') || parts.some(p=>['tw','hk','mo'].includes(p))) return 'zh-Hant';
      return 'zh-Hans';
    }
    return tags.includes(parts[0]) ? parts[0] : null;
  }
  function resolve() {return preference !== 'auto' ? preference : [...(navigator.languages||[]),navigator.language].map(match).find(Boolean)||'ko';}
  let language = resolve();
  document.documentElement.lang=language;
  const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  // Match complete game phrases first. Longer phrases win over short units and labels.
  const phrases=Object.keys(gameMessages).filter(k=>!k.includes('{')).sort((a,b)=>b.length-a.length);
  const words=new RegExp(phrases.map(escape).join('|'),'g');
  const templates=Object.keys(gameMessages).filter(k=>k.includes('{0}')).map(k=>{
    const parts=k.split(/(\{\d+\})/);
    const pattern=parts.map((v,i)=>i%2===0?escape(v):/^(일|원|건|회|가지|개)/.test(parts[i+1])?'([\\d,.+-]+)':'(.+?)').join('');
    return {key:k,re:new RegExp('^'+pattern+'$'),length:k.replace(/\{\d+\}/g,'').length};
  }).sort((a,b)=>b.length-a.length);
  const nameSlots=new Set(['「{0}」 외모를 보관함에서 삭제할까요?','{0} 외모','{0} 불러오기','{0} 삭제']);
  function translate(raw) {
    if(language==='ko' || typeof raw!=='string' || !/[가-힣]/.test(raw)) return raw;
    const col=tags.indexOf(language)-1;
    if(Object.hasOwn(gameMessages,raw))return gameMessages[raw][col];
    if(cache.has(raw))return cache.get(raw);
    let result;
    if(raw!==raw.trim())result=raw.replace(raw.trim(),()=>translate(raw.trim()));
    else {
      for(const {key,re} of templates){
        const m=re.exec(raw);if(!m)continue;
        result=gameMessages[key][col].replace(/\{(\d+)\}/g,(_,i)=>nameSlots.has(key)?m[1+Number(i)]:translate(m[1+Number(i)]));
        break;
      }
      if(result===undefined && raw.includes('\n')) result=raw.split('\n').map(translate).join('\n');
      if(result===undefined) {
        // Format won amounts before composing bank receipts, notices, and control labels.
        let formatted=raw.replace(/([+-]?[\d,]+(?:\.\d+)?)\s*(만 원|원)/g,(_,n,unit)=>{
          const v=Number(n.replaceAll(',',''))*(unit==='원'?1:10000);
          return language==='en' ? (v<0?'−':'')+'₩'+Math.abs(v).toLocaleString('en-US') : n+(unit==='만 원'?({ja:'万ウォン','zh-Hans':'万韩元','zh-Hant':'萬韓元'})[language]:({ja:'ウォン','zh-Hans':'韩元','zh-Hant':'韓元'})[language]);
        });
        // The input here is built-in copy. User names and authored dialogue bypass this path.
        result=formatted.replace(words,k=>gameMessages[k][col]);
      }
    }
    if(cache.size>=768)cache.clear();cache.set(raw,result);return result;
  }
  function text(el,value,verbatim=false) {
    const raw=String(value??'');
    let node=el;
    if(el.nodeType!==3){
      if(el.childNodes.length!==1 || el.firstChild.nodeType!==3)el.replaceChildren(document.createTextNode(''));
      node=el.firstChild;
    }
    const out=verbatim?raw:translate(raw);
    if(node.data!==out)node.data=out;
    if(verbatim)originals.set(node,null);
    else if(/[가-힣]/.test(raw))originals.set(node,raw);
    else originals.delete(node);
  }
  function source(node){
    if(!node)return '';
    return node.nodeType===3 ? originals.get(node)??node.data : Array.from(node.childNodes,source).join('');
  }
  function attr(el,k,v){
    let memo=attributes.get(el);if(!memo)attributes.set(el,memo={});
    memo[k]=v;el.setAttribute(k,translate(v));
  }
  function localize(root) {
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:n=>
      n.nodeType===1 && (['SCRIPT','STYLE','TEMPLATE','TEXTAREA'].includes(n.tagName)||n.hasAttribute('data-verbatim'))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
    let n;while(n=walker.nextNode()){
      if(n.nodeType===3){
        if(originals.get(n)===null)continue;
        const raw=originals.get(n)??n.data;if(/[가-힣]/.test(raw))text(n,raw);
      }else{
        if(n.matches('select[data-game-language]'))n.value=preference;
        for(const k of ['aria-label','title','alt','placeholder','content']){
          const raw=attributes.get(n)?.[k]??n.getAttribute(k);if(raw&&/[가-힣]/.test(raw))attr(n,k,raw);
        }
      }
    }
  }
  function html(el,value){el.innerHTML=value;localize(el);}
  function refresh(){
    const next=resolve();if(next!==language){
      language=next;cache.clear();document.documentElement.lang=next;
      localize(document.documentElement);window.dispatchEvent(new Event('game-language'));
    }
    for(const s of document.querySelectorAll('select[data-game-language]'))s.value=preference;
  }
  document.addEventListener('change',e=>{
    if(!e.target.matches('select[data-game-language]'))return;
    preference=e.target.value;
    try{if(preference==='auto')localStorage.removeItem(key);else localStorage.setItem(key,preference);}catch{}
    refresh();
  });
  window.addEventListener('languagechange',refresh);
  window.addEventListener('storage',e=>{if(e.key!==key&&e.key!==null)return;preference=tags.includes(e.newValue)?e.newValue:'auto';refresh();});
  return {translate,text,source,attr,html,localize,get language(){return language;},get speechTag(){return ({ko:'ko-KR',en:'en-US',ja:'ja-JP','zh-Hans':'zh-CN','zh-Hant':'zh-TW'})[language];},
    voices(all){const exact=all.filter(v=>match(v.lang)===language);return exact.length?exact:all.filter(v=>v.lang.split(/[-_]/)[0]===language.split('-')[0]);}};
})();
