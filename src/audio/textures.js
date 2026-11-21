// Original deterministic sound design. Presentation only; no simulation RNG.
// Periodic envelopes and a short crossfade keep long layers free of hard seams.
export function texture(ctx,family){
 const seconds=8,n=Math.round(ctx.sampleRate*seconds),b=ctx.createBuffer(1,n,ctx.sampleRate),d=b.getChannelData(0);
 let seed=[...family].reduce((a,c)=>Math.imul(a,31)+c.charCodeAt(0),719),low=0,slow=0;
 for(let i=0;i<n;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;const white=seed/2147483648-1,t=i/ctx.sampleRate;
  low+=.035*(white-low);slow+=.003*(white-slow);const swell=.65+.35*Math.sin(2*Math.PI*t/seconds);
  if(family==='jetEngine')d[i]=white*.15+low*.6+Math.sin(2*Math.PI*640*t)*.045;
  else if(family==='rotorEngine')d[i]=(low*1.4+white*.08)*(.25+.75*Math.pow(.5+.5*Math.sin(2*Math.PI*16*t),4));
  else if(family==='navalEngine')d[i]=Math.sin(2*Math.PI*64*t)*.13+low*.8+Math.sin(2*Math.PI*128*t)*.04;
  else if(family==='subEngine')d[i]=Math.sin(2*Math.PI*48*t)*.1+slow*.9;
  else if(family==='reactor')d[i]=Math.sin(2*Math.PI*100*t)*.045+low*.7;
  else if(family==='electronics')d[i]=Math.sin(2*Math.PI*320*t)*.025+low*.2;
  else if(family==='hangar'||family==='launchWorks')d[i]=low*.8+white*.06+Math.sin(2*Math.PI*180*t)*.04*swell;
  else if(family==='river')d[i]=low*1.8+white*.06*(.6+.4*Math.sin(t*2*Math.PI*1.25));
  else if(family==='coast')d[i]=(low*2+white*.12)*(.15+.85*swell*swell);
  else if(family==='rain')d[i]=white*.32+((seed%700)<3?white*.5:0);
  else if(family==='leaves')d[i]=(white-low)*.2*Math.pow(swell,3);
  else if(family==='wake')d[i]=low*2.2*(.6+.4*Math.sin(t*2*Math.PI*.75))+white*.08;
  else if(family==='rigging')d[i]=Math.sin(2*Math.PI*125*t+Math.sin(2*Math.PI*.5*t))*.07*Math.pow(swell,6)+low*.15;
  else if(family==='industry'||family==='workshop'){
   const rate=family==='industry'?4:1.5,phase=(t*rate)%1,hit=Math.exp(-phase*35);
   d[i]=Math.sin(2*Math.PI*(family==='industry'?90:140)*t)*.08+low*.7+hit*(white*.25+Math.sin(t*2*Math.PI*220)*.12);
  }else d[i]=slow*4+low*.25;
 }
 let peak=0,sum=0;for(const x of d){peak=Math.max(peak,Math.abs(x));sum+=x*x;}const gain=Math.min(.7/Math.max(.001,peak),.18/Math.max(.001,Math.sqrt(sum/n)));for(let i=0;i<n;i++)d[i]*=gain;
 const fade=Math.min(Math.round(ctx.sampleRate*.08),n/4);for(let i=0;i<fade;i++){const a=i/fade;d[i]=d[i]*a+d[n-fade+i]*(1-a);} // splice then use the overlapped loop region
 return b;
}
export function motorState(load,previous=0){return load<.08?'idle':load-previous>.12?'accelerating':previous-load>.12?'decelerating':'moving';}

// A transition must persist for half a second; entering the camera is not a start.
export class MotorHistory{
 constructor(){this.samples=[];this.state='idle';this.candidate=null;this.since=0;this.lastEvent=-Infinity;}
 update(load,time){
  this.samples.push({load,time});while(this.samples.length>1&&time-this.samples[0].time>1.2)this.samples.shift();
  const mean=this.samples.reduce((n,s)=>n+s.load,0)/this.samples.length,delta=load-this.samples[0].load;
  const next=mean<.08?'idle':delta>.1?'accelerating':delta<-.1?'decelerating':'moving';
  if(next!==this.candidate){this.candidate=next;this.since=time;}
  let event=null;if(time-this.since>=.5&&next!==this.state){this.state=next;if(this.samples.length>2&&time-this.lastEvent>=2&&['accelerating','decelerating'].includes(next)){event=next;this.lastEvent=time;}}
  return {state:this.state,event};
 }
}
export function motorTransition(family,state){
 const start=state==='accelerating';
 if(family==='jetEngine')return start?'jetRise':'jetFall';
 if(family==='rotorEngine')return start?'rotorRise':'rotorFall';
 if(family==='navalEngine'||family==='subEngine')return 'steelHull';
 return family==='steam'?(start?'trainWhistle':'trainBrake'):['propeller','airshipEngine'].includes(family)?(start?'propellerRise':'propellerFall'):(start?'engineStart':'engineStop');
}
