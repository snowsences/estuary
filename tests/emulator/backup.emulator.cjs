const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const {initializeApp,deleteApp}=require('firebase-admin/app'),{initializeFirestore}=require('firebase-admin/firestore'),B=require('../../tools/backup-core.cjs');
test('scheduled backup reads emulator consistently and produces a portable encrypted file',async()=>{
 if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Loopback emulator required');
 const projectId='demo-estuary-recovery',ownerUid='backup-fixture-owner',app=initializeApp({projectId},'backup-fixture'),db=initializeFirestore(app,{preferRest:true});
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'estuary-backup-emulator-'));
 try{
  const root=db.collection('users').doc(ownerUid);
  await root.collection('months').doc('2026-01').set({id:'2026-01',spending:42.15});
  await root.collection('expenses').doc('fixture').set({id:'fixture',final:42.15});
  await root.collection('budget').doc('settings').set({settings:{monthlyIncome:2000}});
  await root.collection('budget').doc('financeNotes').set({notes:['synthetic']});
  await root.collection('budget').doc('investmentSettings').set({investmentAccounts:[]});
  const passwordFile=path.join(dir,'password.txt'),configPath=path.join(dir,'config.json'),destination=path.join(dir,'out');
  await fs.mkdir(destination);await fs.writeFile(passwordFile,'synthetic-password');await fs.writeFile(configPath,JSON.stringify({projectId,ownerUid,destination,passwordFile}));
  await promisify(execFile)(process.execPath,[path.resolve(__dirname,'../../tools/backup.cjs'),configPath],{timeout:60000});
  const files=await fs.readdir(destination);assert.equal(files.length,1);
  const d=B.decode(await fs.readFile(path.join(destination,files[0]),'utf8'),'synthetic-password');
  assert.equal(d.entries[0].final,42.15);assert.equal(d.settings.financeNotes,'synthetic');
  assert.equal((await root.collection('expenses').doc('fixture').get()).data().final,42.15);
 }finally{await deleteApp(app);await fs.rm(dir,{recursive:true,force:true});}
});
