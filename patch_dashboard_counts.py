from pathlib import Path
import shutil
EDITS = [
  ("import React, { useEffect, useState } from 'react';",
   "import React, { useCallback, useEffect, useState } from 'react';", 1),
  ("  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);\n",
   """  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const [navCounts,    setNavCounts]    = useState<Partial<Record<Tab, number>>>({});
  const loadNavCounts = useCallback(async () => {
    try {
      const res = await axios.get('/api/admin/nav-counts', authH());
      setNavCounts(res.data);
    } catch { /* badges are optional */ }
  }, []);
  // Refresh badges on load and whenever the admin switches tabs
  useEffect(() => { if (!isStaff) loadNavCounts(); }, [tab, isStaff, loadNavCounts]);
""", 1),
  ("""    customerCount: stats?.totalUsers   ?? 0,
  };""",
   """    customerCount: stats?.totalUsers   ?? 0,
    extraCounts:   navCounts,
  };
  const handleRefresh = () => { fetchAll(); loadNavCounts(); };""", 1),
  ("onRefresh={isStaff ? () => {} : fetchAll}",
   "onRefresh={isStaff ? () => {} : handleRefresh}", 2),
]
found = [p for p in Path('.').rglob('AdminDashboard.tsx') if 'node_modules' not in p.parts]
if not found:
    print('✗ AdminDashboard.tsx not found'); raise SystemExit(1)
for path in found:
    raw = path.read_bytes()
    crlf = b'\r\n' in raw
    text = raw.decode('utf-8').replace('\r\n', '\n')
    ok = True
    for old, new, n in EDITS:
        if text.count(old) != n:
            print(f'✗ expected {n}, found {text.count(old)}: {old[:55]!r}')
            ok = False
    if not ok:
        continue
    shutil.copy2(path, str(path) + '.bak')
    for old, new, n in EDITS:
        text = text.replace(old, new)
        print('[OK]', old[:55].strip())
    if crlf:
        text = text.replace('\n', '\r\n')
    path.write_bytes(text.encode('utf-8'))
    print(f'[OK] patched {path}')
