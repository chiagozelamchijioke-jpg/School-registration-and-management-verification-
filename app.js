import { createIcons, icons } from 'https://cdn.jsdelivr.net/npm/lucide@latest/+esm';

const API = 'https://school-pass-ai-ybleeq.puter.work';
const $ = (id) => document.getElementById(id);
const icon = () => createIcons({ icons });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (iso) => iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const STATUS = {
  Pending:  { cls: 'bg-amber-50 text-amber-700 border-amber-200',   icon: 'clock',        msg: 'Your registration is awaiting review by the school office.' },
  Approved: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: 'circle-check', msg: 'Your visit has been approved. Please show this screen at the school gate.' },
  Rejected: { cls: 'bg-red-50 text-red-700 border-red-200',         icon: 'circle-x',     msg: 'Your registration was not approved. Please contact the school office.' },
};

let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}

async function readJson(res) { try { return await res.json(); } catch { return {}; } }

// ---------- Tabs ----------
let currentTab = 'register';
function showTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden-view'));
  $('view-' + tab).classList.remove('hidden-view');
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo({ top: 0 });
  if (tab === 'admin') initAdmin();
}
document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- Registration ----------
const regForm = $('regForm');
function regErr(msg) {
  const e = $('regError');
  if (!msg) { e.classList.add('hidden'); return; }
  e.innerHTML = `<i data-lucide="circle-alert" class="w-4 h-4 mt-0.5 shrink-0"></i><span>${esc(msg)}</span>`;
  e.classList.remove('hidden'); icon();
}
regForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = {
    fullName: $('fullName').value.trim(),
    phone: $('phone').value.trim(),
    regNo: $('regNo').value.trim().toUpperCase(),
    school: $('school').value.trim(),
  };
  if (data.fullName.length < 3) return regErr('Please enter the visitor\'s full name.');
  if (!/^\+?[0-9 ()\-]{7,20}$/.test(data.phone)) return regErr('Please enter a valid phone number.');
  if (!/^[A-Z0-9][A-Z0-9\-\/\.]{2,29}$/.test(data.regNo.replace(/\s+/g, ''))) return regErr('Registration number must be 3–30 letters or numbers.');
  if (data.school.length < 2) return regErr('Please enter the school name.');
  regErr('');
  const btn = $('regSubmit'); btn.disabled = true;
  btn.querySelector('span').textContent = 'SUBMITTING…';
  try {
    const res = await fetch(API + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const out = await readJson(res);
    if (!res.ok) throw new Error(out.error || 'Could not submit. Please try again.');
    $('successReg').textContent = out.regNo;
    regForm.classList.add('hidden'); $('regSuccess').classList.remove('hidden');
    window.scrollTo({ top: 0 });
  } catch (err) {
    regErr(err.message || 'Network error. Check your connection and try again.');
  } finally {
    btn.disabled = false; btn.querySelector('span').textContent = 'SUBMIT REGISTRATION';
  }
});
$('successNew').addEventListener('click', () => {
  regForm.reset(); $('regSuccess').classList.add('hidden'); regForm.classList.remove('hidden');
});
$('successCheck').addEventListener('click', () => {
  $('statusReg').value = $('successReg').textContent;
  showTab('status'); checkStatus();
});

