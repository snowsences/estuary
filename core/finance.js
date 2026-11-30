/* Pure, independently testable helpers. No DOM or financial data storage. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EstuaryFinance=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const cents=value=>{const n=Number(value);if(!Number.isFinite(n))return 0;const a=Math.abs(n);return Math.sign(n)*Math.round((a+Number.EPSILON*a)*100)||0;};
  const dollars=n=>n/100;
  const sum=values=>dollars(values.reduce((s,n)=>s+cents(n),0));
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const monthIndex=id=>Number(id.slice(0,4))*12+Number(id.slice(5,7))-1;
  const monthDistance=(a,b)=>monthIndex(b)-monthIndex(a);
  const median=values=>{if(!values.length)return null;const s=[...values].sort((a,b)=>a-b);return(s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;};
  const seasonal=(months,id,key)=>{const samples=months.filter(m=>m.id<id&&m.id.slice(5,7)===id.slice(5,7)).map(m=>m[key]).filter(Number.isFinite);return {count:samples.length,median:median(samples)};};
  const inflationAdjusted=(value,from,to,rate)=>value*Math.pow(1+rate/100,monthDistance(from,to)/12);
  const freshness=(date,now=new Date())=>date?Math.max(0,Math.floor((Date.parse(dateKey(now)+'T12:00:00Z')-Date.parse(date+'T12:00:00Z'))/86400000)):null;
  // BLS CUUR0000SA0, CPI-U all items, US city average, NSA, 1982-84=100.
  // Published table retrieved 2026-11-30. October 2025 deliberately absent.
  // https://www.bls.gov/regions/mid-atlantic/data/consumerpriceindexhistorical_us_table.htm
  const cpiYears={"2016":[236.916,237.111,238.132,239.261,240.229,241.018,240.628,240.849,241.428,241.729,241.353,241.432],"2017":[242.839,243.603,243.801,244.524,244.733,244.955,244.786,245.519,246.819,246.663,246.669,246.524],"2018":[247.867,248.991,249.554,250.546,251.588,251.989,252.006,252.146,252.439,252.885,252.038,251.233],"2019":[251.712,252.776,254.202,255.548,256.092,256.143,256.571,256.558,256.759,257.346,257.208,256.974],"2020":[257.971,258.678,258.115,256.389,256.394,257.797,259.101,259.918,260.28,260.388,260.229,260.474],"2021":[261.582,263.014,264.877,267.054,269.195,271.696,273.003,273.567,274.31,276.589,277.948,278.802],"2022":[281.148,283.716,287.504,289.109,292.296,296.311,296.276,296.171,296.808,298.012,297.711,296.797],"2023":[299.17,300.84,301.836,303.363,304.127,305.109,305.691,307.026,307.789,307.671,307.051,306.746],"2024":[308.417,310.326,312.332,313.548,314.069,314.175,314.54,314.796,315.301,315.664,315.493,315.605],"2025":[317.671,319.082,319.799,320.795,321.465,322.561,323.048,323.976,324.8,null,324.122,324.054],"2026":[325.252,326.785,330.213,333.02,335.123,333.952,333.918,334.98,336.94,337.511]};
  const cpiIndex=id=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(id))return null;return cpiYears[id.slice(0,4)]?.[Number(id.slice(5))-1]??null;};
  const cpiAdjusted=(value,from,to)=>{const a=cpiIndex(from),b=cpiIndex(to);return Number.isFinite(value)&&a>0&&b>0?dollars(cents(value*b/a)):null;};
  const cpiThrough='2026-10';
  // Encode only recognized monetary fields, preserving every other value verbatim.
  // Numeric percentages, years, counts and timestamps must never be scaled.
  const moneyKeys=new Set(['water','electricity','gas','groceries','spending','cashOffset','savedLocked','fixedExpenses','kevinMortgage','meganR1','meganR2','incomePaycheck','monthlyIncome','mortgagePayment','original','final','amount','total','currentTotal','annualGoal','yearlyContribution','balance','investments','assets','liabilities','target','allocated','starting','monthly','paycheck','deposit','withdrawal','cash','retirementIncome','monthlyContribution']);
  function monetaryTransform(value,decode=false){
    if(Array.isArray(value))return value.map(v=>monetaryTransform(v,decode));
    if(value===null||typeof value!=='object')return value;
    return Object.fromEntries(Object.entries(value).map(([k,v])=>{
      if(moneyKeys.has(k)){
        if(decode&&v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===1&&Object.hasOwn(v,'$estuaryCents')){
          if(!Number.isSafeInteger(v.$estuaryCents))throw Error('Invalid stored integer currency');
          return [k,dollars(v.$estuaryCents)];
        }
        if(!decode&&typeof v==='number'&&Number.isFinite(v)){
          const c=cents(v);
          if(Number.isSafeInteger(c)&&Math.abs(v-dollars(c))<=1e-9)return [k,{$estuaryCents:c}];
        }
      }
      return [k,monetaryTransform(v,decode)];
    }));
  }
  const encodeMoney=v=>monetaryTransform(v,false),decodeMoney=v=>monetaryTransform(v,true);
  function invalidMoneyFields(value,path=''){
    const errors=[];
    if(!value||typeof value!=='object')return errors;
    for(const [k,v] of Object.entries(value)){
      const p=path?path+'.'+k:k;
      if(moneyKeys.has(k)&&v!=null&&!Array.isArray(v)&&typeof v!=='object'){
        if(typeof v!=='number'&&(typeof v!=='string'||v.trim()===''||!Number.isFinite(Number(v)))||!Number.isFinite(Number(v))||Math.abs(Number(v))>Number.MAX_SAFE_INTEGER/100)errors.push(p);
      }else if(v&&typeof v==='object')errors.push(...invalidMoneyFields(v,p));
    }
    return errors;
  }
  // Calendar-month reminder: clamp month-end dates (Jan 31 -> Feb 28/29).
  function nextBackupDate(day){
    if(typeof day!=='string'||!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day))return null;
    const [y,m,d]=day.split('-').map(Number),date=new Date(y,m-1,d,12);
    if(dateKey(date)!==day)return null;
    const last=new Date(y,m+1,0,12).getDate();
    return dateKey(new Date(y,m,Math.min(d,last),12));
  }
  function backupReminderState(stored,today){
    const valid=d=>nextBackupDate(d)!==null&&d<=today;
    const started=valid(stored?.started)?stored.started:today;
    const lastExport=valid(stored?.lastExport)?stored.lastExport:null;
    const due=nextBackupDate(lastExport||started);
    return {started,lastExport,due,overdue:Boolean(due&&today>=due)};
  }
  return {cents,dollars,sum,dateKey,monthDistance,median,seasonal,inflationAdjusted,freshness,cpiIndex,cpiAdjusted,cpiThrough,encodeMoney,decodeMoney,invalidMoneyFields,nextBackupDate,backupReminderState};
});
