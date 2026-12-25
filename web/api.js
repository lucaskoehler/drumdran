'use strict';
/* Verbindung zum Server und Speichern von PDF-Dateien (window.Drum) */
(function(){
let data=null,listener=()=>{};
async function call(method,path,body){
  const r=await fetch('api/'+path,{method,cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!r.ok)throw new Error('Server antwortet mit '+r.status);
  const d=await r.json();
  // Antworten können sich überholen: nie einen älteren Stand über einen neueren legen
  if(!data||d.start!==data.start||d.rev>data.rev){data=d;listener(structuredClone(d))}
}
const api={
  onData(fn){listener=fn},
  load:()=>call('GET','mappe'),
  put:(p,b)=>call('PUT',p,b),
  patch:(p,b)=>call('PATCH',p,b),
  del:p=>call('DELETE',p),
  /* Änderungen von anderen Geräten holen: beim Zurückkehren in die App und alle 20 Sekunden */
  watch(){
    const go=()=>{if(document.visibilityState==='visible')api.load().catch(()=>{})};
    document.addEventListener('visibilitychange',go);addEventListener('online',go);setInterval(go,20000);
  }
};
/* Auf Handy und Tablet öffnet sich das Teilen-Menü (dort auch „Drucken“), sonst wird die Datei geladen.
   Das Teilen-Menü gibt es nur über HTTPS. */
async function savePdf(blob,name){
  const file=new File([blob],name,{type:'application/pdf'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[file]})){
    try{return await navigator.share({files:[file]})}
    catch(e){if(e.name==='AbortError')return}
  }
  const a=document.createElement('a'),url=URL.createObjectURL(blob);
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
window.Drum={api,savePdf};
})();
