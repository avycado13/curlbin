# Use lightweight Alpine-based Node.js image
FROM node:24-alpine

# Set working directory
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@latest --activate
# Copy package files first (for better Docker layer caching)
COPY package*.json ./
COPY pnpm-lock.yaml ./



# Install only production dependencies
RUN pnpm install --frozen-lockfile --only=production && pnpm store prune

# Copy application source code
COPY src/ ./src/

# Create data directory for persistent storage
RUN mkdir -p data

# Declare volume for data persistence
VOLUME ["/app/data"]

# Switch to non-root user for security
USER node

# Expose the port the app runs on
EXPOSE 3000

# Start the application
CMD ["pnpm", "run","start"]
