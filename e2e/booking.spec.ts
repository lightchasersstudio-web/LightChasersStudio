import { expect, test, type Page } from "@playwright/test";

/** Picks the first day with free times (this month or next) and its first time. */
async function pickFirstFreeTime(page: Page) {
  const days = page.getByRole("group", { name: /^Dates in / });
  await expect(days).toHaveAttribute("aria-busy", "false");
  for (let i = 0; i < 3; i++) {
    const free = days.locator("button[data-date]:not([disabled])");
    if ((await free.count()) > 0) {
      await free.first().click();
      await page.getByRole("group", { name: "Start times" }).getByRole("button").first().click();
      return;
    }
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(days).toHaveAttribute("aria-busy", "false");
  }
  throw new Error("no free times in the next three months (check opening hours)");
}

test("Book now on a package opens the wizard with it chosen and walks to payment", async ({
  page,
}) => {
  // Count booking submits (the server action carries the client's details).
  let submits = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && (r.postData() ?? "").includes('"fullName"')) submits++;
  });
  await page.goto("/services");
  const card = page.getByRole("article").first();
  const name = (await card.getByRole("heading").textContent())!.trim();
  await card.getByRole("link", { name: `Book now: ${name}` }).click();
  await expect(page).toHaveURL(/\/book\?service=/);

  // Step 1: details (validation first)
  await expect(page.getByRole("heading", { name: "Your details" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await page.getByLabel("Full name").fill("E2E Client Wizard");
  await page.getByLabel("Email").fill("e2e-wizard@example.com");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: the package from the card is already chosen
  await expect(page.getByRole("heading", { name: "Package" })).toBeFocused();
  await expect(page.getByRole("radio", { name: new RegExp(name) })).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: month calendar + times
  await expect(page.getByRole("heading", { name: "Date & time" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Pick a date and time.")).toBeVisible();
  await pickFirstFreeTime(page);
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: shoot details
  await page.getByLabel("Number of people").fill("3");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 5: review shows the database price; submitting never charges without keys
  await expect(page.getByRole("heading", { name: "Review & pay" })).toBeVisible();
  // Reaching Review must not submit anything (regression: Continue turned into the submit button mid-click).
  await page.waitForTimeout(1000);
  expect(submits, "booking submitted before Pay was clicked").toBe(0);
  await expect(page.getByRole("button", { name: /Pay .* deposit|Request booking/ })).toBeEnabled();
  await expect(page.getByText("Package price", { exact: true })).toBeVisible();
  await expect(page.getByText(name).first()).toBeVisible();
  // Sign and agree to the package contract and the studio policy, when shown.
  await agreeToTerms(page, "E2E Client Wizard");
  const submit = page.getByRole("button", { name: /Pay .* deposit|Request booking/ });
  await submit.click();
  // Without a PayMongo key the server refuses before holding a slot.
  await expect(
    page.getByText(/Online payment isn't available yet|Too many attempts/),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/book/);
});

test("booking lookup never reveals whether a reference exists", async ({ page }) => {
  await page.goto("/booking?ref=BK-2026-ABCDEF");
  await expect(page.getByLabel("Booking reference")).toHaveValue("BK-2026-ABCDEF");
  await page.getByLabel("Email you booked with").fill("nobody@example.com");
  await page.getByRole("button", { name: "Find my booking" }).click();
  await expect(
    page.getByText(/couldn't find a booking with that reference and email|Too many attempts/),
  ).toBeVisible();
});

test("Book now on a different package replaces the earlier choice", async ({ page }) => {
  await page.goto("/services");
  const cards = page.getByRole("article");
  const first = (await cards.nth(0).getByRole("heading").textContent())!.trim();
  const second = (await cards.nth(1).getByRole("heading").textContent())!.trim();

  await cards
    .nth(0)
    .getByRole("link", { name: `Book now: ${first}` })
    .click();
  await expect(page).toHaveURL(/\/book\?service=/);
  // Leave without booking (browser back), then pick another package.
  await page.goBack();
  await expect(page).toHaveURL(/\/services$/);
  await page
    .getByRole("article")
    .nth(1)
    .getByRole("link", { name: `Book now: ${second}` })
    .click();
  await expect(page).toHaveURL(/\/book\?service=/);

  await page.getByLabel("Full name").fill("E2E Client Switch");
  await page.getByLabel("Email").fill("e2e-switch@example.com");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("radio", { name: new RegExp(second) })).toBeChecked();
  await expect(page.getByRole("radio", { name: new RegExp(first) })).not.toBeChecked();
});

test("the browser Back button steps back through the wizard before leaving it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Book now" }).first().click();
  await expect(page).toHaveURL(/\/book/);
  await page.getByLabel("Full name").fill("E2E Client Back");
  await page.getByLabel("Email").fill("e2e-back@example.com");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Package" })).toBeVisible();
  await page.getByRole("radiogroup").locator("label").first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Date & time" })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/book/);
  await expect(page.getByRole("heading", { name: "Package" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Your details" })).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("E2E Client Back"); // nothing lost
  await page.goBack();
  await expect(page).not.toHaveURL(/\/book/); // only now does Back leave the wizard
});

test("studio packages must agree to the studio policy, shown below the contract", async ({
  page,
}) => {
  // Count booking submits: nothing may be sent while the policy isn't ticked.
  let submits = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && (r.postData() ?? "").includes('"fullName"')) submits++;
  });
  await page.goto("/book?service=family-portrait-session");
  await page.getByLabel("Full name").fill("E2E Client Policy");
  await page.getByLabel("Email").fill("e2e-policy@example.com");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Package" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await pickFirstFreeTime(page);
  await page.getByRole("button", { name: "Continue" }).click();

  // Shoot details: the questions the studio must know ahead (policy 3.8, 3.9, 7.4).
  await expect(page.getByRole("checkbox", { name: /nude or sensitive shoot/ })).toBeVisible();
  await page.getByRole("checkbox", { name: /pets or messy materials/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();

  // Review & pay: a short summary first, then the full texts (folded; open them),
  // and the policy comes after the package contract.
  await expect(page.getByText(/We hold this time for/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "The short version" })).toBeVisible();
  for (const more of await page.getByText(/^Read the full (contract|policy)/).all()) {
    await more.click();
  }
  const policy = page.getByRole("document", { name: "Studio Policy Manual & Client Agreement" });
  await expect(policy).toContainText("1.2 Down Payment");
  const contract = page.getByRole("document", { name: /contract$/ });
  if (await contract.isVisible()) {
    const [contractBox, policyBox] = [await contract.boundingBox(), await policy.boundingBox()];
    expect(policyBox!.y).toBeGreaterThan(contractBox!.y);
    await page.getByLabel("Sign by typing your full name").fill("E2E Client Policy");
    await page.getByRole("checkbox", { name: /contract above/ }).check();
  }

  // Not ticked: booking is refused in the browser, nothing is sent.
  await page.getByRole("button", { name: /Pay .* deposit|Request booking/ }).click();
  await expect(
    page.getByText("Please read the studio policy and tick to agree before booking."),
  ).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Studio Policy Manual/ })).toBeFocused();
  expect(submits).toBe(0);
});

/** Review & pay: sign + tick the package contract and tick the studio policy, when the package has them. */
async function agreeToTerms(page: Page, fullName: string) {
  // The step slides in: wait for its content before looking for the terms.
  await expect(page.getByText(/We hold (this time|your seats?) for/)).toBeVisible();
  const signature = page.getByLabel("Sign by typing your full name");
  if (await signature.isVisible()) {
    await signature.fill(fullName);
    await page.getByRole("checkbox", { name: /contract above/ }).check();
  }
  const policy = page.getByRole("checkbox", { name: /Studio Policy Manual/ });
  if (await policy.isVisible()) await policy.check();
}
