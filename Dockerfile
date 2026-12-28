# ---- 构建 ----
# NODE_IMAGE/NPM_REGISTRY 可用 --build-arg 覆盖（如网络受限时换镜像源），默认值对所有人适用
ARG NODE_IMAGE=node:24-alpine
ARG NPM_REGISTRY=https://registry.npmjs.org
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --registry=${NPM_REGISTRY}
COPY . .
RUN npm run build

# ---- 运行（standalone 最小产物）----
FROM ${NODE_IMAGE} AS run
WORKDIR /app
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3300
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# 数据卷：SQLite 与 LLM 配置持久化
RUN mkdir -p /app/data
VOLUME ["/app/data"]
EXPOSE 3300
CMD ["node", "server.js"]