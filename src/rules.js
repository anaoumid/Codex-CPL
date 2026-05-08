const IGNORED_COURSES = ["Torquay GC"];

export const OUTPUT_COLUMNS = [
  "Golf ID",
  "Golfer Name",
  "Date Played",
  "Course",
  "Hcp Score"
];

export function getCurrentGolfWeekStart(now = new Date()) {
  const local = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysSincePreviousSunday = local.getDay() === 0 ? 7 : local.getDay();
  local.setDate(local.getDate() - daysSincePreviousSunday);
  return local;
}

export function addDays(date, days) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function parsePlayedDate(value, referenceDate = new Date()) {
  const text = String(value ?? "").trim();
  if (!text) return null;

  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }

  const au = text.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (au) {
    const rawYear = au[3] ? Number(au[3]) : referenceDate.getFullYear();
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    return new Date(year, Number(au[2]) - 1, Number(au[1]));
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime())
    ? null
    : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function isInDateWindow(playedDate, startDate) {
  if (!playedDate) return false;
  const endDate = addDays(startDate, 6);
  return playedDate >= startDate && playedDate <= endDate;
}

export function hasSlashedZeroMarker(value) {
  const text = String(value ?? "");
  return /0[\/\\]|[\/\\]0|ø|Ø|∅/.test(text);
}

export function hasHourglassMarker(value) {
  const text = String(value ?? "");
  return /[\u231b\u23f3]|hourglass/i.test(text);
}

export function hasNineHoleMarker(value) {
  const text = String(value ?? "");
  return /\b9\s*H\b|\b(?:1\s*-\s*9|10\s*-\s*18)\b/i.test(text);
}

export function isValidScoreRow(row, startDate) {
  const course = String(row.course ?? "").trim();
  if (IGNORED_COURSES.some((ignoredCourse) => course.toLowerCase() === ignoredCourse.toLowerCase())) return false;

  const hcpScore = String(row.hcpScore ?? "").trim();
  if (!hcpScore || hasSlashedZeroMarker(hcpScore)) return false;
  if (hasNineHoleMarker(hcpScore)) return false;

  const teeMarker = String(row.teeMarker ?? row.courseAndTeeMarker ?? "").trim();
  if (hasNineHoleMarker(teeMarker)) return false;

  const grossDiff = String(row.grossDiff ?? "");
  if (grossDiff.includes("!")) return false;
  if (hasHourglassMarker(grossDiff)) return false;

  const playedDate = parsePlayedDate(row.datePlayed, startDate);
  if (!isInDateWindow(playedDate, startDate)) return false;

  return true;
}

export function toOutputRows(golfers, startDate) {
  const fallbackDate = formatDisplayDate(startDate);

  return golfers.flatMap((golfer) => {
    const validScores = golfer.scores
      .filter((score) => isValidScoreRow(score, startDate))
      .sort((left, right) => Number(right.hcpScore) - Number(left.hcpScore));

    const highestScore = validScores[0];

    if (highestScore) {
      return [{
        "Golf ID": golfer.golfId,
        "Golfer Name": golfer.name,
        "Date Played": formatDisplayDate(parsePlayedDate(highestScore.datePlayed, startDate)),
        "Course": String(highestScore.course ?? "").trim(),
        "Hcp Score": String(highestScore.hcpScore ?? "").trim()
      }];
    }

    return [{
      "Golf ID": golfer.golfId,
      "Golfer Name": golfer.name,
      "Date Played": fallbackDate,
      "Course": "None",
      "Hcp Score": "0"
    }];
  });
}

export function toCsv(rows) {
  const escapeCell = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll("\"", "\"\"")}"` : text;
  };

  const header = OUTPUT_COLUMNS.join(",");
  const body = rows.map((row) => OUTPUT_COLUMNS.map((column) => escapeCell(row[column])).join(","));
  return [header, ...body].join("\n") + "\n";
}
