const $ = (id) => document.getElementById(id);
const send = (message) => chrome.runtime.sendMessage(message);
let detectedPayload = null;

async function refreshAuth() {
  const response = await send({ type: 'AUTH_STATUS' });
  $('auth').hidden = Boolean(response.user);
  $('app').hidden = !response.user;
  if (response.user) {
    $('user').textContent = response.user.email || '';
    loadCurrentJob();
  }
}

$('signin').onclick = async () => {
  const response = await send({ type: 'SIGN_IN', email: $('email').value, password: $('password').value });
  $('authmsg').textContent = response.ok ? 'Signed in' : response.error;
  if (response.ok) refreshAuth();
};

$('signup').onclick = async () => {
  const response = await send({ type: 'SIGN_UP', email: $('email').value, password: $('password').value });
  $('authmsg').textContent = response.ok
    ? (response.needsConfirmation ? 'Check your email to confirm your account.' : 'Account created')
    : response.error;
  if (response.ok && !response.needsConfirmation) refreshAuth();
};

$('signout').onclick = async () => {
  await send({ type: 'SIGN_OUT' });
  refreshAuth();
};

async function getCurrentPayload(tab) {
  let response = await chrome.tabs.sendMessage(tab.id, { type: 'EXTRACT_CURRENT_JOB' }).catch(() => null);
  if (response?.payload) return response.payload;
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  await new Promise((resolve) => setTimeout(resolve, 250));
  response = await chrome.tabs.sendMessage(tab.id, { type: 'EXTRACT_CURRENT_JOB' }).catch(() => null);
  return response?.payload || null;
}

function showPayload(payload) {
  detectedPayload = payload;
  $('reading').hidden = true;
  $('preview').hidden = false;
  $('role').textContent = payload.role || 'Job title is still loading';
  $('company').textContent = payload.company || 'Company is still loading';
  $('ats').textContent = `${payload.ats_provider || 'Web'} detected`;
  $('confidence').textContent = `${payload.capture_confidence || 'low'} confidence`;
  const details = [
    payload.location,
    payload.source && `Source: ${payload.source}`,
    payload.job_id && `Job ID: ${payload.job_id}`,
    payload.capture_evidence?.resume_filename && `Resume: ${payload.capture_evidence.resume_filename}`,
    payload.capture_evidence?.cover_letter_filename && `Cover letter: ${payload.capture_evidence.cover_letter_filename}`
  ].filter(Boolean);
  $('details').textContent = details.join(' · ') || 'Signal is watching the submission flow.';

}

async function loadCurrentJob() {
  $('reading').hidden = false;
  $('preview').hidden = true;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/i.test(tab.url || '')) {
    $('reading').textContent = 'Open a job posting in a normal browser tab.';

    return;
  }
  try {
    const payload = await getCurrentPayload(tab);
    if (!payload) {
      $('reading').textContent = 'Refresh this job page once. Automatic capture will then run in the background.';
  
      return;
    }
    showPayload(payload);
  } catch (error) {
    $('reading').textContent = `Page access failed: ${error?.message || error}`;

  }
}



refreshAuth();
