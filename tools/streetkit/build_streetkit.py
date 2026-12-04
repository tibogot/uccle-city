"""THE STREET KIT, placed per tile: data/streetkit/<T>.json (+ summary.json) and the face atlas
models/streetkit/streetkit_faces.png (tools/streetkit/faceAtlas.py: the sign faces + the Villo station strips).
Deterministic (same inputs, same bytes).

    C:/Users/tibog/Downloads/venv/Scripts/python.exe tools/streetkit/build_streetkit.py --all --raw C:/Users/tibog/Downloads/uccle-city/data/raw

Inputs (all real data; where a rule decides, it is written here and in docs/assets/STREETKIT.md)
  OSM (<raw>/osm/area.json, ODbL)   highway=give_way / stop nodes (+ direction=forward|backward), traffic_sign=BE:* nodes
                                    and ways, highway=crossing nodes, amenity=parking_entrance / parking nodes, the ways'
                                    maxspeed / oneway / source:maxspeed / highway (via the tiles' roads.json meta)
  the street (data/tiles/<T>/)      roads.json centrelines + the graph, UrbIS sidewalks (surfaces.json), buildings,
                                    trees, OSM points, house numbers = doors (data/streetlife): the stops builder's Street
  street-name plates                data/streetlife/<T>.json plates with mount = post (the street life layer draws the
                                    enamel plate with its text; the kit draws the post and its clamps)
  Villo stations                    data/streetlife/<T>.json villo (Brussels Mobility WFS bm_bike:villo: number, FR / NL
                                    name, bike_stands; OSM amenity=bicycle_rental where the WFS has none)
Rules (Belgian code; a sign stands on the RIGHT of the traffic it addresses, 0.4 m behind the measured kerb, its face
toward that traffic)
  B1 / B5      every OSM give_way / stop node: on the road through it, facing the traffic going (direction=forward /
               backward on the OSM way, else toward the node's nearer junction)
  BE:* nodes   traffic_sign=BE:B1 / B5 / C1 / C3 / D7 / C43 nodes, the same way (codes without a face are skipped)
  F19 / C1     one-way roads (OSM oneway): F19 4 m into the road at every junction where its flow starts, C1 facing the
               wrong way 4 m before every junction where its flow ends (segments >= 12 m)
  C43 50 / 70  at a junction where a road of a lower speed meets it: the faster road's start, for the traffic entering
               it (the Brussels-wide 30 makes 50 the signed exception); >= 150 m between repeats of one road + facing
  C43 30       where the SAME street (name) drops from 50 / 70 to 30
  F4a          zone 30 entries: a 30 road tagged source:maxspeed / maxspeed:type = BE:zone30 entered from a faster road
  F12a / C43 20 living streets (highway=living_street) entered from another street / 20 roads entered from a faster one
  F49          marked crossings without signals (crossing=uncontrolled / marked / zebra) on main roads (tertiary and up)
               or roads >= 50 km/h: one per direction of travel, 1 m before the crossing
  E9a          public car parks: OSM amenity=parking_entrance / parking nodes (not access=private / no / customers): on
               the nearest road's side of the node, facing its traffic
  B15          a main road (secondary and up) 35 m before a junction where a side road has a B1 / B5
  D7 / C3      OSM ways tagged traffic_sign BE:D7 (cycle tracks) / C3: at their ends, for the traffic entering them
  poles        signs within 1.5 m on one side facing alike share a pole (2 plates at most, the code's order of
               precedence on top); the same face within 25 m facing alike is dropped (road splits); a pole is kept off
               buildings, trees (0.5 m), doors (0.8 m), driveways, other furniture (slid up to 3 m along the road) and
               every carriageway
Frame: yaw = atan2(fx, fz) of the face's outward normal (three.js local +Z); plates sit 0.088 m in front of the pole
axis; y = the walking surface under the pole (DTM + measured kerb lift) - 0.02 m (the pole runs 0.35 m into the ground).
"""
from __future__ import annotations

import argparse, json, math, re, subprocess, sys, time
from collections import Counter, defaultdict
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
sys.path.insert(0, str(ROOT / "tools" / "streetlife"))
sys.path.insert(0, str(ROOT / "tools" / "stops"))
sys.path.insert(0, str(HERE))
from common import TILES, all_tiles, wgs_to_local  # noqa: E402
from build_streetlife import Tile  # noqa: E402
from build_stops import Street  # noqa: E402
from signShapes import FACES, FACE_INDEX, FACE_SHAPE, SHAPES  # noqa: E402
import faceAtlas  # noqa: E402

CONTRACT = "streetkit-0.1"
OUT = ROOT / "data" / "streetkit"
ATLAS = ROOT / "models" / "streetkit" / "streetkit_faces.png"
ONEWAY_OLD = False           # (streetprops) True: the one-way rule before 2026-11-18 (C1 / F19 at one-way pairs too)
KERB_OLD = False             # (streetprops) True: any measured kerb within 14 m (also another street's)
CAR = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service",
       "trunk_link", "primary_link", "secondary_link", "tertiary_link", "road"}
