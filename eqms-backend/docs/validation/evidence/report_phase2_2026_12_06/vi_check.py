import json, os
_VI = json.load(open(os.path.join(os.path.dirname(__file__), "..", "..", "..", "..", "src", "main", "resources", "report-text-vi.json"), encoding="utf-8"))
def vi_header_ok(header, header_en):
    expected = {_VI.get(e, e) for e in header_en}
    return bool(header) and all(h in expected for h in header) and any(_VI.get(e, e) != e for e in header_en)
