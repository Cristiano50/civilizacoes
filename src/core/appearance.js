// Presentation metadata shared by painted architecture and sound; no simulation writes.
export function ownerArchitecture(g,owner){
 const p=g.s?.players?.[owner],f=g.data.factions?.[p?.faction]||{},scn=g.data.scenarios?.[g.s?.scenarioId]||{};
 return scn.architecture==='faction'?f.architecture:g.s?.civs&&f.architecture!=='mudbrick'?f.architecture:scn.architecture||null;
}
export function buildingMaterial(g,type,owner){
 const def=g.data.buildings[type];return def?.audioMaterials?.[ownerArchitecture(g,owner)]||def?.audioMaterial||'earth';
}

export const modernSettlementEnabled=(g,owner)=>!!g.s?.eras&&(g.s.scenarioId?.startsWith('free_')||!!g.s.eras.fixed)&&(g.s.players[owner]?.era||1)>=8;   // rodada 48: também a missão com a era fixa (capítulo 6)
export const spaceSettlementEnabled=g=>g.s?.scenarioId?.startsWith('sp_')===true;
// Capítulo 8 (rodada 51): Taiwan e a Coreia, de 1987 a 2025, no campus de concreto e vidro das folhas do capítulo 7, com a
// cor de cada lado nos vidros e o arrozal no lugar do trigo inglês; vale também na partida livre do capítulo (free_ch).
export const chipSettlementEnabled=g=>{const id=g.s?.scenarioId;return !!id&&(id.startsWith('ch_')||g.data?.scenarios?.[id]?.chapter===8);};
// Folhas pintadas de outra arquitetura que o capítulo 8 pede além das da facção (render/painted-art.js).
export const chipPaintedSheets=g=>chipSettlementEnabled(g)?['nihon-farm']:[];

