(() => {
  const STORAGE_KEY = 'frenchie_hq_data_v1';
  const IDB_NAME = 'frenchie_hq_media_v1';
  const IDB_STORE = 'photos';

  const QUICK_ACTIONS = [
    { category: 'meal', title: 'Breakfast', sub: 'Morning meal' },
    { category: 'meal', title: 'Dinner', sub: 'Evening meal' },
    { category: 'walk', title: 'Walk', sub: 'Outdoor stroll' },
    { category: 'wrinkle_care', title: 'Wrinkle Wipe', sub: 'Nose & chin folds' },
    { category: 'ear_care', title: 'Ear Check', sub: 'Clean & inspect' },
    { category: 'meds', title: 'Meds / Supp', sub: 'Daily dose' },
    { category: 'water', title: 'Fresh Water', sub: 'Bowl refill' },
    { category: 'treat', title: 'Treat', sub: 'Good girl snack' },
  ];

  const $ = (id) => document.getElementById(id);
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const nowISO = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const addDaysISO = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- IndexedDB for full-res uploaded camera photos ---
  const objectUrlCache = new Map();

  function openMediaDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function savePhotoBlob(key, blob) {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(key, url);
    return `idb://${key}`;
  }

  async function resolvePhotoUrl(ref) {
    if (!ref || !ref.startsWith('idb://')) return ref;
    const key = ref.slice(6);
    if (objectUrlCache.has(key)) return objectUrlCache.get(key);
    try {
      const db = await openMediaDb();
      const blob = await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (blob) {
        const url = URL.createObjectURL(blob);
        objectUrlCache.set(key, url);
        return url;
      }
    } catch {}
    return '/uploads/duo-original.jpg';
  }

  async function compressImageFile(file, square = false) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(async () => {
      const img = new Image();
      img.src = URL.createObjectURL(file);
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
      return img;
    });
    const sw = bitmap.width;
    const sh = bitmap.height;
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    if (square) {
      const side = Math.min(sw, sh);
      c.width = 480;
      c.height = 480;
      ctx.drawImage(bitmap, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, 480, 480);
    } else {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      c.width = Math.round(sw * scale);
      c.height = Math.round(sh * scale);
      ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    }
    return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/jpeg', 0.86));
  }

  // --- Local-First Store ---
  function createDefaultData() {
    const t = todayISO();
    return {
      nextId: 20,
      dogs: [
        {
          id: 1,
          name: 'Fawn Girl',
          sex: 'Female',
          breed: 'French Bulldog',
          coat: 'Fawn',
          birth_date: '',
          target_weight_kg: 10.5,
          microchip: '',
          vet_name: '',
          vet_phone: '',
          allergies: 'Tap Edit Profile to add food or skin sensitivities',
          notes: 'Rename me anytime! Foreground star with the signature underbite.',
          avatar_url: '/uploads/girl-1.jpg',
        },
        {
          id: 2,
          name: 'Black & Tan Girl',
          sex: 'Female',
          breed: 'French Bulldog',
          coat: 'Black & Tan',
          birth_date: '',
          target_weight_kg: 9.8,
          microchip: '',
          vet_name: '',
          vet_phone: '',
          allergies: 'Tap Edit Profile to add food or skin sensitivities',
          notes: 'Rename me anytime! Watchful co-pilot with tan eyebrow markings.',
          avatar_url: '/uploads/girl-2.jpg',
        },
      ],
      logs: [],
      weights: [
        { id: 1, dog_id: 1, weight_kg: 10.6, recorded_on: addDaysISO(-28), notes: 'Baseline weigh-in' },
        { id: 2, dog_id: 1, weight_kg: 10.5, recorded_on: t, notes: 'Current check' },
        { id: 3, dog_id: 2, weight_kg: 9.7, recorded_on: addDaysISO(-28), notes: 'Baseline weigh-in' },
        { id: 4, dog_id: 2, weight_kg: 9.8, recorded_on: t, notes: 'Current check' },
      ],
      reminders: [
        { id: 1, dog_id: null, title: 'Weekly facial fold & wrinkle wipe', category: 'grooming', due_date: addDaysISO(2), completed: false, notes: 'Keep nose ropes and chin folds dry.' },
        { id: 2, dog_id: null, title: 'Monthly flea, tick & worming preventative', category: 'meds', due_date: addDaysISO(10), completed: false, notes: 'Confirm weights before dosing.' },
        { id: 3, dog_id: 1, title: 'Dental & gum check', category: 'vet', due_date: addDaysISO(21), completed: false, notes: '' },
        { id: 4, dog_id: 2, title: 'Ear clean & paw balm check', category: 'grooming', due_date: addDaysISO(5), completed: false, notes: '' },
      ],
      memories: [
        {
          id: 1,
          dog_id: null,
          title: 'Both Girls Checking In',
          caption: 'Original photo that started Frenchie HQ.',
          image_url: '/uploads/duo-original.jpg',
          taken_on: t,
        },
      ],
    };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    const initial = createDefaultData();
    saveData(initial);
    return initial;
  }

  function saveData(d) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
  }

  let db = loadData();
  const ui = {
    logTarget: 'both',
    selectedWeightDogId: db.dogs[0]?.id || 1,
    memoryFilter: 'all',
    tempUnit: 'C',
    deferredInstallPrompt: null,
  };

  const nextId = () => {
    db.nextId = (db.nextId || 100) + 1;
    return db.nextId;
  };

  // --- Brachycephalic Walk Safety Engine (100% offline!) ---
  function evaluateWalkSafety(tempC, humidity, sun, surface, ageGroup) {
    humidity = Math.max(0, Math.min(100, humidity));
    let humPenalty = 0;
    if (tempC >= 18 && humidity > 50) {
      humPenalty = ((humidity - 50) / 50) * (tempC - 17) * 0.42;
    }
    const sunBonus = { shade: 0, partly_sunny: 2.2, direct_sun: 4.8 }[sun] ?? 2.2;
    const apparentC = Math.round((tempC + humPenalty + sunBonus * 0.45) * 10) / 10;

    let surfaceOffset = 10;
    if (surface === 'grass') surfaceOffset = 0;
    else if (surface === 'shaded_path') surfaceOffset = 3;
    else if (surface === 'asphalt') {
      surfaceOffset = { shade: 4, partly_sunny: 13, direct_sun: 23 }[sun] ?? 13;
    }
    const estSurfaceC = Math.round((tempC + surfaceOffset) * 10) / 10;

    if (tempC < 2) {
      const coldRisk = Math.min(75, Math.round((2 - tempC) * 6.5));
      return {
        level: coldRisk < 45 ? 'caution' : 'high_risk',
        label: coldRisk < 45 ? 'Chilly — Coat Recommended' : 'Too Cold for Long Walks',
        risk_score: coldRisk,
        recommended_max_minutes: coldRisk < 45 ? 20 : 10,
        apparent_temp_c: Math.round(tempC * 10) / 10,
        est_surface_temp_c: Math.round(tempC * 10) / 10,
        pavement_warning: 'Watch for rock salt & ice on paw pads; rinse paws after.',
        tips: [
          'Frenchies have short single coats — put a fleece or coat on both girls.',
          'Keep walks brisk and dry off belly and paw pads when back inside.',
          'Watch for shivering or lifting paws off cold concrete.',
        ],
      };
    }

    let score = 10;
    if (apparentC <= 16) score = 10;
    else if (apparentC <= 20) score = 15 + (apparentC - 16) * 5;
    else if (apparentC <= 24) score = 35 + (apparentC - 20) * 8.5;
    else if (apparentC <= 28) score = 69 + (apparentC - 24) * 6.5;
    else score = 95 + Math.min(5, (apparentC - 28) * 2);

    if (ageGroup === 'puppy' || ageGroup === 'senior') score += 9;
    if (estSurfaceC >= 48) score += 12;
    const riskScore = Math.max(0, Math.min(100, Math.round(score)));

    let level = 'safe', label = 'Great Walk Conditions', maxMins = ageGroup === 'adult' ? 35 : 25;
    if (riskScore >= 82) { level = 'danger'; label = 'Do Not Walk — Potty Breaks Only'; maxMins = 3; }
    else if (riskScore >= 62) { level = 'high_risk'; label = 'High Overheating Risk'; maxMins = 8; }
    else if (riskScore >= 35) { level = 'caution'; label = 'Short Shady Walks Only'; maxMins = ageGroup === 'adult' ? 18 : 12; }

    let pavementWarning = null;
    if (estSurfaceC >= 50) pavementWarning = `Burn hazard (~${Math.round(estSurfaceC)}°C surface). Use the 5-second back-of-hand test and stay on grass.`;
    else if (estSurfaceC >= 40) pavementWarning = `Hot pavement (~${Math.round(estSurfaceC)}°C). Stick to shaded paths or grass.`;

    const tipsMap = {
      safe: [
        'Ideal temperature range for French Bulldogs.',
        'Bring a collapsible water bowl if out longer than 20 minutes.',
        'Use a well-fitted Y-front harness instead of a neck collar to protect airways.',
      ],
      caution: [
        'Walk early morning or after sunset and keep to shaded routes.',
        'Pause if either girl\'s panting turns raspy or tongue flattens wide.',
        'Carry cool water and wet their chest/paws if they warm up.',
      ],
      high_risk: [
        'Limit outdoor time to quick shaded toilet breaks only.',
        'Pre-chill a cooling mat or damp towel inside for when they return.',
        'Swap walk energy for indoor scent games or snuffle mats.',
      ],
      danger: [
        'Skip walks completely — brachycephalic breeds can overheat in minutes.',
        'Quick shaded grass potty breaks only, then straight back to A/C or fan.',
        'Watch for heatstroke signs: bright red gums, heavy noisy breathing, drooling, wobbliness.',
      ],
    };
    const tips = [...tipsMap[level]];
    if (ageGroup === 'puppy' || ageGroup === 'senior') {
      tips.push('Extra caution applied for puppy/senior heat regulation.');
    }

    return {
      level, label, risk_score: riskScore, recommended_max_minutes: maxMins,
      apparent_temp_c: apparentC, est_surface_temp_c: estSurfaceC,
      pavement_warning: pavementWarning, tips,
    };
  }

  // --- PWA Service Worker & Install ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ui.deferredInstallPrompt = e;
    $('installAppBtn').style.display = 'inline-flex';
  });
  $('installAppBtn').addEventListener('click', async () => {
    if (!ui.deferredInstallPrompt) return;
    ui.deferredInstallPrompt.prompt();
    await ui.deferredInstallPrompt.userChoice;
    ui.deferredInstallPrompt = null;
    $('installAppBtn').style.display = 'none';
  });

  // --- Printable Vet Summary Sheet (client-side!) ---
  async function openVetReport(dogId) {
    const dog = db.dogs.find((d) => d.id === dogId);
    if (!dog) return;
    const avatarSrc = await resolvePhotoUrl(dog.avatar_url);
    const weights = db.weights.filter((w) => w.dog_id === dogId).slice().reverse().slice(0, 12);
    const logs = db.logs.filter((l) => l.dog_id === dogId).slice(0, 20);
    const rems = db.reminders.filter((r) => !r.completed && (r.dog_id === dogId || r.dog_id === null));

    const win = window.open('', '_blank');
    if (!win) { showToast('Allow popups to open Vet Sheet'); return; }
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Vet Summary — ${escapeHtml(dog.name)}</title>
      <style>body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:740px;margin:20px auto;padding:0 16px;color:#1c1917}
      .head{display:flex;align-items:center;gap:16px;border-bottom:2px solid #eee;padding-bottom:14px;margin-bottom:18px}
      img{width:84px;height:84px;border-radius:14px;object-fit:cover}
      .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:18px}
      .box{background:#faf8f5;border:1px solid #e7e2da;border-radius:10px;padding:10px 12px}
      .lbl{font-size:11px;text-transform:uppercase;color:#78716c;margin-bottom:3px}
      table{width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px}
      th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #eee}
      button{padding:8px 14px;border-radius:8px;border:none;background:#1c1917;color:#fff;font-weight:600;cursor:pointer}
      @media print{button{display:none}}</style></head><body>
      <div style="display:flex;justify-content:flex-end;margin-bottom:10px"><button onclick="window.print()">Print / Save PDF</button></div>
      <div class="head"><img src="${escapeHtml(avatarSrc)}" alt=""><div><h1 style="margin:0 0 4px">${escapeHtml(dog.name)}</h1>
      <div style="color:#57534e">${escapeHtml(dog.breed)} · ${escapeHtml(dog.sex)} · ${escapeHtml(dog.coat || '')} · Generated ${todayISO()}</div></div></div>
      <div class="grid">
        <div class="box"><div class="lbl">Birth Date</div><strong>${escapeHtml(dog.birth_date || 'Not recorded')}</strong></div>
        <div class="box"><div class="lbl">Target Weight</div><strong>${dog.target_weight_kg || '—'} kg</strong></div>
        <div class="box"><div class="lbl">Microchip</div><strong>${escapeHtml(dog.microchip || 'Not recorded')}</strong></div>
        <div class="box"><div class="lbl">Vet Clinic</div><strong>${escapeHtml(dog.vet_name || 'Not recorded')} ${escapeHtml(dog.vet_phone || '')}</strong></div>
      </div>
      <div class="box" style="margin-bottom:16px"><div class="lbl">Allergies & Sensitivities</div><strong>${escapeHtml(dog.allergies || 'None recorded')}</strong></div>
      <h3>Weight History</h3>${weights.length ? `<table><tr><th>Date</th><th>Weight</th><th>Notes</th></tr>${weights.map((w) => `<tr><td>${escapeHtml(w.recorded_on)}</td><td><strong>${w.weight_kg.toFixed(2)} kg</strong></td><td>${escapeHtml(w.notes || '—')}</td></tr>`).join('')}</table>` : '<p>No weigh-ins yet.</p>'}
      <h3>Active Reminders</h3>${rems.length ? `<table><tr><th>Due</th><th>Task</th></tr>${rems.map((r) => `<tr><td>${escapeHtml(r.due_date)}</td><td>${escapeHtml(r.title)}</td></tr>`).join('')}</table>` : '<p>None.</p>'}
      <h3>Recent Care Logs</h3>${logs.length ? `<table><tr><th>Time</th><th>Entry</th><th>Notes</th></tr>${logs.map((l) => `<tr><td>${escapeHtml(l.logged_at.replace('T', ' '))}</td><td>${escapeHtml(l.title)}</td><td>${escapeHtml(l.notes || '—')}</td></tr>`).join('')}</table>` : '<p>No logs yet.</p>'}
      </body></html>`);
    win.document.close();
  }

  // --- Rendering ---
  async function renderAll() {
    saveData(db);
    const t = todayISO();
    $('weightDate').value ||= t;
    $('remDueDate').value ||= t;
    $('memDate').value ||= t;

    const resolvedAvatars = new Map();
    for (const d of db.dogs) {
      resolvedAvatars.set(d.id, await resolvePhotoUrl(d.avatar_url));
    }

    $('brandAvatars').innerHTML = db.dogs
      .map((d) => `<img src="${escapeHtml(resolvedAvatars.get(d.id))}" alt="${escapeHtml(d.name)}" />`)
      .join('');

    const todayLogs = db.logs.filter((l) => (l.logged_at || '').startsWith(t));

    // Dog Cards
    const dogCards = $('dogCards');
    dogCards.innerHTML = db.dogs.map((dog) => {
      const dToday = todayLogs.filter((l) => l.dog_id === dog.id);
      const cats = new Set(dToday.map((l) => l.category));
      const dWeights = db.weights.filter((w) => w.dog_id === dog.id).sort((a, b) => a.recorded_on.localeCompare(b.recorded_on));
      const latestW = dWeights.length ? `${dWeights[dWeights.length - 1].weight_kg} kg` : 'No weigh-in';
      return `
        <div class="card dog-card">
          <img class="dog-avatar" src="${escapeHtml(resolvedAvatars.get(dog.id))}" alt="${escapeHtml(dog.name)}" />
          <div class="dog-info">
            <h3>${escapeHtml(dog.name)}</h3>
            <p class="dog-meta">${escapeHtml(dog.breed)} · ${escapeHtml(dog.sex)} · <strong>${latestW}</strong></p>
            <p class="dog-note">${escapeHtml(dog.notes || '')}</p>
            <div class="tag-row">
              <span class="tag ${cats.has('meal') ? 'done' : ''}">${cats.has('meal') ? '✓ ' : ''}Fed</span>
              <span class="tag ${cats.has('walk') ? 'done' : ''}">${cats.has('walk') ? '✓ ' : ''}Walked</span>
              <span class="tag ${cats.has('wrinkle_care') ? 'done' : ''}">${cats.has('wrinkle_care') ? '✓ ' : ''}Wrinkles</span>
              <span class="tag">${dToday.length} today</span>
            </div>
            <div class="dog-actions">
              <button class="btn ghost sm" type="button" data-edit-dog="${dog.id}">Edit Profile</button>
              <button class="btn ghost sm" type="button" data-vet-dog="${dog.id}">Vet Sheet</button>
            </div>
          </div>
        </div>`;
    }).join('');

    dogCards.querySelectorAll('[data-edit-dog]').forEach((b) => b.addEventListener('click', () => openProfileModal(Number(b.dataset.editDog))));
    dogCards.querySelectorAll('[data-vet-dog]').forEach((b) => b.addEventListener('click', () => openVetReport(Number(b.dataset.vetDog))));

    // Log targets
    const ltg = $('logTargetGroup');
    const opts = [{ id: 'both', label: 'Both Girls' }, ...db.dogs.map((d) => ({ id: String(d.id), label: d.name }))];
    ltg.innerHTML = opts.map((o) => `<button type="button" class="seg-btn ${String(ui.logTarget) === o.id ? 'active' : ''}" data-target="${o.id}">${escapeHtml(o.label)}</button>`).join('');
    ltg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { ui.logTarget = b.dataset.target; renderAll(); }));

    // Activity feed
    $('todayCountBadge').textContent = `${todayLogs.length} today`;
    const feed = $('activityFeed');
    if (!db.logs.length) {
      feed.innerHTML = '<p class="muted">No care logs yet. Tap any button above to log meals, walks, or wrinkle wipes.</p>';
    } else {
      feed.innerHTML = db.logs.slice(0, 60).map((l) => {
        const d = db.dogs.find((x) => x.id === l.dog_id);
        return `
          <div class="feed-item">
            <div class="feed-left">
              <img class="mini-avatar" src="${escapeHtml(resolvedAvatars.get(l.dog_id) || '/uploads/girl-1.jpg')}" alt="" />
              <div>
                <div><strong>${escapeHtml(l.title)}</strong> · ${escapeHtml(d ? d.name : '')}</div>
                <div class="feed-sub">${escapeHtml((l.logged_at || '').replace('T', ' '))}${l.notes ? ' — ' + escapeHtml(l.notes) : ''}</div>
              </div>
            </div>
            <button class="icon-btn" type="button" data-del-log="${l.id}">✕</button>
          </div>`;
      }).join('');
      feed.querySelectorAll('[data-del-log]').forEach((b) => b.addEventListener('click', () => {
        db.logs = db.logs.filter((x) => x.id !== Number(b.dataset.delLog));
        renderAll();
      }));
    }

    renderWeights();
    renderReminders();
    await renderMemories();
  }

  function renderWeights() {
    const tabs = $('weightDogTabs');
    tabs.innerHTML = db.dogs.map((d) => `<button type="button" class="seg-btn ${d.id === ui.selectedWeightDogId ? 'active' : ''}" data-wdog="${d.id}">${escapeHtml(d.name)}</button>`).join('');
    tabs.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { ui.selectedWeightDogId = Number(b.dataset.wdog); renderWeights(); }));

    const dog = db.dogs.find((d) => d.id === ui.selectedWeightDogId);
    const items = db.weights.filter((w) => w.dog_id === ui.selectedWeightDogId).sort((a, b) => a.recorded_on.localeCompare(b.recorded_on));
    const wrap = $('weightChartWrap');

    if (!items.length) {
      wrap.innerHTML = '<p class="muted" style="margin:8px 0;">Add a weigh-in below to start plotting her weight trend.</p>';
    } else {
      const W = 460, H = 160, padL = 36, padR = 16, padT = 18, padB = 26;
      const target = dog?.target_weight_kg || null;
      const vals = items.map((i) => i.weight_kg);
      if (target) vals.push(target);
      const minV = Math.floor((Math.min(...vals) - 0.6) * 2) / 2;
      const maxV = Math.ceil((Math.max(...vals) + 0.6) * 2) / 2;
      const span = Math.max(1, maxV - minV);
      const xFor = (idx) => (items.length === 1 ? (padL + W - padR) / 2 : padL + (idx / (items.length - 1)) * (W - padL - padR));
      const yFor = (v) => padT + (1 - (v - minV) / span) * (H - padT - padB);
      const pts = items.map((it, idx) => `${xFor(idx).toFixed(1)},${yFor(it.weight_kg).toFixed(1)}`).join(' ');
      const targetLine = target ? `<line x1="${padL}" y1="${yFor(target).toFixed(1)}" x2="${W - padR}" y2="${yFor(target).toFixed(1)}" stroke="var(--safe)" stroke-dasharray="4 4" stroke-width="1.5" /><text x="${W - padR}" y="${(yFor(target) - 5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--safe)">Target ${target} kg</text>` : '';
      const dots = items.map((it, idx) => `<circle cx="${xFor(idx).toFixed(1)}" cy="${yFor(it.weight_kg).toFixed(1)}" r="4.5" fill="var(--primary)" /><text x="${xFor(idx).toFixed(1)}" y="${(yFor(it.weight_kg) - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--text)">${it.weight_kg}</text><text x="${xFor(idx).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--muted)">${it.recorded_on.slice(5)}</text>`).join('');
      wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;"><line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--border)" /><line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border)" /><text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${maxV}</text><text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="var(--muted)">${minV}</text>${targetLine}<polyline fill="none" stroke="var(--primary)" stroke-width="2.5" points="${pts}" />${dots}</svg>`;
    }

    $('weightList').innerHTML = [...items].reverse().map((w) => `
      <div class="feed-item">
        <div><strong>${Number(w.weight_kg).toFixed(2)} kg</strong> <span class="feed-sub">· ${escapeHtml(w.recorded_on)}${w.notes ? ' — ' + escapeHtml(w.notes) : ''}</span></div>
        <button class="icon-btn" type="button" data-del-weight="${w.id}">✕</button>
      </div>`).join('');
    $('weightList').querySelectorAll('[data-del-weight]').forEach((b) => b.addEventListener('click', () => {
      db.weights = db.weights.filter((x) => x.id !== Number(b.dataset.delWeight));
      renderAll();
    }));
  }

  function renderReminders() {
    $('remDog').innerHTML = `<option value="both">Both Girls</option>` + db.dogs.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
    const activeCount = db.reminders.filter((r) => !r.completed).length;
    $('reminderCountBadge').textContent = `${activeCount} active`;
    const sorted = [...db.reminders].sort((a, b) => Number(a.completed) - Number(b.completed) || a.due_date.localeCompare(b.due_date));

    const list = $('reminderList');
    if (!sorted.length) { list.innerHTML = '<p class="muted">No reminders scheduled.</p>'; return; }
    list.innerHTML = sorted.map((r) => {
      const dogName = r.dog_id ? (db.dogs.find((d) => d.id === r.dog_id)?.name || 'Girl') : 'Both Girls';
      return `
        <div class="feed-item ${r.completed ? 'completed' : ''}">
          <label class="feed-left" style="cursor:pointer;">
            <input type="checkbox" ${r.completed ? 'checked' : ''} data-toggle-rem="${r.id}" />
            <div>
              <div><strong>${escapeHtml(r.title)}</strong></div>
              <div class="feed-sub">${escapeHtml(dogName)} · Due ${escapeHtml(r.due_date)} · ${escapeHtml(r.category)}</div>
            </div>
          </label>
          <button class="icon-btn" type="button" data-del-rem="${r.id}">✕</button>
        </div>`;
    }).join('');

    list.querySelectorAll('[data-toggle-rem]').forEach((cb) => cb.addEventListener('change', () => {
      const r = db.reminders.find((x) => x.id === Number(cb.dataset.toggleRem));
      if (r) r.completed = cb.checked;
      renderAll();
    }));
    list.querySelectorAll('[data-del-rem]').forEach((b) => b.addEventListener('click', () => {
      db.reminders = db.reminders.filter((x) => x.id !== Number(b.dataset.delRem));
      renderAll();
    }));
  }

  async function renderMemories() {
    $('memDog').innerHTML = `<option value="both">Both Girls</option>` + db.dogs.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
    const fg = $('memoryFilterGroup');
    const filters = [{ id: 'all', label: 'All' }, ...db.dogs.map((d) => ({ id: String(d.id), label: d.name }))];
    fg.innerHTML = filters.map((f) => `<button type="button" class="seg-btn ${ui.memoryFilter === f.id ? 'active' : ''}" data-mfilter="${f.id}">${escapeHtml(f.label)}</button>`).join('');
    fg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { ui.memoryFilter = b.dataset.mfilter; renderMemories(); }));

    const filtered = db.memories
      .filter((m) => ui.memoryFilter === 'all' || String(m.dog_id) === ui.memoryFilter || m.dog_id === null)
      .sort((a, b) => b.taken_on.localeCompare(a.taken_on) || b.id - a.id);

    const grid = $('memoriesGrid');
    if (!filtered.length) { grid.innerHTML = '<p class="muted">No photos in this filter yet.</p>'; return; }

    const cards = await Promise.all(filtered.map(async (m) => {
      const src = await resolvePhotoUrl(m.image_url);
      const dogName = m.dog_id ? (db.dogs.find((d) => d.id === m.dog_id)?.name || 'Girl') : 'Both Girls';
      return `
        <article class="memory-card">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(m.title)}" loading="lazy" />
          <div class="memory-body">
            <div class="memory-top">
              <strong>${escapeHtml(m.title)}</strong>
              <button class="icon-btn" type="button" data-del-mem="${m.id}">✕</button>
            </div>
            <div class="feed-sub">${escapeHtml(dogName)} · ${escapeHtml(m.taken_on)}</div>
            ${m.caption ? `<p class="muted" style="margin:4px 0 0;">${escapeHtml(m.caption)}</p>` : ''}
          </div>
        </article>`;
    }));
    grid.innerHTML = cards.join('');
    grid.querySelectorAll('[data-del-mem]').forEach((b) => b.addEventListener('click', () => {
      db.memories = db.memories.filter((x) => x.id !== Number(b.dataset.delMem));
      renderAll();
    }));
  }

  // --- Walk Safety UI ---
  function updateWalkSafety() {
    const rawTemp = Number($('safetyTemp').value);
    const humidity = Number($('safetyHumidity').value);
    const sun = $('safetySun').value;
    const surface = $('safetySurface').value;
    const age = $('safetyAge').value;
    const tempC = ui.tempUnit === 'F' ? ((rawTemp - 32) * 5) / 9 : rawTemp;

    $('tempReadout').textContent = `${rawTemp} °${ui.tempUnit}`;
    $('humidityReadout').textContent = `${humidity}%`;

    const res = evaluateWalkSafety(tempC, humidity, sun, surface, age);
    const badge = $('safetyBadge');
    badge.className = `safety-badge ${res.level}`;
    badge.textContent = res.label;

    const fmtT = (c) => (ui.tempUnit === 'F' ? `${Math.round(c * 9 / 5 + 32)} °F` : `${c} °C`);
    $('safetyRiskScore').textContent = `${res.risk_score}/100`;
    $('safetyMaxMins').textContent = `${res.recommended_max_minutes} min`;
    $('safetyApparent').textContent = fmtT(res.apparent_temp_c);
    $('safetySurfaceTemp').textContent = fmtT(res.est_surface_temp_c);

    const warn = $('pavementWarning');
    if (res.pavement_warning) { warn.textContent = res.pavement_warning; warn.classList.remove('hidden'); }
    else warn.classList.add('hidden');
    $('safetyTips').innerHTML = res.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  }

  document.querySelectorAll('[data-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.unit;
      if (next === ui.tempUnit) return;
      const slider = $('safetyTemp');
      const cur = Number(slider.value);
      ui.tempUnit = next;
      if (next === 'F') {
        slider.min = '20'; slider.max = '102'; slider.step = '1';
        slider.value = String(Math.round(cur * 9 / 5 + 32));
      } else {
        slider.min = '-5'; slider.max = '38'; slider.step = '0.5';
        slider.value = String(Math.round(((cur - 32) * 5 / 9) * 2) / 2);
      }
      document.querySelectorAll('[data-unit]').forEach((b) => b.classList.toggle('active', b.dataset.unit === next));
      updateWalkSafety();
    });
  });
  ['safetyTemp', 'safetyHumidity', 'safetySun', 'safetySurface', 'safetyAge'].forEach((id) => $(id).addEventListener('input', updateWalkSafety));

  // --- Quick Care Buttons & Forms ---
  function initQuickGrid() {
    const grid = $('quickLogGrid');
    grid.innerHTML = QUICK_ACTIONS.map((a) => `<button type="button" class="quick-btn" data-cat="${a.category}" data-title="${escapeHtml(a.title)}"><strong>${escapeHtml(a.title)}</strong><span>${escapeHtml(a.sub)}</span></button>`).join('');
    grid.querySelectorAll('.quick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targets = ui.logTarget === 'both' ? db.dogs.map((d) => d.id) : [Number(ui.logTarget)];
        const ts = nowISO();
        targets.forEach((did) => db.logs.unshift({ id: nextId(), dog_id: did, category: btn.dataset.cat, title: btn.dataset.title, notes: '', logged_at: ts }));
        showToast(`Logged ${btn.dataset.title}`);
        renderAll();
      });
    });
  }

  $('customLogForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('customLogTitle').value.trim();
    const notes = $('customLogNotes').value.trim();
    if (!title) return;
    const targets = ui.logTarget === 'both' ? db.dogs.map((d) => d.id) : [Number(ui.logTarget)];
    const ts = nowISO();
    targets.forEach((did) => db.logs.unshift({ id: nextId(), dog_id: did, category: 'custom', title, notes, logged_at: ts }));
    $('customLogTitle').value = '';
    $('customLogNotes').value = '';
    showToast(`Logged "${title}"`);
    renderAll();
  });

  $('weightForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const w = Number($('weightInput').value);
    if (!w || w <= 0) return;
    db.weights.push({
      id: nextId(),
      dog_id: ui.selectedWeightDogId,
      weight_kg: Math.round(w * 100) / 100,
      recorded_on: $('weightDate').value || todayISO(),
      notes: $('weightNotes').value.trim(),
    });
    $('weightInput').value = '';
    $('weightNotes').value = '';
    showToast('Weigh-in saved');
    renderAll();
  });

  $('reminderForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('remTitle').value.trim();
    if (!title) return;
    const rawDog = $('remDog').value;
    db.reminders.push({
      id: nextId(),
      dog_id: rawDog === 'both' ? null : Number(rawDog),
      title,
      category: $('remCategory').value,
      due_date: $('remDueDate').value || todayISO(),
      completed: false,
      notes: '',
    });
    $('remTitle').value = '';
    showToast('Reminder added');
    renderAll();
  });

  $('memPhoto').addEventListener('change', () => {
    const f = $('memPhoto').files[0];
    $('memPhotoLabel').textContent = f ? f.name : 'Take or Choose Photo';
  });

  $('memoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('memPhoto').files[0];
    if (!file) { showToast('Choose a photo first'); return; }
    try {
      const blob = await compressImageFile(file, false);
      const ref = await savePhotoBlob(`mem-${Date.now()}`, blob);
      const rawDog = $('memDog').value;
      db.memories.unshift({
        id: nextId(),
        dog_id: rawDog === 'both' ? null : Number(rawDog),
        title: $('memTitle').value.trim() || 'New Memory',
        caption: $('memCaption').value.trim(),
        image_url: ref,
        taken_on: $('memDate').value || todayISO(),
      });
      $('memoryForm').reset();
      $('memPhotoLabel').textContent = 'Take or Choose Photo';
      $('memDate').value = todayISO();
      showToast('Photo saved to your phone');
      renderAll();
    } catch {
      showToast('Could not read photo');
    }
  });

  // --- Profile Modal ---
  async function openProfileModal(dogId) {
    const dog = db.dogs.find((d) => d.id === dogId);
    if (!dog) return;
    $('editDogId').value = dog.id;
    $('modalTitle').textContent = `Edit ${dog.name}`;
    $('editAvatarPreview').src = await resolvePhotoUrl(dog.avatar_url);
    $('editName').value = dog.name || '';
    $('editCoat').value = dog.coat || '';
    $('editBirthDate').value = dog.birth_date || '';
    $('editTargetWeight').value = dog.target_weight_kg ?? '';
    $('editVetName').value = dog.vet_name || '';
    $('editVetPhone').value = dog.vet_phone || '';
    $('editMicrochip').value = dog.microchip || '';
    $('editAllergies').value = dog.allergies || '';
    $('editNotes').value = dog.notes || '';
    $('profileModal').classList.remove('hidden');
  }

  $('closeModalBtn').addEventListener('click', () => $('profileModal').classList.add('hidden'));
  $('profileModal').addEventListener('click', (e) => { if (e.target === $('profileModal')) $('profileModal').classList.add('hidden'); });

  $('editAvatarFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dog = db.dogs.find((d) => d.id === Number($('editDogId').value));
    if (!dog) return;
    const blob = await compressImageFile(file, true);
    dog.avatar_url = await savePhotoBlob(`avatar-${dog.id}-${Date.now()}`, blob);
    $('editAvatarPreview').src = await resolvePhotoUrl(dog.avatar_url);
    showToast('Portrait updated');
    renderAll();
  });

  $('editDogForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const dog = db.dogs.find((d) => d.id === Number($('editDogId').value));
    if (!dog) return;
    dog.name = $('editName').value.trim() || dog.name;
    dog.coat = $('editCoat').value.trim();
    dog.birth_date = $('editBirthDate').value;
    dog.target_weight_kg = $('editTargetWeight').value ? Number($('editTargetWeight').value) : null;
    dog.vet_name = $('editVetName').value.trim();
    dog.vet_phone = $('editVetPhone').value.trim();
    dog.microchip = $('editMicrochip').value.trim();
    dog.allergies = $('editAllergies').value.trim();
    dog.notes = $('editNotes').value.trim();
    $('profileModal').classList.add('hidden');
    showToast('Profile saved');
    renderAll();
  });

  // --- Backup & Restore Modal ---
  $('backupBtn').addEventListener('click', () => $('backupModal').classList.remove('hidden'));
  $('closeBackupModalBtn').addEventListener('click', () => $('backupModal').classList.add('hidden'));
  $('backupModal').addEventListener('click', (e) => { if (e.target === $('backupModal')) $('backupModal').classList.add('hidden'); });

  $('exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ exported_at: nowISO(), ...db }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `frenchie-hq-backup-${todayISO()}.json`;
    a.click();
    showToast('Backup downloaded');
  });

  $('importJsonFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.dogs)) throw new Error('Invalid backup file');
      db = {
        nextId: parsed.nextId || 100,
        dogs: parsed.dogs,
        logs: parsed.logs || [],
        weights: parsed.weights || [],
        reminders: parsed.reminders || [],
        memories: parsed.memories || [],
      };
      $('backupModal').classList.add('hidden');
      showToast('Backup restored');
      renderAll();
    } catch {
      showToast('Invalid JSON backup file');
    }
  });

  // --- Navigation & Theme ---
  function switchTab(target) {
    document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === target));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${target}`));
    if (target === 'safety') updateWalkSafety();
    if (window.innerWidth <= 768) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

  if (localStorage.getItem('frenchie_hq_theme') === 'dark') document.body.classList.add('dark');
  $('themeToggle').addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark');
    localStorage.setItem('frenchie_hq_theme', isDark ? 'dark' : 'light');
  });

  initQuickGrid();
  updateWalkSafety();
  renderAll();
})();
