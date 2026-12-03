"""THE SHARED PBR SETS (claude/bikemat, docs/MATERIALS.md "PBR sets", rule textures-licensed): scan-based CC0 surfaces
(Poly Haven, ambientCG) for the bike lab's showcase and, later, the city. One table below = the whole source of truth:
asset, source, the real size of one repeat, the albedo the set is calibrated to (linear luminance: a scan's own
brightness depends on its capture exposure; the shader multiplies by target / mean, so a worn asphalt is a worn
asphalt's 0.12-0.14 and not the capture's 0.06), and the resolution shipped (1K, 512 for the small metal parts).

  python -E -P tools/textures/pbr_sets.py fetch      downloads the 2K JPG maps from the official APIs into
                                                       tools/textures/_raw/<source>/<asset>/ (git-ignored)
  python -E -P tools/textures/pbr_sets.py process    -> tools/textures/_raw/_work/pbr_<set>_{albedo,nra}.rgba +
                                                       viewer/materials/textures/pbr/pbr.json (the manifest)
  cd tools/textures && node encode_ktx2.mjs --pbr     -> viewer/materials/textures/pbr/<set>_{albedo,nra}.ktx2

Maps: <set>_albedo = RGB (sRGB); <set>_nra = R,G normal x,y (OpenGL, +y up), B roughness, A ambient occlusion
(linear): the library's scan format (viewer/materials/scans.js), so every sampler / anti-tiling helper is shared.
Licence: all CC0 1.0 (polyhaven.com/license, docs.ambientcg.com/license); each record carries its URL + licence + the
authors (CREDITS.md "PBR sets"). The raw files are only read as images (-E -P: no environment, no script-dir imports).
"""
import io
import json
import os
import sys
import urllib.request
import zipfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
RAW = os.path.join(HERE, "_raw")
WORK = os.path.join(RAW, "_work")
OUT = os.path.join(ROOT, "viewer", "materials", "textures", "pbr")
UA = {"User-Agent": "texture-pipeline/1.0"}

# set -> source, asset id, metres per repeat, target linear luminance (None: as captured), wb (0..1: how far the scan's
# colour cast is pulled to neutral: asphalt_01 is R/B 1.6 under its capture light, a Brussels road is near-neutral
# grey), px, what, used, city note. gain_rgb = the per-channel factor the shader applies (lum(gain_rgb x mean) = target)
SETS = {
    "asphalt_worn": dict(source="polyhaven", asset="asphalt_01", size_m=2.08, target_lum=0.13, wb=0.8, px=1024, kind="isotropic",
                         what="worn grey asphalt, coarse aggregate, compacted bumps (the plaza)",
                         used=["bike-lab"], city="candidate: the streets' asphalt layer (paving.js layer 0, today tf_asphalt_a at 0.083: reads near-black at a low sun)"),
    "concrete_cast": dict(source="polyhaven", asset="granular_concrete", size_m=2.4, target_lum=0.33, wb=0.7, px=1024, kind="isotropic",
                          what="cast, trowelled concrete with a fine granular skin (quarter pipe, ledges, manual pad, stairs)",
                          used=["bike-lab"], city="candidate: kerb faces, retaining walls, bridge decks, playground / skate concrete"),
    "plywood": dict(source="polyhaven", asset="plywood", size_m=0.5, target_lum=None, px=1024, kind="grain",
                    what="raw birch plywood face (the ramps' sheets under the paint)",
                    used=["bike-lab"], city="candidate: hoardings, site fences, shop shutters' boards"),
    "steel_scratched": dict(source="ambientcg", asset="Metal038", size_m=0.6, target_lum=0.45, px=512, kind="isotropic", metal=True,
                            what="scratched dark steel (grind rails, the coping: bare where ridden)",
                            used=["bike-lab"], city="candidate: railings' worn tops, bollards, tram rails' heads"),
    "dirt_packed": dict(source="polyhaven", asset="dirt", size_m=2.0, target_lum=0.16, wb=0.2, px=1024, kind="isotropic",
                        what="packed brown dirt with small stones (the pump track, the dirt table, worn edges)",
                        used=["bike-lab"], city="candidate: park paths' worn edges, the Kauwberg / quarry tracks (kid game)"),
}
LICENCE = {"polyhaven": ("CC0 1.0", "https://polyhaven.com/license"), "ambientcg": ("CC0 1.0", "https://docs.ambientcg.com/license/")}


