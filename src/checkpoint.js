import fs from "node:fs/promises";

export async function readCheckpoint(filePath) {
  const data = JSON.parse(await fs.readFile(filePath, "utf8"));
  return {
    friends: Array.isArray(data.friends) ? data.friends : [],
    rows: Array.isArray(data.rows) ? data.rows.map(normalizeCheckpointRow) : []
  };
}

export function rowsToGolfers(rows) {
  const golfers = new Map();

  for (const row of rows) {
    const golfId = String(row.golfId ?? "").trim();
    const name = String(row.golferName ?? "").trim();
    const key = golfId || name;

    if (!golfers.has(key)) {
      golfers.set(key, { golfId, name, scores: [] });
    }

    golfers.get(key).scores.push({
      datePlayed: row.datePlayed,
      course: row.course,
      hcpScore: row.hcpScore,
      grossDiff: row.grossDiff ?? ""
    });
  }

  return [...golfers.values()];
}

function normalizeCheckpointRow(row) {
  return {
    golfId: row.golfId ?? row["Golf ID"],
    golferName: row.golferName ?? row["Golfer Name"],
    datePlayed: row.datePlayed ?? row["Date Played"],
    course: row.course ?? row.Course,
    hcpScore: row.hcpScore ?? row["Hcp Score"],
    grossDiff: row.grossDiff ?? row["Gross Diff"] ?? ""
  };
}

