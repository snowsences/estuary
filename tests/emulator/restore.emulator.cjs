/* Test-only project; actual Firestore transaction implementation, no live data. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,runTransaction}=require('firebase/firestore'),S=require('../../core/initial-seed.js');
test('atomic seed and restore commit together or refuse without altering any record',async()=>{
 const host=process.env.FIRESTORE_EMULATOR_HOST||'';if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error('Loopback emulator required');
 const env=await initializeTestEnvironment({projectId:'demo-estuary-recovery',firestore:{host:'127.0.0.1',port:Number(host.split(':').at(-1)),rules:fs.readFileSync(path.join(__dirname,'firestore.fixture.rules'),'utf8')}});
 try{
  await env.clearFirestore();const uid='fixture-owner',db=env.authenticatedContext(uid).firestore(),other=env.authenticatedContext('other-fixture').firestore();
  const ref=(c,id)=>doc(db,'users',uid,c,id);
  const adapter={transaction:fn=>runTransaction(db,tx=>fn({exists:async(c,id)=>(await tx.get(ref(c,id))).exists(),create:(c,id,v)=>tx.set(ref(c,id),v),read:async(c,id)=>{const s=await tx.get(ref(c,id));return s.exists()?s.data():null;},write:(c,id,v)=>{if(v===null)tx.delete(ref(c,id));else tx.set(ref(c,id),v);}}))};
  const rows=[{collection:'months',id:'2026-01',value:{id:'2026-01',spending:20}},{collection:'expenses',id:'fixture',value:{id:'fixture',final:20}}];
  await S.seed(rows,adapter);await assert.rejects(S.seed(rows,adapter),/Cloud changed/);
  await assertFails(getDoc(doc(other,'users',uid,'expenses','fixture')));
  const before=new Map(rows.map(r=>[r.collection+'/'+r.id,r.value]));
  const restore=[{...rows[0],value:{id:'2026-01',spending:0}},{...rows[1],value:null}];
  await setDoc(ref('expenses','fixture'),{id:'fixture',final:30});
  await assert.rejects(S.restore(restore,before,adapter),/Cloud records changed/);
  assert.equal((await getDoc(ref('months','2026-01'))).data().spending,20);
  assert.equal((await getDoc(ref('expenses','fixture'))).data().final,30);
  before.set('expenses/fixture',{id:'fixture',final:30});
  assert.equal(await S.restore(restore,before,adapter),2);
  assert.equal((await getDoc(ref('months','2026-01'))).data().spending,0);assert.equal((await getDoc(ref('expenses','fixture'))).exists(),false);
  await assert.rejects(S.restore(Array.from({length:451},(_,i)=>({collection:'expenses',id:'extra-'+i,value:null})),new Map(),adapter),/450 changed records/);
  await assertSucceeds(getDoc(ref('months','2026-01')));
 }finally{await env.cleanup();}
});
