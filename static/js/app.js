(() => {
  const state = {
    today: '',
    dogs: [],
    logs: [],
    todayLogs: [],
    weights: [],
    reminders: [],
    memories: [],
    logTarget: 'both',
    selectedWeightDogId: null,
    memoryFilter: 'all',
    tempUnit: 'C',
    deferredInstallPrompt: null,
  };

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

  // --- Helpers ---
  const $ = (id) => document.getElementById(id);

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

  async function api(url, opts = {}) {
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // --- PWA Service Worker & Install Prompt ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    const btn = $('installAppBtn');
    if (btn) btn.style.display = 'inline-flex';
  });

  $('installAppBtn')?.addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    $('installAppBtn').style.display = 'none';
  });

  // --- Data Load ---
  async function refreshAll() {
    const data = await api('/api/overview');
    state.today = data.today;
    state.dogs = data.dogs;
    state.logs = data.logs;
    state.todayLogs = data.today_logs;
    state.weights = data.weights;
    state.reminders = data.reminders;
    state.memories = data.memories;

    if (!state.selectedWeightDogId && state.dogs.length) {
      state.selectedWeightDogId = state.dogs[0].id;
    }

    $('weightDate').value ||= state.today;
    $('remDueDate').value ||= state.today;
    $('memDate').value ||= state.today;

    renderBrandAvatars();
    renderDogCards();
    renderLogTargets();
    renderActivityFeed();
    renderWeightSection();
    renderReminders();
    renderMemories();
  }

  // --- Brand Avatars ---
  function renderBrandAvatars() {
    $('brandAvatars').innerHTML = state.dogs
      .map((d) => `<img src="${escapeHtml(d.avatar_url)}" alt="${escapeHtml(d.name)}" />`)
      .join('');
  }

  // --- Dog Profile Cards ---
  function renderDogCards() {
    const el = $('dogCards');
    el.innerHTML = state.dogs
      .map((dog) => {
        const dogToday = state.todayLogs.filter((l) => l.dog_id === dog.id);
        const catsDone = new Set(dogToday.map((l) => l.category));
        const dogWeights = state.weights.filter((w) => w.dog_id === dog.id);
        const latestW = dogWeights.length ? `${dogWeights[dogWeights.length - 1].weight_kg} kg` : 'No weigh-in';

        return `
          <div class="card dog-card">
            <img class="dog-avatar" src="${escapeHtml(dog.avatar_url)}" alt="${escapeHtml(dog.name)}" />
            <div class="dog-info">
              <h3>${escapeHtml(dog.name)}</h3>
              <p class="dog-meta">${escapeHtml(dog.breed)} · ${escapeHtml(dog.sex)} · <strong>${latestW}</strong></p>
              <p class="dog-note">${escapeHtml(dog.notes || '')}</p>
              <div class="tag-row">
                <span class="tag ${catsDone.has('meal') ? 'done' : ''}">${catsDone.has('meal') ? '✓ ' : ''}Fed</span>
                <span class="tag ${catsDone.has('walk') ? 'done' : ''}">${catsDone.has('walk') ? '✓ ' : ''}Walked</span>
                <span class="tag ${catsDone.has('wrinkle_care') ? 'done' : ''}">${catsDone.has('wrinkle_care') ? '✓ ' : ''}Wrinkles</span>
                <span class="tag">${dogToday.length} today</span>
              </div>
              <div class="dog-actions">
                <button class="btn ghost sm" type="button" data-edit-dog="${dog.id}">Edit Profile</button>
                <a class="btn ghost sm" href="/vet-report/${dog.id}" target="_blank">Vet Sheet</a>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('[data-edit-dog]').forEach((btn) => {
      btn.addEventListener('click', () => openProfileModal(Number(btn.dataset.editDog)));
    });
  }

  // --- Quick Care Log ---
  function renderLogTargets() {
    const group = $('logTargetGroup');
    const options = [{ id: 'both', label: 'Both Girls' }, ...state.dogs.map((d) => ({ id: String(d.id), label: d.name }))];
    group.innerHTML = options
      .map(
        (o) => `<button type="button" class="seg-btn ${String(state.logTarget) === o.id ? 'active' : ''}" data-target="${o.id}">${escapeHtml(o.label)}</button>`
      )
      .join('');
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.logTarget = btn.dataset.target;
        renderLogTargets();
      });
    });
  }

  function initQuickGrid() {
    const grid = $('quickLogGrid');
    grid.innerHTML = QUICK_ACTIONS.map(
      (a) => `<button type="button" class="quick-btn" data-cat="${a.category}" data-title="${escapeHtml(a.title)}">
        <strong>${escapeHtml(a.title)}</strong>
        <span>${escapeHtml(a.sub)}</span>
      </button>`
    ).join('');

    grid.querySelectorAll('.quick-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api('/api/logs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dog_id: state.logTarget,
              category: btn.dataset.cat,
              title: btn.dataset.title,
            }),
          });
          showToast(`Logged ${btn.dataset.title}`);
          await refreshAll();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }

  $('customLogForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('customLogTitle').value.trim();
    const notes = $('customLogNotes').value.trim();
    if (!title) return;
    try {
      await api('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dog_id: state.logTarget, category: 'custom', title, notes }),
      });
      $('customLogTitle').value = '';
      $('customLogNotes').value = '';
      showToast(`Logged "${title}"`);
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  function renderActivityFeed() {
    $('todayCountBadge').textContent = `${state.todayLogs.length} today`;
    const feed = $('activityFeed');
    if (!state.logs.length) {
      feed.innerHTML = '<p class="muted">No care logs yet. Tap any button above to log meals, walks, or wrinkle wipes.</p>';
      return;
    }
    feed.innerHTML = state.logs
      .map(
        (l) => `
        <div class="feed-item">
          <div class="feed-left">
            <img class="mini-avatar" src="${escapeHtml(l.dog_avatar)}" alt="" />
            <div>
              <div><strong>${escapeHtml(l.title)}</strong> · ${escapeHtml(l.dog_name)}</div>
              <div class="feed-sub">${escapeHtml(l.logged_at.replace('T', ' ').slice(0, 16))}${l.notes ? ' — ' + escapeHtml(l.notes) : ''}</div>
            </div>
          </div>
          <button class="icon-btn" type="button" title="Delete log" data-del-log="${l.id}">✕</button>
        </div>
      `
      )
      .join('');

    feed.querySelectorAll('[data-del-log]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/logs/${btn.dataset.delLog}`, { method: 'DELETE' });
        await refreshAll();
      });
    });
  }

  // --- Walk Safety Calculator ---
  async function updateWalkSafety() {
    const temp = Number($('safetyTemp').value);
    const humidity = Number($('safetyHumidity').value);
    const sun = $('safetySun').value;
    const surface = $('safetySurface').value;
    const age = $('safetyAge').value;

    $('tempReadout').textContent = `${temp} °${state.tempUnit}`;
    $('humidityReadout').textContent = `${humidity}%`;

    const qs = new URLSearchParams({
      temp: String(temp),
      unit: state.tempUnit,
      humidity: String(humidity),
      sun,
      surface,
      age_group: age,
    });
    const res = await api(`/api/safety?${qs.toString()}`);

    const badge = $('safetyBadge');
    badge.className = `safety-badge ${res.level}`;
    badge.textContent = res.label;

    const fmtTemp = (c) => (state.tempUnit === 'F' ? `${Math.round(c * 9 / 5 + 32)} °F` : `${c} °C`);
    $('safetyRiskScore').textContent = `${res.risk_score}/100`;
    $('safetyMaxMins').textContent = `${res.recommended_max_minutes} min`;
    $('safetyApparent').textContent = fmtTemp(res.apparent_temp_c);
    $('safetySurfaceTemp').textContent = fmtTemp(res.est_surface_temp_c);

    const warn = $('pavementWarning');
    if (res.pavement_warning) {
      warn.textContent = res.pavement_warning;
      warn.classList.remove('hidden');
    } else {
      warn.classList.add('hidden');
    }

    $('safetyTips').innerHTML = res.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  }

  document.querySelectorAll('[data-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.unit;
      if (next === state.tempUnit) return;
      const slider = $('safetyTemp');
      const cur = Number(slider.value);
      state.tempUnit = next;
      if (next === 'F') {
        slider.min = '20';
        slider.max = '102';
        slider.step = '1';
        slider.value = String(Math.round(cur * 9 / 5 + 32));
      } else {
        slider.min = '-5';
        slider.max = '38';
        slider.step = '0.5';
        slider.value = String(Math.round(((cur - 32) * 5 / 9) * 2) / 2);
      }
      document.querySelectorAll('[data-unit]').forEach((b) => b.classList.toggle('active', b.dataset.unit === next));
      updateWalkSafety();
    });
  });

  ['safetyTemp', 'safetyHumidity', 'safetySun', 'safetySurface', 'safetyAge'].forEach((id) => {
    $(id).addEventListener('input', updateWalkSafety);
  });

  // --- Health & Weight SVG Chart ---
  function renderWeightSection() {
    const tabs = $('weightDogTabs');
    tabs.innerHTML = state.dogs
      .map(
        (d) => `<button type="button" class="seg-btn ${d.id === state.selectedWeightDogId ? 'active' : ''}" data-wdog="${d.id}">${escapeHtml(d.name)}</button>`
      )
      .join('');
    tabs.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedWeightDogId = Number(btn.dataset.wdog);
        renderWeightSection();
      });
    });

    const dog = state.dogs.find((d) => d.id === state.selectedWeightDogId);
    const items = state.weights.filter((w) => w.dog_id === state.selectedWeightDogId);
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
      const targetLine = target
        ? `<line x1="${padL}" y1="${yFor(target).toFixed(1)}" x2="${W - padR}" y2="${yFor(target).toFixed(1)}" stroke="var(--safe)" stroke-dasharray="4 4" stroke-width="1.5" />
           <text x="${W - padR}" y="${(yFor(target) - 5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--safe)">Target ${target} kg</text>`
        : '';

      const dots = items
        .map(
          (it, idx) => `
          <circle cx="${xFor(idx).toFixed(1)}" cy="${yFor(it.weight_kg).toFixed(1)}" r="4.5" fill="var(--primary)" />
          <text x="${xFor(idx).toFixed(1)}" y="${(yFor(it.weight_kg) - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--text)">${it.weight_kg}</text>
          <text x="${xFor(idx).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--muted)">${it.recorded_on.slice(5)}</text>
        `
        )
        .join('');

      wrap.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--border)" />
          <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border)" />
          <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${maxV}</text>
          <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="10" fill="var(--muted)">${minV}</text>
          ${targetLine}
          <polyline fill="none" stroke="var(--primary)" stroke-width="2.5" points="${pts}" />
          ${dots}
        </svg>
      `;
    }

    $('weightList').innerHTML = [...items]
      .reverse()
      .map(
        (w) => `
        <div class="feed-item">
          <div><strong>${w.weight_kg.toFixed(2)} kg</strong> <span class="feed-sub">· ${escapeHtml(w.recorded_on)}${w.notes ? ' — ' + escapeHtml(w.notes) : ''}</span></div>
          <button class="icon-btn" type="button" data-del-weight="${w.id}">✕</button>
        </div>
      `
      )
      .join('');

    $('weightList').querySelectorAll('[data-del-weight]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/weights/${btn.dataset.delWeight}`, { method: 'DELETE' });
        await refreshAll();
      });
    });
  }

  $('weightForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/weights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dog_id: state.selectedWeightDogId,
          weight_kg: Number($('weightInput').value),
          recorded_on: $('weightDate').value,
          notes: $('weightNotes').value.trim(),
        }),
      });
      $('weightInput').value = '';
      $('weightNotes').value = '';
      showToast('Weigh-in saved');
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  // --- Reminders ---
  function renderReminders() {
    const sel = $('remDog');
    sel.innerHTML = `<option value="both">Both Girls</option>` + state.dogs.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');

    const activeCount = state.reminders.filter((r) => !r.completed).length;
    $('reminderCountBadge').textContent = `${activeCount} active`;

    const list = $('reminderList');
    if (!state.reminders.length) {
      list.innerHTML = '<p class="muted">No reminders scheduled.</p>';
      return;
    }

    list.innerHTML = state.reminders
      .map(
        (r) => `
        <div class="feed-item ${r.completed ? 'completed' : ''}">
          <label class="feed-left" style="cursor:pointer;">
            <input type="checkbox" ${r.completed ? 'checked' : ''} data-toggle-rem="${r.id}" />
            <div>
              <div><strong>${escapeHtml(r.title)}</strong></div>
              <div class="feed-sub">${escapeHtml(r.dog_name || 'Both Girls')} · Due ${escapeHtml(r.due_date)} · ${escapeHtml(r.category)}</div>
            </div>
          </label>
          <button class="icon-btn" type="button" data-del-rem="${r.id}">✕</button>
        </div>
      `
      )
      .join('');

    list.querySelectorAll('[data-toggle-rem]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        await api(`/api/reminders/${cb.dataset.toggleRem}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ completed: cb.checked }),
        });
        await refreshAll();
      });
    });

    list.querySelectorAll('[data-del-rem]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/reminders/${btn.dataset.delRem}`, { method: 'DELETE' });
        await refreshAll();
      });
    });
  }

  $('reminderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: $('remTitle').value.trim(),
          dog_id: $('remDog').value,
          category: $('remCategory').value,
          due_date: $('remDueDate').value,
        }),
      });
      $('remTitle').value = '';
      showToast('Reminder added');
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  // --- Memories Vault ---
  $('memPhoto').addEventListener('change', () => {
    const f = $('memPhoto').files[0];
    $('memPhotoLabel').textContent = f ? f.name : 'Take or Choose Photo';
  });

  function renderMemories() {
    $('memDog').innerHTML = `<option value="both">Both Girls</option>` + state.dogs.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');

    const fg = $('memoryFilterGroup');
    const filters = [{ id: 'all', label: 'All' }, ...state.dogs.map((d) => ({ id: String(d.id), label: d.name }))];
    fg.innerHTML = filters
      .map((f) => `<button type="button" class="seg-btn ${state.memoryFilter === f.id ? 'active' : ''}" data-mfilter="${f.id}">${escapeHtml(f.label)}</button>`)
      .join('');
    fg.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.memoryFilter = btn.dataset.mfilter;
        renderMemories();
      });
    });

    const filtered = state.memories.filter(
      (m) => state.memoryFilter === 'all' || String(m.dog_id) === state.memoryFilter || m.dog_id === null
    );

    const grid = $('memoriesGrid');
    if (!filtered.length) {
      grid.innerHTML = '<p class="muted">No photos in this filter yet.</p>';
      return;
    }

    grid.innerHTML = filtered
      .map(
        (m) => `
        <article class="memory-card">
          <img src="${escapeHtml(m.image_url)}" alt="${escapeHtml(m.title)}" loading="lazy" />
          <div class="memory-body">
            <div class="memory-top">
              <strong>${escapeHtml(m.title)}</strong>
              <button class="icon-btn" type="button" title="Delete memory" data-del-mem="${m.id}">✕</button>
            </div>
            <div class="feed-sub">${escapeHtml(m.dog_name || 'Both Girls')} · ${escapeHtml(m.taken_on)}</div>
            ${m.caption ? `<p class="muted" style="margin:4px 0 0;">${escapeHtml(m.caption)}</p>` : ''}
          </div>
        </article>
      `
      )
      .join('');

    grid.querySelectorAll('[data-del-mem]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/memories/${btn.dataset.delMem}`, { method: 'DELETE' });
        await refreshAll();
      });
    });
  }

  $('memoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('memPhoto').files[0];
    if (!file) { showToast('Choose a photo first'); return; }
    const fd = new FormData();
    fd.append('photo', file);
    fd.append('title', $('memTitle').value.trim());
    fd.append('caption', $('memCaption').value.trim());
    fd.append('dog_id', $('memDog').value);
    fd.append('taken_on', $('memDate').value);
    try {
      await api('/api/memories', { method: 'POST', body: fd });
      $('memoryForm').reset();
      $('memPhotoLabel').textContent = 'Take or Choose Photo';
      $('memDate').value = state.today;
      showToast('Photo uploaded');
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  // --- Profile Modal ---
  function openProfileModal(dogId) {
    const dog = state.dogs.find((d) => d.id === dogId);
    if (!dog) return;
    $('editDogId').value = dog.id;
    $('modalTitle').textContent = `Edit ${dog.name}`;
    $('editAvatarPreview').src = dog.avatar_url;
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
  $('profileModal').addEventListener('click', (e) => {
    if (e.target === $('profileModal')) $('profileModal').classList.add('hidden');
  });

  $('editAvatarFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dogId = $('editDogId').value;
    const fd = new FormData();
    fd.append('photo', file);
    try {
      const updated = await api(`/api/dogs/${dogId}/avatar`, { method: 'POST', body: fd });
      $('editAvatarPreview').src = updated.avatar_url;
      showToast('Portrait updated');
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  $('editDogForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const dogId = $('editDogId').value;
    try {
      await api(`/api/dogs/${dogId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: $('editName').value.trim(),
          coat: $('editCoat').value.trim(),
          birth_date: $('editBirthDate').value,
          target_weight_kg: $('editTargetWeight').value,
          vet_name: $('editVetName').value.trim(),
          vet_phone: $('editVetPhone').value.trim(),
          microchip: $('editMicrochip').value.trim(),
          allergies: $('editAllergies').value.trim(),
          notes: $('editNotes').value.trim(),
        }),
      });
      $('profileModal').classList.add('hidden');
      showToast('Profile saved');
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  // --- Phone Connect Modal ---
  async function openPhoneModal() {
    $('phoneModal').classList.remove('hidden');
    try {
      const net = await api('/api/network');
      $('phoneUrlText').textContent = net.phone_url;
    } catch {
      $('phoneUrlText').textContent = window.location.origin;
    }
  }

  $('phoneConnectBtn').addEventListener('click', openPhoneModal);
  $('closePhoneModalBtn').addEventListener('click', () => $('phoneModal').classList.add('hidden'));
  $('donePhoneModalBtn').addEventListener('click', () => $('phoneModal').classList.add('hidden'));
  $('phoneModal').addEventListener('click', (e) => {
    if (e.target === $('phoneModal')) $('phoneModal').classList.add('hidden');
  });

  $('copyPhoneUrlBtn').addEventListener('click', async () => {
    const url = $('phoneUrlText').textContent;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Phone URL copied');
    } catch {
      showToast('Select & copy the URL above');
    }
  });

  // --- Unified Desktop + Mobile Navigation ---
  function switchTab(target) {
    document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === target));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${target}`));
    if (target === 'safety') updateWalkSafety();
    if (window.innerWidth <= 768) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  if (localStorage.getItem('frenchie_hq_theme') === 'dark') {
    document.body.classList.add('dark');
  }
  $('themeToggle').addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark');
    localStorage.setItem('frenchie_hq_theme', isDark ? 'dark' : 'light');
  });

  // Init
  initQuickGrid();
  refreshAll().then(updateWalkSafety);
})();
