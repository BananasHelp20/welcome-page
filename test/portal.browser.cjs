/** Verifies the responsive, accessible project directory and download counters in three engines. */
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { chromium, firefox, webkit } = require("playwright");

const baseUrl = process.env.PORTAL_BASE_URL || "http://127.0.0.1:4173";
const downloadResponses = new Map([
  [
    "https://img.shields.io/curseforge/dt/1398319.json",
    { schemaVersion: 1, value: 1339 },
  ],
  ["https://api.modrinth.com/v2/project/forgermod", { downloads: 342 }],
  [
    "https://img.shields.io/curseforge/dt/1501826.json",
    { schemaVersion: 1, value: 116 },
  ],
  ["https://api.modrinth.com/v2/project/recipes-you-need", { downloads: 123 }],
  ["https://img.shields.io/curseforge/dt/1914659.json", { schemaVersion: 1, value: 6 }],
  ["https://api.modrinth.com/v2/project/create-enchantment-industry-extended", { downloads: 8 }],
]);

/** Replaces public statistic requests with deterministic JSON or one requested failure. */
async function mockDownloadRequests(page, failingUrl = "") {
  for (const [url, body] of downloadResponses) {
    await page.route(url, (route) => {
      if (url === failingUrl) {
        return route.fulfill({ status: 503, body: "temporarily unavailable" });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
  }
}

/** Checks project content, counters, filtering, disclosures, and layout in one browser engine. */
async function verifyPortal(name, browserType) {
  const browser = await browserType.launch({ headless: true });
  try {
    for (const width of [1280, 390, 280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await mockDownloadRequests(page);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      page.on("response", (response) => {
        if (response.status() >= 400) {
          errors.push(`${response.status()} ${response.url()}`);
        }
      });
      await page.goto(baseUrl, { waitUntil: "networkidle" });

      const pageLoader = page.locator("[data-page-loader]");
      assert.equal(await pageLoader.getAttribute("aria-label"), "Loading Willi Server");
      assert.equal(await pageLoader.locator(".loader-track").count(), 1);
      assert.equal(await pageLoader.locator(".loader-ring").count(), 0);
      assert.equal(await pageLoader.locator(".loader-dots").count(), 0);
      assert.equal(
        await pageLoader.locator("img.loader-monogram").getAttribute("src"),
        "assets/favicon.ico?v=20260911",
      );
      assert.ok(
        await pageLoader
          .locator("img.loader-monogram")
          .evaluate((image) => image.naturalWidth > 0),
      );
      assert.equal(
        await pageLoader.locator(".loader-copy").textContent(),
        "Loading projects",
      );
      await pageLoader.waitFor({ state: "hidden" });

      assert.equal(
        await page.locator('link[rel="icon"]').getAttribute("href"),
        "assets/favicon.ico?v=20260911",
      );
      assert.equal(
        await page.locator('link[rel="icon"]').getAttribute("type"),
        "image/x-icon",
      );
      const faviconResponse = await page.request.get(`${baseUrl}/assets/favicon.ico`);
      assert.equal(faviconResponse.status(), 200);
      assert.equal(
        createHash("sha256").update(await faviconResponse.body()).digest("hex"),
        "a1da58645adb777cd2f118115050e06cb0ba214f8bf3a8594317d418ef6b302e",
      );

      await page.locator(".intro h1.is-visible").waitFor();
      const heroImage = page.locator(".hero-visual img");
      await heroImage.waitFor();
      assert.equal(
        await heroImage.getAttribute("src"),
        "assets/hero-placeholder.svg?v=20260910",
      );
      assert.ok(await heroImage.evaluate((image) => image.naturalWidth > 0));
      assert.equal(
        await page.locator(".hero-visual").getAttribute("aria-label"),
        "Placeholder image for the Willi Server hub",
      );
      assert.equal(await page.locator("#about").count(), 0);
      assert.equal(await page.getByText("Projects and services", { exact: true }).count(), 1);
      assert.equal(
        await page.getByRole("link", { name: "Coming Soon", exact: true }).getAttribute("href"),
        "#upcoming",
      );
      assert.equal(
        await page.locator('header a[href="https://github.com/BananasHelp20"]').count(),
        1,
      );
      assert.equal(
        await page
          .locator('header a[href="https://github.com/BananasHelp20/Eigene-Projekte"]')
          .count(),
        0,
      );
      assert.equal(await page.locator("section#upcoming").count(), 1);
      assert.equal(
        await page.getByRole("heading", { name: "My Current Projects" }).count(),
        1,
      );
      assert.equal(
        await page.getByRole("heading", { name: "Services and repositories" }).count(),
        0,
      );
      assert.equal(
        await page.locator(
          'a.card-primary[href="https://github.com/BananasHelp20/RegInterpreter"]',
        ).count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("heading", {
            name: "Upcoming Projects and Updates",
          })
          .count(),
        1,
      );
      assert.equal(await page.getByRole("heading", { name: "Forgermod v0.2.0" }).count(), 1);
      assert.equal(
        await page.getByRole("heading", { name: "Recipes You Need v1.2.0" }).count(),
        1,
      );
      assert.equal(
        await page.getByText("Minecraft Mod Update", { exact: true }).count(),
        2,
      );
      assert.equal(await page.getByText("Minecraft Mod", { exact: true }).count(), 0);
      for (const href of [
        "https://modrinth.com/mod/forgermod",
        "https://www.curseforge.com/minecraft/mc-mods/forgerium",
        "https://github.com/BananasHelp20/ForgermodNeoForge",
        "https://modrinth.com/mod/recipes-you-need",
        "https://www.curseforge.com/minecraft/mc-mods/recipes-you-need",
        "https://github.com/BananasHelp20/RecipesYouNeededMod",
      ]) {
        assert.equal(await page.locator(`a[href="${href}"]`).count(), 2);
      }
      for (const href of [
        "https://www.curseforge.com/minecraft/mc-mods/forgerium",
        "https://www.curseforge.com/minecraft/mc-mods/recipes-you-need",
      ]) {
        assert.equal(await page.locator(`a.card-primary[href="${href}"]`).count(), 2);
      }
      for (const href of [
        "https://github.com/BananasHelp20/ForgermodNeoForge",
        "https://github.com/BananasHelp20/RecipesYouNeededMod",
      ]) {
        assert.deepEqual(await page.locator(`a[href="${href}"]`).allTextContents(), [
          "Source",
          "Source",
        ]);
      }
      assert.equal(await page.getByText("Game", { exact: true }).count(), 1);
      const jellyfinHeading = page.getByRole("heading", { name: "My Jellyfin Service", exact: true });
      const jellyfinCard = page.locator('#projects .project-card[data-category="live"]').filter({
        has: jellyfinHeading,
      });
      assert.equal(await jellyfinHeading.count(), 1);
      assert.equal(await jellyfinCard.count(), 1);
      const jellyfinDetails = jellyfinCard.locator("details");
      assert.equal(await jellyfinDetails.locator("summary").textContent(), "Project details");
      assert.equal(
        await jellyfinCard.getByRole("link", { name: "Open Jellyfin" }).getAttribute("href"),
        "https://jellyfin.willi-server.com/",
      );
      assert.equal(await page.locator('a[href="https://jellyfin.org/"]').count(), 0);
      const plannerCard = page.locator("#upcoming .update-card").filter({
        has: page.getByRole("heading", { name: "MuscleOn Planner", exact: true }),
      });
      assert.equal(await plannerCard.count(), 1);
      assert.equal(await plannerCard.locator("a, button").count(), 0);
      assert.equal(
        await plannerCard.getByText(
          "A version of the archived MuscleOn focused on planning workouts, without requiring hardware.",
          { exact: true },
        ).count(),
        1,
      );
      assert.equal(
        await plannerCard.evaluate(
          /** Reports the pointer shown for a planned project without a destination. */
          (element) => getComputedStyle(element).cursor,
        ),
        "default",
      );
      assert.equal(
        await page
          .locator(".upcoming-section")
          .getByRole("heading", { name: "Lush System Simulator" })
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator(".project-section")
          .getByRole("heading", { name: "Lush System Simulator" })
          .count(),
        0,
      );
      assert.equal(
        await page.getByText(
          "A gamified companion to the plant watering system, similar to Upload Labs.",
          { exact: true },
        ).count(),
        1,
      );
      assert.ok(
        await page.evaluate(
          () =>
            document.querySelector(".project-section").compareDocumentPosition(
              document.querySelector(".upcoming-section"),
            ) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      );
      assert.equal(await page.locator(".primary-action").count(), 0);

      assert.equal(await page.locator(".project-card").count(), 8);
      assert.equal(await page.locator(".project-card.featured").count(), 0);
      assert.equal(
        await page
          .locator(".project-card")
          .first()
          .evaluate((element) => getComputedStyle(element).borderColor),
        await page
          .locator(".project-card")
          .nth(1)
          .evaluate((element) => getComputedStyle(element).borderColor),
      );
      assert.deepEqual(await page.locator(".card-topline span").allTextContents(), [
        "Live",
        "Live",
        "Live",
        "Live",
        "Live",
        "Live",
        "Live",
        "Live",
      ]);
      assert.deepEqual(
        await page.locator(".project-card h3").allTextContents(),
        [
          "Willi Plant Systems",
          "My Website Archive",
          "Forgermod",
          "Recipes You Need",
          "Create: Enchantment Industry Extended",
          "My Nextcloud Service",
          "My Jellyfin Service",
          "HELIOS Project",
        ],
      );
      const heliosCard = page.locator(".project-card").filter({
        has: page.getByRole("heading", { name: "HELIOS Project", exact: true }),
      });
      assert.equal(await heliosCard.getAttribute("data-category"), "live");
      const heliosDot = heliosCard.locator('.card-topline i[aria-hidden="true"]');
      assert.equal(await heliosDot.count(), 1);
      assert.equal(
        await heliosDot.evaluate((element) => getComputedStyle(element).animationName),
        "live-pulse",
      );
      assert.equal(await heliosCard.locator("a, button").count(), 1);
      assert.equal(
        await heliosCard.getByRole("link", { name: "Open HELIOS" }).getAttribute("href"),
        "https://helios.willi-server.com/",
      );
      assert.equal(await heliosCard.locator('a[href*="github.com"]').count(), 0);
      assert.equal(
        await heliosCard.evaluate(
          /** Reports the pointer shown for a card with a live destination. */
          (element) => getComputedStyle(element).cursor,
        ),
        "pointer",
      );
      assert.equal(
        await heliosCard.getByText(
          "A Camera for our Teacher (Prof. Lehner) so he can work from home and still be able to navigate through the class.",
          { exact: true },
        ).count(),
        1,
      );
      const downloadCounters = page.locator("[data-download-counter]");
      assert.equal(await downloadCounters.count(), 3);
      assert.deepEqual(
        await downloadCounters.locator("[data-download-total]").allTextContents(),
        ["1 681", "239", "14"],
      );
      assert.deepEqual(
        await downloadCounters.locator(".download-counter-label").allTextContents(),
        [
          "Total Downloads (CurseForge + Modrinth)",
          "Total Downloads (CurseForge + Modrinth)",
          "Total Downloads (CurseForge + Modrinth)",
        ],
      );
      assert.deepEqual(await downloadCounters.evaluateAll((elements) =>
        elements.map((element) => element.dataset.state)
      ), ["ready", "ready", "ready"]);
      assert.equal(await downloadCounters.locator("[data-download-note]").count(), 0);
      assert.deepEqual(await downloadCounters.evaluateAll((elements) =>
        elements.map((element) => element.title)
      ), ["Refreshed every minute", "Refreshed every minute", "Refreshed every minute"]);
      assert.deepEqual(
        await downloadCounters.evaluateAll((elements) =>
          elements.map((element) => element.getAttribute("role"))
        ),
        ["status", "status", "status"],
      );
      assert.equal(await page.getByRole("heading", { name: "My Nextcloud Service" }).count(), 1);
      assert.equal(
        await page.getByText("Tool that makes Minecraft modding easier.", {
          exact: true,
        }).count(),
        0,
      );
      assert.equal(
        await page.getByRole("heading", { name: "My Website Archive" }).count(),
        1,
      );
      assert.equal(await page.getByRole("heading", { name: "Web Archive" }).count(), 0);
      assert.equal(
        await page.getByText(
          "The alternatively called 'Chronos Project' is a website that shows my progress in designing and making websites since i started doing so in the second grade of HTL-Perg",
          { exact: true },
        ).count(),
        1,
      );
      assert.equal(
        await page.getByText("Also called the 'Terra-Antheia Project'", {
          exact: true,
        }).count(),
        1,
      );
      assert.equal(
        await page.getByRole("link", { name: /^Open Nextcloud/ })
          .getAttribute("href"),
        "https://nextcloud.willi-server.com",
      );
      assert.equal(
        await page.getByRole("link", { name: /^Public folder/ })
          .getAttribute("href"),
        "https://nextcloud.willi-server.com/s/k6Ym7fGM7kKFQSn",
      );
      assert.equal(await page.locator('a[href="https://nextcloud.com/"]').count(), 0);
      assert.equal(
        await page.locator('.project-card[data-category="live"]')
          .getByRole("heading", { name: "My Nextcloud Service", exact: true }).count(),
        1,
      );
      assert.equal(
        await page
          .locator(".card-topline")
          .first()
          .evaluate((element) => getComputedStyle(element).fontSize),
        "16px",
      );
      assert.equal(await page.getByRole("heading", { name: "Willhaben Hunter" }).count(), 0);
      assert.equal(await page.getByRole("heading", { name: "Bad USB" }).count(), 0);
      assert.equal(
        await page.locator('a[href="https://plants.willi-server.com"]').count(),
        1,
      );
      assert.equal(
        await page
          .locator('a[href="https://archive.willi-server.com"]')
          .count(),
        1,
      );
      assert.equal(
        await page.getByRole("link", { name: "Legal notice & privacy" }).getAttribute("href"),
        "legal.html",
      );

      const sourceLink = page.locator(".card-actions > a:not(.card-primary)").first();
      const restingSourceColor = await sourceLink.evaluate(
        (element) => getComputedStyle(element).color,
      );
      await sourceLink.hover();
      await page.waitForTimeout(220);
      assert.notEqual(
        await sourceLink.evaluate((element) => getComputedStyle(element).color),
        restingSourceColor,
      );
      const sourceBounds = await sourceLink.boundingBox();
      assert.ok(sourceBounds);
      await page.mouse.move(
        sourceBounds.x + sourceBounds.width / 2,
        sourceBounds.y + sourceBounds.height / 2,
      );
      await page.mouse.down();
      assert.notEqual(
        await sourceLink.evaluate((element) => getComputedStyle(element).transform),
        "none",
      );
      await page.mouse.move(0, 0);
      await page.mouse.up();

      // Avoid smooth scrolling during synthetic pointer moves between sections.
      await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" });
      const firstDetails = page.locator(".project-card details").first();
      const firstCard = page.locator(".project-card").first();
      assert.deepEqual(
        await page
          .locator(".project-card, .update-card")
          .evaluateAll((elements) => elements.map((element) => element.tabIndex)),
        [...Array(11).fill(0), -1],
      );
      await firstCard.evaluate((card) => {
        window.__cardPrimaryOpened = false;
        card.querySelector("a").addEventListener(
          "click",
          (event) => {
            event.preventDefault();
            window.__cardPrimaryOpened = true;
          },
          { once: true },
        );
        card.click();
      });
      assert.equal(await page.evaluate(() => window.__cardPrimaryOpened), true);
      await firstCard.evaluate((card) => {
        window.__cardPrimaryOpened = false;
        card.querySelector("a").addEventListener(
          "click",
          (event) => {
            event.preventDefault();
            window.__cardPrimaryOpened = true;
          },
          { once: true },
        );
      });
      await firstCard.focus();
      await firstCard.press("Enter");
      assert.equal(await page.evaluate(() => window.__cardPrimaryOpened), true);
      await firstCard.hover({ position: { x: 24, y: 28 } });
      await page.waitForTimeout(250);
      assert.ok(
        Number(
          await firstCard.evaluate(
            (element) => getComputedStyle(element, "::before").opacity,
          ),
        ) > 0.9,
      );
      await firstDetails.locator("summary").focus();
      await page.locator(".section-heading").hover();
      await page.waitForFunction(
        (element) => Number(getComputedStyle(element, "::before").opacity) < 0.01,
        await firstCard.elementHandle(),
      );
      await page.waitForFunction(
        (element) => !element.style.getPropertyValue("--pointer-x"),
        await firstCard.elementHandle(),
      );
      assert.equal(
        await firstCard.evaluate((element) => element.style.getPropertyValue("--pointer-y")),
        "",
      );
      const updateCard = page.locator(".update-card").first();
      await updateCard.evaluate((card) => card.scrollIntoView({ block: "center", behavior: "instant" }));
      await updateCard.hover({ position: { x: 24, y: 28 } });
      await page.waitForFunction(
        (element) => Number(getComputedStyle(element, "::before").opacity) > 0.9,
        await updateCard.elementHandle(),
      );
      await page.locator(".section-heading").hover();
      await page.waitForFunction(
        (element) => Number(getComputedStyle(element, "::before").opacity) < 0.01,
        await updateCard.elementHandle(),
      );
      await page.waitForFunction(
        (element) => !element.style.getPropertyValue("--pointer-x"),
        await updateCard.elementHandle(),
      );
      assert.equal(await firstDetails.getAttribute("open"), null);
      const firstSummary = firstDetails.locator("summary");
      await firstSummary.evaluate((element) => {
        element.blur();
        element.scrollIntoView({ block: "center", behavior: "instant" });
      });
      await page.mouse.move(0, 0);
      const restingSummaryColor = await firstSummary.evaluate(
        (element) => getComputedStyle(element).color,
      );
      await firstSummary.hover();
      const summaryElement = await firstSummary.elementHandle();
      await page.waitForFunction(
        ([element, restingColor]) => getComputedStyle(element).color !== restingColor,
        [summaryElement, restingSummaryColor],
      );
      await page.mouse.down();
      await page.waitForFunction(
        (element) => getComputedStyle(element).transform !== "none",
        summaryElement,
      );
      await page.mouse.up();
      assert.notEqual(await firstDetails.getAttribute("open"), null);
      assert.equal(
        await firstSummary.evaluate((element) => getComputedStyle(element).display),
        "list-item",
      );
      assert.equal(
        await firstSummary.evaluate(
          (element) => getComputedStyle(element, "::before").content,
        ),
        "none",
      );
      assert.notEqual(
        await firstDetails
          .locator("p")
          .evaluate((element) => getComputedStyle(element).animationName),
        "none",
      );

      await page.locator("[data-project-filter]").selectOption("live");
      assert.equal(await page.locator(".project-card:visible").count(), 8);
      assert.equal(await page.locator('[data-project-filter] option[value="development"]').count(), 0);
      assert.equal(await heliosCard.isVisible(), true);
      await page.locator("[data-project-filter]").selectOption("all");
      assert.equal(await page.locator(".project-card:visible").count(), 8);

      await jellyfinDetails.locator("summary").press("Enter");
      assert.equal(await jellyfinDetails.getAttribute("open"), "");
      await jellyfinDetails.locator("summary").press("Enter");
      assert.equal(await jellyfinDetails.getAttribute("open"), null);

      const audit = await page.evaluate(() => ({
        overflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        tinyText: [...document.querySelectorAll("body *")]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            const directText = [...element.childNodes].some(
              (node) =>
                node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            );
            return (
              directText &&
              box.width > 0 &&
              Number.parseFloat(getComputedStyle(element).fontSize) < 14
            );
          })
          .map((element) => element.textContent.trim()),
        heavyText: [...document.querySelectorAll("body *")]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.width > 0 &&
              Number.parseInt(getComputedStyle(element).fontWeight, 10) > 700
            );
          })
          .map((element) => element.textContent.trim()),
      }));
      const introBounds = await page.locator(".intro").boundingBox();
      const heroBounds = await page.locator(".hero-visual").boundingBox();
      assert.ok(heroBounds && heroBounds.width >= Math.min(width - 32, 248));
      assert.ok(heroBounds.height / heroBounds.width < 0.7);
      assert.ok(introBounds && introBounds.height < 780);
      assert.equal(audit.overflow, 0, `${name} overflowed at ${width}px`);
      assert.deepEqual(
        audit.tinyText,
        [],
        `${name} used text below 14px at ${width}px`,
      );
      assert.deepEqual(
        audit.heavyText,
        [],
        `${name} used font weight above 700 at ${width}px`,
      );

      await page.goto(`${baseUrl}/legal.html`, { waitUntil: "networkidle" });
      const legalLoader = page.locator("[data-page-loader]");
      assert.equal(
        await legalLoader.locator(".loader-copy").textContent(),
        "Loading legal information",
      );
      await legalLoader.waitFor({ state: "hidden" });
      assert.equal(
        await page.locator('header a[href="https://github.com/BananasHelp20"]').count(),
        1,
      );
      assert.equal(
        await page.getByRole("heading", { name: "Legal notice & privacy" }).count(),
        1,
      );
      assert.equal(await page.getByText("William Riegler", { exact: true }).count(), 1);
      assert.equal(
        await page.getByText("Hochstrass 79, 4312 Ried in der Riedmark, Austria", {
          exact: true,
        }).count(),
        1,
      );
      for (const heading of [
        "Willi Server project hub",
        "My Website Archive",
        "Willi Plant Systems",
        "Cookies and browser storage",
        "Your data-protection rights",
        "Terms of use",
      ]) {
        assert.equal(await page.getByRole("heading", { name: heading }).count(), 1);
      }
      assert.equal(
        await page.getByText(/visitor's browser requests public download figures/).count(),
        1,
      );
      assert.equal(
        await page.locator('a[href="https://www.dsb.gv.at/"]').count(),
        1,
      );
      const legalAudit = await page.evaluate(() => ({
        overflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        tinyText: [...document.querySelectorAll("body *")]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            const directText = [...element.childNodes].some(
              (node) =>
                node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            );
            return (
              directText &&
              box.width > 0 &&
              Number.parseFloat(getComputedStyle(element).fontSize) < 14
            );
          })
          .map((element) => element.textContent.trim()),
        heavyText: [...document.querySelectorAll("body *")]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.width > 0 &&
              Number.parseInt(getComputedStyle(element).fontWeight, 10) > 700
            );
          })
          .map((element) => element.textContent.trim()),
      }));
      assert.equal(legalAudit.overflow, 0, `${name} legal page overflowed at ${width}px`);
      assert.deepEqual(
        legalAudit.tinyText,
        [],
        `${name} legal page used text below 14px at ${width}px`,
      );
      assert.deepEqual(
        legalAudit.heavyText,
        [],
        `${name} legal page used font weight above 700 at ${width}px`,
      );
      assert.deepEqual(errors, [], `${name} emitted errors at ${width}px`);
    }

    const reducedPage = await browser.newPage({
      viewport: { width: 390, height: 900 },
      reducedMotion: "reduce",
    });
    await mockDownloadRequests(reducedPage);
    await reducedPage.goto(baseUrl, { waitUntil: "networkidle" });
    const reducedLoaderMotion = await reducedPage
      .locator(".loader-track i")
      .evaluate((element) => ({
        animationName: getComputedStyle(element).animationName,
        transform: getComputedStyle(element).transform,
      }));
    assert.equal(reducedLoaderMotion.animationName, "none");
    assert.equal(reducedLoaderMotion.transform, "none");
    await reducedPage.locator("[data-page-loader]").waitFor({ state: "hidden" });
    const reducedMotion = await reducedPage
      .locator(".project-card")
      .first()
      .evaluate((element) => {
        const styles = getComputedStyle(element);
        return {
          animationDuration: styles.animationDuration,
          opacity: styles.opacity,
          transitionDuration: styles.transitionDuration,
          transform: styles.transform,
        };
      });
    assert.ok(Number.parseFloat(reducedMotion.animationDuration) <= 0.001);
    assert.ok(Number.parseFloat(reducedMotion.transitionDuration) <= 0.001);
    assert.equal(reducedMotion.opacity, "1");
    assert.equal(reducedMotion.transform, "none");

    const failurePage = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await mockDownloadRequests(
      failurePage,
      "https://img.shields.io/curseforge/dt/1398319.json",
    );
    await failurePage.goto(baseUrl, { waitUntil: "networkidle" });
    const failedCounter = failurePage.locator("[data-download-counter]").first();
    assert.equal(await failedCounter.getAttribute("data-state"), "error");
    assert.equal(
      await failedCounter.locator("[data-download-total]").textContent(),
      "Unavailable",
    );
    assert.equal(
      await failedCounter.getAttribute("title"),
      "Download total unavailable · retrying in one minute",
    );
    await failurePage.close();
  } finally {
    await browser.close();
  }
}

/** Runs the complete portal contract in every supported browser family. */
async function main() {
  for (const [name, browserType] of [
    ["Chromium", chromium],
    ["Firefox", firefox],
    ["WebKit", webkit],
  ]) {
    await verifyPortal(name, browserType);
  }
  console.log("Portal browser checks passed in Chromium, Firefox, and WebKit.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
