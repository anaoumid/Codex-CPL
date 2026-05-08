const GENDER_ALIASES = new Map([
  ["female", "Female"],
  ["femail", "Female"],
  ["woman", "Female"],
  ["women", "Female"],
  ["girl", "Female"],
  ["girls", "Female"],
  ["lady", "Female"],
  ["ladies", "Female"],
  ["f", "Female"],
  ["male", "Male"],
  ["man", "Male"],
  ["men", "Male"],
  ["boy", "Male"],
  ["boys", "Male"],
  ["m", "Male"]
]);

const HEADER_WORDS = /\b(name|golfer|player|score|team|club|gender|sex|male|female)\b/i;

export function extractCplGolfersFromItems(items) {
  const pageRows = groupItemsIntoRows(items);
  const golfers = [];
  let currentHomeTeam = "";
  let currentAwayTeam = "";

  for (const row of pageRows) {
    const teamRow = parseCplTeamRow(row);
    if (teamRow) {
      currentHomeTeam = teamRow.homeTeam;
      currentAwayTeam = teamRow.awayTeam;
      continue;
    }

    const homeGolfer = parseCplPlayer(row, "home", currentHomeTeam);
    const awayGolfer = parseCplPlayer(row, "away", currentAwayTeam);

    if (homeGolfer) golfers.push(homeGolfer);
    if (awayGolfer) golfers.push(awayGolfer);
  }

  return golfers;
}

export function extractGolfersFromLines(lines) {
  return lines
    .map((line) => parseGolferLine(line))
    .filter(Boolean);
}

export function rankGolfers(golfers, gender, options = {}) {
  const direction = options.direction === "lowest" ? "lowest" : "highest";
  const multiplier = direction === "lowest" ? 1 : -1;

  return golfers
    .filter((golfer) => golfer.gender === gender)
    .sort((left, right) => multiplier * (left.score - right.score) || left.name.localeCompare(right.name))
    .slice(0, 5);
}

export function parseGolferLine(value) {
  const rawLine = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!rawLine || !HEADER_WORDS.test(rawLine)) return null;

  const genderMatch = findGender(rawLine);
  if (!genderMatch) return null;

  const withoutGender = removeRange(rawLine, genderMatch.index, genderMatch.index + genderMatch.text.length);
  const scoreMatch = findScore(withoutGender);
  if (!scoreMatch) return null;

  const withoutScore = removeRange(withoutGender, scoreMatch.index, scoreMatch.index + scoreMatch.text.length);
  const parts = splitParts(withoutScore).filter(Boolean);
  const { name, team } = inferNameAndTeam(parts);

  if (!name || !team) return null;

  return {
    name,
    score: scoreMatch.score,
    team,
    gender: genderMatch.gender,
    source: rawLine
  };
}

function findGender(line) {
  const fullWordRegex = /\b(female|femail|woman|women|girl|girls|lady|ladies|male|man|men|boy|boys)\b/i;
  const initialRegex = /\b(f|m)\b/i;
  const match = fullWordRegex.exec(line) ?? initialRegex.exec(line);
  if (!match) return null;

  return {
    text: match[0],
    index: match.index,
    gender: GENDER_ALIASES.get(match[0].toLowerCase())
  };
}

function findScore(line) {
  const matches = [...line.matchAll(/(?:^|[\s,|])([+-]?\d+(?:\.\d+)?)(?=[\s,|]|$)/g)]
    .map((match) => ({
      text: match[1],
      index: match.index + match[0].indexOf(match[1]),
      score: Number(match[1])
    }))
    .filter((match) => Number.isFinite(match.score));

  return matches.at(-1) ?? null;
}

function removeRange(text, start, end) {
  return `${text.slice(0, start)} ${text.slice(end)}`.replace(/\s+/g, " ").trim();
}

function splitParts(line) {
  const delimited = line.includes("|") || line.includes("\t") || line.includes(",");
  if (delimited) {
    return line
      .split(/[|,\t]/)
      .map(cleanPart);
  }

  const wideSplit = line.split(/\s{2,}/).map(cleanPart).filter(Boolean);
  if (wideSplit.length >= 2) return wideSplit;

  return line.split(/\s+-\s+|\s+team\s+/i).map(cleanPart);
}

function inferNameAndTeam(parts) {
  if (parts.length >= 2) {
    return {
      name: cleanPart(parts[0]),
      team: cleanPart(parts.slice(1).join(" "))
    };
  }

  const words = parts[0]?.split(" ").filter(Boolean) ?? [];
  if (words.length < 3) return { name: "", team: "" };

  const nameLength = words.length >= 3 ? 2 : 1;
  return {
    name: cleanPart(words.slice(0, nameLength).join(" ")),
    team: cleanPart(words.slice(nameLength).join(" "))
  };
}

function cleanPart(value) {
  return String(value ?? "")
    .replace(/\b(name|golfer|player|score|team|club|gender|sex)\b\s*:?\s*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function groupItemsIntoRows(items) {
  const sorted = items
    .map((item) => ({
      page: Number(item.page ?? 1),
      x: Number(item.x),
      y: Number(item.y),
      text: String(item.text ?? "").trim()
    }))
    .filter((item) => item.text)
    .sort((left, right) => left.page - right.page || right.y - left.y || left.x - right.x);

  const rows = [];

  for (const item of sorted) {
    const last = rows.at(-1);
    if (!last || last.page !== item.page || Math.abs(last.y - item.y) > 2) {
      rows.push({ page: item.page, y: item.y, items: [item] });
    } else {
      last.items.push(item);
      last.y = (last.y + item.y) / 2;
    }
  }

  return rows.map((row) => ({
    ...row,
    items: row.items.sort((left, right) => left.x - right.x)
  }));
}

function parseCplTeamRow(row) {
  const texts = row.items.map((item) => item.text);
  if (!texts.some((text) => /^(won|lost|draw)$/i.test(text))) return null;

  const homeTeam = row.items.find((item) => item.x >= 25 && item.x < 145 && isTeamName(item.text))?.text ?? "";
  const awayTeam = row.items.find((item) => item.x >= 280 && item.x < 410 && isTeamName(item.text))?.text ?? "";

  return homeTeam && awayTeam ? { homeTeam, awayTeam } : null;
}

function parseCplPlayer(row, side, team) {
  if (!team) return null;

  const nameBounds = side === "home" ? [55, 180] : [315, 430];
  const scoreBounds = side === "home" ? [190, 235] : [450, 500];
  const nameItem = row.items.find((item) => item.x >= nameBounds[0] && item.x <= nameBounds[1] && /\([mf]\)/i.test(item.text));
  const scoreItem = row.items.find((item) => item.x >= scoreBounds[0] && item.x <= scoreBounds[1] && /^-?\d+(?:\.\d+)?$/.test(item.text));

  if (!nameItem || !scoreItem) return null;

  const match = /^(.*?)\s*\(([mf])\)$/i.exec(nameItem.text);
  if (!match) return null;

  return {
    name: cleanPart(match[1]),
    score: Number(scoreItem.text),
    team,
    gender: match[2].toLowerCase() === "f" ? "Female" : "Male",
    source: row.items.map((item) => item.text).join(" ")
  };
}

function isTeamName(value) {
  return !/^\d+$|^(won|lost|draw)$/i.test(value) && !/\([mf]\)/i.test(value);
}
