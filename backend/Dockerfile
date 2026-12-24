FROM node:22-bookworm-slim
# mongod needs libcurl; npm ci downloads the mongod binary for the in-memory database
RUN apt-get update && apt-get install -y --no-install-recommends libcurl4 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p uploads
ENV PORT=80
EXPOSE 80
CMD ["node", "server.js"]
