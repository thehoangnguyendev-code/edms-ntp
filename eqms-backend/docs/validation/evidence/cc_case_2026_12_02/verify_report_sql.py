"""Checks, on the DEV database, that every time and day the report providers read is the site time (UTC+7): the SQL of each helper call in the providers is run against the real table and compared with an independent calculation (stored UTC + 7 hours). Read-only."""
import re, glob, subprocess, sys
sys.stdout.reconfigure(encoding='utf-8')
def q(s):
    r = subprocess.run(['docker', 'exec', '-i', 'eqms-postgres', 'psql', '-U', 'eqms', '-d', 'eqms-database', '-t', '-A', '-F', '|', '-c', s], capture_output=True, text=True, encoding='utf-8')
    return r.stdout.strip(), r.stderr.strip()
types = {}
for l in q("select table_name, column_name, data_type from information_schema.columns where table_schema='public'")[0].splitlines():
    t, c, d = l.split('|'); types[(t, c)] = d
FMT = "'YYYY-MM-DD HH24:MI:SS'"
checked = bad = 0
for f in sorted(glob.glob('src/main/java/com/eqms/service/report/*MetadataProvider.java')):
    s = open(f, encoding='utf-8').read()
    alias = {}
    for m in re.finditer(r'\b(?:from|join)\s+([a-z_]+)\s+([a-z]{1,3})\b', s): alias.setdefault(m.group(2), set()).add(m.group(1))
    for m in re.finditer(r'ReportQueryKit\.(timestamp|utcTimestamp|day|utcDay)\("([a-z]+)\.([a-z_]+)"\)', s):
        fn, a, c = m.groups(); tabs = alias[a]; t = next(iter(tabs)); ty = types[(t, c)]
        if fn == 'timestamp': expr = f"to_char(({a}.{c}) at time zone 'Asia/Ho_Chi_Minh', {FMT})"; exp = f"to_char(({a}.{c} at time zone 'UTC') + interval '7 hours', {FMT})"; want = 'timestamp with time zone'
        elif fn == 'utcTimestamp': expr = f"to_char((({a}.{c}) at time zone 'UTC') at time zone 'Asia/Ho_Chi_Minh', {FMT})"; exp = f"to_char({a}.{c} + interval '7 hours', {FMT})"; want = 'timestamp without time zone'
        elif fn == 'day': expr = f"(({a}.{c}) at time zone 'Asia/Ho_Chi_Minh')::date"; exp = f"(({a}.{c} at time zone 'UTC') + interval '7 hours')::date"; want = 'timestamp with time zone'
        else: expr = f"((({a}.{c}) at time zone 'UTC') at time zone 'Asia/Ho_Chi_Minh')::date"; exp = f"({a}.{c} + interval '7 hours')::date"; want = 'timestamp without time zone'
        ok_type = ty == want
        out, err = q(f"select count(*) filter (where ({expr}) is distinct from ({exp})), count(*) filter (where {a}.{c} is not null) from {t} {a}")
        checked += 1
        if err or not ok_type or out.split('|')[0] != '0':
            bad += 1; print('BAD', f.split('/')[-1], fn, f'{a}.{c}', t, ty, out, err[:120])
print(f'{checked} helper calls checked, {bad} bad')
sys.exit(1 if bad else 0)
