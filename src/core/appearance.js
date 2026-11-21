// Presentation metadata shared by painted architecture and sound; no simulation writes.
export function ownerArchitecture(g,owner){
 const p=g.s?.players?.[owner],f=g.data.factions?.[p?.faction]||{},scn=g.data.scenarios?.[g.s?.scenarioId]||{};
 return scn.architecture==='faction'?f.architecture:g.s?.civs&&f.architecture!=='mudbrick'?f.architecture:scn.architecture||null;
}
export function buildingMaterial(g,type,owner){
 const def=g.data.buildings[type];return def?.audioMaterials?.[ownerArchitecture(g,owner)]||def?.audioMaterial||'earth';
}

export const modernSettlementEnabled=(g,owner)=>!!g.s?.eras&&g.s.scenarioId?.startsWith('free_')&&(g.s.players[owner]?.era||1)>=8;
