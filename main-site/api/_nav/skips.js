// Bus stops that buses are skipping right now, for the nav router (docs/skipped-stops-spec.md): LTA's
// bus messages say which buses are diverted and which stops they miss (busSkips, _push/alerts.js), so
// a way setting off now never boards or leaves one of those buses there. It can still ride past.

const upper = (s) => String(s ?? "").toUpperCase();

// The buses skipping each stop: Map(stop code -> Set of services, in capitals).
export function skippedAt(skips) {
  const out = new Map();
  for (const { services, stops } of skips || []) {
    for (const code of stops) {
      if (!out.has(code)) out.set(code, new Set());
      for (const s of services) out.get(code).add(upper(s));
    }
  }
  return out;
}

// The network without the skipped stops on the runs of the buses that skip them. The minutes between
// the stops left stay as they were. The network given isn't changed, as it's kept between requests.
export function withoutSkips(graph, skips) {
  const at = skippedAt(skips);
  if (!at.size) return graph;
  const affected = new Set(skips.flatMap((s) => s.services.map(upper)));
  const touched = new Map(); // run index -> the run as it was
  const runs = graph.runs.map((run, r) => {
    if (run.mode !== "B" || run.campus || !affected.has(upper(run.route))) return run;
    const kept = run.nodes.map((n, i) => i).filter((i) => !at.get(graph.nodes[run.nodes[i]].code)?.has(upper(run.route)));
    if (kept.length === run.nodes.length) return run;
    touched.set(r, run);
    return {
      ...run,
      nodes: kept.map((i) => run.nodes[i]),
      cum: kept.map((i) => run.cum[i]),
      times: run.times && kept.map((i) => run.times[i]),
      // A crossing is the hop to a stop, by its place on the run: the first stop still called at from there.
      cross: (run.cross || []).map(([c, way]) => [kept.findIndex((i) => i >= c), way]).filter(([c]) => c > 0),
    };
  });
  if (!touched.size) return graph;
  const calls = [...graph.at];
  for (const n of new Set([...touched.values()].flatMap((run) => run.nodes))) calls[n] = graph.at[n].filter(([r]) => !touched.has(r));
  for (const r of touched.keys()) runs[r].nodes.forEach((n, i) => calls[n].push([r, i]));
  return { ...graph, runs, at: calls };
}

// The ways without OneMap's that board or leave a bus at a stop it's skipping: its timetables don't
// know. The router's own already can't (withoutSkips).
export function notSkipped(options, skips) {
  const at = skippedAt(skips);
  if (!at.size) return options;
  return options.filter((o) => !o.legs.some((l) => l.mode === "bus" && [l.from, l.to].some((p) => at.get(p?.code)?.has(upper(l.route)))));
}
