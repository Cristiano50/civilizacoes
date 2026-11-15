import {spatial} from './sound.js';
import {farmYield} from '../core/rules.js';
// Sons espaçados, posicionais e subordinados à visibilidade e ao trabalho real.
export class SettlementAmbience {
  constructor(){this.next=0;this.cursor=0;}
  update(g,cam,pid,sound,running,reveal=false,now=performance.now()) {
    if(!running||g.s.winner||!sound.running()||now<this.next)return;
    this.next=now+700;
    const m=g.s.map,me=g.s.players[pid],candidates=[];
    for(const u of g.s.entities.values()) {
      if(u.order?.type==='repair'||u.dead||u.path||u.order?.phase==='drop'||u.kind!=='unit'||u.workT==null||g.s.tick-u.workT<0||g.s.tick-u.workT>=3)continue;
      if(!reveal&&!me.visible[Math.floor(u.y)*m.w+Math.floor(u.x)])continue;
      const pos=spatial(cam,u.x,u.y);if(pos.gain<.7)continue;
      const target=g.s.entities.get(u.order?.target);
      if(target?.kind==='building'&&g.data.buildings[target.type].farm&&farmYield(g,target)<=0)continue;
      const cue=target?.type==='fishery'?'waterWork':target?.type==='pasture'?'flock':null;
      if(cue)candidates.push({cue,pos});
      if(candidates.length>=32)break;
    }
    if(!candidates.length)return;
    const c=candidates[this.cursor++%candidates.length];
    sound.play(c.cue,{...c.pos,gain:c.pos.gain*.42});
  }
}
