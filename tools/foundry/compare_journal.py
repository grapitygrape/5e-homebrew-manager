"""Compare two book journals: HbmJournal.summary output, or an export with {"journal": [{name, pages: [{name, text}]}]}.

    python compare_journal.py <ours.json> <theirs.json>

Per side: entries, pages, characters of text, links (@UUID / @Embed), inline rolls, rule references, tables and
images; then chapter by chapter (paired by the chapter number or title words), so a chapter one side has much less
text for stands out.
"""
import json, re, sys


def page_stats(p):
    if "chars" in p:
        return p
    c = p.get("text")
    c = c.get("content", "") if isinstance(c, dict) else (c or "")
    return {"name": p.get("name", ""), "chars": len(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c))),
            "links": len(re.findall(r"@UUID\[|@Embed\[", c)), "rolls": len(re.findall(r"\[\[/(?:r|roll|damage|award|check|save)\b", c)),
            "refs": len(re.findall(r"&(?:amp;)?Reference\[", c)), "tables": c.count("<table"), "images": c.count("<img")}


def load(path):
    d = json.load(open(path, encoding="utf-8"))
    js = d.get("journal", d) if isinstance(d, dict) else d
    return [{"name": j["name"], "pages": [page_stats(p) for p in j.get("pages", [])]} for j in js]


def chap_key(name):
    m = re.search(r"(chapter|appendix)\s*(\w+)", name, re.I)
    return f"{m.group(1).lower()} {m.group(2).lower()}" if m else re.sub(r"[^a-z]+", " ", name.lower()).strip()


KEYS = ("chars", "links", "rolls", "refs", "tables", "images")


def totals(js):
    t = {"entries": len(js), "pages": sum(len(j["pages"]) for j in js)}
    for k in KEYS:
        t[k] = sum(p[k] for j in js for p in j["pages"])
    return t


def main(a, b):
    ours, theirs = load(a), load(b)
    to, tt = totals(ours), totals(theirs)
    print(f"{'':10} {'ours':>9} {'theirs':>9}")
    for k in ("entries", "pages") + KEYS:
        print(f"{k:10} {to[k]:>9} {tt[k]:>9}")
    tmap = {chap_key(j["name"]): j for j in theirs}
    print("\nby chapter (ours / theirs): chars, links, rolls")
    for j in ours:
        t = tmap.pop(chap_key(j["name"]), None)
        so = totals([j]); st = totals([t]) if t else {k: 0 for k in KEYS}
        print(f"  {j['name'][:44]:44} {so['chars']:>7}/{st['chars']:<7} {so['links']:>4}/{st['links']:<4} {so['rolls']:>4}/{st['rolls']:<4}")
    if tmap:
        print("only theirs:", [j["name"] for j in tmap.values()])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
