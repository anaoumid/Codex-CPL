import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { chromium } from "playwright";
import { readCheckpoint, rowsToGolfers } from "./checkpoint.js";
import { getCurrentGolfWeekStart, formatDate, toCsv, toOutputRows } from "./rules.js";

const START_URL = "https://www.golf.com.au/";
const PROFILE_DIR = path.resolve("playwright-profile");
const OUTPUT_DIR = path.resolve("dist");

async function main() {
  const startDate = getCurrentGolfWeekStart();
  const outputPath = path.join(OUTPUT_DIR, `friends-score-extract-${formatDate(startDate)}.csv`);
  const checkpointPath = getArgValue("--checkpoint");

  if (checkpointPath) {
    const checkpoint = await readCheckpoint(checkpointPath);
    const rows = toOutputRows(rowsToGolfers(checkpoint.rows), startDate);

    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    await fs.writeFile(outputPath, toCsv(rows), "utf8");

    console.log(`Wrote ${rows.length} rows to ${outputPath}`);
    return;
  }

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: "chromium",
    headless: false,
    viewport: { width: 1440, height: 1000 }
  });

  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(START_URL, { waitUntil: "domcontentloaded" });

    const rl = readline.createInterface({ input, output });
    await rl.question(
      `Log in manually if needed, open the Friends page, then press Enter to scan ${formatDate(startDate)} through ${formatDate(new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6))}. `
    );
    rl.close();

    const golfers = await extractFriends(page);
    const rows = toOutputRows(golfers, startDate);

    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    await fs.writeFile(outputPath, toCsv(rows), "utf8");

    console.log(`Wrote ${rows.length} rows to ${outputPath}`);
  } finally {
    await context.close();
  }
}

async function extractFriends(page) {
  const friendLinks = await collectFriendLinks(page);
  const golfers = [];

  for (const friend of friendLinks) {
    const friendPage = await page.context().newPage();
    try {
      await friendPage.goto(friend.href, { waitUntil: "domcontentloaded" });
      await friendPage.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
      golfers.push(await extractGolfer(friendPage, friend.name));
    } finally {
      await friendPage.close();
    }
  }

  return golfers;
}

async function collectFriendLinks(page) {
  const links = await page.locator("a").evaluateAll((anchors) => {
    return anchors
      .map((anchor) => ({
        href: anchor.href,
        name: anchor.textContent?.replace(/\s+/g, " ").trim() ?? ""
      }))
      .filter((link) => link.href && link.name)
      .filter((link) => /friend|golfer|member|profile|handicap/i.test(link.href));
  });

  const seen = new Set();
  return links.filter((link) => {
    const key = link.href.split("#")[0];
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function extractGolfer(page, fallbackName) {
  const text = await page.locator("body").innerText();
  const golfId = firstMatch(text, /Golf\s*ID\s*:?\s*([A-Z0-9-]+)/i) ?? "";
  const name = await bestGolferName(page, fallbackName);
  const scores = await extractScoreRows(page);

  return { golfId, name, scores };
}

async function bestGolferName(page, fallbackName) {
  const headings = await page.locator("h1, h2, [data-testid*='name' i]").allInnerTexts().catch(() => []);
  const heading = headings.map(cleanText).find(Boolean);
  return heading ?? fallbackName;
}

async function extractScoreRows(page) {
  const rows = await page.locator("table").evaluateAll((tables) => {
    const clean = (value) => value.replace(/\s+/g, " ").trim();
    const cellText = (cell) => {
      const parts = [cell.textContent ?? ""];

      for (const labelled of cell.querySelectorAll("[aria-label], [title], img[alt]")) {
        parts.push(labelled.getAttribute("aria-label") ?? "");
        parts.push(labelled.getAttribute("title") ?? "");
        parts.push(labelled.getAttribute("alt") ?? "");
      }

      return clean(parts.filter(Boolean).join(" "));
    };
    const output = [];

    const findColumn = (headers, matcher, fallback) => {
      const index = headers.findIndex((header) => matcher(header.toLowerCase()));
      return index === -1 ? fallback : index;
    };

    for (const table of tables) {
      const tableRows = [...table.querySelectorAll("tr")];
      const headerRow = tableRows.find((row) => row.querySelector("th"));
      const headers = headerRow
        ? [...headerRow.querySelectorAll("th,td")].map(cellText)
        : [];

      const dateIndex = findColumn(headers, (header) => header.includes("date"), 0);
      const playedIndex = findColumn(headers, (header) => header.includes("played"), dateIndex);
      const courseIndex = findColumn(headers, (header) => header.includes("course"), 1);
      const dailyDiffIndex = findColumn(headers, (header) => header.includes("daily") && header.includes("diff"), -1);
      const grossDiffIndex = findColumn(headers, (header) => header.includes("gross") && header.includes("diff"), -1);
      const hcpScoreIndex = findColumn(headers, (header) => header.includes("hcp") && header.includes("score"), -1);

      for (const row of tableRows) {
        if (row === headerRow) continue;

        const cells = [...row.querySelectorAll("th,td")].map(cellText);
        if (cells.length < 4) continue;

        const headerText = cells.join(" ").toLowerCase();
        if (headerText.includes("date") && headerText.includes("course")) continue;

        const dailyDiff = dailyDiffIndex === -1 ? "" : cells[dailyDiffIndex];
        const grossDiff = grossDiffIndex === -1
          ? cells.find((cell) => /!|[\u231b\u23f3]|hourglass/i.test(cell)) ?? ""
          : cells[grossDiffIndex];

        output.push({
          datePlayed: cells[playedIndex],
          course: cells[courseIndex],
          courseAndTeeMarker: cells[courseIndex],
          hcpScore: hcpScoreIndex === -1 ? cells.at(-1) : cells[hcpScoreIndex],
          grossDiff: dailyDiff === "--" ? `${grossDiff} hourglass` : grossDiff
        });
      }
    }

    return output;
  });

  return rows;
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function firstMatch(text, regex) {
  return regex.exec(text)?.[1]?.trim();
}

function getArgValue(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1];
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
