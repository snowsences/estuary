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
  return {cents,dollars,sum,dateKey,monthDistance,median,seasonal,inflationAdjusted,freshness};
});
