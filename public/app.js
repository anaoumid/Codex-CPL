import * as pdfjs from "/node_modules/pdfjs-dist/build/pdf.mjs";
import { extractCplGolfersFromItems, extractGolfersFromLines, rankGolfers } from "/src/pdfRanking.js";

pdfjs.GlobalWorkerOptions.workerSrc = "/node_modules/pdfjs-dist/build/pdf.worker.mjs";

const fileInput = document.querySelector("#pdfFile");
const directionInput = document.querySelector("#scoreDirection");
const statusNode = document.querySelector("#status");
const maleRows = document.querySelector("#maleRows");
const femaleRows = document.querySelector("#femaleRows");
const allRows = document.querySelector("#allRows");

let currentGolfers = [];

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;

  statusNode.textContent = `Scanning ${file.name}...`;

  try {
    currentGolfers = await readPdfGolfers(file);
    render();
    statusNode.textContent = `Found ${currentGolfers.length} golfer rows in ${file.name}.`;
  } catch (error) {
    currentGolfers = [];
    render();
    statusNode.textContent = `Could not read that PDF: ${error.message}`;
  }
});

directionInput.addEventListener("change", render);

render();

async function readPdfGolfers(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const items = [];
  const lines = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    items.push(...content.items.map((item) => ({
      page: pageNumber,
      x: item.transform[4],
      y: item.transform[5],
      text: item.str
    })));
    lines.push(...itemsToLines(content.items));
  }

  const cplGolfers = extractCplGolfersFromItems(items);
  return cplGolfers.length > 0 ? cplGolfers : extractGolfersFromLines(lines);
}

function itemsToLines(items) {
  const rows = new Map();

  for (const item of items) {
    const x = item.transform[4];
    const y = Math.round(item.transform[5]);
    const key = String(y);

    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ x, text: item.str });
  }

  return [...rows.entries()]
    .sort((left, right) => Number(right[0]) - Number(left[0]))
    .map(([, row]) => row.sort((left, right) => left.x - right.x).map((item) => item.text).join(" "))
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function render() {
  const direction = directionInput.value;
  renderRankedRows(maleRows, rankGolfers(currentGolfers, "Male", { direction }));
  renderRankedRows(femaleRows, rankGolfers(currentGolfers, "Female", { direction }));
  renderAllRows();
}

function renderRankedRows(tbody, golfers) {
  tbody.replaceChildren();

  if (golfers.length === 0) {
    tbody.append(emptyRow(4));
    return;
  }

  golfers.forEach((golfer, index) => {
    const row = document.createElement("tr");
    row.append(cell(index + 1), cell(golfer.name), cell(golfer.score), cell(golfer.team));
    tbody.append(row);
  });
}

function renderAllRows() {
  allRows.replaceChildren();

  if (currentGolfers.length === 0) {
    allRows.append(emptyRow(4));
    return;
  }

  for (const golfer of currentGolfers) {
    const row = document.createElement("tr");
    row.append(cell(golfer.name), cell(golfer.score), cell(golfer.team), cell(golfer.gender));
    allRows.append(row);
  }
}

function emptyRow(span) {
  const row = document.createElement("tr");
  const item = document.createElement("td");
  item.colSpan = span;
  item.className = "empty";
  item.textContent = "No rows yet";
  row.append(item);
  return row;
}

function cell(value) {
  const item = document.createElement("td");
  item.textContent = value;
  return item;
}
