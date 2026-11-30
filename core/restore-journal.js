/* Recoverable multi-batch restore engine. Requires an EXTERNALLY ENFORCED write freeze.
 * This is not an atomic multi-batch write and must not be used against the live client
 * collections until all normal writers are blocked by server rules. A transaction adapter
 * must verify the maintenance lock and update the checkpoint in the SAME transaction.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EstuaryRestoreJournal=api;})(globalThis,function(){
 'use strict';
 const domains=new Set(['months','expenses','extraIncome','todos','investments','investmentBalances','accounts','budget']);
 const validId=id=>typeof id==='string'&&id.length>0&&id.length<=256&&!id.includes('/')&&id!=='.'&&id!=='..';
 const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 const equal=(a,b)=>canonical(a)===canonical(b);
 const key=r=>r.collection+'/'+r.id;
 const clone=v=>JSON.parse(JSON.stringify(v));
 function plan(operations,before,{jobId,chunkSize=200}={}){
   if(!validId(jobId)||!Number.isInteger(chunkSize)||chunkSize<1||chunkSize>200)throw Error('Invalid restore job or chunk size');
   if(!(before instanceof Map))throw Error('Verified before-image map required');
   const seen=new Set(),rows=[];
   for(const r of operations){
     if(!domains.has(r.collection)||!validId(r.id)||!Object.hasOwn(r,'value'))throw Error('Invalid restore target');
     if(r.collection==='todos'&&!/^estuary-todo-[A-Za-z0-9_-]{1,100}$/.test(r.id))throw Error('Unrelated to-do record');
     if(r.collection==='budget'&&!['settings','financeNotes','investmentSettings'].includes(r.id))throw Error('Unrelated settings record');
     const k=key(r);if(seen.has(k))throw Error('Duplicate restore target '+k);seen.add(k);
     const prior=before.has(k)?before.get(k):null;
     if(prior!==null&&typeof prior!=='object'||r.value!==null&&typeof r.value!=='object')throw Error('Malformed restore image');
     if(!equal(prior,r.value))rows.push({collection:r.collection,id:r.id,before:clone(prior),after:clone(r.value)});
   }
   // Put transaction ledgers first, summaries/settings last. The lock must remain held throughout.
   const rank={expenses:0,extraIncome:1,todos:2,investments:3,investmentBalances:4,accounts:5,months:6,budget:7};
   rows.sort((a,b)=>rank[a.collection]-rank[b.collection]||a.id.localeCompare(b.id));
   return {version:1,jobId,chunkSize,rows};
 }
 function checkpoint(p){return {version:1,jobId:p.jobId,planHash:null,cursor:0,direction:'forward',state:'pending'};}
 function validateCheckpoint(p,c){
   if(c?.version!==1||c.jobId!==p.jobId||!Number.isInteger(c.cursor)||c.cursor<0||c.cursor>p.rows.length||!['forward','rollback'].includes(c.direction)||!['pending','running','applied','rolledBack'].includes(c.state))throw Error('Invalid or mismatched restore checkpoint');
 }
 function next(p,c,{rollback=false}={}){
   validateCheckpoint(p,c);
   const backwards=rollback||c.direction==='rollback';
   if(backwards&&c.cursor===0)return {rows:[],checkpoint:{...c,direction:'rollback',state:'rolledBack'}};
   if(!backwards&&c.cursor===p.rows.length)return {rows:[],checkpoint:{...c,state:'applied'}};
   const end=backwards?c.cursor:Math.min(c.cursor+p.chunkSize,p.rows.length),start=backwards?Math.max(0,c.cursor-p.chunkSize):c.cursor;
   const rows=p.rows.slice(start,end).map(r=>({collection:r.collection,id:r.id,expected:backwards?r.after:r.before,value:backwards?r.before:r.after}));
   const cursor=backwards?start:end;
   return {rows,checkpoint:{...c,cursor,direction:backwards?'rollback':'forward',state:backwards?(cursor===0?'rolledBack':'running'):(cursor===p.rows.length?'applied':'running')}};
 }
 async function digest(p,subtle=globalThis.crypto?.subtle){if(!subtle)throw Error('Web Crypto required');const bytes=new Uint8Array(await subtle.digest('SHA-256',new TextEncoder().encode(canonical(p))));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
 async function step(p,adapter,{rollback=false}={}){
   if(adapter.maintenanceEnforced!==true)throw Error('Server-enforced maintenance mode required');
   const hash=await digest(p);
   // adapter.transaction MUST retry on conflict; checkpoint and writes commit atomically.
   return adapter.transaction(async tx=>{
     const current=await tx.readCheckpoint();
     if(!current||current.jobId!==p.jobId||current.planHash!==hash)throw Error('Restore lock or plan hash does not match');
     const n=next(p,current,{rollback});
     const values=await Promise.all(n.rows.map(r=>tx.read(r.collection,r.id)));
     for(let i=0;i<n.rows.length;i++)if(!equal(values[i],n.rows[i].expected))throw Error('Restore conflict at '+key(n.rows[i])+'; checkpoint unchanged');
     for(const r of n.rows)await tx.write(r.collection,r.id,r.value);
     await tx.writeCheckpoint(n.checkpoint);
     return n.checkpoint;
   });
 }
 return {plan,checkpoint,next,digest,step,equal};
});
