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

COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps ./apps
RUN npm ci
RUN npm run build

ENV NODE_ENV=production
EXPOSE 8787
CMD ["npm", "run", "start", "-w", "@vbe/server"]
