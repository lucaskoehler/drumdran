'use strict';
/* Oberfläche: Liste, Blätter, Eingabe, Kategorien, Aussehen. Rechnen und Layout stehen in core.js. */
{
const {L,R,UP,DN,LOOK,SIZES,NOTE,esc,toks,goodLook,groups,paginate,preview,svgOp,out,parse,convert,toText,schedule,newId}=Core;
const {api,savePdf,player}=Drum;
const $=i=>document.getElementById(i);
const icon=n=>`<svg class="i"><use href="#${n}"/></svg>`;

/* ---------- Mappe ---------- */
let look={...LOOK};
let songs=[],cats=[],pages=[],view='list',E=null;
/* Knopf zum Abspielen. Der Kreis darum füllt sich mit dem Fortschritt (siehe paintPlay). */
const playBtn=(key,title)=>`<button class="play" data-play="${esc(key)}" data-title="${esc(title)}" aria-label="${esc(title)} abspielen"><svg class="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20"/><circle class="p" cx="22" cy="22" r="20" pathLength="1"/></svg>${icon('play')}</button>`;
function listHtml(){
  if(!songs.length&&!cats.length)return '';
  return groups(songs,cats).map(({cat,songs:l})=>`<section class="card">${cats.length?`<div class="gh${cat?'':' rest'}">${icon(cat?'dir':'music')}<div><h2>${esc(cat?cat.name:'Ohne Kategorie')}</h2><small>${l.length===1?'1 Lied':l.length+' Lieder'}</small></div>${cat?`<button class="btn ghost" data-cat="${esc(cat.id)}" aria-label="Kategorie ${esc(cat.name)} bearbeiten">${icon('pencil')}</button>`:''}</div>`:''}<div class="list">${l.map(s=>`<div class="li">${playBtn(s.id,s.title)}<button class="go" data-edit="${esc(s.id)}"><b>${esc(s.title)}</b><small>${toks((s.rows.find(r=>toks(r.n).length)||{}).n).map(t=>/[1-7]/.test(t)?`<i class="${noteCls(t).slice(2)}">${t[0]}</i>`:noteTxt(t)).join(' ')}</small></button><button class="btn ghost" data-go="${esc(s.id)}" aria-label="${esc(s.title)} im Blatt zeigen">${icon('file')}</button></div>`).join('')||'<p class="none">Noch keine Lieder in dieser Kategorie.</p>'}</div></section>`).join('')
    +`<button class="btn newcat" data-newcat>${icon('folder')}Neue Kategorie</button>`;
}
const sheetsHtml=()=>pages.map((p,i)=>`<section class="card page"><svg viewBox="0 0 210 297" font-family="Lied,Helvetica,Arial,sans-serif">${p.cover?`<g class="song" role="button" tabindex="0" data-cat="${esc(p.cover.id)}" aria-label="Kategorie ${esc(p.cover.name)} bearbeiten"><rect width="210" height="297"/></g>`:''}${p.songs.map(s=>`<g class="song" role="button" tabindex="0" data-id="${esc(s.id)}" aria-label="${esc(s.title)} ändern"><rect x="${L-5}" y="${s.y-3}" width="${R-L+10}" height="${s.h+4}" rx="4"/></g>`).join('')}<g pointer-events="none">${p.ops.map(svgOp).join('')}</g></svg><div class="cap"><span>${esc(p.name)}</span><button class="btn ghost" data-page="${i}">${icon('printer')}Seite drucken</button></div></section>`).join('');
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
  paintPlay();
}
function reveal(id){
  const el=[...$('pages').querySelectorAll('[data-id],[data-go]')].find(e=>(e.dataset.id||e.dataset.go)===id);
  if(el)scrollTo(0,el.getBoundingClientRect().top+scrollY-130);
}
document.querySelector('header .seg').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(b&&ready&&b.dataset.v!==view){view=b.dataset.v;draw();scrollTo(0,0)}});
$('pages').addEventListener('click',e=>{
  const q=k=>e.target.closest(`[data-${k}]`)?.dataset;
  let d;
  if(d=q('play')){const s=songs.find(s=>s.id===d.play);if(s)play(s.id,s.rows)}
  else if(d=q('page'))print([+d.page]);
  else if(d=q('edit'))edit(d.edit);
  else if(d=q('go')){view='sheets';draw();reveal(d.go)}
  else if(d=q('cat'))catDialog(cats.find(c=>c.id===d.cat));
  else if(q('newcat'))catDialog(null);
  else if(d=q('id'))edit(d.id);
});
$('pages').addEventListener('keydown',e=>{const g=e.target.closest('.song');if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();g.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});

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
  modeUi();paintPlay();
}
function modeUi(){
  $('ed').classList.toggle('text',E.mode==='text');
  document.querySelectorAll('[data-m]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===E.mode));
  if(E.mode==='text'){$('ta').value=E.text;textUi()}else drawRows();
}
function textUi(){
  const bad=E.text.split(/\n/).findIndex(l=>/[089]/.test(l)&&NOTE.test(l.replace(/[089]/g,'1')));
  $('hint').className='hint'+(bad<0?'':' bad');
  $('hint').textContent=bad<0?'Der Liedtext kommt unter die Zahlen. Eine Leerzeile davor macht eine Überschrift.'
    :`Zeile ${bad+1} enthält 0, 8 oder 9. Es gehen nur die Zahlen 1 bis 7.`;
  $('prev').innerHTML=preview(parse(E.text).map(r=>({n:r.n.join(' '),t:r.t})),look);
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
  $('cat').innerHTML='<option value="">Ohne Kategorie</option>'+cats.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')+'<option value="+">Neue Kategorie …</option>';
  $('cat').value=cats.some(c=>c.id===E.cat)?E.cat:'';
}
$('cat').addEventListener('change',async()=>{
  if($('cat').value==='+'){const id=await catDialog(null,true);if(!E)return;if(id){E.cat=id;E.dirty=true}catOptions()}
  else{E.cat=$('cat').value;E.dirty=true}
});
function catDialog(c,nameOnly){
  $('cdh').textContent=c?'Kategorie bearbeiten':'Neue Kategorie';$('cname').value=c?c.name:'';$('cdel').hidden=!c;
  $('csongs').innerHTML=nameOnly||!songs.length?'':'<h3>Lieder in dieser Kategorie</h3>'+songs.map(s=>{const o=cats.find(x=>x.id===s.cat);return `<label class="chk"><input type="checkbox" value="${esc(s.id)}"${c&&s.cat===c.id?' checked':''}><span>${esc(s.title)}</span>${o&&o!==c?`<small>${esc(o.name)}</small>`:''}</label>`}).join('');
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
        if(!c||c.name!==name)await api.put('cats/'+k,{name,pos:c?c.pos:Date.now()});
        for(const x of $('csongs').querySelectorAll('input')){
          const s=songs.find(s=>s.id===x.value);if(!s)continue;
          const was=!!c&&s.cat===c.id;
          if(x.checked!==was)await api.patch('songs/'+s.id,{cat:x.checked?k:''});
        }
        id=k;$('cd').close();if(ready&&!nameOnly)draw();
      }catch{toast('Die Kategorie konnte nicht vollständig gespeichert werden. Bitte noch einmal versuchen.')}
      $('cok').disabled=false;
    };
    $('cdel').onclick=async()=>{
      if(!await ask('Kategorie löschen?',`Die Lieder aus „${c.name}“ bleiben erhalten und stehen dann unter „Ohne Kategorie“.`,'Löschen'))return;
      try{await api.del('cats/'+c.id);$('cd').close()}catch{toast('Die Kategorie konnte nicht gelöscht werden.')}
    };
  });
}

