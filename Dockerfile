# Imagen del Sistema de Marketing: compila pantallas y servidor, y corre solo el servidor.
FROM node:22-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY database/herramientas/package.json database/herramientas/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY database/herramientas/package.json database/herramientas/
RUN npm ci --omit=dev -w backend && npm cache clean --force
COPY --from=compilacion /app/backend/dist backend/dist
COPY --from=compilacion /app/frontend/dist frontend/dist
COPY database database
USER node
EXPOSE 3000
CMD ["node", "backend/dist/server.js"]
