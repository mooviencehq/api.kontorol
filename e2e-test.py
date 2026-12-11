import urllib.request, json, sys

BASE = "http://localhost:4000/api/v1"

def call(method, path, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if token:
        req.add_header("Authorization", "Bearer " + token)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw}

def data_of(resp):
    return resp.get("data", resp)

# 1. Owner login
s, owner = call("POST", "/auth/login", body={"email": "olurichardisaac@gmail.com", "password": "Password123"})
owner_token = data_of(owner).get("accessToken", "")
u = data_of(owner).get("user", {}) or {}
print(f"[1] OWNER login HTTP {s}")
print(f"    roles={u.get('roles')} tenantId={u.get('tenantId')} branchId={u.get('branchId')} tenantSlug={u.get('tenantSlug')}")
ou = data_of(owner)
tenant_id = ou.get("tenantId") or u.get("tenantId")
slug = ou.get("tenantSlug") or u.get("tenantSlug")
if not owner_token:
    print("FAIL owner no token:", json.dumps(owner)[:400]); sys.exit(1)

# 2. List products to find a valid branchId used in this tenant
s, plist = call("GET", f"/products?tenantId={tenant_id}&page=1&limit=5", token=owner_token)
print(f"[2] LIST products HTTP {s}")
items = []
d = data_of(plist)
if isinstance(d, dict):
    items = d.get("items") or d.get("products") or []
branch_id = None
for p in items[:5]:
    if p.get("branchId"):
        branch_id = p.get("branchId"); break
print(f"    existing branches seen={[p.get('branchId') for p in items[:3]]} using branchId={branch_id}")

# 3. Create product as owner (omit branchId/category empties; quantity->stockQty via controller)
body = {
    "name": "E2E Test Widget", "sku": "E2ETW-001", "description": "E2E test product",
    "sellingPrice": 1500, "costPrice": 800, "quantity": 100,
    "stockQty": 100, "tenantId": tenant_id,
}
if branch_id:
    body["branchId"] = branch_id
s, prod = call("POST", "/products", token=owner_token, body=body)
print(f"[3] CREATE product HTTP {s}")
print("    resp:", json.dumps(data_of(prod))[:600])
if s not in (200, 201) or data_of(prod).get("status") == "error":
    print("FAIL create"); sys.exit(1)
pd = data_of(prod)
product_id = pd.get("id")
print(f"    productId={product_id} stockQty_on_create={pd.get('stockQty')} branchId={pd.get('branchId')} sellingPrice={pd.get('sellingPrice')}")
if not product_id:
    print("FAIL no product id"); sys.exit(1)

# 4. GET product by id (owner)
s, got = call("GET", f"/products/{product_id}?tenantId={tenant_id}", token=owner_token)
print(f"[4] GET product HTTP {s}")
gd = data_of(got)
print(f"    stockQty_on_GET={gd.get('stockQty')} branchId={gd.get('branchId')}")

# 5. Cashier login
s, cash = call("POST", "/auth/login", body={"email": "mooviencehq@gmail.com", "password": "d31988584984"})
cu = data_of(cash).get("user", {}) or {}
cashier_token = data_of(cash).get("accessToken", "")
print(f"[5] CASHIER login HTTP {s}")
print(f"    roles={cu.get('roles')} branchId={cu.get('branchId')} tenantId={cu.get('tenantId')}")
if not cashier_token:
    print("FAIL cashier no token:", json.dumps(cash)[:400]); sys.exit(1)

# 6. POS sale as cashier
s, sale = call("POST", "/pos", token=cashier_token, body={
    "items": [{"productId": product_id, "quantity": 2}],
    "paymentMethod": "cash", "status": "completed",
    "customerName": "Walk-in Customer",
})
sd = data_of(sale)
print(f"[6] POS SALE (cashier) HTTP {s}")
print("    resp:", json.dumps(sd)[:800])
if s not in (200, 201):
    print("FAIL sale"); sys.exit(1)

# 7. Stock after sale (owner view)
s, after = call("GET", f"/products/{product_id}?tenantId={tenant_id}", token=owner_token)
ad = data_of(after)
print(f"[7] STOCK AFTER SALE HTTP {s} stockQty={ad.get('stockQty')} (expected 98 if started 100 and sold 2)")
print(f"    receiptNumber={sd.get('receiptNumber')} total={sd.get('total')} status={sd.get('status')} paymentMethod={sd.get('paymentMethod')}")

# 8. Today summary (owner)
s, summ = call("GET", "/pos/today-summary", token=owner_token)
print(f"[8] TODAY SUMMARY HTTP {s}: {json.dumps(data_of(summ))[:500]}")

# 9. Public online-store config (paymentMethods check) - route: GET /online-store/public/:tenantSlug/config
if slug:
    s, cfg = call("GET", f"/online-store/public/{slug}/config")
    cd = data_of(cfg)
    print(f"[9] PUBLIC CONFIG slug={slug} HTTP {s} paymentMethods={cd.get('paymentMethods')} storeName={cd.get('storeName')} status={cd.get('status')}")
else:
    print("[9] PUBLIC CONFIG skipped: slug unknown")

print(f"[DONE] productId={product_id}")
open("e2e-result.txt", "w").write(product_id or "")
