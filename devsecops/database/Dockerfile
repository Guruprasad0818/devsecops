FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY migrate.js ./
COPY migrations ./migrations
COPY seeds ./seeds
RUN addgroup -S lifelink && adduser -S lifelink -G lifelink && chown -R lifelink:lifelink /app
USER lifelink
CMD ["npm", "run", "migrate"]
