/* Start only after authenticated decryption / legacy migration has succeeded. */
(async()=>{
 const load=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>reject(Error('Could not load '+src));document.body.append(s);});
 try{await EstuaryStore.init();await load('app.js?v=141');await load('features/financial-insights.js?v=141');await load('features/recovery.js?v=141');}
 catch(error){console.error(error);document.body.classList.add('auth-locked');const gate=document.getElementById('authGateStatus');if(gate)gate.textContent=error.message;const b=document.getElementById('authGateSignIn');if(b){b.textContent='Reload';b.onclick=()=>location.reload();}if(!gate){const p=document.createElement('p');p.textContent='Estuary did not start: '+error.message;document.body.prepend(p);}}
})();
