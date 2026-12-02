FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
RUN addgroup -S lifelink && adduser -S lifelink -G lifelink && \
    rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build --chown=lifelink:lifelink /app/dist /usr/share/nginx/html
RUN chown -R lifelink:lifelink /var/cache/nginx /var/log/nginx /usr/share/nginx/html
EXPOSE 8080
USER lifelink
CMD ["nginx", "-g", "daemon off;"]
