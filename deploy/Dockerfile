# Image unique à plusieurs cibles : dev, api, web (ES-12 : aucun conteneur ne tourne en root).
# Construire depuis la racine du dépôt : docker build -f deploy/Dockerfile --target <cible> .

FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/shared/package.json packages/shared/

FROM base AS deps
RUN npm ci

# --- Développement : les sources sont montées par docker-compose.dev.yml
FROM deps AS dev
COPY . .
RUN mkdir -p apps/api/node_modules apps/web/node_modules var/files && chown -R node:node /app
USER node

# --- API de production
FROM deps AS api-build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @intranet/api

# --- Migrations et données de référence : tâche ponctuelle lancée avant l'API
FROM deps AS migrate
COPY tsconfig.base.json ./
COPY apps/api apps/api
# Le client Prisma est généré ici : le dossier généré est ignoré par git et par Docker.
RUN npm run generate -w @intranet/api && chown -R node:node /app
USER node
WORKDIR /app/apps/api
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed"]

FROM base AS api
ENV NODE_ENV=production
RUN npm ci --omit=dev -w @intranet/api && npm cache clean --force
COPY --from=api-build /app/apps/api/dist apps/api/dist
# Volume des fichiers déposés : le conteneur tourne sans droits root (ES-12).
RUN mkdir -p /var/lib/intranet/files && chown node:node /var/lib/intranet/files
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "apps/api/dist/main.js"]

# --- Interface de production, servie par Nginx
FROM deps AS web-build
COPY tsconfig.base.json ./
COPY apps/web apps/web
COPY packages packages
RUN npm run build -w @intranet/web

FROM nginxinc/nginx-unprivileged:1.27-alpine AS web
COPY deploy/nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/intranet.conf /etc/nginx/snippets/intranet.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080 8081 8443
