const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const COMMITS_BY_COLOR = {
  "#ebedf0": 0,
  "#9be9a8": 1,
  "#40c463": 3,
  "#30a14e": 6,
  "#216e39": 11,
};

function pad(value) {
  return String(value).padStart(2, "0");
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function formatDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatTimezone(date) {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const absolute = Math.abs(offset);

  return `${sign}${pad(Math.floor(absolute / 60))}${pad(absolute % 60)}`;
}

function gitOutput(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function optionalGitOutput(args) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function safeIdentityPart(value) {
  return value.replace(/[<>\r\n]/g, " ").trim();
}

function createCommits(commits) {
  if (commits.length === 0) {
    return;
  }

  const name = safeIdentityPart(gitOutput(["config", "--get", "user.name"]));
  const email = safeIdentityPart(gitOutput(["config", "--get", "user.email"]));
  const branchRef = gitOutput(["symbolic-ref", "--quiet", "HEAD"]);
  const currentHead = optionalGitOutput(["rev-parse", "--verify", "HEAD"]);
  const identity = `${name} <${email}>`;

  let stream = "";

  commits.forEach((commit, index) => {
    const mark = index + 1;
    const parent = index === 0 ? currentHead : `:${mark - 1}`;
    const message = `Activity commit ${commit.timestamp}`;

    stream += `commit ${branchRef}\n`;
    stream += `mark :${mark}\n`;
    stream += `author ${identity} ${commit.rawDate}\n`;
    stream += `committer ${identity} ${commit.rawDate}\n`;
    stream += `data ${Buffer.byteLength(message)}\n${message}\n`;

    if (parent) {
      stream += `from ${parent}\n`;
    }

    stream += "\n";
  });

  stream += "done\n";

  execFileSync("git", ["fast-import", "--quiet"], {
    input: stream,
    stdio: ["pipe", "ignore", "ignore"],
  });
}

function main() {
  const inputPath = process.argv[2];

  if (!inputPath) {
    throw new Error("Usage: node solution.js test.json");
  }

  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
    stdio: "ignore",
  });

  const source = fs
    .readFileSync(path.resolve(inputPath), "utf8")
    .replace(/^\uFEFF/, "");
  const colors = JSON.parse(source);

  if (!Array.isArray(colors)) {
    throw new Error("JSON must contain an array of colors");
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todayDayOfWeek = today.getDay();
  const startDate = addDays(
    addDays(today, -364),
    -addDays(today, -364).getDay(),
  );

  const rowLengths = Array.from(
    { length: 7 },
    (_, row) => 52 + Number(row <= todayDayOfWeek),
  );
  const expectedLength = rowLengths.reduce((sum, length) => sum + length, 0);

  if (colors.length !== expectedLength) {
    throw new Error(
      `Expected ${expectedLength} colors, received ${colors.length}`,
    );
  }

  const commits = [];
  let colorIndex = 0;

  for (let row = 0; row < 7; row++) {
    for (let column = 0; column < rowLengths[row]; column++) {
      const color = String(colors[colorIndex]).toLowerCase();
      colorIndex += 1;

      if (!Object.hasOwn(COMMITS_BY_COLOR, color)) {
        throw new Error(`Unknown color: ${color}`);
      }

      const cellDate = addDays(startDate, column * 7 + row);
      const commitCount = COMMITS_BY_COLOR[color];
      const isToday = cellDate.getTime() === today.getTime();
      const timestamp = `${formatDate(cellDate)}T${isToday ? "00:00:00" : "12:30:45"}`;
      const commitDate = new Date(cellDate);
      commitDate.setHours(isToday ? 0 : 12, isToday ? 0 : 30, isToday ? 0 : 45, 0);
      const rawDate = `${Math.floor(commitDate.getTime() / 1000)} ${formatTimezone(commitDate)}`;

      for (let commitIndex = 0; commitIndex < commitCount; commitIndex++) {
        commits.push({
          date: cellDate.getTime(),
          rawDate,
          timestamp,
        });
      }
    }
  }

  commits.sort((left, right) => left.date - right.date);
  createCommits(commits);
}

main();
