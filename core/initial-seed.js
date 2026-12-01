/* First-time cloud import. No existing document may be overwritten. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EstuarySeed=api;})(globalThis,function(){
'use strict';
const allowed=new Set(['months','expenses','extraIncome','investments','investmentBalances','accounts','todos','budget']);
function validate(rows){
 if(!Array.isArray(rows)||rows.length===0||rows.length>450)throw Error('Initial import requires 1–450 records; use a separately coordinated restore for larger imports.');
 const ids=new Set();
 for(const r of rows){
  if(!allowed.has(r.collection)||typeof r.id!=='string'||!r.id||r.id.includes('/')||r.id==='.'||r.id==='..'||!r.value||typeof r.value!=='object'||Array.isArray(r.value))throw Error('Invalid initial import record');
  if(r.collection==='todos'&&!/^estuary-todo-[A-Za-z0-9_-]{1,100}$/.test(r.id))throw Error('Unrelated to-do record');
  if(r.collection==='budget'&&!['settings','financeNotes','investmentSettings'].includes(r.id))throw Error('Unrelated budget record');
  const key=r.collection+'/'+r.id;if(ids.has(key))throw Error('Duplicate initial import record: '+key);ids.add(key);
 }
 return rows;
}
async function seed(rows,adapter){
 validate(rows);
 return adapter.transaction(async tx=>{
  const present=await Promise.all(rows.map(r=>tx.exists(r.collection,r.id)));
  if(present.some(Boolean))throw Error('Cloud changed during initial import; no records written');
  for(const r of rows)tx.create(r.collection,r.id,r.value);
  return rows.length;
 });
}
const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
async function restore(rows,before,adapter){
 if(!Array.isArray(rows)||rows.length>450)throw Error('Restore exceeds the safe atomic limit (450 changed records). No cloud changes were made.');
 if(!rows.length)return 0;
 validate(rows.map(r=>({...r,value:r.value===null?{}:r.value})));
 if(!(before instanceof Map))throw Error('Restore requires verified before-images');
 return adapter.transaction(async tx=>{
  const actual=await Promise.all(rows.map(r=>tx.read(r.collection,r.id)));
  for(let i=0;i<rows.length;i++){const r=rows[i],k=r.collection+'/'+r.id;if(canonical(actual[i])!==canonical(before.get(k)??null))throw Error('Cloud records changed during restore preparation. Nothing was written; retry.');}
  for(const r of rows)tx.write(r.collection,r.id,r.value);
  return rows.length;
 });
}
return {validate,seed,restore};
});
