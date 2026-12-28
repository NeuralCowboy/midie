# ---- 构建 ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- 运行（standalone 最小产物）----
FROM node:24-alpine AS run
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