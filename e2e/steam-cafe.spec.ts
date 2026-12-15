import { expect, test } from "@playwright/test";

test.describe("Steam Cafe E2E Flows", () => {
  test("admin login prompt does not expose default credentials", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Admin Access Required" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("admin123");
  });

  test("adding Steam Family Deal applies Rs. 1,499 bundle pricing on checkout", async ({ page }) => {
    await page.goto("/deals");
    await expect(page.getByText("Steam Family Deal")).toBeVisible();

    const addDealButton = page.getByRole("button", { name: /Add Deal to Cart/i }).first();
    await addDealButton.click();

    await page.goto("/checkout");
    await expect(page.getByText(/Bundle Deal/i)).toBeVisible();
    await expect(page.getByText("-Rs. 538")).toBeVisible();
    // 1,499 bundle + 100 default delivery = 1,599
    await expect(page.locator(".summary-total")).toContainText("Rs. 1,599");
  });

  test("menu filters items by category and search", async ({ page }) => {
    await page.goto("/menu");
    await page.getByPlaceholder("Search your favourite food...").fill("Zinger");
    await expect(page.getByText("Steam Zinger Burger")).toBeVisible();
  });
});
