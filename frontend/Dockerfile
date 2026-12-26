FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# the Debian image already has openssl, which makes the certificate
FROM nginx:1.27
# the template takes TRAQS_HTTPS_PORT from the environment when the server starts
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY certificate.sh /docker-entrypoint.d/40-certificate.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/40-certificate.sh && chmod +x /docker-entrypoint.d/40-certificate.sh
ENV TRAQS_HTTPS_PORT=8443
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80 443
