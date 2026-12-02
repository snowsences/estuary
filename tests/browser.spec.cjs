/* Synthetic data only; the Firebase module is replaced with a deterministic local adapter.
   No live Firebase project, Google account, or personal financial data is contacted. */
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const uid=source.match(/ownerUid\s*=\s*'([^']+)'/)[1];
const fixture={months:[{id:'2026-01',water:20,electricity:30,gas:15,groceries:80,spending:40,cashOffset:0,ledgerComplete:true}],entries:[{id:'fixture-expense',month:'2026-01',type:'Spending',original:40,modifier:1,final:40,comment:'Synthetic fixture',createdAt:'2026-01-10T12:00:00Z'}],extraIncome:[],todos:[],investments:[],investmentBalances:[],accounts:[],settings:{monthlyIncome:2000,fixedExpenses:500,foodShare:50}};
function firebaseAdapter(uid,fixture,mode='normal'){
 const docs=new Map(),listeners=new Set();let authCallback;
 const root='users/'+uid+'/';
 if(mode==='normal'){
 for(const m of fixture.months)docs.set(root+'months/'+m.id,m);
 for(const e of fixture.entries)docs.set(root+'expenses/'+e.id,e);
 docs.set(root+'budget/settings',{settings:fixture.settings,updatedAt:1});
 docs.set(root+'budget/financeNotes',{notes:['','','',''],updatedAt:1});
 docs.set(root+'budget/investmentSettings',{investmentAccounts:[{id:'ira',name:'Synthetic IRA',type:'IRA',annualGoal:0,currentTotal:0,archived:false}],updatedAt:1});
 }else if(mode==='partial')docs.set(root+'expenses/remote-only',{id:'remote-only',final:999});
 const clone=v=>structuredClone(v),metadata={fromCache:false,hasPendingWrites:false};
 const snap=p=>({id:p.split('/').at(-1),metadata,exists:()=>docs.has(p),data:()=>clone(docs.get(p))});
 const query=p=>{const all=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&k.slice(p.length+1).indexOf('/')<0).map(snap);return {docs:all,empty:!all.length,metadata,docChanges:()=>all.map(doc=>({type:'added',doc}))};};
 const emit=l=>l.callback(l.ref.path.split('/').length%2===0?snap(l.ref.path):query(l.ref.path));
 const refresh=()=>{for(const l of listeners)queueMicrotask(()=>{if(listeners.has(l))emit(l);});};
 const merge=(a,b)=>{const out={...(a||{})};for(const [k,v] of Object.entries(b))out[k]=v&&typeof v==='object'&&!Array.isArray(v)?merge(out[k],v):clone(v);return out;};
 const set=(r,v,o)=>{docs.set(r.path,o?.merge?merge(docs.get(r.path),v):clone(v));};
 const api={auth:{},db:{},doc:(_, ...parts)=>({path:parts.join('/')}),collection:(_, ...parts)=>({path:parts.join('/')}),getDoc:async r=>snap(r.path),getDocs:async r=>query(r.path),onSnapshot:(ref,options,callback)=>{if(typeof options==='function')callback=options;const l={ref,callback};listeners.add(l);queueMicrotask(()=>{if(listeners.has(l))emit(l)});return()=>listeners.delete(l);},setDoc:async(r,v,o)=>{set(r,v,o);refresh();},deleteDoc:async r=>{docs.delete(r.path);refresh();},runTransaction:async(_,fn)=>{const writes=[];const result=await fn({get:async r=>snap(r.path),set:(r,v,o)=>writes.push(()=>set(r,v,o)),delete:r=>writes.push(()=>docs.delete(r.path))});writes.forEach(w=>w());refresh();return result;},writeBatch:()=>{const writes=[];return {set:(r,v,o)=>writes.push(()=>set(r,v,o)),delete:r=>writes.push(()=>docs.delete(r.path)),commit:async()=>{writes.forEach(w=>w());refresh();}};},GoogleAuthProvider:class{},onAuthStateChanged:(_,cb)=>{authCallback=cb;queueMicrotask(()=>cb({uid,email:'fixture@example.invalid'}));return()=>{};},signInWithPopup:async()=>{},signOut:async()=>authCallback(null)};
 window.EstuaryFirebase={create:()=>api};window.dispatchEvent(new Event('firebase-sdk-ready'));
}
test.beforeEach(async({context,page})=>{
 await context.route('**/firebase-init.js',route=>route.fulfill({contentType:'application/javascript',body:'('+firebaseAdapter.toString()+')('+JSON.stringify(uid)+','+JSON.stringify(fixture)+');'}));
 await context.route(/https:\/\/(?!127\.0\.0\.1)/,route=>route.abort());
 await page.addInitScript(fixture=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('estuary-v1',JSON.stringify(fixture));localStorage.setItem('estuary-financial-queue-v1','[]');}},fixture);
});
test('encrypted migration, navigation and reload preserve records',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await expect(page).toHaveTitle(/Estuary/);
 await expect.poll(()=>page.evaluate(()=>Boolean(window.EstuaryStore))).toBe(true);
 await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 await expect.poll(()=>page.evaluate(()=>window.EstuaryStore?.current?.data?.entries?.length)).toBe(1);
 expect(await page.evaluate(()=>localStorage.getItem('estuary-v1'))).toBeNull();
 await page.locator('.nav-tab[data-tab="history"]').click();
 await expect(page.getByText('Synthetic fixture',{exact:true})).toBeVisible();
 await page.locator('.nav-tab[data-tab="planning"]').click();
 await expect(page.getByText('Advanced projection scenarios',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'New scenario',exact:true}).click();
 await expect(page.locator('.finance-scenario-dialog[open]')).toBeVisible();
 await page.locator('.finance-scenario-dialog').getByRole('button',{name:'Cancel'}).click();
 await page.reload();
 await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 await expect.poll(()=>page.evaluate(()=>window.EstuaryStore?.current?.data?.entries?.length)).toBe(1);
 expect(errors).toEqual([]);
});
test('another tab is blocked without changing the first tab ledger',async({page,context})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const second=await context.newPage();await second.goto('/');
 await expect(second.locator('body')).toHaveClass(/auth-locked/);
 await expect(second.getByText(/already open in another tab/)).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.EstuaryStore?.current?.data?.entries?.length)).toBe(1);
 await second.close();
});