// ---------- Status ----------
async function checkStatus() {
  const reg = $('statusReg').value.trim().toUpperCase();
  const box = $('statusResult');
  if (!reg) { box.innerHTML = msgCard('Please enter your registration number.', 'circle-alert', 'text-red-700 bg-red-50 border-red-200'); icon(); return; }
  const btn = $('statusBtn'); btn.disabled = true;
  box.innerHTML = `<div class="py-10 flex justify-center"><i data-lucide="loader-circle" class="w-7 h-7 spin text-brand-600"></i></div>`; icon();
  try {
    const res = await fetch(API + '/status?reg=' + encodeURIComponent(reg));
    const out = await readJson(res);
    if (!res.ok) throw new Error(out.error || 'Could not check status.');
    const s = STATUS[out.status] || STATUS.Pending;
    box.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div class="p-5 text-center border-b border-slate-100">
          <div class="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Registration number</div>
          <div class="text-lg font-extrabold text-brand-900 break-all">${esc(out.regNo)}</div>
          <div class="inline-flex items-center gap-2 mt-4 px-5 py-2.5 rounded-full border text-base font-bold ${s.cls}">
            <i data-lucide="${s.icon}" class="w-5 h-5"></i>${esc(out.status)}
          </div>
          <p class="text-sm text-slate-600 mt-3">${s.msg}</p>
        </div>
        <dl class="grid grid-cols-2 text-sm">
          <div class="p-4 border-r border-slate-100"><dt class="text-[12px] text-slate-500">Submitted</dt><dd class="font-semibold mt-0.5">${fmt(out.submittedAt)}</dd></div>
          <div class="p-4"><dt class="text-[12px] text-slate-500">Reviewed</dt><dd class="font-semibold mt-0.5">${fmt(out.reviewedAt)}</dd></div>
        </dl>
      </div>`;
  } catch (err) {
    box.innerHTML = msgCard(err.message, 'search-x', 'text-slate-700 bg-white border-slate-200');
  } finally { btn.disabled = false; icon(); }
}
function msgCard(text, ic, cls) {
  return `<div class="rounded-2xl border p-4 flex gap-3 items-start text-sm ${cls}"><i data-lucide="${ic}" class="w-5 h-5 shrink-0"></i><span>${esc(text)}</span></div>`;
}
$('statusForm').addEventListener('submit', (e) => { e.preventDefault(); checkStatus(); });

// ---------- Admin ----------
let regs = [], filter = 'Pending', me = null;

function adminState(state) {
  ['adminSignedOut', 'adminDenied', 'adminLoading', 'adminDash'].forEach(id => $(id).classList.add('hidden'));
  $(state).classList.remove('hidden');
}
async function exec(path, opts = {}) {
  const res = await puter.workers.exec(API + path, opts);
  const out = await readJson(res);
  if (!res.ok) { const e = new Error(out.error || 'Request failed'); e.status = res.status; throw e; }
  return out;
}
function setHeaderUser(name) {
  const h = $('headerUser');
  if (name) { $('headerUserName').textContent = name; h.classList.remove('hidden'); h.classList.add('flex'); }
  else { h.classList.add('hidden'); h.classList.remove('flex'); }
}

async function initAdmin() {
  if (!puter.auth.isSignedIn()) { setHeaderUser(null); adminState('adminSignedOut'); return; }
  adminState('adminLoading');
  try {
    me = await exec('/admin/me');
    setHeaderUser(me.username);
    if (!me.isAdmin) { $('deniedName').textContent = '@' + me.username; adminState('adminDenied'); return; }
    adminState('adminDash');
    $('adminMgmt').classList.toggle('hidden', !me.isOwner);
    await loadRegs();
    if (me.isOwner) loadAdmins();
  } catch (err) {
    if (err.status === 401) { adminState('adminSignedOut'); return; }
    adminState('adminSignedOut'); toast(err.message);
  }
}

async function loadRegs() {
  $('regList').innerHTML = `<div class="py-10 flex justify-center"><i data-lucide="loader-circle" class="w-7 h-7 spin text-brand-600"></i></div>`; icon();
  try {
    const out = await exec('/admin/registrations');
    regs = out.registrations || [];
    renderRegs();
  } catch (err) { $('regList').innerHTML = msgCard(err.message, 'circle-alert', 'text-red-700 bg-red-50 border-red-200'); icon(); }
}

function renderRegs() {
  $('cntPending').textContent = regs.filter(r => r.status === 'Pending').length;
  $('cntApproved').textContent = regs.filter(r => r.status === 'Approved').length;
  $('cntRejected').textContent = regs.filter(r => r.status === 'Rejected').length;
  const q = $('adminSearch').value.trim().toLowerCase();
  const list = regs.filter(r => (filter === 'All' || r.status === filter) &&
    (!q || [r.fullName, r.phone, r.regNo, r.school].some(v => String(v).toLowerCase().includes(q))));
  if (!list.length) {
    $('regList').innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 py-12 text-center text-slate-500 text-sm">
      <i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2 text-slate-400"></i>No ${filter === 'All' ? '' : filter.toLowerCase() + ' '}registrations${q ? ' match your search' : ''}.</div>`;
    icon(); return;
  }
  $('regList').innerHTML = list.map(r => {
    const s = STATUS[r.status] || STATUS.Pending;
    return `
    <article class="bg-white rounded-2xl border border-slate-200 p-4">
      <div class="flex items-start gap-3">
        <div class="w-11 h-11 rounded-full bg-brand-50 text-brand-700 font-bold flex items-center justify-center shrink-0">${esc(initials(r.fullName))}</div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <h3 class="font-bold leading-tight break-words">${esc(r.fullName)}</h3>
            <span class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${s.cls}"><i data-lucide="${s.icon}" class="w-3.5 h-3.5"></i>${esc(r.status)}</span>
          </div>
          <div class="text-[13px] text-brand-700 font-semibold mt-0.5 break-all">${esc(r.regNo)}</div>
        </div>
      </div>
      <div class="mt-3 space-y-1.5 text-[13px] text-slate-600">
        <div class="flex items-center gap-2"><i data-lucide="phone" class="w-4 h-4 text-slate-400"></i><a href="tel:${esc(r.phone.replace(/[^0-9+]/g, ''))}" class="text-slate-800 font-medium">${esc(r.phone)}</a></div>
        <div class="flex items-center gap-2"><i data-lucide="school" class="w-4 h-4 text-slate-400"></i><span class="break-words">${esc(r.school)}</span></div>
        <div class="flex items-center gap-2"><i data-lucide="calendar-clock" class="w-4 h-4 text-slate-400"></i>Submitted ${fmt(r.submittedAt)}</div>
        ${r.reviewedBy ? `<div class="flex items-center gap-2"><i data-lucide="user-check" class="w-4 h-4 text-slate-400"></i>${esc(r.status)} by @${esc(r.reviewedBy)} · ${fmt(r.reviewedAt)}</div>` : ''}
      </div>
      <div class="grid grid-cols-2 gap-2 mt-4">
        ${r.status !== 'Approved' ? `<button data-act="Approved" data-reg="${esc(r.regNo)}" class="act h-11 rounded-xl bg-emerald-600 active:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1.5"><i data-lucide="check" class="w-4 h-4"></i>Approve</button>` : ''}
        ${r.status !== 'Rejected' ? `<button data-act="Rejected" data-reg="${esc(r.regNo)}" class="act h-11 rounded-xl border border-red-300 text-red-700 active:bg-red-50 font-semibold flex items-center justify-center gap-1.5"><i data-lucide="x" class="w-4 h-4"></i>Reject</button>` : ''}
        ${r.status !== 'Pending' ? `<button data-act="Pending" data-reg="${esc(r.regNo)}" class="act h-11 rounded-xl border border-slate-300 text-slate-700 font-semibold flex items-center justify-center gap-1.5"><i data-lucide="rotate-ccw" class="w-4 h-4"></i>Reset</button>` : ''}
      </div>
    </article>`;
  }).join('');
  icon();
}
const initials = (n) => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

