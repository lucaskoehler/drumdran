'use strict';
/* Oberfläche: Liste, Blätter, Eingabe, Kategorien, Aussehen. Rechnen und Layout stehen in core.js. */
{
const {inCat,sticker,kidInk,NO_STICKER,L,R,UP,DN,LOOK,SIZES,NOTE,esc,toks,goodLook,groups,paginate,preview,svgOp,out,parse,convert,toText,syllables,countNotes,language,newId}=Core;
const {api,savePdf}=Drum;
const $=i=>document.getElementById(i);
const icon=n=>`<svg class="i"><use href="#${n}"/></svg>`;

/* ---------- Mappe ---------- */
let look={...LOOK};
let songs=[],cats=[],pages=[],view='list',E=null;
const gripHtml=(id,name)=>`<button class="grip" data-grip="${esc(id)}" aria-label="${esc(name)} verschieben" title="Zum Verschieben ziehen">${icon('grip')}</button>`;
function listHtml(){
  if(!songs.length&&!cats.length)return '';
  return groups(songs,cats).map(({cat,songs:l})=>`<section class="card" data-in="${esc(cat?cat.id:'')}">${cats.length?`<div class="gh${cat?'':' rest'}">${cat?gripHtml(cat.id,'Kategorie '+cat.name):icon('music')}<h2>${esc(cat?cat.name:'Ohne Kategorie')}</h2>${cat?`<button class="btn ghost" data-cat="${esc(cat.id)}" aria-label="Kategorie ${esc(cat.name)} bearbeiten">${icon('pencil')}</button>`:''}</div>`:''}<div class="list">${l.map(s=>`<div class="li">${gripHtml(s.id,s.title)}<button class="go" data-edit="${esc(s.id)}"><b>${esc(s.title)}</b><small>${toks((s.rows.find(r=>toks(r.n).length)||{}).n).map(t=>/[1-7]/.test(t)?`<i class="${noteCls(t).slice(2)}">${t[0]}</i>`:noteTxt(t)).join(' ')}</small></button><button class="btn ghost" data-go="${esc(s.id)}" aria-label="${esc(s.title)} im Blatt zeigen">${icon('file')}</button></div>`).join('')||'<p class="none">Noch keine Lieder in dieser Kategorie.</p>'}</div></section>`).join('')
    +`<button class="btn newcat" data-newcat>${icon('folder')}Neue Kategorie</button>`;
}
const sheetsHtml=()=>pages.map((p,i)=>`<section class="card page" data-in="${esc(p.cover?p.cover.id:p.cat)}"><svg viewBox="0 0 210 297" font-family="Lied,Helvetica,Arial,sans-serif">${p.cover?`<g class="song" role="button" tabindex="0" data-cat="${esc(p.cover.id)}" aria-label="Kategorie ${esc(p.cover.name)} bearbeiten"><rect width="210" height="297"/></g>`:''}${p.songs.map(s=>`<g class="song" role="button" tabindex="0" data-id="${esc(s.id)}" aria-label="${esc(s.title)} ändern"><rect x="${L-5}" y="${s.y-3}" width="${R-L+10}" height="${s.h+4}" rx="4"/></g>`).join('')}<g pointer-events="none">${p.ops.map(svgOp).join('')}</g></svg><div class="cap"><span>${esc(p.name)}</span><button class="btn ghost" data-page="${i}" aria-label="${esc(p.name)} drucken" title="Seite drucken">${icon('printer')}</button></div></section>`).join('');
function tint(){for(const k of['hi','mid','lo'])document.documentElement.style.setProperty('--'+k,look[k]==='#0a0a0a'?'currentColor':`light-dark(${look[k]},color-mix(in oklab,${look[k]},white 45%))`)}
function applyMode(){document.documentElement.dataset.mode=look.mode;try{localStorage.setItem('modus',look.mode)}catch{}}
try{if(localStorage.getItem('modus')==='dark')look.mode='dark'}catch{}
applyMode();
function draw(){
  tint();applyMode();
  pages=paginate(songs,cats,look);
  $('pdf').disabled=!pages.length;
  document.querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===view));
  $('pages').innerHTML=(view==='list'?listHtml():sheetsHtml())||`<div class="empty">${icon('music')}<p>Die Mappe ist noch leer. Lege mit „Neues Lied“ los.</p></div>`;
}
/* Steht ein Lied mehrfach da, gilt die Stelle in der genannten Kategorie */
function reveal(id,cat){
  const all=[...$('pages').querySelectorAll('[data-id],[data-go]')].filter(e=>(e.dataset.id||e.dataset.go)===id);
  const el=all.find(e=>e.closest('[data-in]').dataset.in===cat)||all[0];
  if(el)scrollTo(0,el.getBoundingClientRect().top+scrollY-130);
}
document.querySelector('header .seg').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(b&&ready&&b.dataset.v!==view){view=b.dataset.v;draw();scrollTo(0,0)}});
$('pages').addEventListener('click',e=>{
  const q=k=>e.target.closest(`[data-${k}]`)?.dataset;
  let d;
  if(d=q('page'))print([+d.page]);
  else if(d=q('edit'))edit(d.edit);
  else if(d=q('go')){const k=q('in').in;view='sheets';draw();reveal(d.go,k)}
  else if(d=q('cat'))catDialog(cats.find(c=>c.id===d.cat));
  else if(q('newcat'))catDialog(null);
  else if(d=q('id'))edit(d.id);
});
$('pages').addEventListener('keydown',e=>{const g=e.target.closest('.song');if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();g.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});

