// Läuft im Kopf der Seite, damit der Dunkelmodus beim Laden nicht hell aufblitzt
try{if(localStorage.getItem('modus')==='dark')document.documentElement.dataset.mode='dark'}catch{}
