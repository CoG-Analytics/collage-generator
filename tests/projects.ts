import { expect, type Page } from "@playwright/test";

export async function openSample(page: Page) {
  await page.getByRole("button", {name: "Projects", exact: true}).click();
  await page.getByRole("button", {name: "Open sample project"}).click();
  await expect(page.locator(".paper img")).toHaveCount(3);
}

export async function startBlank(page: Page) {
  await page.getByRole("button", {name: "Projects", exact: true}).click();
  await page.getByRole("button", {name: "New project", exact: true}).click();
  await expect(page.locator(".paper .placeholder")).toHaveCount(3);
}

export async function fullPrint(page: Page) {
  await page.getByRole("button", {name: "View all", exact: true}).click();
  await page.getByRole("button", {name: "Full print", exact: true}).click();
}
