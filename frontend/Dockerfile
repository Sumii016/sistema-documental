# ---------- Etapa 1: compilar el frontend ----------
FROM node:24-alpine AS construccion
WORKDIR /app
COPY package.json package-lock.json ./
# Sin scripts de instalación de terceros
RUN npm ci --ignore-scripts
COPY . .
# prebuild copia pdf.js a public/pdfjs; luego tsc + vite
RUN npm run build

# ---------- Etapa 2: Caddy sirve los archivos y hace HTTPS ----------
FROM caddy:2-alpine
COPY --from=construccion /app/dist /srv
