FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4173

COPY package.json ./
COPY server.js index.html styles.css app.js admin.html admin.css admin.js manifest.webmanifest ./
COPY assets ./assets
COPY vendor ./vendor

RUN mkdir -p data && chown -R node:node /app
USER node

EXPOSE 4173
VOLUME ["/app/data"]

CMD ["node", "server.js"]