/* ---------- Reihenfolge ---------- */
/* Gilt sofort in der Ansicht, der Server zieht nach. Die Blätter entstehen aus derselben Reihenfolge. */
async function setOrder(isCat,cat,ids){
  const old=[songs,cats],at=new Map(ids.map((id,i)=>[id,i+1]));
  if(isCat)cats=cats.map(c=>({...c,pos:at.get(c.id)??c.pos})).sort((a,b)=>a.pos-b.pos);
  else songs=songs.map(s=>!at.has(s.id)?s:cat?{...s,cats:{...s.cats,[cat]:at.get(s.id)}}:{...s,pos:at.get(s.id)}).sort((a,b)=>a.pos-b.pos);
  draw();
  try{await api.put('order',isCat?{cats:ids}:{cat,songs:ids})}
  catch{[songs,cats]=old;if(!drag)draw();toast('Die Reihenfolge konnte nicht gespeichert werden.')}
}
/* Was ein Griff bewegt: ein Lied innerhalb seiner Kategorie oder eine ganze Kategorie */
function gripOf(g){
  const li=g.closest('.li'),card=g.closest('.card'),el=li||card;
  const all=li?[...card.querySelectorAll('.li')]:[...$('pages').querySelectorAll('.card')].filter(c=>c.dataset.in);
  return{isCat:!li,cat:card.dataset.in,el,all,i:all.indexOf(el),ids:all.map(e=>e.querySelector('[data-grip]').dataset.grip)};
}
const moved=(ids,from,to)=>{const l=[...ids];l.splice(to,0,...l.splice(from,1));return l};
let drag=null;
$('pages').addEventListener('pointerdown',e=>{
  const g=e.target.closest('[data-grip]');if(!g||drag||e.button)return;
  g.setPointerCapture(e.pointerId);
  drag={...gripOf(g),g,id:e.pointerId,y:e.clientY,y0:e.clientY,on:false};
});
function lift(){
  const d=drag,p=$('pages'),top=d.el.getBoundingClientRect().top;
  d.on=true;p.classList.add('moving');d.el.classList.add('lifted');
  if(d.isCat){
    // Kategorien klappen beim Ziehen zu, die gezogene bleibt dabei unter dem Finger
    p.classList.add('folded');
    scrollBy(0,d.el.getBoundingClientRect().top-top);
    const gap=top-d.el.getBoundingClientRect().top;
    if(gap>0)p.style.paddingTop=gap+'px';
  }
  d.box=d.all.map(e=>{const r=e.getBoundingClientRect();return{t:r.top+scrollY,h:r.height}});
  d.from=d.y0+scrollY;d.to=d.i;
  d.min=$('pages').previousElementSibling.getBoundingClientRect().bottom;d.max=document.querySelector('.bar').getBoundingClientRect().top;
  const tick=()=>{
    if(drag!==d)return;
    // am Rand weiterscrollen
    const v=d.y<d.min+50?(d.y-d.min-50)/5:d.y>d.max-50?(d.y-d.max+50)/5:0;
    if(v){scrollBy(0,Math.max(-14,Math.min(14,v)));place()}
    requestAnimationFrame(tick);
  };
  tick();
}
function place(){
  const d=drag,b=d.box,me=b[d.i],last=b.at(-1),size=me.h+(d.isCat?16:0);
  const dy=Math.max(b[0].t-me.t,Math.min(last.t+last.h-me.t-me.h,d.y+scrollY-d.from)),top=me.t+dy,end=top+me.h;
  d.el.style.transform=`translateY(${dy}px)`;d.to=d.i;
  d.all.forEach((el,j)=>{
    if(j===d.i)return;
    const mid=b[j].t+b[j].h/2,s=j>d.i&&end>mid?-1:j<d.i&&top<mid?1:0;
    d.to-=s;el.style.transform=s?`translateY(${s*size}px)`:'';
  });
}
$('pages').addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  drag.y=e.clientY;
  if(!drag.on&&Math.abs(drag.y-drag.y0)>4)lift();
  if(drag.on)place();
});
function drop(e){
  const d=drag;if(d?.id!==e.pointerId)return;
  drag=null;if(!d.on){if(d.late)draw();return}
  const top=d.el.getBoundingClientRect().top,p=$('pages');
  p.classList.remove('moving','folded');p.style.paddingTop='';
  if(e.type==='pointerup'&&d.to!==d.i)setOrder(d.isCat,d.cat,moved(d.ids,d.i,d.to));else draw();
  if(d.isCat)scrollBy(0,gripFor(d.isCat,d.cat,d.ids[d.i]).closest('.card').getBoundingClientRect().top-top);
}
$('pages').addEventListener('pointerup',drop);
$('pages').addEventListener('pointercancel',drop);
const gripFor=(isCat,cat,id)=>[...$('pages').querySelectorAll('[data-grip]')].find(g=>g.dataset.grip===id&&!g.closest('.li')===isCat&&g.closest('.card').dataset.in===cat);
/* Mit der Tastatur: Pfeiltasten auf dem Griff */
$('pages').addEventListener('keydown',e=>{
  const g=e.target.closest('[data-grip]'),s={ArrowUp:-1,ArrowDown:1}[e.key];if(!g||!s||drag)return;
  e.preventDefault();
  const o=gripOf(g),to=o.i+s;if(to<0||to>=o.ids.length)return;
  setOrder(o.isCat,o.cat,moved(o.ids,o.i,to));gripFor(o.isCat,o.cat,o.ids[o.i])?.focus();
});

