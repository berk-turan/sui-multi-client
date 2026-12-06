// Prints the GitHub release notes of a version: its section of CHANGELOG.md, followed by links to
// the npm package and to the full diff. The release workflow uses it, and it fails when the
// CHANGELOG has no section for the version, so a release cannot go out without notes.
//
// Usage: node scripts/release-notes.mjs 0.2.0   (a leading "v", as in a tag name, is accepted)

import { readFileSync } from "node:fs";
import process from "node:process";
import { URL } from "node:url";

/**
 * Joins the hard-wrapped lines of CHANGELOG.md back into one line per paragraph or list item:
 * GitHub can show each line break of release notes as a break, which would split sentences.
 */
function unwrap(lines) {
  const joined = [];
  let inCode = false;
  for (const line of lines) {
    if (line.startsWith("```")) inCode = !inCode;
    const previous = joined.at(-1);
    const continues =
      !inCode &&
      line.trim() !== "" &&
      !/^(#|- |\* |\d+\. |\||```)/.test(line) &&
      previous !== undefined &&
      previous.trim() !== "" &&
      !previous.startsWith("#") &&
      !previous.startsWith("```");
    if (continues) joined[joined.length - 1] = `${previous} ${line.trim()}`;
    else joined.push(line);
  }
  return joined;
}

function fail(message) {
  process.stderr.write(`release-notes: ${message}\n`);
  process.exit(1);
}

const version = process.argv[2]?.replace(/^v/, "");
if (!version) fail("usage: node scripts/release-notes.mjs <version>");

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const { name } = JSON.parse(read("package.json"));
const lines = read("CHANGELOG.md").split("\n");

// A section runs from its "## [version]" heading to the next heading or the link definitions.
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
if (start === -1) fail(`CHANGELOG.md has no "## [${version}]" section`);
const isSectionEnd = (line) => line.startsWith("## [") || /^\[[^\]]+\]: /.test(line);
const end = lines.findIndex((line, index) => index > start && isSectionEnd(line));
const section = unwrap(lines.slice(start + 1, end === -1 ? undefined : end)).join("\n").trim();
if (!section) fail(`the "## [${version}]" section of CHANGELOG.md is empty`);

const links = [`[npm package](https://www.npmjs.com/package/${name}/v/${version})`];
// The CHANGELOG's own link definition for the version is a compare link for every release but the first.
const definition = lines.find((line) => line.startsWith(`[${version}]: `));
const url = definition?.slice(`[${version}]: `.length).trim();
if (url?.includes("/compare/")) links.push(`[Full diff](${url})`);

process.stdout.write(`${section}\n\n---\n\n${links.join(" · ")}\n`);
