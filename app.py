"""Local inventory and sales application. Run with Python 3.10 or newer."""
import csv
import io
import json
import os
import sqlite3
import sys
import time
from contextlib import contextmanager
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

RESOURCE_ROOT = Path(__file__).resolve().parent
FROZEN = bool(getattr(sys, "frozen", False))
ROOT = RESOURCE_ROOT
DB = (Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Stockroom" / "stockroom.sqlite3"
      if FROZEN else ROOT / "stockroom.sqlite3")
LAST_ACTIVITY = time.monotonic()


@contextmanager
def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def now():
    return datetime.now().isoformat(timespec="seconds")


def open_desktop(url):
    """Open a standalone browser window when a supported Windows browser exists."""
    import os
    import shutil
    import subprocess
    import webbrowser
    candidates = []
    for root in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"),
                 os.environ.get("LOCALAPPDATA")):
        if root:
            candidates.extend([Path(root) / "Microsoft/Edge/Application/msedge.exe",
                               Path(root) / "Google/Chrome/Application/chrome.exe"])
    for name in ("msedge", "chrome", "chromium"):
        found = shutil.which(name)
        if found:
            candidates.append(Path(found))
    for browser in candidates:
        if browser.is_file():
            try:
                subprocess.Popen([str(browser), f"--app={url}"])
                return
            except OSError:
                continue
    webbrowser.open(url)


