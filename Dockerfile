# Multi-stage Dockerfile for VVK Engineering (Node.js + React Vite)
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency files
COPY package.json tsconfig.json ./

# Install dependencies
RUN npm install

# Copy application source code
COPY . .

# Build Vite frontend and Express server
RUN npm run build

# Production Runner stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package.json ./
RUN npm install --only=production

# Copy compiled bundles from builder stage
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/uploads ./uploads

EXPOSE 3001

CMD ["node", "dist/index.js"]
