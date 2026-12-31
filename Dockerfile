FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN apt-get update && apt-get install -y --no-install-recommends fonts-liberation && rm -rf /var/lib/apt/lists/*
RUN npm ci --omit=dev
COPY server ./server
COPY journey ./journey
COPY content ./content
COPY chat ./chat
COPY catalogue.json pricing.json ./
COPY index.html styles.css site-shell.css favicon.svg robots.txt sitemap.xml ./
COPY industries ./industries
COPY intake ./intake
COPY audit ./audit
COPY checklist ./checklist
COPY consulting-brief ./consulting-brief
COPY onboarding ./onboarding
COPY kit ./kit
COPY find-your-business ./find-your-business
COPY start ./start
COPY activate ./activate
COPY faq ./faq
COPY imprint ./imprint
COPY privacy ./privacy
COPY terms ./terms
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0
EXPOSE 8080
CMD ["node", "server/index.js"]