def url_of(src, aid):
    return f"https://polyhaven.com/a/{aid}" if src == "polyhaven" else f"https://ambientcg.com/view?id={aid}"


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def fetch():
    for name, s in SETS.items():
        d = os.path.join(RAW, s["source"], s["asset"])
        os.makedirs(d, exist_ok=True)
        meta = {}
        if s["source"] == "polyhaven":
            files = json.loads(get(f"https://api.polyhaven.com/files/{s['asset']}"))
            info = json.loads(get(f"https://api.polyhaven.com/info/{s['asset']}"))
            meta["authors"] = list((info.get("authors") or {}).keys())
            meta["name"] = info.get("name")
            for role, key in (("albedo", "Diffuse"), ("normal", "nor_gl"), ("rough", "Rough"), ("ao", "AO")):
                f = files.get(key, {}).get("2k", {}).get("jpg")
                if not f:
                    continue
                p = os.path.join(d, f"{role}.jpg")
                if not os.path.exists(p):
                    open(p, "wb").write(get(f["url"]))
                meta[role] = f["url"]
        else:
            z = zipfile.ZipFile(io.BytesIO(get(f"https://ambientcg.com/get?file={s['asset']}_2K-JPG.zip")))
            for n in z.namelist():
                for role, tag in (("albedo", "_Color"), ("normal", "_NormalGL"), ("rough", "_Roughness"), ("ao", "_AmbientOcclusion"), ("metal", "_Metalness")):
                    if tag in n and n.lower().endswith(".jpg"):
                        open(os.path.join(d, f"{role}.jpg"), "wb").write(z.read(n))
                        meta[role] = f"https://ambientcg.com/get?file={s['asset']}_2K-JPG.zip ({n})"
            meta["authors"] = ["Lennart Demes (ambientCG)"]
            meta["name"] = s["asset"]
        json.dump(meta, open(os.path.join(d, "source.json"), "w"), indent=1)
        print(f"{name}: {s['source']} {s['asset']} -> {sorted(k for k in meta if k not in ('authors', 'name'))}")


def srgb_to_lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def load(path, mode, size):
    if not os.path.exists(path):
        return None
    im = Image.open(path)
    im.load()
    return im.convert(mode).resize((size, size), Image.LANCZOS)


def gain_rgb(mean, lum, target, wb):
    """per-channel gain: the cast pulled wb of the way to neutral, then scaled so the result's luminance = target"""
    w = [(lum / max(m, 1e-4)) ** wb for m in mean]
    v = [m * k for m, k in zip(mean, w)]
    l2 = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
    t = target if target else lum
    return [round(k * t / l2, 4) for k in w]


def process():
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    mp = os.path.join(OUT, "pbr.json")
    old = json.load(open(mp)).get("sets", {}) if os.path.exists(mp) else {}
    sets = {}
    for name, s in SETS.items():
        d = os.path.join(RAW, s["source"], s["asset"])
        px = s["px"]
        meta = json.load(open(os.path.join(d, "source.json")))
        alb, nor, rough = load(os.path.join(d, "albedo.jpg"), "RGB", px), load(os.path.join(d, "normal.jpg"), "RGB", px), load(os.path.join(d, "rough.jpg"), "L", px)
        ao = load(os.path.join(d, "ao.jpg"), "L", px) or Image.new("L", (px, px), 255)
        if alb is None or nor is None or rough is None:
            raise SystemExit(f"{name}: missing raw maps in {d} (run fetch)")
        nr, ng, _ = nor.split()
        nra = Image.merge("RGBA", (nr, ng, rough, ao))
        small = list(alb.resize((64, 64), Image.BOX).getdata())
        mean = [sum(srgb_to_lin(p[k]) for p in small) / len(small) for k in range(3)]
        lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2]
        mean_r = sum(rough.resize((64, 64), Image.BOX).getdata()) / 4096 / 255
        lic, lic_url = LICENCE[s["source"]]
        e = {"name": meta.get("name") or s["asset"], "source": s["source"], "asset": s["asset"], "url": url_of(s["source"], s["asset"]),
             "licence": lic, "licence_url": lic_url, "authors": meta.get("authors") or [], "downloaded": "2026-12-03",
             "what": s["what"], "kind": s["kind"], "metal": bool(s.get("metal")), "size_m": s["size_m"], "px": px,
             "mean_albedo_linear": [round(v, 4) for v in mean], "mean_lum": round(lum, 4), "target_lum": s["target_lum"],
             "gain": round(s["target_lum"] / lum, 3) if s["target_lum"] else 1.0, "wb": s.get("wb", 0), "gain_rgb": gain_rgb(mean, lum, s["target_lum"], s.get("wb", 0)),
             "mean_roughness": round(mean_r, 3),
             "used": s["used"], "city": s["city"], "files": f"pbr/{name}"}
        for role, im in (("albedo", alb.convert("RGBA")), ("nra", nra)):
            raw = os.path.join(WORK, f"pbr_{name}_{role}.rgba")
            open(raw, "wb").write(im.tobytes())
            json.dump({"width": px, "height": px}, open(raw + ".json", "w"))
            k = f"{role}_ktx2_bytes"
            if k in old.get(name, {}):
                e[k] = old[name][k]
        sets[name] = e
        print(f"{name}: {s['asset']} {px}px mean lum {lum:.4f} -> gain {e['gain']} rough {mean_r:.3f}")
    man = {"about": "Shared CC0 PBR sets (viewer/materials/pbrSets.js; tools/textures/pbr_sets.py + encode_ktx2.mjs --pbr; rule textures-licensed). "
                    "Every set: source URL, licence, authors, real size per repeat, the calibrated albedo (gain = target_lum / mean_lum), the files' bytes.",
           "budget_mb": 10, "sets": sets}
    json.dump(man, open(mp, "w", newline="\n"), indent=1)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "process"
    fetch() if cmd == "fetch" else process()
