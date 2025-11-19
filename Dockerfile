FROM node:22-bookworm-slim

# Install build dependencies
RUN apt-get update && apt-get install -y \
    git \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Install pnpm
RUN npm install -g pnpm

WORKDIR /app

# Copiar archivos git
COPY .gitmodules ./

RUN git submodule update --init --recursive

# Copy package.json and pnpm-lock.yaml
COPY package.json nuxt.config.ts pnpm-lock.yaml* pnpm-workspace.yaml* ./

# Instalar dependencias
RUN pnpm install --frozen-lockfile --optional

# Copy the rest of the application
COPY . .

# Build
RUN pnpm run build

EXPOSE 3000

# Environment variables
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

# Run
CMD ["pnpm", "start"]