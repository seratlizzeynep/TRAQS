FROM node:22-slim
WORKDIR /app
COPY package.json ./
COPY src src
COPY test test
ENV HOST=0.0.0.0 PORT=8001
EXPOSE 8001
USER node
CMD ["node", "src/server.js"]
