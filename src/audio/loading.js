// Retry only transient failures. A cooldown bounds requests during long outages.
export class AudioLoader {
 constructor({fetcher=(...args)=>fetch(...args),sleep=ms=>new Promise(r=>setTimeout(r,ms)),now=()=>Date.now()}={}){this.fetcher=fetcher;this.sleep=sleep;this.now=now;this.blocked=new Map();this.decodeFailures=new Map();}
 async decoded(ctx,url){
  const bytes=await this.bytes(url),key=String(url);
  try{const buffer=await ctx.decodeAudioData(bytes);this.decodeFailures.delete(key);return buffer;}
  catch(e){const count=(this.decodeFailures.get(key)||0)+1;this.decodeFailures.set(key,count);this.blocked.set(key,this.now()+Math.min(60000,5000*2**Math.min(count-1,4)));throw e;}
 }
 async bytes(url){
  const key=String(url);if((this.blocked.get(key)||0)>this.now())throw Error('Audio retry cooldown');
  for(let attempt=0;attempt<3;attempt++){
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
   try{const r=await this.fetcher(url,{signal:controller.signal});if(!r.ok){const e=Error('HTTP '+r.status);e.permanent=r.status>=400&&r.status<500&&r.status!==408&&r.status!==429;throw e;}const bytes=await r.arrayBuffer();this.blocked.delete(key);return bytes;}
   catch(e){if(e.permanent||attempt===2){this.blocked.set(key,this.now()+(e.permanent?60000:5000));throw e;}await this.sleep(150*3**attempt);}
   finally{clearTimeout(timeout);}
  }
 }
}
