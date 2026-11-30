importScripts('projection.js?v=142');
self.onmessage=e=>{try{const {requestId,scenario,plans,date}=e.data;self.postMessage({requestId,result:EstuaryProjection.monteCarlo(scenario,plans,new Date(date))});}catch(error){self.postMessage({requestId:e.data?.requestId,error:String(error.message)});}};
