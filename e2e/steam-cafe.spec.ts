import { expect, test } from "@playwright/test";

test.describe("Steam Cafe End-to-End Flows", () => {
  test("admin login prompt does not expose default credentials", async ({ page }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Admin Access Required" })).toBeVisible({
      timeout: 30000
    });
    await expect(page.locator("body")).not.toContainText("admin123");
  });

  test("unverified combo offers are not listed on deals page", async ({ page }) => {
    await page.goto("/deals", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Combo offers are being updated" })).toBeVisible({
      timeout: 30000
    });
    await expect(page.getByText("STEAM10")).toBeVisible();
  });

  test("menu filters items, adds to cart, and verifies Rs. 800+ free delivery on cart & checkout", async ({
    page
  }) => {
    await page.goto("/menu", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Search your favourite food...").fill("Tower Burger");
    await expect(page.getByText("Tower Burger")).toBeVisible({ timeout: 30000 });

    await page.getByRole("button", { name: /Add/i }).first().click();

    await page.goto("/cart", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Tower Burger")).toBeVisible({ timeout: 30000 });
    // 560 < 800 so Rs. 100 delivery fee + nudge appears
    await expect(page.getByText(/Add Rs\. 240 more for Free Home Delivery/i)).toBeVisible();
    await expect(page.locator(".summary-total")).toContainText("Rs. 660");

    // Increase quantity to 2 (Rs. 1,120 >= Rs. 800 -> Free Home Delivery!)
    await page.getByRole("button", { name: /Increase Tower Burger/i }).click();
    await expect(page.locator(".summary-total")).toContainText("Rs. 1,120");
    await expect(page.getByText(/Free Rs\. 800\+/i)).toBeVisible();

    await page.getByRole("link", { name: /Proceed to Checkout/i }).click();
    await expect(page).toHaveURL(/\/checkout/);
    await expect(page.locator(".summary-total")).toContainText("Rs. 1,120", { timeout: 30000 });

    // Toggle Card Payment fields
    await page.getByText("Card payment (Instant Verification)").click();
    await expect(page.getByLabel("Card Number")).toBeVisible();
  });

  test("footer displays verified Steam Cafe contact details and hours", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("footer")).toContainText("0308-6993111", { timeout: 30000 });
    await expect(page.locator("footer")).toContainText("Adda Kameer Sharif");
    await expect(page.locator("footer")).toContainText("Orders Rs. 800+");
  });
});
