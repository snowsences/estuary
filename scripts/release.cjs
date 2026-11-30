const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const names = ['index.html','sw.js','core/bootstrap.js','core/projection-worker.js','features/financial-insights.js'];
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const sources = Object.fromEntries(names.map(name=>[name,read(name)]));
const version = Number(sources['index.html'].match(/name="estuary-release" content="(\d+)"/)?.[1]);
if (!Number.isSafeInteger(version)||version<1) throw Error('Missing release metadata');
const pattern= /((?:styles\.css|app\.js|finance\.js|initial-seed\.js|history-window\.js|ledger\.js|projection\.js|storage\.js|bootstrap\.js|recovery\.js|financial-insights\.js|projection-worker\.js)\?v=)(\d+)/g;
const check = (src,v)=> {
 if (Number(src['sw.js'].match(/const RELEASE=(\d+)/)?.[1])!==v) throw Error('Service worker version mismatch');
 for (const [name,s] of Object.entries(src)) for (const m of s.matchAll(pattern)) if(Number(m[2])!==v) throw Error(name+': inconsistent '+m[0]);
};
if(process.argv[2]==='--bump'){
 const v=Number(process.argv[3]);
 if(!Number.isSafeInteger(v)||v<=version) throw Error('Specify a release greater than '+version);
 for(const name of names) sources[name]=sources[name].replace(pattern,(_,prefix)=>prefix+v).replace(/(name="estuary-release" content=")\d+/g,(_,prefix)=>prefix+v).replace(/(const RELEASE=)\d+/g,(_,prefix)=>prefix+v);
 check(sources,v);
 for(const name of names) fs.writeFileSync(path.join(root,name),sources[name]);
 console.log('Release updated to '+v+'; review and commit all changes together.');
}else {check(sources,version);console.log('Release '+version+' is consistent');}
