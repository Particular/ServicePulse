// Builds the SDK from the ServicePulse sources, so that its types match what ServicePulse provides.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const sdk = dirname(fileURLToPath(import.meta.url));
const frontend = resolve(sdk, "..");
const dist = join(sdk, "dist");
const emitted = join(dist, "emitted");

rmSync(dist, { recursive: true, force: true });
execFileSync(process.execPath, [join(frontend, "node_modules/vue-tsc/bin/vue-tsc.js"), "-p", join(sdk, "tsconfig.json")], { stdio: "inherit" });

// Keep only the declarations that the public API reaches, with the "@/" alias made relative.
const pending = ["extensions/kit", "extensions/types"];
const done = new Set();
while (pending.length) {
  const module = pending.pop();
  if (done.has(module)) continue;
  done.add(module);

  const file = [`${module}.d.ts`, `${module}/index.d.ts`].find((candidate) => existsSync(join(emitted, candidate)));
  if (!file) throw new Error(`No declarations for ${module}`);

  const text = readFileSync(join(emitted, file), "utf8").replace(/(from |import\()(["'])((?:@\/|\.\.?\/)[^"']+)\2/g, (_, keyword, quote, specifier) => {
    const target = specifier.startsWith("@/") ? specifier.slice(2) : posix.join(posix.dirname(file), specifier);
    pending.push(target);
    // Module specifiers use forward slashes, also when the SDK is built on Windows.
    const path = posix.relative(posix.dirname(file), target);
    return `${keyword}${quote}${path.startsWith(".") ? path : `./${path}`}${quote}`;
  });

  const destination = join(dist, "types", file);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, text);
}
rmSync(emitted, { recursive: true });

const parse = (path) => ts.createSourceFile(path, readFileSync(join(frontend, path), "utf8"), ts.ScriptTarget.Latest);

const kitNames = parse("src/extensions/kit.ts").statements.flatMap((statement) => {
  if (ts.isExportDeclaration(statement)) return statement.exportClause.elements.map((element) => element.name.text);
  const exported = ts.isVariableStatement(statement) && statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
  return exported ? statement.declarationList.declarations.map((declaration) => declaration.name.text) : [];
});
writeFileSync(join(dist, "kit-names.json"), JSON.stringify(kitNames));

const apiVersion = /EXTENSION_API_VERSION = (\d+)/.exec(parse("src/extensions/types.ts").text)[1];
writeFileSync(join(dist, "index.js"), `export const defineExtension = (extension) => ({ apiVersion: ${apiVersion}, ...extension });\n`);
writeFileSync(join(dist, "index.d.ts"), `import type { Extension } from "./types/extensions/types";\nexport type { Extension };\nexport declare function defineExtension(extension: Omit<Extension, "apiVersion">): Extension;\n`);
