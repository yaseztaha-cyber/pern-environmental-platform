FROM node:20-alpine

RUN addgroup -g 1001 -S pern && \
    adduser -S pern -u 1001 -G pern

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY agent.js ./

USER pern

EXPOSE 9090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:9090/health || exit 1

CMD ["node", "agent.js"]
