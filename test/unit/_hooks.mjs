/**
 * 测试辅助：让 node 原生加载 src/lib 下的 .ts 源码。
 * 1. 类型剥离（Node ≥23 默认开启）负责去掉 TS 注解
 * 2. 这里补一个 resolve hook：把无扩展名的相对导入（"./db"）解析到 .ts
 */
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[cm]?[jt]s$|\.json$/.test(specifier)
    ) {
      try {
        return nextResolve(specifier + ".ts", context);
      } catch {
        /* 落回默认解析 */
      }
    }
    return nextResolve(specifier, context);
  },
});
