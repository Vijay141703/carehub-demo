require('dotenv').config();
const express = require('express');
const path = require('path');
const db = require('./data');

const app = express();
app.use(express.json({ limit: '4mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

/* ---------- helpers ---------- */
const findProduct = (s) => db.products.find((p) => p.serial.toLowerCase() === String(s || '').trim().toLowerCase());
const findClaim = (id) => db.claims.find((c) => c.id.toLowerCase() === String(id || '').trim().toLowerCase());

/* ---------- REST APIs ---------- */
app.get('/api/warranty/:serial', (req, res) => {
  const p = findProduct(req.params.serial);
  if (!p) return res.status(404).json({ error: 'Serial number not found. Check the number on the product label or invoice.' });
  res.json(db.warrantyStatus(p));
});

app.post('/api/claims', (req, res) => {
  const { serial, issue, name, phone, pincode } = req.body || {};
  const p = findProduct(serial);
  if (!p) return res.status(400).json({ error: 'Serial number not found.' });
  if (!issue || String(issue).trim().length < 5) return res.status(400).json({ error: 'Describe the issue in at least 5 characters.' });
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Enter your name.' });
  if (!/^[6-9]\d{9}$/.test(String(phone || ''))) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  if (!/^\d{6}$/.test(String(pincode || ''))) return res.status(400).json({ error: 'Enter a valid 6-digit pincode.' });

  const w = db.warrantyStatus(p);
  const claim = {
    id: 'CLM-' + (1001 + db.claims.length),
    serial: p.serial,
    issue: String(issue).trim(),
    name: String(name).trim(),
    baseStage: 0,
    createdAt: Date.now()
  };
  db.claims.push(claim);
  res.status(201).json({ claim: db.claimView(claim), warranty: w, chargeable: !w.active });
});

app.get('/api/claims/:id', (req, res) => {
  const c = findClaim(req.params.id);
  if (!c) return res.status(404).json({ error: 'Claim ID not found. Claim IDs look like CLM-1001.' });
  res.json(db.claimView(c));
});

app.get('/api/centers', (req, res) => {
  const pin = String(req.query.pincode || '').trim();
  if (!/^\d{6}$/.test(pin)) return res.status(400).json({ error: 'Enter a valid 6-digit pincode.' });
  let list = db.centers.filter((c) => c.pincode === pin);
  if (!list.length) list = db.centers.filter((c) => c.pincode.slice(0, 3) === pin.slice(0, 3));
  if (!list.length) list = db.centers.filter((c) => c.pincode[0] === pin[0]);
  res.json({ pincode: pin, centers: list });
});

/* ---------- Photo damage pre-check (Claude vision) ---------- */
app.post('/api/analyze-photo', async (req, res) => {
  const { image, mediaType } = req.body || {};
  if (!image) return res.status(400).json({ error: 'No image received.' });
  if (!API_KEY) {
    return res.json({
      demo: true,
      summary: 'AI photo check is switched off in this demo (no API key). A service agent will review the photo manually.'
    });
  }
  try {
    const out = await callClaude({
      system:
        'You pre-screen photos of consumer electronics for a warranty desk. In 3 short sentences: say what you see, whether the damage looks like physical/liquid damage or a possible manufacturing defect, and that a technician makes the final decision. Never promise coverage.',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType || 'image/jpeg', data: image } },
            { type: 'text', text: 'Pre-screen this product photo.' }
          ]
        }
      ],
      max_tokens: 300
    });
    res.json({ summary: out });
  } catch (e) {
    res.json({ demo: true, summary: 'Photo check is unavailable right now. A service agent will review the photo manually.' });
  }
});

/* ---------- Chatbot ---------- */
const TANGLISH = /\b(enna|epdi|eppadi|panna|pannunga|pannanum|venum|irukku|iruku|illa|aachu|aagala|sollunga|pannitten|nalla|seri|enga|ippo|romba|vanakkam|panni|kudunga)\b|[\u0B80-\u0BFF]/i;
const ANGRY = /(worst|useless|pathetic|cheat|fraud|waste|angry|disgusting|romba mosam|ketta|escalat|legal|consumer court)/i;