/* ---------- PDF ---------- */
let ttf=null;
const loadTtf=()=>Promise.all(['fonts/lied-500.ttf','fonts/lied-800.ttf'].map(async f=>{
  const q=await fetch(f);if(!q.ok)throw 0;const b=new Uint8Array(await q.arrayBuffer());let t='';
  for(let i=0;i<b.length;i+=8192)t+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(t)})).then(x=>ttf=x).catch(()=>{});
function makePdf(which){
  const d=new jspdf.jsPDF({unit:'mm',format:'a4'}),F=ttf?'Lied':'helvetica';
  if(ttf)['normal','bold'].forEach((w,i)=>{d.addFileToVFS(w+'.ttf',ttf[i]);d.addFont(w+'.ttf','Lied',w)});
  which.forEach((n,i)=>{
    if(i)d.addPage();
    for(const o of pages[n].ops){
      if(o.k==='t'){d.setFont(F,o.b?'bold':'normal');d.setFontSize(o.s*72/25.4);d.setTextColor(o.c);d.text(o.v,o.x,o.y,{align:o.mid?'center':o.end?'right':'left'})}
      else if(o.k==='c'){d.setFillColor(o.c);d.circle(o.x,o.y,o.r,'F')}
      else{d.setDrawColor(o.c);d.setLineWidth(o.w);d.line(o.x1,o.y1,o.x2,o.y2)}
    }
  });
  return d.output('blob');
}
async function print(which){
  if(!window.jspdf)return toast('Die PDF-Funktion konnte nicht geladen werden. Bitte Seite neu laden.');
  const name=which.length===1&&pages.length>1?`Drum und Dran ${pages[which[0]].name.replace(/[^\p{L}\d ._-]/gu,'')}.pdf`:'Drum und Dran.pdf';
  try{await savePdf(makePdf(which),name)}
  catch{toast('Das PDF konnte nicht gespeichert werden. Bitte noch einmal versuchen.')}
}
$('pdf').onclick=()=>print(pages.map((_,i)=>i));

