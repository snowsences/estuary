/* Standalone read-only backup. No production project, owner or credential defaults. */
'use strict';
const crypto=require('node:crypto'),fs=require('node:fs/promises'),path=require('node:path');
const mapping={months:'months',expenses:'entries',extraIncome:'extraIncome',todos:'todos',investments:'investments',investmentBalances:'investmentBalances',accounts:'accounts'};
const settingsIds=['settings','financeNotes','investmentSettings'];
const noteFields=['financeNotes','financeNotes2','financeNotes3','financeNotes4'];
const safeId=id=>typeof id==='string'&&id.length>0&&id.length<=256&&!id.includes('/')&&id!=='.'&&id!=='..';
function jsonValue(value){
 if(value===null||typeof value==='string'||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value)))return value;
 if(Array.isArray(value))return value.map(jsonValue);
 if(value&&Object.getPrototypeOf(value)===Object.prototype)return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,jsonValue(v)]));
 throw Error('Cloud record contains a non-JSON value; refusing a lossy backup.');
}
function normalizeRecord(row){if(!safeId(row.id))throw Error('Invalid cloud document ID');const raw=jsonValue(row.value);if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid cloud document');if(raw.id!=null&&raw.id!==row.id)throw Error('Document ID mismatch; refusing ambiguous backup');return {...raw,id:row.id};}
async function capture(reader){
 const data={},cloud={};
 // The supplied reader must provide a consistent read-only transaction snapshot.
 for(const [collection,domain] of Object.entries(mapping)){
  const rows=(await reader.list(collection)).filter(r=>collection!=='todos'||/^estuary-todo-[A-Za-z0-9_-]{1,100}$/.test(r.id));
  const seen=new Set();data[domain]=rows.map(row=>{if(seen.has(row.id))throw Error('Duplicate cloud document');seen.add(row.id);return normalizeRecord(row);});
  cloud[collection]=rows.map(row=>({id:row.id,value:jsonValue(row.value)}));
 }
 const settings={};for(const id of settingsIds){const value=await reader.get('budget',id);settings[id]=value===null?null:jsonValue(value);}
 if(!settings.settings?.settings||typeof settings.settings.settings!=='object'||!data.months.length)throw Error('Cloud budget is incomplete; no backup written');
 data.settings={...settings.settings.settings};
 if(settings.financeNotes!==null){if(!Array.isArray(settings.financeNotes.notes))throw Error('Invalid finance notes');for(let i=0;i<4;i++)data.settings[noteFields[i]]=settings.financeNotes.notes[i]??'';}
 if(settings.investmentSettings!==null){if(!Array.isArray(settings.investmentSettings.investmentAccounts))throw Error('Invalid investment account settings');data.settings.investmentAccounts=settings.investmentSettings.investmentAccounts;}
 data.estuaryRecovery={version:1,source:'consistent-cloud-read',cloud:{...cloud,budget:settings},note:'Exact source documents for recovery review. A normal Estuary restore imports the ledger, not this evidence.'};
 return data;
}
function encode(data,password){
 if(typeof password!=='string'||password.length<12)throw Error('Backup password must have at least 12 characters');
 const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),key=crypto.pbkdf2Sync(password,salt,150000,32,'sha256'),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
 try{const body=Buffer.from(JSON.stringify({data,exportedAt:new Date().toISOString()}),'utf8'),encrypted=Buffer.concat([cipher.update(body),cipher.final(),cipher.getAuthTag()]);return JSON.stringify({format:'estuary-encrypted-backup',version:1,kdf:'PBKDF2-SHA-256',iterations:150000,salt:salt.toString('base64'),iv:iv.toString('base64'),ciphertext:encrypted.toString('base64')});}finally{key.fill(0);}
}
function decode(text,password){
 const p=JSON.parse(text);if(p.format!=='estuary-encrypted-backup'||p.version!==1||p.kdf!=='PBKDF2-SHA-256'||p.iterations!==150000)throw Error('Unsupported backup');
 const salt=Buffer.from(p.salt,'base64'),iv=Buffer.from(p.iv,'base64'),encrypted=Buffer.from(p.ciphertext,'base64');if(salt.length!==16||iv.length!==12||encrypted.length<16)throw Error('Malformed backup');
 const key=crypto.pbkdf2Sync(password,salt,150000,32,'sha256');
 try{const d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(encrypted.subarray(-16));return JSON.parse(Buffer.concat([d.update(encrypted.subarray(0,-16)),d.final()]).toString('utf8')).data;}finally{key.fill(0);}
}
async function writeVerified(directory,data,password){
 if(!path.isAbsolute(directory))throw Error('An absolute independent backup directory is required');
 const stat=await fs.stat(directory);if(!stat.isDirectory())throw Error('Backup directory does not exist');
 const name='estuary-backup-'+new Date().toISOString().slice(0,10)+'-'+crypto.randomUUID()+'.json',destination=path.join(directory,name),temporary=destination+'.partial';
 const text=encode(data,password);
 const handle=await fs.open(temporary,'wx',0o600);
 try{await handle.writeFile(text,'utf8');await handle.sync();}finally{await handle.close();}
 const verify=async file=>{const disk=await fs.readFile(file,'utf8');if(disk!==text||JSON.stringify(decode(disk,password))!==JSON.stringify(data))throw Error('Written backup failed verification');};
 await verify(temporary);
 // Hard-link promotion is atomic and refuses to replace an existing destination.
 // If the volume cannot link files, retain the verified .partial and fail explicitly.
 await fs.link(temporary,destination);await verify(destination);await fs.unlink(temporary);
 return destination;
}
module.exports={capture,encode,decode,writeVerified};
