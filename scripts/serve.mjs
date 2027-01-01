/**
 * 生产模式一键启动：build → 把 static/public 拷入 standalone 产物 → 起 standalone server。
 * next start 与 output:"standalone" 不兼容（会警告且不读 standalone 产物），所以统一走这个入口。
 * 用法：node scripts/serve.mjs            （构建 + 启动）
 *       node scripts/serve.mjs --skip-build（只拷贝 + 启动，需已有 .next/standalone）
 */
import { cpSync, existsSync } from "node:fs";
import { execSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const skipBuild = process.argv.includes("--skip-build");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

if (!skipBuild) {
  console.log("[serve] next build ...");
  try {
    execSync(`${npm} run build`, { stdio: "inherit" });
  } catch {
    console.error("[serve] 构建失败");
    process.exit(1);
  }
}

if (!existsSync(".next/standalone/server.js")) {
  console.error("[serve] 缺少 .next/standalone/server.js，先跑完整构建（不带 --skip-build）");
  process.exit(1);
}
// standalone 产物不自带静态资源，必须拷到 server.js 同级目录
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
if (existsSync("public")) cpSync("public", ".next/standalone/public", { recursive: true });

const env = { ...process.env, NODE_ENV: "production", HOSTNAME: "0.0.0.0", PORT: process.env.PORT || "3300" };
const srv = spawn(process.execPath, [".next/standalone/server.js"], { stdio: "inherit", env });
srv.on("exit", (c) => process.exit(c ?? 0));
