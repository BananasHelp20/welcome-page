/* Adds filtering, download totals, and small dynamic details to the willi-server.com portal. */
const filter = document.querySelector("[data-project-filter]");
const cards = [...document.querySelectorAll("[data-category]")];
const emptyState = document.querySelector("[data-empty-filter]");
const year = document.querySelector("[data-current-year]");
const pageLoader = document.querySelector("[data-page-loader]");
const downloadCounters = [...document.querySelectorAll("[data-download-counter]")];
const downloadRefreshInterval = 60_000;
const downloadRequestTimeout = 8_000;

/** Formats a whole download count with spaces between groups of three digits. */
function formatDownloadTotal(total) {
  return String(total).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** Reads public download data, allowing projects configured as optional to be absent. */
async function requestDownloadData(url, signal, allowMissing = false) {
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json" },
    referrerPolicy: "no-referrer",
    signal,
  });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error(`Download source returned ${response.status}.`);
  return response.json();
}

/** Converts one response property into a safe non-negative whole download count. */
function readDownloadCount(data, property) {
  const count = Number(data?.[property]);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error("Download source returned an invalid count.");
  }
  return count;
}

/** Refreshes one combined counter while retaining its last valid value if a later request fails. */
async function refreshDownloadCounter(counter) {
  const total = counter.querySelector("[data-download-total]");
  const curseForgeUrl = counter.dataset.curseforgeUrl;
  const modrinthUrl = counter.dataset.modrinthUrl;
  const modrinthOptional = counter.hasAttribute("data-modrinth-optional");
  if (!total || !curseForgeUrl || !modrinthUrl) return;

  if (!counter.dataset.state) {
    counter.dataset.state = "loading";
    total.textContent = "Loading…";
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), downloadRequestTimeout);
  try {
    const [curseForgeData, modrinthData] = await Promise.all([
      requestDownloadData(curseForgeUrl, controller.signal),
      requestDownloadData(modrinthUrl, controller.signal, modrinthOptional),
    ]);
    const curseForgeDownloads = readDownloadCount(curseForgeData, "value");
    const modrinthMissing = modrinthOptional && modrinthData === null;
    const modrinthDownloads = modrinthMissing ? 0 : readDownloadCount(modrinthData, "downloads");
    if (modrinthOptional) {
      counter.querySelector(".download-counter-label").textContent = modrinthMissing
        ? "Downloads (CurseForge)"
        : "Total Downloads (CurseForge + Modrinth)";
    }
    total.textContent = formatDownloadTotal(
      curseForgeDownloads + modrinthDownloads,
    );
    counter.title = "Refreshed every minute";
    counter.dataset.hasValue = "true";
    counter.dataset.state = "ready";
  } catch {
    if (counter.dataset.hasValue !== "true") total.textContent = "Unavailable";
    counter.title = "Download total unavailable · retrying in one minute";
    counter.dataset.state = "error";
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Starts immediate and minute-by-minute updates only on pages that contain download counters. */
function prepareDownloadCounters() {
  if (downloadCounters.length === 0) return;
  /** Refreshes all visible-page counters together without delaying the rest of the interface. */
  const refreshAllCounters = () => {
    if (document.hidden) return;
    for (const counter of downloadCounters) refreshDownloadCounter(counter);
  };
  refreshAllCounters();
  window.setInterval(refreshAllCounters, downloadRefreshInterval);
  document.addEventListener("visibilitychange", refreshAllCounters);
}

/** Keeps the loading status visible briefly, then removes it after all page assets finish loading. */
function preparePageLoader() {
  if (!pageLoader) return;
  const shownAt = performance.now();
  /** Fades the loader after its minimum display time and removes it from navigation. */
  const finishLoading = () => {
    const remainingDelay = Math.max(0, 450 - (performance.now() - shownAt));
    window.setTimeout(() => {
      pageLoader.classList.add("is-finished");
      window.setTimeout(() => {
        pageLoader.hidden = true;
      }, 320);
    }, remainingDelay);
  };
  if (document.readyState === "complete") finishLoading();
  else window.addEventListener("load", finishLoading, { once: true });
}

/** Shows only the project categories requested by the visitor. */
function applyProjectFilter() {
  const selected = filter?.value ?? "all";
  let visibleCount = 0;
  for (const card of cards) {
    const visible = selected === "all" || card.dataset.category === selected;
    card.hidden = !visible;
    card.classList.toggle("filter-enter", visible);
    if (visible) {
      visibleCount += 1;
      window.setTimeout(() => card.classList.remove("filter-enter"), 340);
    }
  }
  if (emptyState) emptyState.hidden = visibleCount !== 0;
}

/** Reveals content as it enters the viewport while leaving a no-script page fully readable. */
function prepareScrollReveals() {
  document.documentElement.classList.add("enhanced");
  const revealTargets = [...document.querySelectorAll("[data-reveal]")];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  for (const target of revealTargets) observer.observe(target);
}

/** Moves each card's soft highlight toward the pointer without changing its layout. */
function prepareCardHighlights() {
  const highlightCards = [
    ...document.querySelectorAll(".project-card, .update-card"),
  ];
  for (const card of highlightCards) {
    /** Updates this card's local glow coordinates from the current pointer position. */
    const updatePointer = (event) => {
      const bounds = card.getBoundingClientRect();
      card.style.setProperty("--pointer-x", `${event.clientX - bounds.left}px`);
      card.style.setProperty("--pointer-y", `${event.clientY - bounds.top}px`);
    };
    card.addEventListener("pointerenter", updatePointer);
    card.addEventListener("pointermove", updatePointer);
    card.addEventListener("pointerleave", () => {
      window.setTimeout(() => {
        if (card.matches(":hover")) return;
        card.style.removeProperty("--pointer-x");
        card.style.removeProperty("--pointer-y");
      }, 220);
    });
  }
}

/** Makes each card open its first link without hijacking its built-in controls or other links. */
function prepareCardNavigation() {
  const linkedCards = [
    ...document.querySelectorAll(".project-card, .update-card"),
  ];
  for (const card of linkedCards) {
    const primaryLink = card.querySelector("a");
    const title = card.querySelector("h3")?.textContent?.trim();
    if (!primaryLink || !title) continue;
    card.tabIndex = 0;
    card.setAttribute("aria-label", `Open ${title}`);
    /** Activates the card's first real link so normal browser link behavior is preserved. */
    const openPrimaryLink = () => primaryLink.click();
    /** Opens the primary link only when the visitor clicks outside nested controls. */
    card.addEventListener("click", (event) => {
      if (event.target.closest("a, button, select, summary, details")) return;
      openPrimaryLink();
    });
    /** Gives the card the same primary-link behavior from the keyboard. */
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.target !== card) return;
      event.preventDefault();
      openPrimaryLink();
    });
  }
}

if (filter) filter.addEventListener("change", applyProjectFilter);
if (year) year.textContent = String(new Date().getFullYear());
preparePageLoader();
prepareScrollReveals();
prepareCardHighlights();
prepareCardNavigation();
prepareDownloadCounters();
