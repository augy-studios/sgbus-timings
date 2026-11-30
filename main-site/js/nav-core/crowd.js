// Where a Circle Line ride round the loop changes to the Dhoby Ghaut shuttle, for Dhoby Ghaut,
// Bras Basah and Esplanade (network.js, railSequences): at the least crowded of the three
// stations the two share, by LTA's crowd levels now (api/crowd.js), as Augy asked (29 November
// 2026). Coming via Paya Lebar they're tried Stadium, Nicoll Highway, Promenade; via Bayfront,
// Promenade, Nicoll Highway, Stadium, the order you reach them, so nobody rides past the shuttle
// and back. The first at Low is taken; with none Low, the least crowded, the earlier on a tie.
// With no crowd levels (offline, or LTA down), the first.
//
// Keep in step with flutter/lib/data/nav_core.dart (_shuttleChange).

export const LOOP_KEY = "T:CC";
export const SHUTTLE_KEY = "T:CC1";
const VIA_PAYA_LEBAR = ["CC6", "CC5", "CC4"];
const VIA_BAYFRONT = ["CC4", "CC5", "CC6"];
const RANK = { l: 0, m: 1, h: 2 };
const UNKNOWN = 1; // no reading: as if moderate, so a known Low still wins

// The change station's code from those in order, by `crowd` ({ CC6: "l", ... }).
export function pickChange(order, crowd) {
  let best = order[0];
  let bestRank = Infinity;
  for (const code of order) {
    const rank = RANK[crowd?.[code]] ?? UNKNOWN;
    if (rank === 0) return code;
    if (rank < bestRank) [best, bestRank] = [code, rank];
  }
  return best;
}

const ccNum = (node) => {
  const code = String(node?.code || "").split("/").find((c) => /^CC\d+$/.test(c));
  return code ? Number(code.slice(2)) : null;
};

// For the router (router.js, plan's `change`): whether a way off the loop run `loop`, having
// ridden it to its node `to`, may get on the shuttle there. Anything else may always.
export function shuttleChange(graph, crowd) {
  return (loop, to) => {
    const here = ccNum(graph.nodes[loop.nodes[to]]);
    const before = ccNum(graph.nodes[loop.nodes[to - 1]]);
    if (here == null || before == null) return true;
    // Clockwise down the numbers from Paya Lebar (CC7 to CC6), or up them from Bayfront (CC34
    // to CC4, then CC4 to CC5).
    const order = before === 34 || before < here ? VIA_BAYFRONT : VIA_PAYA_LEBAR;
    return `CC${here}` === pickChange(order, crowd);
  };
}
