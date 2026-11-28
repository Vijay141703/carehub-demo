# CareHub – Warranty Claim & Support Chatbot (Demo)

Node.js + Express backend, plain HTML/CSS/JS frontend, mock data. One folder, one deploy.

## Run locally
```bash
npm install
cp .env.example .env      # optional: add ANTHROPIC_API_KEY for AI replies + photo check
npm run dev               # http://localhost:3000
```

## Try these
- Warranty serials: MB2024A001 (active), TV2024C007 (active), AC2022H071 (expired)
- Claim IDs: CLM-1001, CLM-1002 (claims advance 1 stage per minute)
- Pincodes: 600017, 600040, 641002, 625001, 560001
- Chat: "enna warranty irukku MB2024A001", "track CLM-1001", "service center 600017", "talk to agent"

## Deploy (Render, free)
1. Push this folder to a GitHub repo.
2. render.com > New > Web Service > connect repo (it reads render.yaml).
3. Add env var ANTHROPIC_API_KEY (optional). Deploy.

## Files
- server.js – APIs + chatbot logic (facts from data, Claude only phrases the reply)
- data.js – mock products, claims, centers, warranty policy
- public/ – website (index.html, style.css, app.js)