function detectIntent(m) {
  const s = m.toLowerCase();
  if (/(human|agent|person|manager|executive|call me|talk to)/.test(s)) return 'human';
  if (/clm-?\d+|track|status|progress|where is my|enga irukku|enna aachu/.test(s)) return 'track';
  if (/(service cent|centre|center|nearby|near me|nearest|address|pincode|\b\d{6}\b)/.test(s)) return 'center';
  if (/(claim|repair|raise|complaint|not working|broken|issue|problem|crack|dead|service|panna)/.test(s)) return 'claim';
  if (/(warranty|guarantee|expire|expiry|valid|cover)/.test(s)) return 'warranty';
  if (/^(hi|hello|hey|vanakkam|hii|good)/.test(s)) return 'greeting';
  return 'general';
}

function extract(message) {
  const tokens = message.split(/[^A-Za-z0-9-]+/).filter(Boolean);
  const product = tokens.map(findProduct).find(Boolean);
  const claimMatch = message.match(/CLM-?\s?(\d{4,})/i);
  const claim = claimMatch ? findClaim('CLM-' + claimMatch[1]) : null;
  const pin = (message.match(/\b\d{6}\b/) || [])[0];
  return { product, claim, pin };
}

function buildFacts(message) {
  const intent = detectIntent(message);
  const { product, claim, pin } = extract(message);
  const facts = { intent };
  const quick = [];

  if (ANGRY.test(message)) facts.escalate = true;

  if (intent === 'warranty') {
    if (product) facts.warranty = db.warrantyStatus(product);
    else facts.need = 'serial number (demo: MB2024A001)';
  } else if (intent === 'track') {
    if (claim) facts.claim = db.claimView(claim);
    else facts.need = 'claim ID like CLM-1001';
  } else if (intent === 'center') {
    if (pin) {
      let list = db.centers.filter((c) => c.pincode === pin);
      if (!list.length) list = db.centers.filter((c) => c.pincode.slice(0, 3) === pin.slice(0, 3));
      facts.centers = list.slice(0, 3);
    } else facts.need = '6-digit pincode';
  } else if (intent === 'claim') {
    if (product) {
      facts.warranty = db.warrantyStatus(product);
      facts.nextStep = 'Open the "Raise a claim" form on this page; the serial number will be pre-filled.';
    } else facts.need = 'serial number (demo: TV2024C007) to check eligibility before raising a claim';
  } else if (intent === 'human') {
    facts.handoff = true;
  }

  if (intent === 'greeting' || intent === 'general') quick.push('Check warranty', 'Track my claim', 'Find service center', 'Talk to an agent');
  return { facts, quick };
}

