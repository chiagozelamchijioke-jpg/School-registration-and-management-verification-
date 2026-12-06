// School Registration backend: core registration and school administration; no trials or payments.
const P = 'spass:';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
const normReg = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
const REG_RE = /^[A-Z0-9][A-Z0-9\-\/\.]{2,29}$/;

// No subscription prices or plan tiers are configured yet.
// The owner will set payment details later; this backend never invents an amount.

async function getOwner() {
  try {
    const u = me.puter.getUser ? await me.puter.getUser() : await me.puter.auth.getUser();
    return u || null;
  } catch (e) {
    try { return await me.puter.auth.getUser(); } catch (e2) { return null; }
  }
}

async function identify(user) {
  if (!user || !user.puter) return null;
  try {
    const u = await user.puter.getUser();
    if (!u || !u.uuid) return null;
    return u;
  } catch (e) { return null; }
}

async function adminCheck(user) {
  const u = await identify(user);
  if (!u) return { error: json({ error: 'Please sign in as a school administrator.' }, 401) };
  const owner = await getOwner();
  const isOwner = !!(owner && owner.uuid && owner.uuid === u.uuid);
  const admins = (await me.puter.kv.get(P + 'admins')) || [];
  const isAdmin = isOwner || admins.some(a => a.toLowerCase() === String(u.username || '').toLowerCase());
  return { u, isOwner, isAdmin, admins, ownerName: owner && owner.username };
}


// ---------- School access: no trials, subscriptions, payments, or expiry ----------
// Admin access remains available unless the owner removes the admin account.
const schoolKeyFromName = (name) => clean(name, 100).toLowerCase()
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const usernameKey = (username) => String(username || '').toLowerCase();

async function getSchoolForAdmin(username) {
  const slug = await me.puter.kv.get(P + 'admin-school:' + usernameKey(username));
  if (!slug) return null;
  return await me.puter.kv.get(P + 'school:' + slug) || null;
}

function schoolAccessState(school) {
  return {
    schoolId: school && school.id,
    schoolName: school && school.name,
    access: 'unlimited',
    canUseAdmin: true,
    timeLimited: false,
    trialStartedAt: null,
    trialEndsAt: null,
    subscription: null,
    remainingMs: null,
    remainingDays: null,
  };
}

async function schoolAccessCheck(c) {
  if (!c || !c.isAdmin) return { error: json({ error: 'Your account is not authorized to use school administration.' }, 403) };
  if (c.isOwner) return { ownerBypass: true, access: { access: 'owner', canUseAdmin: true, timeLimited: false } };
  const school = await getSchoolForAdmin(c.u.username);
  if (!school) return { error: json({ error: 'Your school administrator account has not been linked to a school yet.', code: 'SCHOOL_LINK_REQUIRED' }, 403) };
  return { school, access: schoolAccessState(school) };
}

// ---------- Public routes ----------
router.post('/register', async ({ request }) => {
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Invalid request.' }, 400); }
  const fullName = clean(body.fullName, 80);
  const phone = clean(body.phone, 20);
  const school = clean(body.school, 100);
  const regNo = normReg(body.regNo);
  if (fullName.length < 3) return json({ error: 'Please enter your full name.' }, 400);
  if (!/^\+?[0-9 ()\-]{7,20}$/.test(phone)) return json({ error: 'Please enter a valid phone number.' }, 400);
  if (!REG_RE.test(regNo)) return json({ error: 'Registration number must be 3–30 letters or numbers (dashes, slashes and dots allowed).' }, 400);
  if (school.length < 2) return json({ error: 'Please enter the school name.' }, 400);

  const key = P + 'reg:' + regNo;
  const existing = await me.puter.kv.get(key);
  if (existing) return json({ error: 'This registration number has already been submitted. Use Check Status to see its progress.' }, 409);

  const record = {
    regNo, fullName, phone, school,
    status: 'Pending',
    submittedAt: new Date().toISOString(),
    reviewedAt: null, reviewedBy: null
  };
  await me.puter.kv.set(key, record);
  return { ok: true, regNo, status: 'Pending', submittedAt: record.submittedAt };
});

