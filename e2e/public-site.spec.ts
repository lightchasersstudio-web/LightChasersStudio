import { expect, test } from "@playwright/test";

test("home leads to services and a service detail page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Book now" }).first()).toBeVisible();

  await page.goto("/services");
  const firstCard = page.getByRole("article").first();
  const name = (await firstCard.getByRole("heading").textContent())!.trim();
  await firstCard.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Package price")).toBeVisible();
});

test("hero photo stack shuffles on tap, swipe and the button", async ({
  page,
  context,
}, testInfo) => {
  await page.goto("/");
  const top = page.locator('[data-depth="0"]');
  const topHtml = () => top.innerHTML();

  // A new top photo zooms in (animate-in, 0.7 s). Wait for that to finish before
  // the next gesture, or the swipe starts on a card that is still scaling and is
  // read as a tap (it failed every time without this, though swiping works by hand).
  // (Polled: the cards re-render, which cancels animations mid-way.)
  const settled = () =>
    expect
      .poll(() =>
        top.evaluate((el) =>
          el.getAnimations({ subtree: true }).every((a) => a.playState !== "running"),
        ),
      )
      .toBe(true);

  const first = await topHtml();
  await top.click();
  await expect.poll(topHtml).not.toBe(first);
  await settled();

  // Swipe left: real touch events on the phone project, a mouse drag on desktop.
  // One move per frame, like a real finger (Motion reads the gesture per frame).
  const second = await topHtml();
  const box = (await top.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const cdp = testInfo.project.name === "mobile" ? await context.newCDPSession(page) : null;
  const touch = (type: string, points: { x: number; y: number }[]) =>
    cdp!.send("Input.dispatchTouchEvent", { type, touchPoints: points } as never);
  if (cdp) await touch("touchStart", [{ x, y }]);
  else {
    await page.mouse.move(x, y);
    await page.mouse.down();
  }
  for (let dx = 25; dx <= 250; dx += 25) {
    if (cdp) await touch("touchMove", [{ x: x - dx, y }]);
    else await page.mouse.move(x - dx, y);
    await page.waitForTimeout(16);
  }
  if (cdp) await touch("touchEnd", []);
  else await page.mouse.up();
  await expect.poll(topHtml).not.toBe(second);
  await settled();

  const third = await topHtml();
  await page.getByRole("button", { name: /next photo/ }).click();
  await expect.poll(topHtml).not.toBe(third);
});

test("unknown service shows the 404 page", async ({ page }) => {
  // Streamed (PPR) routes can't change the status after the shell is sent, so Next
  // marks the soft 404 noindex instead. Unmatched URLs still get a real 404.
  await page.goto("/services/does-not-exist");
  await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  expect((await page.goto("/no-such-page"))?.status()).toBe(404);
});

test("contact page lists opening hours and links to Facebook", async ({ page }) => {
  await page.goto("/contact");
  // Days with the same hours fold into one line (groupHours): "Monday – Friday",
  // or "Every day" when the whole week matches. Either way the whole week is covered.
  const hours = page.getByRole("region", { name: "Studio hours" });
  await expect(hours).toBeVisible();
  const text = await hours.innerText();
  if (!text.includes("Every day")) {
    for (const day of ["Monday", "Sunday"]) expect(text).toContain(day);
  }
  const visit = page.getByRole("link", { name: /Visit our page/ });
  test.skip((await visit.count()) === 0, "no Facebook page in Settings");
  await expect(visit).toHaveAttribute("href", /facebook\.com\//);
  await expect(visit).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: /^Message us on Messenger/ })).toHaveAttribute(
    "href",
    /^https:\/\/m\.me\//,
  );
  await expect(page.getByRole("link", { name: "Book now" }).last()).toHaveAttribute(
    "href",
    "/book",
  );
});

test("portfolio lightbox opens, navigates with the keyboard and closes", async ({ page }) => {
  await page.goto("/portfolio");
  const photos = page.getByRole("button", { name: /^Open photo:/ });
  test.skip((await photos.count()) === 0, "no portfolio photos in this database");

  await photos.first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/^1 of \d+$/)).toBeVisible();
  if ((await photos.count()) > 1) {
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByText(/^2 of \d+$/)).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("mobile menu reaches every page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const label of ["Services", "Portfolio", "About", "Contact"]) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog").getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${label.toLowerCase()}$`));
  }
});

test("Versa Space stays hidden while its packages are switched off", async ({ page }) => {
  await page.goto("/services");
  const studio = page.locator("section#studio");
  test.skip((await studio.count()) > 0, "a Versa Space package is switched on");

  await expect(page.getByRole("link", { name: "Versa Space" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Versa Space/ })).toHaveCount(0);
  await expect(page.getByText("Coming soon")).toHaveCount(0);
});
