import json
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.old_db = app.DB
        app.DB = Path(cls.temp.name) / "http.sqlite3"
        app.initialize()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        app.DB = cls.old_db
        cls.temp.cleanup()

    def get(self, path):
        with urlopen(self.base + path, timeout=5) as response:
            return response.read()

    def post(self, path, data):
        req = Request(self.base + path, json.dumps(data).encode(),
                      {"Content-Type": "application/json"}, method="POST")
        with urlopen(req, timeout=5) as response:
            return json.load(response)

    def test_complete_workspace(self):
        for path in ("/", "/style.css", "/print.css", "/app.js", "/local-store.js"):
            self.assertTrue(self.get(path))
        self.post("/api/product", {"sku": "HTTP-1", "name": "Notebook",
                  "category": "Stationery", "price": 350, "stock": 5, "threshold": 2})
        sale = self.post("/api/sale", {"customer": "Test", "items": [{"id": 1, "quantity": 3}]})
        state = json.loads(self.get("/api/state"))
        self.assertEqual(sale["sale_id"], 1)
        self.assertEqual(state["products"][0]["stock"], 2)
        self.assertEqual(state["sales"][0]["total"], 1050)
        self.assertIn("10.50", self.get("/api/export").decode("utf-8-sig"))
        with self.assertRaises(HTTPError) as error:
            self.post("/api/sale", {"items": [{"id": 1, "quantity": 3}]})
        self.assertEqual(error.exception.code, 400)
        error.exception.close()
        self.assertEqual(len(json.loads(self.get("/api/state"))["sales"]), 1)
