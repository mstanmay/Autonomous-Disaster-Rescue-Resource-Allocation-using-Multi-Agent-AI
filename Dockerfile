# Stage 1: Build/Setup
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm install --production

# Stage 2: Production Image
FROM node:20-alpine

WORKDIR /app

# Copy only necessary files from builder
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./

# Copy application source code
COPY . .

# Expose the configured port
EXPOSE 3000

# Start the application
CMD ["node", "server.js"]
