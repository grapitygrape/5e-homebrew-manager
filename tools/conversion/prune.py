def prune_empty(e):
    """Remove {"type":"entries"} blocks with no entries anywhere in a brew (site EntriesCheck)."""
    if isinstance(e, dict):
        for k, v in list(e.items()):
            if isinstance(v, (list, dict)):
                e[k] = prune_empty(v)
        return e
    if isinstance(e, list):
        out = [prune_empty(x) for x in e]
        return [x for x in out if not (isinstance(x, dict) and x.get('type') == 'entries' and not x.get('entries'))]
    return e
