FROM node:26-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./

# O que monta o jogo fica nesta etapa, fora da imagem que vai ao ar.
FROM base AS construir
RUN npm ci
COPY . .
RUN npm run build

FROM base
ENV NODE_ENV=production
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=construir /app/dist ./dist

# As partidas gravadas ficam aqui, e só sobrevivem ao contêiner com um volume.
RUN mkdir dados && chown node:node dados
VOLUME /app/dados

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-3000}/saude" || exit 1
CMD ["node", "dist/servidor.js"]