function setMode(m){
  if(m===E.mode)return;
  if(m==='text')E.text=toText(E.rows);
  else{E.rows=parse(E.text);if(!E.rows.length)E.rows=[{n:[],t:''}];E.on=0;E.at=E.rows[0].n.length}
  E.mode=m;
  modeUi();
}
function modeUi(){
  $('ed').classList.toggle('text',E.mode==='text');
  document.querySelectorAll('[data-m]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===E.mode));
  if(E.mode==='text'){$('ta').value=E.text;textUi()}else drawRows();
}
function textUi(){
  const bad=E.text.split(/\n/).findIndex(l=>/[089]/.test(l)&&NOTE.test(l.replace(/[089]/g,'1')));
  const rows=parse(E.text),lang=language(rows);
  // erste Zeile, deren Silben nicht zu den Zahlen passen
  const off=rows.map(r=>({t:r.t,n:countNotes(r.n)})).find(r=>r.n&&r.t&&!syllables(r.t,r.n,lang).fit);
  $('hint').className='hint'+(bad<0?'':' bad');
  $('hint').textContent=bad>=0?`Zeile ${bad+1} enthält 0, 8 oder 9. Es gehen nur die Zahlen 1 bis 7.`
    :off?`„${off.t}“ hat ${off.n===1?'1 Zahl':off.n+' Zahlen'}, erkannt ${syllables(off.t,off.n,lang).count===1?'wurde 1 Silbe':'wurden '+syllables(off.t,off.n,lang).count+' Silben'}. Hilf mit Al-le nach, oder mit wer_ für eine Silbe auf zwei Zahlen.`
    :'Der Liedtext kommt unter die Zahlen, die Silben ordnen sich von selbst zu. Eine Leerzeile davor macht eine Überschrift.';
  $('prev').innerHTML=preview(rows.map(r=>({n:r.n.join(' '),t:r.t})),look,kidsOn());
}
$('ta').addEventListener('input',e=>{
  const ta=e.target,v=ta.value;
  if(!e.isComposing&&(e.inputType==='insertFromPaste'||/[•↑↓]/.test(v))){
    const neu=convert(v);
    if(neu!==v){const c=convert(v.slice(0,ta.selectionStart)).length;ta.value=neu;ta.setSelectionRange(c,c);if(/[•↑↓]/.test(v))toast('Text umgewandelt')}
  }
  E.text=ta.value;E.dirty=true;textUi()});
document.querySelector('#body .seg').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(b)setMode(b.dataset.m)});
/* Punkt an der Zahl vor dem Cursor oder an allen markierten Zahlen setzen; nochmal tippen entfernt ihn */
function dot(mk){
  const ta=$('ta'),v=ta.value,comb=c=>c===UP||c===DN;let a=ta.selectionStart,b=ta.selectionEnd;const one=a===b,c0=a;
  if(one){
    let i=a;while(i>0&&(v[i-1]===' '||comb(v[i-1])))i--;
    if(!/[1-7]/.test(v[i-1]||'')){i=a;while(v[i]===' ')i++;i++}
    if(!/[1-7]/.test(v[i-1]||''))return toast('Setze den Cursor hinter eine Zahl oder markiere mehrere.');
    a=i-1;b=i;
  }else if(comb(v[a]))a--;
  while(comb(v[b]))b++;
  const seg=v.slice(a,b),ns=seg.match(/[1-7][\u0307\u0323]*/g);
  if(!ns)return toast('Markiere mindestens eine Zahl.');
  const off=ns.every(n=>n.includes(mk)),neu=seg.replace(/([1-7])[\u0307\u0323↑↓'’´]*/g,(_,d)=>d+(off?'':mk));
  ta.setRangeText(neu,a,b,'end');
  if(one){const c=c0>=b?c0+neu.length-seg.length:a+neu.length;ta.setSelectionRange(c,c)}else ta.setSelectionRange(a,a+neu.length);
  E.text=ta.value;E.dirty=true;textUi();ta.focus({preventScroll:true});
}
for(const [i,m] of [['dotup',UP],['dotdn',DN]]){$(i).addEventListener('mousedown',e=>e.preventDefault());$(i).onclick=()=>dot(m)}

/* ---------- Kategorien ---------- */
function catOptions(){
  $('cats').innerHTML=cats.map(c=>`<button class="chip" data-c="${esc(c.id)}">${icon('check')}<span>${esc(c.name)}</span></button>`).join('')+`<button class="chip new" data-c="+">${icon('plus')}<span>Neue Kategorie</span></button>`;
  catMarks();
}
function catMarks(){
  for(const b of $('cats').querySelectorAll('[data-c]:not(.new)'))b.setAttribute('aria-pressed',inCat(E,b.dataset.c));
  kidsUi();
}
/* Neu in einer Kategorie heißt ans Ende. Aus und wieder an behält den alten Platz. */
const setCat=(id,on)=>{if(on)E.cats[id]=E.was[id]??Date.now();else delete E.cats[id];E.dirty=true};
$('cats').addEventListener('click',async e=>{
  const k=e.target.closest('[data-c]')?.dataset.c;if(!k)return;
  if(k!=='+'){setCat(k,!inCat(E,k));return catMarks()}
  const id=await catDialog(null,true);if(!E)return;
  if(id)setCat(id,true);
  catOptions();
});
/* Kindermodus: am Lied selbst oder über die Kategorie. Haben ihn alle Kategorien des Lieds, ist der Schalter hier fest an. */
const kidsCats=()=>{const l=cats.filter(c=>inCat(E,c.id)),k=l.filter(c=>c.kids);return{some:k,all:l.length>0&&k.length===l.length}};
const kidsOn=()=>E.kids||kidsCats().all;
function kidsUi(){
  const {some,all}=kidsCats();
  $('kids').checked=kidsOn();$('kids').disabled=all;
  $('kidsh').textContent=all?'Über die Kategorie eingeschaltet':some.length&&!E.kids?`Nur in ${some.map(c=>`„${c.name}“`).join(', ')} an`:'Zahlen in farbigen Kreisen';
  $('ed').classList.toggle('kids',kidsOn());
  if(E.mode==='text')textUi();
}
$('kids').addEventListener('change',e=>{E.kids=e.target.checked;E.dirty=true;kidsUi()});
function catDialog(c,nameOnly){
  $('cdh').textContent=c?'Kategorie bearbeiten':'Neue Kategorie';$('cname').value=c?c.name:'';$('ckids').checked=!!c?.kids;$('cdel').hidden=!c;
  $('csongs').innerHTML=nameOnly||!songs.length?'':'<h3>Lieder in dieser Kategorie</h3>'+songs.map(s=>`<label class="chk"><input type="checkbox" value="${esc(s.id)}"${c&&inCat(s,c.id)?' checked':''}><span>${esc(s.title)}</span></label>`).join('');
  if(c)openQuiet($('cd'));else $('cd').showModal();
  $('cd').scrollTop=0;
  return new Promise(res=>{
    let id=null;$('cd').onclose=()=>res(id);
    $('cno').onclick=()=>$('cd').close();
    $('cname').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();nameOnly?$('cok').click():e.target.blur()}};
    $('cok').onclick=async()=>{
      const name=$('cname').value.trim();
      if(!name){toast('Gib der Kategorie einen Namen.');return $('cname').focus()}
      const k=c?c.id:newId('k');$('cok').disabled=true;
      try{
        if(!c||c.name!==name||!!c.kids!==$('ckids').checked)await api.put('cats/'+k,{name,kids:$('ckids').checked,pos:c?c.pos:Date.now()});
        for(const x of $('csongs').querySelectorAll('input')){
          const s=songs.find(s=>s.id===x.value);if(!s)continue;
          const was=!!c&&inCat(s,c.id);
          if(x.checked!==was)await api.patch('songs/'+s.id,{cat:k,pos:x.checked?Date.now():null});
        }
        id=k;$('cd').close();if(ready&&!nameOnly)draw();
      }catch{toast('Die Kategorie konnte nicht vollständig gespeichert werden. Bitte noch einmal versuchen.')}
      $('cok').disabled=false;
    };
    $('cdel').onclick=async()=>{
      if(!await ask('Kategorie löschen?',`Die Lieder aus „${c.name}“ bleiben erhalten. Was in keiner anderen Kategorie ist, steht dann unter „Ohne Kategorie“.`,'Löschen'))return;
      try{await api.del('cats/'+c.id);$('cd').close()}catch{toast('Die Kategorie konnte nicht gelöscht werden.')}
    };
  });
}