test('portable backup round trip verifies all financial records and rejects wrong passwords',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const result=await page.evaluate(async()=>{const original=structuredClone(data),password='synthetic-test-password',text=await encodePortableBackup(original,password),payload=JSON.parse(text),restored=await decodePortableBackup(payload,password);let wrongRejected=false,tamperRejected=false;try{await decodePortableBackup(payload,'wrong');}catch(_){wrongRejected=true;}try{const bytes=base64ToBytes(payload.ciphertext);bytes[0]^=1;await decodePortableBackup({...payload,ciphertext:bytesToBase64(bytes)},password);}catch(_){tamperRejected=true;}return {equal:canonical(original)===canonical(restored),wrongRejected,tamperRejected};});
 expect(result).toEqual({equal:true,wrongRejected:true,tamperRejected:true});
});

test('schema 3 keeps a recoverable pre-migration snapshot and integer currency round trip',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const result=await page.evaluate(async()=>{await persistFinanceNow();const names=await EstuaryStore.versions();const original=await EstuaryStore.version('snapshot-before-migration');return {schema:EstuaryStore.current.schema,initialAmount:original.data.entries[0].final,hasOriginal:names.includes('snapshot-before-migration'),amount:EstuaryStore.current.data.entries[0].final};});
 expect(result).toEqual({schema:3,initialAmount:40,hasOriginal:true,amount:40});
});

