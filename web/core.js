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
function noteLines(ts,look){
  const groups=[];let g=[];
  for(const t of ts){g.push(t);if(t==='|'){groups.push(g);g=[]}}
  if(g.length)groups.push(g);
  const out=[];let l=[],w=0;
  for(const gr of groups){
    const gw=gr.reduce((a,t)=>a+slot(t,look),0);
    if(l.length&&w+gw>R-L){out.push(l);l=[];w=0}
    for(const t of gr){if(w+slot(t,look)>R-L){out.push(l);l=[];w=0}l.push(t);w+=slot(t,look)}
  }
  if(l.length)out.push(l);return out;
}
function blocks(s,look){
  const out=[];
  wrap(s.title||'Ohne Titel',HEAD,1).forEach((t,i,a)=>out.push({h:i===a.length-1?9:7.5,ops:[{k:'t',x:L,y:5,s:HEAD,b:1,c:'#0a0a0a',v:t}]}));
  for(const r of s.rows||[]){
    const ts=toks(r.n),ops=[];let y=ts.length?0:1.4;
    const z=look.size;
    for(const line of noteLines(ts,look)){
      let x=L-1.9*z;const base=y+6.6*z;
      for(const t of line){
        const m=x+slot(t,look)/2,c=colOf(t,look);x+=slot(t,look);
        if(t==='|')ops.push({k:'l',x1:m,y1:base-4.6*z,x2:m,y2:base+.6*z,w:.3,c:'#a3a3a3'});
        else if(t==='-')ops.push({k:'l',x1:m-1.6*z,y1:base-2*z,x2:m+1.6*z,y2:base-2*z,w:.45,c:'#737373'});
        else{ops.push({k:'t',x:m,y:base,s:NUM*z,b:1,c,v:t[0],mid:1});
          if(t[1])ops.push({k:'c',x:m,y:t[1]==="'"?base-5.5*z:base+1.5*z,r:.55*z,c})}
      }
      y+=(line.some(t=>t[1]===',')?9.8:8.8)*z;   // Platz für den Punkt unten
    }
    for(const t of wrap(r.t,LYR,!ts.length)){ops.push({k:'t',x:L,y:y+3.2,s:LYR,b:!ts.length,c:ts.length?'#525252':'#0a0a0a',v:t});y+=4.8}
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
/* ---------- Abspielen ----------
   Die Zahlen enthalten keine Notenlängen. Deshalb gilt: jede Zahl ist ein Schlag, – hält den Ton einen
   Schlag länger (am Anfang ist es eine Pause), | zählt nicht, nach jeder Zeile ein halber Schlag zum Atmen. */
const BEAT=.52,BREATH=.5;
const STEPS=[0,2,4,5,7,9,11];   // C-Dur, 1 = C4
const freq=t=>440*2**((60+STEPS[t[0]-1]+(t[1]==="'"?12:t[1]===','?-12:0)-69)/12);
function schedule(rows){
  const notes=[];let beat=0;
  for(const r of rows){
    const ts=toks(r.n);let played=false;
    for(const t of ts){
      if(t==='|')continue;
      if(t!=='-')notes.push({at:beat*BEAT,freq:freq(t)});
      beat++;played=true;
    }
    if(played)beat+=BREATH;
  }
  return{notes,total:notes.length?(beat-BREATH)*BEAT:0};
}
const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

const Core={L,R,TOP,BOT,UP,DN,LOOK,SIZES,NOTE,esc,toks,clean,goodLook,blocks,groups,paginate,preview,svgOp,out,isNotes,scan,parse,convert,toText,schedule,newId};
if(typeof module!=='undefined'&&module.exports)module.exports=Core;else root.Core=Core;
})(typeof window!=='undefined'?window:globalThis);
