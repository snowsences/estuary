#!/usr/bin/env node
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const B=require('./backup-core.cjs');
async function main(){
 if(process.argv.length!==3||!path.isAbsolute(process.argv[2]))throw Error('Usage: node tools/backup.cjs <absolute-path-to-private-config.json>');
 const config=JSON.parse(await fs.readFile(process.argv[2],'utf8'));
 for(const key of ['projectId','ownerUid','destination','passwordFile'])if(typeof config[key]!=='string'||!config[key])throw Error('Missing config field '+key);
 if(!/^[a-z][a-z0-9-]{4,62}$/.test(config.projectId)||!/^[A-Za-z0-9_-]{1,128}$/.test(config.ownerUid))throw Error('Invalid explicit project/owner');
 if(!path.isAbsolute(config.destination)||!path.isAbsolute(config.passwordFile))throw Error('Absolute paths required');
 if(process.env.FIRESTORE_EMULATOR_HOST&&!config.projectId.startsWith('demo-'))throw Error('Emulator mode requires a demo project');
 if(!process.env.FIRESTORE_EMULATOR_HOST&&config.projectId.startsWith('demo-'))throw Error('Demo project requires a local emulator');
 const password=(await fs.readFile(config.passwordFile,'utf8')).replace(/\r?\n$/,'');
 if(password.length<12)throw Error('Backup password must have at least 12 characters');
 const {initializeApp,applicationDefault,deleteApp}=require('firebase-admin/app');
 const {initializeFirestore}=require('firebase-admin/firestore');
 const app=initializeApp({credential:applicationDefault(),projectId:config.projectId});
 try{
  const db=initializeFirestore(app,{preferRest:true}),root=db.collection('users').doc(config.ownerUid);
  // A single read-only server transaction, never a sequence of independent snapshots.
  const data=await db.runTransaction(async tx=>B.capture({
   list:async collection=>(await tx.get(root.collection(collection))).docs.map(d=>({id:d.id,value:d.data()})),
   get:async(collection,id)=>{const d=await tx.get(root.collection(collection).doc(id));return d.exists?d.data():null;}
  }),{readOnly:true});
  const result=await B.writeVerified(config.destination,data,password);
  console.log('Verified encrypted backup: '+path.basename(result));
 }finally{await deleteApp(app);}
}
main().catch(error=>{console.error('Backup failed: '+error.message);process.exitCode=1;});
