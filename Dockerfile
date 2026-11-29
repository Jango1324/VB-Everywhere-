# Single image for @vbe/server, which also serves the built apps/kiosk and
# apps/dashboard bundles as static files (see apps/server/src/app.ts).

FROM node:20-bookworm-slim

WORKDIR /app

# apps/kiosk verifies signed bundles against this Ed25519 public key
# (apps/kiosk/src/bundle.ts) and Vite inlines VITE_* vars at build time, so
# it must be set before `npm run build`, not just at container start.
ARG VITE_BUNDLE_PUBLIC_KEY
RUN if [ -z "$VITE_BUNDLE_PUBLIC_KEY" ]; then \
      echo "ERROR: build arg VITE_BUNDLE_PUBLIC_KEY is required (apps/kiosk" >&2; \
      echo "needs it at build time to verify signed bundles). Set it as a" >&2; \
      echo "Railway service variable -- see docs/DEPLOY.md." >&2; \
      exit 1; \
    fi
ENV VITE_BUNDLE_PUBLIC_KEY=$VITE_BUNDLE_PUBLIC_KEY

# npm workspaces needs every workspace's package.json present before `npm ci`
# can link @vbe/* deps; copying only root package.json here would make npm ci
# skip installing each workspace's own dependencies.
COPY package.json package-lock.json ./
COPY packages/ir/package.json ./packages/ir/package.json
COPY packages/compiler/package.json ./packages/compiler/package.json
COPY packages/runtime-adapter/package.json ./packages/runtime-adapter/package.json
COPY packages/runtime-ref/package.json ./packages/runtime-ref/package.json
COPY apps/ide/package.json ./apps/ide/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/kiosk/package.json ./apps/kiosk/package.json
COPY apps/dashboard/package.json ./apps/dashboard/package.json
RUN npm ci
COPY . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 8787
CMD ["npm", "run", "start", "-w", "@vbe/server"]
