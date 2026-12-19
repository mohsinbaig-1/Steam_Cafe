# Steam Cafe Selenium Tests

These JavaScript Selenium WebDriver tests run independently of the project's Vitest and Playwright suites. They use Chrome through Selenium Manager, which resolves the matching ChromeDriver automatically.

## Requirements and setup

- Node.js and npm installed for this project.
- Google Chrome installed.
- Install project dependencies, including Selenium:

  ```powershell
  npm install
  ```

- Selenium Manager downloads or selects a compatible ChromeDriver on the first run. Network access may be required if a matching driver is not already available.

## Start the application and run the tests

In the project root, start the Next.js application:

```powershell
npm run dev
```

In another terminal, run Selenium:

```powershell
npm run test:selenium
```

The runner defaults to `http://localhost:3000` and headless Chrome. Configure the target URL, timeout, or visible Chrome with:

```powershell
$env:SELENIUM_BASE_URL = "http://localhost:3000"
$env:SELENIUM_TIMEOUT = "15000"
$env:SELENIUM_HEADLESS = "false"
npm run test:selenium
```

Each test creates and closes its own Chrome session. A failed test captures a screenshot under `tests/selenium/screenshots/`. The command exits with a non-zero status if any test fails.

## Test cases and expected results

| ID | Test | Expected result |
| --- | --- | --- |
| TC-01 | Homepage Loading | The actual homepage title and hero heading are visible. |
| TC-02 | Menu Page | `/menu` displays at least one actual product card. |
| TC-03 | Invalid Login (Negative Test) | Submitting a syntactically valid but nonexistent email and incorrect password displays the application's invalid-credentials or login-rate-limit error. This case exercises the auth API and needs its configured Redis and MongoDB services. |
| TC-04 | Registration Validation | Submitting the empty registration form displays the application's client-side validation alert; no account is created. |
| TC-05 | Cart Functionality | An available menu product can be added, and its name, quantity, and navigation cart count are reflected on `/cart`. |
| TC-06 | Checkout Page (No Order Submitted) | Checkout is reached through menu → cart → checkout and displays delivery, promo, summary, and order controls. The test does not submit an order or payment. |

The menu can display its cached product list when its live product API or database is unavailable. Authentication is different: valid-shaped invalid credentials reach the server-side auth route, which relies on Redis rate limiting and MongoDB, so missing services are reported as a failing test rather than treated as a successful invalid-login check.

## Execution results

Update this table with the output from `npm run test:selenium` for each environment. A test is only marked passed when the Selenium assertion actually completes.

| ID | Test | Result | Notes |
| --- | --- | --- | --- |
| TC-01 | Homepage Loading | Pending execution | |
| TC-02 | Menu Page | Pending execution | |
| TC-03 | Invalid Login (Negative Test) | Pending execution | Requires reachable auth dependencies. |
| TC-04 | Registration Validation | Pending execution | |
| TC-05 | Cart Functionality | Pending execution | |
| TC-06 | Checkout Page (No Order Submitted) | Pending execution | No order/payment is submitted. |

