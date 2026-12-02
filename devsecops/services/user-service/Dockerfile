FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN addgroup -S lifelink && adduser -S lifelink -G lifelink && chown -R lifelink:lifelink /app
ENV NODE_ENV=production
EXPOSE 3001
USER lifelink
CMD ["node", "src/server.js"]