function templateReply(facts, ta) {
  const t = (en, tn) => (ta ? tn : en);
  if (facts.escalate)
    return t(
      'I am sorry for the trouble. I have marked this as high priority and a senior agent will call you within 30 minutes. Meanwhile, share your claim ID or serial number and I will check it right now.',
      'Inconvenience-ku romba sorry. Idha high priority-ah mark panniten, senior agent 30 nimishathula call pannuvanga. Ippo claim ID illa serial number sollunga, naan check panren.'
    );
  if (facts.handoff)
    return t('Connecting you to a human agent. Average wait time is under 2 minutes. Please share your claim ID or serial number so they have context.', 'Human agent-kitta connect panren. Wait time 2 nimishathukku kammi. Claim ID illa serial number share pannunga.');
  if (facts.need) return t('Please share your ' + facts.need + '.', 'Dayavu senju ungal ' + facts.need + ' sollunga.');
  if (facts.warranty) {
    const w = facts.warranty;
    if (w.active)
      return t(
        `${w.product} is under warranty until ${w.expiryDate} (${w.daysLeft} days left). ` + (facts.nextStep ? facts.nextStep : 'Want to raise a claim?'),
        `${w.product} warranty ${w.expiryDate} varaikkum active (${w.daysLeft} naal irukku). ` + (facts.nextStep ? 'Claim form-la serial number pre-filled-ah irukkum.' : 'Claim raise pannanuma?')
      );
    return t(
      `The warranty for ${w.product} expired on ${w.expiryDate}. Repair is still possible as a chargeable service and you get an estimate before any work starts.`,
      `${w.product} warranty ${w.expiryDate}-la mudinjiduchu. Chargeable repair pannalam, work start aagarathukku munnadi estimate kudupom.`
    );
  }
  if (facts.claim) {
    const c = facts.claim;
    return t(
      `Claim ${c.id} for ${c.product} is at "${c.status}" (step ${c.stage + 1} of ${c.stages.length}). Expected resolution: ${c.slaDue.slice(0, 10)}.`,
      `${c.id} (${c.product}) ippo "${c.status}" stage-la irukku (${c.stage + 1}/${c.stages.length}). Resolution: ${c.slaDue.slice(0, 10)}.`
    );
  }
  if (facts.centers)
    return facts.centers.length
      ? t('Nearest centers: ' + facts.centers.map((c) => `${c.name}, ${c.address} (${c.phone})`).join('; '), 'Nearest centers: ' + facts.centers.map((c) => `${c.name}, ${c.address} (${c.phone})`).join('; '))
      : t('No center found for that pincode in the demo data.', 'Andha pincode-ku demo data-la center illa.');
  return t(
    'Hi! I can check warranty, help raise a claim, track a claim, or find a service center. What would you like to do?',
    'Vanakkam! Warranty check, claim raise, claim track, service center find - edhu venum?'
  );
}

async function callClaude({ system, messages, max_tokens = 400 }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens, system, messages })
  });
  if (!r.ok) throw new Error('Claude API ' + r.status);
  const data = await r.json();
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

app.post('/api/chat', async (req, res) => {
  const message = String((req.body && req.body.message) || '').slice(0, 800).trim();
  const history = Array.isArray(req.body && req.body.history) ? req.body.history.slice(-6) : [];
  if (!message) return res.status(400).json({ error: 'Empty message' });

  const { facts, quick } = buildFacts(message);
  const ta = TANGLISH.test(message);
  let reply = templateReply(facts, ta);

  if (API_KEY) {
    try {
      const system = `You are the warranty support assistant for "CareHub" (a demo brand). Reply in the SAME language/style as the customer (English, Tamil, Tanglish, Hindi, etc.), in at most 3 short sentences, warm and clear.
Use ONLY the FACTS and POLICY below. Never invent dates, prices, coverage or claim details. If something is missing, ask for it. If facts.escalate is true, apologize and say a senior agent will call within 30 minutes. If facts.handoff is true, say you are connecting a human agent.
FACTS: ${JSON.stringify(facts)}
POLICY: ${db.policy}`;
      const msgs = history
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string')
        .map((h) => ({ role: h.role, content: h.text.slice(0, 500) }));
      while (msgs.length && msgs[0].role !== 'user') msgs.shift();
      msgs.push({ role: 'user', content: message });
      reply = (await callClaude({ system, messages: msgs })) || reply;
    } catch (e) {
      console.warn('Claude fallback used:', e.message);
    }
  }

  res.json({
    reply,
    quick,
    handoff: !!facts.handoff || !!facts.escalate,
    ai: !!API_KEY,
    action: facts.claim ? { type: 'track', id: facts.claim.id } : facts.nextStep ? { type: 'claim', serial: facts.warranty.serial } : null
  });
});

app.get('/api/health', (_req, res) => res.json({ ok: true, ai: !!API_KEY }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`CareHub running on http://localhost:${PORT}  (AI: ${API_KEY ? 'on' : 'off - template replies'})`));
