/* Local recovery versions and sync diagnostics. Never restore over the live ledger implicitly. */
(()=>{
let loading=false,externalDirectory=null,externalPassword='',externalBusy=false,externalLastDay='',externalMessage='Choose a folder to enable automatic encrypted backups for this session.';
const externalSupported=()=>typeof window.showDirectoryPicker==='function';
function externalStatus(message){if(message)externalMessage=message;const el=document.getElementById('externalBackupStatus');if(el)el.textContent=externalMessage;}
function stopExternal(){externalDirectory=null;externalPassword='';externalLastDay='';externalStatus('Automatic folder backup is off. Existing files are untouched.');}
async function externalBackup(force=false){
 if(!externalDirectory||!externalPassword||externalBusy||!financialOwner()||document.hidden)return;
 const day=localDateKey();if(!force&&externalLastDay===day)return;
 if(!financialReady||confirmedFinanceRefs.size!==10||financialQueue.length||financialDraining||restoringFinance||data.todos.some(r=>r.pendingSync)||localSaveFailed){externalStatus('Waiting for all changes to be confirmed before making the next backup.');return;}
 externalBusy=true;const dir=externalDirectory,password=externalPassword,uid=firebaseUser.uid;
 try{
  if(!await persistFinanceNow())throw Error('The latest ledger is not durably saved');
  const record=EstuaryStore.current;if(!record||record.queue.length)throw Error('Pending operations remain');
  const snapshot=structuredClone(record.data),encoded=await encodePortableBackup(snapshot,password);
  if(!financialOwner()||firebaseUser.uid!==uid||dir!==externalDirectory)throw Error('Session changed before backup');
  if(await dir.queryPermission({mode:'readwrite'})!=='granted')throw Error('Folder permission expired; choose the folder again');
  const name='estuary-backup-'+day+'-'+crypto.randomUUID()+'.json',file=await dir.getFileHandle(name,{create:true});
  const writable=await file.createWritable();try{await writable.write(encoded);await writable.close();}catch(error){try{await writable.abort();}catch(_){}throw error;}
  const diskText=await(await file.getFile()).text();
  if(diskText!==encoded||canonical(await decodePortableBackup(JSON.parse(diskText),password))!==canonical(snapshot))throw Error('File failed verification; keep other backups');
  externalLastDay=day;externalStatus('Verified folder backup: '+name+'. Existing versions are never overwritten.');
 }catch(error){externalStatus('Folder backup failed: '+error.message);}
 finally{externalBusy=false;}
}
async function configureExternal(){
 try{
  // Pick the folder directly from the user gesture; the password is never persisted.
  const dir=await window.showDirectoryPicker({mode:'readwrite'}),password=await financePrompt('Automatic encrypted backups','Choose the recovery password for this session. Keep it somewhere safe.',{type:'password'});
  if(!password||!financialOwner())return;
  externalDirectory=dir;externalPassword=password;externalLastDay='';externalStatus('Automatic backup enabled while Estuary is open.');await externalBackup(true);
 }catch(error){if(error.name!=='AbortError')externalStatus(error.message);}
}
window.setInterval(()=>{if(!financialOwner()){if(externalDirectory)stopExternal();return;}void externalBackup();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void externalBackup();});
window.addEventListener('online',()=>void externalBackup());

function renderRecovery(){
 if(!financialOwner()&&externalDirectory)stopExternal();
 if(!financialOwner()||document.getElementById('settings')?.classList.contains('hidden'))return;
 const panel=document.getElementById('backupSection');if(!panel)return;
 let host=document.getElementById('privateRecovery');if(!host){host=document.createElement('section');host.id='privateRecovery';host.innerHTML='<h2>Local recovery and diagnostics</h2><p class="small">Daily encrypted recovery versions are kept on this browser for up to 30 days. Export a password-protected copy to an independent location. Signing out clears local recovery versions.</p><div class="toolbar"><select aria-label="Recovery version" id="recoveryVersion"><option value="">Loading versions…</option></select><button class="button ghost" id="recoveryExport">Export selected version</button></div><p id="recoveryMessage" role="status"></p><details><summary>Synchronization history</summary><div id="recoveryAudit"></div></details><p id="recoveryDiagnostics" class="small"></p><button class="button ghost" id="exportPendingRecovery">Export ledger and pending operations</button><p class="small">Keep this encrypted file when resolving a sync conflict. Normal restore imports the ledger, not the pending operation queue.</p><h3>Independent encrypted folder backups</h3><p class="small">Pick a separate drive or a locally synced cloud folder. Estuary writes and verifies a new version each day while the app is open and fully synced. The folder permission and password are session-only; closing the app requires enabling it again. No files are automatically deleted.</p><div class="toolbar"><button class="button ghost" id="externalBackupSetup">Choose folder</button><button class="button ghost" id="externalBackupNow">Back up now</button><button class="button ghost" id="externalBackupStop">Turn off</button></div><p id="externalBackupStatus" class="small" role="status"></p>';panel.append(host);host.querySelector('#exportPendingRecovery').onclick=()=>void exportPendingRecovery().catch(error=>{host.querySelector('#recoveryMessage').textContent=error.message;});host.querySelector('#externalBackupSetup').onclick=configureExternal;host.querySelector('#externalBackupNow').onclick=()=>void externalBackup(true);host.querySelector('#externalBackupStop').onclick=stopExternal;host.querySelector('#externalBackupSetup').disabled=!externalSupported();if(!externalSupported())externalMessage='This browser does not support choosing a writable folder. Use Download backup instead.';externalStatus();host.querySelector('#recoveryExport').onclick=async()=>{const value=host.querySelector('select').value,msg=host.querySelector('#recoveryMessage');if(!value){msg.textContent='Select a version first.';return;}try{const record=await EstuaryStore.version(value);if(await downloadBackup(record.data))msg.textContent='Encrypted recovery export prepared.';}catch(error){msg.textContent=error.message;}};}
 const audit=host.querySelector('#recoveryAudit');audit.replaceChildren(...financialAuditLog.slice(-40).reverse().map(r=>{const p=document.createElement('p');p.className='small';p.textContent=new Date(r.date).toLocaleString()+' · '+r.collection+' · '+r.kind+' · '+r.status;return p;}));
 const last=EstuaryStore.current?.updatedAt;host.querySelector('#recoveryDiagnostics').textContent='Release '+document.querySelector('meta[name="estuary-release"]').content+' · encrypted storage schema '+EstuaryStore.schema+' · '+financialQueue.length+' pending · '+confirmedFinanceRefs.size+'/10 confirmed sources · '+(last?'Last local write '+new Date(last).toLocaleString():'No saved ledger yet');
 if(!loading){loading=true;EstuaryStore.versions().then(versions=>{const select=host.querySelector('select'),prior=select.value;select.replaceChildren(new Option('Choose recovery date',''),...versions.map(v=>new Option(v.slice(9),v)));if(versions.includes(prior))select.value=prior;}).catch(error=>{host.querySelector('#recoveryMessage').textContent=error.message;}).finally(()=>loading=false);}
}
afterRender(renderRecovery);document.addEventListener('click',e=>{if(e.target.closest('.nav-tab[data-tab="settings"]'))requestAnimationFrame(()=>requestAnimationFrame(renderRecovery));});renderRecovery();
})();
