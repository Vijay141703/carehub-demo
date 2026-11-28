(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  async function api(url, opts) {
    const r = await fetch(url, opts);
    let data = {};
    try { data = await r.json(); } catch (_) {}
    if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.');
    return data;
  }
  const post = (url, body) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  /* ---------- Warranty check ---------- */
  async function checkWarranty(serial) {
    const box = $('#warrantyResult');
    box.innerHTML = '';
    if (!serial.trim()) { box.innerHTML = '<div class="result err">Enter the serial number from your product label.</div>'; return; }
    try {
      const w = await api('/api/warranty/' + encodeURIComponent(serial.trim()));
      const cls = w.active ? 'ok' : 'warn';
      box.innerHTML = `
        <div class="result ${cls}">
          <h3>${w.active ? 'Covered by warranty' : 'Warranty expired'}</h3>
          <div>${esc(w.product)}</div>
          <dl>
            <dt>Purchased</dt><dd>${fmtDate(w.purchaseDate)}</dd>
            <dt>${w.active ? 'Valid until' : 'Expired on'}</dt><dd>${fmtDate(w.expiryDate)}</dd>
            <dt>${w.active ? 'Days left' : 'Days since expiry'}</dt><dd>${w.active ? w.daysLeft : w.daysExpired}</dd>
          </dl>
          <button class="btn" type="button" id="goClaim">${w.active ? 'Raise a claim' : 'Get a repair estimate'}</button>
        </div>`;
      $('#goClaim').addEventListener('click', () => { $('#c-serial').value = w.serial; location.hash = '#claim'; $('#c-issue').focus({ preventScroll: true }); });
    } catch (e) {
      box.innerHTML = `<div class="result err">${esc(e.message)}</div>`;
    }
  }
  $('#warrantyForm').addEventListener('submit', (e) => { e.preventDefault(); checkWarranty($('#serial').value); });
  document.querySelectorAll('[data-serial]').forEach((b) => b.addEventListener('click', () => { $('#serial').value = b.dataset.serial; checkWarranty(b.dataset.serial); }));

  /* ---------- Claim form + photo pre-check ---------- */
  function resizeImage(file, max = 1024) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const url = c.toDataURL('image/jpeg', 0.8);
        resolve({ url, base64: url.split(',')[1] });
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  $('#c-photo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    const box = $('#photoResult');
    if (!f) { box.innerHTML = ''; return; }
    try {
      const { url, base64 } = await resizeImage(f);
      box.innerHTML = `<img src="${url}" alt="Your uploaded photo"><span>Checking photo…</span>`;
      const r = await post('/api/analyze-photo', { image: base64, mediaType: 'image/jpeg' });
      box.querySelector('span').textContent = r.summary;
    } catch (_) {
      box.textContent = 'Could not read that image. Try a JPG or PNG.';
    }
  });

  $('#claimForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('#claimResult');
    const btn = e.target.querySelector('button[type=submit]');
    const body = Object.fromEntries(new FormData(e.target).entries());
    delete body.undefined;
    btn.disabled = true; out.innerHTML = '';
    try {
      const r = await post('/api/claims', body);
      out.innerHTML = `
        <div class="result ${r.chargeable ? 'warn' : 'ok'}">
          <h3>Claim ${esc(r.claim.id)} registered</h3>
          <div>${r.chargeable ? 'This product is out of warranty, so the repair is chargeable. We will share an estimate before starting.' : 'Covered by warranty. Pickup will be scheduled within 24 hours.'}</div>
          <button class="btn" type="button" id="trackNow">Track this claim</button>
        </div>`;
      $('#trackNow').addEventListener('click', () => { $('#claimId').value = r.claim.id; location.hash = '#track'; trackClaim(r.claim.id); });
      e.target.reset(); $('#photoResult').innerHTML = '';
    } catch (err) {
      out.innerHTML = `<div class="result err">${esc(err.message)}</div>`;
    } finally { btn.disabled = false; }
  });

  /* ---------- Track ---------- */
  async function trackClaim(id) {
    const box = $('#trackResult');
    box.innerHTML = '';
    if (!id.trim()) { box.innerHTML = '<div class="result err">Enter a claim ID such as CLM-1001.</div>'; return; }
    try {
      const c = await api('/api/claims/' + encodeURIComponent(id.trim()));
      box.innerHTML = `
        <div class="result ${c.stage === c.stages.length - 1 ? 'ok' : ''}">
          <h3>${esc(c.id)}: ${esc(c.status)}</h3>
          <div>${esc(c.product)} – ${esc(c.issue)}</div>
          <ul class="timeline">
            ${c.stages.map((s, i) => `<li class="${i < c.stage ? 'done' : i === c.stage ? 'now' : ''}">${esc(s)}</li>`).join('')}
          </ul>
          <small>Target resolution: ${fmtDate(c.slaDue)}</small>
        </div>`;
    } catch (e) {
      box.innerHTML = `<div class="result err">${esc(e.message)}</div>`;
    }
  }
  $('#trackForm').addEventListener('submit', (e) => { e.preventDefault(); trackClaim($('#claimId').value); });
  document.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => { $('#claimId').value = b.dataset.claim; trackClaim(b.dataset.claim); }));

  /* ---------- Centers ---------- */
  $('#centerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = $('#centerResult');
    try {
      const r = await api('/api/centers?pincode=' + encodeURIComponent($('#pin').value.trim()));
      box.innerHTML = r.centers.length
        ? r.centers.map((c) => `<div class="center-item"><strong>${esc(c.name)}</strong><span>${esc(c.address)}, ${esc(c.city)} ${esc(c.pincode)}</span><span>${esc(c.phone)} · ${esc(c.hours)}</span></div>`).join('')
        : '<div class="result warn">No service center found near that pincode in the demo data.</div>';
    } catch (err) {
      box.innerHTML = `<div class="result err">${esc(err.message)}</div>`;
    }
  });

  /* ---------- Chatbot ---------- */
  const fab = $('#chatFab'), panel = $('#chatPanel'), log = $('#chatLog'), quick = $('#chatQuick'), input = $('#chatInput');
  const history = [];
  let greeted = false;

  function toggleChat(open) {
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
    if (open) {
      if (!greeted) {
        greeted = true;
        addMsg('bot', 'Hi! I am the CareHub assistant. I can check warranty, raise or track a claim, and find service centers. You can write in English, Tamil or Tanglish.');
        setQuick(['Check warranty', 'Track my claim', 'Find service center', 'Talk to an agent']);
      }
      input.focus();
    }
  }
  fab.addEventListener('click', () => toggleChat(panel.hidden));
  $('#chatClose').addEventListener('click', () => toggleChat(false));
  $('#openChatTop').addEventListener('click', () => toggleChat(true));

  function addMsg(role, text, html) {
    const d = document.createElement('div');
    d.className = 'msg ' + role;
    if (html) d.innerHTML = html; else d.textContent = text;
    log.appendChild(d); log.scrollTop = log.scrollHeight;
    return d;
  }
  function setQuick(items) {
    quick.innerHTML = '';
    items.forEach((t) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t; b.onclick = () => send(t); quick.appendChild(b); });
  }

  const QUICK_PROMPT = {
    'Check warranty': 'I want to check my warranty. My serial number is ',
    'Track my claim': 'Track my claim ',
    'Find service center': 'Find service center for pincode '
  };

  async function send(text) {
    text = text.trim();
    if (!text) return;
    if (QUICK_PROMPT[text]) { input.value = QUICK_PROMPT[text]; input.focus(); return; }
    addMsg('user', text);
    input.value = ''; quick.innerHTML = '';
    const typing = addMsg('bot', '', '<span class="typing"><i></i><i></i><i></i></span>');
    try {
      const r = await post('/api/chat', { message: text, history: history.slice() });
      typing.remove();
      history.push({ role: 'user', text }, { role: 'assistant', text: r.reply });
      const m = addMsg('bot', r.reply);
      if (r.action && r.action.type === 'claim') {
        const a = document.createElement('div'); a.innerHTML = `<br><a href="#claim" data-serial="${esc(r.action.serial)}">Open claim form</a>`; m.appendChild(a);
        a.querySelector('a').addEventListener('click', () => { $('#c-serial').value = r.action.serial; });
      }
      if (r.action && r.action.type === 'track') {
        const a = document.createElement('div'); a.innerHTML = `<br><a href="#track">Open full timeline</a>`; m.appendChild(a);
        a.querySelector('a').addEventListener('click', () => { $('#claimId').value = r.action.id; trackClaim(r.action.id); });
      }
      if (r.handoff) addMsg('sys', 'Human agent requested (demo: no live agent connected)');
      setQuick(r.quick && r.quick.length ? r.quick : []);
    } catch (e) {
      typing.remove();
      addMsg('bot', 'I could not reach the server. Check your connection and try again.');
    }
  }
  $('#chatForm').addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });

  /* ---------- Voice input (browser speech recognition) ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('#micBtn');
  if (!SR) { mic.hidden = true; }
  else {
    const rec = new SR();
    rec.lang = 'ta-IN'; // understands Tamil and most Tanglish; change to 'en-IN' or 'hi-IN' as needed
    rec.interimResults = false;
    rec.onresult = (ev) => { input.value = ev.results[0][0].transcript; send(input.value); };
    rec.onend = () => mic.classList.remove('on');
    rec.onerror = () => mic.classList.remove('on');
    mic.addEventListener('click', () => { try { rec.start(); mic.classList.add('on'); } catch (_) {} });
  }

  fetch('/api/health').then((r) => r.json()).then((h) => { $('#chatMode').textContent = h.ai ? 'AI-powered · English, Tamil, Tanglish' : 'Demo mode · English, Tamil, Tanglish'; }).catch(() => {});
})();
