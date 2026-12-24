FROM node:26-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY publico ./publico
COPY servidor ./servidor

# As partidas gravadas ficam aqui, e só sobrevivem ao contêiner com um volume.
RUN mkdir dados && chown node:node dados
VOLUME /app/dados

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-3000}/saude" || exit 1
CMD ["node", "servidor/index.js"]
