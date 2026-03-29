/* ═══════════════════════════════════════════════════
   AutoApply — Client Application Logic
   ═══════════════════════════════════════════════════ */

const API = ""; // same-origin

// ─── State ───
let config = {};
let appliedJobs = [];
let qaList = [];
let playbooks = [];
let runLogs = [];

// ─── Init ───
document.addEventListener("DOMContentLoaded", async () => {
  setupNavigation();
  setupTabs();
  setupModals();
  setupButtons();
  await loadAllData();
});

// ═══════════════════════
//  NAVIGATION
// ═══════════════════════
function setupNavigation() {
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const page = link.dataset.page;
      navigateTo(page);
    });
  });
}

function navigateTo(page) {
  document
    .querySelectorAll(".nav-link")
    .forEach((l) => l.classList.remove("active"));
  document
    .querySelector(`.nav-link[data-page="${page}"]`)
    ?.classList.add("active");
  document
    .querySelectorAll(".page")
    .forEach((p) => p.classList.remove("active"));
  const target = document.getElementById(`page-${page}`);
  if (target) {
    target.classList.add("active");
    // Re-trigger animation
    target.style.animation = "none";
    target.offsetHeight;
    target.style.animation = "";
  }
  // Load data for specific pages
  if (page === "applied-jobs") loadAppliedJobs();
  if (page === "run-logs") loadRunLogs();
  if (page === "playbooks") loadPlaybooks();
  if (page === "qa-bank") loadQABank();
}

// ═══════════════════════
//  TABS
// ═══════════════════════
function setupTabs() {
  document.querySelectorAll(".tabs").forEach((tabGroup) => {
    tabGroup.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const tabName = tab.dataset.tab;
        const container = tabGroup.nextElementSibling;
        // Deactivate all
        tabGroup
          .querySelectorAll(".tab")
          .forEach((t) => t.classList.remove("active"));
        container
          .querySelectorAll(".tab-panel")
          .forEach((p) => p.classList.remove("active"));
        // Activate clicked
        tab.classList.add("active");
        const panel = container.querySelector(
          `.tab-panel[data-panel="${tabName}"]`,
        );
        if (panel) panel.classList.add("active");
      });
    });
  });
}

