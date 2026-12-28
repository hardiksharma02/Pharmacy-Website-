FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/data/pharmacy.db PORT=3000 HOST=0.0.0.0
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
# Mount a persistent disk at /data, or every restart loses the database.
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