/* ---------- Aussehen ---------- */
/* Die 15 Zungen von oben gesehen, Radius der Trommel = 100: Ton, Lage der Zahl, halbe Breite.
   Jede Zunge ist innen rund und nach außen offen, die große in der Mitte nach unten. */
const TONGUES=[["3'",0,-77,11],["2'",-58,-51,11],['2',-24,-51,12],['3',21,-53,12],["1'",57,-52,11],['7',-54,-17,13],['1',52,-18,13],['3,',0,-14,20],
  ['7,',-75,12,11],['6',75,9,11],['5,',-45,31,12],['6,',45,29,12],['5',-35,66,11],['4',0,54,16],['4,',37,66,11]];
const toneKey=t=>t[1]==="'"?'hi':t[1]===','?'lo':'mid';
function drumSvg(){
  const f=n=>n.toFixed(1);
  return `<svg class="drum" viewBox="-110 -110 220 220" role="img" aria-label="Trommel mit den Farben der drei Tongruppen"><circle class="rope" r="106"/><circle class="body" r="100"/>${TONGUES.map(([t,x,y,w])=>{
    const mid=t==='3,'||t==='4',r=Math.hypot(x,y),dx=mid?0:x/r,dy=mid?1:y/r,len=t==='3,'?42:93-r;
    // Punkt u nach außen, v quer dazu
    const at=(u,v)=>f(x+dx*u-dy*v)+' '+f(y+dy*u+dx*v);
    return `<g class="t-${toneKey(t)}"><path d="M${at(len,-w*1.12)}L${at(0,-w)}A${w} ${w} 0 0 0 ${at(0,w)}L${at(len,w*1.12)}"/><text x="${x}" y="${y+5}">${t[0]}</text>${sticker(t)?`<circle class="dot" cx="${at(len-2.5,0).split(' ')[0]}" cy="${at(len-2.5,0).split(' ')[1]}" r="4.6" style="fill:${sticker(t)}"/>`:''}${t[1]?`<circle cx="${x}" cy="${t[1]==="'"?y-8.6:y+8.8}" r="1.7"/>`:''}</g>`}).join('')}</svg>`;
}
/* Einmal aufbauen und danach nur Werte ändern: Wird das Farbfeld neu erzeugt, schließt sich die Farbauswahl */
$('lbody').innerHTML=drumSvg()
  +`<p class="hint drumh">Farbpunkte: Aufkleber für den Kindermodus</p><div class="tones">${[['hi','Hohe Töne','Punkt oben'],['mid','Mittlere Töne','ohne Punkt'],['lo','Tiefe Töne','Punkt unten']].map(([k,h,n])=>`<label class="tone"><span>${h}<small>${n}</small></span><i class="t-${k}"></i><input type="color" id="c-${k}" data-lk="${k}" aria-label="Farbe für ${h}, ${n}"></label>`).join('')}</div>`
  +`<h3>Größe der Zahlen auf dem Blatt</h3><div class="seg three">${SIZES.map(([z,n])=>`<button data-z="${z}">${n}</button>`).join('')}</div><div id="lprev"></div>`
  +`<h3>App</h3><div class="seg">${[['light','sun','Hell'],['dark','moon','Dunkel']].map(([m,i,n])=>`<button data-mode="${m}">${icon(i)}${n}</button>`).join('')}</div>`;
