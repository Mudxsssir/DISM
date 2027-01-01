# Digital Inventory and Sales Management System

Stockroom is a local desktop-friendly web application for inventory, checkout, invoices and sales reporting. A new workspace starts with **zero products and zero sales**.

## Windows desktop application

The standalone `StockroomDesktop.exe` build includes Python and the application files. It opens a native desktop window using the Microsoft Edge WebView2 Runtime. Closing the window stops the local server. Windows needs the WebView2 Runtime installed.

The executable stores its database in `%LOCALAPPDATA%\Stockroom\stockroom.sqlite3`. Back up this file when the application is closed. The Windows build is unsigned.

The application uses a custom inventory and sales icon. A Windows shortcut can be named **Stockroom** and pointed at the executable to keep the extension out of the Desktop name. The icon is stored in `assets/stockroom.ico` and embedded during the build.

The vector artwork and icon generation script are in `assets/stockroom.svg` and `assets/CreateIcon.ps1`.

To build the executable on 64-bit Windows with Python 3.10 or newer, run `Build Desktop.ps1` from PowerShell. It installs the pinned desktop dependencies in a local build environment and writes `dist/StockroomDesktop.exe`. An internet connection is needed for the initial dependency download.

## Start on Windows

Install Python 3.10 or newer, then double-click **Start Stockroom.cmd**. The application opens in an Edge or Chrome app window when available, with a browser fallback. Keep the console open while using the application. Press Ctrl+C in the console to stop it.

You can also run

    py -3 app.py --desktop

On macOS or Linux use `python3 app.py --open`. The default address is http://127.0.0.1:8765. Use `--port 8766` to choose another port.

## Sales workflow

1. Add products in Inventory with a SKU, selling price, stock quantity and low-stock threshold.
2. Open New sale, search by name or SKU, add quantities and select a payment method.
3. Complete the sale to deduct stock and open the printable invoice.
4. In Sales history, search or filter by payment method. View, edit or remove an invoice from its row.

Editing a sale allows changes to the customer, payment method, items, quantities and unit prices. Stock adjusts to match the edit. Removing a sale asks for confirmation, restores its stock and excludes the invoice from reports and CSV exports. The SQLite database retains the removed invoice and an audit snapshot. Payment methods are recorded for reporting only. The app does not process payments or calculate tax.

## Other features

- Dashboard with daily revenue, recent invoices and low-stock alerts.
- Reports for 7, 30 and 90 days with revenue, invoice count, average order and product rankings.
- CSV export includes invoice date, customer, total and payment method.
- Responsive layouts and printable receipts.

## Data and backups

The desktop launcher creates `stockroom.sqlite3` beside the application on first launch. It contains no sample records. Subsequent launches retain your records. Prices are stored in cents and displayed in USD. To back up, stop the application and copy the SQLite file to a separate location.

The earlier `inventory.sqlite3` file, if present, is left untouched. To open it explicitly, run `py -3 app.py --desktop --database inventory.sqlite3`. The database schema is updated automatically.

Opening `static/index.html` directly uses a separate browser-storage workspace. Its new storage key starts empty and leaves the previous key untouched. Browser storage may be cleared by the browser, so use the desktop launcher for business records.

## Tests

The tests use temporary databases and test-only fixtures. They never seed the application workspace.

    py -3 -m unittest discover -s tests -v
    node --test tests/frontend.test.cjs
    py -3 tests/run_browser.py

Node.js 18 or newer is needed for the JavaScript tests. The browser runner requires Edge or Chrome and detects common Windows installations. Supply `--browser` with an executable path if needed. See TEST_REPORT.md for coverage and limitations.

## Project structure

    app.py                     HTTP server and SQLite operations
    static/index.html          Application shell
    static/style.css           Responsive styles
    static/print.css           Receipt print styles
    static/app.js              Interface and reporting
    static/local-store.js      Browser-only storage adapter
    tests/                     Automated tests and isolated fixtures
    Start Stockroom.cmd        Windows launcher

Database files, generated caches and test work folders are excluded from Git.
