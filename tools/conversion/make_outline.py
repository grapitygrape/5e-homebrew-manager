"""Dump the PDF bookmark outline -> outline.json [{title, depth, page}] (page = 1-based PDF page).
Usage: python make_outline.py book.pdf [out.json]   (init_book.py runs it for you)"""
import json, sys


def outline(pdf_path):
    import pypdf
    r = pypdf.PdfReader(pdf_path)
    out = []
    def walk(o, d=0):
        for x in o:
            if isinstance(x, list):
                walk(x, d + 1)
            else:
                out.append({'title': x.title.strip(), 'depth': d, 'page': r.get_destination_page_number(x) + 1})
    walk(r.outline)
    return out


if __name__ == '__main__':
    out = outline(sys.argv[1])
    json.dump(out, open(sys.argv[2] if len(sys.argv) > 2 else 'outline.json', 'w'), indent=0)
    print(len(out), 'outline entries')
