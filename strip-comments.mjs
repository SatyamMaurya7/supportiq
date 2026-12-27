import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(path.resolve("apps/api/package.json"));
const ts = require("typescript");

const SKIP = new Set(["node_modules", ".next", "dist", ".venv", ".cache", "uploads", "migrations", ".git", "__pycache__"]);
const roots = ["apps", "packages"];
const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

let changed = 0;
for (const f of roots.flatMap((r) => walk(r))) {
  if (f.endsWith(".d.ts")) continue;
  let out = null;
  const src = fs.readFileSync(f, "utf8");

  if (/\.(ts|tsx|js|mjs)$/.test(f)) {
    const kind = f.endsWith(".tsx") ? ts.ScriptKind.TSX : f.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    out = printer.printFile(ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, kind));
  } else if (f.endsWith(".css")) {
    out = src.replace(/\/\*[\s\S]*?\*\//g, "");
  } else if (f.endsWith(".prisma")) {
    out = src
      .split("\n")
      .filter((l) => !l.trim().startsWith("//"))
      .map((l) => l.replace(/\s+\/\/.*$/, ""))
      .join("\n");
  }

  if (out !== null && out !== src) {
    fs.writeFileSync(f, out);
    changed++;
  }
}
console.log(`Updated ${changed} files`);