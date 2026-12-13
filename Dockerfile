FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY cli.mjs ./
COPY src ./src
COPY public ./public
COPY seed ./seed
ENV NODE_ENV=production DATA_DIR=/data
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/api/state >/dev/null || exit 1
CMD ["node", "src/server.mjs"]