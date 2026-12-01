// Audit the shipped browser dependency separately from npm's larger Node distribution.
// Fail closed on unknown high/critical advisories, missing audit output, or a changed shipped SDK.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),audit=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(audit.error||!audit.vulnerabilities||typeof audit.vulnerabilities!=='object')throw Error('Invalid npm audit report');
const sdk=path.join(root,'vendor/firebase/12.18.0');
const files=['firebase-app.js','firebase-auth.js','firebase-firestore.js'];
for(const name of files){
 const s=fs.readFileSync(path.join(sdk,name),'utf8');
 if(/@grpc\/grpc-js|(?:require|from)\s*\(?\s*['"](?:node:)?(?:http2|net|tls|grpc)['"]/.test(s))throw Error('Unexpected Node transport in '+name);
}
const firestore=fs.readFileSync(path.join(sdk,'firebase-firestore.js'),'utf8');
if(!/WebChannel|webchannel/i.test(firestore))throw Error('Expected browser WebChannel transport not identified');
const reviewedPackages=new Set(['@grpc/grpc-js','@firebase/firestore','@firebase/firestore-compat','firebase']);
const reviewedAdvisories=new Set(['GHSA-m9gg-hp2v-232j','GHSA-f596-whhp-79r4']);
const reviewed=(name,seen=new Set())=>{
 if(!reviewedPackages.has(name)||seen.has(name))return false;
 const entry=audit.vulnerabilities[name];
 if(!entry||!Array.isArray(entry.via)||!entry.via.length)return false;
 const visited=new Set([...seen,name]);
 return entry.via.every(v=>typeof v==='string'?reviewed(v,visited):name==='@grpc/grpc-js'&&reviewedAdvisories.has(String(v.url||'').split('/').at(-1)));
};
let failed=false;
for(const [name,entry] of Object.entries(audit.vulnerabilities)){
 console.log(name+': '+entry.severity+'; '+(reviewed(name)?'reviewed Node-only advisory chain; not shipped':'unreviewed'));
 if(['high','critical'].includes(entry.severity)&&!reviewed(name))failed=true;
}
if(failed)throw Error('Unreviewed high/critical dependency advisory');
console.log('Browser distribution check passed. The complete npm audit is retained; Node-only findings are not claimed fixed.');
