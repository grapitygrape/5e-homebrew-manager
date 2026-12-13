"""Pick one portrait per creature from a PDF converter / marker image folder and write Foundry art + tokens.

Marker names images `_page_<N>_Picture_<k>.jpeg`, where N is the PDF page index (book page + 1 in the
the test bestiaries). The rules below come from checking a contact sheet of the first, naive attempt
(largest image near the creature's text): about a third were wrong.

  - chapter-corner decorations, ink stains and small spot art are < 450 px on the long side;
  - maps and text-page crops can't be told from art by size (a 943x1467 text crop and an 853x1328
    portrait look the same), so the result needs one look at the contact sheet this script writes,
    and an overrides file: {"Creature": null} = no art, {"Creature": "_page_N_Picture_k.jpeg"} = use this,
    {"_reject": [files]} = never use these files (maps, page crops) for anyone;
  - art for a creature sits on its statblock page or the page before it, rarely after;
  - one image per creature, assigned best-match-first across the whole book.

A creature with no candidate keeps the importer placeholder. Wrong art is worse than none.

usage: python extract_art.py <image folder> <monster_pages.json> <out folder> [--md-candidates art_candidates.json] [--overrides art_overrides.json]
writes <out>/art/<slug>.webp (768 px), <out>/tokens/<slug>.webp (400 px square), <out>/art_map.json,
       <out>/art_contact_sheet.jpg (look at it; fix with --overrides; re-run)
"""
import json, os, re, sys
from PIL import Image

PAGE_RE = re.compile(r"_page_(\d+)_Picture_\d+\.(?:jpe?g|png|webp)$", re.I)
ORDER = {0: 0, -1: 1, 1: 2, -2: 3}        # statblock page, page before, page after, two before


def usable(w, h):
    return max(w, h) >= 450                               # smaller: decoration / spot art / stain


def main(img_dir, pages_path, out_dir, md_path=None, overrides_path=None, page_offset=1):
    pages = json.load(open(pages_path, encoding="utf-8"))
    md = json.load(open(md_path, encoding="utf-8")) if md_path else {}
    ov = json.load(open(overrides_path, encoding="utf-8")) if overrides_path else {}
    reject = set(ov.pop("_reject", []))
    imgs = {}
    for f in os.listdir(img_dir):
        m = PAGE_RE.search(f)
        if not m: continue
        with Image.open(os.path.join(img_dir, f)) as im: w, h = im.size
        if usable(w, h) and f not in reject: imgs[f] = (int(m.group(1)), w * h)
    # every (creature, image) pair gets a rank; the best pairs are assigned first across the whole book,
    # so an image on a creature's own page goes to that creature, not to a neighbour that has fewer options
    pairs = []
    for name, page in pages.items():
        if page is None or name in ov: continue
        p0 = page + page_offset
        near = set(md.get(name, []))
        for f, (q, area) in imgs.items():
            if (q - p0) in ORDER:
                pairs.append(((f not in near, ORDER[q - p0], -area), name, f))
    pairs.sort()
    taken, pick = set(), {}
    for name, f in ov.items():                # explicit choices first
        if f: pick[name] = f; taken.add(f)
    for _, name, f in pairs:
        if name in pick or name in ov or f in taken: continue
        pick[name] = f; taken.add(f)
    os.makedirs(os.path.join(out_dir, "art"), exist_ok=True)
    os.makedirs(os.path.join(out_dir, "tokens"), exist_ok=True)
    rel = os.path.basename(os.path.realpath(out_dir))
    out = {}
    for name, f in pick.items():
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        with Image.open(os.path.join(img_dir, f)) as im:
            im = im.convert("RGB")
            por = im.copy(); por.thumbnail((768, 768)); por.save(os.path.join(out_dir, "art", f"{slug}.webp"), "WEBP", quality=82)
            w, h = im.size; s = min(w, h)
            top = 0 if h > w else (h - s) // 2               # portrait: keep the head; landscape: centre
            im.crop(((w - s) // 2, top, (w - s) // 2 + s, top + s)).resize((400, 400)).save(
                os.path.join(out_dir, "tokens", f"{slug}.webp"), "WEBP", quality=82)
        out[name] = {"img": f"modules/{rel}/art/{slug}.webp", "token": f"modules/{rel}/tokens/{slug}.webp", "from": f}
    json.dump(out, open(os.path.join(out_dir, "art_map.json"), "w", encoding="utf-8"), indent=1)
    print(f"{len(out)} of {len(pages)} creatures have art; {len(pages) - len(out)} keep the placeholder")
    print("no art:", ", ".join(sorted(set(pages) - set(out))))
    contact_sheet(out, out_dir)


def contact_sheet(art_map, out_dir, size=150, cols=10):
    """Every token with its name and source file: the review step."""
    from PIL import ImageDraw
    names = sorted(art_map)
    sheet = Image.new("RGB", (cols * size, ((len(names) + cols - 1) // cols) * (size + 28)), "white")
    d = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        slug = os.path.basename(art_map[n]["token"])
        with Image.open(os.path.join(out_dir, "tokens", slug)) as t:
            x, y = (i % cols) * size, (i // cols) * (size + 28)
            sheet.paste(t.convert("RGB").resize((size, size)), (x, y))
        d.text((x + 2, y + size + 1), n[:24], fill="black")
        d.text((x + 2, y + size + 13), art_map[n]["from"].replace("_Picture_", "/").replace("_page_", "p")[:24], fill="gray")
    sheet.save(os.path.join(out_dir, "art_contact_sheet.jpg"), quality=80)


if __name__ == "__main__":
    a = sys.argv[1:]
    mdp = a[a.index("--md-candidates") + 1] if "--md-candidates" in a else None
    ovp = a[a.index("--overrides") + 1] if "--overrides" in a else None
    main(a[0], a[1], a[2], mdp, ovp)
