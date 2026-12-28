import next from "eslint-config-next/core-web-vitals";

export default [{ ignores: [".next/**", "node_modules/**", "data/**", "test/unit/_hooks.mjs"] }, ...next];
