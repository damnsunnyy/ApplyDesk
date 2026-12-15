import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const documents = ["README.md", "browser-helper/README.md"];
const failures = [];

for (const relativeDocument of documents) {
  const documentPath = path.join(root, relativeDocument);
  if (!existsSync(documentPath)) {
    failures.push(`${relativeDocument}: documentation file is missing`);
    continue;
  }

  const source = readFileSync(documentPath, "utf8");
  const markdown = source.replace(/```[\s\S]*?```/g, "");
  const linkPattern = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;

  for (const match of markdown.matchAll(linkPattern)) {
    const rawTarget = match[1].replace(/^<|>$/g, "");
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(rawTarget)) continue;

    const targetPath = decodeURIComponent(rawTarget.split(/[?#]/, 1)[0]);
    if (!targetPath) continue;

    const resolved = path.resolve(path.dirname(documentPath), targetPath);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      failures.push(`${relativeDocument}: link escapes repository root: ${rawTarget}`);
      continue;
    }

    if (!existsSync(resolved)) {
      failures.push(`${relativeDocument}: broken local link -> ${rawTarget}`);
      continue;
    }

    if (!statSync(resolved).isFile() && !statSync(resolved).isDirectory()) {
      failures.push(`${relativeDocument}: unsupported local link target -> ${rawTarget}`);
    }
  }
}

if (failures.length) {
  console.error("Documentation link check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Documentation link check passed (${documents.length} guides checked).`);
}
