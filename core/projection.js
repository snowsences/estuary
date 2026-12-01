/* Projection engine. Monthly end-of-period flows; annual rates are effective rates.
   No tax, fee or investment recommendation assumptions. Cash is drawn before investments. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EstuaryProjection=api;})(globalThis,function(){
  'use strict';
  const clamp=(v,min,max,fallback=0)=>{const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;};
  const month=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v))?String(v):'';
  const id=v=>/^[a-zA-Z0-9_-]{1,100}$/.test(String(v))?String(v):'';
  const key=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  const schedule=rows=>(Array.isArray(rows)?rows:[]).slice(0,200).filter(r=>r&&month(r.month)&&['contribution','deposit','withdrawal','income'].includes(r.type)).map(r=>({month:month(r.month),type:r.type,amount:clamp(r.amount,r.type==='contribution'?-1000000:0,1000000000)})).sort((a,b)=>a.month.localeCompare(b.month));
  const scenario=r=>({id:id(r?.id),name:String(r?.name||'Scenario').slice(0,60),starting:clamp(r?.starting,0,1e10),cash:clamp(r?.cash,0,1e10),monthly:clamp(r?.monthly,-1e6,1e6),cashShare:clamp(r?.cashShare,0,100),annual:clamp(r?.annual,-95,50,5),cashRate:clamp(r?.cashRate,-20,30,2),inflation:clamp(r?.inflation,0,20,2.5),spread:clamp(r?.spread,0,30,3),volatility:clamp(r?.volatility,0,80,15),targetYear:Math.trunc(clamp(r?.targetYear,1900,2199,new Date().getFullYear()+20)),milestone:clamp(r?.milestone,0,1e11),includePlans:r?.includePlans!==false,schedule:schedule(r?.schedule),planDates:Object.fromEntries(Object.entries(r?.planDates||{}).filter(([k,v])=>id(k)&&month(v)).slice(0,200))});
  const normalize=v=>({scenarios:[...new Map((Array.isArray(v?.scenarios)?v.scenarios:[]).slice(0,20).map(scenario).filter(s=>s.id).map(s=>[s.id,s])).values()],liquidIds:[...new Set((Array.isArray(v?.liquidIds)?v.liquidIds:[]).map(id).filter(Boolean))].slice(0,200),autoSnapshots:v?.autoSnapshots===true,inflationRate:clamp(v?.inflationRate,0,20,2.5)});
  function project(input,plans=[],now=new Date(),returns){
    const s=scenario(input),start=new Date(now.getFullYear(),now.getMonth(),1),months=Math.max(0,Math.min(732,(s.targetYear-start.getFullYear())*12+12-start.getMonth()));
    let invested=s.starting,cash=s.cash,principal=invested+cash,monthly=s.monthly,shortfall=0,firstShortfall=null,milestoneDate=s.milestone&&invested+cash>=s.milestone?key(start):null,withdrawals=0;
    const cr=Math.pow(1+s.cashRate/100,1/12)-1,base=Math.pow(1+s.annual/100,1/12)-1;
    const points=[{date:key(start),value:invested+cash,real:invested+cash,principal,invested,cash,shortfall}];
    const draw=n=>{const c=Math.min(Math.max(cash,0),n);cash-=c;n-=c;const i=Math.min(Math.max(invested,0),n);invested-=i;n-=i;shortfall+=n;};
    const add=n=>{if(n<0){draw(-n);return;}const c=n*s.cashShare/100;cash+=c;invested+=n-c;};
    const planMap=new Map();
    if(s.includePlans)for(const p of plans){if(!p||p.completed)continue;let m=month(s.planDates[p.id]||String(p.date).slice(0,7));if(!m)continue;if(m<key(start))m=key(start);planMap.set(m,(planMap.get(m)||0)+clamp(p.target,0,1e9));}
    let income=0;
    const events=new Map();for(const e of s.schedule){if(!events.has(e.month))events.set(e.month,[]);events.get(e.month).push(e);}
    for(let n=0;n<months;n++){
      const date=key(new Date(start.getFullYear(),start.getMonth()+n,1));
      invested*=1+(returns?returns(n,base):base);cash*=1+cr;
      const rows=events.get(date)||[];
      for(const r of rows){if(r.type==='contribution')monthly=r.amount;if(r.type==='income')income=r.amount;}
      add(monthly+income);principal+=monthly+income;
      for(const r of rows){if(r.type==='deposit'){add(r.amount);principal+=r.amount;}if(r.type==='withdrawal'){draw(r.amount);principal-=r.amount;withdrawals+=r.amount;}}
      const spend=planMap.get(date)||0;if(spend){draw(spend);principal-=spend;withdrawals+=spend;}
      if(shortfall>0&&!firstShortfall)firstShortfall=date;
      const value=invested+cash-shortfall;
      if(s.milestone&&!milestoneDate&&value>=s.milestone)milestoneDate=date;
      points.push({date,value,real:value/Math.pow(1+s.inflation/100,(n+1)/12),principal,invested,cash,shortfall});
    }
    return {points,...points.at(-1),firstShortfall,milestoneDate,withdrawals};
  }
  function monteCarlo(input,plans=[],now=new Date(),trials=300,seed=104729){
    const s=scenario(input),v=s.volatility/100/Math.sqrt(12),mu=Math.log(1+s.annual/100)/12-v*v/2;
    let state=seed>>>0;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state+1)/4294967297;};
    const vals=[];let failures=0;
    for(let i=0;i<Math.min(2000,Math.max(1,trials));i++){const r=project(s,plans,now,()=>Math.exp(mu+v*Math.sqrt(-2*Math.log(rand()))*Math.cos(2*Math.PI*rand()))-1);vals.push(r.value);if(r.firstShortfall)failures++;}
    vals.sort((a,b)=>a-b);const percentile=p=>vals[Math.round((vals.length-1)*p)];
    return {p10:percentile(.1),median:percentile(.5),p90:percentile(.9),shortfallProbability:failures/vals.length,trials:vals.length};
  }
  function forecast(current,history,saved){
    if(!current||!history.length)return null;
    const sorted=[...history].sort((a,b)=>a.id.localeCompare(b.id)).slice(-12),median=xs=>{const a=[...xs].sort((a,b)=>a-b);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;};
    const fields=['spending','groceries','water','electricity','gas'];
    const estimate=(sample)=>{const m={...current};for(const k of fields)m[k]=Math.max(current[k]||0,sample[k]||0);return saved(m);};
    const middle=Object.fromEntries(fields.map(k=>[k,median(sorted.map(m=>Number(m[k])||0))]));
    const possible=sorted.map(estimate).sort((a,b)=>a-b);
    return {value:estimate(middle),low:possible[0],high:possible.at(-1),count:sorted.length};
  }
  return {scenario,normalize,project,monteCarlo,forecast};
});
