# Per-match statistics table (markdown) from a soak results JSON.  python3 scripts/soak-table.py docs/qa-soak-results-v03.json
import json, sys
d = json.load(open(sys.argv[1]))['results']
print('| # | Seed | Mode | Styles | Skor | Tembakan (tepat) | Pelanggaran | Offside | Handball (pelanggaran) | Diving | Cedera | Keributan | Kuning/Merah | Penalti | Macet maks (s) | Selesai |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for k, r in enumerate(d, 1):
    print(f"| {k} | {r['seed']} | {r['mode']} | {' / '.join(r.get('styles', []))} | {r['score'][0]}–{r['score'][1]} | {r['shots']} ({r['shotsOnTarget']}) | {r['foulsTotal']} | {r['offsides']} | {r['handballs']} ({r['handballOffences']}) | {r.get('dives', 0)} | {r.get('injuries', 0)} | {r.get('confrontations', 0)} | {r['yellow']}/{r['red']} | {r['penalties']} | {r['maxStuckPlayer']:.2f} | {'ya' if r['finished'] and not r['exceptions'] and r['nanSteps'] == 0 else 'TIDAK'} |")
