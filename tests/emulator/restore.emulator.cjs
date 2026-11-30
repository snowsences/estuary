/* Real Firestore emulator transactions, synthetic data only. Never use production credentials. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,deleteDoc,writeBatch,runTransaction}=require('firebase/firestore');
const J=require('../../core/restore-journal.js');
const uid='fixture-owner',projectId='demo-estuary-recovery';
test('emulator maintenance freeze, interrupted large restore, rollback and final verification',async()=>{
 const host=process.env.FIRESTORE_EMULATOR_HOST||'';
 if(!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host))throw Error('Refusing to run outside loopback Firestore emulator');
 const port=Number(host.split(':').at(-1));
 const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port,rules:fs.readFileSync(path.join(__dirname,'firestore.fixture.rules'),'utf8')}});
 try{
  await env.clearFirestore();
  const user=env.authenticatedContext(uid).firestore(),other=env.authenticatedContext('other-fixture').firestore();
  const reference=(db,d,id)=>doc(db,'users',uid,d,id);
  const before=new Map(),ops=[];
  for(let i=0;i<517;i++){const id='fixture-'+String(i).padStart(4,'0'),original={id,final:i};before.set('expenses/'+id,original);ops.push({collection:'expenses',id,value:{id,final:i+5}});}
  const plan=J.plan(ops,before,{jobId:'fixture-restore',chunkSize:200}),hash=await J.digest(plan);
  await env.withSecurityRulesDisabled(async context=>{
   const db=context.firestore();
   for(let i=0;i<plan.rows.length;i+=200){const batch=writeBatch(db);for(const row of plan.rows.slice(i,i+200))batch.set(reference(db,row.collection,row.id),row.before);await batch.commit();}
  });
  const probe=reference(user,'expenses','fixture-0000');
  await assertSucceeds(getDoc(probe));
  await assertFails(getDoc(reference(other,'expenses','fixture-0000')));
  await env.withSecurityRulesDisabled(async context=>{await setDoc(reference(context.firestore(),'restoreControl','active'),{...J.checkpoint(plan),planHash:hash});});
  await assertFails(getDoc(probe));
  await assertFails(setDoc(probe,{id:'fixture-0000',final:123}));
  await assertFails(setDoc(reference(user,'months','2026-01'),{spending:100}));
  await assertFails(deleteDoc(reference(user,'restoreControl','active')));
  const execute=async rollback=>{let checkpoint;await env.withSecurityRulesDisabled(async context=>{
   const db=context.firestore(),lock=reference(db,'restoreControl','active');
   const adapter={maintenanceEnforced:true,transaction:fn=>runTransaction(db,tx=>fn({
    readCheckpoint:async()=>{const s=await tx.get(lock);return s.exists()?s.data():null;},
    read:async(d,id)=>{const s=await tx.get(reference(db,d,id));return s.exists()?s.data():null;},
    write:async(d,id,v)=>{const r=reference(db,d,id);if(v===null)tx.delete(r);else tx.set(r,v);},
    writeCheckpoint:async v=>tx.set(lock,v)
   }))};
   checkpoint=await J.step(plan,adapter,{rollback});
  });return checkpoint;};
  assert.equal((await execute(false)).cursor,200);
  // A new maintenance context simulates interruption/restart; checkpoint is in Firestore.
  assert.equal((await execute(false)).cursor,400);
  assert.equal((await execute(true)).cursor,200);
  assert.equal((await execute(true)).state,'rolledBack');
  await env.withSecurityRulesDisabled(async context=>{
   const db=context.firestore();for(const i of [0,199,200,399,400,516]){const row=plan.rows[i];assert.deepEqual((await getDoc(reference(db,row.collection,row.id))).data(),row.before);}
   await setDoc(reference(db,'restoreControl','active'),{...J.checkpoint(plan),planHash:hash});
  });
  assert.equal((await execute(false)).cursor,200);
  assert.equal((await execute(false)).cursor,400);
  assert.equal((await execute(false)).state,'applied');
  await env.withSecurityRulesDisabled(async context=>{
   const db=context.firestore();for(const i of [0,199,200,399,400,516]){const row=plan.rows[i];assert.deepEqual((await getDoc(reference(db,row.collection,row.id))).data(),row.after);}
   await deleteDoc(reference(db,'restoreControl','active'));
  });
  await assertSucceeds(getDoc(probe));
  await assertSucceeds(setDoc(probe,{id:'fixture-0000',final:5}));
 }finally{await env.cleanup();}
});
