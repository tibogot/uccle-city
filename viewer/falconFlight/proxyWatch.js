// THE FALCON'S HEIGHT PROXIES: WHEN THE WATCH IS DONE (claude/smallfix1 2026-12-03, rule falcon-proxy-every-hero;
// viewer/falconFlight/cityFlyer.js background()). No imports: the gate (tools/audit/bridgeColliderCheck.mjs) runs it in node.
//
// The falcon's world gets a landmark's / bridge's solid (cityStream.js addProxy: what it lands on, perches on, flies
// under) only when the background watch sees the model loaded. The watch stopped once it had `heroes.length + 3` names:
// written when the city had 3 hero bridges (Saint-Job, Calevoet, Verrewinkel). Today window.__bridges holds 9 road /
// rail bridges + 2 tunnels, so the count was reached with landmarks and bridges still loading: in a full city boot
// (2026-12-03, foundation c05559be) the Verrewinkel bridge by the Lycée Français (the last bridge to load, ~110 s),
// the Wolvendael and the police station never got one: the falcon flew through that bridge's deck and parapets.
// Now the watch goes on until every name it waits for is in (each landmark of the list, each bridge main.js loads:
// window.__bridgeNames), every second for the first 2 minutes, then every 5 s (a lookup a name: nothing to pay).
// ?falconproxy=old: the old count.

export const PROXY_OLD = typeof location !== "undefined" && /[?&]falconproxy=old(&|$)/.test(location.search);

/** does the watch go on? done: the Set of names already proxied (heroes by name, bridges as `bridge:<name>`) */
export function proxyWatchGoes({ done, heroes, bridges, round, old = PROXY_OLD }) {
  if (old) return round < 120 && done.size < heroes.length + 3;
  if (!Array.isArray(bridges)) return true;                 // (main.js has not said yet which bridges it loads)
  return !(heroes.every((h) => done.has(h)) && bridges.every((b) => done.has(`bridge:${b}`)));
}

/** the pause before the next look (ms) */
export const proxyWatchWait = (round) => (round < 120 ? 1000 : 5000);