def initialize():
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS products (
          id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
          category TEXT NOT NULL, price INTEGER NOT NULL CHECK(price >= 0),
          stock INTEGER NOT NULL CHECK(stock >= 0),
          threshold INTEGER NOT NULL CHECK(threshold >= 0), active INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS sales (
          id INTEGER PRIMARY KEY, created TEXT NOT NULL, customer TEXT NOT NULL,
          total INTEGER NOT NULL, payment TEXT NOT NULL DEFAULT 'Unspecified',
          voided INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS sale_items (
          id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales(id),
          product_id INTEGER NOT NULL REFERENCES products(id), name TEXT NOT NULL,
          quantity INTEGER NOT NULL, price INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS movements (
          id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id),
          delta INTEGER NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sale_events (
          id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales(id),
          action TEXT NOT NULL, created TEXT NOT NULL, snapshot TEXT NOT NULL);
        """)
        columns = {r["name"] for r in db.execute("PRAGMA table_info(sales)")}
        if "payment" not in columns:
            db.execute("ALTER TABLE sales ADD COLUMN payment TEXT NOT NULL DEFAULT 'Unspecified'")
        if "voided" not in columns:
            db.execute("ALTER TABLE sales ADD COLUMN voided INTEGER NOT NULL DEFAULT 0")


def rows(db, sql, args=()):
    return [dict(r) for r in db.execute(sql, args)]


def state():
    with connect() as db:
        products = rows(db, "SELECT * FROM products WHERE active=1 ORDER BY name")
        sales = rows(db, "SELECT * FROM sales WHERE voided=0 ORDER BY id DESC")
        for sale in sales:
            sale["items"] = rows(db, "SELECT * FROM sale_items WHERE sale_id=?", (sale["id"],))
        movements = rows(db, """SELECT m.*,p.name FROM movements m JOIN products p ON p.id=m.product_id
                                ORDER BY m.id DESC LIMIT 100""")
        return {"products": products, "sales": sales, "movements": movements}


def number(value, label, minimum=0):
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum or value > 100000000:
        raise ValueError(f"{label} must be a whole number of at least {minimum}.")
    return value


def label(value, name):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 120:
        raise ValueError(f"{name} is required (maximum 120 characters).")
    return value.strip()


def payment(value):
    if value not in ("Cash", "Card", "Other", "Unspecified"):
        raise ValueError("Choose a valid payment method.")
    return value


def sale_snapshot(db, sid):
    sale = db.execute("SELECT * FROM sales WHERE id=? AND voided=0", (sid,)).fetchone()
    if not sale:
        raise ValueError("Sale not found or already removed.")
    return {**dict(sale), "items": rows(db, "SELECT * FROM sale_items WHERE sale_id=?", (sid,))}


def record_event(db, sid, action, snapshot):
    db.execute("INSERT INTO sale_events(sale_id,action,created,snapshot) VALUES(?,?,?,?)",
               (sid, action, now(), json.dumps(snapshot)))


def mutate(path, data):
    with connect() as db:
        if path == "/api/product":
            db.execute("BEGIN IMMEDIATE")
            sku = label(data.get("sku"), "SKU").upper()
            name = label(data.get("name"), "Name")
            category = label(data.get("category"), "Category")
            price = number(data.get("price"), "Price")
            stock = number(data.get("stock"), "Stock")
            threshold = number(data.get("threshold"), "Threshold")
            if data.get("id"):
                pid = number(data["id"], "Product ID", 1)
                old = db.execute("SELECT stock FROM products WHERE id=? AND active=1", (pid,)).fetchone()
                if not old:
                    raise ValueError("Product not found.")
                if "expected_stock" in data and old["stock"] != data["expected_stock"]:
                    raise ValueError("Stock changed while editing. Close and reopen the product before saving.")
                db.execute("UPDATE products SET sku=?,name=?,category=?,price=?,stock=?,threshold=? WHERE id=?",
                           (sku, name, category, price, stock, threshold, pid))
                delta = stock - old["stock"]
            else:
                pid = db.execute("INSERT INTO products(sku,name,category,price,stock,threshold) VALUES(?,?,?,?,?,?)",
                                 (sku, name, category, price, stock, threshold)).lastrowid
                delta = stock
            if delta:
                db.execute("INSERT INTO movements(product_id,delta,reason,created) VALUES(?,?,?,?)",
                           (pid, delta, "Product update" if data.get("id") else "Opening stock", now()))
        elif path in ("/api/sale/edit", "/api/sale/remove"):
            db.execute("BEGIN IMMEDIATE")
            sid = number(data.get("id"), "Sale ID", 1)
            old = sale_snapshot(db, sid)
            previous = {i["product_id"]: i for i in old["items"]}
            if path == "/api/sale/remove":
                for pid, item in previous.items():
                    db.execute("UPDATE products SET stock=stock+? WHERE id=?", (item["quantity"], pid))
                    db.execute("INSERT INTO movements(product_id,delta,reason,created) VALUES(?,?,?,?)",
                               (pid, item["quantity"], f"Removed sale #{sid}", now()))
                db.execute("UPDATE sales SET voided=1 WHERE id=?", (sid,))
                record_event(db, sid, "Removed", old)
                return {"ok": True}
            items = data.get("items")
            if not isinstance(items, list) or not items:
                raise ValueError("Add at least one item.")
            quantities = {}
            for item in items:
                pid = number(item.get("id"), "Product ID", 1)
                qty = number(item.get("quantity"), "Quantity", 1)
                quantities[pid] = quantities.get(pid, 0) + qty
            selected = []
            for pid, qty in quantities.items():
                p = db.execute("SELECT * FROM products WHERE id=? AND active=1", (pid,)).fetchone()
                prior = previous.get(pid)
                available = (p["stock"] if p else 0) + (prior["quantity"] if prior else 0)
                if not p or qty > available:
                    raise ValueError("A product has insufficient stock for this edit.")
                price = prior["price"] if prior else p["price"]
                if any(i["id"] == pid and "expected_price" in i and i["expected_price"] != price for i in items):
                    raise ValueError("A product price changed. Review the updated invoice.")
                line = next(i for i in items if i["id"] == pid)
                unit_price = number(line.get("unit_price", price), "Unit price")
                selected.append((p, qty, unit_price))
            customer = label(data.get("customer") or "Walk-in customer", "Customer")
            method = payment(data.get("payment", old["payment"]))
            total = sum(qty * price for _, qty, price in selected)
            record_event(db, sid, "Edited", old)
            db.execute("UPDATE sales SET customer=?,payment=?,total=? WHERE id=?", (customer, method, total, sid))
            db.execute("DELETE FROM sale_items WHERE sale_id=?", (sid,))
            new_qty = {p["id"]: qty for p, qty, _ in selected}
            for pid in set(previous) | set(new_qty):
                delta = (previous[pid]["quantity"] if pid in previous else 0) - new_qty.get(pid, 0)
                if delta:
                    db.execute("UPDATE products SET stock=stock+? WHERE id=?", (delta, pid))
                    db.execute("INSERT INTO movements(product_id,delta,reason,created) VALUES(?,?,?,?)",
                               (pid, delta, f"Edited sale #{sid}", now()))
            for p, qty, price in selected:
                db.execute("INSERT INTO sale_items(sale_id,product_id,name,quantity,price) VALUES(?,?,?,?,?)",
                           (sid, p["id"], p["name"], qty, price))
            return {"sale_id": sid}
        elif path == "/api/sale":
            items = data.get("items")
            if not isinstance(items, list) or not items:
                raise ValueError("Add at least one item.")
            quantities = {}
            for item in items:
                pid = number(item.get("id"), "Product ID", 1)
                if "expected_price" in item:
                    number(item["expected_price"], "Expected price")
                quantities[pid] = quantities.get(pid, 0) + number(item.get("quantity"), "Quantity", 1)
            db.execute("BEGIN IMMEDIATE")
            selected = []
            for pid, qty in quantities.items():
                p = db.execute("SELECT * FROM products WHERE id=? AND active=1", (pid,)).fetchone()
                if not p or qty > p["stock"]:
                    raise ValueError("A product is unavailable or has insufficient stock.")
                if any(i["id"] == pid and "expected_price" in i and i["expected_price"] != p["price"] for i in items):
                    raise ValueError("A product price changed. Review the updated invoice before completing the sale.")
                selected.append((p, qty))
            total = sum(p["price"] * qty for p, qty in selected)
            customer = label(data.get("customer") or "Walk-in customer", "Customer")
            method = payment(data.get("payment", "Unspecified"))
            sid = db.execute("INSERT INTO sales(created,customer,total,payment) VALUES(?,?,?,?)", (now(), customer, total, method)).lastrowid
            for p, qty in selected:
                db.execute("UPDATE products SET stock=stock-? WHERE id=?", (qty, p["id"]))
                db.execute("INSERT INTO sale_items(sale_id,product_id,name,quantity,price) VALUES(?,?,?,?,?)",
                           (sid, p["id"], p["name"], qty, p["price"]))
                db.execute("INSERT INTO movements(product_id,delta,reason,created) VALUES(?,?,?,?)",
                           (p["id"], -qty, f"Sale #{sid}", now()))
            return {"sale_id": sid}
        else:
            raise ValueError("Unknown operation.")
    return {"ok": True}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        if sys.stderr is not None:
            super().log_message(format, *args)

    def send(self, status, body, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def json(self, status, obj):
        self.send(status, json.dumps(obj).encode(), "application/json; charset=utf-8")

    def do_GET(self):
        global LAST_ACTIVITY
        LAST_ACTIVITY = time.monotonic()
        path = urlparse(self.path).path
        if path == "/api/heartbeat":
            return self.json(200, {"ok": True})
        if path == "/api/state":
            return self.json(200, state())
        if path == "/api/export":
            stream = io.StringIO(newline="")
            writer = csv.writer(stream)
            writer.writerow(["Invoice", "Date", "Customer", "Total", "Payment"])
            for s in state()["sales"]:
                writer.writerow([s["id"], s["created"], s["customer"], f'{s["total"]/100:.2f}', s["payment"]])
            return self.send(200, stream.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8")
        files = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
                 "/local-store.js": ("local-store.js", "text/javascript"),
                 "/style.css": ("style.css", "text/css"), "/print.css": ("print.css", "text/css")}
        if path in files:
            name, mime = files[path]
            return self.send(200, (RESOURCE_ROOT / "static" / name).read_bytes(), mime + "; charset=utf-8")
        self.json(404, {"error": "Not found."})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 100000:
                raise ValueError("Request too large.")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("Invalid request.")
            self.json(200, mutate(urlparse(self.path).path, data))
        except (ValueError, TypeError, KeyError, AttributeError, sqlite3.IntegrityError) as exc:
            msg = "SKU already exists." if isinstance(exc, sqlite3.IntegrityError) else str(exc)
            self.json(400, {"error": msg})


if __name__ == "__main__":
    import argparse
    import threading
    import webbrowser
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0 if FROZEN else 8765)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--desktop", action="store_true", help="Open a standalone application window")
    parser.add_argument("--database", type=Path, default=DB)
    args = parser.parse_args()
    DB = args.database.resolve()
    DB.parent.mkdir(parents=True, exist_ok=True)
    initialize()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{server.server_port}"
    if sys.stdout is not None:
        print(f"Digital Inventory is running at {url}. Press Ctrl+C to stop.")
    if FROZEN:
        def stop_when_idle():
            while True:
                time.sleep(30)
                if time.monotonic() - LAST_ACTIVITY > 180:
                    server.shutdown()
                    return
        threading.Thread(target=stop_when_idle, daemon=True).start()
    if FROZEN or args.desktop or args.open:
        threading.Timer(0.7, lambda: open_desktop(url) if FROZEN or args.desktop else webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
