import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://zvypckekliurlkpkmhbw.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp2eXBja2VrbGl1cmxrcGttaGJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM2OTQ5NTcsImV4cCI6MjA5OTI3MDk1N30.LzvpZSI_jhbtaTpgVVahkgeTYiF3Q-OqEmzrKyccVmE';
const CAPTURE_ENDPOINT = 'https://signal-career-chief.lovable.app/api/capture-job-application';
const PENDING_KEY = '__signal_pending_capture_v17';

const storage = {
  getItem: async (key) => (await chrome.storage.local.get(key))[key] ?? null,
  setItem: async (key, value) => chrome.storage.local.set({ [key]: value }),
  removeItem: async (key) => chrome.storage.local.remove(key)
};

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

const clean = (value, max) => value == null ? '' : String(value).replace(/\s+/g, ' ').trim().slice(0, max);
const confidence = (value, hasCompany, hasRole) => {
  if (['high', 'medium', 'low'].includes(value)) return value;
  return hasCompany && hasRole ? 'high' : hasRole ? 'medium' : 'low';
};
const atsName = (value) => {
  const key = clean(value, 60).toLowerCase();
  const names = {
    workday: 'Workday', greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby',
    smartrecruiters: 'SmartRecruiters', icims: 'iCIMS', jobvite: 'Jobvite',
    bamboohr: 'BambooHR', successfactors: 'SAP SuccessFactors', oracle: 'Oracle',
    eightfold: 'Eightfold', phenom: 'Phenom', teamtailor: 'Teamtailor',
    recruitee: 'Recruitee', linkedin: 'LinkedIn', indeed: 'Indeed', web: 'Web'
  };
  return names[key] || clean(value, 60) || null;
};

function buildRequest(payload = {}) {
  const company = clean(payload.company ?? payload.company_name ?? payload.companyName, 200);
  const role = clean(payload.role ?? payload.job_title ?? payload.jobTitle ?? payload.title, 200);
  const description = clean(payload.original_job_description ?? payload.job_description ?? payload.jobDescription ?? payload.description, 40000);
  const sourcePlatform = payload.ats_provider ?? payload.source ?? 'web';
  const request = {
    company,
    role,
    location: clean(payload.location, 200),
    job_url: clean(payload.job_url ?? payload.source_url ?? payload.sourceUrl ?? payload.url, 2000) || null,
    job_id: clean(payload.job_id ?? payload.external_job_id ?? payload.externalJobId, 200) || null,
    salary: clean(payload.salary ?? payload.compensation_text ?? payload.compensationText ?? payload.compensation, 200) || null,
    original_job_description: description || null,
    source: clean(payload.source ?? payload.referral_source, 120) || 'Chrome extension',
    ats_provider: atsName(sourcePlatform),
    submission_confirmed: payload.submission_confirmed === true || payload.trigger === 'submission_confirmation',
    capture_confidence: confidence(payload.capture_confidence, Boolean(company), Boolean(role)),
    capture_evidence: {
      ...(payload.capture_evidence && typeof payload.capture_evidence === 'object' ? payload.capture_evidence : {}),
      page_title: clean(payload.page_title ?? payload.pageTitle ?? payload.capture_evidence?.page_title, 500),
      trigger: clean(payload.trigger, 80) || 'manual_capture',
      parsed_text_length: description.length,
      source_platform: clean(sourcePlatform, 60)
    },
    captured_at: payload.captured_at ?? payload.capturedAt ?? new Date().toISOString()
  };
  for (const [key, value, max] of [
    ['work_arrangement', payload.work_arrangement ?? payload.workArrangement, 60],
    ['date_posted', payload.date_posted ?? payload.datePosted, 60],
    ['employment_type', payload.employment_type ?? payload.employmentType, 60],
    ['department', payload.department, 200],
    ['seniority', payload.seniority, 60]
  ]) {
    const normalized = clean(value, max);
    if (normalized) request[key] = normalized;
  }
  return request;
}

async function capture(payload) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('SIGN_IN_REQUIRED');
  const body = buildRequest(payload);
  if (!body.company || !body.role) {
    const missing = [!body.company && 'company', !body.role && 'role'].filter(Boolean).join(' and ');
    throw new Error(`Signal could not automatically identify the ${missing} on this page.`);
  }
  const response = await fetch(CAPTURE_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${session.access_token}`
    },
    body: JSON.stringify(body)
  });
  const raw = await response.text();
  let result = {};
  try { result = raw ? JSON.parse(raw) : {}; } catch { result = { message: raw }; }
  if (!response.ok) {
    const fieldErrors = result?.errors?.fieldErrors;
    const details = fieldErrors && Object.keys(fieldErrors).length
      ? Object.entries(fieldErrors).map(([field, errors]) => `${field}: ${[].concat(errors).join(', ')}`).join('; ')
      : null;
    throw new Error(details || result.error || result.message || `Capture failed (${response.status})`);
  }
  return result;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message.type === 'AUTH_STATUS') {
      const { data: { session } } = await supabase.auth.getSession();
      return { ok: true, user: session?.user ?? null };
    }
    if (message.type === 'SIGN_IN') {
      const { data, error } = await supabase.auth.signInWithPassword({ email: message.email, password: message.password });
      if (error) throw error;
      return { ok: true, user: data.user };
    }
    if (message.type === 'SIGN_UP') {
      const { data, error } = await supabase.auth.signUp({ email: message.email, password: message.password });
      if (error) throw error;
      return { ok: true, user: data.user, needsConfirmation: !data.session };
    }
    if (message.type === 'SIGN_OUT') {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      return { ok: true };
    }
    if (message.type === 'SAVE_PENDING_CAPTURE') {
      await chrome.storage.local.set({ [PENDING_KEY]: { at: Date.now(), payload: message.payload } });
      return { ok: true };
    }
    if (message.type === 'GET_PENDING_CAPTURE') {
      const item = (await chrome.storage.local.get(PENDING_KEY))[PENDING_KEY];
      const fresh = item?.payload && Date.now() - item.at < 30 * 60 * 1000;
      return { ok: true, payload: fresh ? item.payload : null };
    }
    if (message.type === 'CLEAR_PENDING_CAPTURE') {
      await chrome.storage.local.remove(PENDING_KEY);
      return { ok: true };
    }
    if (message.type === 'CAPTURE_APPLICATION') return { ok: true, result: await capture(message.payload) };
    throw new Error('Unknown message');
  })().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
