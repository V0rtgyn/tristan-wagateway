FROM node:22.22.1-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22.22.1-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
RUN mkdir -p /app/data /app/media/inbox /app/sessions && chown -R node:node /app
USER node
ENV PORT=3210 DATA_DIR=/app/data MEDIA_DIR=/app/media/inbox DIST_DIR=/app/dist
EXPOSE 3210
VOLUME ["/app/data", "/app/media", "/app/sessions"]
CMD ["node", "server/index.js"]
