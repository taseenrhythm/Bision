FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node . .
RUN node scripts/build.mjs && mkdir -p /app/data && chown node:node /app/data
ENV PORT=3000 BISION_DB_PATH=/app/data/bision.sqlite
USER node
EXPOSE 3000
CMD ["node","scripts/google-server.mjs"]