function lookUi(){
  for(const k of['hi','mid','lo']){$('lbody').style.setProperty('--t-'+k,look[k]);if($('c-'+k).value!==look[k])$('c-'+k).value=look[k]}
  for(const b of $('lbody').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.mode?b.dataset.mode===look.mode:+b.dataset.z===look.size);
  $('lprev').innerHTML=preview([{n:"5, 6, 1 2 3 | 5 1' 2' 3'",t:''}],look);
}
$('lookb').onclick=()=>{lookUi();openQuiet($('look'));$('look').scrollTop=0};
$('lbody').addEventListener('click',e=>{const d=e.target.closest('button')?.dataset;if(!d)return;if(d.mode){look.mode=d.mode;applyMode()}else look.size=+d.z;lookUi()});
$('lbody').addEventListener('input',e=>{if(e.target.type==='color'){look[e.target.dataset.lk]=e.target.value;lookUi()}});
$('lreset').onclick=()=>{look={...LOOK,mode:look.mode};lookUi()};
$('lok').onclick=()=>$('look').close();
$('look').addEventListener('close',async()=>{
  if(ready)draw();
  try{await api.put('look',look)}catch{toast('Die Einstellungen konnten nicht gespeichert werden.')}
});

/* ---------- Text für Chatbots ---------- */
$('infob').onclick=()=>{openQuiet($('info-d'));$('info-d').scrollTop=0;$('prompt').scrollTop=0};
$('ino').onclick=()=>$('info-d').close();
$('icopy').onclick=async()=>{
  const p=$('prompt');let ok=false;
  try{await navigator.clipboard.writeText(p.value);ok=true}
  // ohne HTTPS gibt es die Zwischenablage nicht, dann über die Markierung
  catch{p.focus();p.setSelectionRange(0,p.value.length);try{ok=document.execCommand('copy')}catch{}}
  toast(ok?'Kopiert':'Kopieren ging nicht. Der Text ist markiert, kopiere ihn von Hand.');
};

