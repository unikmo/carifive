FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY journey ./journey
COPY content ./content
COPY chat ./chat
COPY catalogue.json pricing.json ./
COPY index.html styles.css editorial-header.css favicon.svg robots.txt sitemap.xml home.js playbook-ui.js pdf-lib.min.js ./
COPY data/playbooks.json ./data/playbooks.json
COPY industries ./industries
COPY intake ./intake
COPY audit ./audit
COPY checklist ./checklist
COPY consulting-brief ./consulting-brief
COPY onboarding ./onboarding
COPY kit ./kit
COPY find-your-business ./find-your-business
COPY start ./start
COPY faq ./faq
COPY imprint ./imprint
COPY privacy ./privacy
COPY terms ./terms
COPY admin ./admin
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0
EXPOSE 8080
CMD ["node", "server/index.js"]
