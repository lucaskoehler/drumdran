'use strict';
/*
 * Kern von Drum und Dran, ohne Zugriff auf die Seite: Schreibweise der Töne, Umwandeln von
 * eingefügtem Text und das Layout der A4-Blätter. Läuft im Browser (window.Core) und in Node (Tests).
 */
(function(root){
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
/* Ein Lied: {title, pos, cat, rows:[{n:"5, 1 2 | 1' -", t:"Liedtext"}]}
   Töne: 5, = tief   1 = Mitte   1' = hoch   | = Trennstrich   - = klingen lassen */
const UP='\u0307',DN='\u0323';   // Punkt oben / unten im Textfeld
const valid=/^([1-7][,']?|\||-)$/;
const toks=n=>String(n||'').split(/\s+/).filter(t=>valid.test(t));
const clean=s=>String(s||'').normalize('NFC').replace(/[^\x20-\x7e\xa1-\xff–—‘’‚“”„…•€]/g,'');

/* ---------- Seitenlayout in mm: gilt für Vorschau und PDF ---------- */
const LOOK={hi:'#0a0a0a',mid:'#0a0a0a',lo:'#0a0a0a',size:1,mode:'light'};
const SIZES=[[.86,'Klein'],[1,'Mittel'],[1.2,'Groß']];
const goodLook=v=>{const o={...LOOK};for(const k of['hi','mid','lo'])if(/^#[0-9a-f]{6}$/i.test(v?.[k]))o[k]=v[k];if(SIZES.some(z=>z[0]===v?.size))o.size=v.size;if(v?.mode==='dark')o.mode='dark';return o};
const colOf=(t,look)=>t[1]==="'"?look.hi:t[1]===','?look.lo:look.mid;
const L=25,R=195,TOP=18,BOT=283,GAP=9;       // links Platz für die Lochung
const NUM=5.8,LYR=3.9,HEAD=6.2,SLOT=7.2,BAR=5;
/* Textbreite: im Browser misst die echte Schrift, ohne Browser (Tests) genügt eine Schätzung */
let measure=(s,bold)=>s.length*(bold?.62:.56);
if(typeof document!=='undefined'){
  const cx=document.createElement('canvas').getContext('2d');
  measure=(s,bold)=>{cx.font=`${bold?800:500} 100px Lied,Helvetica,Arial,sans-serif`;return cx.measureText(s).width/100};
}
const width=(s,size,b)=>measure(s,b)*size;
function wrap(s,size,b){
  const out=[];let l='';
  for(const w of clean(s).split(/\s+/)){const t=l?l+' '+w:w;if(l&&width(t,size,b)>R-L){out.push(l);l=w}else l=t}
  if(l)out.push(l);return out;
}
const slot=(t,look)=>(t==='|'?BAR:SLOT)*look.size;
/* Zeichen einer Zeile auf Druckzeilen verteilen, möglichst an den Trennstrichen */
function noteLines(items){
  const groups=[];let g=[];
  for(const it of items){g.push(it);if(it.t==='|'){groups.push(g);g=[]}}
  if(g.length)groups.push(g);
  const out=[];let l=[],w=0;
  for(const gr of groups){
    const gw=gr.reduce((a,it)=>a+it.w,0);
    if(l.length&&w+gw>R-L){out.push(l);l=[];w=0}
    for(const it of gr){if(w+it.w>R-L){out.push(l);l=[];w=0}l.push(it);w+=it.w}
  }
  if(l.length)out.push(l);return out;
}

/* ---------- Silben ----------
   Getrennt wird nach gesungenen Silben (O-fen, nicht nur Ofen), deshalb eigene Regeln statt eines
   Trennwörterbuchs. Verwendet wird das Ergebnis nur, wenn es genau zur Anzahl der Zahlen passt. */
const VOWEL=/[aeiouyäöüàáâèéêìíòóôùú]/;
const TWO={de:/^(ie|ei|ai|au|eu|äu|ee|aa|oo|ey|ay)/,en:/^(ie|ei|ai|au|eu|ee|oo|ey|ay|ou|ea|oa|oy|oi)/};
function splitWord(word,lang){
  const lo=word.toLowerCase(),nuclei=[];
  for(let i=0;i<lo.length;i++){
    if(!VOWEL.test(lo[i])||(lo[i]==='u'&&lo[i-1]==='q')||(lo[i]==='y'&&VOWEL.test(lo[i+1]||'')&&!VOWEL.test(lo[i-1]||'')))continue;
    const n=TWO[lang].test(lo.slice(i))?2:1;
    nuclei.push([i,i+n]);i+=n-1;
  }
  // Englisch: stummes e am Ende (like, rides), aber nicht in little oder rises
  if(lang==='en'&&nuclei.length>1&&/[^aeiouy]e[sd]?[^a-z]*$/.test(lo)&&!/[^aeiouy]les?[^a-z]*$/.test(lo)&&!/([sxz]|ch|sh|[cg])es[^a-z]*$/.test(lo)&&!/[td]ed[^a-z]*$/.test(lo))nuclei.pop();
  const cuts=[];
  for(let k=1;k<nuclei.length;k++){
    const a=nuclei[k-1][1],b=nuclei[k][0],mid=lo.slice(a,b);
    // Was zur nächsten Silbe gehört: ein Konsonant oder eine feste Verbindung
    let on=(mid.match(/(sch|ch|ck|ph|th|qu|[bdfgkpt]r|[bfgkp]l|[a-zß])$/)||[''])[0];
    if(on.length===2&&on[1]==='l'&&/^l(ich|ein|ing|os)/.test(lo.slice(b-1)))on='l';
    if(lang==='en'&&/[bcdfgkptz]l$/.test(mid)&&/^e[sd]?[^a-z]*$/.test(lo.slice(b)))on=mid.slice(-2);   // lit-tle, jin-gle
    cuts.push(b-on.length);
  }
  const out=[];let from=0;for(const c of cuts){out.push(word.slice(from,c));from=c}
  out.push(word.slice(from));return out;
}
/* Liedtext auf n Zahlen verteilen. Ergebnis je Zahl: {s: Silbe, hy: Wort geht weiter} oder null, wenn es
   nicht passt. Von Hand: "-" trennt im Wort, "_" hält die Silbe über eine weitere Zahl. */
function tryFit(text,lang,deep){
  const out=[];
  for(const w of clean(text).split(/\s+/).filter(Boolean)){
    if(!/[\p{L}…_]/u.test(w)){if(out.length)out.at(-1).s+=' '+w;continue}   // einzelne Satzzeichen
    const given=/[\p{L}]-[\p{L}]/u.test(w)||w.includes('_');
    let parts=given?w.split(/(?<=[\p{L}_])-(?=[\p{L}])/u):lang?splitWord(w,lang):[w];
    if(given&&deep)parts=parts.flatMap(p=>splitWord(p,lang));   // Bi-Ba-Butzemann
    parts.forEach((p,i)=>{
      const s=p.replace(/_/g,''),hold=(p.match(/_/g)||[]).length;
      if(s||!out.length)out.push({s,hy:i<parts.length-1});
      for(let k=0;k<hold;k++)out.push({s:'',hy:false});
    });
  }
  return out;
}
/* Sprache des ganzen Lieds, damit englische Regeln keine deutsche Zeile zurechtbiegen */
const EN=new Set('the and you to of is are was what how when we my me she he they with for all oh happy like this that your our'.split(' '));
const DE=new Set('der die das und ich du ist ein eine nicht im den dem mit wir sie er es zu auf von so sind war dein mein'.split(' '));
function language(rows){
  let n=0;
  for(const r of rows||[])for(const w of String(r.t||'').toLowerCase().match(/\p{L}+/gu)||[])n+=EN.has(w)?1:DE.has(w)||/[äöüß]/.test(w)?-1:0;
  return n>0?'en':'de';
}
function syllables(text,n,lang='de'){
  if(!n||!String(text||'').trim())return{fit:null,count:0};
  // zuerst gelten die Trennungen von Hand, der Rest automatisch; zuletzt nur die von Hand
  const tries=[tryFit(text,lang),tryFit(text,lang,true),...(/[\p{L}]-[\p{L}]|_/u.test(text)?[tryFit(text,'')]:[])];
  return{fit:tries.find(t=>t.length===n)||null,count:tries[0].length};
}
const countNotes=ts=>ts.filter(t=>/[1-7]/.test(t)).length;
/* Zeichen mit Breite und Silbe. Breite Silben schieben die Zahlen auseinander. */
function layoutRow(ts,text,look,lang){
  const {fit}=syllables(text,countNotes(ts),lang);let i=0;
  return{fit:!!fit,items:ts.map(t=>{
    const it={t,w:slot(t,look)};
    if(fit&&/[1-7]/.test(t)){Object.assign(it,fit[i++]);it.sw=width(it.s,LYR,0);it.w=Math.max(it.w,it.sw+(it.hy?2.6:1.6))}
    return it;
  })};
}
function blocks(s,look){
  const out=[],lang=language(s.rows);
  wrap(s.title||'Ohne Titel',HEAD,1).forEach((t,i,a)=>out.push({h:i===a.length-1?9:7.5,ops:[{k:'t',x:L,y:5,s:HEAD,b:1,c:'#0a0a0a',v:t}]}));
  for(const r of s.rows||[]){
    const ts=toks(r.n),ops=[];let y=ts.length?0:1.4;
    const z=look.size,{fit,items}=layoutRow(ts,r.t,look,lang);
    for(const line of noteLines(items)){
      let x=L-1.9*z;const base=y+6.6*z;
      const h=(line.some(it=>it.t[1]===',')?9.8:8.8)*z;   // Platz für den Punkt unten
      line.forEach(({t,w,s,sw,hy},i)=>{
        const m=x+w/2,c=colOf(t,look);x+=w;
        if(t==='|')ops.push({k:'l',x1:m,y1:base-4.6*z,x2:m,y2:base+.6*z,w:.3,c:'#a3a3a3'});
        else if(t==='-')ops.push({k:'l',x1:m-1.6*z,y1:base-2*z,x2:m+1.6*z,y2:base-2*z,w:.45,c:'#737373'});
        else{ops.push({k:'t',x:m,y:base,s:NUM*z,b:1,c,v:t[0],mid:1});
          if(t[1])ops.push({k:'c',x:m,y:t[1]==="'"?base-5.5*z:base+1.5*z,r:.55*z,c})}
        if(s)ops.push({k:'t',x:m,y:y+h+3.2,s:LYR,c:'#525252',v:s,mid:1});
        if(hy){   // Trennstrich in der Mitte bis zur nächsten Silbe
          const n=line.slice(i+1).findIndex(o=>o.s),gap=n<0?0:line.slice(i+1,i+1+n).reduce((a,o)=>a+o.w,0);
          const to=n<0?x:x+gap+(line[i+1+n].w-line[i+1+n].sw)/2;
          ops.push({k:'t',x:(m+sw/2+to)/2,y:y+h+3.2,s:LYR,c:'#525252',v:'-',mid:1});
        }
      });
      y+=h+(fit?4.8:0);
    }
    if(!fit)for(const t of wrap(String(r.t||'').replace(/_/g,''),LYR,!ts.length)){ops.push({k:'t',x:L,y:y+3.2,s:LYR,b:!ts.length,c:ts.length?'#525252':'#0a0a0a',v:t});y+=4.8}
    if(ops.length)out.push({h:y+(ts.length?1.6:.4),ops});
  }
  return out;
}
/* Jede Kategorie beginnt auf einem neuen Blatt und zählt ihre Seiten selbst.
   Darin gilt die Eingabe-Reihenfolge: Neues kommt ans Ende, alte Blätter bleiben gültig. */
function groups(songs,cats){
  const g=cats.map(c=>({cat:c,songs:songs.filter(s=>s.cat===c.id)})),ids=new Set(cats.map(c=>c.id));
  const rest=songs.filter(s=>!ids.has(s.cat));
  if(rest.length)g.push({cat:null,songs:rest});
  return g;
}
/* Deckblatt: nur der Name, mittig auf dem Blatt */
function cover(cat){
  const name=clean(cat.name)||'Kategorie',ops=[];let z=18;
  while(z>7&&Math.max(...name.split(/\s+/).map(w=>width(w,z,1)))>R-L)z-=.5;
  const ls=wrap(name,z,1),lh=z*1.15,y0=148.5-(ls.length-1)*lh/2+z*.35;
  ls.forEach((v,i)=>ops.push({k:'t',x:(L+R)/2,y:y0+i*lh,s:z,b:1,c:'#0a0a0a',v,mid:1}));
  return{songs:[],ops,cover:cat,name:cat.name+', Deckblatt'};
}
function paginate(songs,cats,look){
  const all=[];
  for(const {cat,songs:list} of groups(songs,cats)){
    if(cat)all.push(cover(cat));
    const pages=[];let p=null,y=0;
    const open=()=>{p={songs:[],ops:[]};pages.push(p);y=TOP};
    for(const s of list){
      const bs=blocks(s,look),h=bs.reduce((a,b)=>a+b.h,0);
      if(!p)open();
      else if(y+GAP+h>BOT)open();
      else{p.ops.push({k:'l',x1:L,y1:y+GAP/2-1,x2:R,y2:y+GAP/2-1,w:.2,c:'#d4d4d4'});y+=GAP}
      let a={id:s.id,title:s.title,y,h:0};p.songs.push(a);
      for(const b of bs){
        if(y+b.h>BOT&&y>TOP){open();a={id:s.id,title:s.title,y,h:0};p.songs.push(a)}
        for(const o of b.ops)p.ops.push(shift(o,y));
        y+=b.h;a.h+=b.h;
      }
    }
    pages.forEach((p,i)=>{
      p.name=(cat?cat.name+', ':cats.length?'Ohne Kategorie, ':'')+'Seite '+(i+1);
      if(cat)p.ops.push({k:'t',x:R,y:12,s:3.6,c:'#525252',v:clean(cat.name),end:1});
      p.ops.push({k:'t',x:L,y:288,s:3,c:'#737373',v:'Punkt oben: hoher Ton  •  Punkt unten: tiefer Ton  •  Strich –: klingen lassen'},
        {k:'t',x:R,y:288,s:3,c:'#737373',v:'Seite '+(i+1),end:1});
      all.push(p);
    });
  }
  return all;
}
const shift=(o,y)=>'y1'in o?{...o,y1:o.y1+y,y2:o.y2+y}:{...o,y:o.y+y};
/* Ausschnitt eines Blatts als Vorschau */
function preview(rows,look){
  const bs=blocks({title:'x',rows},look).slice(1);let y=3;const ops=[];
  for(const b of bs){for(const o of b.ops)ops.push(shift(o,y));y+=b.h}
  return bs.length?`<svg class="prev" viewBox="${L-6} 0 ${Math.max(100,Math.min(R-L+10,...[Math.max(...ops.map(o=>o.x2??(o.k==='t'&&!o.mid?o.x+width(o.v,o.s,o.b):o.x+3)))-L+10]))} ${y+2}" font-family="Lied,Helvetica,Arial,sans-serif" role="img" aria-label="Vorschau">${ops.map(svgOp).join('')}</svg>`:'';
}
const svgOp=o=>o.k==='t'?`<text x="${o.x}" y="${o.y}" font-size="${o.s}" fill="${o.c}"${o.b?' font-weight="800"':''}${o.mid?' text-anchor="middle"':o.end?' text-anchor="end"':''}>${esc(o.v)}</text>`
  :o.k==='c'?`<circle cx="${o.x}" cy="${o.y}" r="${o.r}" fill="${o.c}"/>`
  :`<line x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" stroke="${o.c}" stroke-width="${o.w}"/>`;

const out=t=>t==='-'?'–':t[0]+(t[1]==="'"?UP:t[1]===','?DN:'');

/* ---------- Text <-> Zeilen ----------
   Zahlenzeile, darunter optional der Liedtext. Leerzeile davor = Überschrift. "Text: 1 2 3" geht auch. */
const NOTE=/^[\s1-7|\-–—'’´↑↓\u0307\u0323.,;]+$/;
const isNotes=l=>NOTE.test(l)&&/[1-7\-–—]/.test(l);
const scan=l=>[...l.matchAll(/([1-7])([↑↓'’´\u0307\u0323]?)|(\|)|[-–—]/g)].map(m=>m[3]||(m[1]?m[1]+(!m[2]?'':/[↓\u0323]/.test(m[2])?',':"'"):'-'));
function parse(text){
  let ls=String(text).split(/\r?\n/).map(l=>l.trim());
  const full=ls.filter(Boolean);
  if(full.length&&full.every(l=>/^[-•*]\s/.test(l)))ls=ls.map(l=>l.replace(/^[-•*]\s+/,''));
  const rows=[];let last=null;
  for(const l of ls){
    if(!l){last=null;continue}
    const m=l.match(/^(.*\S)\s*:\s*(.+)$/);
    if(m&&isNotes(m[2])&&!isNotes(m[1])){rows.push({n:scan(m[2]),t:m[1]});last=null}
    else if(isNotes(l))rows.push(last={n:scan(l),t:''});
    else if(last)last.t=last.t?last.t+' '+l:l;
    else rows.push({n:[],t:l});
  }
  return rows;
}
/* Eingefügten Text in die eigene Schreibweise bringen: Aufzählungszeichen weg, Pfeile werden Punkte,
   "Text: 1 2 3" wird zu zwei Zeilen, "Refrain:" zur Überschrift */
function convert(text){
  let ls=String(text).replace(/\r/g,'').split('\n');
  const dash=ls.filter(l=>/^\s*[-–]\s+\S/.test(l)),num=ls.filter(l=>isNotes(l)||/:\s*[1-7]/.test(l));
  const strip=dash.length>1&&num.every(l=>dash.includes(l));
  const o=[];
  for(let l of ls){
    l=l.replace(/^\s*[•·▪◦‣*]\s*/,'');if(strip)l=l.replace(/^\s*[-–]\s+/,'');
    const notes=x=>scan(x).map(out).join(' ');
    let m;
    if(isNotes(l))o.push(notes(l));
    else if((m=l.match(/^(.*\S)\s*:\s*(.+)$/))&&isNotes(m[2]))o.push(notes(m[2]),m[1]);
    else if((m=l.match(/^(.+?)\s*\*?(\(.+\))\*?\s*$/))&&isNotes(m[1]))o.push(notes(m[1]),m[2]);
    else if(m=l.match(/^\s*(.*\S)\s*:\s*$/)){if(o.length&&o.at(-1).trim())o.push('');o.push(m[1])}
    else o.push(l);
  }
  return o.join('\n');
}
const toText=rows=>rows.filter(r=>r.n.length||r.t).map((r,i)=>r.n.length?r.n.map(out).join(' ')+(r.t?'\n'+r.t:''):(i?'\n':'')+r.t).join('\n');
const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

const Core={L,R,TOP,BOT,UP,DN,LOOK,SIZES,NOTE,esc,toks,clean,goodLook,blocks,groups,paginate,preview,svgOp,out,isNotes,scan,parse,convert,toText,syllables,countNotes,language,newId};
if(typeof module!=='undefined'&&module.exports)module.exports=Core;else root.Core=Core;
})(typeof window!=='undefined'?window:globalThis);
