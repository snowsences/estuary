/* Windowed history: keep only the visible rows plus overscan in the DOM.
 * Prefix sums support variable row heights; measured heights replace estimates.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EstuaryHistoryWindow=api;})(globalThis,function(){
'use strict';
function prefix(heights){const p=new Float64Array(heights.length+1);for(let i=0;i<heights.length;i++){const h=heights[i];p[i+1]=p[i]+(Number.isFinite(h)&&h>0?h:86);}return p;}
function firstAfter(p,value){let lo=0,hi=p.length;while(lo<hi){const mid=(lo+hi)>>>1;if(p[mid]<=value)lo=mid+1;else hi=mid;}return lo;}
function range(p,top,height,overscan=650){
 const n=p.length-1,total=p[n]||0;
 if(n===0||top+height+overscan<0||top-overscan>=total)return {start:0,end:0,top:0,bottom:total};
 const start=Math.max(0,Math.min(n,firstAfter(p,Math.max(0,top-overscan))-1));
 const end=Math.min(n,Math.max(start+1,firstAfter(p,Math.min(total,top+height+overscan))));
 return {start,end,top:p[start],bottom:total-p[end]};
}
return {prefix,range};
});
