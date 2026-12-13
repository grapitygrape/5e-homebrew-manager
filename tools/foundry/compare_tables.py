"""Compare two sets of Foundry roll tables (HbmSummary.ofTablePack output, or an official.json export's "tables").

    python compare_tables.py <ours.json> <theirs.json>

Tables are paired by name (case, punctuation and "Random Encounters"/"Encounters" wording ignored, then by the
longest shared word run); a pair is compared on formula, row count, ranges, and how much each result carries:
characters of text, links (@UUID), inline rolls and references. Reports the tables only one side has.
"""
import json, re, sys


def key(name):
    k = re.sub(r"[^a-z0-9 ]+", " ", name.lower().replace("’", "'"))
    k = re.sub(r"\b(random|encounters?|table|the)\b", " ", k)
    return " ".join(k.split())


def load(path):
    d = json.load(open(path, encoding="utf-8"))
    tables = d.get("tables", d) if isinstance(d, dict) else d
    out = []
    for t in tables:
        res = []
        for r in t.get("results", []):
            desc = r.get("description") or r.get("text") or ""
            plain = re.sub(r"<[^>]+>", " ", desc)
            res.append({"range": r.get("range"), "chars": r.get("chars", len(" ".join(plain.split()))),
                        "links": r.get("links", desc.count("@UUID[")),
                        "rolls": r.get("rolls", len(re.findall(r"\[\[/(?:r|roll|damage|award)\b", desc))),
                        "refs": r.get("refs") or len(re.findall(r"&(?:amp;)?Reference\[", desc))})
        out.append({"name": t["name"], "formula": t.get("formula", ""), "results": res})
    return out


def pair(ours, theirs):
    pairs, left = [], list(theirs)
    for o in ours:
        ko = key(o["name"])
        best, score = None, 0
        for t in left:
            kt = key(t["name"])
            wo, wt = set(ko.split()), set(kt.split())
            s = 1.0 if ko == kt else len(wo & wt) / max(len(wo | wt), 1)
            if len(o["results"]) == len(t["results"]):
                s += 0.2
            if s > score:
                best, score = t, s
        if best and score >= 0.6:
            pairs.append((o, best))
            left.remove(best)
        else:
            pairs.append((o, None))
    # second pass: differently named tables with the same die and the same rows ("Old Keep: Random Encounters"
    # and "Gates Random Encounters")
    for i, (o, t) in enumerate(pairs):
        if t:
            continue
        cand = [t for t in left if t["formula"].split("-")[0] == o["formula"].split("-")[0]
                and [r["range"] for r in t["results"]] == [r["range"] for r in o["results"]]]
        if len(cand) == 1:
            pairs[i] = (o, cand[0])
            left.remove(cand[0])
    return pairs, left


def total(t, k):
    return sum(r[k] for r in t["results"])


def main(a, b):
    ours, theirs = load(a), load(b)
    pairs, only_theirs = pair(ours, theirs)
    matched = [(o, t) for o, t in pairs if t]
    print(f"tables: ours {len(ours)}, theirs {len(theirs)}, paired {len(matched)}")
    same_rows = sum(1 for o, t in matched if len(o["results"]) == len(t["results"]))
    same_ranges = sum(1 for o, t in matched if [r["range"] for r in o["results"]] == [r["range"] for r in t["results"]])
    print(f"same row count {same_rows}/{len(matched)}, same ranges {same_ranges}/{len(matched)}")
    for k in ("chars", "links", "rolls", "refs"):
        so, st = sum(total(o, k) for o, _ in matched), sum(total(t, k) for _, t in matched)
        print(f"paired tables, total {k}: ours {so}, theirs {st}")
    print("\nrow or range differences:")
    for o, t in matched:
        if [r["range"] for r in o["results"]] != [r["range"] for r in t["results"]]:
            print(f"  {o['name']} ({o['formula']}, {len(o['results'])} rows) vs {t['name']} ({t['formula']}, {len(t['results'])} rows)")
    print("\npaired by rows:", [(o["name"], t["name"]) for o, t in matched if key(o["name"]) != key(t["name"])])
    print("only ours:", [o["name"] for o, t in pairs if not t])
    print("only theirs:", [t["name"] for t in only_theirs])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
