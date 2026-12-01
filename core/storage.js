/* One encrypted, versioned IndexedDB record holds the ledger and its outbox.
   Device-held key protects against casual disk inspection, not same-origin scripts or a compromised browser.
   Web Locks prevents two updated Estuary tabs from writing the same database. */
(function(root){
'use strict';
const DB='estuary-private-v2',STORE='records',SCHEMA=3,LEGACY='estuary-v1',QUEUE='estuary-financial-queue-v1',OLD=['cream','corn','v1'].join('-');
let db,key,chain=Promise.resolve(),current=null;
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Storage request failed'));});
const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error||Error('Storage transaction failed'));});
async function read(k){const t=db.transaction(STORE,'readonly'),complete=done(t),v=await req(t.objectStore(STORE).get(k));await complete;return v;}
async function put(k,v){const t=db.transaction(STORE,'readwrite'),complete=done(t);t.objectStore(STORE).put(v,k);await complete;}
async function keys(){const t=db.transaction(STORE,'readonly'),complete=done(t),v=await req(t.objectStore(STORE).getAllKeys());await complete;return v;}
const encode=v=>new TextEncoder().encode(JSON.stringify(v));
async function seal(v){const iv=crypto.getRandomValues(new Uint8Array(12));const payload=EstuaryFinance.encodeMoney({...v,schema:SCHEMA});return {schema:SCHEMA,iv,cipher:await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encode(payload))};}
async function open(v){if(![2,SCHEMA].includes(v?.schema))throw Error('Unsupported private storage schema');const raw=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:v.iv},key,v.cipher)));if(raw?.schema!==v.schema)throw Error('Mismatched private storage schema');const p=v.schema===SCHEMA?EstuaryFinance.decodeMoney(raw):raw;if(!p.data||!Array.isArray(p.data.months)||!Array.isArray(p.data.entries)||!Array.isArray(p.queue))throw Error('Invalid encrypted ledger record');return p;}
async function lock(){if(!navigator.locks)throw Error('This browser does not support the single-writer storage lock. Open Estuary in an updated browser.');await new Promise((resolve,reject)=>{navigator.locks.request('estuary-private-writer-v2',{ifAvailable:true},async l=>{if(!l){reject(Error('Estuary is already open in another tab or window on this device. Close it, then reload.'));return;}resolve();await new Promise(()=>{});}).catch(reject);});}
async function init(){
 await lock();if(!indexedDB||!crypto.subtle)throw Error('Private storage is unavailable');
 db=await new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Storage upgrade is blocked by another tab'));});
 db.onversionchange=()=>db.close();key=await read('deviceKey');const existing=await read('current');
 if(existing&&!key)throw Error('The device encryption key is missing; existing data has not been overwritten.');
 if(!key){key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await put('deviceKey',key);}
 if(existing){current=await open(existing);if(existing.schema!==SCHEMA){const upgraded=await seal(current);const verified=await open(upgraded);if(JSON.stringify(verified.data)!==JSON.stringify(current.data)||JSON.stringify(verified.queue)!==JSON.stringify(current.queue))throw Error('Fixed-point migration verification failed; old data retained');const tx=db.transaction(STORE,'readwrite'),end=done(tx);tx.objectStore(STORE).put(existing,'snapshot-before-schema3');tx.objectStore(STORE).put(upgraded,'current');await end;current=await open(await read('current'));}}
 else{
  const raw=localStorage.getItem(LEGACY)??localStorage.getItem(OLD),rawQueue=localStorage.getItem(QUEUE);
  if(raw!==null||rawQueue!==null){
   let data,queue;try{data=JSON.parse(raw);queue=JSON.parse(rawQueue||'[]');}catch{throw Error('Legacy data could not be parsed. It has been preserved, not reset. Export the legacy data for recovery.');}
   if(!data||!Array.isArray(data.months)||!Array.isArray(data.entries)||!Array.isArray(queue))throw Error('Legacy data failed validation and has been preserved.');
   const payload={schema:SCHEMA,data,queue,audit:[],baselines:[],updatedAt:new Date().toISOString()};
   const sealed=await seal(payload),verified=await open(sealed);if(JSON.stringify(verified.data)!==JSON.stringify(data)||JSON.stringify(verified.queue)!==JSON.stringify(queue))throw Error('Legacy migration verification failed; original data retained');const tx=db.transaction(STORE,'readwrite'),end=done(tx);tx.objectStore(STORE).put(sealed,'current');tx.objectStore(STORE).put(sealed,'snapshot-before-migration');await end;current=await open(await read('current'));
  }
 }
 // Only remove legacy copies after the encrypted replacement has been read and authenticated.
 if(current){for(const k of [LEGACY,QUEUE,OLD])localStorage.removeItem(k);}
 return current;
}
function persist(payload,version=false){
 const record={schema:SCHEMA,...structuredClone(payload),updatedAt:new Date().toISOString()};
 const task=chain.catch(()=>{}).then(async()=>{
  const sealed=await seal(record),t=db.transaction(STORE,'readwrite'),complete=done(t),s=t.objectStore(STORE);
  s.put(sealed,'current');await complete;current=record;
  if(version){
   const day=record.updatedAt.slice(0,10),name='snapshot-'+day,all=(await keys()).filter(k=>typeof k==='string'&&/^snapshot-\d{4}-\d{2}-\d{2}$/.test(k)).sort();
   if(!all.includes(name)){const tx=db.transaction(STORE,'readwrite'),end=done(tx),store=tx.objectStore(STORE);store.put(sealed,name);for(const old of [...all,name].sort().slice(0,-30))store.delete(old);await end;}
  }
  return record;
 });chain=task;return task;
}
async function versions(){return (await keys()).filter(k=>typeof k==='string'&&k.startsWith('snapshot-')).sort().reverse();}
async function version(name){if(!/^(?:snapshot-\d{4}-\d{2}-\d{2}|snapshot-before-(?:migration|schema3))$/.test(name))throw Error('Invalid recovery version');return open(await read(name));}
async function clear(){await chain.catch(()=>{});const t=db.transaction(STORE,'readwrite'),end=done(t);t.objectStore(STORE).clear();await end;current=null;key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await put('deviceKey',key);for(const k of [LEGACY,QUEUE,OLD,'estuary-recovery-invalid-v1'])localStorage.removeItem(k);}
root.EstuaryStore={init,persist,versions,version,clear,schema:SCHEMA,get current(){return current;}};
})(globalThis);
