/* Pure finance and ledger calculations. Browser global and CommonJS exports share one implementation. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./finance.js'):root.EstuaryFinance);if(typeof module==='object'&&module.exports)module.exports=api;else root.EstuaryLedger=api;})(globalThis,function(F){
'use strict';
const round=n=>F.dollars(F.cents(n)),num=n=>Number.isFinite(Number(n))?round(n):0;
const freshMonth=id=>({id,label:new Date(Number(id.slice(0,4)),Number(id.slice(5,7))-1,1).toLocaleDateString('en-US',{month:'long',year:'numeric'}),spending:0,groceries:0,water:0,electricity:0,gas:0,cashOffset:0,notes:''});
function investmentFlow(entry){return ['Withdrawal','Transfer out'].includes(entry.contributionType)?-entry.amount:entry.amount;}
function investmentReturns(history,flows){
  if(history.length<2)return {xirr:null,twr:null};
  const ordered=[...new Map([...history].sort((a,b)=>a.date.localeCompare(b.date)).map(x=>[x.date,x])).values()];
  if(ordered.length<2)return {xirr:null,twr:null};
  const first=ordered[0],last=ordered.at(-1),relevant=flows.filter(f=>f.date>first.date&&f.date<=last.date);
  const byDate=new Map();
  for(const f of relevant)byDate.set(f.date,(byDate.get(f.date)||0)+investmentFlow(f));
  const cash=[{date:first.date,amount:-first.total},...relevant.map(f=>({date:f.date,amount:-investmentFlow(f)})),{date:last.date,amount:last.total}];
  const time=d=>(Date.parse(d)-Date.parse(first.date))/(365*86400000);
  const npv=r=>cash.reduce((v,f)=>v+f.amount/Math.pow(1+r,time(f.date)),0);
  let xirr=null;
  if(cash.some(f=>f.amount<0)&&cash.some(f=>f.amount>0)&&time(last.date)>0){
    const roots=[];let left=-.9999,fl=npv(left);
    for(let i=1;i<=180;i++){
      const right=Math.exp(Math.log(.0001)+i/180*Math.log(1000000))-1,fr=npv(right);
      if(Number.isFinite(fl)&&Number.isFinite(fr)&&(fl===0||fr===0||fl*fr<0)){
        let a=left,b=right,fa=fl;for(let j=0;j<70;j++){const m=(a+b)/2,fm=npv(m);if(fa*fm<=0)b=m;else{a=m;fa=fm;}}
        const root=(a+b)/2;if(!roots.some(r=>Math.abs(r-root)<1e-5))roots.push(root);
      }left=right;fl=fr;
    }
    if(roots.length===1)xirr=roots[0]*100;
  }
  const dates=new Set(ordered.map(x=>x.date));let twr=null;
  if([...byDate.keys()].every(d=>dates.has(d))){
    let product=1,valid=true;
    for(let i=1;i<ordered.length;i++){
      const previous=ordered[i-1].total,end=ordered[i].total-(byDate.get(ordered[i].date)||0);
      if(previous<=0||end<0){valid=false;break;}product*=end/previous;
    }
    if(valid)twr=(product-1)*100;
  }
  return {xirr,twr};
}

function ledgerContribution(record,kind){
  if(!record)return null;
  return {month:record.month,field:kind==='extraIncome'?'spending':record.type.toLowerCase(),cents:F.cents(kind==='extraIncome'?-record.amount:record.final)};
}
function ledgerDeltas(previous,next,kind){
  const result=new Map();
  for(const [record,sign] of [[previous,-1],[next,1]]){
    const c=ledgerContribution(record,kind);if(!c)continue;
    if(!result.has(c.month))result.set(c.month,{});
    const fields=result.get(c.month);fields[c.field]=(fields[c.field]||0)+sign*c.cents;
  }
  return result;
}

function mergeRestoredLedger(remote,incoming){
  const merge=(a,b)=>[...new Map([...a,...b].map(x=>[x.id,{...x}])).values()];
  const entries=merge(remote.entries,incoming.entries),extraIncome=merge(remote.extraIncome,incoming.extraIncome);
  const aggregate=(expenses,income)=>{
    const map=new Map();
    for(const [rows,kind] of [[expenses,'expenses'],[income,'extraIncome']])for(const row of rows){
      const c=ledgerContribution(row,kind);if(!map.has(c.month))map.set(c.month,{});
      const m=map.get(c.month);m[c.field]=(m[c.field]||0)+c.cents;
    }return map;
  };
  const old=aggregate(remote.entries,remote.extraIncome),backup=aggregate(incoming.entries,incoming.extraIncome),combined=aggregate(entries,extraIncome);
  const inIds=new Set(incoming.months.map(m=>m.id));
  const months=merge(remote.months,incoming.months);
  const known=new Set(months.map(m=>m.id));
  for(const id of combined.keys())if(!known.has(id))months.push(freshMonth(id));
  for(const m of months){
    const base=(inIds.has(m.id)?backup:old).get(m.id)||{},next=combined.get(m.id)||{};
    for(const k of ['spending','groceries','water','electricity','gas'])m[k]=round(num(m[k])+((next[k]||0)-(base[k]||0))/100);
  }
  return {months,entries,extraIncome};
}

function financialProjection(config,plans=[],startDate=new Date()){
  const rate=Math.pow(1+config.annual/100,1/12)-1;
  let value=config.starting,principal=config.starting,withdrawals=0;
  const target=Number(config.targetYear);
  const months=Number.isInteger(target)&&target>0?Math.max(0,Math.min(732,(target-startDate.getFullYear())*12+12-startDate.getMonth())):config.years*12;
  const points=[{year:target?'Now':0,value,principal,real:value}];
  const first=new Date(startDate.getFullYear(),startDate.getMonth(),1);
  for(let m=1;m<=months;m++){
    const date=new Date(first.getFullYear(),first.getMonth()+m-1,1);
    const id=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
    const spend=config.includePlans?plans.filter(p=>!p.completed&&(p.date.slice(0,7)===id||(m===1&&p.date.slice(0,7)<id))).reduce((n,p)=>n+p.target,0):0;
    value=value*(value>=0?1+rate:1)+config.monthly-spend;
    principal+=config.monthly-spend;withdrawals+=spend;
    if(target?date.getMonth()===11||m===months:m%12===0)points.push({year:target?date.getFullYear():m/12,value,principal,real:value/Math.pow(1+config.inflation/100,m/12)});
  }
  return {points,value,principal,withdrawals,real:points.at(-1).real};
}

function spendingBreakdown(month, source) {
  const cents = F.cents;
  const expenses = source.entries
    .filter(entry => entry.month === month.id && entry.type === 'Spending')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const income = source.extraIncome
    .filter(entry => entry.month === month.id)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const expenseCents = expenses.reduce((sum, entry) => sum + cents(entry.final), 0);
  const incomeCents = income.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const recordedCents = expenseCents - incomeCents;
  const displayedCents = cents(month.spending);
  return { expenses, income, expenseCents, incomeCents, recordedCents, displayedCents,
    differenceCents: displayedCents - recordedCents };
}

function lockedSavingsChange(month,fields){
 if(month.savedLocked==null||!month.costBasis)return null;
 const sum=F.cents(month.savedLocked),share=Number(month.costBasis.foodShare)/100;
 const foodBefore=F.cents((month.groceries||0)*share),foodAfter=F.cents(((month.groceries||0)+(fields.groceries||0)/100)*share);
 const cost=(fields.spending||0)+(fields.water||0)+(fields.electricity||0)+(fields.gas||0)+foodAfter-foodBefore-(fields.cashOffset||0);
 return F.dollars(sum-cost);
}
return {investmentFlow,investmentReturns,ledgerContribution,ledgerDeltas,mergeRestoredLedger,financialProjection,spendingBreakdown,lockedSavingsChange};
});