MAIN = {"trunk", "primary", "secondary", "tertiary", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
MAJOR = {"trunk", "primary", "secondary", "trunk_link", "primary_link", "secondary_link"}
PRECEDENCE = ["B5", "B1", "B15", "B9", "C1", "C3", "C43_70", "C43_50", "C43_30", "C43_20", "D7", "F4a", "F12a", "F19", "F49", "E9a"]
AXIS = 0.088                 # the plate face in front of the pole axis
GAP = 0.05                   # between two stacked plates
TOP1, TOP2 = 2.95, 3.45      # the top plate's top edge on the short (3.10 m) / tall (3.60 m) pole


def r2(v): return round(float(v), 2)
def r4(v): return round(float(v), 4)


def h01(s):
    h = 2166136261
    for ch in s.encode():
        h ^= ch; h = (h * 16777619) & 0xffffffff
    # murmur3's finaliser: FNV alone leaves "id:0", "id:1", ... correlated (the bikes bunched at one end of a row)
    h ^= h >> 16; h = (h * 0x85ebca6b) & 0xffffffff; h ^= h >> 13; h = (h * 0xc2b2ae35) & 0xffffffff; h ^= h >> 16
    return h / 4294967296


def speed(v):
    try: return int(str(v).split()[0])
    except (TypeError, ValueError): return None


# ------------------------------------------------------------------------------------------------ OSM
def osm_sources(raw: Path):
    area = json.loads((raw / "osm" / "area.json").read_text(encoding="utf-8"))["elements"]
    nodes = {e["id"]: e for e in area if e["type"] == "node"}
    ways = {e["id"]: e for e in area if e["type"] == "way"}
    on_way = defaultdict(list)                  # node id -> [(way, index)] of car roads (for direction=forward / backward)
    for w in ways.values():
        if (w.get("tags") or {}).get("highway") in CAR:
            for i, n in enumerate(w.get("nodes", [])): on_way[n].append((w, i))
    pts = []
    for e in nodes.values():
        t = e.get("tags") or {}
        if not t: continue
        hw, am = t.get("highway"), t.get("amenity")
        want = hw in ("give_way", "stop", "crossing") or am in ("parking_entrance", "parking") or any(k.startswith("traffic_sign") for k in t)
        if not want: continue
        x, z = wgs_to_local(e["lon"], e["lat"])
        pts.append({"id": e["id"], "x": float(x), "z": float(z), "tags": t})
    pts.sort(key=lambda p: p["id"])
    sign_ways = []
    for w in sorted(ways.values(), key=lambda w: w["id"]):
        t = w.get("tags") or {}
        v = t.get("traffic_sign") or ""
        cs = ["C3"] if "C3" in v.upper() else [c for c in codes_of(v) if c == "D7"]
        if not cs: continue
        line = []
        for n in w.get("nodes", []):
            if n in nodes:
                x, z = wgs_to_local(nodes[n]["lon"], nodes[n]["lat"]); line.append((float(x), float(z)))
        if len(line) >= 2: sign_ways.append({"id": w["id"], "codes": cs, "line": line, "oneway": str(t.get("oneway")) == "yes"})
    return {"nodes": nodes, "ways": ways, "on_way": on_way, "points": pts, "sign_ways": sign_ways}


def way_dir_at(src, nid, fwd=True):
    """the travel direction (unit, local x / z) of an OSM car way through node nid, along (fwd) or against its order"""
    for w, i in src["on_way"].get(nid, []):
        ns = w["nodes"]
        a, b = ns[max(0, i - 1)], ns[min(len(ns) - 1, i + 1)]
        if a == b or a not in src["nodes"] or b not in src["nodes"]: continue
        ax, az = wgs_to_local(src["nodes"][a]["lon"], src["nodes"][a]["lat"])
        bx, bz = wgs_to_local(src["nodes"][b]["lon"], src["nodes"][b]["lat"])
        dx, dz = float(bx - ax), float(bz - az); L = math.hypot(dx, dz) or 1
        return (dx / L, dz / L) if fwd else (-dx / L, -dz / L)
    return None


def codes_of(v):
    """traffic_sign values -> our face codes (BE:B1;BE:C11 -> [B1]; C43 with its number)"""
    out = []
    for c in re.split(r"[;,]", v or ""):
        c = c.strip().upper().replace("BE:", "")
        m = re.match(r"C43\[?(\d+)\]?", c)
        if m and f"C43_{m.group(1)}" in FACE_INDEX: out.append(f"C43_{m.group(1)}"); continue
        c = {"D07": "D7"}.get(c, c)
        if c.startswith("C3"): c = "C3"
        if c in FACE_INDEX: out.append(c)
    return out


# ------------------------------------------------------------------------------------------------ per tile
class Roads:
    """the tile's road graph: car roads with their meta, node degree, lines oriented from a node"""
    def __init__(self, T: Tile, name):
        rd = json.loads((TILES / name / "roads.json").read_text(encoding="utf-8"))
        meta = {r["id"]: r for r in rd["roads"]}
        self.T = T
        self.roads = []
        self.at = defaultdict(list)
        for r in T.roads:
            m = (meta[r["id"]].get("meta") or {})
            if r["hw"] not in CAR: continue
            rr = dict(r, meta=m, speed=speed(m.get("maxspeed")), oneway=str(m.get("oneway") or "no"), osm=m.get("osm"), ls=LineString(r["line"]))
            if rr["ls"].length < 0.5: continue
            self.roads.append(rr)
            self.at[r["a"]].append(rr); self.at[r["b"]].append(rr)

    def deg(self, n): return len(self.at.get(n, []))

    def from_node(self, r, n):
        """r's line oriented away from node n"""
        return r["ls"] if r["a"] == n else LineString(list(reversed(r["line"])))

    def flow(self, r):
        """the one-way flow line (None: two-way)"""
        o = r["oneway"]
        if o in ("yes", "true", "1"): return r["ls"]
        if o == "-1": return LineString(list(reversed(r["line"])))
        return None

    def enters(self, r, n):
        """can traffic enter r from node n"""
        f = self.flow(r)
        return f is None or (r["a"] == n) == (f.coords[0] == tuple(r["line"][0]))

    def nearest(self, x, z, reach=10.0):
        p = Point(x, z); best = None
        for r in self.roads:
            d = r["ls"].distance(p)
            if d < reach and (best is None or d < best[0]): best = (d, r)
        return best


def tangent(ls, s):
    s = max(0.0, min(ls.length, s))
    a, b = ls.interpolate(max(0.0, s - 0.5)), ls.interpolate(min(ls.length, s + 0.5))
    dx, dz = b.x - a.x, b.y - a.y; L = math.hypot(dx, dz) or 1
    return dx / L, dz / L


class Placer:
    def __init__(self, T, S, R):
        self.T, self.S, self.R = T, S, R

    def on_carriageway(self, x, z):
        p = Point(x, z)
        for i in self.T.segtree.query(p.buffer(12)):
            ln, rr = self.T.segs[i]
            if rr["hw"] in CAR and ln.distance(p) < rr["half"] + 0.25: return True
        return False

    def raised_any(self, x, z):
        """on any measured raised surface (sidewalk, square, MEDIAN / island), not in a building"""
        T = self.T
        if not T.rtree: return False
        q = Point(x, z)
        if not any(T.raised[i][0].contains(q) for i in T.rtree.query(q)): return False
        return not any(T.solids[i]["poly"].contains(q) for i in T.tree.query(q))

    def island(self, qx, qz, hx, hz, slide=(0, -1, 1, -2, 2, -3, 3)):
        """(rule 30) a one-way pair's C1: on the island nose / median on the right of the wrong-way approach h (a raised
        surface 0.6-8 m from the centre line, its first 0.4 m in), measured streets only"""
        rx, rz = -hz, hx
        for a in slide:
            x0, z0 = qx + hx * a, qz + hz * a
            s0 = None
            for i in range(6, 80):
                d = i * 0.1
                if self.raised_any(x0 + rx * d, z0 + rz * d): s0 = d; break
            if s0 is None: continue
            px, pz = x0 + rx * (s0 + 0.4), z0 + rz * (s0 + 0.4)
            if not self.raised_any(px, pz) or not self.T.inside(px, pz): continue
            if not self.S.clear(Point(px, pz).buffer(0.05), [], tree=0.5, door=0.8, drive=1.2, thing=0.4): continue
            return px, pz, True
        return None

    def spot(self, qx, qz, hx, hz, mode="kerb", slide=(0, -1, 1, -2, 2, -3, 3, -5, 5), why=None, side=1):
        """the pole for a sign at centreline point q addressing traffic heading h: on the right, behind the kerb
        (side -1: on the left: a one-way pair's C1 on its carriageway's far kerb)"""
        rx, rz = -hz * side, hx * side
        for a in slide:
            x0, z0 = qx + hx * a, qz + hz * a
            if mode == "path":
                px, pz = x0 + rx * 1.3, z0 + rz * 1.3; measured = False
            else:
                k = self.S.kerb(x0, z0, -rx, -rz, s0=1.0, s1=14.0)
                # (streetprops 2026-11-18, rule 30: a kerb further than the road's own half width + 2.5 m is another
                # street's: at a junction mouth the search crossed the side street and the pole stood on its far kerb,
                # facing across it; 53 signs city-wide. --kerbreach=old: any kerb within 14 m)
                if k is not None and not KERB_OLD:
                    p0 = Point(x0, z0)
                    own = max([r["half"] for r in self.R.roads if r["ls"].distance(p0) < 0.6] or [3.0])
                    if k[0] > own + 2.5:
                        k = None
                        if why is not None: why["kerb_too_far"] += 1
                if k is not None:
                    px, pz = x0 + rx * (k[0] + 0.4), z0 + rz * (k[0] + 0.4); measured = True
                else:
                    p0 = Point(x0, z0)
                    half = max([r["half"] for r in self.R.roads if r["ls"].distance(p0) < 0.6] or [3.0])
                    px, pz = x0 + rx * (half + 0.6), z0 + rz * (half + 0.6); measured = False
            if not self.T.inside(px, pz): continue
            w = []
            if not self.S.clear(Point(px, pz).buffer(0.05), w, tree=0.5, door=0.8, drive=1.2, thing=0.4):
                if why is not None: why[w[-1]] += 1
                continue
            if not (measured and self.S.walkable(px, pz)) and self.on_carriageway(px, pz):
                if why is not None: why["carriageway"] += 1
                continue
            return px, pz, measured
        return None


def place_tile(name, src, stats, villo_rank):
    T = Tile(name)
    S = Street(T, name)
    R = Roads(T, name)
    P = Placer(T, S, R)
    req = []                                        # (code, qx, qz, hx, hz, mode, why)

    def want(code, qx, qz, hx, hz, mode="kerb", src_="rule"):
        req.append((code, qx, qz, hx, hz, mode, src_))

    # ---- OSM points: give way / stop / traffic_sign / crossings / parking
    gw_nodes = []
    for p in src["points"]:
        x, z, t = p["x"], p["z"], p["tags"]
        if not T.inside(x, z): continue
        hw, am = t.get("highway"), t.get("amenity")
        codes = []
        if hw == "give_way": codes.append("B1")
        if hw == "stop": codes.append("B5")
        for k, v in t.items():
            if k == "traffic_sign" or k.startswith("traffic_sign:"):
                for c in codes_of(v):
                    if c not in codes: codes.append(c)
        if codes:
            nr = R.nearest(x, z, 10.0)
            if not nr: stats["sign_no_road"] += len(codes); continue
            d, r = nr
            s = r["ls"].project(Point(x, z)); q = r["ls"].interpolate(s)
            tx, tz = tangent(r["ls"], s)
            dirtag = t.get("direction") or ("forward" if any(k.endswith(":forward") for k in t) else "backward" if any(k.endswith(":backward") for k in t) else None)
            h = None
            if dirtag in ("forward", "backward"):
                h = way_dir_at(src, p["id"], dirtag == "forward")
                if h: h = (tx, tz) if h[0] * tx + h[1] * tz >= 0 else (-tx, -tz); stats["dir_from_osm"] += 1
            fl = R.flow(r) if not ONEWAY_OLD else None
            if h is None and fl is not None:
                # (defects3, rule 30 round 4) a one-way piece has ONE traffic: the sign faces it (the flow), a no-entry C1
                # faces the traffic that must not come in (against it). Toward-the-junction showed 40 signs' backs to the
                # only traffic there (owner shot 103: a sign facing the wrong way)
                fx, fz = tangent(fl, fl.project(q))
                h = (tx, tz) if fx * tx + fz * tz >= 0 else (-tx, -tz)
                if codes == ["C1"]: h = (-h[0], -h[1])
                stats["dir_from_flow"] += 1
            if h is None:
                # toward the nearer junction end of the road (degree >= 3), else the nearer end
                da, db = s, r["ls"].length - s
                ja, jb = R.deg(r["a"]) >= 3, R.deg(r["b"]) >= 3
                toward_b = (db <= da) if ja == jb else jb
                h = (tx, tz) if toward_b else (-tx, -tz); stats["dir_from_junction"] += 1
                node = r["b"] if toward_b else r["a"]
            else:
                node = r["b"] if (h[0] * tx + h[1] * tz) > 0 else r["a"]
            for c in codes: want(c, q.x, q.y, h[0], h[1], src_="osm")
            if "B1" in codes or "B5" in codes: gw_nodes.append((node, r))
            continue
        if hw == "crossing":
            cr = t.get("crossing"); mk = t.get("crossing:markings")
            if cr == "traffic_signals" or t.get("crossing:signals") == "yes": continue
            if not (cr in ("uncontrolled", "marked", "zebra") or mk == "zebra"): continue
            nr = R.nearest(x, z, 3.0)
            if not nr: continue
            r = nr[1]
            if not (r["hw"] in MAIN or (r["speed"] or 30) >= 50): continue
            s = r["ls"].project(Point(x, z)); q = r["ls"].interpolate(s); tx, tz = tangent(r["ls"], s)
            fl = R.flow(r)
            for sg in (1, -1):
                if fl is not None:
                    fx, fz = tangent(fl, fl.project(q))
                    if (fx * tx + fz * tz) * sg < 0: continue
                want("F49", q.x - tx * sg * 1.0, q.y - tz * sg * 1.0, tx * sg, tz * sg, src_="osm")
            continue
        if am in ("parking_entrance", "parking"):
            if t.get("access") in ("private", "no", "customers", "permissive_private"): continue
            nr = R.nearest(x, z, 30.0)
            if not nr: continue
            r = nr[1]
            s = r["ls"].project(Point(x, z)); q = r["ls"].interpolate(s); tx, tz = tangent(r["ls"], s)
            side = (x - q.x) * -tz + (z - q.y) * tx            # > 0: the node is on the right of +t
            h = (tx, tz) if side >= 0 else (-tx, -tz)
            fl = R.flow(r)
            if fl is not None:
                fx, fz = tangent(fl, fl.project(q))
                if fx * h[0] + fz * h[1] < 0: continue          # (one-way the other way: the sign would face nobody)
            want("E9a", q.x - h[0] * 2.0, q.y - h[1] * 2.0, h[0], h[1], src_="osm")

    # ---- one-way roads: F19 where the flow starts, C1 where it ends (at junctions)
    # (streetprops 2026-11-18, rule 30: at the mouth of a one-way PAIR (a piece flowing into the junction beside one
    # flowing out of it on the same side: a split carriageway round an island / median, a divided avenue) each
    # carriageway keeps its own sign, as in Belgium: C1 at the inflowing one's exit (on its island-nose side, facing the
    # wrong-way approach), F19 at the outflowing one's entry (its own kerb). They used to share ONE pole (owner image 79,
    # Papenkasteel / Ch. de Saint-Job): pair signs never share a pole with the other order, and a C1 / F19 of a pair
    # that still lands within 4 m of the other order facing the same approach (one kerb for both) is dropped)
    def first_dir(r, n, d=8.0):
        ln = R.from_node(r, n); q = ln.interpolate(min(d, ln.length)); p0 = ln.coords[0]
        L = math.hypot(q.x - p0[0], q.y - p0[1]) or 1
        return (q.x - p0[0]) / L, (q.y - p0[1]) / L

    def paired(r, n, ends_here):
        """r (one-way) at its junction end n: another one-way piece there flowing the other way (out of n if r flows
        in, into n if r flows out) leaves n within 45 deg of r"""
        if ONEWAY_OLD: return False
        dx, dz = first_dir(r, n)
        far = r["b"] if r["a"] == n else r["a"]
        # the junction n, or one a short link (<= 15 m) away: a divided avenue's two carriageways meet a cross street at
        # two nodes (Av. Brugmann / Rue Berkendael)
        nodes = [n] + [q["b"] if q["a"] == n else q["a"] for q in R.at.get(n, []) if q is not r and q["ls"].length <= 15]
        for n2 in nodes:
            for m in R.at.get(n2, []):
                fm = R.flow(m)
                if m is r or fm is None: continue
                m_starts = (fm.coords[0] == tuple(m["line"][0])) == (m["a"] == n2)
                if m_starts != ends_here: continue
                if n2 == n and far in (m["a"], m["b"]): return True          # the same two junctions: a pair round an island
                ex, ez = first_dir(m, n2)
                if dx * ex + dz * ez > math.cos(math.radians(45)): return True
        return False

    for r in R.roads:
        fl = R.flow(r)
        if fl is None or fl.length < 12: continue
        a = r["a"] if fl.coords[0] == tuple(r["line"][0]) else r["b"]
        b = r["b"] if a == r["a"] else r["a"]
        if R.deg(a) >= 3:
            q = fl.interpolate(4.0); tx, tz = tangent(fl, 4.0)
            want("F19", q.x, q.y, tx, tz, src_="pair" if paired(r, a, False) else "rule")
        if R.deg(b) >= 3:
            q = fl.interpolate(fl.length - 4.0); tx, tz = tangent(fl, fl.length - 4.0)
            want("C1", q.x, q.y, -tx, -tz, src_="pair" if paired(r, b, True) else "rule")

    # ---- speed transitions at junctions (and living streets)
    for n, rs in sorted(R.at.items()):
        if len(rs) < 2: continue
        for r in rs:
            sr = r["speed"]
            if not sr or not R.enters(r, n): continue
            others = [q for q in rs if q is not r and q["speed"]]
            if not others: continue
            ln = R.from_node(r, n)
            if ln.length < 20: continue
            code = None
            if sr in (50, 70) and any(q["speed"] < sr for q in others): code = f"C43_{sr}"
            elif sr == 30 and any(q["speed"] >= 50 for q in others):
                way = src["ways"].get(r["osm"]) or {}
                wt = way.get("tags") or {}
                if any(q["speed"] >= 50 and q["name"] and q["name"] == r["name"] for q in others): code = "C43_30"
                elif "zone30" in (wt.get("source:maxspeed", "") + wt.get("maxspeed:type", "")).lower(): code = "F4a"
            elif r["hw"] == "living_street" and any(q["hw"] != "living_street" for q in others): code = "F12a"
            elif sr == 20 and r["hw"] != "living_street" and any(q["speed"] > 20 for q in others): code = "C43_20"
            if not code: continue
            q = ln.interpolate(5.0); tx, tz = tangent(ln, 5.0)
            want(code, q.x, q.y, tx, tz)

    # ---- B15 on main roads before a junction where a side road gives way
    for n, rside in gw_nodes:
        for m in R.at.get(n, []):
            if m is rside or m["hw"] not in MAJOR: continue
            ln = R.from_node(m, n)
            if ln.length < 50 or not R.enters(m, n) and R.flow(m) is not None and False: continue
            fl = R.flow(m)
            q = ln.interpolate(35.0); tx, tz = tangent(ln, 35.0)
            h = (-tx, -tz)                                     # traffic on m heading toward the junction
            if fl is not None:
                fx, fz = tangent(fl, fl.project(q))
                if fx * h[0] + fz * h[1] < 0: continue
            want("B15", q.x, q.y, h[0], h[1])

    # ---- ways with traffic_sign tags (cycle tracks D7, C3 zones): at their ends, for the traffic entering
    # (cycle tracks are not in the tiles' road graph: their OSM ways' own geometry)
    for w in src["sign_ways"]:
        line = w["line"]
        if not any(T.x0 - 5 <= x < T.x1 + 5 and T.z0 - 5 <= z < T.z1 + 5 for x, z in line): continue
        ls = LineString(line)
        if ls.length < 8: continue
        for code in w["codes"]:
            mode = "path" if code == "D7" else "kerb"
            ends = [LineString(line)] + ([LineString(list(reversed(line)))] if not w["oneway"] else [])
            for l2 in ends:
                q = l2.interpolate(2.0); tx, tz = tangent(l2, 2.0)
                want(code, q.x, q.y, tx, tz, mode, src_="osm")

    # ---- place the poles; merge onto shared poles; drop repeats
    why = Counter()
    placed = []                                        # [code, px, pz, fx, fz, measured, src]
    for code, qx, qz, hx, hz, mode, s_ in req:
        if not (T.x0 - 2 <= qx < T.x1 + 2 and T.z0 - 2 <= qz < T.z1 + 2): continue      # (roads.json runs past the tile: its neighbour places it)
        if s_ == "pair": stats[f"pair_{code}_asked"] += 1
        sp = P.spot(qx, qz, hx, hz, mode, why=why)
        if not sp and code == "C1" and s_ == "pair" and not ONEWAY_OLD:
            # (rule 30) a divided avenue's carriageway exit always shows its C1: the island nose / median, else the
            # carriageway's far kerb (the island too narrow for a pole)
            sp = P.island(qx, qz, hx, hz)
            if sp: stats["pair_C1_island"] += 1
            else:
                sp = P.spot(qx, qz, hx, hz, mode, side=-1)
                if sp: stats["pair_C1_far_kerb"] += 1
        if not sp: stats[f"sign_unplaced_{code}" + ("_pair" if s_ == "pair" else "")] += 1; continue
        px, pz, measured = sp
        fx, fz = -hx, -hz
        if any(c == code and math.hypot(px - x, pz - z) < 25 and fx * a + fz * b > 0.8 for c, x, z, a, b, *_ in placed):
            stats["sign_repeat_dropped" + ("_pair" if s_ == "pair" else "")] += 1; continue
        if code.startswith("C43_5") or code.startswith("C43_7"):
            if any(c == code and math.hypot(px - x, pz - z) < 150 and fx * a + fz * b > 0.8 for c, x, z, a, b, *_ in placed):
                stats["sign_speed_repeat_dropped"] += 1; continue
        placed.append([code, px, pz, fx, fz, measured, s_, (qx, qz, hx, hz, mode)])
    for k, v in why.items(): stats["slide_" + k] += v
    poles = []
    for code, px, pz, fx, fz, measured, s_, rq in sorted(placed, key=lambda p: PRECEDENCE.index(p[0])):
        host = None
        for pl in poles:
            if not ONEWAY_OLD and {code, *pl["codes"]} >= {"C1", "F19"}: continue        # (rule 30) never one pole
            if len(pl["codes"]) < 2 and math.hypot(pl["x"] - px, pl["z"] - pz) < 1.5 and pl["fx"] * fx + pl["fz"] * fz > 0.85: host = pl; break
        if host: host["codes"].append(code); stats["plates_shared"] += 1
        else: poles.append({"x": px, "z": pz, "fx": fx, "fz": fz, "codes": [code], "measured": measured, "src": s_, "req": rq})
    # (rule 30) a pair's C1 / F19 still showing the other order to the same approach (within 4 m, facing within 45 deg):
    # the two carriageways' signs landed on one kerb; the pair sign goes (a rule C1 / F19 stays)
    if not ONEWAY_OLD:
        def clash(a, b):
            if not (math.hypot(a["x"] - b["x"], a["z"] - b["z"]) < 4 and a["fx"] * b["fx"] + a["fz"] * b["fz"] > math.cos(math.pi / 4)): return False
            # a carriageway between them: each stands at its own carriageway (the island nose / the outer kerb), fine
            if math.hypot(a["x"] - b["x"], a["z"] - b["z"]) < 1.5: return True       # (one spot: both in the road)
            return not any(P.on_carriageway(a["x"] + (b["x"] - a["x"]) * t, a["z"] + (b["z"] - a["z"]) * t) for t in (0.2, 0.35, 0.5, 0.65, 0.8))
        stats["oneway_pair_signs"] += sum(1 for pl in poles if pl["src"] == "pair")
        for pl in list(poles):
            if pl["src"] != "pair" or pl not in poles: continue
            other = "F19" if "C1" in pl["codes"] else "C1"
            if any(o is not pl and other in o["codes"] and clash(pl, o) for o in poles):
                # a C1 first tries its carriageway's far kerb (rule 30: every carriageway exit keeps its C1)
                if pl["codes"] == ["C1"]:
                    qx, qz, hx, hz, mode = pl["req"]
                    alt = P.spot(qx, qz, hx, hz, mode, side=-1)
                    if alt:
                        old = (pl["x"], pl["z"]); pl["x"], pl["z"], pl["measured"] = alt
                        if not any(o is not pl and other in o["codes"] and clash(pl, o) for o in poles):
                            stats["pair_C1_far_kerb_after_clash"] += 1; continue
                        pl["x"], pl["z"] = old
                stats["oneway_pair_dropped_" + ("C1" if "C1" in pl["codes"] else "F19")] += 1
                pl["codes"] = [c for c in pl["codes"] if c not in ("C1", "F19")]
                stats["oneway_pair_dropped"] += 1
                if not pl["codes"]: poles.remove(pl)
    out_signs = []
    for pl in sorted(poles, key=lambda p: (round(p["x"], 2), round(p["z"], 2))):
        hs = [SHAPES[FACE_SHAPE[c]]["h"] for c in pl["codes"]]
        tall = len(hs) > 1 and sum(hs) + GAP > 1.05 or len(hs) > 1
        top = TOP2 if tall else TOP1
        y = T.floor_y(pl["x"], pl["z"]) - 0.02
        plates, e = [], top
        for c, h in zip(pl["codes"], hs):
            plates.append({"code": c, "face": FACE_INDEX[c], "shape": FACE_SHAPE[c], "h": r2(e - h / 2)})
            e -= h + GAP
            stats["face_" + c] += 1
        yaw = math.atan2(pl["fx"], pl["fz"])
        out_signs.append({"x": r2(pl["x"]), "y": r2(y), "z": r2(pl["z"]), "yaw": r4(yaw), "tall": tall, "plates": plates,
                          "kerb": pl["measured"], "src": pl["src"]})
        stats["poles"] += 1; stats["poles_tall" if tall else "poles_short"] += 1

    # ---- street-name plate posts (the street life's post-mounted plates)
    sl = json.loads((ROOT / "data" / "streetlife" / f"{name}.json").read_text(encoding="utf-8")) if (ROOT / "data" / "streetlife" / f"{name}.json").exists() else {}
    plate_unfit(sl)                                                   # (nodefix) the plates as build_streetlife.py left them
    posts = []
    for p in sl.get("plates", []):
        if p.get("mount") == "wall": continue
        x, y, z = p.get("was") or (p["x"], p["y"], p["z"])           # (the plate's own spot: snap_props moves both again)
        posts.append({"x": x, "y": y, "z": z, "yaw": r4(math.atan2(p["nx"], p["nz"]))})
        stats["plate_posts"] += 1

    # ---- Villo stations
    villo = []
    for v in sl.get("villo", []):
        st = place_villo(T, S, R, v, villo_rank, stats)
        if st: villo.append(st)
    return {"contract": CONTRACT, "tile": name, "signs": out_signs, "posts": posts, "villo": villo}


def place_villo(T, S, R, v, rank, stats, reanchor=False):
    """the station: a dock row along the kerb (stands = the WFS / OSM count), the totem at one end, bikes in ~half the
    docks (the live occupancy is not data we hold: a fixed hash per dock stands in for it, documented)"""
    x, z, nx, nz, tx, tz = v["x"], v["z"], v["nx"], v["nz"], v["tx"], v["tz"]
    n = int(v.get("stands") or 0)
    if n <= 0: stats["villo_no_stands"] += 1; n = 10
    n = min(n, 40)

    def kerb_at(bx, bz):
        """signed distance from b to the kerb along -n (away from the road): > 0 the kerb is further from the road"""
        if S.walkable(bx, bz):
            s = 0.0
            while s > -8 and S.walkable(bx - nx * (s - 0.1), bz - nz * (s - 0.1)): s -= 0.1
            return s
        k = S.kerb(bx, bz, nx, nz, s0=0.0, s1=8.0)
        return k[0] if k else None

    k0 = kerb_at(x, z)
    no_kerb = k0 is None
    if k0 is None and reanchor:
        # (streetprops 2026-11-18, rule 30) no sidewalk behind the point along its normal (the normal of the nearest OSM
        # centre line can point along the street, or the point lies in a wide tram road): the row went down "in the
        # lane" at the raw point, on the tram road (Coghen, Altitude Cent, Bois de la Cambre). Turn the station to the
        # nearest measured sidewalk (16 directions, <= 12 m, >= 1.5 m deep) as an ALTERNATIVE: snap_props keeps the variant
        # with more of its row out of the road (the turned row can be shorter: Rittweger)
        best = None
        for i in range(16):
            a = 2 * math.pi * i / 16; ux, uz = math.cos(a), math.sin(a)
            k = S.kerb(x, z, ux, uz, s0=0.0, s1=12.0)
            if k and k[1] >= 1.5 and (best is None or k[0] < best[0]): best = (k[0], ux, uz)
        if best:
            nx, nz = best[1], best[2]
            tx, tz = (-nz, nx) if (-nz * tx + nx * tz) >= 0 else (nz, -nx)
            k0 = kerb_at(x, z)
        else: return None
    depth = None
    if k0 is not None:
        e = k0 + 0.05
        while e < k0 + 12 and S.walkable(x - nx * e, z - nz * e): e += 0.1
        depth = e - k0
    nr = R.nearest(x - nx * (k0 or 0), z - nz * (k0 or 0), 25.0)
    c = nr[0] if nr else 6.0                                  # kerb -> centreline
    if depth is not None and depth >= 3.6: mode, off = "sidewalk", 1.95       # docks 1.95 m behind the kerb, bikes toward the road
    else: mode, off = "lane", -0.3                            # docks 0.3 m out in the parking lane at the kerb, bikes into it
    stats["villo_" + mode] += 1
    yaw_n = math.atan2(nx, nz)
    best = None
    for shift in (0.0, 3.0, -3.0, 6.0, -6.0):
        docks = []
        for i in range(n):
            u = shift + (i - (n - 1) / 2) * 0.85
            bx, bz = x + tx * u, z + tz * u
            k = kerb_at(bx, bz)
            if k is None: k = k0 if k0 is not None else 0.0
            if k0 is not None and abs(k - k0) > 1.0: continue          # another kerb (the row ran round a corner)
            dx, dz = bx - nx * (k + off), bz - nz * (k + off)
            ex, ez = dx + nx * 1.75, dz + nz * 1.75                       # the bike's rear tyre
            if mode == "sidewalk" and not (S.walkable(dx, dz) and S.walkable(ex, ez)): continue
            ok = T.inside(dx, dz) or True
            poly = S.footprint(dx + nx * 0.95, dz + nz * 0.95, yaw_n, (-0.3, 0.3), (-1.0, 1.0))      # the dock + its bike
            w = []
            if not S.clear(poly, w, tree=0.3, door=0.6, drive=1.0, thing=0.3, cross=1.5): continue
            docks.append((i, u, dx, dz))
        if best is None or len(docks) > len(best[1]): best = (shift, docks)
        if len(docks) == n: break
    shift, docks = best
    if not docks: stats["villo_unplaced"] += 1; return None
    stats["villo_docks"] += len(docks); stats["villo_docks_wanted"] += n
    out = {"id": v["id"], "name": v.get("name"), "nameNl": v.get("nameNl"), "mode": mode, "stands": v.get("stands"), "docks": [], "bikes": []}
    for i, u, dx, dz in docks:
        out["docks"].append({"x": r2(dx), "y": r2(T.floor_y(dx, dz) - 0.01), "z": r2(dz), "yaw": r4(yaw_n)})
        if h01(f"{v['id']}:{i}") < 0.55:
            bx, bz = dx + nx * 0.42, dz + nz * 0.42
            rx, rz = bx + nx * 1.08, bz + nz * 1.08
            y = max(T.floor_y(bx, bz), T.floor_y(rx, rz)) - 0.035      # (the tyres sit 3.5 cm into the drawn paving: never above it)
            out["bikes"].append({"x": r2(bx), "y": r2(y), "z": r2(bz), "yaw": r4(yaw_n)})
    # the totem: in line with the docks, 1.0 m past the clearer end
    ends = sorted(docks, key=lambda d: d[1])
    for (i, u, dx, dz), sgn in ((ends[-1], 1), (ends[0], -1)):
        px, pz = dx + tx * sgn * 1.0, dz + tz * sgn * 1.0
        w = []
        if S.clear(S.footprint(px, pz, yaw_n, (-0.26, 0.26), (-0.16, 0.16)), w, tree=0.3, door=0.6, drive=1.0, thing=0.3):
            break
    num = int(re.sub(r"\D", "", str(v["id"])) or 0) if str(v["id"]).startswith("villo:") else None
    out["totem"] = {"x": r2(px), "y": r2(T.floor_y(px, pz) - 0.01), "z": r2(pz), "yaw": r4(math.atan2(-nx, -nz)), "strip": rank.get(v["id"], -1), "num": num}
    # the parking-lane space the station takes (cars keep clear): the row's rectangle, x along the row
    us = [d[1] for d in docks]
    cx, cz = x + tx * (min(us) + max(us)) / 2, z + tz * (min(us) + max(us)) / 2
    k = kerb_at(cx, cz) or 0.0
    out["area"] = {"x": r2(cx - nx * (k + off - 0.95)), "z": r2(cz - nz * (k + off - 0.95)), "yaw": r4(math.atan2(tx, tz)), "hx": r2((max(us) - min(us)) / 2 + 1.6), "hz": 1.2}
    out["notes"] = {"sidewalk": r2(depth) if depth is not None else None, "kerbToCentre": r2(c)}
    if no_kerb and not reanchor and not KERB_OLD:
        alt = place_villo(T, S, R, v, rank, Counter(), reanchor=True)
        if alt: out["alt"] = {k: alt[k] for k in ("mode", "docks", "bikes", "totem", "area", "notes")}
    return out


def plate_unfit(sl):
    """(claude/nodefix, rule plate-on-mount-along-street) undo tools/streetlife/plateFit.mjs on a street-life doc (as
    viewer/streetlife/plateFit.js plateOld): every plate back to its `fit0`, none dropped. This builder and snapProps.mjs
    work from the plates as build_streetlife.py placed them; plateFit.mjs runs again after them (main). True if changed."""
    ch = False
    for p in sl.get("plates", []):
        f = p.pop("fit0", None)
        if p.pop("drop", None): ch = True
        if f:
            x, y, z, nx, nz, mount = f
            p.update(x=x, y=y, z=z, nx=nx, nz=nz, mount=mount); ch = True
            if mount == "post": p.update(tx=round(nz, 4), tz=round(-nx, 4))
            else: p.pop("tx", None); p.pop("tz", None)
    return ch


def plate_fit(tiles):
    """(claude/nodefix) the plates along the street they name, on the wall the tile worker draws, or on a post:
    tools/streetlife/plateFit.mjs, on data/streetlife + data/streetkit as written (one tile at a time: it builds the tile)"""
    r = subprocess.run(["node", "--import", "./tools/road_audit/register.mjs", "tools/streetlife/plateFit.mjs", *sorted(tiles)],
                       cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0: raise SystemExit(f"plateFit.mjs failed: {r.stderr[-2000:]}")
    print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "plateFit: no output", file=sys.stderr)


def snap_props(docs, stats):
    """(streetprops 2026-11-18, rule 30) the plates + their posts, the bpost boxes and the Villo stations out of the driven
    lanes and off the tram tracks: tools/streetkit/snapProps.mjs decides with the viewer's own test
    (viewer/streets/carriageway.js offLane) on the tiles just written; the moves are applied here, to data/streetkit AND
    data/streetlife (the plates, the boxes), each moved item keeping its original under `was` (?streetprops=old)"""
    tiles = sorted(docs)
    for t in tiles:                                  # the node pass reads the files: write the fresh tiles first
        (OUT / f"{t}.json").write_text(json.dumps(docs[t], ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
        slf = ROOT / "data" / "streetlife" / f"{t}.json"   # (nodefix) ... and the plates as build_streetlife.py left them
        if slf.exists():
            sl = json.loads(slf.read_text(encoding="utf-8"))
            if plate_unfit(sl): slf.write_text(json.dumps(sl, ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    r = subprocess.run(["node", "--import", "./tools/road_audit/register.mjs", "tools/streetkit/snapProps.mjs", *tiles],
                       cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0: raise SystemExit(f"snapProps.mjs failed: {r.stderr[-2000:]}")
    for line in r.stdout.splitlines():
        if not line.startswith("{"): continue
        m = json.loads(line); t = m["tile"]; d = docs[t]
        slf = ROOT / "data" / "streetlife" / f"{t}.json"
        sl = json.loads(slf.read_text(encoding="utf-8")) if slf.exists() else {}
        sl0 = json.dumps(sl, sort_keys=True)
        for it in sl.get("plates", []) + sl.get("postboxes", []) + sl.get("glass", []):   # an earlier pass's moves: from the originals again
            w = it.pop("was", None)
            if w: it.update(x=w[0], y=w[1], z=w[2], **({"nx": w[3], "nz": w[4]} if len(w) > 3 else {}))
        for i, x, y, z in m["plates"]:
            p = sl["plates"][i]; p.setdefault("was", [p["x"], p["y"], p["z"]]); p.update(x=x, y=y, z=z)
        for i, x, y, z, nx, nz in m["postboxes"]:
            b = sl["postboxes"][i]; b.setdefault("was", [b["x"], b["y"], b["z"], b["nx"], b["nz"]]); b.update(x=x, y=y, z=z, nx=nx, nz=nz)
        for i, x, y, z, nx, nz in m.get("glass", []):                     # (defects3) the underground glass chutes
            g = sl["glass"][i]; g.setdefault("was", [g["x"], g["y"], g["z"], g["nx"], g["nz"]]); g.update(x=x, y=y, z=z, nx=nx, nz=nz)
        for k, x, y, z, x0, y0, z0 in m["posts"]:
            q = d["posts"][k]; q["was"] = [x0, y0, z0]; q.update(x=x, y=y, z=z)
        for i, st in m["villo"]:
            v = d["villo"][i]
            v.setdefault("was", {"docks": v["docks"], "bikes": v["bikes"], "totem": v.get("totem"), "area": v.get("area"), "mode": v["mode"], "notes": v.get("notes")})
            v.update(docks=st["docks"], bikes=st["bikes"], totem=st["totem"], area=st["area"])
            if st.get("alt"): v.update(mode=v["alt"]["mode"], notes=v["alt"]["notes"])
            elif st.get("mode"): v["mode"] = st["mode"]
            stats["villo_dropped" if not st["docks"] else "villo_turned" if st.get("alt") else "villo_relaid" if st.get("relaid") else "villo_kept"] += 1
        for line in m.get("villoLog", []): print("villo", t, line, file=sys.stderr)
        for v in d["villo"]: v.pop("alt", None)
        if m.get("dropSigns"):
            drop = set(m["dropSigns"]); stats["oneway_pair_dropped_measured"] += len(drop)
            d["signs"] = [s for k, s in enumerate(d["signs"]) if k not in drop]
        stats["snap_plates"] += len(m["plates"]); stats["snap_posts"] += len(m["posts"]); stats["snap_postboxes"] += len(m["postboxes"])
        for k, v in m["stuck"].items(): stats["snap_stuck_" + k] += v
        for k, v in m["dropped"].items(): stats["snap_villo_dropped_" + k] += v
        if sl and json.dumps(sl, sort_keys=True) != sl0:
            slf.write_text(json.dumps(sl, ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("tiles", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--raw", type=Path, required=True)
    ap.add_argument("--no-snap", action="store_true", help="skip tools/streetkit/snapProps.mjs (plates + posts, post boxes, Villo out of the road)")
    ap.add_argument("--no-platefit", action="store_true", help="skip tools/streetlife/plateFit.mjs (plates along their street, on their drawn wall / a post)")
    a = ap.parse_args()
    t0 = time.time()
    src = osm_sources(a.raw)
    tiles = list(all_tiles()) if a.all else [t.upper() for t in a.tiles]
    # the Villo stations of ALL tiles, ranked by number (the strips of the face atlas)
    stations = {}
    for t in all_tiles():
        f = ROOT / "data" / "streetlife" / f"{t}.json"
        if not f.exists(): continue
        for v in json.loads(f.read_text(encoding="utf-8")).get("villo", []): stations[v["id"]] = v
    order = sorted(stations.values(), key=lambda v: (int(re.sub(r"\D", "", v["id"]) or 0) if v["id"].startswith("villo:") else 10 ** 6, v["id"]))
    rank = {v["id"]: i for i, v in enumerate(order[:64])}
    faceAtlas.build(str(ATLAS), [(re.sub(r"\D", "", v["id"]) if v["id"].startswith("villo:") else "", v.get("name") or "", v.get("nameNl")) for v in order[:64]])
    stats = Counter()
    docs = {}
    global ONEWAY_OLD, KERB_OLD
    for t in tiles:
        if not (TILES / t / "buildings.json").exists(): continue
        docs[t] = place_tile(t, src, stats, rank)
        # (streetprops, ?streetprops=old in the viewer) the signs as the rules before 2026-11-18 placed them, kept only
        # where they differ
        ONEWAY_OLD = KERB_OLD = True
        try: old = place_tile(t, src, Counter(), rank)["signs"]
        finally: ONEWAY_OLD = KERB_OLD = False
        if old != docs[t]["signs"]: docs[t]["signsOld"] = old
    OUT.mkdir(parents=True, exist_ok=True)
    if not a.no_snap: snap_props(docs, stats)
    per = {}
    for t, d in docs.items():
        d["counts"] = {"poles": len(d["signs"]), "plates": sum(len(s["plates"]) for s in d["signs"]), "posts": len(d["posts"]),
                       "villo": len(d["villo"]), "docks": sum(len(v["docks"]) for v in d["villo"]), "bikes": sum(len(v["bikes"]) for v in d["villo"])}
        d["sources"] = {"signs": "OpenStreetMap (c) OpenStreetMap contributors, ODbL (nodes + way tags) + the rules of tools/streetkit/build_streetkit.py",
                        "plates": "data/streetlife (OSM street names, UrbIS communes)", "villo": "Brussels Mobility WFS bm_bike:villo via data/streetlife",
                        "street": "UrbIS (CC0) via data/tiles"}
        per[t] = d["counts"]
        (OUT / f"{t}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    if not a.no_snap and not a.no_platefit: plate_fit(docs)
    summary = {"contract": CONTRACT, "tiles": len(docs), "stations": len(order), "stats": dict(sorted(stats.items())), "perTile": per}
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
    print(json.dumps(summary["stats"], indent=1), f"\n{time.time() - t0:.0f}s", file=sys.stderr)


if __name__ == "__main__":
    main()
