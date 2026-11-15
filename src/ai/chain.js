// As cidades da rota principal, da mina de sal ao ouro. A onda (ai.js) e a frota (fleet.js) leem a mesma lista.

export function chainTowns(g) {
  const N = g.s.network, f = N.flows[0], out = [f.from];
  for (const [li, fwd] of f.route) out.push(fwd ? N.links[li].b : N.links[li].a);
  return out;
}