$('regList').addEventListener('click', async (e) => {
  const b = e.target.closest('.act'); if (!b) return;
  const status = b.dataset.act, regNo = b.dataset.reg;
  if (status === 'Rejected' && !confirm(`Reject registration ${regNo}?`)) return;
  b.disabled = true; b.style.opacity = .6;
  try {
    const out = await exec('/admin/decision', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regNo, status }) });
    const i = regs.findIndex(r => r.regNo === regNo);
    if (i > -1) regs[i] = out.registration;
    renderRegs(); toast(`${regNo} marked ${status}`);
  } catch (err) { toast(err.message); b.disabled = false; b.style.opacity = 1; }
});

document.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
  filter = c.dataset.f;
  document.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === c));
  renderRegs();
}));
$('adminSearch').addEventListener('input', renderRegs);
$('refreshBtn').addEventListener('click', loadRegs);

$('signInBtn').addEventListener('click', async () => {
  try { await puter.auth.signIn(); } catch (e) { /* cancelled */ }
  initAdmin();
});
document.querySelectorAll('.signOutBtn').forEach(b => b.addEventListener('click', () => {
  puter.auth.signOut(); me = null; regs = []; setHeaderUser(null); adminState('adminSignedOut');
}));

// Admin management
async function loadAdmins() {
  try {
    const out = await exec('/admin/admins');
    renderAdmins(out.owner, out.admins || []);
  } catch (err) { /* ignore */ }
}
function renderAdmins(owner, admins) {
  const rows = [];
  if (owner) rows.push(`<li class="py-2.5 flex items-center justify-between text-sm"><span class="font-medium">@${esc(owner)}</span><span class="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full">MAIN ADMIN</span></li>`);
  admins.forEach(a => rows.push(`<li class="py-2.5 flex items-center justify-between text-sm"><span class="font-medium">@${esc(a)}</span><button data-rm="${esc(a)}" class="rmAdmin text-red-600 text-[13px] font-semibold px-2 py-1">Remove</button></li>`));
  $('adminListEl').innerHTML = rows.join('');
}
$('addAdminForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = $('newAdmin').value.trim(); if (!username) return;
  try {
    await exec('/admin/admins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
    $('newAdmin').value = ''; toast('Administrator added'); loadAdmins();
  } catch (err) { toast(err.message); }
});
$('adminListEl').addEventListener('click', async (e) => {
  const b = e.target.closest('.rmAdmin'); if (!b) return;
  if (!confirm(`Remove @${b.dataset.rm} as administrator?`)) return;
  try {
    await exec('/admin/admins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: b.dataset.rm, action: 'remove' }) });
    toast('Administrator removed'); loadAdmins();
  } catch (err) { toast(err.message); }
});

// Init
icon();
if (location.hash === '#admin') showTab('admin');
else if (location.hash === '#status') showTab('status');
