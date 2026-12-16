from pathlib import Path
import shutil
routes = Path('Server/routes/adminRoutes.js')
ctrl   = Path('Server/controllers/adminController.js')
if 'getNavCounts' not in ctrl.read_text(encoding='utf-8', errors='ignore'):
    print('✗ getNavCounts is not in adminController.js yet - run patch_navcounts_api.py first')
    raise SystemExit(1)
raw = routes.read_bytes()
crlf = b'\r\n' in raw
text = raw.decode('utf-8').replace('\r\n', '\n')
if 'getNavCounts' in text:
    print('✗ already patched'); raise SystemExit(1)
OLD_IMPORT = 'getCustomers, verifyCustomer,'
if text.count(OLD_IMPORT) != 1:
    print(f'✗ import line: expected 1 match, found {text.count(OLD_IMPORT)}'); raise SystemExit(1)
lines = text.split('\n')
idx = next((i for i, l in enumerate(lines)
            if "router.patch" in l and "/admin/customers/:id/verify" in l), None)
if idx is None:
    print('✗ verify route line not found'); raise SystemExit(1)
shutil.copy2(routes, str(routes) + '.bak')
text = text.replace(OLD_IMPORT, 'getCustomers, verifyCustomer, getNavCounts,', 1)
lines = text.split('\n')
idx = next(i for i, l in enumerate(lines)
           if "router.patch" in l and "/admin/customers/:id/verify" in l)
lines.insert(idx + 1, "router.get   ('/admin/nav-counts',             auth, adminOnly, getNavCounts);")
text = '\n'.join(lines)
if crlf:
    text = text.replace('\n', '\r\n')
routes.write_bytes(text.encode('utf-8'))
print('[OK] patched', routes)
