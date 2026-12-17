FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY assets ./assets
COPY data ./data
COPY src ./src
RUN mkdir storage && chown node:node storage
USER node
VOLUME /app/storage
CMD ["node", "src/index.js"]
