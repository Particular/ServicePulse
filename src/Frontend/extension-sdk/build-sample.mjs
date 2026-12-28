// Builds the starter project against the packed SDK, as an extension author would, and installs it in the dev server.
import { execSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sdk = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(sdk, "../public");
const work = mkdtempSync(join(tmpdir(), "sp-extension-"));
const run = (command, cwd) => execSync(command, { cwd, stdio: "inherit" });

run("node build.mjs", sdk);
run(`npm pack --silent --pack-destination "${work}"`, sdk);
cpSync(join(sdk, "template"), join(work, "sample"), { recursive: true });
run("npm install --no-audit --no-fund ../servicepulse-extension-sdk-0.1.0.tgz", join(work, "sample"));
run("npm run build", join(work, "sample"));

rmSync(join(publicDir, "extensions/sample"), { recursive: true, force: true });
cpSync(join(work, "sample/dist/sample"), join(publicDir, "extensions/sample"), { recursive: true });
writeFileSync(join(publicDir, "extensions.json"), JSON.stringify({ extensions: [{ script: "extensions/sample/index.js", style: "extensions/sample/index.css" }] }, null, 2));
rmSync(work, { recursive: true });