// ═══════════════════════
//  MODALS
// ═══════════════════════
function setupModals() {
  document.getElementById("modalClose").addEventListener("click", closeModal);
  document.getElementById("modalOverlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
}

function openModal(title, bodyHTML, footerHTML) {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHTML;
  document.getElementById("modalFooter").innerHTML = footerHTML || "";
  document.getElementById("modalOverlay").classList.add("open");
}

function closeModal() {
  document.getElementById("modalOverlay").classList.remove("open");
}

// ═══════════════════════
//  TOAST
// ═══════════════════════
function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

// ═══════════════════════
//  API HELPERS
// ═══════════════════════
async function api(method, path, body) {
  const opts = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${API}${path}`, opts);
  return res.json();
}

// ═══════════════════════
//  DATA LOADING
// ═══════════════════════
async function loadAllData() {
  try {
    config = await api("GET", "/api/config");
    populateConfig(config);
    updateDashboardStats();
    showToast("Dashboard loaded", "success");
  } catch (err) {
    showToast("Failed to load config", "error");
    console.error(err);
  }
}

function updateDashboardStats() {
  // Profiles count
  const profiles = config.jobProfiles || [];
  document.getElementById("totalProfiles").textContent = profiles.length;

  // Applied stats from API
  loadAppliedStats();

  // Schedule info
  const schedule = config.settings?.schedule || "0 8 * * 1-5";
  document.getElementById("cronPattern").textContent = schedule;
  document.getElementById("cronTranslation").textContent =
    translateCron(schedule);
  document.getElementById("maxApps").textContent =
    config.settings?.maxAppsPerRun || 25;
}

async function loadAppliedStats() {
  try {
    appliedJobs = await api("GET", "/api/applied");
    document.getElementById("totalApplied").textContent = appliedJobs.length;
    document.getElementById("totalPending").textContent = appliedJobs.filter(
      (j) => j.status === "applied" || j.status === "under-review",
    ).length;
    document.getElementById("totalInterviews").textContent = appliedJobs.filter(
      (j) => j.status === "interview",
    ).length;
  } catch {
    /* ignore */
  }
}

function translateCron(expr) {
  const parts = expr.split(" ");
  if (parts.length !== 5) return expr;
  const [min, hour, dom, mon, dow] = parts;
  const days = {
    "1-5": "Weekdays",
    "*": "Every day",
    0: "Sundays",
    6: "Saturdays",
    1: "Mondays",
  };
  const dayStr = days[dow] || `Day ${dow}`;
  return `${dayStr} at ${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;
}

// ═══════════════════════
//  POPULATE CONFIG INTO UI
// ═══════════════════════
function populateConfig(cfg) {
  const pi = cfg.personalInfo || {};
  const id = pi.identity || {};
  const on = pi.onlinePresence || {};
  const pr = pi.professional || {};
  const lg = pi.legal || {};
  const eeo = pi.eeo || {};
  const bg = pi.background || {};
  const tr = pi.transportation || {};
  const sk = pi.skills || {};
  const ec = pi.emergencyContact || {};
  const ad = pi.applicationDefaults || {};

  // Identity
  setVal("pi-firstName", id.firstName);
  setVal("pi-lastName", id.lastName);
  setVal("pi-middleName", id.middleName);
  setVal("pi-preferredName", id.preferredName);
  setVal("pi-pronouns", id.pronouns);
  setVal("pi-dob", id.dob);
  setVal("pi-email", id.email);
  setVal("pi-email2", id.email2);
  setVal("pi-phone", id.phone);
  setVal("pi-phone2", id.phone2);
  setVal("pi-street", id.street);
  setVal("pi-apt", id.apt);
  setVal("pi-city", id.city);
  setVal("pi-state", id.state);
  setVal("pi-zip", id.zip);
  setVal("pi-country", id.country);
  setVal("pi-nationality", id.nationality);

  // Online
  setVal("pi-linkedin", on.linkedin);
  setVal("pi-github", on.github);
  setVal("pi-portfolio", on.portfolio);
  setVal("pi-twitter", on.twitter);
  setVal("pi-stackoverflow", on.stackoverflow);
  setVal("pi-kaggle", on.kaggle);
  setVal("pi-behance", on.behance);
  setVal("pi-blog", on.blog);

  // Professional
  setVal("pi-currentTitle", pr.currentTitle);
  setVal("pi-currentCompany", pr.currentCompany);
  setVal("pi-currentIndustry", pr.currentIndustry);
  setVal("pi-yearsExp", pr.yearsExp);
  setVal("pi-desiredTitles", (pr.desiredTitles || []).join(", "));
  setVal("pi-desiredIndustries", (pr.desiredIndustries || []).join(", "));
  setVal("pi-salaryMin", pr.salaryMin);
  setVal("pi-salaryDesired", pr.salaryDesired);
  setVal("pi-salaryCurrency", pr.salaryCurrency);
  setVal("pi-salaryPeriod", pr.salaryPeriod);
  setVal("pi-startDate", pr.startDate);
  setVal("pi-noticePeriod", pr.noticePeriod);
  setVal("pi-relocation", pr.relocation);
  setVal("pi-workMode", pr.workMode);
  setVal("pi-travel", pr.travel);
  setVal("pi-employmentType", pr.employmentType);

  // Skills
  setVal("pi-techSkills", sk.technicalSkills);
  setVal("pi-tools", sk.tools);
  setVal("pi-progLangs", sk.programmingLanguages);
  setVal("pi-frameworks", sk.frameworks);
  setVal("pi-wpm", sk.wpm);

  // Legal
  setVal("pi-workAuth", lg.workAuthorization);
  setVal("pi-authCountry", lg.authCountry);
  setVal("pi-visaType", lg.visaType);
  setVal("pi-visaExpiry", lg.visaExpiry);
  setVal("pi-sponsorship", lg.sponsorship);

  // EEO
  setVal("pi-gender", eeo.gender);
  setVal("pi-race", eeo.race);
  setVal("pi-veteran", eeo.veteran);
  setVal("pi-disability", eeo.disability);

  // Background
  setVal("pi-bgCheck", bg.backgroundCheck);
  setVal("pi-drugTest", bg.drugTest);
  setVal("pi-driversLicense", tr.driversLicense);
  setVal("pi-licenseType", tr.licenseType);

  // Emergency Contact
  setVal("pi-ecName", ec.name);
  setVal("pi-ecRelation", ec.relationship);
  setVal("pi-ecPhone", ec.phone);
  setVal("pi-ecEmail", ec.email);

  // App Defaults
  setVal("pi-coverTemplate", ad.coverLetterTemplate);
  setVal("pi-hearAbout", ad.hearAbout);

  // Settings
  const s = cfg.settings || {};
  setVal("set-schedule", s.schedule);
  setVal("set-maxApps", s.maxAppsPerRun);
  setVal("set-minRelevance", s.minRelevanceScore);
  setVal("set-minDelay", s.humanBehavior?.minDelay);
  setVal("set-maxDelay", s.humanBehavior?.maxDelay);
  setVal("set-breakMs", s.humanBehavior?.breakBetweenApps);
  setVal("set-captchaProvider", s.captchaProvider);
  setVal("set-captchaKey", s.captchaApiKey);
  setVal("set-imapHost", s.emailImap?.host);
  setVal("set-imapPort", s.emailImap?.port);
  setVal("set-imapUser", s.emailImap?.user);
  setVal("set-imapPass", s.emailImap?.password);
  setVal("set-notifEmail", s.notifications?.email);

  // Credentials
  const creds = cfg.siteCredentials || {};
  setVal("cred-linkedin-email", creds.linkedin?.email);
  setVal("cred-linkedin-password", creds.linkedin?.password);
  setVal("cred-indeed-email", creds.indeed?.email);
  setVal("cred-indeed-password", creds.indeed?.password);
  setVal("cred-glassdoor-email", creds.glassdoor?.email);
  setVal("cred-glassdoor-password", creds.glassdoor?.password);

  // Render lists
  renderWorkHistory(pi.workHistory || []);
  renderEducation(pi.education || []);
  renderCertifications(pi.certifications || []);
  renderLanguages(pi.languages || []);
  renderReferences(pi.references || []);
  renderProfiles(cfg.jobProfiles || []);
}

function setVal(id, value) {
  const el = document.getElementById(id);
  if (el && value !== undefined && value !== null) el.value = value;
}
function getVal(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : "";
}

// ═══════════════════════
//  COLLECT CONFIG FROM UI
// ═══════════════════════
async function collectPersonalInfo() {
  return {
    identity: {
      firstName: getVal("pi-firstName"),
      lastName: getVal("pi-lastName"),
      middleName: getVal("pi-middleName"),
      preferredName: getVal("pi-preferredName"),
      pronouns: getVal("pi-pronouns"),
      dob: getVal("pi-dob"),
      email: getVal("pi-email"),
      email2: getVal("pi-email2"),
      phone: getVal("pi-phone"),
      phone2: getVal("pi-phone2"),
      street: getVal("pi-street"),
      apt: getVal("pi-apt"),
      city: getVal("pi-city"),
      state: getVal("pi-state"),
      zip: getVal("pi-zip"),
      country: getVal("pi-country"),
      nationality: getVal("pi-nationality"),
    },
    onlinePresence: {
      linkedin: getVal("pi-linkedin"),
      github: getVal("pi-github"),
      portfolio: getVal("pi-portfolio"),
      twitter: getVal("pi-twitter"),
      stackoverflow: getVal("pi-stackoverflow"),
      kaggle: getVal("pi-kaggle"),
      behance: getVal("pi-behance"),
      blog: getVal("pi-blog"),
    },
    professional: {
      currentTitle: getVal("pi-currentTitle"),
      currentCompany: getVal("pi-currentCompany"),
      currentIndustry: getVal("pi-currentIndustry"),
      yearsExp: getVal("pi-yearsExp"),
      desiredTitles: getVal("pi-desiredTitles")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      desiredIndustries: getVal("pi-desiredIndustries")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      salaryMin: getVal("pi-salaryMin"),
      salaryDesired: getVal("pi-salaryDesired"),
      salaryCurrency: getVal("pi-salaryCurrency"),
      salaryPeriod: getVal("pi-salaryPeriod"),
      startDate: getVal("pi-startDate"),
      noticePeriod: getVal("pi-noticePeriod"),
      relocation: getVal("pi-relocation"),
      workMode: getVal("pi-workMode"),
      travel: getVal("pi-travel"),
      employmentType: getVal("pi-employmentType"),
    },
    workHistory: collectWorkHistory(),
    education: collectEducation(),
    skills: {
      technicalSkills: getVal("pi-techSkills"),
      tools: getVal("pi-tools"),
      programmingLanguages: getVal("pi-progLangs"),
      frameworks: getVal("pi-frameworks"),
      wpm: getVal("pi-wpm"),
    },
    certifications: collectCertifications(),
    languages: collectLanguages(),
    legal: {
      workAuthorization: getVal("pi-workAuth"),
      authCountry: getVal("pi-authCountry"),
      visaType: getVal("pi-visaType"),
      visaExpiry: getVal("pi-visaExpiry"),
      sponsorship: getVal("pi-sponsorship"),
    },
    eeo: {
      gender: getVal("pi-gender"),
      race: getVal("pi-race"),
      veteran: getVal("pi-veteran"),
      disability: getVal("pi-disability"),
    },
    background: {
      backgroundCheck: getVal("pi-bgCheck"),
      drugTest: getVal("pi-drugTest"),
    },
    transportation: {
      driversLicense: getVal("pi-driversLicense"),
      licenseType: getVal("pi-licenseType"),
    },
    emergencyContact: {
      name: getVal("pi-ecName"),
      relationship: getVal("pi-ecRelation"),
      phone: getVal("pi-ecPhone"),
      email: getVal("pi-ecEmail"),
    },
    references: collectReferences(),
    applicationDefaults: {
      coverLetterTemplate: getVal("pi-coverTemplate"),
      hearAbout: getVal("pi-hearAbout"),
      customQA: (await api("GET", "/api/qa")) || [],
    },
  };
}

function collectSettings() {
  return {
    schedule: getVal("set-schedule"),
    maxAppsPerRun: parseInt(getVal("set-maxApps")) || 25,
    minRelevanceScore: parseInt(getVal("set-minRelevance")) || 60,
    humanBehavior: {
      minDelay: parseInt(getVal("set-minDelay")) || 2000,
      maxDelay: parseInt(getVal("set-maxDelay")) || 7000,
      breakBetweenApps: parseInt(getVal("set-breakMs")) || 60000,
    },
    captchaProvider: getVal("set-captchaProvider"),
    captchaApiKey: getVal("set-captchaKey"),
    emailImap: {
      host: getVal("set-imapHost"),
      port: parseInt(getVal("set-imapPort")) || 993,
      user: getVal("set-imapUser"),
      password: getVal("set-imapPass"),
      tls: true,
    },
    notifications: {
      email: getVal("set-notifEmail"),
      sendSummary: true,
    },
  };
}

function collectCredentials() {
  return {
    linkedin: {
      email: getVal("cred-linkedin-email"),
      password: getVal("cred-linkedin-password"),
    },
    indeed: {
      email: getVal("cred-indeed-email"),
      password: getVal("cred-indeed-password"),
    },
    glassdoor: {
      email: getVal("cred-glassdoor-email"),
      password: getVal("cred-glassdoor-password"),
    },
  };
}

// ═══════════════════════
//  DYNAMIC LIST MANAGEMENT
// ═══════════════════════

// --- Work History ---
let workHistoryData = [];
function renderWorkHistory(data) {
  workHistoryData = data;
  const container = document.getElementById("workHistoryList");
  if (data.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><p>No work history added yet.</p></div>';
    return;
  }
  container.innerHTML = data
    .map(
      (w, i) => `
    <div class="list-item">
      <div class="list-item-info">
        <div class="list-item-title">${esc(w.jobTitle || "Untitled")}</div>
        <div class="list-item-subtitle">${esc(w.company || "")} ${w.department ? "· " + esc(w.department) : ""}</div>
        <div class="list-item-meta">${esc(w.startDate || "")} — ${esc(w.endDate || "Present")} ${w.location ? "· " + esc(w.location) : ""}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-secondary btn-sm" onclick="editWorkHistory(${i})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteWorkHistory(${i})">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}
function collectWorkHistory() {
  return workHistoryData;
}

window.editWorkHistory = function (idx) {
  const w = workHistoryData[idx] || {};
  openModal(
    "Edit Position",
    `
    <div class="form-grid">
      <div class="form-group"><label>Job Title</label><input class="form-input" id="wh-title" value="${esc(w.jobTitle || "")}"></div>
      <div class="form-group"><label>Company</label><input class="form-input" id="wh-company" value="${esc(w.company || "")}"></div>
      <div class="form-group"><label>Department</label><input class="form-input" id="wh-dept" value="${esc(w.department || "")}"></div>
      <div class="form-group"><label>Location</label><input class="form-input" id="wh-loc" value="${esc(w.location || "")}"></div>
      <div class="form-group"><label>Start Date</label><input class="form-input" type="month" id="wh-start" value="${esc(w.startDate || "")}"></div>
      <div class="form-group"><label>End Date</label><input class="form-input" type="month" id="wh-end" value="${esc(w.endDate || "")}" placeholder="Present"></div>
      <div class="form-group full-width"><label>Description</label><textarea class="form-input" id="wh-desc" rows="3">${esc(w.description || "")}</textarea></div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveWorkHistory(${idx})">Save</button>`,
  );
};

window.saveWorkHistory = function (idx) {
  workHistoryData[idx] = {
    jobTitle: getVal("wh-title"),
    company: getVal("wh-company"),
    department: getVal("wh-dept"),
    location: getVal("wh-loc"),
    startDate: getVal("wh-start"),
    endDate: getVal("wh-end"),
    description: getVal("wh-desc"),
  };
  renderWorkHistory(workHistoryData);
  closeModal();
};

window.deleteWorkHistory = function (idx) {
  workHistoryData.splice(idx, 1);
  renderWorkHistory(workHistoryData);
};

// --- Education ---
let educationData = [];
function renderEducation(data) {
  educationData = data;
  const container = document.getElementById("educationList");
  if (data.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><p>No education records added yet.</p></div>';
    return;
  }
  container.innerHTML = data
    .map(
      (e, i) => `
    <div class="list-item">
      <div class="list-item-info">
        <div class="list-item-title">${esc(e.degree || "")} ${e.field ? "in " + esc(e.field) : ""}</div>
        <div class="list-item-subtitle">${esc(e.school || "")}</div>
        <div class="list-item-meta">${esc(e.graduationDate || "")} ${e.gpa ? "· GPA: " + esc(e.gpa) : ""}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-secondary btn-sm" onclick="editEducation(${i})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteEducation(${i})">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}
function collectEducation() {
  return educationData;
}

window.editEducation = function (idx) {
  const e = educationData[idx] || {};
  openModal(
    "Edit Education",
    `
    <div class="form-grid">
      <div class="form-group"><label>School / University</label><input class="form-input" id="edu-school" value="${esc(e.school || "")}"></div>
      <div class="form-group"><label>Degree Type</label>
        <select class="form-input" id="edu-degree">
          <option value="">Select...</option>
          ${["High School", "Associate", "BS", "BA", "MS", "MA", "MBA", "PhD", "Other"].map((d) => `<option value="${d}" ${e.degree === d ? "selected" : ""}>${d}</option>`).join("")}
        </select>
      </div>
      <div class="form-group"><label>Field of Study</label><input class="form-input" id="edu-field" value="${esc(e.field || "")}"></div>
      <div class="form-group"><label>Minor</label><input class="form-input" id="edu-minor" value="${esc(e.minor || "")}"></div>
      <div class="form-group"><label>Graduation Date</label><input class="form-input" type="month" id="edu-grad" value="${esc(e.graduationDate || "")}"></div>
      <div class="form-group"><label>GPA</label><input class="form-input" id="edu-gpa" value="${esc(e.gpa || "")}" placeholder="3.5/4.0"></div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveEducation(${idx})">Save</button>`,
  );
};

window.saveEducation = function (idx) {
  educationData[idx] = {
    school: getVal("edu-school"),
    degree: getVal("edu-degree"),
    field: getVal("edu-field"),
    minor: getVal("edu-minor"),
    graduationDate: getVal("edu-grad"),
    gpa: getVal("edu-gpa"),
  };
  renderEducation(educationData);
  closeModal();
};

window.deleteEducation = function (idx) {
  educationData.splice(idx, 1);
  renderEducation(educationData);
};

// --- Certifications ---
let certData = [];
function renderCertifications(data) {
  certData = data;
  const container = document.getElementById("certList");
  if (data.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><p>No certifications added yet.</p></div>';
    return;
  }
  container.innerHTML = data
    .map(
      (c, i) => `
    <div class="list-item">
      <div class="list-item-info">
        <div class="list-item-title">${esc(c.name || "")}</div>
        <div class="list-item-subtitle">${esc(c.issuer || "")}</div>
        <div class="list-item-meta">${esc(c.dateObtained || "")} ${c.credentialId ? "· ID: " + esc(c.credentialId) : ""}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-secondary btn-sm" onclick="editCert(${i})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteCert(${i})">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}
function collectCertifications() {
  return certData;
}

window.editCert = function (idx) {
  const c = certData[idx] || {};
  openModal(
    "Edit Certification",
    `
    <div class="form-grid">
      <div class="form-group"><label>Name</label><input class="form-input" id="cert-name" value="${esc(c.name || "")}"></div>
      <div class="form-group"><label>Issuing Organization</label><input class="form-input" id="cert-issuer" value="${esc(c.issuer || "")}"></div>
      <div class="form-group"><label>Date Obtained</label><input class="form-input" type="month" id="cert-date" value="${esc(c.dateObtained || "")}"></div>
      <div class="form-group"><label>Credential ID</label><input class="form-input" id="cert-id" value="${esc(c.credentialId || "")}"></div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveCert(${idx})">Save</button>`,
  );
};

window.saveCert = function (idx) {
  certData[idx] = {
    name: getVal("cert-name"),
    issuer: getVal("cert-issuer"),
    dateObtained: getVal("cert-date"),
    credentialId: getVal("cert-id"),
  };
  renderCertifications(certData);
  closeModal();
};

window.deleteCert = function (idx) {
  certData.splice(idx, 1);
  renderCertifications(certData);
};

// --- Languages ---
let langData = [];
function renderLanguages(data) {
  langData = data;
  const container = document.getElementById("langList");
  if (data.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><p>No languages added yet.</p></div>';
    return;
  }
  container.innerHTML = data
    .map(
      (l, i) => `
    <div class="list-item">
      <div class="list-item-info">
        <div class="list-item-title">${esc(l.language || "")}</div>
        <div class="list-item-subtitle">${esc(l.proficiency || "")}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-secondary btn-sm" onclick="editLang(${i})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteLang(${i})">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}
function collectLanguages() {
  return langData;
}

window.editLang = function (idx) {
  const l = langData[idx] || {};
  openModal(
    "Edit Language",
    `
    <div class="form-grid">
      <div class="form-group"><label>Language</label><input class="form-input" id="lang-name" value="${esc(l.language || "")}"></div>
      <div class="form-group"><label>Proficiency</label>
        <select class="form-input" id="lang-prof">
          ${["Native", "Fluent", "Conversational", "Basic"].map((p) => `<option value="${p}" ${l.proficiency === p ? "selected" : ""}>${p}</option>`).join("")}
        </select>
      </div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveLang(${idx})">Save</button>`,
  );
};

window.saveLang = function (idx) {
  langData[idx] = {
    language: getVal("lang-name"),
    proficiency: getVal("lang-prof"),
  };
  renderLanguages(langData);
  closeModal();
};

window.deleteLang = function (idx) {
  langData.splice(idx, 1);
  renderLanguages(langData);
};

// --- References ---
let refData = [];
function renderReferences(data) {
  refData = data;
  const container = document.getElementById("refList");
  if (data.length === 0) {
    container.innerHTML =
      '<div class="empty-state"><p>No references added yet.</p></div>';
    return;
  }
  container.innerHTML = data
    .map(
      (r, i) => `
    <div class="list-item">
      <div class="list-item-info">
        <div class="list-item-title">${esc(r.name || "")}</div>
        <div class="list-item-subtitle">${esc(r.title || "")} at ${esc(r.company || "")}</div>
        <div class="list-item-meta">${esc(r.relationship || "")} · ${esc(r.email || "")} · ${esc(r.phone || "")}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-secondary btn-sm" onclick="editRef(${i})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteRef(${i})">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}
function collectReferences() {
  return refData;
}

window.editRef = function (idx) {
  const r = refData[idx] || {};
  openModal(
    "Edit Reference",
    `
    <div class="form-grid">
      <div class="form-group"><label>Name</label><input class="form-input" id="ref-name" value="${esc(r.name || "")}"></div>
      <div class="form-group"><label>Title</label><input class="form-input" id="ref-title" value="${esc(r.title || "")}"></div>
      <div class="form-group"><label>Company</label><input class="form-input" id="ref-company" value="${esc(r.company || "")}"></div>
      <div class="form-group"><label>Email</label><input class="form-input" id="ref-email" value="${esc(r.email || "")}"></div>
      <div class="form-group"><label>Phone</label><input class="form-input" id="ref-phone" value="${esc(r.phone || "")}"></div>
      <div class="form-group"><label>Relationship</label>
        <select class="form-input" id="ref-rel">
          ${["Manager", "Colleague", "Direct Report", "Client", "Mentor", "Professor", "Other"].map((r2) => `<option value="${r2}" ${r.relationship === r2 ? "selected" : ""}>${r2}</option>`).join("")}
        </select>
      </div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveRef(${idx})">Save</button>`,
  );
};

window.saveRef = function (idx) {
  refData[idx] = {
    name: getVal("ref-name"),
    title: getVal("ref-title"),
    company: getVal("ref-company"),
    email: getVal("ref-email"),
    phone: getVal("ref-phone"),
    relationship: getVal("ref-rel"),
  };
  renderReferences(refData);
  closeModal();
};

window.deleteRef = function (idx) {
  refData.splice(idx, 1);
  renderReferences(refData);
};

// ═══════════════════════
//  JOB PROFILES
// ═══════════════════════
let profilesData = [];
function renderProfiles(data) {
  profilesData = data;
  const container = document.getElementById("profilesList");
  if (data.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
        <p>No job profiles yet. Create one to define what jobs to apply for.</p>
      </div>`;
    return;
  }
  container.innerHTML = data
    .map(
      (p, i) => `
    <div class="profile-card">
      <div class="profile-card-title">${esc(p.title || "Untitled Profile")}</div>
      <div class="profile-card-detail">Keywords: ${esc((p.keywords || []).join(", ") || "None")}</div>
      <div class="profile-card-detail">Location: ${esc(p.location || "Any")}</div>
      <div class="profile-card-tags">
        ${(p.sites || []).map((s) => `<span class="tag">${esc(s)}</span>`).join("")}
      </div>
      <div class="profile-card-footer">
        <button class="btn btn-secondary btn-sm" onclick="editProfile(${i})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteProfile(${i})">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}

window.editProfile = function (idx) {
  const p = profilesData[idx] || {};
  openModal(
    idx === -1 ? "Add Profile" : "Edit Profile",
    `
    <div class="form-grid">
      <div class="form-group full-width"><label>Profile Title / Target Job Title</label><input class="form-input" id="prof-title" value="${esc(p.title || "")}"></div>
      <div class="form-group full-width"><label>Search Keywords (comma-separated)</label><input class="form-input" id="prof-keywords" value="${esc((p.keywords || []).join(", "))}"></div>
      <div class="form-group"><label>Location</label><input class="form-input" id="prof-location" value="${esc(p.location || "")}"></div>
      <div class="form-group"><label>Remote Only</label>
        <select class="form-input" id="prof-remote">
          <option value="no" ${p.remoteOnly !== "yes" ? "selected" : ""}>No</option>
          <option value="yes" ${p.remoteOnly === "yes" ? "selected" : ""}>Yes</option>
        </select>
      </div>
      <div class="form-group full-width"><label>Target Sites</label>
        <div style="display:flex;gap:16px;margin-top:4px">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:0.9rem;color:var(--text-secondary)">
            <input type="checkbox" id="prof-linkedin" ${(p.sites || []).includes("linkedin") ? "checked" : ""}> LinkedIn
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:0.9rem;color:var(--text-secondary)">
            <input type="checkbox" id="prof-indeed" ${(p.sites || []).includes("indeed") ? "checked" : ""}> Indeed
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:0.9rem;color:var(--text-secondary)">
            <input type="checkbox" id="prof-glassdoor" ${(p.sites || []).includes("glassdoor") ? "checked" : ""}> Glassdoor
          </label>
        </div>
      </div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveProfile(${idx})">Save Profile</button>`,
  );
};

window.saveProfile = async function (idx) {
  const sites = [];
  if (document.getElementById("prof-linkedin")?.checked) sites.push("linkedin");
  if (document.getElementById("prof-indeed")?.checked) sites.push("indeed");
  if (document.getElementById("prof-glassdoor")?.checked)
    sites.push("glassdoor");

  const profile = {
    id: profilesData[idx]?.id || Date.now().toString(),
    title: getVal("prof-title"),
    keywords: getVal("prof-keywords")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    location: getVal("prof-location"),
    remoteOnly: getVal("prof-remote"),
    sites,
  };

  if (idx === -1) {
    profilesData.push(profile);
  } else {
    profilesData[idx] = profile;
  }
  renderProfiles(profilesData);
  closeModal();
  await _persistProfiles();
};

window.deleteProfile = async function (idx) {
  profilesData.splice(idx, 1);
  renderProfiles(profilesData);
  await _persistProfiles();
};

async function _persistProfiles() {
  try {
    await api("PATCH", "/api/config/jobProfiles", profilesData);
    config.jobProfiles = profilesData;
    updateDashboardStats();
  } catch (err) {
    showToast("Failed to save profiles", "error");
  }
}

// ═══════════════════════
//  Q&A BANK
// ═══════════════════════
async function loadQABank() {
  try {
    qaList = await api("GET", "/api/qa");
    renderQAList(qaList);
  } catch {
    /* ignore */
  }
}

function renderQAList(data) {
  const container = document.getElementById("qaList");
  if (!data || data.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
      <p>No Q&A pairs yet.</p></div>`;
    return;
  }
  container.innerHTML = data
    .map(
      (q) => `
    <div class="qa-item">
      <div class="qa-question">Q: ${esc(q.question)}</div>
      <div class="qa-answer">A: ${esc(q.answer)}</div>
      <div class="qa-meta">Added: ${new Date(q.addedAt).toLocaleDateString()} ${q.source ? "· Source: " + esc(q.source) : ""}</div>
      <div class="qa-actions">
        <button class="btn btn-secondary btn-sm" onclick="editQA('${esc(q.id)}')">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteQA('${esc(q.id)}')">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}

window.editQA = function (id) {
  const q = qaList.find((x) => x.id === id) || {};
  openModal(
    "Edit Q&A",
    `
    <div class="form-grid">
      <div class="form-group full-width"><label>Question</label><input class="form-input" id="qa-q" value="${esc(q.question || "")}"></div>
      <div class="form-group full-width"><label>Answer</label><textarea class="form-input" id="qa-a" rows="3">${esc(q.answer || "")}</textarea></div>
    </div>
  `,
    `<button class="btn btn-primary" onclick="saveQA('${id}')">Save</button>`,
  );
};

window.saveQA = async function (id) {
  const question = getVal("qa-q");
  const answer = getVal("qa-a");
  if (!question || !answer)
    return showToast("Both question and answer required", "warning");
  if (id === "new") {
    await api("POST", "/api/qa", { question, answer });
  } else {
    await api("PUT", `/api/qa/${id}`, { question, answer });
  }
  showToast("Q&A saved", "success");
  closeModal();
  loadQABank();
};

window.deleteQA = async function (id) {
  await api("DELETE", `/api/qa/${id}`);
  showToast("Q&A deleted", "success");
  loadQABank();
};

// ═══════════════════════
//  APPLIED JOBS
// ═══════════════════════
async function loadAppliedJobs() {
  try {
    appliedJobs = await api("GET", "/api/applied");
    renderAppliedJobs(appliedJobs);
  } catch {
    /* ignore */
  }
}

function renderAppliedJobs(data) {
  const filter = document.getElementById("appliedFilter").value;
  const filtered =
    filter === "all" ? data : data.filter((j) => j.status === filter);
  const container = document.getElementById("appliedList");
  if (!filtered || filtered.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
      <p>No applications match this filter.</p></div>`;
    return;
  }
  container.innerHTML = filtered
    .map(
      (j) => `
    <div class="list-item">
      <div class="applied-job-info">
        <div class="applied-job-title">${esc(j.title || "Unknown")}</div>
        <div class="applied-job-company">${esc(j.company || "")} ${j.url ? '· <a href="' + esc(j.url) + '" target="_blank">View</a>' : ""}</div>
        <div class="applied-job-date">${j.appliedAt ? new Date(j.appliedAt).toLocaleDateString() : ""}</div>
      </div>
      <div class="list-item-actions">
        <span class="status-badge ${esc(j.status || "applied")}">${esc(j.status || "applied")}</span>
        <select class="form-input" style="width:auto;padding:4px 28px 4px 8px;font-size:0.78rem" onchange="updateJobStatus('${esc(j.id)}', this.value)">
          ${["applied", "under-review", "interview", "offer", "rejected"].map((s) => `<option value="${s}" ${j.status === s ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
    </div>
  `,
    )
    .join("");
}

window.updateJobStatus = async function (id, status) {
  await api("PATCH", `/api/applied/${id}`, { status });
  showToast("Status updated", "success");
  loadAppliedJobs();
  loadAppliedStats();
};

// Filter change
document.addEventListener("DOMContentLoaded", () => {
  document
    .getElementById("appliedFilter")
    ?.addEventListener("change", () => renderAppliedJobs(appliedJobs));
});

// ═══════════════════════
//  PLAYBOOKS
// ═══════════════════════
async function loadPlaybooks() {
  try {
    playbooks = await api("GET", "/api/playbooks");
    renderPlaybooks(playbooks);
  } catch {
    /* ignore */
  }
}

function renderPlaybooks(data) {
  const container = document.getElementById("playbooksList");
  if (!data || data.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
      <p>No playbooks learned yet.</p></div>`;
    return;
  }
  container.innerHTML = data
    .map(
      (p) => `
    <div class="list-item">
      <div class="list-item-info">
        <div class="list-item-title">${esc(p.domain || "")}</div>
        <div class="list-item-subtitle">${p.steps ? p.steps + " steps" : ""} ${p.lastUsed ? "· Last used: " + new Date(p.lastUsed).toLocaleDateString() : ""}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-danger btn-sm" onclick="deletePlaybook('${esc(p.domain)}')">Delete</button>
      </div>
    </div>
  `,
    )
    .join("");
}

window.deletePlaybook = async function (domain) {
  await api("DELETE", `/api/playbooks/${domain}`);
  showToast("Playbook deleted", "success");
  loadPlaybooks();
};

// ═══════════════════════
//  RUN LOGS
// ═══════════════════════
async function loadRunLogs() {
  try {
    runLogs = await api("GET", "/api/logs");
    renderRunLogs(runLogs);
  } catch {
    /* ignore */
  }
}

function renderRunLogs(data) {
  const container = document.getElementById("runLogsList");
  if (!data || data.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
      <p>No runs yet.</p></div>`;
    return;
  }
  container.innerHTML = data
    .map(
      (l) => `
    <div class="log-item" onclick="toggleLogDetails(this, '${esc(l.id)}')">
      <div class="log-header">
        <span class="log-id">${esc(l.id || "")}</span>
        <span class="log-time">${l.startedAt ? new Date(l.startedAt).toLocaleString() : ""}</span>
      </div>
      <div class="log-stats">
        <span style="color:var(--success)">✓ ${l.totalApplied || 0} applied</span>
        <span style="color:var(--warning)">⊘ ${l.totalSkipped || 0} skipped</span>
        <span style="color:var(--danger)">✗ ${l.totalFailed || 0} failed</span>
        <span class="status-badge ${l.status || "completed"}">${esc(l.status || "")}</span>
      </div>
      <div class="log-details" id="details-${esc(l.id)}"></div>
    </div>
  `,
    )
    .join("");
}

window.toggleLogDetails = async function (el, id) {
  const details = el.querySelector(".log-details");
  if (details.classList.contains("open")) {
    details.classList.remove("open");
    return;
  }
  // Fetch details
  try {
    const data = await api("GET", `/api/logs/${id}`);
    details.innerHTML =
      (data.details || [])
        .map(
          (d) => `
      <div class="log-detail-item">
        <span class="type-${d.type}">[${d.type}]</span> ${esc(d.message || "")}
        <span style="float:right;color:var(--text-muted)">${d.timestamp ? new Date(d.timestamp).toLocaleTimeString() : ""}</span>
      </div>
    `,
        )
        .join("") || '<div class="log-detail-item">No details available</div>';
    details.classList.add("open");
  } catch {
    details.innerHTML =
      '<div class="log-detail-item type-error">Failed to load details</div>';
    details.classList.add("open");
  }
};

// ═══════════════════════
//  BUTTONS
// ═══════════════════════
function setupButtons() {
  // Run Now
  document.getElementById("btnRunNow").addEventListener("click", async () => {
    const btn = document.getElementById("btnRunNow");
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Running...';
    updateEngineStatus("running");
    try {
      await api("POST", "/api/runner");
      showToast("Automation run started!", "success");
      // Poll status
      pollRunStatus(btn);
    } catch (err) {
      showToast("Failed to start run", "error");
      btn.disabled = false;
      btn.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run Now';
      updateEngineStatus("idle");
    }
  });

  // Save Personal Info
  document
    .getElementById("btnSavePersonalInfo")
    .addEventListener("click", async () => {
      try {
        const pi = await collectPersonalInfo();
        await api("PATCH", "/api/config/personalInfo", pi);
        config.personalInfo = pi;
        showToast("Personal info saved!", "success");
      } catch (err) {
        showToast("Failed to save", "error");
      }
    });

  // Save Settings
  document
    .getElementById("btnSaveSettings")
    .addEventListener("click", async () => {
      try {
        const settings = collectSettings();
        const creds = collectCredentials();
        await api("PATCH", "/api/config/settings", settings);
        await api("PATCH", "/api/config/siteCredentials", creds);
        config.settings = settings;
        config.siteCredentials = creds;
        updateDashboardStats();
        showToast("Settings saved!", "success");
      } catch (err) {
        showToast("Failed to save settings", "error");
      }
    });

  // Add buttons
  document.getElementById("btnAddWork")?.addEventListener("click", () => {
    workHistoryData.push({});
    editWorkHistory(workHistoryData.length - 1);
  });
  document.getElementById("btnAddEdu")?.addEventListener("click", () => {
    educationData.push({});
    editEducation(educationData.length - 1);
  });
  document.getElementById("btnAddCert")?.addEventListener("click", () => {
    certData.push({});
    editCert(certData.length - 1);
  });
  document.getElementById("btnAddLang")?.addEventListener("click", () => {
    langData.push({});
    editLang(langData.length - 1);
  });
  document.getElementById("btnAddRef")?.addEventListener("click", () => {
    refData.push({});
    editRef(refData.length - 1);
  });
  document.getElementById("btnAddProfile")?.addEventListener("click", () => {
    editProfile(-1);
  });
  document.getElementById("btnAddQA")?.addEventListener("click", () => {
    openModal(
      "Add Q&A",
      `
      <div class="form-grid">
        <div class="form-group full-width"><label>Question</label><input class="form-input" id="qa-q" placeholder="Do you have X years of experience with Y?"></div>
        <div class="form-group full-width"><label>Answer</label><textarea class="form-input" id="qa-a" rows="3" placeholder="Yes, I have..."></textarea></div>
      </div>
    `,
      `<button class="btn btn-primary" onclick="saveQA('new')">Add Q&A</button>`,
    );
  });
}

// ═══════════════════════
//  ENGINE STATUS POLLING
// ═══════════════════════
async function pollRunStatus(btn) {
  const check = async () => {
    try {
      const status = await api("GET", "/api/runner/status");
      if (status.status === "running") {
        setTimeout(check, 3000);
      } else {
        btn.disabled = false;
        btn.innerHTML =
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run Now';
        updateEngineStatus(status.status === "failed" ? "failed" : "idle");
        loadAppliedStats();
        if (status.status === "completed") {
          showToast(
            `Run completed! Applied: ${status.applied || 0}`,
            "success",
          );
        } else if (status.status === "failed") {
          showToast(`Run failed: ${status.error || "Unknown error"}`, "error");
        }
      }
    } catch {
      setTimeout(check, 5000);
    }
  };
  setTimeout(check, 2000);
}

function updateEngineStatus(status) {
  const dot = document.querySelector("#engineStatus .status-dot");
  const text = document.querySelector("#engineStatus .status-text");
  dot.className = `status-dot ${status}`;
  const labels = {
    idle: "Engine Idle",
    running: "Engine Running",
    failed: "Last Run Failed",
    completed: "Engine Idle",
  };
  text.textContent = labels[status] || "Engine Idle";
}

// ═══════════════════════
//  UTILITY
// ═══════════════════════
function esc(str) {
  if (str === undefined || str === null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
