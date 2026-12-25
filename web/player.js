'use strict';
/* Spielt einen Plan aus Core.schedule mit einem Klang wie eine Stahlzungentrommel (Drum.player).
   Es läuft immer höchstens ein Lied. Liegen eigene Aufnahmen in data/klaenge,
   klingen diese (fehlende Töne aus der nächstgelegenen umgestimmt). Sonst erzeugt der Browser die Töne selbst. */
(function(){
const AHEAD=1.6;     // so viele Sekunden im Voraus einplanen, im Hintergrund laufen Zeitgeber nur einmal je Sekunde
// Teiltöne: Vielfaches der Grundfrequenz, Lautstärke, Ausklang in Sekunden
const PARTIALS=[[1,1,2.8],[2,.38,1.6],[3.01,.14,.8],[5.2,.05,.18]];
let ctx=null,master=null,samples=[],loading=null,cur=null,listener=()=>{},timer=0,frame=0,idle=0;

function audio(){
  if(ctx)return;
  // iPhone: auch bei stummgeschaltetem Klingelschalter hörbar
  try{navigator.audioSession.type='playback'}catch{}
  ctx=new (window.AudioContext||window.webkitAudioContext)();
  master=ctx.createDynamicsCompressor();master.connect(ctx.destination);
  // Anruf oder andere App: als Pause zeigen
  ctx.addEventListener('statechange',()=>{if(cur?.playing&&cur.t0!==null&&ctx.state!=='running'){cur.playing=false;halt();listener()}});
}
/* Eigene Aufnahmen laden. Stille am Anfang wird übersprungen, die Lautstärke angeglichen. */
const SEMI={c:0,d:2,e:4,f:5,g:7,a:9,h:11,b:11};
async function loadSamples(){
  const {files}=await (await fetch('api/klaenge')).json();
  await Promise.all(files.map(async f=>{
    try{
      const buf=await ctx.decodeAudioData(await (await fetch('klaenge/'+f)).arrayBuffer()),d=buf.getChannelData(0);
      let peak=0;for(const v of d)peak=Math.max(peak,Math.abs(v));
      if(peak<.001)return;
      const first=d.findIndex(v=>Math.abs(v)>peak*.05);
      const midi=12*(+f[1]+1)+SEMI[f[0].toLowerCase()];
      samples.push({buf,freq:440*2**((midi-69)/12),from:Math.max(0,first/buf.sampleRate-.004),gain:.6/peak});
    }catch{console.warn('Aufnahme nicht lesbar: '+f)}
  }));
}
function sample(freq,at,bus){
  const far=s=>Math.abs(Math.log(s.freq/freq)),s=samples.reduce((a,b)=>far(b)<far(a)?b:a);
  const o=ctx.createBufferSource(),g=ctx.createGain();
  o.buffer=s.buf;o.playbackRate.value=freq/s.freq;
  g.gain.setValueAtTime(s.gain,at);g.gain.setTargetAtTime(0,at+3.5,.5);
  o.connect(g);g.connect(bus);o.start(at,s.from);o.stop(at+6);
}
function strike(freq,at,bus){
  if(samples.length)return sample(freq,at,bus);
  const level=.3*Math.min(1.25,Math.max(.75,(330/freq)**.35));
  for(const [mul,vol,len] of PARTIALS){
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.frequency.value=freq*mul;
    g.gain.setValueAtTime(0,at);
    g.gain.linearRampToValueAtTime(level*vol,at+.006);
    g.gain.exponentialRampToValueAtTime(.0004,at+len);
    o.connect(g);g.connect(bus);o.start(at);o.stop(at+len+.05);
  }
}
const pos=()=>cur&&cur.t0!==null?Math.max(0,ctx.currentTime-cur.t0):0;
const halt=()=>{clearInterval(timer);cancelAnimationFrame(frame)};
function pump(){
  if(!cur?.playing)return;
  const p=pos();
  while(cur.next<cur.notes.length&&cur.notes[cur.next].at<p+AHEAD){const n=cur.notes[cur.next++];strike(n.freq,cur.t0+n.at,cur.bus)}
  if(p>=cur.total){
    cur=null;halt();listener();
    idle=setTimeout(()=>{if(!cur)ctx.suspend()},3500);   // letzten Ton ausklingen lassen
  }
}
function run(){
  halt();timer=setInterval(pump,100);pump();
  const tick=()=>{listener();if(cur?.playing)frame=requestAnimationFrame(tick)};
  tick();
}
function stop(){
  if(!cur)return;
  const {bus}=cur;cur=null;halt();
  bus.gain.setTargetAtTime(0,ctx.currentTime,.03);
  setTimeout(()=>bus.disconnect(),ctx.state==='running'?250:0);
  listener();
}
async function toggle(key,plan){
  audio();clearTimeout(idle);
  if(cur?.key===key){
    if(cur.playing){cur.playing=false;halt();listener();await ctx.suspend();return}
  }else{
    stop();
    const bus=ctx.createGain();bus.connect(master);
    cur={key,...plan,bus,next:0,t0:null};
  }
  const me=cur;
  me.playing=true;listener();
  loading??=loadSamples().catch(()=>{});
  try{
    await ctx.resume();   // zuerst, das iPhone erlaubt Ton nur direkt nach dem Tippen
    await Promise.race([loading,new Promise(f=>setTimeout(f,4000))]);
  }
  catch(e){if(cur===me)stop();throw e}
  if(cur!==me)return;
  if(!me.playing)return ctx.suspend();      // inzwischen schon wieder angehalten
  me.t0??=ctx.currentTime+.08;
  run();
}
function state(){
  if(!cur)return{key:null,playing:false,progress:0,index:-1};
  const p=pos();let index=-1;
  if(cur.t0!==null&&ctx.currentTime>=cur.t0)while(index+1<cur.notes.length&&cur.notes[index+1].at<=p)index++;
  return{key:cur.key,playing:cur.playing,progress:Math.min(1,p/cur.total),index};
}
Drum.player={toggle,stop,state,onChange(fn){listener=fn}};
})();