/* ---------- Aussehen ---------- */
const COL=[['#0a0a0a','Schwarz'],['#737373','Grau'],['#dc2626','Rot'],['#ea580c','Orange'],['#15803d','Grün'],['#0e7490','Türkis'],['#1d4ed8','Blau'],['#7e22ce','Lila'],['#db2777','Pink']];
function lookUi(){
  $('lprev').innerHTML=preview([{n:"5, 6, 1 2 3 | 5 1' 2' 3'",t:'So sehen die Zahlen auf dem Blatt aus'}],look);
  $('lbody').innerHTML=[['hi','Punkt oben (hohe Töne)'],['mid','Ohne Punkt'],['lo','Punkt unten (tiefe Töne)']].map(([k,h])=>{
    const own=!COL.some(c=>c[0]===look[k]);
    return `<h3>${h}</h3><div class="sw">${COL.map(([c,n])=>`<button style="background:${c}" data-lk="${k}" data-c="${c}" aria-label="${n}" aria-pressed="${look[k]===c}"></button>`).join('')}<label class="${own?'on':''}" style="background:${own?look[k]:'conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#3b82f6,#a855f7,#ef4444)'}"><input type="color" id="c-${k}" data-lk="${k}" value="${look[k]}" aria-label="Eigene Farbe"></label></div>`}).join('')
    +`<h3>Größe der Zahlen</h3><div class="seg three">${SIZES.map(([z,n])=>`<button data-z="${z}" aria-pressed="${look.size===z}">${n}</button>`).join('')}</div><h3>App</h3><div class="seg">${[['light','sun','Hell'],['dark','moon','Dunkel']].map(([m,i,n])=>`<button data-mode="${m}" aria-pressed="${look.mode===m}">${icon(i)}${n}</button>`).join('')}</div>`;
}
$('lookb').onclick=()=>{lookUi();openQuiet($('look'))};
$('lbody').addEventListener('click',e=>{const d=e.target.closest('button')?.dataset;if(!d)return;if(d.c)look[d.lk]=d.c;else if(d.mode){look.mode=d.mode;applyMode()}else look.size=+d.z;lookUi()});
$('lbody').addEventListener('change',e=>{if(e.target.type==='color'){look[e.target.dataset.lk]=e.target.value;lookUi()}});
$('lreset').onclick=()=>{look={...LOOK,mode:look.mode};lookUi()};
$('lok').onclick=()=>$('look').close();
$('look').addEventListener('close',async()=>{
  if(ready)draw();
  try{await api.put('look',look)}catch{toast('Das Aussehen konnte nicht gespeichert werden.')}
});

