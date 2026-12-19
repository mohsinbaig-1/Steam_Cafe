const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Builder, By, until } = require("selenium-webdriver");
const chrome = require("selenium-webdriver/chrome");

const BASE_URL = (process.env.SELENIUM_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const TIMEOUT = Number.parseInt(process.env.SELENIUM_TIMEOUT || "15000", 10);
const SCREENSHOT_DIR = path.join(__dirname, "screenshots");

async function createDriver() {
  const options = new chrome.Options().addArguments("--window-size=1440,1000");
  if (process.env.SELENIUM_HEADLESS !== "false") {
    options.addArguments("--headless=new");
  }

  return new Builder().forBrowser("chrome").setChromeOptions(options).build();
}

async function visible(driver, locator) {
  const element = await driver.wait(until.elementLocated(locator), TIMEOUT);
  await driver.wait(until.elementIsVisible(element), TIMEOUT);
  return element;
}

async function openMenuWithEmptyCart(driver) {
  await driver.get(`${BASE_URL}/menu`);
  await driver.executeScript("window.localStorage.removeItem(arguments[0])", "steamCafeCart");
  await driver.navigate().refresh();
  await visible(driver, By.css(".menu-product-card"));
}

async function addFirstAvailableProduct(driver) {
  await openMenuWithEmptyCart(driver);
  const cards = await driver.findElements(By.css(".menu-product-card"));
  let selectedProduct;

  for (const card of cards) {
    const button = await card.findElement(By.css(".menu-add-button"));
    if (await button.isEnabled()) {
      selectedProduct = {
        name: await card.findElement(By.css("h3")).getText(),
        button
      };
      break;
    }
  }

  assert.ok(selectedProduct, "Expected at least one menu product to be available");
  await selectedProduct.button.click();
  await driver.wait(
    async () => (await driver.findElement(By.id("cart-count")).getText()).trim() === "1",
    TIMEOUT
  );
  return selectedProduct.name;
}

async function openCheckoutThroughCart(driver) {
  await addFirstAvailableProduct(driver);
  await driver.findElement(By.css(".cart-button")).click();
  await driver.wait(until.urlContains("/cart"), TIMEOUT);
  await (await visible(driver, By.css(".checkout-btn"))).click();
  await driver.wait(until.urlContains("/checkout"), TIMEOUT);
}

const testCases = [
  {
    name: "TC-01 Homepage Loading",
    run: async (driver) => {
      await driver.get(BASE_URL);
      assert.match(await driver.getTitle(), /Steam Cafe \| Fresh Food\. Big Flavour\./);
      const heading = await visible(driver, By.css("main h1"));
      const text = await heading.getText();
      assert.match(text, /Fresh Food\./);
      assert.match(text, /Big Flavour\./);
    }
  },
  {
    name: "TC-02 Menu Page",
    run: async (driver) => {
      await driver.get(`${BASE_URL}/menu`);
      await visible(driver, By.css(".menu-header h2"));
      const cards = await driver.wait(async () => {
        const found = await driver.findElements(By.css(".menu-product-card"));
        return found.length > 0 ? found : false;
      }, TIMEOUT);
      assert.ok(cards.length > 0, "Expected menu products to be displayed");
    }
  },
  {
    name: "TC-03 Invalid Login (Negative Test)",
    run: async (driver) => {
      await driver.get(`${BASE_URL}/login`);
      await (await visible(driver, By.id("login-email"))).sendKeys(
        `selenium-invalid-${Date.now()}@example.com`
      );
      await driver.findElement(By.id("login-password")).sendKeys("incorrect-password");
      await driver.findElement(By.css(".auth-submit")).click();

      const message = await visible(driver, By.css('[role="alert"]'));
      assert.match(
        await message.getText(),
        /Invalid email or password|Too many login attempts/i,
        "Expected the authentication service to reject the invalid credentials"
      );
    }
  },
  {
    name: "TC-04 Registration Validation",
    run: async (driver) => {
      await driver.get(`${BASE_URL}/register`);
      await (await visible(driver, By.css(".auth-submit"))).click();
      const message = await visible(driver, By.css('[role="alert"]'));
      assert.match(await message.getText(), /Please correct the highlighted fields/i);
    }
  },
  {
    name: "TC-05 Cart Functionality",
    run: async (driver) => {
      const productName = await addFirstAvailableProduct(driver);
      await driver.get(`${BASE_URL}/cart`);

      const cartItem = await visible(driver, By.css(".cart-item"));
      assert.match(await cartItem.getText(), new RegExp(productName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.equal(
        (await cartItem.findElement(By.css(".quantity-value")).getText()).trim(),
        "1",
        "Expected one item in the cart"
      );
      assert.equal(
        (await driver.findElement(By.id("cart-count")).getText()).trim(),
        "1",
        "Expected the navigation cart count to update"
      );
    }
  },
  {
    name: "TC-06 Checkout Page (No Order Submitted)",
    run: async (driver) => {
      await openCheckoutThroughCart(driver);
      await visible(driver, By.css(".checkout-hero h1"));
      assert.equal((await driver.findElement(By.css(".checkout-hero h1")).getText()).trim(), "Checkout");
      await visible(driver, By.id("name"));
      await visible(driver, By.id("address"));
      await visible(driver, By.id("promo-code-input"));
      await visible(driver, By.css(".checkout-summary h2"));
      await visible(driver, By.css(".place-order-btn"));
      assert.equal(
        (await driver.findElement(By.css(".place-order-btn")).getText()).includes("Place Order"),
        true
      );
    }
  }
];

async function runTest(testCase) {
  let driver;
  let failure;

  try {
    driver = await createDriver();
    await testCase.run(driver);
  } catch (error) {
    failure = error;
    if (driver) {
      try {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
        const filename = `${testCase.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}.png`;
        const screenshotPath = path.join(SCREENSHOT_DIR, filename);
        fs.writeFileSync(screenshotPath, await driver.takeScreenshot(), "base64");
        failure.message += `\nScreenshot: ${screenshotPath}`;
      } catch (screenshotError) {
        failure.message += `\nScreenshot capture failed: ${screenshotError.message}`;
      }
    }
  } finally {
    if (driver) {
      try {
        await driver.quit();
      } catch (quitError) {
        failure = failure || quitError;
      }
    }
  }

  if (failure) {
    console.error(`FAIL ${testCase.name}\n${failure.stack || failure.message}`);
    return false;
  }

  console.log(`PASS ${testCase.name}`);
  return true;
}

async function main() {
  console.log(`Running ${testCases.length} Selenium tests against ${BASE_URL}`);
  let passed = 0;

  for (const testCase of testCases) {
    if (await runTest(testCase)) passed += 1;
  }

  const failed = testCases.length - passed;
  console.log(`\nSelenium results: ${passed} passed, ${failed} failed, ${testCases.length} total`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("Selenium test runner failed:", error);
  process.exitCode = 1;
});
