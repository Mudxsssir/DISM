# Review and test results

## Current release

- New workspaces start with zero products and sales. Sample records exist only in the test fixtures.
- Sales history supports editing customer details, payment method, products, quantities and unit prices.
- Removing a sale restores stock and excludes the invoice from reports and exports. SQLite retains the invoice and an audit snapshot.
- Checkout includes product search, editable quantities and payment recording.
- Existing database files are preserved. The launcher uses a new stockroom.sqlite3 file by default.

## Results

| Suite | Result |
| --- | --- |
| Python database and HTTP tests | 11 passed |
| JavaScript logic tests | 8 passed |
| Headless Edge, 1440px layout | 26 checks passed |
| Headless Edge, 390px layout | 26 checks passed |

The browser checks include sale editing, price changes, removal and stock restoration. They use an isolated in-memory workspace. Python tests exercise SQLite and HTTP independently.

## Scope

The print action is intercepted during browser testing. Physical printing and OS print dialogs remain unverified. Payment methods are recorded for reporting. The application does not process payments or calculate tax.

## Reproduce

From the project folder run

    py -3 -m unittest discover -s tests -v
    node --test tests/frontend.test.cjs
    py -3 tests/run_browser.py

The browser runner detects Edge or Chrome on common Windows installations. Use --browser to specify an executable.
