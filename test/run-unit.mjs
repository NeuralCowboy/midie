/**
 * 单元测试入口：透传 node --test 的输出与退出码。
 * 在 GitHub Actions 里失败时，把输出尾巴同步成 annotation，
 * 因为 Actions 日志需要登录才能看，annotation 在运行页直接可见。
 */
import { spawn } from "node:child_process";

const child = spawn(
  process.execPath,
  ["--test", "--import", "./test/unit/_hooks.mjs", "test/unit/"],
  { stdio: ["inherit", "pipe", "pipe"] }
);

let tail = "";
const keep = (chunk) => {
  tail = (tail + chunk.toString()).slice(-3000);
};
child.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  keep(chunk);
});
child.stderr.on("data", (chunk) => {
  process.stderr.write(chunk);
  keep(chunk);
});

child.on("close", (code) => {
  if (code !== 0 && process.env.GITHUB_ACTIONS) {
    const msg = tail.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
    console.log(`::error title=Unit tests failed::${msg}`);
  }
  process.exit(code ?? 1);
});