test('display masking is reversible without modifying data or original numeric labels',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const result=await page.evaluate(()=>{const probe=document.createElement('p');probe.textContent='Synthetic 1234';document.body.append(probe);const before=canonical(data);displayMode=true;applyDisplayMode();const masked=probe.textContent;displayMode=false;applyDisplayMode();const restored=probe.textContent;probe.remove();return {masked,restored,unchanged:before===canonical(data)};});
 expect(result).toEqual({masked:'Synthetic 9999',restored:'Synthetic 1234',unchanged:true});
});

test('large transaction history renders only a bounded visible window',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 await page.locator('.nav-tab[data-tab="history"]').click();
 await page.evaluate(()=>{const e=data.entries[0];data.entries=Array.from({length:2500},(_,i)=>({...e,id:'virtual-'+i,comment:'Synthetic row '+i,createdAt:new Date(Date.UTC(2026,0,1,0,i)).toISOString()}));renderHistory();});
 const host=page.locator('[data-history-window]');await expect(host).toBeVisible();
 await expect.poll(()=>host.locator('.history-row').count()).toBeGreaterThan(0);
 expect(await host.locator('.history-row').count()).toBeLessThan(70);
 await page.evaluate(()=>{const el=document.querySelector('[data-history-window]');window.scrollTo(0,window.scrollY+el.getBoundingClientRect().bottom-window.innerHeight+100);});
 await expect.poll(()=>host.locator('[data-window-index="2499"]').count()).toBe(1);
 expect(await host.locator('.history-row').count()).toBeLessThan(70);
});

test('unknown remote baseline fails closed and identical edits remain safe',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const checks=await page.evaluate(()=>{let blocked=false,conflict=false;try{assertExpected({kind:'set',value:{final:30}},{final:20});}catch(e){blocked=e.name==='FinanceConflict';}try{assertExpected({kind:'set',expected:{final:10},value:{final:30}},{final:20});}catch(e){conflict=e.name==='FinanceConflict';}assertExpected({kind:'set',expected:null,value:{final:30}},null);return {blocked,conflict};});
 expect(checks).toEqual({blocked:true,conflict:true});
});

async function setRemoteFixture(page,mode){await page.route('**/firebase-init.js',route=>route.fulfill({contentType:'application/javascript',body:'('+firebaseAdapter.toString()+')('+JSON.stringify(uid)+','+JSON.stringify(fixture)+','+JSON.stringify(mode)+');'}));}
test('first-time cloud import succeeds atomically and preserves the original ledger',async({page})=>{
 await setRemoteFixture(page,'empty');await page.goto('/');
 await expect(page.locator('#authGate')).toBeAttached({timeout:30000});
 await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:30000});
 await expect.poll(()=>page.evaluate(()=>financialReady&&confirmedFinanceRefs.size===10)).toBe(true);
 const result=await page.evaluate(async()=>{const s=await firebaseClient.getDocs(firebaseClient.collection(firebaseClient.db,...firebasePath('expenses')));return {count:s.docs.length,amount:s.docs[0]?.data().final,local:data.entries.length};});
 expect(result).toEqual({count:1,amount:40,local:1});
});
test('partial cloud data blocks initial import and allows authenticated recovery export',async({page})=>{
 await setRemoteFixture(page,'partial');await page.goto('/');
 await expect(page.locator('#authGateStatus')).toContainText('Cloud contains existing expenses',{timeout:30000});
 await expect(page.locator('#gateRecoveryExport')).toBeVisible();
 await page.locator('#gateRecoveryExport').click();
 await expect(page.locator('dialog.authorized-recovery-dialog[open]')).toBeVisible();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 const result=await page.evaluate(async()=>{const remote=await firebaseClient.getDocs(firebaseClient.collection(firebaseClient.db,...firebasePath('expenses')));return {remote:remote.docs[0].id,local:EstuaryStore.current.data.entries[0].id};});
 expect(result).toEqual({remote:'remote-only',local:'fixture-expense'});
});

