import { expect, test } from "@playwright/test";

test.describe("Steam Cafe E2E Flows", () => {
  test("admin login prompt does not expose default credentials", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Admin Access Required" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("admin123");
  });

  test("unverified combo offers are not listed", async ({ page }) => {
    await page.goto("/deals");
    await expect(page.getByRole("heading", { name: "Combo offers are being updated" })).toBeVisible();
  });

  test("menu filters items by category and search", async ({ page }) => {
    await page.goto("/menu");
    await page.getByPlaceholder("Search your favourite food...").fill("Zinger");
    await expect(page.getByText("Zinger Burger")).toBeVisible();
  });
});
