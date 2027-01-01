# 共享：定位 node/npm（PATH 优先，找不到则回退 Windows 便携版 node-portable）
# 用法：. "$(dirname "$0")/_node.sh" && midie_npm_available || exit 0
midie_npm_available() {
  if command -v node >/dev/null 2>&1; then
    MIDIE_NPM="npm"
    return 0
  fi
  if [ -n "$LOCALAPPDATA" ]; then
    for d in "$LOCALAPPDATA"/node-portable/*/; do
      if [ -f "${d}node.exe" ] && [ -f "${d}node_modules/npm/bin/npm-cli.js" ]; then
        MIDIE_NPM="${d}node.exe ${d}node_modules/npm/bin/npm-cli.js"
        return 0
      fi
    done
  fi
  return 1
}
