import assert from "node:assert/strict";
import test from "node:test";
import {
  formatDisplayDate,
  formatDate,
  getCurrentGolfWeekStart,
  isValidScoreRow,
  toCsv,
  toOutputRows
} from "../src/rules.js";
import { extractCplGolfersFromItems, extractGolfersFromLines, rankGolfers } from "../src/pdfRanking.js";

test("current golf week starts on Sunday", () => {
  assert.equal(formatDate(getCurrentGolfWeekStart(new Date(2026, 4, 5))), "2026-05-03");
  assert.equal(formatDate(getCurrentGolfWeekStart(new Date(2026, 4, 3))), "2026-04-26");
  assert.equal(formatDisplayDate(getCurrentGolfWeekStart(new Date(2026, 4, 5))), "03/05/2026");
});

test("filters Torquay, incomplete rows, and dates outside the golf week", () => {
  const startDate = new Date(2026, 4, 3);

  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "" }, startDate), true);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Torquay GC", hcpScore: "36", grossDiff: "" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "0/", grossDiff: "" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "13 9H", grossDiff: "" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Box Hill GC", courseAndTeeMarker: "Box Hill GC Yellow, Men, 1-9", hcpScore: "13", grossDiff: "" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "!" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "\u23f3" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "hourglass" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "hourglass_empty" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "03/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "9.5 hourglass" }, startDate), false);
  assert.equal(isValidScoreRow({ datePlayed: "10/05/2026", course: "Anglesea GC", hcpScore: "36", grossDiff: "" }, startDate), false);
});

test("adds fallback row when a golfer has no valid scores", () => {
  const rows = toOutputRows([
    {
      golfId: "123",
      name: "Ada Lovelace",
      scores: [
        { datePlayed: "04/05/2026", course: "Torquay GC", hcpScore: "34", grossDiff: "" }
      ]
    }
  ], new Date(2026, 4, 3));

  assert.deepEqual(rows, [{
    "Golf ID": "123",
    "Golfer Name": "Ada Lovelace",
    "Date Played": "03/05/2026",
    "Course": "None",
    "Hcp Score": "0"
  }]);
});

test("uses only a golfer's highest valid handicap score", () => {
  const rows = toOutputRows([
    {
      golfId: "123",
      name: "Ada Lovelace",
      scores: [
        { datePlayed: "04/05/2026", course: "Anglesea GC", hcpScore: "34", grossDiff: "10.1" },
        { datePlayed: "05/05/2026", course: "Anglesea GC", hcpScore: "37", grossDiff: "7.1" },
        { datePlayed: "06/05/2026", course: "Anglesea GC", hcpScore: "35", grossDiff: "9.1" }
      ]
    }
  ], new Date(2026, 4, 3));

  assert.deepEqual(rows, [{
    "Golf ID": "123",
    "Golfer Name": "Ada Lovelace",
    "Date Played": "05/05/2026",
    "Course": "Anglesea GC",
    "Hcp Score": "37"
  }]);
});

test("writes expected CSV columns", () => {
  const csv = toCsv([{
    "Golf ID": "123",
    "Golfer Name": "Ada Lovelace",
    "Date Played": "03/05/2026",
    "Course": "None",
    "Hcp Score": "0"
  }]);

  assert.equal(csv, "Golf ID,Golfer Name,Date Played,Course,Hcp Score\n123,Ada Lovelace,03/05/2026,None,0\n");
});

test("extracts golfer rows from PDF text lines", () => {
  const golfers = extractGolfersFromLines([
    "Golfer Score Team Gender",
    "John Smith Tigers Male 38",
    "Jane Green, 41, Sharks, Female",
    "not enough data"
  ]);

  assert.deepEqual(golfers.map(({ name, score, team, gender }) => ({ name, score, team, gender })), [
    { name: "John Smith", score: 38, team: "Tigers", gender: "Male" },
    { name: "Jane Green", score: 41, team: "Sharks", gender: "Female" }
  ]);
});

test("ranks top five golfers by gender", () => {
  const golfers = extractGolfersFromLines([
    "A One Alpha Male 31",
    "B Two Beta Male 42",
    "C Three Gamma Male 37",
    "D Four Delta Male 35",
    "E Five Epsilon Male 39",
    "F Six Zeta Male 30",
    "G Seven Eta Female 28",
    "H Eight Theta Female 34"
  ]);

  assert.deepEqual(rankGolfers(golfers, "Male").map((golfer) => golfer.score), [42, 39, 37, 35, 31]);
  assert.deepEqual(rankGolfers(golfers, "Female", { direction: "lowest" }).map((golfer) => golfer.score), [28, 34]);
});

test("extracts CPL result rows from positioned PDF text items", () => {
  const golfers = extractCplGolfersFromItems([
    item(1, 33, 574, "Coastal Condors"),
    item(1, 197, 574, "Won"),
    item(1, 159, 574, "201"),
    item(1, 288, 574, "Flitcroft's Fakers"),
    item(1, 452, 574, "Lost"),
    item(1, 423, 574, "183"),
    item(1, 67, 541, "Marita Gilmore(f)"),
    item(1, 214, 541, "44"),
    item(1, 330, 540, "Ed McCoy(m)"),
    item(1, 475, 541, "39")
  ]);

  assert.deepEqual(golfers.map(({ name, score, team, gender }) => ({ name, score, team, gender })), [
    { name: "Marita Gilmore", score: 44, team: "Coastal Condors", gender: "Female" },
    { name: "Ed McCoy", score: 39, team: "Flitcroft's Fakers", gender: "Male" }
  ]);
});

function item(page, x, y, text) {
  return { page, x, y, text };
}
