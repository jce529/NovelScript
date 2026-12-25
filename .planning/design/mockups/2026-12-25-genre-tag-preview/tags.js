(()=>{
const G=['로맨스','로맨스판타지','판타지','현대판타지','무협','미스터리/스릴러','라이트노벨','대체역사','SF','스포츠','공포','드라마','기타'];
const T=['회귀','빙의','환생','성장','먼치킨','헌터','아카데미','복수','일상','힐링','전쟁','요리','궁중','계약관계','탐정'];
const W=[['달빛 아래 검객','무협','복수 성장'],['천 번째 회귀자','판타지','회귀 먼치킨 성장'],['탑을 부수는 요리사','현대판타지','헌터 요리'],['버려진 황녀의 두 번째 봄','로맨스판타지','회귀 궁중 복수'],['북부 대공의 계약 신부','로맨스판타지','빙의 계약관계 궁중'],['마탑의 막내 제자','판타지','환생 아카데미 성장'],['비 오는 날의 필사실','로맨스','일상 힐링'],['마지막 전선의 책사','대체역사','전쟁 회귀'],['검은 매화 탐정','미스터리/스릴러','탐정 복수'],['별을 줍는 정비공','SF','일상 성장'],['9회말의 귀환','스포츠','회귀 성장'],['고서점의 마법사','판타지','힐링 일상']];
const root=document.getElementById('tagdemo');if(!root)return;
const st=document.createElement('style');st.textContent=`
#tagdemo{background:#fff;color:#15141c;border:1px solid #d9d6ea;border-radius:12px;padding:16px;font-size:14px;line-height:1.4;text-align:left}
#tagdemo h4{font-size:18px;margin:0 0 12px}#tagdemo h5{font-size:13px;margin:14px 0 8px;color:#5a5868}
#tagdemo button{font:inherit;color:inherit;cursor:pointer;background:#fff;border:1px solid #d9d9e0;border-radius:10px;min-height:44px;padding:4px 6px}
#tagdemo button:focus-visible,#tagdemo input:focus-visible{outline:2px solid #4b32f0;outline-offset:2px}
#tagdemo .open{width:100%;display:flex;justify-content:space-between;align-items:center;padding:0 14px;font-weight:600}
#tagdemo .on{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;align-items:center}
#tagdemo .on button{border-color:#4b32f0;color:#4b32f0;background:#efedff;font-weight:600;padding:0 12px}
#tagdemo .on .all{background:#15141c;border-color:#15141c;color:#fff}#tagdemo .on .clr{border:0;background:none;color:#5a5868;font-weight:400;text-decoration:underline}
#tagdemo .dd{position:relative;margin-bottom:10px}#tagdemo .panel{position:absolute;z-index:2;inset:50px 0 auto;background:#fff;border:1px solid #d9d9e0;border-radius:12px;padding:12px;box-shadow:0 12px 32px #15141c33}#tagdemo .sc{max-height:380px;overflow-y:auto;padding:3px}#tagdemo{min-height:560px}
#tagdemo input{width:100%;height:44px;font:inherit;color:inherit;background:#fff;border:1px solid #d9d9e0;border-radius:10px;padding:0 12px}
#tagdemo .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;font-size:13px}
#tagdemo .grid [aria-pressed=true]{background:#4b32f0;border-color:#4b32f0;color:#fff;font-weight:600}
#tagdemo .done{width:100%;margin-top:12px;background:#4b32f0;border-color:#4b32f0;color:#fff;font-weight:600}
#tagdemo .sel{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}#tagdemo .sel span{border:1px solid #d9d9e0;border-radius:10px;height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 10px}
#tagdemo .cnt{color:#5a5868;font-size:13px;margin:14px 0 4px}#tagdemo .row{display:grid;grid-template-columns:28px minmax(0,1fr);gap:8px;padding:10px 0;border-top:1px solid #ececf1}#tagdemo .row strong{font-size:17px}#tagdemo .ti{font-weight:600}
#tagdemo .meta{display:flex;flex-wrap:wrap;gap:2px 8px;font-size:13px;color:#5a5868}#tagdemo .meta .hit{color:#4b32f0;font-weight:600}
#tagdemo .no{color:#5a5868;margin:12px 0 0}`;document.head.append(st);
let sel=[],open=false,q='';
const hits=()=>{const g=sel.filter(v=>G.includes(v)),t=sel.filter(v=>T.includes(v));return W.filter(w=>(!g.length||g.includes(w[1]))&&t.every(v=>w[2].split(' ').includes(v)))};
const el=(t,c,x,f)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;if(f)e.onclick=f;if(t==='button')e.type='button';return e};
const flip=v=>{sel=sel.includes(v)?sel.filter(x=>x!==v):[...sel,v];draw()};
function lists(box){box.replaceChildren();const m=a=>a.filter(v=>v.toLowerCase().includes(q.trim().toLowerCase()));let n=0;
 for(const [h,a] of [['장르',m(G)],['많이 쓰는 태그',m(T)]]){if(!a.length)continue;n+=a.length;box.append(el('h5','',h));const g=el('div','grid');for(const v of a){const b=el('button','',v,()=>flip(v));b.setAttribute('aria-pressed',sel.includes(v));g.append(b)}box.append(g)}
 if(!n)box.append(el('p','no','맞는 장르나 태그가 없어요.'))}
function draw(){const y=root.querySelector('.sc')?.scrollTop||0;root.replaceChildren(el('h4','','주간 랭킹'));
 const o=el('button','open','',()=>{open=!open;draw()});o.setAttribute('aria-expanded',open);o.append(el('span','',sel.length?`장르·태그 ${sel.length}개`:'장르·태그 전체'),el('span','',open?'▴':'▾'));const wrap=el('div','dd');wrap.append(o);root.append(wrap);
 const r=el('div','on');if(sel.length){for(const v of sel){const b=el('button','',v+' ×',()=>flip(v));b.setAttribute('aria-label',v+' 빼기');r.append(b)}r.append(el('button','clr','모두 지우기',()=>{sel=[];draw()}));root.append(r)}
 if(open){const p=el('div','panel'),i=el('input'),box=el('div');i.placeholder='장르나 태그 검색';i.setAttribute('aria-label','장르나 태그 검색');i.value=q;i.oninput=()=>{q=i.value;lists(box)};lists(box);const sc=el('div','sc');sc.append(i,box);p.append(sc,el('button','done',`작품 ${hits().length}개 보기`,()=>{open=false;draw()}));wrap.append(p)}
 const s=el('div','sel');for(const v of ['종합순','주간','연재 전체']){const x=el('span','',v);x.append(el('span','','▾'));x.lastChild.style.cssText='border:0;padding:0;height:auto';s.append(x)}root.append(s);
 const h=hits(),c=el('p','cnt',sel.length?`고른 조건에 맞는 작품 ${h.length}개`:`전체 작품 ${h.length}개`);c.setAttribute('role','status');root.append(c);
 if(!h.length)root.append(el('p','no','조건에 맞는 작품이 없어요. 태그를 하나 빼 보세요.'));
 const ol=el('div','list');h.forEach((w,i)=>{const d=el('div','row'),b=el('div');d.append(el('strong','',i+1),b);const m=el('div','meta');for(const v of [w[1],...w[2].split(' ')]){const k=el('span',sel.includes(v)?'hit':'',G.includes(v)?v:'#'+v);m.append(k)}b.append(el('div','ti',w[0]),m);ol.append(d)});root.append(ol);const z=root.querySelector('.sc');if(z)z.scrollTop=y}
draw();const a=document.getElementById('tagart'),l=document.getElementById('l');if(a&&l&&l.children[1])l.children[1].append(a)})();
