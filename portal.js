const state = {
  token: localStorage.getItem('lsc_token') || '',
  user: JSON.parse(localStorage.getItem('lsc_user') || 'null')
};

function setTabListeners() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });
}

function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('lsc_token', token);
  localStorage.setItem('lsc_user', JSON.stringify(user));
}

function clearAuth() {
  state.token = '';
  state.user = null;
  localStorage.removeItem('lsc_token');
  localStorage.removeItem('lsc_user');
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(url, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function renderJobCard(job, role) {
  const addOns = Array.isArray(job.add_ons) ? job.add_ons : [];
  return `
    <div class="job-card">
      <div class="job-head">
        <div>
          <strong>${job.customer_name || job.cleaner_name || 'Booking'} — ${job.service_type.replaceAll('_', ' ')}</strong>
          <div class="small">${job.address_line1}, ${job.postcode}</div>
        </div>
        <div class="small status-${job.status}">${job.status}</div>
      </div>
      <div class="job-meta">
        <span>${job.booking_date}</span>
        <span>${job.timeslot}</span>
        <span>${job.duration_hours}h</span>
        <span>${job.property_type}</span>
        <span>£${Number(job.quoted_price).toFixed(2)}</span>
      </div>
      <div class="job-tags">
        <span>${job.area_name || 'Launch area'}</span>
        <span>${job.bedrooms || 1} bed</span>
        <span>${job.bathrooms || 1} bath</span>
        ${addOns.map(tag => `<span>${tag.replaceAll('_', ' ')}</span>`).join('')}
      </div>
      ${job.notes ? `<div class="small">Notes: ${job.notes}</div>` : ''}
      <div class="job-actions">
        ${role === 'cleaner' && job.status === 'open' ? `<button class="btn btn-primary btn-small" onclick="acceptJob(${job.id})">Accept job</button>` : ''}
        ${(role === 'cleaner' || role === 'admin') && job.status === 'assigned' ? `<button class="btn btn-secondary btn-small" onclick="completeJob(${job.id})">Mark complete</button>` : ''}
      </div>
    </div>
  `;
}

function renderCleanerCard(cleaner) {
  return `
    <div class="job-card">
      <div class="job-head">
        <div>
          <strong>${cleaner.name}</strong>
          <div class="small">${cleaner.email} · ${cleaner.phone || 'No phone'}</div>
        </div>
        <div class="small status-${cleaner.status}">${cleaner.status}</div>
      </div>
      <div class="job-meta">
        <span>${cleaner.postcode || 'No postcode'}</span>
        <span>${cleaner.service_area || 'No area'}</span>
        <span>${cleaner.years_experience || 0} yrs</span>
        <span>${cleaner.has_kit ? 'Own kit' : 'Kit needed'}</span>
      </div>
      <div class="job-actions">
        <button class="btn btn-primary btn-small" onclick="updateCleanerStatus(${cleaner.id}, 'approved')">Approve</button>
        <button class="btn btn-secondary btn-small" onclick="updateCleanerStatus(${cleaner.id}, 'pending')">Set pending</button>
        <button class="btn btn-outline btn-small" onclick="updateCleanerStatus(${cleaner.id}, 'suspended')">Suspend</button>
      </div>
    </div>
  `;
}

async function loadDashboard() {
  if (!state.user) return;
  document.querySelector('.auth-card').classList.add('hidden');
  document.getElementById('dashboard').classList.remove('hidden');
  document.getElementById('userName').textContent = state.user.name;
  document.getElementById('userMeta').textContent = `${state.user.role} · ${state.user.email}${state.user.serviceArea ? ` · ${state.user.serviceArea}` : ''}`;

  await Promise.all([loadOpenJobs(), loadMyJobs()]);
  if (state.user.role === 'admin') {
    document.getElementById('adminPanel').classList.remove('hidden');
    await Promise.all([loadStats(), loadCleaners()]);
  }
}

async function loadStats() {
  const stats = await api('/api/admin/stats');
  const entries = [
    ['Open jobs', stats.openJobs],
    ['Assigned', stats.assignedJobs],
    ['Completed', stats.completedJobs],
    ['Approved cleaners', stats.approvedCleaners],
    ['Pending cleaners', stats.pendingCleaners],
    ['Revenue pipeline', `£${Number(stats.revenuePipeline).toFixed(0)}`]
  ];
  document.getElementById('statsGrid').innerHTML = entries.map(([label, value]) => `
    <div class="stat-card">
      <div class="small">${label}</div>
      <div class="stat-value">${value}</div>
    </div>
  `).join('');
}

async function loadOpenJobs() {
  const jobs = await api('/api/bookings/open');
  document.getElementById('openJobs').innerHTML = jobs.length ? jobs.map(job => renderJobCard(job, state.user.role)).join('') : '<div class="small">No open jobs right now.</div>';
}

async function loadMyJobs() {
  const jobs = await api('/api/bookings/my');
  document.getElementById('myJobs').innerHTML = jobs.length ? jobs.map(job => renderJobCard(job, state.user.role)).join('') : '<div class="small">No jobs yet.</div>';
}

async function loadCleaners() {
  const cleaners = await api('/api/admin/cleaners');
  document.getElementById('cleanersList').innerHTML = cleaners.length ? cleaners.map(renderCleanerCard).join('') : '<div class="small">No cleaner applications yet.</div>';
}

async function acceptJob(id) {
  await api(`/api/bookings/${id}/accept`, { method: 'POST' });
  await Promise.all([loadOpenJobs(), loadMyJobs()]);
}

async function completeJob(id) {
  await api(`/api/bookings/${id}/complete`, { method: 'POST' });
  await Promise.all([loadOpenJobs(), loadMyJobs()]);
  if (state.user.role === 'admin') await loadStats();
}

async function updateCleanerStatus(id, status) {
  await api(`/api/admin/cleaners/${id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  await Promise.all([loadCleaners(), loadStats()]);
}

window.acceptJob = acceptJob;
window.completeJob = completeJob;
window.updateCleanerStatus = updateCleanerStatus;

function initAuthForms() {
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const message = document.getElementById('loginMessage');
    message.textContent = 'Logging in...';
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      saveAuth(data.token, data.user);
      message.textContent = '';
      await loadDashboard();
    } catch (err) {
      message.textContent = err.message;
    }
  });

  document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const message = document.getElementById('registerMessage');
    message.textContent = 'Submitting application...';
    try {
      const res = await fetch('/api/auth/register-cleaner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fd.get('name'),
          email: fd.get('email'),
          phone: fd.get('phone'),
          postcode: fd.get('postcode'),
          serviceArea: fd.get('serviceArea'),
          yearsExperience: Number(fd.get('yearsExperience')),
          hasKit: fd.get('hasKit') === 'on',
          password: fd.get('password')
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Application failed');
      message.textContent = data.message;
      e.target.reset();
    } catch (err) {
      message.textContent = err.message;
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', () => {
    clearAuth();
    location.reload();
  });

  document.getElementById('refreshOpenJobs').addEventListener('click', loadOpenJobs);
  document.getElementById('refreshMyJobs').addEventListener('click', loadMyJobs);
  const refreshCleaners = document.getElementById('refreshCleaners');
  if (refreshCleaners) refreshCleaners.addEventListener('click', loadCleaners);
}

setTabListeners();
initAuthForms();
if (state.user && state.token) loadDashboard().catch(console.error);
