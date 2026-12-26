FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/app/data
RUN mkdir data && chown node:node data
COPY src ./src
COPY public ./public
USER node
EXPOSE 3000
CMD ["node","src/server.js"]