test('settings patches remove nested keys without overwriting unrelated settings and reject conflicting edits',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const result=await page.evaluate(async()=>{
  const ref=firebaseClient.doc(firebaseClient.db,...firebasePath('budget'),'settings'),base={settings:{historicTravel:{'2024':{total:20},'2025':{total:30}},monthlyIncome:2000},updatedAt:1};
  // Test the transaction directly with its own confirmed before-image, not by modifying production.
  await firebaseClient.setDoc(ref,{...base,settings:{...base.settings,monthlyIncome:3000}});
  const op={kind:'settingsPatch',collection:'budget',id:'settings',uid:firebaseUser.uid,expected:base,value:{settings:{historicTravel:{'2025':{total:30}}},updatedAt:2}};
  const applied=await commitFinancial(op);
  let conflict=false;try{await commitFinancial({...op,value:{settings:{historicTravel:{}},updatedAt:3}});}catch(e){conflict=e.name==='FinanceConflict';}
  return {removed:!Object.hasOwn(applied.settings.historicTravel,'2024'),income:applied.settings.monthlyIncome,conflict};
 });expect(result).toEqual({removed:true,income:3000,conflict:true});
});

test('monthly reminder survives reload, cancel does not reset, current manual export clears it',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('estuary-manual-backup-reminder-v1',JSON.stringify({started:'2020-01-01',lastExport:'2020-01-01'}));Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false});});
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const banner=page.locator('#backupReminder');await expect(banner).toBeVisible();
 await banner.getByRole('button',{name:'Back up now'}).click();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(banner).toBeVisible();
 await banner.getByRole('button',{name:'Back up now'}).click();
 await expect(page.getByText(/Choose a four-digit PIN for this backup/)).toBeVisible();
 await page.getByLabel('Encrypt backup',{exact:true}).fill('4827');
 const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Continue',exact:true}).click();await downloaded;
 await expect(banner).toBeHidden();
 const record=await page.evaluate(()=>JSON.parse(localStorage.getItem('estuary-manual-backup-reminder-v1')));
 expect(record.lastExport).toBe(await page.evaluate(()=>localDateKey()));
 await page.locator('.nav-tab[data-tab="settings"]').click();
 await expect(page.locator('#manualBackupStatus')).toContainText('Last manual export on this device');
 await expect(page.locator('#externalBackupSetup')).toHaveCount(0);
});

test('sign out is refused while cloud data is unconfirmed',async({page})=>{
 await page.goto('/');await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 const result=await page.evaluate(async()=>{confirmedFinanceRefs.clear();await signOutFirebase();return {owner:financialOwner(),retained:EstuaryStore.current?.data?.entries?.length};});
 expect(result).toEqual({owner:true,retained:1});
});

test('overview always shows every section regardless of retired visibility preferences',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('estuary-overview-visibility',JSON.stringify({metrics:false,utility:false,insights:false,bills:false,food:false,spending:false,savings:false,categories:false})));
 await page.goto('/');await expect(page.locator('#authGate')).toBeAttached();await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 await expect(page.locator('#metrics')).toBeVisible();await expect(page.locator('#chartArea')).toBeVisible();await expect(page.locator('#overviewCustomize')).toHaveCount(0);
 await expect(page.locator('#overview .overview-user-hidden')).toHaveCount(0);
 expect(await page.evaluate(()=>localStorage.getItem('estuary-overview-visibility'))).toBeNull();
});

