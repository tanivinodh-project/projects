(() => {
  if (window.__signalLoadedV17) return;
  window.__signalLoadedV17 = true;

  const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const text = (node) => clean(node?.innerText || node?.textContent || '');
  const bodyText = () => document.body?.innerText || '';
  const decode = (value) => { try { return decodeURIComponent(value); } catch { return value; } };
  const titleCase = (value) => clean(value)
    .replace(/[-_]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  const firstText = (...selectors) => {
    for (const selector of selectors) {
      const value = text(document.querySelector(selector));
      if (value) return value;
    }
    return '';
  };
  const meta = (name) => clean(document.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.content);

  const GENERIC = /^(my|mygreenhouse|greenhouse|workday|careers?|jobs?|job search|external|ext|home|application|apply|candidate home|opportunities)$/i;
  const invalidValue = (value) => !clean(value) || clean(value).length < 2 || GENERIC.test(clean(value));

  function detectPlatform() {
    const host = location.hostname.toLowerCase();
    if (/\.myworkdayjobs\.com$/.test(host) || host.includes('workday')) return 'workday';
    if (host.includes('greenhouse.io')) return 'greenhouse';
    if (host.includes('lever.co')) return 'lever';
    if (host.includes('ashbyhq.com')) return 'ashby';
    if (host.includes('smartrecruiters.com')) return 'smartrecruiters';
    if (host.includes('icims.com')) return 'icims';
    if (host.includes('jobvite.com')) return 'jobvite';
    if (host.includes('bamboohr.com')) return 'bamboohr';
    if (host.includes('successfactors.')) return 'successfactors';
    if (host.includes('oraclecloud.com') || host.includes('oracle.com')) return 'oracle';
    if (host.includes('eightfold.ai')) return 'eightfold';
    if (host.includes('phenompeople.com')) return 'phenom';
    if (host.includes('teamtailor.com')) return 'teamtailor';
    if (host.includes('recruitee.com')) return 'recruitee';
    if (host.includes('linkedin.com')) return 'linkedin';
    if (host.includes('indeed.com')) return 'indeed';
    return 'web';
  }

  function recursiveJobPosting(value) {
    if (!value || typeof value !== 'object') return null;
    const type = value['@type'];
    if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) return value;
    for (const item of Array.isArray(value) ? value : Object.values(value)) {
      const found = recursiveJobPosting(item);
      if (found) return found;
    }
    return null;
  }

  function jsonLdJob() {
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const found = recursiveJobPosting(JSON.parse(script.textContent || '{}'));
        if (found) return found;
      } catch {}
    }
    return {};
  }

  function parsePageTitle(raw) {
    const value = clean(raw);
    if (!value) return {};
    const patterns = [
      /^(.*?)\s+at\s+(.+)$/i,
      /^(.*?)\s+[|–—]\s+Careers?\s+at\s+(.+)$/i,
      /^(.*?)\s+[|–—]\s+(.+)$/,
      /^(.*?)\s+-\s+(.+)$/
    ];
    for (const pattern of patterns) {
      const match = value.match(pattern);
      if (match && !invalidValue(match[1]) && !invalidValue(match[2])) {
        return { role: clean(match[1]), company: clean(match[2]) };
      }
    }
    return invalidValue(value) ? {} : { role: value };
  }

  function parseAtsUrl(platform) {
    const segments = location.pathname.split('/').filter(Boolean).map(decode);
    const result = { company: '', role: '', location: '', jobId: '' };

    if (platform === 'workday') {
      const hostMatch = location.hostname.match(/^([^.]+)\.wd\d+\.myworkdayjobs\.com$/i);
      if (hostMatch) result.company = titleCase(hostMatch[1]);
      const jobIndex = segments.findIndex((segment) => segment.toLowerCase() === 'job');
      if (jobIndex >= 0) {
        const locationSlug = segments[jobIndex + 1] || '';
        const roleAndId = segments[jobIndex + 2] || '';
        result.location = titleCase(locationSlug.replace(/--/g, ', '));
        const idMatch = roleAndId.match(/_([^_/?#]+)$/);
        if (idMatch) result.jobId = idMatch[1];
        result.role = titleCase(roleAndId.replace(/_([^_/?#]+)$/, ''));
      }
    }

    if (platform === 'greenhouse') {
      const jobsIndex = segments.findIndex((segment) => segment.toLowerCase() === 'jobs');
      const companySegment = jobsIndex > 0 ? segments[jobsIndex - 1] : segments[0];
      if (companySegment) result.company = titleCase(companySegment);
      if (jobsIndex >= 0 && segments[jobsIndex + 1]) result.jobId = segments[jobsIndex + 1];
    }

    if (platform === 'lever') {
      if (segments[0]) result.company = titleCase(segments[0]);
      if (segments[1]) result.jobId = segments[1];
    }

    if (platform === 'ashby') {
      if (segments[0]) result.company = titleCase(segments[0]);
      const postingIndex = segments.findIndex((segment) => segment.toLowerCase() === 'posting');
      if (postingIndex >= 0 && segments[postingIndex + 1]) result.jobId = segments[postingIndex + 1];
    }

    return result;
  }

  function organizationName(ld) {
    const org = ld?.hiringOrganization;
    if (typeof org === 'string') return org;
    return org?.name || '';
  }

  function structuredLocation(ld) {
    const locations = Array.isArray(ld?.jobLocation) ? ld.jobLocation : [ld?.jobLocation].filter(Boolean);
    for (const item of locations) {
      const address = item?.address || item;
      const parts = [address?.addressLocality, address?.addressRegion, address?.addressCountry].filter(Boolean);
      if (parts.length) return parts.join(', ');
    }
    return ld?.jobLocationType === 'TELECOMMUTE' ? 'Remote' : '';
  }

  function salaryFromLd(ld) {
    const base = ld?.baseSalary;
    const value = base?.value || base;
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    const min = value?.minValue;
    const max = value?.maxValue;
    const single = value?.value;
    const currency = base?.currency || ld?.salaryCurrency || 'USD';
    const unit = value?.unitText ? ` ${value.unitText}` : '';
    if (min != null && max != null) return `${currency} ${min} – ${max}${unit}`;
    if (single != null) return `${currency} ${single}${unit}`;
    return '';
  }

  function stripHtml(html) {
    if (!html) return '';
    const node = document.createElement('div');
    node.innerHTML = String(html);
    return text(node);
  }

  function extractSource() {
    const params = new URLSearchParams(location.search);
    const raw = params.get('source') || params.get('src') || params.get('utm_source') || params.get('gh_src') || '';
    if (raw) return titleCase(raw);
    const referrer = document.referrer;
    if (/linkedin\.com/i.test(referrer)) return 'LinkedIn';
    if (/indeed\.com/i.test(referrer)) return 'Indeed';
    if (/glassdoor\.com/i.test(referrer)) return 'Glassdoor';
    if (/google\./i.test(referrer)) return 'Google';
    return 'Chrome extension';
  }

  function readFiles() {
    try { return JSON.parse(sessionStorage.getItem('__signal_files') || '{}'); } catch { return {}; }
  }

  function rememberFile(input) {
    const file = input.files?.[0];
    if (!file) return;
    const label = input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`) : null;
    const context = clean([
      input.name,
      input.id,
      input.getAttribute('aria-label'),
      text(label),
      text(input.closest('label,fieldset,[data-automation-id],div'))?.slice(0, 300)
    ].filter(Boolean).join(' ')).toLowerCase();
    let kind = 'attachment';
    if (/resume|résumé|\bcv\b/.test(context)) kind = 'resume';
    else if (/cover.?letter|motivation.?letter/.test(context)) kind = 'cover_letter';
    const files = readFiles();
    files[kind] = { name: file.name, type: file.type || '', size: file.size || 0 };
    sessionStorage.setItem('__signal_files', JSON.stringify(files));
  }

  document.addEventListener('change', (event) => {
    const input = event.target;
    if (input instanceof HTMLInputElement && input.type === 'file') rememberFile(input);
  }, true);

  function visibleQuestionLabels() {
    const labels = new Set();
    const candidates = document.querySelectorAll('label, legend, [data-automation-id*="question"], [class*="question"]');
    for (const node of candidates) {
      if (!(node instanceof HTMLElement) || node.offsetParent === null) continue;
      const value = text(node);
      if (value.length >= 4 && value.length <= 240 && !/resume|cover letter|upload/i.test(value)) labels.add(value);
      if (labels.size >= 30) break;
    }
    return [...labels];
  }

  function inferSeniority(role) {
    const value = clean(role).toLowerCase();
    if (/\b(intern|internship)\b/.test(value)) return 'Intern';
    if (/\b(entry|junior|jr\.?|associate)\b/.test(value)) return 'Entry level';
    if (/\b(senior|sr\.?|lead|principal|staff)\b/.test(value)) return 'Senior';
    if (/\b(director|head|vice president|vp|chief)\b/.test(value)) return 'Leadership';
    return '';
  }

  function normalizeCompany(value) {
    let result = clean(value)
      .replace(/\s+(careers?|jobs?)$/i, '')
      .replace(/^(careers?|jobs?)\s+(at|with)\s+/i, '');
    return invalidValue(result) ? '' : result;
  }

  function normalizeRole(value) {
    const result = clean(value)
      .replace(/\s+[|–—]\s+(careers?|jobs?).*$/i, '')
      .replace(/\s+at\s+[^|–—]+$/i, '');
    return invalidValue(result) ? '' : result;
  }

  function extract() {
    const platform = detectPlatform();
    const ld = jsonLdJob();
    const atsUrl = parseAtsUrl(platform);
    const pageTitle = parsePageTitle(meta('og:title') || document.title);
    const body = bodyText();

    // ATS-specific DOM values take priority, then structured data, URL parsing, and finally title metadata.
    const domRole = firstText(
      '[data-automation-id="jobPostingHeader"]',
      'h1[data-automation-id="jobPostingHeader"]',
      '[data-automation-id="job-posting-title"]',
      '[itemprop="title"]',
      '.posting-headline h2',
      '.app-title',
      '#header h1',
      'main h1',
      '[role="main"] h1',
      'h1'
    );
    const domCompany = firstText(
      '[data-automation-id="company"]',
      '[data-company-name]',
      '[itemprop="hiringOrganization"]',
      '.company-name',
      '.posting-company',
      '#header .company-name',
      '[class*="companyName"]'
    );

    let role = normalizeRole(domRole || ld.title || atsUrl.role || pageTitle.role);
    let company = normalizeCompany(domCompany || organizationName(ld) || atsUrl.company || pageTitle.company || meta('og:site_name'));

    // Workday host/path are more reliable than generic shell labels such as “My — MyGreenhouse”.
    if (platform === 'workday') {
      if (atsUrl.role) role = normalizeRole(atsUrl.role) || role;
      if (atsUrl.company) company = normalizeCompany(atsUrl.company) || company;
    }

    // Last-resort automatic fallback. Never ask the user to type these fields.
    if (!company) {
      const hostLabel = location.hostname
        .replace(/^www\./i, '')
        .split('.')[0]
        .replace(/^(careers?|jobs?|apply)$/i, '');
      company = normalizeCompany(titleCase(hostLabel));
    }
    if (!role) {
      const pathParts = location.pathname.split('/').filter(Boolean).map(decode);
      const likelyRole = [...pathParts].reverse().find((part) =>
        part.length > 3 && !/^(job|jobs|apply|application|candidate|external|ext|en-us|careers?)$/i.test(part) &&
        !/^[a-f0-9-]{20,}$/i.test(part) && !/^\d+$/.test(part)
      );
      role = normalizeRole(titleCase((likelyRole || '').replace(/_[A-Za-z0-9-]+$/, '')));
    }

    const locationText = clean(
      structuredLocation(ld) ||
      firstText(
        '[data-automation-id="locations"]',
        '[data-automation-id="location"]',
        '[data-automation-id="jobPostingLocation"]',
        '[itemprop="jobLocation"]',
        '.posting-categories .location',
        '.location'
      ) ||
      atsUrl.location
    );

    const salary = clean(
      salaryFromLd(ld) ||
      (body.match(/(?:\$|USD\s?)\d[\d,]*(?:\.\d+)?(?:\s*(?:-|–|to)\s*(?:\$|USD\s?)?\d[\d,]*(?:\.\d+)?)?(?:\s*(?:per year|yearly|annually|\/year|an hour|hourly|\/hr))?/i) || [])[0]
    );

    const bodyJobId = (body.match(/(?:job|requisition|req)\s*(?:id|#|number)?\s*[:#]?\s*([A-Z0-9_-]{4,})/i) || [])[1] || '';
    const identifier = typeof ld.identifier === 'string' ? ld.identifier : ld.identifier?.value;
    const jobId = clean(identifier || atsUrl.jobId || bodyJobId);

    const descriptionNode = document.querySelector([
      '[data-automation-id="jobPostingDescription"]',
      '[data-automation-id="job-posting-description"]',
      '[itemprop="description"]',
      '.job-description',
      '.posting-description',
      '#job-description',
      '#content .content'
    ].join(','));
    const description = clean(stripHtml(ld.description) || text(descriptionNode) || meta('description'));

    const arrangementMatch = body.match(/\b(remote|hybrid|on[- ]site|onsite)\b/i);
    const employmentMatch = body.match(/\b(full[- ]?time|part[- ]?time|contract|temporary|internship)\b/i);
    const datePosted = clean(ld.datePosted || (body.match(/(?:date posted|posted)\s*[:\-]?\s*([^\n]{1,40})/i) || [])[1]);
    const department = clean(firstText('[data-automation-id="jobPostingDepartment"]', '[data-automation-id="department"]', '[itemprop="occupationalCategory"]'));
    const files = readFiles();
    const progress = clean(firstText('[role="progressbar"]', '[data-automation-id*="progress"]', '[class*="progress"]'));
    const visibleFields = [...document.querySelectorAll('input,select,textarea')].filter((element) => element instanceof HTMLElement && element.offsetParent !== null).length;
    const questions = visibleQuestionLabels();

    const confidence = role && company && description ? 'high' : role && company ? 'medium' : 'low';

    return {
      company: company.slice(0, 200),
      role: role.slice(0, 200),
      location: locationText.slice(0, 200),
      work_arrangement: arrangementMatch ? titleCase(arrangementMatch[1]) : '',
      job_url: location.href,
      job_id: jobId.slice(0, 200),
      date_posted: datePosted.slice(0, 60),
      salary: salary.slice(0, 200),
      employment_type: employmentMatch ? titleCase(employmentMatch[1]) : '',
      department: department.slice(0, 200),
      seniority: inferSeniority(role),
      original_job_description: description.slice(0, 40000),
      source: extractSource(),
      ats_provider: platform,
      captured_at: new Date().toISOString(),
      capture_confidence: confidence,
      page_title: document.title,
      capture_evidence: {
        extension_version: '1.7.0',
        ats_detected: platform,
        page_title: document.title,
        parsed_text_length: description.length,
        resume_filename: files.resume?.name || null,
        cover_letter_filename: files.cover_letter?.name || null,
        attachment_filename: files.attachment?.name || null,
        application_progress: progress || null,
        visible_form_fields: visibleFields,
        visible_question_labels: questions,
        source_referrer: document.referrer || null,
        extracted_from_url: Boolean(atsUrl.role || atsUrl.company || atsUrl.jobId),
        detected_company: company || null,
        detected_role: role || null
      }
    };
  }

  function successSignal() {
    const page = bodyText().toLowerCase();
    const url = location.href.toLowerCase();
    const phrases = [
      'application submitted', 'application has been submitted', 'thank you for applying',
      'thanks for applying', 'we received your application', 'application received',
      'your application is complete', 'successfully submitted', 'you have successfully applied',
      'thank you for your interest', 'we have received your application',
      'your application was submitted', 'application successfully submitted'
    ];
    return phrases.some((phrase) => page.includes(phrase)) || /thank.?you|confirmation|application.?submitted/.test(url);
  }

  function isFinalSubmit(element) {
    const label = clean(element?.innerText || element?.value || element?.getAttribute?.('aria-label') || '').toLowerCase();
    return /^(submit application|submit|send application|complete application|finish application|apply)$/.test(label) ||
      /submit.*application|complete.*application|finish.*application/.test(label);
  }

  function toast(message, error = false) {
    document.getElementById('__signal_toast')?.remove();
    const element = document.createElement('div');
    element.id = '__signal_toast';
    element.textContent = message;
    Object.assign(element.style, {
      position: 'fixed', right: '20px', bottom: '20px', zIndex: '2147483647',
      padding: '12px 16px', borderRadius: '12px', font: '600 13px system-ui',
      color: error ? '#991b1b' : '#111827', background: error ? '#fee2e2' : '#f5f3ff',
      boxShadow: '0 12px 40px rgba(0,0,0,.16)', border: '1px solid rgba(0,0,0,.08)', maxWidth: '390px'
    });
    document.documentElement.appendChild(element);
    setTimeout(() => element.remove(), 7000);
  }

  async function getPendingPayload() {
    const response = await chrome.runtime.sendMessage({ type: 'GET_PENDING_CAPTURE' }).catch(() => null);
    return response?.payload || null;
  }

  async function capture(reason, providedPayload = null) {
    const pending = reason === 'submission_confirmation' ? await getPendingPayload() : null;
    const data = providedPayload || pending || extract();
    const fingerprint = `${data.company}|${data.role}|${data.job_id || data.job_url}`;
    const key = `signal:${fingerprint}:${reason}`;
    if (sessionStorage.getItem(key)) return { ok: true, skipped: true };
    sessionStorage.setItem(key, '1');

    const response = await chrome.runtime.sendMessage({
      type: 'CAPTURE_APPLICATION',
      payload: {
        ...data,
        trigger: reason,
        submission_confirmed: reason === 'submission_confirmation'
      }
    });

    if (response?.ok) {
      await chrome.runtime.sendMessage({ type: 'CLEAR_PENDING_CAPTURE' }).catch(() => {});
      toast(reason === 'submission_confirmation' ? '✓ Application captured by Signal' : '✓ Job captured by Signal');
    } else {
      sessionStorage.removeItem(key);
      toast(response?.error === 'SIGN_IN_REQUIRED' ? 'Open Signal extension to sign in' : `Signal: ${response?.error || 'Capture failed'}`, true);
    }
    return response;
  }

  if (successSignal()) capture('submission_confirmation');

  document.addEventListener('click', (event) => {
    const button = event.target?.closest?.('button,input[type="submit"],[role="button"]');
    if (!button || !isFinalSubmit(button)) return;
    const payload = extract();
    payload.capture_evidence = {
      ...payload.capture_evidence,
      submit_button_label: clean(button.innerText || button.value || button.getAttribute('aria-label')),
      submit_clicked_at: new Date().toISOString()
    };
    chrome.runtime.sendMessage({ type: 'SAVE_PENDING_CAPTURE', payload }).catch(() => {});
    const submitUrl = location.href;
    [1200, 2800, 5500, 9000, 14000, 22000].forEach((delay) => {
      setTimeout(() => { if (successSignal()) capture('submission_confirmation'); }, delay);
    });
    // Do not write to the tracker yet. The extracted job remains local until
    // a real confirmation signal is detected after submission.
  }, true);

  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) lastUrl = location.href;
    if (successSignal()) capture('submission_confirmation');
  });
  observer.observe(document.documentElement, { subtree: true, childList: true });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'EXTRACT_CURRENT_JOB') {
      sendResponse({ ok: true, payload: extract() });
      return false;
    }
    if (message.type === 'CAPTURE_CURRENT_JOB') {
      sendResponse({ ok: false, error: 'Signal saves only after the application is submitted.' });
      return false;
    }
    return false;
  });
})();