/* ---------- Lied eingeben ---------- */
const noteCls=t=>t==='|'||t==='-'?'n sep':'n'+(t[1]==="'"?' hi':t[1]===','?' lo':' mid')+' k'+(sticker(t)?t[0]:0);
const noteTxt=t=>t==='-'?'–':t[0];
const keyName=t=>t==='|'?'Trennstrich':t==='-'?'Klingen lassen':t[0]+(t[1]==="'"?' hoch':t[1]===','?' tief':'');
// die 15 Zungen der Trommel: tief 3 bis 7 (E3 bis H3), Mitte 1 bis 7, hoch 1 bis 3 (C5 bis E5)
const keysHtml=l=>l.split(' ').map(t=>`<button class="${noteCls(t).slice(2)}" data-k="${t}" aria-label="${keyName(t)}">${noteTxt(t)}</button>`).join('');
$('keys').innerHTML=keysHtml("1' 2' 3' | -")+`<button class="w" data-k="enter">${icon('enter')}Zeile</button>`+keysHtml('1 2 3 4 5 6 7 3, 4, 5, 6, 7,')
  +`<button class="w" data-k="back" aria-label="Letzte Zahl löschen">${icon('back')}</button><p>| trennt Gruppen, – lässt den Ton klingen</p>`;

function edit(id){
  const s=songs.find(x=>x.id===id);
  const rows=s?s.rows.map(r=>({n:toks(r.n),t:r.t||''})):[{n:[],t:''}];
  if(!rows.length)rows.push({n:[],t:''});
  E={mode:'text',text:toText(rows),cats:{...s?.cats},was:{...s?.cats},kids:!!s?.kids,id:s?id:null,pos:s?s.pos:null,title:s?s.title:'',rows,on:0,at:s?rows[0].n.length:0,dirty:false};
  show();
}
function show(){
  $('edh').textContent=E.id?'Lied ändern':'Neues Lied';
  $('title').value=E.title;$('del').hidden=!E.id;
  $('ed').classList.remove('typing');
  catOptions();modeUi();openQuiet($('ed'));$('body').scrollTop=0;
}
function notesHtml(i){
  const r=E.rows[i],on=i===E.on,c='<span class="cur"></span>';
  return (on&&E.at===0?c:'')+(r.n.length?r.n.map((t,j)=>`<span class="${noteCls(t)}" data-j="${j}">${noteTxt(t)}</span>${on&&E.at===j+1?c:''}`).join(''):'<span class="ph">Zahlen antippen</span>');
}
function drawRows(){
  $('rows').innerHTML=E.rows.map((r,i)=>`<div class="row${i===E.on?' on':''}" data-i="${i}"><div class="notes" role="button" tabindex="0" aria-label="Zahlen in Zeile ${i+1}">${notesHtml(i)}</div><div class="lyr"><input id="lyr${i}" autocomplete="off" maxlength="160" placeholder="Liedtext (optional)" aria-label="Liedtext Zeile ${i+1}" value="${esc(r.t)}">${E.rows.length>1?`<button class="btn ghost" data-rm aria-label="Zeile ${i+1} löschen">${icon('trash')}</button>`:''}</div></div>`).join('');
}
/* nur die Zahlen neu zeichnen, damit ein Textfeld nie den Fokus verliert */
function mark(){
  [...$('rows').children].forEach((el,i)=>{el.classList.toggle('on',i===E.on);el.firstChild.innerHTML=notesHtml(i)});
}
const see=()=>$('rows').children[E.on]?.scrollIntoView({block:'nearest'});
$('rows').addEventListener('click',e=>{
  const row=e.target.closest('.row');if(!row)return;const i=+row.dataset.i;
  if(e.target.closest('[data-rm]')){E.rows.splice(i,1);E.on=Math.min(E.on,E.rows.length-1);E.at=E.rows[E.on].n.length;E.dirty=true;return drawRows()}
  if(e.target.closest('.notes')){const n=e.target.closest('[data-j]');E.on=i;E.at=n?+n.dataset.j+1:E.rows[i].n.length;mark()}
});
$('rows').addEventListener('input',e=>{E.rows[+e.target.closest('.row').dataset.i].t=e.target.value;E.dirty=true});
$('rows').addEventListener('focusin',e=>{if(e.target.matches('input')){E.on=+e.target.closest('.row').dataset.i;E.at=E.rows[E.on].n.length;mark()}});
$('title').addEventListener('input',e=>{E.title=e.target.value;E.dirty=true});
const FIELD='input:not([type=checkbox]),textarea';
$('ed').addEventListener('focusin',e=>$('ed').classList.toggle('typing',e.target.matches(FIELD)));
$('ed').addEventListener('focusout',e=>{if(!e.relatedTarget?.matches?.(FIELD))$('ed').classList.remove('typing')});
$('ed').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();e.target.blur()}});
$('keys').addEventListener('click',e=>{
  const k=e.target.closest('[data-k]')?.dataset.k;if(!k)return;
  const r=E.rows[E.on];E.dirty=true;
  if(k==='enter'){E.rows.splice(E.on+1,0,{n:r.n.splice(E.at),t:''});E.on++;E.at=0;drawRows();return see()}
  if(k==='back'){
    if(E.at>0)r.n.splice(--E.at,1);
    else if(!r.n.length&&!r.t&&E.rows.length>1){E.rows.splice(E.on,1);E.on=Math.max(0,E.on-1);E.at=E.rows[E.on].n.length;drawRows();return see()}
  }else r.n.splice(E.at++,0,k);
  mark();see();
});
const shut=()=>{E=null;$('ed').close()};
async function leave(){if(!E.dirty||await ask('Änderungen verwerfen?','Das Lied wurde noch nicht gespeichert.','Verwerfen'))shut()}
$('close').onclick=leave;
$('ed').addEventListener('cancel',e=>{e.preventDefault();leave()});
$('save').onclick=async()=>{
  const title=E.title.trim(),rows=(E.mode==='text'?parse(E.text):E.rows).map(r=>({n:r.n.join(' '),t:r.t.trim()})).filter(r=>r.n||r.t);
  if(!title){toast('Gib dem Lied noch einen Titel.');return $('title').focus()}
  if(!rows.some(r=>r.n))return toast('Tippe noch die Zahlen des Lieds ein.');
  const isNew=!E.id,id=E.id||newId('l');
  $('save').disabled=true;
  try{await api.put('songs/'+id,{title,rows,cats:E.cats,kids:!!E.kids,pos:E.pos??Date.now()});shut();
    toast('Gespeichert');
    if(isNew)setTimeout(()=>reveal(id),300);
  }catch{toast('Das Lied konnte nicht gespeichert werden. Bitte noch einmal versuchen.')}
  $('save').disabled=false;
};
$('del').onclick=async()=>{
  if(!await ask('Lied löschen?',`„${E.title}“ wird endgültig aus der Mappe entfernt${cats.filter(c=>inCat(E,c.id)).length>1?', auch aus allen Kategorien':''}.`,'Löschen'))return;
  try{await api.del('songs/'+E.id);shut();toast('Gelöscht')}catch{toast('Das Lied konnte nicht gelöscht werden.')}
};
$('add').onclick=()=>edit();

