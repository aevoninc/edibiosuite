# Stage 1: Build Edibio
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package configuration files
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./frontend/

# Install dependencies inside the builder stage
WORKDIR /app/frontend
RUN npm ci

# Copy application source code
COPY frontend /app/frontend

# Build Next.js application
WORKDIR /app/frontend
RUN npm run build


# Stage 2: Production runtime
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy built application standalone output and assets from builder stage
COPY --from=builder /app/frontend/.next/standalone ./
COPY --from=builder /app/frontend/.next/static ./.next/static
COPY --from=builder /app/frontend/public ./public

EXPOSE 3000

CMD ["node", "server.js"]