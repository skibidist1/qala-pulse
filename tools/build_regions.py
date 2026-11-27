"""geoBoundaries KAZ ADM1/ADM2 (pre-2022 split) -> data/regions.geojson with today's 17 regions + 3 cities.
New 2022 regions are rebuilt from their districts: Abay (from East Kazakhstan), Zhetisu (from Almaty region),
Ulytau (from Karaganda); Shymkent city is cut out of the former South Kazakhstan (now Turkistan)."""
import json, pathlib
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
T = pathlib.Path(__file__).parent
adm1 = json.load(open(T / 'src/kaz1.json'))['features']
adm2 = json.load(open(T / 'src/kaz2.json'))['features']
A1 = {'Pavlodar Region': 'pavlodar', 'Jambyl Region': 'zhambyl', 'Kostanay Region': 'kostanay', 'Mangystau Region': 'mangystau',
      'Karaganda Region': 'karagandy', 'Kyzylorda Region': 'kyzylorda', 'East Kazakhstan Region': 'shygyskazakhstan',
      'Aktobe Region': 'aktobe', 'Atyrau Region': 'atyrau', 'South Kazakhstan Region': 'turkistan', 'Akmola Region': 'akmola',
      'Almaty Region': 'almaty', 'North Kazakhstan Region': 'soltustikkazakhstan', 'Almaty': 'almatycity',
      'West Kazakhstan Region': 'batyskazakhstan', 'Astana': 'astanacity'}
MOVE = {
    'shygyskazakhstan': ('abay', {'Abayskiy', 'Ayagozskiy', 'Beskaragayskiy', 'Borodulikhinskiy', 'Zharminskiy', 'Kokpektinskiy', 'Urdzharskiy', 'Semipalatinskiy'}),
    'almaty': ('zhetisu', {'Aksuskiy', 'Alakolskiy', 'Karatal`skiy', 'Kerbulakskiy', 'Koksuskiy', 'Panfilovskiy', 'Sarkandskiy', 'Taldyqorghan'}),
    'karagandy': ('ulytau', {'Ulytauskiy', 'Zhanaarkinskiy'}),
    'turkistan': ('shymkentcity', {'Shymkent'}),
}
parents = [(A1[f['properties']['shapeName']], shape(f['geometry'])) for f in adm1]
groups = {}
for f in adm2:
    g = shape(f['geometry']).buffer(0)
    c = g.representative_point()
    par = next((k for k, p in parents if p.contains(c)), None)
    if par is None:
        par = min(parents, key=lambda kp: kp[1].distance(c))[0]
    name = f['properties']['shapeName']
    key = par
    if par in MOVE and name in MOVE[par][1]:
        key = MOVE[par][0]
    groups.setdefault(key, []).append(g)
# cities that are their own ADM1 keep the ADM1 polygon
for k, p in parents:
    if k in ('almatycity', 'astanacity'):
        groups[k] = [p.buffer(0)]
feats = []
for k, gs in groups.items():
    u = unary_union(gs).buffer(0.002).buffer(-0.002).simplify(0.01, preserve_topology=True)
    feats.append({'type': 'Feature', 'properties': {'key': k}, 'geometry': mapping(u)})
# Almaty and Astana city polygons sit on top of their surrounding regions: draw cities last.
feats.sort(key=lambda f: f['properties']['key'] in ('almatycity', 'astanacity', 'shymkentcity'))
out = T.parent / 'data/regions.geojson'
out.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':')))
print(sorted(groups), len(feats), out.stat().st_size)