/* ---------- Kleine Helfer ---------- */
/* Fenster öffnen, ohne dass ein Textfeld den Fokus bekommt und die Tastatur aufgeht */
function openQuiet(d){
  if(d.open)return;
  const c=[...d.children];
  c.forEach(e=>e.inert=true);d.showModal();c.forEach(e=>e.inert=false);
}
function ask(h,p,y){
  $('askh').textContent=h;$('askp').textContent=p;$('yes').textContent=y;$('yes').className='btn red';$('ask').returnValue='';$('ask').showModal();
  return new Promise(r=>{$('yes').onclick=()=>$('ask').close('ja');$('no').onclick=()=>$('ask').close('');$('ask').onclose=()=>r($('ask').returnValue==='ja')});
}
let tt;function toast(s){const t=$('toast');t.textContent=s;try{t.hidePopover()}catch{}try{t.showPopover()}catch{}clearTimeout(tt);tt=setTimeout(()=>{try{t.hidePopover()}catch{}},3200)}

/* ---------- Start ---------- */
let ready=false;
api.onData(d=>{
  songs=d.songs;cats=d.cats;
  if(!$('look').open)look=goodLook(d.look);
  ready=true;$('add').disabled=false;if(drag)drag.late=true;else draw();
  if(E&&$('ed').open&&!$('cd').open)catOptions();
});
async function start(){
  loadTtf();
  // erst mit der echten Schrift messen, sonst brechen Zeilen anders um als im PDF
  await Promise.race([Promise.all([500,800].map(w=>document.fonts.load(w+' 16px Lied'))).catch(()=>{}),new Promise(f=>setTimeout(f,2500))]);
  try{await api.load()}
  catch{if(!ready)$('pages').innerHTML='<div class="empty">Der Server antwortet nicht. Die Lieder erscheinen, sobald er wieder erreichbar ist.</div>'}
  api.watch();
}
start();
}