router.get('/status', async ({ request }) => {
  const regNo = normReg(new URL(request.url).searchParams.get('reg'));
  if (!REG_RE.test(regNo)) return json({ error: 'Please enter a valid registration number.' }, 400);
  const r = await me.puter.kv.get(P + 'reg:' + regNo);
  if (!r) return json({ error: 'No registration found with that number.' }, 404);
  // Only non-personal information is returned publicly.
  return { regNo: r.regNo, status: r.status, submittedAt: r.submittedAt, reviewedAt: r.reviewedAt };
});

// Payments are handled manually outside the app. No payment or plan endpoints are enabled.

// ---------- School/admin linking (no trial or subscription) ----------
// Legacy route retained for compatibility with older frontends: it only links
// the signed-in school admin to a school and never starts a countdown.
router.post('/admin/trial/start', async ({ request, user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  if (!c.isAdmin) return json({ error: 'Your account is not authorized.' }, 403);
  if (c.isOwner) return { ok: true, access: 'owner', canUseAdmin: true, timeLimited: false };
  const body = await request.json().catch(() => ({}));
  const schoolName = clean(body.schoolName, 100);
  const slug = schoolKeyFromName(schoolName);
  if (schoolName.length < 2 || !slug) return json({ error: 'Enter the full school name.' }, 400);
  const existingSlug = await me.puter.kv.get(P + 'admin-school:' + usernameKey(c.u.username));
  if (existingSlug && existingSlug !== slug) return json({ error: 'Your administrator account is already linked to another school. Contact the platform owner.' }, 409);
  let school = await me.puter.kv.get(P + 'school:' + slug);
  if (!school) school = { id: slug, name: schoolName, createdAt: new Date().toISOString() };
  await me.puter.kv.set(P + 'school:' + slug, school);
  await me.puter.kv.set(P + 'admin-school:' + usernameKey(c.u.username), slug);
  return { ok: true, ...schoolAccessState(school) };
});

router.post('/admin/school-admins', async ({ request, user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  if (!c.isOwner) return json({ error: 'Only the platform owner can link administrators to a school.' }, 403);
  const body = await request.json().catch(() => ({}));
  const username = clean(body.username, 60).replace(/^@/, '');
  const schoolName = clean(body.schoolName, 100);
  const slug = schoolKeyFromName(schoolName);
  if (!/^[A-Za-z0-9_\-.]{2,60}$/.test(username)) return json({ error: 'Enter a valid Puter username.' }, 400);
  if (!slug) return json({ error: 'Enter the school name.' }, 400);
  const admins = (await me.puter.kv.get(P + 'admins')) || [];
  if (!admins.some(a => a.toLowerCase() === username.toLowerCase())) return json({ error: 'Add this username as an authorized administrator first.' }, 400);
  let school = await me.puter.kv.get(P + 'school:' + slug);
  if (!school) school = { id: slug, name: schoolName, createdAt: new Date().toISOString() };
  await me.puter.kv.set(P + 'school:' + slug, school);
  await me.puter.kv.set(P + 'admin-school:' + usernameKey(username), slug);
  return { ok: true, username, schoolName: school.name, ...schoolAccessState(school) };
});

// Legacy status endpoint: reports unlimited access and never returns a countdown.
router.get('/admin/trial', async ({ user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  if (!c.isAdmin) return json({ error: 'Your account is not authorized.' }, 403);
  if (c.isOwner) return { access: 'owner', canUseAdmin: true, timeLimited: false, remainingDays: null };
  const school = await getSchoolForAdmin(c.u.username);
  if (!school) return json({ error: 'School administrator account is not linked to a school.', code: 'SCHOOL_LINK_REQUIRED' }, 404);
  return schoolAccessState(school);
});

// ---------- Admin routes (require puter.workers.exec) ----------
router.get('/admin/me', async ({ user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  const school = c.isOwner ? null : await getSchoolForAdmin(c.u.username);
  return {
    username: c.u.username, isAdmin: c.isAdmin, isOwner: c.isOwner,
    access: c.isOwner ? { access: 'owner', canUseAdmin: true, timeLimited: false } : school ? schoolAccessState(school) : { access: 'not_linked', canUseAdmin: true, timeLimited: false }
  };
});

router.get('/admin/registrations', async ({ user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  const access = await schoolAccessCheck(c);
  if (access.error) return access.error;
  const items = await me.puter.kv.list(P + 'reg:*', true);
  let list = (items || []).map(i => i.value).filter(Boolean);

  // School administrators can only view registrations submitted to their school.
  // The platform owner can view all schools' registrations.
  if (!c.isOwner) {
    const school = access.school;
    const schoolSlug = school && school.id;
    list = list.filter(r => schoolSlug && schoolKeyFromName(r.school) === schoolSlug);
  }

  list.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
  return { registrations: list };
});

router.post('/admin/decision', async ({ request, user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  const access = await schoolAccessCheck(c);
  if (access.error) return access.error;
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Invalid request.' }, 400); }
  const regNo = normReg(body.regNo);
  const status = body.status;
  if (!['Approved', 'Rejected', 'Pending'].includes(status)) return json({ error: 'Invalid status.' }, 400);
  const key = P + 'reg:' + regNo;
  const r = await me.puter.kv.get(key);
  if (!r) return json({ error: 'Registration not found.' }, 404);

  // Prevent a school administrator from changing another school's record.
  if (!c.isOwner) {
    const school = access.school;
    if (!school || schoolKeyFromName(r.school) !== school.id) {
      return json({ error: 'You are not allowed to update registrations for another school.' }, 403);
    }
  }

  r.status = status;
  r.reviewedAt = status === 'Pending' ? null : new Date().toISOString();
  r.reviewedBy = status === 'Pending' ? null : c.u.username;
  await me.puter.kv.set(key, r);
  return { ok: true, registration: r };
});

router.post('/admin/delete', async ({ request, user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  const access = await schoolAccessCheck(c);
  if (access.error) return access.error;
  const body = await request.json().catch(() => ({}));
  const regNo = normReg(body.regNo);
  if (!REG_RE.test(regNo)) return json({ error: 'Please provide a valid registration number.' }, 400);

  const key = P + 'reg:' + regNo;
  const record = await me.puter.kv.get(key);
  if (!record) return json({ error: 'Registration not found.' }, 404);

  // Prevent a school administrator from deleting another school's record.
  if (!c.isOwner) {
    const school = access.school;
    if (!school || schoolKeyFromName(record.school) !== school.id) {
      return json({ error: 'You are not allowed to delete registrations for another school.' }, 403);
    }
  }

  await me.puter.kv.del(key);
  return { ok: true };
});

// Payment request and subscription activation routes are intentionally disabled.

router.get('/admin/admins', async ({ user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  return { owner: c.ownerName || null, admins: c.admins };
});

router.post('/admin/admins', async ({ request, user }) => {
  const c = await adminCheck(user);
  if (c.error) return c.error;
  if (!c.isOwner) return json({ error: 'Only the main school administrator can manage administrators.' }, 403);
  const body = await request.json().catch(() => ({}));
  const username = clean(body.username, 60).replace(/^@/, '');
  if (!/^[A-Za-z0-9_\-\.]{2,60}$/.test(username)) return json({ error: 'Enter a valid Puter username.' }, 400);
  let admins = c.admins.filter(a => a.toLowerCase() !== username.toLowerCase());
  if (body.action !== 'remove') admins.push(username);
  await me.puter.kv.set(P + 'admins', admins);
  return { ok: true, admins };
});

router.get('/*path', async () => json({ error: 'Not found' }, 404));
                                                                    
