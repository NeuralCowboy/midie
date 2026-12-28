/**
 * 测试辅助：让 node 原生加载 src/lib 下的 .ts 源码。
 * 1. 类型剥离（Node ≥23 默认开启）负责去掉 TS 注解
 * 2. 这里补一个 resolve hook：把无扩展名的相对导入按候选链解析
 *    （./foo → foo.ts → foo.tsx → foo/index.ts），与 tsconfig 的 moduleResolution 对齐。
 *    解析失败时给出指向性报错（而不是裸 ENOENT），方便定位漏掉的导出/拼错的路径。
 */
import { registerHooks } from "node:module";

const CANDIDATES = [".ts", ".tsx", "/index.ts"];

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      if (!/\.[cm]?[jt]sx?$|\.json$/.test(specifier)) {
        let lastErr;
        for (const ext of CANDIDATES) {
          try {
            return nextResolve(specifier + ext, context);
          } catch (e) {
            lastErr = e;
          }
        }
        throw new Error(
          `[test hooks] 无法解析相对导入 "${specifier}"（已尝试 ${CANDIDATES.map((e) => specifier + e).join(", ")}）\n` +
            (lastErr?.message || String(lastErr))
        );
      }
    }
    return nextResolve(specifier, context);
  },
});
