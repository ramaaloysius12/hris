const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
// Read the existing root environment files before standalone changes directory.
require("@next/env").loadEnvConfig(projectRoot, false);
const standaloneRoot = path.join(projectRoot, ".next", "standalone");
const serverFile = path.join(standaloneRoot, "server.js");

if (!fs.existsSync(serverFile)) {
  console.error("Build produksi belum tersedia. Jalankan npm run build terlebih dahulu.");
  process.exit(1);
}

// Next.js standalone output needs public assets and compiled static files beside it.
for (const [source, target] of [
  [path.join(projectRoot, "public"), path.join(standaloneRoot, "public")],
  [path.join(projectRoot, ".next", "static"), path.join(standaloneRoot, ".next", "static")],
]) {
  if (fs.existsSync(source)) {
    fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(source, target, { recursive: true });
  }
}

require(serverFile);