/* ---------- Lied eingeben ---------- */
const noteCls=t=>t==='|'||t==='-'?'n sep':'n'+(t[1]==="'"?' hi':t[1]===','?' lo':' mid');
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
  E={mode:'text',text:toText(rows),cat:s?s.cat:'',id:s?id:null,pos:s?s.pos:null,title:s?s.title:'',rows,on:0,at:s?rows[0].n.length:0,dirty:false};
  show();
}
function show(){
  $('edh').textContent=E.id?'Lied ändern':'Neues Lied';
  $('title').value=E.title;$('del').hidden=!E.id;
  $('ed').classList.remove('typing');
  $('edplay').innerHTML=playBtn(edKey(),'Lied');
  catOptions();modeUi();openQuiet($('ed'));$('body').scrollTop=0;paintPlay();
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
$('ed').addEventListener('focusin',e=>$('ed').classList.toggle('typing',e.target.matches('input,textarea')));
$('ed').addEventListener('focusout',e=>{if(!e.relatedTarget?.matches?.('input,textarea'))$('ed').classList.remove('typing')});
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
const shut=()=>{if(E.dirty||!E.id)player.stop();E=null;$('ed').close()};
async function leave(){if(!E.dirty||await ask('Änderungen verwerfen?','Das Lied wurde noch nicht gespeichert.','Verwerfen'))shut()}
$('close').onclick=leave;
$('ed').addEventListener('cancel',e=>{e.preventDefault();leave()});
$('save').onclick=async()=>{
  const title=E.title.trim(),rows=(E.mode==='text'?parse(E.text):E.rows).map(r=>({n:r.n.join(' '),t:r.t.trim()})).filter(r=>r.n||r.t);
  if(!title){toast('Gib dem Lied noch einen Titel.');return $('title').focus()}
  if(!rows.some(r=>r.n))return toast('Tippe noch die Zahlen des Lieds ein.');
  const isNew=!E.id,id=E.id||newId('l');
  $('save').disabled=true;
  try{await api.put('songs/'+id,{title,rows,cat:E.cat||'',pos:E.pos??Date.now()});shut();
    toast('Gespeichert');
    if(isNew)setTimeout(()=>reveal(id),300);
  }catch{toast('Das Lied konnte nicht gespeichert werden. Bitte noch einmal versuchen.')}
  $('save').disabled=false;
};
$('del').onclick=async()=>{
  if(!await ask('Lied löschen?',`„${E.title}“ wird endgültig aus der Mappe entfernt.`,'Löschen'))return;
  try{await api.del('songs/'+E.id);player.stop();shut();toast('Gelöscht')}catch{toast('Das Lied konnte nicht gelöscht werden.')}
};
$('add').onclick=()=>edit();

/* ---------- Abspielen ---------- */
const edKey=()=>E.id||'neu';
const edRows=()=>(E.mode==='text'?parse(E.text):E.rows).map(r=>({n:r.n.join(' ')}));
function play(key,rows){
  const plan=schedule(rows);
  if(!plan.total)return toast('Hier gibt es noch keine Zahlen zum Abspielen.');
  player.toggle(key,plan).catch(()=>toast('Der Ton konnte nicht gestartet werden. Bitte noch einmal tippen.'));
}
$('edplay').addEventListener('click',()=>{document.activeElement?.blur();play(edKey(),edRows())});
/* Wer beim Abspielen etwas ändert, hört sonst noch die alte Fassung */
for(const [id,ev] of [['ta','input'],['keys','click'],['rows','click']])$(id).addEventListener(ev,e=>{
  if(E&&(ev==='input'||e.target.closest('[data-k],[data-rm]'))&&player.state().key===edKey())player.stop();
});
/* Knöpfe, Kreise und die gerade klingende Zahl nachführen */
let lastNow=null;
function paintPlay(){
  const s=player.state();
  for(const b of document.querySelectorAll('[data-play]')){
    const mine=b.dataset.play===s.key,on=mine&&s.playing;
    if(b.classList.contains('on')!==on||!b.dataset.set){
      b.dataset.set=1;b.classList.toggle('on',on);
      b.querySelector('use').setAttribute('href',on?'#pause':'#play');
      b.setAttribute('aria-label',b.dataset.title+(on?' anhalten':' abspielen'));
    }
    b.classList.toggle('part',mine);
    b.querySelector('.p').style.strokeDashoffset=mine?1-s.progress:1;
  }
  const at=E&&$('ed').open&&s.key===edKey()&&s.index>=0
    ?document.querySelectorAll(E.mode==='text'?'#prev text[text-anchor=middle]':'#rows .n:not(.sep)')[s.index]:null;
  for(const n of document.querySelectorAll('.now'))if(n!==at)n.classList.remove('now');
  if(at&&!at.classList.contains('now')){
    at.classList.add('now');
    // nur mitscrollen, wenn eine neue Zeile beginnt
    const y=E.mode==='text'?at.getAttribute('y'):at.closest('.row').dataset.i;
    if(y!==lastNow){lastNow=y;at.scrollIntoView({block:'nearest'})}
  }
  if(!at)lastNow=null;
}
player.onChange(paintPlay);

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
  ready=true;$('add').disabled=false;draw();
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
