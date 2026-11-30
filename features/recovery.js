/* Local recovery versions and sync diagnostics. Never restore over the live ledger implicitly. */
(()=>{
let loading=false;
const reminderKey='estuary-manual-backup-reminder-v1';
let memoryReminder={};
function readReminder(){
 try{return JSON.parse(localStorage.getItem(reminderKey)||'null')||memoryReminder;}catch{return memoryReminder;}
}
function writeReminder(record){
 memoryReminder={started:record.started,lastExport:record.lastExport};
 try{localStorage.setItem(reminderKey,JSON.stringify(memoryReminder));}catch{}
}
function renderBackupReminder(){
 const banner=document.getElementById('backupReminder'),status=document.getElementById('manualBackupStatus');
 if(!financialOwner()||document.body.classList.contains('auth-locked')){banner?.classList.add('hidden');return;}
 const state=EstuaryFinance.backupReminderState(readReminder(),localDateKey());
 writeReminder(state);
 if(banner)banner.classList.toggle('hidden',!state.overdue);
 if(status)status.textContent=state.lastExport?'Last manual export on this device: '+state.lastExport+'. Next reminder: '+state.due+'.':'No manual backup export recorded on this device. Reminder starts '+state.due+'.';
}
window.addEventListener('estuary-manual-backup-exported',()=>{
 if(!financialOwner())return;
 const today=localDateKey(),state=EstuaryFinance.backupReminderState(readReminder(),today);
 writeReminder({...state,lastExport:today});renderBackupReminder();
});
document.getElementById('backupReminderAction')?.addEventListener('click',()=>void downloadBackup().catch(error=>notifyFinance('Backup failed: '+error.message)));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderBackupReminder();});
window.addEventListener('focus',renderBackupReminder);
setInterval(renderBackupReminder,60000);
afterRender(renderBackupReminder);
renderBackupReminder();
function renderRecovery(){
 if(!financialOwner()||document.getElementById('settings')?.classList.contains('hidden'))return;
 const panel=document.getElementById('backupSection');if(!panel)return;
 let host=document.getElementById('privateRecovery');if(!host){host=document.createElement('section');host.id='privateRecovery';host.innerHTML='<h2>Local recovery and diagnostics</h2><p class="small">Daily encrypted recovery versions are kept on this browser for up to 30 days. Export a password-protected copy to an independent location. Signing out clears local recovery versions. They do not count as manual backups.</p><div class="toolbar"><select aria-label="Recovery version" id="recoveryVersion"><option value="">Loading versions…</option></select><button class="button ghost" id="recoveryExport">Export selected version</button></div><p id="recoveryMessage" role="status"></p><details><summary>Synchronization history</summary><div id="recoveryAudit"></div></details><p id="recoveryDiagnostics" class="small"></p><button class="button ghost" id="exportPendingRecovery">Export ledger and pending operations</button><p class="small">Keep this encrypted file when resolving a sync conflict. Normal restore imports the ledger, not the pending operation queue.</p>';panel.append(host);host.querySelector('#exportPendingRecovery').onclick=()=>void exportPendingRecovery().catch(error=>{host.querySelector('#recoveryMessage').textContent=error.message;});host.querySelector('#recoveryExport').onclick=async()=>{const value=host.querySelector('select').value,msg=host.querySelector('#recoveryMessage');if(!value){msg.textContent='Select a version first.';return;}try{const record=await EstuaryStore.version(value);if(await downloadBackup(record.data))msg.textContent='Encrypted recovery export prepared.';}catch(error){msg.textContent=error.message;}};}
 const audit=host.querySelector('#recoveryAudit');audit.replaceChildren(...financialAuditLog.slice(-40).reverse().map(r=>{const p=document.createElement('p');p.className='small';p.textContent=new Date(r.date).toLocaleString()+' · '+r.collection+' · '+r.kind+' · '+r.status;return p;}));
 const last=EstuaryStore.current?.updatedAt;host.querySelector('#recoveryDiagnostics').textContent='Release '+document.querySelector('meta[name="estuary-release"]').content+' · encrypted storage schema '+EstuaryStore.schema+' · '+financialQueue.length+' pending · '+confirmedFinanceRefs.size+'/10 confirmed sources · '+(last?'Last local write '+new Date(last).toLocaleString():'No saved ledger yet');
 if(!loading){loading=true;EstuaryStore.versions().then(versions=>{const select=host.querySelector('select'),prior=select.value;select.replaceChildren(new Option('Choose recovery date',''),...versions.map(v=>new Option(v==='snapshot-before-migration'?'Before migration':v==='snapshot-before-schema3'?'Before storage upgrade':v.slice(9),v)));if(versions.includes(prior))select.value=prior;}).catch(error=>{host.querySelector('#recoveryMessage').textContent=error.message;}).finally(()=>loading=false);}
}
afterRender(renderRecovery);document.addEventListener('click',e=>{if(e.target.closest('.nav-tab[data-tab="settings"]'))requestAnimationFrame(()=>requestAnimationFrame(renderRecovery));});renderRecovery();
})();