test('mobile Months table and year strip allow vertical touch scrolling while retaining horizontal pan',async({page,isMobile})=>{
 test.skip(!isMobile,'Real touch gestures on the mobile project');
 await page.setViewportSize({width:390,height:700});
 await page.goto('/');await expect(page.locator('#authGate')).toBeAttached();await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 await page.locator('.nav-tab[data-tab="months"]').click();
 const table=page.locator('#months .table-wrap'),strip=page.locator('#yearTimeline');
 await expect(table).toBeVisible();await expect.poll(()=>table.locator('tbody tr').count()).toBe(12);
 await expect.poll(()=>page.evaluate(()=>document.scrollingElement.scrollHeight-innerHeight)).toBeGreaterThan(100);
 const cdp=await page.context().newCDPSession(page);
 async function swipe(x,y,dx,dy){
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=10;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/10,y:y+dy*i/10}]});await page.waitForTimeout(20);}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 await page.evaluate(()=>window.scrollTo(0,0));
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
 const b=await table.boundingBox(),navTop=await page.locator('.main-nav').evaluate(e=>e.getBoundingClientRect().top);const start=Math.min(navTop-24,b.y+b.height-20);expect(start-b.y).toBeGreaterThan(30);
 await swipe(45,start,0,-115);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(50);
 await page.waitForTimeout(250);
 const prior=await page.evaluate(()=>scrollY);
 const visible=await table.boundingBox();const upper=Math.max(90,visible.y+20);
 await swipe(45,upper,0,110);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(prior);
 await page.evaluate(()=>window.scrollTo(0,0));await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
 const y=await table.boundingBox();await swipe(280,Math.min(navTop-24,y.y+80),-180,0);
 await expect.poll(()=>table.evaluate(e=>e.scrollLeft)).toBeGreaterThan(40);
 // Directional containment also applies to the horizontal year strip.
 for(const el of [table,strip])expect(await el.evaluate(e=>getComputedStyle(e).overscrollBehaviorY)).toBe('auto');
 await cdp.detach();
});

test('notifications use responsive placement, slide/fade, dismiss independently, and retain Undo',async({page,isMobile})=>{
 await page.goto('/');await expect(page.locator('#authGate')).toBeAttached();await expect(page.locator('body')).not.toHaveClass(/auth-locked/,{timeout:25000});
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>{window.toastUndoCalls=0;notifyFinance('Synthetic notification',{persistent:true});offerFinanceUndo('Synthetic edit',()=>window.toastUndoCalls++);});
 const notice=page.locator('#financeNotice'),undo=page.locator('#financeUndo'),stack=page.locator('#financeToasts');
 await expect(notice).toHaveClass(/is-visible/);await expect(undo).toHaveClass(/is-visible/);
 await expect.poll(()=>notice.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
 const geometry=await stack.evaluate(el=>({top:el.getBoundingClientRect().top,right:innerWidth-el.getBoundingClientRect().right,bottom:el.getBoundingClientRect().bottom,viewport:innerHeight,nav:document.querySelector('.main-nav').getBoundingClientRect().top,offset:getComputedStyle(el).getPropertyValue('--toast-slide-offset').trim()}));
 if(isMobile){expect(geometry.bottom).toBeGreaterThan(geometry.viewport-110);expect(geometry.bottom).toBeLessThanOrEqual(geometry.nav);expect(geometry.offset).toBe('16px');}
 else{expect(geometry.top).toBe(12);expect(geometry.right).toBe(12);expect(geometry.offset).toBe('-16px');
 await page.setViewportSize({width:820,height:900});const tablet=await stack.evaluate(el=>({top:el.getBoundingClientRect().top,right:innerWidth-el.getBoundingClientRect().right}));expect(tablet).toEqual({top:12,right:12});}
 expect(await notice.evaluate(el=>getComputedStyle(el).transitionProperty)).toContain('transform');
 const message=await notice.locator('[data-toast-message]').boundingBox(),close=await notice.getByRole('button',{name:'Dismiss notification'}).boundingBox();expect(close.x).toBeGreaterThan(message.x);
 await notice.getByRole('button',{name:'Dismiss notification'}).click();
 await expect(notice).not.toHaveClass(/is-visible/);await expect.poll(()=>notice.evaluate(el=>el.getBoundingClientRect().height)).toBe(0);
 await expect(undo).toHaveClass(/is-visible/);await undo.getByRole('button',{name:'Undo',exact:true}).click();
 await expect(undo).not.toHaveClass(/is-visible/);expect(await page.evaluate(()=>window.toastUndoCalls)).toBe(1);
 await page.evaluate(()=>offerFinanceUndo('Dismiss test',()=>window.toastUndoCalls++));
 await undo.getByRole('button',{name:'Dismiss undo notification'}).click();expect(await page.evaluate(()=>window.toastUndoCalls)).toBe(1);
});
