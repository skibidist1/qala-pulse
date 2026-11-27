import json, re, pathlib
def load(root):
    s = (root / 'data/places.js').read_text()
    s = re.sub(r'^\s*//.*$', '', s, flags=re.M).split('=', 1)[1].strip().rstrip(';')
    s = re.sub(r'([{,]\s*)([a-z]+):', r'\1"\2":', s).replace("'", '"')
    s = re.sub(r',(\s*[\]}])', r'\1', s)
    return json.loads(s)
if __name__ == '__main__':
    p = load(pathlib.Path(__file__).resolve().parent.parent); print(len(p), sum(len(x['sights']) for x in p))
