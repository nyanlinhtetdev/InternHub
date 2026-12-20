const { execFileSync } = require("node:child_process");
const { configureTestEnvironment } = require("./database");

configureTestEnvironment();
const path = require("node:path");
const cli = path.resolve(path.dirname(require.resolve("prisma/package.json")),
  require("prisma/package.json").bin.prisma);
for (const args of [["migrate", "deploy"], ["generate"]]) {
  execFileSync(process.execPath, [cli, ...args], { stdio: "inherit" });
}
