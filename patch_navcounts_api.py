from pathlib import Path
import shutil
CODE = """
// ── GET /api/admin/nav-counts ────────────────────────────────────────────────
// Sidebar badge totals for tabs that load their own data.
const NAV_COUNT_QUERIES = {
  reviews:     `SELECT COUNT(*) FROM reviews`,
  members:     `SELECT COUNT(*) FROM members WHERE club_joined = true`,
  affiliate:   `SELECT COUNT(*) FROM affiliates`,
  subscribers: `SELECT COUNT(*) FROM subscribers`,
};
exports.getNavCounts = async (req, res) => {
  const out = {};
  await Promise.all(Object.entries(NAV_COUNT_QUERIES).map(async ([key, sql]) => {
    try {
      const r = await db.query(sql);
      out[key] = parseInt(r.rows[0].count, 10) || 0;
    } catch (err) {
      console.error(`getNavCounts ${key} error:`, err.message);
      out[key] = 0;
    }
  }));
  res.json(out);
};
"""
hits = [p for p in Path('.').rglob('*.js')
        if 'node_modules' not in p.parts and 'exports.verifyCustomer' in p.read_text(encoding='utf-8', errors='ignore')]
if not hits:
    print('✗ admin controller not found'); raise SystemExit(1)
for path in hits:
    raw = path.read_bytes()
    crlf = b'\r\n' in raw
    text = raw.decode('utf-8').replace('\r\n', '\n')
    if 'getNavCounts' in text:
        print(f'✗ already patched: {path}'); continue
    shutil.copy2(path, str(path) + '.bak')
    text = text.rstrip('\n') + '\n' + CODE
    if crlf:
        text = text.replace('\n', '\r\n')
    path.write_bytes(text.encode('utf-8'))
    print(f'[OK] patched {path}')
routes = [p for p in Path('.').rglob('*.js')
          if 'node_modules' not in p.parts and 'verifyCustomer' in p.read_text(encoding='utf-8', errors='ignore')
          and 'exports.verifyCustomer' not in p.read_text(encoding='utf-8', errors='ignore')]
for p in routes:
    print(f'\\nRoutes file: {p}')
    for i, line in enumerate(p.read_text(encoding='utf-8', errors='ignore').splitlines(), 1):
        if 'verifyCustomer' in line:
            print(f'  line {i}: {line.strip()}')
