/**
 * npm prepare：配置 git hooks 路径（core.hooksPath=.githooks）。
 * 非 git 环境（Docker 构建、tarball 安装）静默跳过——绝不能让 npm install 因此失败。
 */
import { spawnSync } from "node:child_process";

const inside = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
if (inside.status === 0) {
  const r = spawnSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "inherit" });
  if (r.status !== 0) console.warn("[hooks] core.hooksPath 配置失败（不影响安装）");
}
