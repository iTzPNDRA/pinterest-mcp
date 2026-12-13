FROM node:26-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:26-alpine
LABEL org.opencontainers.image.source="https://github.com/iTzPNDRA/pinterest-mcp" \
      org.opencontainers.image.description="MCP server for the Pinterest API v5 (multi-user, Streamable HTTP, LAN)" \
      org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8095
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8095/health || exit 1
CMD ["node", "dist/server.js"]
