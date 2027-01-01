import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.previous = app.DB
        app.DB = Path(self.temp.name) / "test.sqlite3"
        app.initialize()
        app.mutate("/api/product", {"sku": "A1", "name": "Coffee", "category": "Drinks",
                                   "price": 1250, "stock": 10, "threshold": 3})

    def tearDown(self):
        app.DB = self.previous
        self.temp.cleanup()

    def test_sale_updates_stock_and_total(self):
        result = app.mutate("/api/sale", {"customer": "Test", "items": [
            {"id": 1, "quantity": 2}, {"id": 1, "quantity": 1}]})
        state = app.state()
        self.assertEqual(result["sale_id"], 1)
        self.assertEqual(state["products"][0]["stock"], 7)
        self.assertEqual(state["sales"][0]["total"], 3750)
        self.assertEqual(state["sales"][0]["items"][0]["quantity"], 3)
        self.assertEqual(state["movements"][0]["delta"], -3)

    def test_insufficient_stock_rolls_back(self):
        with self.assertRaises(ValueError):
            app.mutate("/api/sale", {"items": [{"id": 1, "quantity": 11}]})
        state = app.state()
        self.assertEqual(state["products"][0]["stock"], 10)
        self.assertEqual(state["sales"], [])

    def test_duplicate_sku_and_negative_values(self):
        product = {"sku": "A1", "name": "Other", "category": "Drinks",
                   "price": 100, "stock": 1, "threshold": 0}
        with self.assertRaises(app.sqlite3.IntegrityError):
            app.mutate("/api/product", product)
        with self.assertRaises(ValueError):
            app.mutate("/api/product", {**product, "sku": "B", "stock": -1})

    def test_edit_records_stock_change(self):
        app.mutate("/api/product", {"id": 1, "sku": "A1", "name": "Coffee",
                   "category": "Drinks", "price": 1300, "stock": 15, "threshold": 4})
        state = app.state()
        self.assertEqual(state["products"][0]["price"], 1300)
        self.assertEqual(state["movements"][0]["delta"], 5)

    def test_initialization_is_repeatable(self):
        app.initialize()
        self.assertEqual(len(app.state()["products"]), 1)
        self.assertEqual(app.state()["sales"], [])

    def test_stale_edit_preserves_current_stock(self):
        app.mutate("/api/sale", {"items": [{"id": 1, "quantity": 2}]})
        with self.assertRaisesRegex(ValueError, "Stock changed"):
            app.mutate("/api/product", {"id": 1, "sku": "A1", "name": "Coffee",
                "category": "Drinks", "price": 1250, "stock": 10, "threshold": 3, "expected_stock": 10})
        self.assertEqual(app.state()["products"][0]["stock"], 8)

    def test_changed_price_requires_invoice_review(self):
        with self.assertRaisesRegex(ValueError, "price changed"):
            app.mutate("/api/sale", {"items": [{"id": 1, "quantity": 1, "expected_price": 100}]})
        self.assertEqual(app.state()["sales"], [])
        self.assertEqual(app.state()["products"][0]["stock"], 10)

    def test_edit_and_remove_sale_restore_stock(self):
        sid = app.mutate("/api/sale", {"customer": "A", "payment": "Cash",
            "items": [{"id": 1, "quantity": 3}]})["sale_id"]
        app.mutate("/api/sale/edit", {"id": sid, "customer": "B", "payment": "Card",
            "items": [{"id": 1, "quantity": 5, "expected_price": 1250, "unit_price": 1100}]})
        state = app.state()
        self.assertEqual(state["products"][0]["stock"], 5)
        self.assertEqual(state["sales"][0]["total"], 5500)
        self.assertEqual(state["sales"][0]["payment"], "Card")
        app.mutate("/api/sale/remove", {"id": sid})
        self.assertEqual(app.state()["products"][0]["stock"], 10)
        self.assertEqual(app.state()["sales"], [])
        with self.assertRaises(ValueError):
            app.mutate("/api/sale/remove", {"id": sid})
        next_id = app.mutate("/api/sale", {"items": [{"id": 1, "quantity": 1}]})["sale_id"]
        self.assertGreater(next_id, sid)

    def test_invalid_edit_rolls_back(self):
        sid = app.mutate("/api/sale", {"items": [{"id": 1, "quantity": 2}]})["sale_id"]
        with self.assertRaises(ValueError):
            app.mutate("/api/sale/edit", {"id": sid, "items": [{"id": 1, "quantity": 11}]})
        self.assertEqual(app.state()["products"][0]["stock"], 8)
        self.assertEqual(app.state()["sales"][0]["total"], 2500)

    def test_new_database_is_empty(self):
        self.assertEqual(app.state()["sales"], [])
        with app.connect() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM sales").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
