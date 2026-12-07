// LAYER 1: Imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// LAYER 2: Config & initialization
const firebaseConfig = {
  apiKey: "AIzaSyAVOvOxbEOvVU0oWEpqt9LrCgngnc0Gt4k",
  authDomain: "mayuran-automobiles-2e917.firebaseapp.com",
  projectId: "mayuran-automobiles-2e917",
  storageBucket: "mayuran-automobiles-2e917.firebasestorage.app",
  messagingSenderId: "669232749320",
  appId: "1:669232749320:web:edd07b0a1481426f2a2abd",
  measurementId: "G-425BN83KYK"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Shared showroom database document in Cloud Firestore
const FIRESTORE_COLLECTION = "showroom_manager";
const FIRESTORE_DOC_ID = "main_database";

const DEFAULT_INVOICE_SETTINGS = {
  shopName: "Mayuran Automobiles",
  subtitle: "Two-Wheeler Multi-Brand Sales, Service & Spares",
  contact: "8903332298",
  branchContacts: {},
  address: "",
  prefix: "MA-",
  customerSignLabel: "Customer Signature",
  authSignLabel: "Authorized Signatory - Mayuran Automobiles",
  footerNote: ""
};

const DEFAULT_MASTERS = {
  branches: [],
  models: ["EV Scooter", "EV Commuter", "EV Plus"],
  variants: ["Standard", "Pro", "Plus"],
  colors: ["Glossy White", "Matte Black", "Ocean Blue", "Silver Grey"],
  parts: [
    { name: "Brake pad", price: 250 },
    { name: "Brake oil", price: 120 },
    { name: "Switch", price: 180 },
    { name: "Key set", price: 450 },
    { name: "Indicator switch", price: 160 }
  ],
  invoiceSettings: { ...DEFAULT_INVOICE_SETTINGS, branchContacts: {} }
};

function toSentenceCase(val) {
  const s = String(val ?? "").trim().replace(/\s+/g, " ");
  if (!s) return "";
  const lower = s.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function normalizeInvoiceSettings(inv) {
  const src = inv && typeof inv === "object" ? inv : {};
  const rawBranchContacts = src.branchContacts && typeof src.branchContacts === "object" ? src.branchContacts : {};
  const branchContacts = {};
  Object.keys(rawBranchContacts).forEach(k => {
    const sc = toSentenceCase(k);
    if (sc && !(sc.toLowerCase() in Object.fromEntries(Object.keys(branchContacts).map(x => [x.toLowerCase(), x])))) {
      branchContacts[sc] = String(rawBranchContacts[k] ?? "").trim();
    }
  });
  return {
    shopName: String(src.shopName ?? DEFAULT_INVOICE_SETTINGS.shopName).trim() || DEFAULT_INVOICE_SETTINGS.shopName,
    subtitle: String(src.subtitle ?? DEFAULT_INVOICE_SETTINGS.subtitle).trim(),
    contact: String(src.contact ?? DEFAULT_INVOICE_SETTINGS.contact).trim(),
    branchContacts,
    address: String(src.address ?? DEFAULT_INVOICE_SETTINGS.address).trim(),
    prefix: String(src.prefix ?? DEFAULT_INVOICE_SETTINGS.prefix).trim() || DEFAULT_INVOICE_SETTINGS.prefix,
    customerSignLabel: String(src.customerSignLabel ?? DEFAULT_INVOICE_SETTINGS.customerSignLabel).trim() || DEFAULT_INVOICE_SETTINGS.customerSignLabel,
    authSignLabel: String(src.authSignLabel ?? DEFAULT_INVOICE_SETTINGS.authSignLabel).trim() || DEFAULT_INVOICE_SETTINGS.authSignLabel,
    footerNote: String(src.footerNote ?? DEFAULT_INVOICE_SETTINGS.footerNote).trim()
  };
}

function normalizeMasters(m) {
  const rawBranches = Array.isArray(m?.branches) ? m.branches : [];
  const branchMap = new Map();
  rawBranches.forEach(x => {
    const sc = toSentenceCase(x);
    if (sc && !branchMap.has(sc.toLowerCase())) branchMap.set(sc.toLowerCase(), sc);
  });
  const branches = Array.from(branchMap.values());

  const models = Array.isArray(m?.models) && m.models.length ? [...new Set(m.models.map(x => toSentenceCase(x)).filter(Boolean))] : [...DEFAULT_MASTERS.models];
  const variants = Array.isArray(m?.variants) && m.variants.length ? [...new Set(m.variants.map(x => toSentenceCase(x)).filter(Boolean))] : [...DEFAULT_MASTERS.variants];
  const colors = Array.isArray(m?.colors) && m.colors.length ? [...new Set(m.colors.map(x => toSentenceCase(x)).filter(Boolean))] : [...DEFAULT_MASTERS.colors];
  const rawParts = Array.isArray(m?.parts) && m.parts.length ? m.parts : DEFAULT_MASTERS.parts;
  const partsMap = new Map();
  rawParts.forEach(p => {
    const pName = typeof p === "string" ? toSentenceCase(p) : toSentenceCase(p?.name || "");
    const pPrice = typeof p === "string" ? 0 : Number(p?.price || 0);
    if (pName && !partsMap.has(pName.toLowerCase())) {
      partsMap.set(pName.toLowerCase(), { name: pName, price: isNaN(pPrice) ? 0 : pPrice });
    }
  });
  const invoiceSettings = normalizeInvoiceSettings(m?.invoiceSettings);
  branches.forEach(b => {
    if (!(b in invoiceSettings.branchContacts)) {
      invoiceSettings.branchContacts[b] = "";
    }
  });
  return {
    branches,
    models,
    variants,
    colors,
    parts: Array.from(partsMap.values()),
    invoiceSettings
  };
}

function normalizeDatabasePayload(parsed) {
  const src = parsed && typeof parsed === "object" ? parsed : {};
  const customers = Array.isArray(src.customers) ? src.customers.map(c => ({ ...c, vehicles: Array.isArray(c?.vehicles) ? [...c.vehicles] : [] })) : [];
  const services = Array.isArray(src.services) ? [...src.services] : [];
  const spareSales = Array.isArray(src.spareSales) ? [...src.spareSales] : [];
  const masters = normalizeMasters(src.masters);
  const seenCustomerIds = new Set();

  customers.forEach(c => {
    if (!c) return;
    if (!c.id || seenCustomerIds.has(c.id)) {
      c.id = "CUS-" + uid();
    }
    seenCustomerIds.add(c.id);

    if (c.branch) {
      const sc = toSentenceCase(c.branch);
      c.branch = sc;
      if (!masters.branches.some(b => b.toLowerCase() === sc.toLowerCase())) {
        masters.branches.push(sc);
        if (!(sc in masters.invoiceSettings.branchContacts)) {
          masters.invoiceSettings.branchContacts[sc] = "";
        }
      }
    }
    if (Array.isArray(c.vehicles)) {
      c.vehicles.forEach(v => {
        if (v && !v.id) v.id = uid();
        if (v && v.boughtDate) {
          const iso = toIsoDate(v.boughtDate);
          v.boughtDate = iso ? formatDateDDMMYYYY(iso) : todayDDMMYYYY();
        }
      });
    }
  });

  return {
    customers,
    services,
    spareSales,
    masters
  };
}

function createEmptyState() {
  return {
    customers: [],
    services: [],
    spareSales: [],
    masters: normalizeMasters(DEFAULT_MASTERS)
  };
}

let state = createEmptyState();
let parsedCsv = { headers: [], rows: [] };
let currentPreview = [];
let selectedHistoryCustomerId = "";
let selectedHistoryVehicleId = "";
let editingMasterPartIndex = null;
let editingMasterString = { group: null, index: null };
let uidCounter = 0;

// --- CENTERED IN-APP MODAL POP-UP (ALERT & CONFIRM) ---
function ensureCenterModal() {
  let overlay = document.getElementById("centerDialogOverlay");
  if (overlay) return overlay;

  overlay = document.createElement("div");
  overlay.id = "centerDialogOverlay";
  overlay.className = "center-dialog-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `
    <div class="center-dialog-card">
      <h3 id="centerDialogTitle" class="center-dialog-title">Notice</h3>
      <p id="centerDialogMessage" class="center-dialog-message"></p>
      <div class="center-dialog-actions">
        <button type="button" id="centerDialogCancelBtn" class="secondary" style="padding:7px 14px; font-size:13px;">Cancel</button>
        <button type="button" id="centerDialogOkBtn" class="primary" style="padding:7px 14px; font-size:13px;">OK</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

function showCenterAlert(message, title = "Notice") {
  return new Promise(resolve => {
    const overlay = ensureCenterModal();
    const titleEl = document.getElementById("centerDialogTitle");
    const msgEl = document.getElementById("centerDialogMessage");
    const cancelBtn = document.getElementById("centerDialogCancelBtn");
    const okBtn = document.getElementById("centerDialogOkBtn");

    titleEl.textContent = title;
    msgEl.textContent = String(message ?? "");
    cancelBtn.style.display = "none";
    okBtn.textContent = "OK";
    okBtn.className = "primary";
    overlay.classList.add("open");
    okBtn.focus();

    const cleanup = () => {
      overlay.classList.remove("open");
      okBtn.removeEventListener("click", onOk);
      overlay.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      resolve();
    };
    const onOk = () => cleanup();
    const onBackdrop = e => { if (e.target === overlay) cleanup(); };
    const onKey = e => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        cleanup();
      }
    };

    okBtn.addEventListener("click", onOk);
    overlay.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
  });
}

function showCenterConfirm(message, title = "Confirm Action", dangerOk = false) {
  return new Promise(resolve => {
    const overlay = ensureCenterModal();
    const titleEl = document.getElementById("centerDialogTitle");
    const msgEl = document.getElementById("centerDialogMessage");
    const cancelBtn = document.getElementById("centerDialogCancelBtn");
    const okBtn = document.getElementById("centerDialogOkBtn");

    titleEl.textContent = title;
    msgEl.textContent = String(message ?? "");
    cancelBtn.style.display = "inline-flex";
    okBtn.textContent = "OK";
    okBtn.className = dangerOk ? "btn-delete-red" : "primary";
    overlay.classList.add("open");
    cancelBtn.focus();

    const finish = result => {
      overlay.classList.remove("open");
      okBtn.className = "primary";
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      overlay.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    const onBackdrop = e => { if (e.target === overlay) finish(false); };
    const onKey = e => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    };

    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
    overlay.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
  });
}

function getDatabaseDocRef() {
  return doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
}

async function loadFromFirebase() {
  const docRef = getDatabaseDocRef();
  const snap = await getDoc(docRef);
  if (snap.exists()) {
    state = normalizeDatabasePayload(snap.data());
  } else {
    state = createEmptyState();
    await saveToFirebase();
  }
}

async function saveToFirebase() {
  if (!auth.currentUser) {
    await showCenterAlert("Please log in first to save changes to Firebase.", "Authentication Required");
    return false;
  }
  try {
    const cleanPayload = normalizeDatabasePayload(state);
    await setDoc(getDatabaseDocRef(), {
      ...cleanPayload,
      updatedAt: Date.now(),
      updatedBy: auth.currentUser.email || auth.currentUser.uid
    });
    return true;
  } catch (e) {
    console.error("Error saving state to Firebase:", e);
    await showCenterAlert("Could not save data to Firebase: " + e.message, "Save Error");
    return false;
  }
}

// LAYER 3: Auth helpers & UI connection
const loginSection = document.getElementById("login-section");
const appSection = document.getElementById("app-section");
const authStatus = document.getElementById("auth-status");
const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("login-email");
const passwordInput = document.getElementById("login-password");
const loginErrorEl = document.getElementById("login-error");
const logoutControls = document.getElementById("logout-controls");
const logoutBtn = document.getElementById("logout-btn");
const confirmLogoutBtn = document.getElementById("confirm-logout-btn");
const togglePasswordBtn = document.getElementById("toggle-password-btn");
const eyeIconOpen = document.getElementById("eye-icon-open");
const eyeIconClosed = document.getElementById("eye-icon-closed");

function setLoginError(msg) {
  if (!loginErrorEl) return;
  loginErrorEl.textContent = msg || "";
  loginErrorEl.style.display = msg ? "block" : "none";
}

async function loginUser(email, password) {
  setLoginError("");
  try {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
  } catch (error) {
    setLoginError("Login failed: " + error.message);
  }
}

async function logoutUser() {
  try {
    await signOut(auth);
  } catch (error) {
    await showCenterAlert("Logout failed: " + error.message, "Logout Error");
  }
}

function getRequestedInitialPage() {
  const currentFile = document.body?.dataset?.pageFile || "";
  const params = new URLSearchParams(window.location.search || "");
  const queryPage = (params.get("page") || "").trim();
  const hashPage = (window.location.hash || "").replace(/^#/, "").trim();
  const requested = queryPage || hashPage;

  if (currentFile === "index.html") {
    const validIndexPages = ["dashboard", "customers", "add", "services"];
    return validIndexPages.includes(requested) ? requested : "dashboard";
  }
  if (currentFile === "operations.html") {
    const validOpsPages = ["history", "add-service", "add-spare-sale"];
    return validOpsPages.includes(requested) ? requested : "history";
  }
  if (currentFile === "admin.html") {
    const validAdminPages = ["masters", "import"];
    return validAdminPages.includes(requested) ? requested : "masters";
  }
  return "dashboard";
}

function syncActiveTabHighlight(activePageId = "") {
  const currentFile = document.body?.dataset?.pageFile || "";
  const activeSection = document.querySelector(".page.active");
  const currentPageId = activePageId || activeSection?.id || getRequestedInitialPage();

  let navKey = "";
  if (currentFile === "admin.html") {
    navKey = currentPageId === "import" ? "import" : "masters";
  } else if (currentFile === "operations.html") {
    navKey = "history";
  } else {
    navKey = currentPageId === "add" ? "customers" : (currentPageId === "services" ? "services" : (currentPageId === "customers" ? "customers" : "dashboard"));
  }

  document.querySelectorAll("nav.tabs .tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.page === navKey);
  });
}

function activateInitialPage() {
  const id = getRequestedInitialPage();
  const target = document.getElementById(id);
  if (!target) return id;
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === id));
  syncActiveTabHighlight(id);
  return id;
}

// Show the requested section and highlight its tab immediately on load
activateInitialPage();

onAuthStateChanged(auth, async (user) => {
  if (user) {
    setLoginError("");
    if (authStatus) authStatus.textContent = "Signed in as: " + user.email + " · Loading Firebase data...";
    if (loginSection) loginSection.style.display = "none";
    if (appSection) appSection.style.display = "block";
    if (logoutControls) logoutControls.style.display = "inline-flex";
    if (logoutBtn) logoutBtn.style.display = "inline-flex";
    if (confirmLogoutBtn) confirmLogoutBtn.style.display = "none";

    try {
     await loadFromFirebase();
      const urlParams = new URLSearchParams(window.location.search || "");
      const paramCustomerId = (urlParams.get("customerId") || "").trim();
      const paramVehicleId = (urlParams.get("vehicleId") || "").trim();
      const paramVIndex = Number(urlParams.get("vIndex") || 0);

      if (paramCustomerId) {
        selectedHistoryCustomerId = paramCustomerId;
        selectedHistoryVehicleId = paramVehicleId;
      }

       const initialPage = getRequestedInitialPage();
      if (initialPage === "add-service") {
        await openNewServiceForm(paramCustomerId, isNaN(paramVIndex) ? 0 : paramVIndex, "");
        return;
      }
      if (initialPage === "add-spare-sale") {
        openSpareSaleForm("");
        return;
      }
      if (initialPage === "add") {
        resetCustomerForm();
      }
      activateInitialPage();
      renderAll();
	  
    }
	catch (error) {
      console.error("Error loading data from Firebase:", error);
      if (authStatus) authStatus.textContent = "Signed in as: " + user.email + " (Firebase read error)";
      await showCenterAlert("Failed to load data from Firebase: " + error.message, "Load Error");
    }
   } else {
    state = createEmptyState();
    selectedHistoryCustomerId = "";
    selectedHistoryVehicleId = "";
    editingMasterPartIndex = null;
    editingMasterString = { group: null, index: null };
    if (authStatus) authStatus.textContent = "Please log in.";
    if (loginSection) loginSection.style.display = "block";
    if (appSection) appSection.style.display = "none";
    if (logoutControls) logoutControls.style.display = "none";
    if (confirmLogoutBtn) confirmLogoutBtn.style.display = "none";

    const currentFile = document.body?.dataset?.pageFile || "";
    if (currentFile !== "index.html") {
      window.location.href = "index.html";
    }
  }
});

if (loginForm && emailInput && passwordInput) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await loginUser(emailInput.value.trim(), passwordInput.value);
  });
}

if (togglePasswordBtn && passwordInput) {
  togglePasswordBtn.addEventListener("click", () => {
    const isPassword = passwordInput.type === "password";
    passwordInput.type = isPassword ? "text" : "password";
    if (eyeIconOpen) eyeIconOpen.style.display = isPassword ? "none" : "inline";
    if (eyeIconClosed) eyeIconClosed.style.display = isPassword ? "inline" : "none";
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", () => {
    if (confirmLogoutBtn) {
      confirmLogoutBtn.style.display = confirmLogoutBtn.style.display === "none" ? "inline-flex" : "none";
    } else {
      logoutUser();
    }
  });
}

if (confirmLogoutBtn) {
  confirmLogoutBtn.addEventListener("click", async () => {
    await logoutUser();
  });
}

// --- APPLICATION LOGIC ---
function addUniqueMasterString(group, rawVal) {
  const formatted = toSentenceCase(rawVal);
  if (!formatted) return "";
  const existing = state.masters[group].find(x => String(x).trim().toLowerCase() === formatted.toLowerCase());
  if (existing) return existing;
  state.masters[group].push(formatted);
  if (group === "branches") {
    state.masters.invoiceSettings = normalizeInvoiceSettings(state.masters.invoiceSettings);
    if (!(formatted in state.masters.invoiceSettings.branchContacts)) {
      state.masters.invoiceSettings.branchContacts[formatted] = "";
    }
  }
  return formatted;
}

const TARGET_FIELDS = [
  { key: "name", label: "Customer name *" },
  { key: "mobile1", label: "Mobile number 1 *" },
  { key: "mobile2", label: "Mobile number 2" },
  { key: "email", label: "Email ID" },
  { key: "city", label: "City" },
  { key: "branch", label: "Branch" },
  { key: "bikeModel", label: "Bike model *" },
  { key: "bikeVariant", label: "Bike variant" },
  { key: "bikeColor", label: "Bike color" },
  { key: "regNo", label: "Registration number" },
  { key: "boughtDate", label: "Bought / Delivery date (DD-MM-YYYY)" },
  { key: "chassisNo", label: "Chassis number" },
  { key: "motorNo", label: "Motor number" },
  { key: "batteryNo", label: "Battery number" },
  { key: "chargerNo", label: "Charger number" }
];

// --- DD-MM-YYYY & ISO DATE HELPERS ---
function isValidYmd(y, m, d) {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toIsoDate(val) {
  if (!val) return "";
  const s = String(val).trim();
  if (!s) return "";

  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const y = Number(ymd[1]), m = Number(ymd[2]), d = Number(ymd[3]);
    if (isValidYmd(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return "";
  }

  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s.*)?$/);
  if (dmy) {
    let p1 = Number(dmy[1]);
    let p2 = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;

    let d = p1, m = p2;
    if (m > 12 && d <= 12) {
      d = p2;
      m = p1;
    }
    if (isValidYmd(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return "";
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = parsed.getMonth() + 1;
    const d = parsed.getDate();
    if (isValidYmd(y, m, d)) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  return "";
}

function formatDateDDMMYYYY(val) {
  if (!val) return "-";
  const iso = toIsoDate(val);
  if (!iso) return "-";
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function todayDDMMYYYY() {
  return formatDateDDMMYYYY(todayIso());
}

function addMonthsDDMMYYYY(dateVal, months) {
  const iso = toIsoDate(dateVal) || todayIso();
  const d = new Date(iso + "T12:00:00");
  if (isNaN(d.getTime())) {
    return todayDDMMYYYY();
  }
  const day = d.getDate();
  d.setMonth(d.getMonth() + Number(months || 0));
  if (d.getDate() < day) d.setDate(0);
  return formatDateDDMMYYYY(d.toISOString().slice(0, 10));
}

function compareDateStr(a, b) {
  return (toIsoDate(a) || "").localeCompare(toIsoDate(b) || "");
}

function uid() {
  uidCounter = (uidCounter + 1) % 100000;
  return Date.now().toString(36) + uidCounter.toString(36) + Math.random().toString(36).slice(2, 6);
}

function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function syncIntervalField() {
  const type = document.getElementById("svcType")?.value;
  const lbl = document.getElementById("svcIntervalDropdown")?.closest("label");
  if (lbl) lbl.style.display = REGULAR_SERVICE_TYPES.includes(type) ? "" : "none";
}
document.getElementById("svcType")?.addEventListener("change", syncIntervalField);

function showPage(pageId) {
  const currentFile = document.body?.dataset?.pageFile || "";
  if (currentFile === "index.html" && (pageId === "history" || pageId === "add-service" || pageId === "add-spare-sale")) {
    window.location.href = `operations.html?page=${encodeURIComponent(pageId)}`;
    return;
  }
  if (currentFile === "index.html" && (pageId === "masters" || pageId === "import")) {
    window.location.href = `admin.html?page=${encodeURIComponent(pageId)}`;
    return;
  }
  if ((currentFile === "operations.html" || currentFile === "admin.html") &&
      ["dashboard", "customers", "add", "services"].includes(pageId)) {
    window.location.href = `index.html?page=${encodeURIComponent(pageId)}`;
    return;
  }
  if (currentFile === "operations.html" && (pageId === "masters" || pageId === "import")) {
    window.location.href = `admin.html?page=${encodeURIComponent(pageId)}`;
    return;
  }
  if (currentFile === "admin.html" && (pageId === "history" || pageId === "add-service" || pageId === "add-spare-sale")) {
    window.location.href = `operations.html?page=${encodeURIComponent(pageId)}`;
    return;
  }

  try {
    document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === pageId));
    syncActiveTabHighlight(pageId);
  } catch (e) {
    console.error("Error switching page:", e);
  }
  renderAll();
}

document.querySelectorAll("nav.tabs .tab").forEach(btn => {
  btn.addEventListener("click", () => showPage(btn.dataset.page));
});

document.getElementById("goAdd")?.addEventListener("click", () => {
  resetCustomerForm();
  showPage("add");
});

const REGULAR_SERVICE_TYPES = ["First Service", "Paid Service"];
function isRegularService(s) { return REGULAR_SERVICE_TYPES.includes(s?.type); }

// --- SERVICE TRACKING & HISTORY RULES ---
function getVehicleServiceHistory(customerId, vehicle) {
  return state.services
    .filter(s => s.customerId === customerId && (s.vehicleId === vehicle.id || (vehicle.regNo && s.regNo === vehicle.regNo)))
    .sort((a, b) => compareDateStr(b.date, a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

function getVehicleDueInfo(customerId, vehicle) {
  const history = getVehicleServiceHistory(customerId, vehicle);
  const regularHistory = history.filter(isRegularService);
  const latestSvc = regularHistory[0] || null;

  let nextDate;
  let basis;
  if (latestSvc) {
    const months = Number(latestSvc.intervalMonths || 3);
    const validNext = toIsoDate(latestSvc.nextServiceDate);
    nextDate = validNext ? formatDateDDMMYYYY(validNext) : addMonthsDDMMYYYY(latestSvc.date, months);
    basis = "From service history (" + formatDateDDMMYYYY(latestSvc.date) + ")";
  } else {
    const baseBought = toIsoDate(vehicle.boughtDate) ? vehicle.boughtDate : todayDDMMYYYY();
    nextDate = addMonthsDDMMYYYY(baseBought, 1);
    basis = "First service (1 month from bought date)";
  }

  const nowIso = todayIso();
  const nextIso = toIsoDate(nextDate) || nowIso;
  const overdue = nowIso > nextIso;
  const dueToday = nowIso === nextIso;
  const daysDiff = Math.ceil((new Date(nextIso + "T00:00:00") - new Date(nowIso + "T00:00:00")) / 86400000);
  const upcoming30 = !overdue && !dueToday && !isNaN(daysDiff) && daysDiff >= 0 && daysDiff <= 30;

  return { nextDate, basis, overdue, dueToday, upcoming30, latestSvc, history, regularHistory };
}

function getMasterUsageSummary(group, label) {
  const target = String(label || "").trim().toLowerCase();
  if (!target) return { customerCount: 0, vehicleCount: 0, serviceCount: 0 };

  if (group === "branches") {
    const matchingCustomers = state.customers.filter(c => String(c.branch || "").trim().toLowerCase() === target);
    return { customerCount: matchingCustomers.length, vehicleCount: 0, serviceCount: 0 };
  }

  if (group === "models" || group === "variants" || group === "colors") {
    const field = group === "models" ? "bikeModel" : (group === "variants" ? "bikeVariant" : "bikeColor");
    const customerIds = new Set();
    let vehicleCount = 0;
    state.customers.forEach(c => {
      (c.vehicles || []).forEach(v => {
        if (String(v[field] || "").trim().toLowerCase() === target) {
          vehicleCount++;
          customerIds.add(c.id);
        }
      });
    });
    return { customerCount: customerIds.size, vehicleCount, serviceCount: 0 };
  }

  if (group === "parts") {
    let serviceCount = 0;
    const customerIds = new Set();
    state.services.forEach(s => {
      if ((s.partsList || []).some(p => String(p.name || "").trim().toLowerCase() === target)) {
        serviceCount++;
        if (s.customerId) customerIds.add(s.customerId);
      }
    });
    (state.spareSales || []).forEach(sale => {
      if ((sale.partsList || []).some(p => String(p.name || "").trim().toLowerCase() === target)) {
        serviceCount++;
        if (sale.customerId) customerIds.add(sale.customerId);
      }
    });
    return { customerCount: customerIds.size, vehicleCount: 0, serviceCount };
  }

  return { customerCount: 0, vehicleCount: 0, serviceCount: 0 };
}

function syncBranchDropdowns() {
  const branchSel = document.getElementById("branch");
  const filterSel = document.getElementById("branchFilter");
  if (!branchSel && !filterSel) return;

  if (branchSel) {
    const curBranch = branchSel.value;
    branchSel.innerHTML = '<option value="">Select branch...</option>' +
      state.masters.branches.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join("");
    if (state.masters.branches.includes(curBranch)) branchSel.value = curBranch;
  }

  if (filterSel) {
    const curFilter = filterSel.value;
    filterSel.innerHTML = '<option value="">All branches</option>' +
      state.masters.branches.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join("");
    if (state.masters.branches.includes(curFilter)) filterSel.value = curFilter;
  }
}

function renderBranchContactInputs() {
  const box = document.getElementById("branchContactList");
  if (!box) return;
  const inv = normalizeInvoiceSettings(state.masters.invoiceSettings);
  if (!state.masters.branches.length) {
    box.innerHTML = '<div style="font-size:12px; color:#667085;">No branches configured yet.</div>';
    return;
  }
  box.innerHTML = state.masters.branches.map(b => {
    const val = inv.branchContacts[b] ?? "";
    return `
      <div class="branch-contact-row">
        <span>${esc(b)}</span>
        <input type="text" class="branch-contact-input" data-branch-name="${esc(b)}" value="${esc(val)}" placeholder="Mobile number for ${esc(b)}">
      </div>
    `;
  }).join("");
}

function getMasterWarnElementId(group) {
  const map = {
    branches: "warn-masterBranch",
    models: "warn-masterModel",
    variants: "warn-masterVariant",
    colors: "warn-masterColor",
    parts: "warn-masterPart"
  };
  return map[group] || "";
}

const EDIT_PENCIL_ICON = `
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9"></path>
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
  </svg>
`;

function renderStringMasterList(listId, group, placeholderLabel) {
  const listEl = document.getElementById(listId);
  if (!listEl) return;

  listEl.innerHTML = state.masters[group].map((item, i) => {
    const isEditing = editingMasterString.group === group && editingMasterString.index === i;
    if (isEditing) {
      return `
        <li>
          <input type="text" id="editMasterStringInput" value="${esc(item)}" placeholder="${esc(placeholderLabel)}" style="flex:1; min-width:120px; padding:4px 7px; font-size:12px;" onkeydown="if(event.key==='Enter'){event.preventDefault();saveEditMasterString('${group}', ${i});}else if(event.key==='Escape'){event.preventDefault();cancelEditMasterString();}">
          <div class="inline-actions">
            <button type="button" class="primary" style="padding:3px 8px; font-size:11px;" onclick="saveEditMasterString('${group}', ${i})">Save</button>
            <button type="button" class="secondary" style="padding:3px 8px; font-size:11px;" onclick="cancelEditMasterString()">Cancel</button>
          </div>
        </li>
      `;
    }
    return `
      <li>
        <span>${esc(item)}</span>
        <div class="action-row-single">
          <button type="button" class="icon-btn edit" title="Edit ${esc(item)}" aria-label="Edit ${esc(item)}" onclick="startEditMasterString('${group}', ${i})">${EDIT_PENCIL_ICON}</button>
          <button type="button" class="btn-delete-red" onclick="removeMasterItem('${group}', ${i})">Remove</button>
        </div>
      </li>
    `;
  }).join("");
}

function cancelEditMasterString() {
  const group = editingMasterString.group;
  editingMasterString = { group: null, index: null };
  if (group) {
    const warnId = getMasterWarnElementId(group);
    const warn = warnId ? document.getElementById(warnId) : null;
    if (warn) warn.style.display = "none";
  }
  renderMastersTab();
}

function startEditMasterString(group, index) {
  editingMasterString = { group, index };
  editingMasterPartIndex = null;
  const warn = document.getElementById(getMasterWarnElementId(group));
  if (warn) warn.style.display = "none";
  renderMastersTab();
  setTimeout(() => {
    const inp = document.getElementById("editMasterStringInput");
    if (inp) { inp.focus(); inp.select(); }
  }, 0);
}
async function saveEditMasterString(group, index) {
  const input = document.getElementById("editMasterStringInput");
  const warnId = getMasterWarnElementId(group);
  const warn = warnId ? document.getElementById(warnId) : null;
  const formatted = toSentenceCase(input?.value || "");
  if (!formatted) return;

  const duplicate = state.masters[group].some((item, idx) => idx !== index && String(item).trim().toLowerCase() === formatted.toLowerCase());
  if (duplicate) {
    if (warn) {
      warn.textContent = "Warning: Item already exists!";
      warn.style.display = "block";
    }
    return;
  }

  if (warn) warn.style.display = "none";
  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  const snapshotCustomers = JSON.parse(JSON.stringify(state.customers));
  const oldLabel = state.masters[group][index];
  state.masters[group][index] = formatted;

  if (oldLabel && oldLabel !== formatted) {
    const oldLower = String(oldLabel).trim().toLowerCase();

    if (group === "branches") {
      state.masters.invoiceSettings = normalizeInvoiceSettings(state.masters.invoiceSettings);
      const existingContact = state.masters.invoiceSettings.branchContacts[oldLabel] ?? "";
      delete state.masters.invoiceSettings.branchContacts[oldLabel];
      if (!(formatted in state.masters.invoiceSettings.branchContacts) || !state.masters.invoiceSettings.branchContacts[formatted]) {
        state.masters.invoiceSettings.branchContacts[formatted] = existingContact;
      }
      state.customers.forEach(c => {
        if (String(c.branch || "").trim().toLowerCase() === oldLower) {
          c.branch = formatted;
        }
      });
    } else if (group === "models" || group === "variants" || group === "colors") {
      const field = group === "models" ? "bikeModel" : (group === "variants" ? "bikeVariant" : "bikeColor");
      state.customers.forEach(c => {
        (c.vehicles || []).forEach(v => {
          if (String(v[field] || "").trim().toLowerCase() === oldLower) {
            v[field] = formatted;
          }
        });
      });
    }
  }

  if (!(await saveToFirebase())) {
    state.masters = snapshotMasters;
    state.customers = snapshotCustomers;
    renderMastersTab();
    return;
  }

  editingMasterString = { group: null, index: null };
  syncBranchDropdowns();
  renderAll();
}
function renderMastersTab() {
  const bList = document.getElementById("masterBranchList");
  const mList = document.getElementById("masterModelList");
  const vList = document.getElementById("masterVariantList");
  const cList = document.getElementById("masterColorList");
  const pList = document.getElementById("masterPartList");
  if (!bList || !mList || !vList || !cList || !pList) return;

  renderStringMasterList("masterBranchList", "branches", "Branch name");
  renderStringMasterList("masterModelList", "models", "Bike model");
  renderStringMasterList("masterVariantList", "variants", "Bike variant");
  renderStringMasterList("masterColorList", "colors", "Bike color");

  pList.innerHTML = state.masters.parts.map((p, i) => {
    if (editingMasterPartIndex === i) {
      return `
        <li>
          <div style="display:flex; gap:6px; flex:1; flex-wrap:wrap;">
            <input type="text" id="editPartNameInput" value="${esc(p.name)}" style="flex:1; min-width:110px; padding:4px 7px; font-size:12px;" onkeydown="if(event.key==='Enter'){event.preventDefault();saveEditPart(${i});}else if(event.key==='Escape'){event.preventDefault();cancelEditPart();}">
            <input type="number" min="0" step="0.01" id="editPartPriceInput" value="${Number(p.price || 0)}" style="width:85px; padding:4px 7px; font-size:12px;" onkeydown="if(event.key==='Enter'){event.preventDefault();saveEditPart(${i});}else if(event.key==='Escape'){event.preventDefault();cancelEditPart();}">
          </div>
          <div class="inline-actions">
            <button type="button" class="primary" style="padding:3px 8px; font-size:11px;" onclick="saveEditPart(${i})">Save</button>
            <button type="button" class="secondary" style="padding:3px 8px; font-size:11px;" onclick="cancelEditPart()">Cancel</button>
          </div>
        </li>
      `;
    }
    return `
      <li>
        <span><strong>${esc(p.name)}</strong> — ₹${Number(p.price || 0).toFixed(2)}</span>
        <div class="action-row-single">
          <button type="button" class="secondary" style="padding:3px 8px; font-size:11px;" onclick="startEditPart(${i})">Edit</button>
          <button type="button" class="btn-delete-red" onclick="removeMasterItem('parts', ${i})">Remove</button>
        </div>
      </li>
    `;
  }).join("");

  const inv = normalizeInvoiceSettings(state.masters.invoiceSettings);
  const invShopName = document.getElementById("invShopName");
  if (!invShopName) return;
  invShopName.value = inv.shopName;
  document.getElementById("invSubtitle").value = inv.subtitle;
  document.getElementById("invContact").value = inv.contact;
  document.getElementById("invAddress").value = inv.address;
  document.getElementById("invPrefix").value = inv.prefix;
  document.getElementById("invCustomerSignLabel").value = inv.customerSignLabel;
  document.getElementById("invAuthSignLabel").value = inv.authSignLabel;
  document.getElementById("invFooterNote").value = inv.footerNote;
  renderBranchContactInputs();
}

document.getElementById("saveInvoiceSettingsBtn")?.addEventListener("click", async () => {
  const branchContacts = {};
  document.querySelectorAll("#branchContactList .branch-contact-input").forEach(inp => {
    const bName = inp.dataset.branchName;
    if (bName) branchContacts[bName] = inp.value.trim();
  });

  const nextInv = normalizeInvoiceSettings({
    shopName: document.getElementById("invShopName").value,
    subtitle: document.getElementById("invSubtitle").value,
    contact: document.getElementById("invContact").value,
    branchContacts,
    address: document.getElementById("invAddress").value,
    prefix: document.getElementById("invPrefix").value,
    customerSignLabel: document.getElementById("invCustomerSignLabel").value,
    authSignLabel: document.getElementById("invAuthSignLabel").value,
    footerNote: document.getElementById("invFooterNote").value
  });

  const prevInv = state.masters.invoiceSettings;
  state.masters.invoiceSettings = nextInv;
  if (!(await saveToFirebase())) {
    state.masters.invoiceSettings = prevInv;
    return;
  }
  const msg = document.getElementById("invSettingsSavedMsg");
  if (msg) {
    msg.style.display = "inline";
    setTimeout(() => { msg.style.display = "none"; }, 2200);
  }
});

function startEditPart(index) {
  editingMasterPartIndex = index;
  const warn = document.getElementById("warn-masterPart");
  if (warn) warn.style.display = "none";
  renderMastersTab();
  setTimeout(() => {
    const inp = document.getElementById("editPartNameInput");
    if (inp) {
      inp.focus();
      inp.select();
    }
  }, 0);
}

function cancelEditPart() {
  editingMasterPartIndex = null;
  const warn = document.getElementById("warn-masterPart");
  if (warn) warn.style.display = "none";
  renderMastersTab();
}

async function saveEditPart(index) {
  const nameEl = document.getElementById("editPartNameInput");
  const priceEl = document.getElementById("editPartPriceInput");
  const warn = document.getElementById("warn-masterPart");
  const newName = toSentenceCase(nameEl?.value || "");
  const newPrice = Number(priceEl?.value || 0);
  if (!newName) return;

  const dup = state.masters.parts.some((p, idx) => idx !== index && p.name.toLowerCase() === newName.toLowerCase());
  if (dup) {
    if (warn) {
      warn.textContent = "Warning: Another part with this name already exists!";
      warn.style.display = "block";
    }
    return;
  }

  if (warn) warn.style.display = "none";
  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  state.masters.parts[index] = { name: newName, price: isNaN(newPrice) ? 0 : newPrice };
  if (!(await saveToFirebase())) {
    state.masters = snapshotMasters;
    renderMastersTab();
    return;
  }
  editingMasterPartIndex = null;
  renderMastersTab();
}

async function removeMasterItem(group, index) {
  const item = state.masters[group]?.[index];
  if (!item) return;
  const label = typeof item === "string" ? item : (item?.name || "item");
  const usage = getMasterUsageSummary(group, label);

  let usageNote = "";
  if (group === "branches" && usage.customerCount > 0) {
    usageNote = `\n\nIn Use Alert: ${usage.customerCount} customer(s) currently have the branch "${label}" assigned in the database.`;
  } else if ((group === "models" || group === "variants" || group === "colors") && usage.vehicleCount > 0) {
    const typeLabel = group === "models" ? "model" : (group === "variants" ? "variant" : "color");
    usageNote = `\n\nIn Use Alert: ${usage.customerCount} customer(s) (${usage.vehicleCount} vehicle(s)) currently use the ${typeLabel} "${label}".`;
  } else if (group === "parts" && usage.serviceCount > 0) {
    usageNote = `\n\nIn Use Alert: "${label}" is recorded in ${usage.serviceCount} service/spare record(s) across ${usage.customerCount} customer(s).`;
  }

  const baseWarning = group === "parts"
    ? `Are you sure you want to remove part "${label}" from Master Data?`
    : `Are you sure you want to remove "${label}" from ${group}?`;

  const confirmed = await showCenterConfirm(baseWarning + usageNote, "Confirm Removal", true);
  if (!confirmed) {
    renderMastersTab();
    return;
  }

  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  const nextMasters = JSON.parse(JSON.stringify(state.masters));
  nextMasters[group].splice(index, 1);
  if (group === "branches" && nextMasters.invoiceSettings?.branchContacts) {
    delete nextMasters.invoiceSettings.branchContacts[label];
  }

  state.masters = nextMasters;
  const saved = await saveToFirebase();
  if (!saved) {
    state.masters = snapshotMasters;
    renderMastersTab();
    return;
  }

  if (group === "parts") {
    if (editingMasterPartIndex === index) editingMasterPartIndex = null;
    else if (typeof editingMasterPartIndex === "number" && editingMasterPartIndex > index) editingMasterPartIndex--;
  } else if (editingMasterString.group === group) {
    if (editingMasterString.index === index) editingMasterString = { group: null, index: null };
    else if (typeof editingMasterString.index === "number" && editingMasterString.index > index) editingMasterString.index--;
  }

  syncBranchDropdowns();
  renderMastersTab();
}

async function addMasterStringItem(group, inputId, warnId) {
  const input = document.getElementById(inputId);
  const warn = document.getElementById(warnId);
  if (!input) return;
  const formatted = toSentenceCase(input.value);
  if (!formatted) return;
  const existing = state.masters[group].find(x => String(x).trim().toLowerCase() === formatted.toLowerCase());
  if (existing) {
    if (warn) {
      warn.textContent = "Warning: Item already exists!";
      warn.style.display = "block";
    }
    return;
  }
  if (warn) warn.style.display = "none";
  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  addUniqueMasterString(group, formatted);
  if (!(await saveToFirebase())) {
    state.masters = snapshotMasters;
    return;
  }
  input.value = "";
  syncBranchDropdowns();
  renderMastersTab();
}

function bindEnterKey(inputId, actionFn) {
  const el = document.getElementById(inputId);
  if (!el) return;
  el.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      actionFn();
    }
  });
}

document.getElementById("addMasterBranchBtn")?.addEventListener("click", () => addMasterStringItem("branches", "masterBranchInput", "warn-masterBranch"));
document.getElementById("masterBranchInput")?.addEventListener("input", () => {
  const w = document.getElementById("warn-masterBranch");
  if (w) w.style.display = "none";
});
bindEnterKey("masterBranchInput", () => addMasterStringItem("branches", "masterBranchInput", "warn-masterBranch"));

document.getElementById("addMasterModelBtn")?.addEventListener("click", () => addMasterStringItem("models", "masterModelInput", "warn-masterModel"));
document.getElementById("masterModelInput")?.addEventListener("input", () => {
  const w = document.getElementById("warn-masterModel");
  if (w) w.style.display = "none";
});
bindEnterKey("masterModelInput", () => addMasterStringItem("models", "masterModelInput", "warn-masterModel"));

document.getElementById("addMasterVariantBtn")?.addEventListener("click", () => addMasterStringItem("variants", "masterVariantInput", "warn-masterVariant"));
document.getElementById("masterVariantInput")?.addEventListener("input", () => {
  const w = document.getElementById("warn-masterVariant");
  if (w) w.style.display = "none";
});
bindEnterKey("masterVariantInput", () => addMasterStringItem("variants", "masterVariantInput", "warn-masterVariant"));

document.getElementById("addMasterColorBtn")?.addEventListener("click", () => addMasterStringItem("colors", "masterColorInput", "warn-masterColor"));
document.getElementById("masterColorInput")?.addEventListener("input", () => {
  const w = document.getElementById("warn-masterColor");
  if (w) w.style.display = "none";
});
bindEnterKey("masterColorInput", () => addMasterStringItem("colors", "masterColorInput", "warn-masterColor"));

async function handleAddMasterPart() {
  const nameInput = document.getElementById("masterPartNameInput");
  const priceInput = document.getElementById("masterPartPriceInput");
  const warn = document.getElementById("warn-masterPart");
  if (!nameInput || !priceInput) return;
  const name = toSentenceCase(nameInput.value);
  if (!name) return;
  if (state.masters.parts.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    if (warn) {
      warn.textContent = "Warning: Part already exists!";
      warn.style.display = "block";
    }
    return;
  }
  if (warn) warn.style.display = "none";
  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  state.masters.parts.push({ name, price: Number(priceInput.value || 0) });
  if (!(await saveToFirebase())) {
    state.masters = snapshotMasters;
    return;
  }
  nameInput.value = "";
  priceInput.value = "";
  renderMastersTab();
}

document.getElementById("addMasterPartBtn")?.addEventListener("click", handleAddMasterPart);
document.getElementById("masterPartNameInput")?.addEventListener("input", () => {
  const w = document.getElementById("warn-masterPart");
  if (w) w.style.display = "none";
});
bindEnterKey("masterPartNameInput", handleAddMasterPart);
bindEnterKey("masterPartPriceInput", handleAddMasterPart);

document.getElementById("quickAddBranchBtn")?.addEventListener("click", () => {
  document.getElementById("quickBranchBox").style.display = "block";
  document.getElementById("quickBranchInput").focus();
});
document.getElementById("cancelQuickBranchBtn")?.addEventListener("click", () => {
  document.getElementById("quickBranchBox").style.display = "none";
  document.getElementById("quickBranchInput").value = "";
  document.getElementById("warn-quickBranch").style.display = "none";
});
async function saveQuickBranch() {
  const input = document.getElementById("quickBranchInput");
  const warn = document.getElementById("warn-quickBranch");
  if (!input) return;
  const formatted = toSentenceCase(input.value);
  if (!formatted) return;
  const existing = state.masters.branches.find(b => String(b).trim().toLowerCase() === formatted.toLowerCase());
  if (existing) {
    if (warn) warn.style.display = "block";
    document.getElementById("branch").value = existing;
    return;
  }
  if (warn) warn.style.display = "none";
  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  const savedBranch = addUniqueMasterString("branches", formatted);
  if (!(await saveToFirebase())) {
    state.masters = snapshotMasters;
    return;
  }
  syncBranchDropdowns();
  renderMastersTab();
  document.getElementById("branch").value = savedBranch;
  input.value = "";
  document.getElementById("quickBranchBox").style.display = "none";
}
document.getElementById("saveQuickBranchBtn")?.addEventListener("click", saveQuickBranch);
bindEnterKey("quickBranchInput", saveQuickBranch);

function buildOptionsHtml(list, currentVal, placeholder) {
  const opts = [...list];
  if (currentVal && !opts.some(x => x.toLowerCase() === currentVal.toLowerCase())) {
    opts.unshift(currentVal);
  }
  return `<option value="">${esc(placeholder)}</option>` +
    opts.map(item => `<option value="${esc(item)}" ${item === currentVal ? "selected" : ""}>${esc(item)}</option>`).join("");
}

function createVehicleBlock(data = {}) {
  const div = document.createElement("div");
  div.className = "vehicle-card";
  const boughtIso = toIsoDate(data.boughtDate) || todayIso();
  div.innerHTML = `
    <div class="vehicle-card-header">
      <strong>Vehicle Record</strong>
      <button type="button" class="secondary remove-vehicle" style="padding:4px 10px; font-size:12px;">Remove</button>
    </div>
    <div class="form-grid">
      <input type="hidden" class="v-id" value="${esc(data.id || uid())}">
      <input type="hidden" class="v-odometer" value="${esc(data.odometer ?? 0)}">
      <label>Bike Model *
        <select class="v-bikeModel" required>${buildOptionsHtml(state.masters.models, data.bikeModel || "", "Select bike model...")}</select>
      </label>
      <label>Bike Variant
        <select class="v-bikeVariant">${buildOptionsHtml(state.masters.variants, data.bikeVariant || "", "Select variant...")}</select>
      </label>
      <label>Bike Color
        <select class="v-bikeColor">${buildOptionsHtml(state.masters.colors, data.bikeColor || "", "Select color...")}</select>
      </label>
      <label>Registration Number<input class="v-regNo" value="${esc(data.regNo || "")}" placeholder="e.g. TN56AB1234"></label>
      <label>Bought / Delivery Date *<input type="date" class="v-boughtDate" required value="${esc(boughtIso)}"></label>
      <label>Chassis Number<input class="v-chassisNo" value="${esc(data.chassisNo || "")}" placeholder="Chassis no."></label>
      <label>Motor Number<input class="v-motorNo" value="${esc(data.motorNo || "")}" placeholder="Motor no."></label>
      <label>Battery Number<input class="v-batteryNo" value="${esc(data.batteryNo || "")}" placeholder="Battery serial no."></label>
      <label>Charger Number<input class="v-chargerNo" value="${esc(data.chargerNo || "")}" placeholder="Charger serial no."></label>
    </div>
  `;
  div.querySelector(".remove-vehicle").addEventListener("click", async () => {
    if (document.querySelectorAll("#vehicleList .vehicle-card").length > 1) {
      div.remove();
    } else {
      await showCenterAlert("At least one vehicle is required.", "Vehicle Required");
    }
  });
  return div;
}

function resetCustomerForm() {
  const form = document.getElementById("customerForm");
  if (!form) return;
  syncBranchDropdowns();
  form.reset();
  document.getElementById("editingId").value = "";
  document.getElementById("formTitle").textContent = "Add customer";
  document.getElementById("formMessage").textContent = "";
  document.getElementById("warn-mobile1").style.display = "none";
  document.getElementById("warn-mobile2").style.display = "none";
  document.getElementById("quickBranchBox").style.display = "none";
  const list = document.getElementById("vehicleList");
  list.innerHTML = "";
  list.appendChild(createVehicleBlock());
}

document.getElementById("addVehicle")?.addEventListener("click", () => {
  document.getElementById("vehicleList").appendChild(createVehicleBlock());
});

document.getElementById("cancelEdit")?.addEventListener("click", resetCustomerForm);

function validateMobileInput(inputId, warnId, required) {
  const val = document.getElementById(inputId).value.trim();
  const warn = document.getElementById(warnId);
  if (!val && !required) {
    warn.style.display = "none";
    return true;
  }
  const ok = /^\d{10}$/.test(val);
  warn.style.display = ok ? "none" : "block";
  return ok;
}

document.getElementById("customerForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const m1Ok = validateMobileInput("mobile1", "warn-mobile1", true);
  const m2Ok = validateMobileInput("mobile2", "warn-mobile2", false);
  if (!m1Ok || !m2Ok) return;

  const editingId = document.getElementById("editingId").value;
  const existingCustomer = editingId ? state.customers.find(c => c.id === editingId) : null;

  const vehicles = Array.from(document.querySelectorAll("#vehicleList .vehicle-card")).map(card => {
    const vid = card.querySelector(".v-id").value || uid();
    const prevV = existingCustomer?.vehicles?.find(v => v.id === vid) || {};
    const rawBought = card.querySelector(".v-boughtDate").value.trim();
    const mVal = card.querySelector(".v-bikeModel").value.trim();
    const varVal = card.querySelector(".v-bikeVariant").value.trim();
    const colVal = card.querySelector(".v-bikeColor").value.trim();
    return {
      id: vid,
      bikeModel: mVal ? addUniqueMasterString("models", mVal) : "",
      bikeVariant: varVal ? addUniqueMasterString("variants", varVal) : "",
      bikeColor: colVal ? addUniqueMasterString("colors", colVal) : "",
      regNo: card.querySelector(".v-regNo").value.trim(),
      boughtDate: formatDateDDMMYYYY(toIsoDate(rawBought) || todayIso()),
      chassisNo: card.querySelector(".v-chassisNo").value.trim(),
      motorNo: card.querySelector(".v-motorNo").value.trim(),
      batteryNo: card.querySelector(".v-batteryNo").value.trim(),
      chargerNo: card.querySelector(".v-chargerNo").value.trim(),
      odometer: Number(prevV.odometer ?? card.querySelector(".v-odometer").value ?? 0),
      callStatus: prevV.callStatus || "Pending",
      comments: prevV.comments || ""
    };
  });

  const rawBranch = document.getElementById("branch").value;
  const normalizedBranch = rawBranch ? addUniqueMasterString("branches", rawBranch) : "";

  const record = {
    id: editingId || ("CUS-" + Date.now().toString().slice(-6)),
    name: document.getElementById("customerName").value.trim(),
    mobile1: document.getElementById("mobile1").value.trim(),
    mobile2: document.getElementById("mobile2").value.trim(),
    email: document.getElementById("email").value.trim(),
    city: document.getElementById("city").value.trim(),
    branch: normalizedBranch,
    createdAt: existingCustomer?.createdAt || Date.now(),
    vehicles
  };

  const prevCustomers = JSON.parse(JSON.stringify(state.customers));
  if (editingId) {
    state.customers = state.customers.map(c => c.id === editingId ? record : c);
  } else {
    state.customers.unshift(record);
  }

  if (!(await saveToFirebase())) {
    state.customers = prevCustomers;
    return;
  }
  resetCustomerForm();
  showPage("customers");
});

function editCustomer(cusId) {
  const c = state.customers.find(x => x.id === cusId);
  if (!c) return;
  resetCustomerForm();
  document.getElementById("editingId").value = c.id;
  document.getElementById("formTitle").textContent = "Edit customer";
  document.getElementById("customerName").value = c.name || "";
  document.getElementById("mobile1").value = c.mobile1 || "";
  document.getElementById("mobile2").value = c.mobile2 || "";
  document.getElementById("email").value = c.email || "";
  document.getElementById("city").value = c.city || "";
  document.getElementById("branch").value = c.branch || "";

  const list = document.getElementById("vehicleList");
  list.innerHTML = "";
  (c.vehicles && c.vehicles.length ? c.vehicles : [{}]).forEach(v => list.appendChild(createVehicleBlock(v)));
  showPage("add");
}

async function deleteCustomer(cusId) {
  const confirmed = await showCenterConfirm("Delete this customer and all their vehicle & service records?", "Delete Customer", true);
  if (!confirmed) return;

  const prevCustomers = JSON.parse(JSON.stringify(state.customers));
  const prevServices = JSON.parse(JSON.stringify(state.services));
  state.customers = state.customers.filter(c => c.id !== cusId);
  state.services = state.services.filter(s => s.customerId !== cusId);

  if (!(await saveToFirebase())) {
    state.customers = prevCustomers;
    state.services = prevServices;
    return;
  }

  if (selectedHistoryCustomerId === cusId) {
    selectedHistoryCustomerId = "";
    selectedHistoryVehicleId = "";
  }
  renderAll();
}

function openCustomerServiceHistory(cusId, vehicleId = "") {
  selectedHistoryCustomerId = cusId || "";
  selectedHistoryVehicleId = vehicleId || "";
  const cusSel = document.getElementById("historyCustomerSelect");
  if (cusSel) cusSel.value = selectedHistoryCustomerId;
  const hSearch = document.getElementById("historySearch");
  if (hSearch) hSearch.value = "";
  const hType = document.getElementById("historyTypeFilter");
  if (hType) hType.value = "all";

  const currentFile = document.body?.dataset?.pageFile || "";
  if (currentFile !== "operations.html") {
    const params = new URLSearchParams({ page: "history" });
    if (cusId) params.set("customerId", cusId);
    if (vehicleId) params.set("vehicleId", vehicleId);
    window.location.href = `operations.html?${params.toString()}`;
    return;
  }

  showPage("history");
}

function clearHistoryCustomerFilter() {
  selectedHistoryCustomerId = "";
  selectedHistoryVehicleId = "";
  const cusSel = document.getElementById("historyCustomerSelect");
  if (cusSel) cusSel.value = "";
  if (window.location.search) {
    const cleanUrl = `${window.location.pathname}?page=history`;
    window.history.replaceState({}, "", cleanUrl);
  }
  renderAll();
}

function applyPartsSearchFilter() {
  const q = (document.getElementById("partSearchInput")?.value || "").trim().toLowerCase();
  document.querySelectorAll("#partsChecklist .part-row").forEach(row => {
    const name = (row.dataset.partName || "").toLowerCase();
    row.style.display = !q || name.includes(q) ? "flex" : "none";
  });
}

document.getElementById("partSearchInput")?.addEventListener("input", applyPartsSearchFilter);



document.getElementById("svcLabour")?.addEventListener("input", recalcServiceTotals);

document.getElementById("toggleAddPartBox")?.addEventListener("click", () => {
  document.getElementById("addPartBox").style.display = "block";
  document.getElementById("newPartName").focus();
});
document.getElementById("cancelNewPartBtn")?.addEventListener("click", () => {
  document.getElementById("addPartBox").style.display = "none";
  document.getElementById("newPartName").value = "";
  document.getElementById("newPartPrice").value = "0";
  document.getElementById("warn-duplicatePart").style.display = "none";
});
document.getElementById("newPartName")?.addEventListener("input", () => {
  document.getElementById("warn-duplicatePart").style.display = "none";
});
async function saveNewInlinePart() {
  const name = toSentenceCase(document.getElementById("newPartName").value);
  const price = Number(document.getElementById("newPartPrice").value || 0);
  if (!name) return;
  if (state.masters.parts.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    document.getElementById("warn-duplicatePart").style.display = "block";
    return;
  }
  const snapshotMasters = JSON.parse(JSON.stringify(state.masters));
  const currentSelected = getSelectedPartsFromForm();
  state.masters.parts.push({ name, price });
  currentSelected.push({ name, amount: price });
  if (!(await saveToFirebase())) {
    state.masters = snapshotMasters;
    return;
  }
  renderMastersTab();
  renderPartsChecklist(currentSelected);
  document.getElementById("newPartName").value = "";
  document.getElementById("newPartPrice").value = "0";
  document.getElementById("addPartBox").style.display = "none";
}
document.getElementById("saveNewPartBtn")?.addEventListener("click", saveNewInlinePart);
bindEnterKey("newPartName", saveNewInlinePart);
bindEnterKey("newPartPrice", saveNewInlinePart);

function renderPartsChecklist(selectedParts = []) {
  const container = document.getElementById("partsChecklist");
  if (!container) return;
  const selMap = new Map(selectedParts.map(p => [p.name.toLowerCase(), p]));
  container.innerHTML = state.masters.parts.map(part => {
    const sel = selMap.get(part.name.toLowerCase());
    const isChecked = Boolean(sel);
    const qty = isChecked ? partQty(sel) : 1;
    const price = isChecked ? partUnitPrice(sel) : Number(part.price || 0);
    return `
      <div class="part-row" data-part-name="${esc(part.name)}">
        <label>
          <input type="checkbox" class="part-check" data-part-name="${esc(part.name)}" data-default-price="${Number(part.price || 0)}" ${isChecked ? "checked" : ""}>
          <span>${esc(part.name)}</span>
        </label>
        <input type="number" min="1" step="1" class="part-qty" value="${qty}" ${isChecked ? "" : "disabled"} title="Quantity">
        <input type="number" min="0" step="0.01" class="part-amt" data-part-name="${esc(part.name)}" value="${price}" ${isChecked ? "" : "disabled"} title="Unit price (₹)">
      </div>
    `;
  }).join("");

  container.querySelectorAll(".part-check").forEach(chk => {
    chk.addEventListener("change", () => {
      const row = chk.closest(".part-row");
      const amtInput = row.querySelector(".part-amt");
      const qtyInput = row.querySelector(".part-qty");
      amtInput.disabled = !chk.checked;
      qtyInput.disabled = !chk.checked;
      if (chk.checked) {
        if (!Number(qtyInput.value)) qtyInput.value = 1;
        if (Number(amtInput.value || 0) === 0 && Number(chk.dataset.defaultPrice || 0) > 0) {
          amtInput.value = Number(chk.dataset.defaultPrice);
        }
      }
      recalcServiceTotals();
    });
  });

  container.querySelectorAll(".part-amt, .part-qty").forEach(inp => {
    inp.addEventListener("input", recalcServiceTotals);
  });

  applyPartsSearchFilter();
  recalcServiceTotals();
}

function recalcServiceTotals() {
  const partsTotalEl = document.getElementById("svcPartsTotal");
  const grandTotalEl = document.getElementById("svcGrandTotal");
  if (!partsTotalEl || !grandTotalEl) return;
  let partsSum = 0;
  document.querySelectorAll("#partsChecklist .part-row").forEach(row => {
    const chk = row.querySelector(".part-check");
    if (chk && chk.checked) {
      const qty = Math.max(1, Number(row.querySelector(".part-qty")?.value || 1));
      partsSum += qty * Number(row.querySelector(".part-amt")?.value || 0);
    }
  });
  const labour = Number(document.getElementById("svcLabour")?.value || 0);
  partsTotalEl.value = partsSum.toFixed(2);
  grandTotalEl.value = (partsSum + labour).toFixed(2);
}

function getSelectedPartsFromForm() {
  const selected = [];
  document.querySelectorAll("#partsChecklist .part-row").forEach(row => {
    const chk = row.querySelector(".part-check");
    if (chk && chk.checked) {
      const qty = Math.max(1, Number(row.querySelector(".part-qty")?.value || 1));
      const price = Number(row.querySelector(".part-amt")?.value || 0);
      selected.push({ name: chk.dataset.partName, qty, price, amount: Number((qty * price).toFixed(2)) });
    }
  });
  return selected;
}

function populateServiceCustomerDropdown(selectedCusId = "", lockSelection = false) {
  const cusSel = document.getElementById("svcCustomerSelect");
  if (!cusSel) return;
  cusSel.innerHTML = '<option value="">-- Select customer --</option>' +
    state.customers.map(c => `<option value="${esc(c.id)}" ${c.id === selectedCusId ? "selected" : ""}>${esc(c.name)} (${esc(c.mobile1)})</option>`).join("");
  cusSel.disabled = Boolean(lockSelection);
}

function populateServiceVehicleDropdown(cusId, preferredVehicleId = "", preferredIndex = 0, isNewRecord = true) {
  const vehSel = document.getElementById("svcVehicleSelect");
  const titleEl = document.getElementById("svcVehicleTitle");
  const metaEl = document.getElementById("svcVehicleMeta");
  if (!vehSel || !titleEl) return;
  const c = state.customers.find(x => x.id === cusId);
  const vehicles = c?.vehicles || [];

  if (!c || !vehicles.length) {
    vehSel.innerHTML = '<option value="">-- Select vehicle --</option>';
    document.getElementById("svcReg").value = "";
    document.getElementById("svcIndex").value = "0";
    titleEl.textContent = c ? `${c.name} — No vehicle found` : "Select a customer & vehicle";
    if (metaEl) metaEl.textContent = "";
    if (isNewRecord) {
      document.getElementById("svcDate").value = todayIso();
      document.getElementById("svcType").value = "First Service";
      document.getElementById("svcOdo").value = "0";
      document.getElementById("svcLabour").value = "0";
      document.getElementById("svcIntervalDropdown").value = "3";
      document.getElementById("partSearchInput").value = "";
      renderPartsChecklist([]);
    }
    return;
  }

  let chosenIdx = 0;
  if (preferredVehicleId) {
    const foundIdx = vehicles.findIndex(v => v.id === preferredVehicleId);
    if (foundIdx >= 0) chosenIdx = foundIdx;
  } else if (preferredIndex >= 0 && preferredIndex < vehicles.length) {
    chosenIdx = preferredIndex;
  }

  vehSel.innerHTML = vehicles.map((v, idx) => {
    const label = [v.bikeModel || "Vehicle", v.bikeVariant || "", v.regNo ? `[${v.regNo}]` : ""].filter(Boolean).join(" ");
    return `<option value="${esc(v.id)}" ${idx === chosenIdx ? "selected" : ""}>${esc(label)}</option>`;
  }).join("");

  const chosenVehicle = vehicles[chosenIdx];
  document.getElementById("svcReg").value = chosenVehicle.regNo || "";
  document.getElementById("svcIndex").value = String(chosenIdx);
  titleEl.textContent = `${c.name} — ${chosenVehicle.bikeModel || "Vehicle"} ${chosenVehicle.regNo ? "[" + chosenVehicle.regNo + "]" : ""}`;

  const dueInfo = getVehicleDueInfo(c.id, chosenVehicle);
  const lastSvcText = dueInfo.latestSvc
    ? `Last regular service: ${formatDateDDMMYYYY(dueInfo.latestSvc.date)} (${dueInfo.latestSvc.type})`
    : "Last regular service: None yet";
  if (metaEl) {
    metaEl.textContent = `Bought: ${formatDateDDMMYYYY(chosenVehicle.boughtDate)} · Next due: ${formatDateDDMMYYYY(dueInfo.nextDate)} · ${lastSvcText}`;
  }

  if (isNewRecord) {
    const hasPriorService = dueInfo.regularHistory.length > 0;
    document.getElementById("svcDate").value = todayIso();
    document.getElementById("svcType").value = hasPriorService ? "Paid Service" : "First Service";
    document.getElementById("svcOdo").value = chosenVehicle.odometer || 0;
    document.getElementById("svcLabour").value = "0";
    document.getElementById("svcIntervalDropdown").value = "3";
    document.getElementById("partSearchInput").value = "";
    renderPartsChecklist([]);
  }
}

document.getElementById("svcCustomerSelect")?.addEventListener("change", e => {
  const isNewRecord = !document.getElementById("svcEditId")?.value;
  populateServiceVehicleDropdown(e.target.value, "", 0, isNewRecord);
});

document.getElementById("svcVehicleSelect")?.addEventListener("change", e => {
  const cusId = document.getElementById("svcCustomerSelect")?.value;
  const isNewRecord = !document.getElementById("svcEditId")?.value;
  populateServiceVehicleDropdown(cusId, e.target.value, 0, isNewRecord);
});

async function openNewServiceForm(cusId = "", vIndex = 0, editSvcId = "") {
  if (!state.customers.length) {
    await showCenterAlert("Please add a customer with a vehicle first.", "No Customers Found");
    showPage("add");
    return;
  }

  const currentFile = document.body?.dataset?.pageFile || "";
  if (currentFile !== "operations.html" && !editSvcId) {
    const params = new URLSearchParams({ page: "add-service" });
    if (cusId) params.set("customerId", cusId);
    if (vIndex) params.set("vIndex", String(vIndex));
    window.location.href = `operations.html?${params.toString()}`;
    return;
  }

  const form = document.getElementById("serviceForm");
  if (!form) return;
  form.reset();
  document.getElementById("partSearchInput").value = "";
  document.getElementById("addPartBox").style.display = "none";
  document.getElementById("warn-duplicatePart").style.display = "none";

  if (editSvcId) {
    const svc = state.services.find(s => s.id === editSvcId);
    if (!svc) return;
    document.getElementById("svcFormTitle").textContent = "Edit Service Record";
    document.getElementById("svcEditId").value = svc.id;
    populateServiceCustomerDropdown(svc.customerId, true);
    populateServiceVehicleDropdown(svc.customerId, svc.vehicleId || "", vIndex, false);
    document.getElementById("svcVehicleSelect").disabled = true;
    document.getElementById("svcReg").value = svc.regNo || "";
    document.getElementById("svcDate").value = toIsoDate(svc.date) || todayIso();
    document.getElementById("svcType").value = ["First Service", "General Service", "Paid Service"].includes(svc.type) ? svc.type : "First Service";
    document.getElementById("svcOdo").value = svc.odometer ?? "";
    document.getElementById("svcLabour").value = svc.labour ?? 0;
    const intervalVal = svc.intervalMonths != null && svc.intervalMonths !== "" ? String(svc.intervalMonths) : "3";
    document.getElementById("svcIntervalDropdown").value = ["3", "1", "6", "9", "12"].includes(intervalVal) ? intervalVal : "3";
    renderPartsChecklist(Array.isArray(svc.partsList) ? svc.partsList : []);
    showPage("add-service");
    return;
  }

  const effectiveCusId = cusId || selectedHistoryCustomerId || "";
  const targetCustomer = effectiveCusId ? state.customers.find(x => x.id === effectiveCusId) : null;

  document.getElementById("svcFormTitle").textContent = "Record Service";
  document.getElementById("svcEditId").value = "";
  document.getElementById("svcVehicleSelect").disabled = false;
  populateServiceCustomerDropdown(targetCustomer ? targetCustomer.id : "", false);

  if (targetCustomer) {
    const preferredVehId = !cusId && selectedHistoryVehicleId ? selectedHistoryVehicleId : "";
    populateServiceVehicleDropdown(targetCustomer.id, preferredVehId, vIndex, true);
  } else {
    populateServiceVehicleDropdown("", "", 0, true);
    document.getElementById("svcType").value = "First Service";
    document.getElementById("svcOdo").value = "0";
  }

  document.getElementById("svcDate").value = todayIso();
  document.getElementById("svcLabour").value = "0";
  document.getElementById("svcIntervalDropdown").value = "3";
  renderPartsChecklist([]);
  showPage("add-service");
}


document.getElementById("openNewServiceFromHistory")?.addEventListener("click", () => openNewServiceForm(""));

document.getElementById("serviceForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const editId = document.getElementById("svcEditId").value;
  const cusId = document.getElementById("svcCustomerSelect").value;
  const vehicleId = document.getElementById("svcVehicleSelect").value;
  if (!cusId || !vehicleId) {
    await showCenterAlert("Please select both a customer and a vehicle.", "Selection Required");
    return;
  }

  const vIndex = Number(document.getElementById("svcIndex").value || 0);
  const c = state.customers.find(x => x.id === cusId);
  const v = (c?.vehicles || []).find(x => x.id === vehicleId) || c?.vehicles?.[vIndex];

  const rawSvcDate = document.getElementById("svcDate").value.trim() || todayIso();
  const svcDate = formatDateDDMMYYYY(toIsoDate(rawSvcDate) || todayIso());
  const svcType = document.getElementById("svcType").value;
  const svcOdo = document.getElementById("svcOdo").value !== "" ? Number(document.getElementById("svcOdo").value) : (v?.odometer || 0);
  const svcLabour = Number(document.getElementById("svcLabour").value || 0);
  const isRegular = REGULAR_SERVICE_TYPES.includes(svcType);
  const intervalMonths = isRegular ? Number(document.getElementById("svcIntervalDropdown").value || 3) : "";
  const svcNextDate = isRegular ? addMonthsDDMMYYYY(rawSvcDate, intervalMonths) : "";
  const partsList = getSelectedPartsFromForm();
  const partsTotal = partsList.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const totalAmount = partsTotal + svcLabour;
  const invPrefix = normalizeInvoiceSettings(state.masters.invoiceSettings).prefix;

  const payload = {
    id: editId || (invPrefix + Date.now().toString().slice(-6)),
    customerId: cusId,
    vehicleId: v?.id || vehicleId,
    regNo: v?.regNo || document.getElementById("svcReg").value || "",
    date: svcDate,
    type: svcType,
    odometer: svcOdo,
    partsList,
    partsTotal,
    labour: svcLabour,
    totalAmount,
    intervalMonths: isRegular ? String(intervalMonths) : "",
    nextServiceDate: svcNextDate,
    createdAt: editId ? (state.services.find(s => s.id === editId)?.createdAt || Date.now()) : Date.now()
  };

  const prevServices = JSON.parse(JSON.stringify(state.services));
  const prevCustomers = JSON.parse(JSON.stringify(state.customers));

  if (editId) {
    state.services = state.services.map(s => s.id === editId ? payload : s);
  } else {
    state.services.unshift(payload);
  }

  if (v) {
    v.odometer = Math.max(Number(v.odometer || 0), Number(svcOdo || 0));
    if (!editId && isRegular) v.callStatus = "Booked";
  }

  if (!(await saveToFirebase())) {
    state.services = prevServices;
    state.customers = prevCustomers;
    return;
  }
  selectedHistoryCustomerId = cusId;
  selectedHistoryVehicleId = "";
  showPage("history");
});

async function deleteServiceRecord(svcId) {
  const confirmed = await showCenterConfirm("Delete this service record?", "Delete Service Record", true);
  if (!confirmed) return;
  const prevServices = JSON.parse(JSON.stringify(state.services));
  state.services = state.services.filter(s => s.id !== svcId);
  if (!(await saveToFirebase())) {
    state.services = prevServices;
    return;
  }
  renderAll();
}

// --- SPARE SALES WORKFLOW ---
function switchOperationsSubView(viewName) {
  const isSales = viewName === "spare-sales";
  const histPanel = document.getElementById("serviceHistoryPanel");
  const salesPanel = document.getElementById("spareSalesPanel");
  const histTab = document.getElementById("tabServiceHistoryView");
  const salesTab = document.getElementById("tabSpareSalesView");
  if (histPanel) histPanel.style.display = isSales ? "none" : "block";
  if (salesPanel) salesPanel.style.display = isSales ? "block" : "none";
  if (histTab) histTab.classList.toggle("active", !isSales);
  if (salesTab) salesTab.classList.toggle("active", isSales);
}


function renderSparePartsChecklist(selectedParts = []) {
  const container = document.getElementById("sparePartsChecklist");
  if (!container) return;
  const selMap = new Map(selectedParts.map(p => [p.name.toLowerCase(), p]));
  container.innerHTML = state.masters.parts.map(part => {
    const sel = selMap.get(part.name.toLowerCase());
    const checked = Boolean(sel);
    const qty = checked ? partQty(sel) : 1;
    const price = checked ? partUnitPrice(sel) : Number(part.price || 0);
    return `
      <div class="part-row" data-part-name="${esc(part.name)}">
        <label>
          <input type="checkbox" class="spare-part-check" data-part-name="${esc(part.name)}" data-default-price="${Number(part.price || 0)}" ${checked ? "checked" : ""}>
          <span>${esc(part.name)}</span>
        </label>
        <input type="number" min="1" step="1" class="spare-part-qty" value="${qty}" ${checked ? "" : "disabled"} title="Quantity">
        <input type="number" min="0" step="0.01" class="spare-part-amt" data-part-name="${esc(part.name)}" value="${price}" ${checked ? "" : "disabled"} title="Unit price (₹)">
      </div>
    `;
  }).join("");

  container.querySelectorAll(".spare-part-check").forEach(chk => {
    chk.addEventListener("change", () => {
      const row = chk.closest(".part-row");
      const amtInput = row.querySelector(".spare-part-amt");
      const qtyInput = row.querySelector(".spare-part-qty");
      amtInput.disabled = !chk.checked;
      qtyInput.disabled = !chk.checked;
      if (chk.checked) {
        if (!Number(qtyInput.value)) qtyInput.value = 1;
        if (Number(amtInput.value || 0) === 0 && Number(chk.dataset.defaultPrice || 0) > 0) {
          amtInput.value = Number(chk.dataset.defaultPrice);
        }
      }
      recalcSpareTotal();
    });
  });

  container.querySelectorAll(".spare-part-amt, .spare-part-qty").forEach(inp => inp.addEventListener("input", recalcSpareTotal));
  recalcSpareTotal();
}

function getSelectedSparePartsFromForm() {
  const selected = [];
  document.querySelectorAll("#sparePartsChecklist .part-row").forEach(row => {
    const chk = row.querySelector(".spare-part-check");
    if (chk?.checked) {
      const qty = Math.max(1, Number(row.querySelector(".spare-part-qty")?.value || 1));
      const price = Number(row.querySelector(".spare-part-amt")?.value || 0);
      selected.push({ name: chk.dataset.partName, qty, price, amount: Number((qty * price).toFixed(2)) });
    }
  });
  return selected;
}

function recalcSpareTotal() {
  const totalEl = document.getElementById("spareTotalAmount");
  if (!totalEl) return;
  const sum = getSelectedSparePartsFromForm().reduce((acc, p) => acc + p.amount, 0);
  totalEl.value = sum.toFixed(2);
}

function populateSpareBranchDropdown() {
  const sel = document.getElementById("spareBranch");
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">Select branch...</option>' +
    state.masters.branches.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join("");
  if (state.masters.branches.includes(cur)) sel.value = cur;
}

function toggleSpareBuyerFields() {
  const type = document.getElementById("spareBuyerType")?.value || "existing";
  const existingBox = document.getElementById("existingCustomerSpareFields");
  const walkInBox = document.getElementById("walkInSpareFields");
  const branchBox = document.getElementById("walkInBranchField");
  if (existingBox) existingBox.style.display = type === "existing" ? "flex" : "none";
  if (walkInBox) walkInBox.style.display = type === "walkin" ? "flex" : "none";
  if (branchBox) branchBox.style.display = type === "walkin" ? "flex" : "none";
  populateSpareBranchDropdown();
}

document.getElementById("spareBuyerType")?.addEventListener("change", toggleSpareBuyerFields);

document.getElementById("sparePartSearchInput")?.addEventListener("input", e => {
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll("#sparePartsChecklist .part-row").forEach(row => {
    const name = (row.dataset.partName || "").toLowerCase();
    row.style.display = !q || name.includes(q) ? "flex" : "none";
  });
});

function openSpareSaleForm(editSaleId = "") {
  const form = document.getElementById("spareSaleForm");
  if (!form) return;
  form.reset();
  document.getElementById("spareEditId").value = "";
  document.getElementById("spareFormTitle").textContent = "Record Spare Sale";
  document.getElementById("spareDate").value = todayIso();
  document.getElementById("sparePartSearchInput").value = "";

  const cusSel = document.getElementById("spareCustomerSelect");
  if (cusSel) {
    cusSel.innerHTML = '<option value="">-- Select customer --</option>' +
      state.customers.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.mobile1)})</option>`).join("");
  }

  if (editSaleId) {
    const sale = (state.spareSales || []).find(s => s.id === editSaleId);
    if (sale) {
      document.getElementById("spareFormTitle").textContent = "Edit Spare Sale";
      document.getElementById("spareEditId").value = sale.id;
      document.getElementById("spareDate").value = toIsoDate(sale.date) || todayIso();
      document.getElementById("spareBuyerType").value = sale.buyerType === "walkin" ? "walkin" : "existing";
      if (cusSel && sale.customerId) cusSel.value = sale.customerId;
      document.getElementById("spareWalkInName").value = sale.buyerType === "walkin" ? (sale.buyerName || "") : "";
	        populateSpareBranchDropdown();
      document.getElementById("spareBranch").value = sale.buyerType === "walkin" ? (sale.branch || "") : "";
      document.getElementById("spareContact").value = sale.contact || "";
      document.getElementById("spareNote").value = sale.note || "";
      toggleSpareBuyerFields();
      renderSparePartsChecklist(Array.isArray(sale.partsList) ? sale.partsList : []);
      showPage("add-spare-sale");
      return;
    }
  }

  toggleSpareBuyerFields();
  renderSparePartsChecklist([]);
  showPage("add-spare-sale");
}

document.getElementById("openSpareSaleBtn")?.addEventListener("click", () => openSpareSaleForm(""));

document.getElementById("spareSaleForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const buyerType = document.getElementById("spareBuyerType").value;
  const customerId = buyerType === "existing" ? document.getElementById("spareCustomerSelect").value : "";
  if (buyerType === "existing" && !customerId) {
    await showCenterAlert("Please select an existing customer.", "Customer Required");
    return;
  }
    const walkInBranch = document.getElementById("spareBranch")?.value || "";
  if (buyerType === "walkin" && !walkInBranch) {
    await showCenterAlert("Please select a branch for the walk-in sale.", "Branch Required");
    return;
  }

  const partsList = getSelectedSparePartsFromForm();
  
  if (!partsList.length) {
    await showCenterAlert("Please select at least one spare part.", "Spare Part Required");
    return;
  }

  const cusObj = customerId ? state.customers.find(c => c.id === customerId) : null;
  const buyerName = buyerType === "existing"
    ? (cusObj?.name || "Customer")
    : (document.getElementById("spareWalkInName").value.trim() || "Walk-In Buyer");
  const contact = document.getElementById("spareContact").value.trim() || (cusObj?.mobile1 || "");
  const note = document.getElementById("spareNote").value.trim();
    const branch = buyerType === "existing" ? (cusObj?.branch || "") : walkInBranch;
  const totalAmount = partsList.reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const editId = document.getElementById("spareEditId").value;

  const saleRecord = {
    id: editId || ("SPR-" + Date.now().toString().slice(-6)),
    date: formatDateDDMMYYYY(toIsoDate(document.getElementById("spareDate").value) || todayIso()),
    buyerType,
    customerId,
    buyerName,
    contact,
    note,
    branch,
    partsList,
    totalAmount,
    createdAt: editId ? ((state.spareSales || []).find(s => s.id === editId)?.createdAt || Date.now()) : Date.now()
  };

  const prevSales = JSON.parse(JSON.stringify(state.spareSales || []));
  if (!Array.isArray(state.spareSales)) state.spareSales = [];
  if (editId) {
    state.spareSales = state.spareSales.map(s => s.id === editId ? saleRecord : s);
  } else {
    state.spareSales.unshift(saleRecord);
  }

  if (!(await saveToFirebase())) {
    state.spareSales = prevSales;
    return;
  }

  showPage("history");
  switchOperationsSubView("spare-sales");
  renderAll();
});

async function deleteSpareSale(saleId) {
  const confirmed = await showCenterConfirm("Delete this spare sale record?", "Delete Spare Sale", true);
  if (!confirmed) return;
  const prevSales = JSON.parse(JSON.stringify(state.spareSales || []));
  state.spareSales = (state.spareSales || []).filter(s => s.id !== saleId);
  if (!(await saveToFirebase())) {
    state.spareSales = prevSales;
    return;
  }
  renderAll();
}

function getBranchContactNumber(branchName, invSettings) {
  const b = toSentenceCase(branchName);
  if (b && invSettings.branchContacts && invSettings.branchContacts[b]) {
    return invSettings.branchContacts[b];
  }
  return invSettings.contact || "";
}

function openInvoiceModal(svcId) {
  const modal = document.getElementById("invoiceModal");
  const body = document.getElementById("invoiceBody");
  if (!modal || !body) return;
  const s = state.services.find(x => x.id === svcId);
  if (!s) return;
  const c = state.customers.find(x => x.id === s.customerId) || {};
  const v = (c.vehicles || []).find(x => x.id === s.vehicleId) || (c.vehicles || []).find(x => x.regNo && x.regNo === s.regNo) || {};
  const inv = normalizeInvoiceSettings(state.masters.invoiceSettings);
  const displayContact = getBranchContactNumber(c.branch, inv);

  const partsRows = (s.partsList || []).length
    ? s.partsList.map(p => `<tr><td>${esc(p.name)}${partQty(p) > 1 ? " × " + partQty(p) + " @ ₹" + partUnitPrice(p).toFixed(2) : ""}</td><td style="text-align:right;">₹${Number(p.amount || 0).toFixed(2)}</td></tr>`).join("")
    : `<tr><td colspan="2" style="color:#667085;">No parts replaced</td></tr>`;

  const vehicleDesc = [v.bikeModel, v.bikeVariant, v.bikeColor ? `(${v.bikeColor})` : ""].filter(Boolean).join(" ") || "-";

  body.innerHTML = `isRegularService(s)
    <div class="invoice-banner">
      <h2>${esc(inv.shopName)}</h2>
      ${inv.subtitle ? `<div class="inv-sub">${esc(inv.subtitle)}</div>` : ""}
      <div class="inv-meta">
        ${c.branch ? `<strong>Branch:</strong> ${esc(c.branch)}` : ""}
        ${(c.branch && displayContact) ? " &nbsp;|&nbsp; " : ""}
        ${displayContact ? `<strong>Contact:</strong> ${esc(displayContact)}` : ""}
        ${inv.address ? `<br>${esc(inv.address)}` : ""}
      </div>
    </div>

    <div class="invoice-grid">
      <div>
        <div><strong>Customer Name:</strong> ${esc(c.name || "-")}</div>
        <div><strong>Mobile Number:</strong> ${esc(c.mobile1 || "-")}${c.mobile2 ? " / " + esc(c.mobile2) : ""}</div>
        <div><strong>Branch:</strong> ${esc(c.branch || "-")}</div>
        <div><strong>Purchase Date:</strong> ${esc(formatDateDDMMYYYY(v.boughtDate))}</div>
      </div>
      <div style="text-align:right;">
        <div><strong>Job Card / Invoice #:</strong> ${esc(s.id)}</div>
        <div><strong>Date:</strong> ${esc(formatDateDDMMYYYY(s.date))}</div>
        <div><strong>Service Type:</strong> ${esc(s.type)}</div>
        <div><strong>Registration No:</strong> ${esc(v.regNo || s.regNo || "-")}</div>
        <div><strong>Bike &amp; Model:</strong> ${esc(vehicleDesc)}</div>
        <div><strong>Current Odometer:</strong> ${Number(s.odometer || 0).toLocaleString()} km</div>
      </div>
    </div>

    ${(v.chassisNo || v.motorNo) ? `
      <div style="margin-bottom:10px; font-size:12px; color:#344054;">
        <strong>Chassis No:</strong> ${esc(v.chassisNo || "-")} &nbsp;|&nbsp; <strong>Motor No:</strong> ${esc(v.motorNo || "-")}
      </div>
    ` : ""}

    <table>
      <thead><tr><th>Description of Work / Parts Replaced</th><th style="text-align:right;">Amount (₹)</th></tr></thead>
      <tbody>
        ${partsRows}
        <tr><td><strong>Service &amp; Labour Charges</strong></td><td style="text-align:right;"><strong>₹${Number(s.labour || 0).toFixed(2)}</strong></td></tr>
      </tbody>
    </table>

    <div class="invoice-total">TOTAL PAYABLE: ₹${Number(s.totalAmount ?? ((s.partsTotal || 0) + (s.labour || 0))).toFixed(2)}</div>

         ${isRegularService(s) ? `
    <div class="invoice-next-box">
      <span><strong>NEXT SERVICE DUE DATE:</strong> ${esc(formatDateDDMMYYYY(s.nextServiceDate))}</span>
      <span><strong>Interval:</strong> ${esc(s.intervalMonths || "3")} Month(s)</span>
    </div>` : ""}
    ${inv.footerNote ? `<div style="margin-top:10px; font-size:12px; color:#475467;">${esc(inv.footerNote)}</div>` : ""}

    <div class="invoice-signs">
      <span>${esc(inv.customerSignLabel)}</span>
      <span>${esc(inv.authSignLabel)}</span>
    </div>
  `;

  modal.style.display = "flex";
}

function closeInvoiceModal() {
  const modal = document.getElementById("invoiceModal");
  if (modal) modal.style.display = "none";
}

function printInvoice() {
  document.body.classList.remove("printing-tracking");
  document.body.classList.add("printing-invoice");
  window.print();
}

window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-invoice", "printing-tracking");
});

async function updateVehicleFollowup(cusId, vIndex, field, value) {
  const c = state.customers.find(x => x.id === cusId);
  const v = c?.vehicles?.[vIndex];
  if (!v) return;
  const prevVal = v[field];
  v[field] = value;
  if (!(await saveToFirebase())) {
    v[field] = prevVal;
  }
}

function getFilteredServiceTrackingList() {
  const dateFilter = document.getElementById("serviceFilter")?.value || "all";
  const callFilter = document.getElementById("callStatusFilter")?.value || "all";

  const allVehicles = [];
  state.customers.forEach(c => {
    (c.vehicles || []).forEach((v, idx) => {
      allVehicles.push({ customer: c, vehicle: v, vIndex: idx, info: getVehicleDueInfo(c.id, v) });
    });
  });

  return allVehicles.filter(({ vehicle, info }) => {
    if (dateFilter === "overdue" && !info.overdue) return false;
    if (dateFilter === "today" && !info.dueToday) return false;
    if (dateFilter === "upcoming" && !info.upcoming30) return false;
    if (callFilter !== "all" && (vehicle.callStatus || "Pending") !== callFilter) return false;
    return true;
  });
}

document.getElementById("printTrackingBtn")?.addEventListener("click", () => {
  const filtered = getFilteredServiceTrackingList();
  const dateSelect = document.getElementById("serviceFilter");
  const callSelect = document.getElementById("callStatusFilter");
  const dateLabel = dateSelect?.options[dateSelect.selectedIndex]?.text || "All Dates";
  const callLabel = callSelect?.options[callSelect.selectedIndex]?.text || "All Call Statuses";
  const inv = normalizeInvoiceSettings(state.masters.invoiceSettings);

  const rowsHtml = filtered.length
    ? filtered.map(({ customer, vehicle, info }) => {
        const bikeText = [
          vehicle.bikeModel || "-",
          vehicle.bikeVariant || "",
          vehicle.bikeColor ? `(${vehicle.bikeColor})` : "",
          vehicle.regNo ? `[${vehicle.regNo}]` : ""
        ].filter(Boolean).join(" ");
        const statusTag = info.overdue ? "Overdue" : (info.dueToday ? "Due Today" : (info.upcoming30 ? "Upcoming" : "Scheduled"));
        return `
          <tr>
            <td><strong>${esc(customer.name)}</strong>${customer.branch ? `<br><span style="font-size:11px; color:#475467;">${esc(customer.branch)}</span>` : ""}</td>
            <td>${esc(customer.mobile1 || "-")}</td>
            <td>${esc(bikeText)}</td>
            <td><strong>${esc(formatDateDDMMYYYY(info.nextDate))}</strong><br><span style="font-size:11px; color:#475467;">${esc(statusTag)}</span></td>
            <td>${esc(vehicle.callStatus || "Pending")}</td>
            <td>${esc(vehicle.comments || "")}</td>
          </tr>
        `;
      }).join("")
    : `<tr><td colspan="6" style="text-align:center; color:#667085;">No matching records for selected filters.</td></tr>`;

  const sheet = document.getElementById("trackingPrintSheet");
  if (sheet) {
    sheet.innerHTML = `
      <div style="border-bottom: 2px solid #101828; padding-bottom: 8px; margin-bottom: 10px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:8px;">
          <div>
            <h2 style="margin:0; font-size:18px;">${esc(inv.shopName)} — Service Tracking &amp; Follow-up</h2>
            <div style="font-size:12px; color:#344054; margin-top:3px;">
              <strong>Date Filter:</strong> ${esc(dateLabel)} &nbsp;|&nbsp;
              <strong>Call Status Filter:</strong> ${esc(callLabel)} &nbsp;|&nbsp;
              <strong>Total Records:</strong> ${filtered.length}
            </div>
          </div>
          <div style="font-size:12px; color:#475467;">
            <strong>Printed On:</strong> ${esc(todayDDMMYYYY())}
          </div>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Customer</th>
            <th>Mobile</th>
            <th>Bike</th>
            <th>Service Due</th>
            <th>Call Status</th>
            <th>Comments</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  document.body.classList.remove("printing-invoice");
  document.body.classList.add("printing-tracking");
  window.print();
});

function syncHistoryCustomerDropdown() {
  const sel = document.getElementById("historyCustomerSelect");
  if (!sel) return;
  sel.innerHTML = '<option value="">All customers (select one user)</option>' +
    state.customers.map(c => `<option value="${esc(c.id)}" ${c.id === selectedHistoryCustomerId ? "selected" : ""}>${esc(c.name)} (${esc(c.mobile1)})</option>`).join("");
}


function partQty(p) { const q = Number(p?.qty); return q > 0 ? q : 1; }
function partUnitPrice(p) {
  if (p?.price != null && p.price !== "") return Number(p.price) || 0;
  return Number(p?.amount || 0) / partQty(p);
}
function formatPartLine(p) {
  const q = partQty(p);
  return `${p.name}${q > 1 ? " × " + q : ""} (₹${Number(p.amount || 0).toFixed(2)})`;
}

function getSpareStatsForMonth(yyyyMm) {
  // yyyyMm like "2026-12"
  const sales = (state.spareSales || []).filter(s => (toIsoDate(s.date) || "").startsWith(yyyyMm));
  const partCounts = {};
  sales.forEach(s => (s.partsList || []).forEach(p => {
    partCounts[p.name] = (partCounts[p.name] || 0) + partQty(p);
  }));
  return {
    salesCount: sales.length,
    totalAmount: sales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0),
    partCounts // e.g. { "Brake pad": 7, "Switch": 2 } = pieces sold
  };
}

const DASH_COLORS = ["#155eef", "#12b76a", "#f79009", "#7a5af8", "#ee46bc", "#06aed4", "#f04438", "#667085"];
const dashCharts = {};

function dashQty(p) { const q = Number(p && p.qty); return q > 0 ? q : 1; }

function inMonth(dateStr, yyyyMm) {
  return (toIsoDate(dateStr) || "").startsWith(yyyyMm);
}

function monthShift(yyyyMm, delta) {
  const [y, mo] = yyyyMm.split("-").map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function monthLabel(yyyyMm) {
  const [y, mo] = yyyyMm.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleString("en-IN", { month: "short", year: "2-digit" });
}

function getMonthSummary(yyyyMm) {
  const custById = new Map(state.customers.map(c => [c.id, c]));
  const branches = {};
  const branchRow = name => (branches[name] = branches[name] || { spare: 0, service: 0, services: 0 });
  const parts = {};
  const partRow = name => (parts[name] = parts[name] || { counter: 0, service: 0, revenue: 0 });

  const sales = (state.spareSales || []).filter(s => inMonth(s.date, yyyyMm));
  const services = (state.services || []).filter(s => inMonth(s.date, yyyyMm));
  const typeCounts = { "First Service": 0, "Paid Service": 0, "General Service": 0 };
  let spareRevenue = 0, serviceRevenue = 0, piecesCounter = 0, piecesService = 0, walkInCount = 0;

  sales.forEach(s => {
    const amt = Number(s.totalAmount || 0);
    spareRevenue += amt;
    if (s.buyerType === "walkin") walkInCount++;
    branchRow(s.branch || custById.get(s.customerId)?.branch || "Unassigned").spare += amt;
    (s.partsList || []).forEach(p => {
      const q = dashQty(p);
      piecesCounter += q;
      const row = partRow(p.name);
      row.counter += q;
      row.revenue += Number(p.amount || 0);
    });
  });

  services.forEach(s => {
    const amt = Number(s.totalAmount ?? ((s.partsTotal || 0) + (s.labour || 0)));
    serviceRevenue += amt;
    if (s.type in typeCounts) typeCounts[s.type]++;
    const b = branchRow(custById.get(s.customerId)?.branch || "Unassigned");
    b.service += amt;
    b.services++;
    (s.partsList || []).forEach(p => {
      const q = dashQty(p);
      piecesService += q;
      const row = partRow(p.name);
      row.service += q;
      row.revenue += Number(p.amount || 0);
    });
  });

  return {
    spareRevenue, serviceRevenue, totalRevenue: spareRevenue + serviceRevenue,
    salesCount: sales.length, walkInCount, servicesCount: services.length,
    piecesCounter, piecesService, typeCounts,
    generalShare: services.length ? (typeCounts["General Service"] / services.length) * 100 : 0,
    branches, parts
  };
}

function drawDashChart(id, config, hasData) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const msg = canvas.nextElementSibling;
  if (dashCharts[id]) { dashCharts[id].destroy(); delete dashCharts[id]; }
  if (typeof Chart === "undefined") {
    canvas.style.display = "none";
    if (msg) { msg.textContent = "Chart library did not load (check internet)"; msg.style.display = "flex"; }
    return;
  }
  canvas.style.display = hasData ? "block" : "none";
  if (msg) { msg.textContent = "No data to show"; msg.style.display = hasData ? "none" : "flex"; }
  if (!hasData) return;
  dashCharts[id] = new Chart(canvas, config);
}

function renderMonthlySummary() {
  const monthEl = document.getElementById("summaryMonth");
  const cardsEl = document.getElementById("summaryCards");
  if (!monthEl || !cardsEl) return;
  if (!document.getElementById("dashboard")?.classList.contains("active")) return;
  const errEl = document.getElementById("summaryError");

  try {
    if (!monthEl.value) monthEl.value = todayIso().slice(0, 7);
    const ym = monthEl.value;
    const prevYm = monthShift(ym, -1);
    const m = getMonthSummary(ym);
    const prev = getMonthSummary(prevYm);
    const inr = n => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

    const [yy, mm] = ym.split("-").map(Number);
    const rangeEl = document.getElementById("summaryRangeLabel");
    if (rangeEl) rangeEl.textContent = "Showing " + new Date(yy, mm - 1, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });

    let vsText = "No data for " + monthLabel(prevYm);
    if (prev.totalRevenue > 0) {
      const pct = ((m.totalRevenue - prev.totalRevenue) / prev.totalRevenue) * 100;
      vsText = (pct >= 0 ? "▲ " : "▼ ") + Math.abs(pct).toFixed(0) + "% vs " + monthLabel(prevYm);
    }

    const kpi = (label, value, sub, accent) =>
      `<article class="dash-kpi" style="--accent:${accent}"><div class="k-label">${esc(label)}</div><div class="k-value">${esc(value)}</div>${sub ? `<div class="k-sub">${esc(sub)}</div>` : ""}</article>`;

    cardsEl.innerHTML = [
      kpi("Total revenue", inr(m.totalRevenue), vsText, "#155eef"),
      kpi("Spare sales", inr(m.spareRevenue), `${m.salesCount} sale(s): ${m.salesCount - m.walkInCount} customer, ${m.walkInCount} walk-in`, "#7a5af8"),
      kpi("Service revenue", inr(m.serviceRevenue), `${m.servicesCount} service(s) done`, "#12b76a"),
      kpi("Pieces sold", String(m.piecesCounter + m.piecesService), `${m.piecesCounter} at counter, ${m.piecesService} in services`, "#f79009"),
      kpi("General service share", m.servicesCount ? m.generalShare.toFixed(0) + "%" : "-", "Repair visits out of all services", "#f04438")
    ].join("");

    const emptyRow = cols => `<tr><td colspan="${cols}" style="color:#667085;">No activity this month.</td></tr>`;

    document.getElementById("summaryBranchRows").innerHTML = Object.entries(m.branches)
      .sort((a, b) => (b[1].spare + b[1].service) - (a[1].spare + a[1].service))
      .map(([name, r]) => `
        <tr>
          <td>${esc(name)}</td>
          <td>${inr(r.spare)}</td>
          <td>${inr(r.service)}</td>
          <td><strong>${inr(r.spare + r.service)}</strong></td>
          <td>${r.services}</td>
        </tr>`).join("") || emptyRow(5);

    const topParts = Object.entries(m.parts)
      .sort((a, b) => (b[1].counter + b[1].service) - (a[1].counter + a[1].service));

    document.getElementById("summaryPartRows").innerHTML = topParts.slice(0, 10)
      .map(([name, r]) => `
        <tr>
          <td>${esc(name)}</td>
          <td>${r.counter}</td>
          <td>${r.service}</td>
          <td><strong>${r.counter + r.service}</strong></td>
          <td>${inr(r.revenue)}</td>
        </tr>`).join("") || emptyRow(5);

    // Chart 1: revenue by branch
    const branchEntries = Object.entries(m.branches)
      .map(([name, r]) => [name, r.spare + r.service])
      .filter(([, total]) => total > 0)
      .sort((a, b) => b[1] - a[1]);
    drawDashChart("chartBranch", {
      type: "doughnut",
      data: { labels: branchEntries.map(e => e[0]), datasets: [{ data: branchEntries.map(e => e[1]), backgroundColor: DASH_COLORS, borderWidth: 2, borderColor: "#fff" }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: "62%",
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: c => `${c.label}: ${inr(c.parsed)}` } } }
      }
    }, branchEntries.length > 0);

    // Chart 2: services by type
    const tc = m.typeCounts;
    const typeData = [tc["First Service"], tc["Paid Service"], tc["General Service"]];
    drawDashChart("chartTypes", {
      type: "doughnut",
      data: { labels: ["First", "Paid", "General"], datasets: [{ data: typeData, backgroundColor: ["#155eef", "#12b76a", "#f79009"], borderWidth: 2, borderColor: "#fff" }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom" } } }
    }, typeData.some(v => v > 0));

    // Chart 3: last 6 months revenue
    const months = [5, 4, 3, 2, 1, 0].map(i => monthShift(ym, -i));
    const series = months.map(x => (x === ym ? m : getMonthSummary(x)));
    drawDashChart("chartTrend", {
      type: "bar",
      data: {
        labels: months.map(monthLabel),
        datasets: [
          { label: "Spares", data: series.map(s => s.spareRevenue), backgroundColor: "#155eef" },
          { label: "Services", data: series.map(s => s.serviceRevenue), backgroundColor: "#12b76a" }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { callback: v => "₹" + Number(v).toLocaleString("en-IN") } }
        },
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${inr(c.parsed.y)}` } } }
      }
    }, series.some(s => s.totalRevenue > 0));

    // Chart 4: top 5 spares
    const top5 = topParts.slice(0, 5);
    drawDashChart("chartParts", {
      type: "bar",
      data: {
        labels: top5.map(e => e[0]),
        datasets: [
          { label: "Sold at counter", data: top5.map(e => e[1].counter), backgroundColor: "#7a5af8" },
          { label: "Used in services", data: top5.map(e => e[1].service), backgroundColor: "#f79009" }
        ]
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false,
        scales: { x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }, y: { stacked: true, grid: { display: false } } },
        plugins: { legend: { position: "bottom" } }
      }
    }, top5.length > 0);

    if (errEl) errEl.style.display = "none";
  } catch (e) {
    console.error("Monthly summary error:", e);
    if (errEl) { errEl.textContent = "Could not build the summary: " + e.message; errEl.style.display = "block"; }
  }
}

(function initSummaryControls() {
  const sm = document.getElementById("summaryMonth");
  if (sm && !sm.value) sm.value = todayIso().slice(0, 7);
  sm?.addEventListener("change", renderAll);
  document.getElementById("summaryThisMonthBtn")?.addEventListener("click", () => {
    const el = document.getElementById("summaryMonth");
    if (el) el.value = todayIso().slice(0, 7);
    renderAll();
  });
})();

function renderAll() {
  try {
    syncBranchDropdowns();
    syncHistoryCustomerDropdown();
    syncActiveTabHighlight();

    const allVehicles = [];
    state.customers.forEach(c => {
      (c.vehicles || []).forEach((v, idx) => {
        allVehicles.push({ customer: c, vehicle: v, vIndex: idx, info: getVehicleDueInfo(c.id, v) });
      });
    });

    let overdue = 0, dueToday = 0, upcoming = 0;
    allVehicles.forEach(({ info }) => {
      if (info.overdue) overdue++;
      else if (info.dueToday) dueToday++;
      else if (info.upcoming30) upcoming++;
    });

    const totalCustomersEl = document.getElementById("totalCustomers");
    if (totalCustomersEl) {
      totalCustomersEl.textContent = state.customers.length;
      document.getElementById("totalVehicles").textContent = allVehicles.length;
      document.getElementById("totalBranches").textContent = state.masters.branches.length;
      document.getElementById("dashDueCount").textContent = overdue + dueToday + upcoming;
      document.getElementById("svcOverdue").textContent = overdue;
      document.getElementById("svcToday").textContent = dueToday;
      document.getElementById("svcUpcoming").textContent = upcoming;

      const recent = [...allVehicles].sort((a, b) => (b.customer.createdAt || 0) - (a.customer.createdAt || 0)).slice(0, 8);
      document.getElementById("recentEmpty").style.display = recent.length ? "none" : "block";
      document.getElementById("recentVehicles").innerHTML = recent.map(item => {
        const bikeLabel = [item.vehicle.bikeModel || "-", item.vehicle.bikeVariant || "", item.vehicle.bikeColor ? "(" + item.vehicle.bikeColor + ")" : ""].filter(Boolean).join(" ");
        return `
          <tr>
            <td>${esc(item.customer.name)}</td>
            <td>${esc(bikeLabel)}</td>
            <td>${esc(item.vehicle.regNo || "-")}</td>
            <td>${esc(item.customer.branch || "-")}</td>
            <td>${esc(formatDateDDMMYYYY(item.info.nextDate))}</td>
          </tr>
        `;
      }).join("");
    }

    const searchInputEl = document.getElementById("searchInput");
    const customerRowsEl = document.getElementById("customerRows");
    if (searchInputEl && customerRowsEl) {
      const q = (searchInputEl.value || "").trim().toLowerCase();
      const branchF = document.getElementById("branchFilter")?.value || "";
      const filteredCustomers = state.customers.filter(c => {
        if (branchF && c.branch !== branchF) return false;
        if (!q) return true;
        const vText = (c.vehicles || []).map(v => [v.bikeModel, v.bikeVariant, v.bikeColor, v.regNo, v.chassisNo, v.motorNo, v.batteryNo, v.chargerNo].join(" ")).join(" ");
        return [c.id, c.name, c.mobile1, c.mobile2, c.city, c.branch, vText].join(" ").toLowerCase().includes(q);
      });

      document.getElementById("customerEmpty").style.display = filteredCustomers.length ? "none" : "block";
      customerRowsEl.innerHTML = filteredCustomers.map(c => {
        const vHtml = (c.vehicles || []).map(v => {
          const due = getVehicleDueInfo(c.id, v);
          const specs = [
            v.bikeVariant && "Variant: " + v.bikeVariant,
            v.bikeColor && "Color: " + v.bikeColor,
            v.boughtDate && "Bought: " + formatDateDDMMYYYY(v.boughtDate),
            "Next due: " + formatDateDDMMYYYY(due.nextDate),
            v.chassisNo && "Ch: " + v.chassisNo,
            v.motorNo && "Mo: " + v.motorNo
          ].filter(Boolean).join(" · ");
          return `<div style="margin-bottom:5px;"><strong>${esc(v.bikeModel || "Vehicle")}</strong> ${v.regNo ? "(" + esc(v.regNo) + ")" : ""}<br><span style="color:#667085; font-size:12px;">${esc(specs)}</span></div>`;
        }).join("");
        return `
          <tr>
            <td>${esc(c.id)}</td>
            <td>
              <a href="javascript:void(0)" style="font-weight:700; color:#155eef; text-decoration:none;" onclick="openCustomerServiceHistory('${c.id}')" title="View service history for ${esc(c.name)}">${esc(c.name)}</a>
              ${c.email ? '<br><span style="color:#667085; font-size:12px;">' + esc(c.email) + "</span>" : ""}
            </td>
            <td>${esc(c.mobile1)}${c.mobile2 ? '<br><span style="color:#667085; font-size:12px;">' + esc(c.mobile2) + "</span>" : ""}</td>
            <td>${esc(c.city || "-")}</td>
            <td>${esc(c.branch || "-")}</td>
            <td>${vHtml || "-"}</td>
            <td>
              <div class="action-row-single">
                <button type="button" class="secondary" style="padding:5px 9px; font-size:12px;" onclick="openCustomerServiceHistory('${c.id}')">History</button>
                <button type="button" class="secondary" style="padding:5px 9px; font-size:12px;" onclick="editCustomer('${c.id}')">Edit</button>
                <button type="button" class="btn-delete-red" onclick="deleteCustomer('${c.id}')">Delete</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }

    const serviceRowsEl = document.getElementById("serviceRows");
    if (serviceRowsEl) {
      const svcList = getFilteredServiceTrackingList();
      document.getElementById("serviceEmpty").style.display = svcList.length ? "none" : "block";
      serviceRowsEl.innerHTML = svcList.map(({ customer, vehicle, vIndex, info }) => {
        let badge = '<span class="badge badge-ok">Scheduled</span>';
        if (info.overdue) badge = '<span class="badge badge-overdue">Overdue</span>';
        else if (info.dueToday) badge = '<span class="badge badge-today">Due Today</span>';
        else if (info.upcoming30) badge = '<span class="badge badge-upcoming">Upcoming</span>';

        const curCall = vehicle.callStatus || "Pending";
        const bikeDesc = [vehicle.bikeModel || "-", vehicle.bikeVariant || "", vehicle.bikeColor ? "(" + vehicle.bikeColor + ")" : ""].filter(Boolean).join(" ");
        return `
          <tr>
            <td><strong>${esc(customer.name)}</strong><br><span style="color:#667085; font-size:12px;">${esc(customer.branch || "")}</span></td>
            <td><a href="tel:${esc(customer.mobile1)}">${esc(customer.mobile1)}</a></td>
            <td>${esc(bikeDesc)}</td>
            <td>${esc(vehicle.regNo || "-")}</td>
            <td>${badge}<br><strong>${esc(formatDateDDMMYYYY(info.nextDate))}</strong><br><span style="color:#667085; font-size:11px;">${esc(info.basis)}</span></td>
            <td>
              <select onchange="updateVehicleFollowup('${customer.id}', ${vIndex}, 'callStatus', this.value)">
                <option value="Pending" ${curCall === "Pending" ? "selected" : ""}>Pending</option>
                <option value="Called" ${curCall === "Called" ? "selected" : ""}>Called</option>
                <option value="No Answer" ${curCall === "No Answer" ? "selected" : ""}>No Answer</option>
                <option value="Booked" ${curCall === "Booked" ? "selected" : ""}>Booked</option>
              </select>
            </td>
            <td><input type="text" value="${esc(vehicle.comments || "")}" placeholder="Call note..." onchange="updateVehicleFollowup('${customer.id}', ${vIndex}, 'comments', this.value)"></td>
            <td>
              <div class="action-row-single">
                <button type="button" class="primary" style="padding:5px 9px; font-size:12px;" onclick="openNewServiceForm('${customer.id}', ${vIndex})">+ Service</button>
                <button type="button" class="secondary" style="padding:5px 9px; font-size:12px;" onclick="openCustomerServiceHistory('${customer.id}', '${vehicle.id}')">History</button>
                <button type="button" class="btn-delete-red" style="padding:5px 9px; font-size:12px;" onclick="deleteCustomer('${customer.id}')">Delete</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }

    const banner = document.getElementById("customerFilterBanner");
    const historyRowsEl = document.getElementById("historyRows");
    if (banner && historyRowsEl) {
      const activeCus = selectedHistoryCustomerId ? state.customers.find(x => x.id === selectedHistoryCustomerId) : null;
      if (activeCus) {
        banner.style.display = "flex";
        document.getElementById("customerFilterLabel").textContent = `Showing service history for ${activeCus.name} (${activeCus.mobile1})`;
      } else {
        banner.style.display = "none";
      }

      const hq = (document.getElementById("historySearch")?.value || "").trim().toLowerCase();
      const hType = document.getElementById("historyTypeFilter")?.value || "all";
      const filteredHistory = [...state.services]
        .sort((a, b) => compareDateStr(b.date, a.date) || (b.createdAt || 0) - (a.createdAt || 0))
        .filter(s => {
          if (selectedHistoryCustomerId && s.customerId !== selectedHistoryCustomerId) return false;
          if (selectedHistoryVehicleId && s.vehicleId !== selectedHistoryVehicleId) return false;
          if (hType !== "all" && s.type !== hType) return false;
          if (!hq) return true;
          const c = state.customers.find(x => x.id === s.customerId) || {};
          const v = (c.vehicles || []).find(x => x.id === s.vehicleId) || {};
          const hay = [
            s.regNo, v.regNo, c.name, c.mobile1, s.type,
            ...(s.partsList || []).map(p => p.name)
          ].join(" ").toLowerCase();
          return hay.includes(hq);
        });

      const showSpares = hType === "all" || hType === "Spare Sale";
      const spareItems = showSpares
        ? (state.spareSales || []).filter(sale => {
            if (sale.buyerType !== "existing" || !sale.customerId) return false;
            if (selectedHistoryCustomerId && sale.customerId !== selectedHistoryCustomerId) return false;
            if (selectedHistoryVehicleId) return false;
            if (!hq) return true;
            const partsText = (sale.partsList || []).map(p => p.name).join(" ");
            return [sale.buyerName, sale.contact, sale.note, partsText, "spare sale"].join(" ").toLowerCase().includes(hq);
          })
        : [];

      const combined = [
        ...filteredHistory.map(r => ({ kind: "service", rec: r })),
        ...spareItems.map(r => ({ kind: "spare", rec: r }))
      ].sort((a, b) => compareDateStr(b.rec.date, a.rec.date) || (b.rec.createdAt || 0) - (a.rec.createdAt || 0));

      const historyEmptyEl = document.getElementById("historyEmpty");
      if (historyEmptyEl) {
        historyEmptyEl.style.display = combined.length ? "none" : "block";
        historyEmptyEl.textContent = activeCus
          ? `No service or spare records found for ${activeCus.name} yet.`
          : "Select a customer or add a service record to view service history.";
      }

      historyRowsEl.innerHTML = combined.map(({ kind, rec }) => {
        if (kind === "spare") {
          const sale = rec;
          const walkBadge = sale.buyerType === "walkin" ? ' <span class="badge badge-upcoming">Walk-In</span>' : "";
          const partsHtml = (sale.partsList || []).map(p =>
            `<div style="font-size:12px;">${esc(p.name)} ${esc(formatPartLine(p))}</div>`
          ).join("") || "-";
          return `
            <tr>
              <td>${esc(formatDateDDMMYYYY(sale.date))}</td>
              <td><strong>${esc(sale.buyerName || "-")}</strong>${walkBadge}${sale.contact ? `<br><span style="color:#667085; font-size:12px;">${esc(sale.contact)}</span>` : ""}</td>
              <td>${esc(sale.note || "-")}</td>
              <td><span class="badge badge-ok">Spare Sale</span></td>
              <td>${partsHtml}</td>
              <td>-</td>
              <td><strong>₹${Number(sale.totalAmount || 0).toFixed(2)}</strong></td>
              <td>-</td>
              <td>
                <div class="action-row-single">
                  <button type="button" class="secondary" style="padding:4px 8px; font-size:12px;" onclick="openSpareSaleForm('${sale.id}')">Edit</button>
                  <button type="button" class="btn-delete-red" onclick="deleteSpareSale('${sale.id}')">Delete</button>
                </div>
              </td>
            </tr>
          `;
        }

        const s = rec;
        const c = state.customers.find(x => x.id === s.customerId) || {};
        const v = (c.vehicles || []).find(x => x.id === s.vehicleId) || {};
        const partsHtml = (s.partsList || []).length
          ? s.partsList.map(p => `<div style="font-size:12px;">${esc(p.name)} (₹${Number(p.amount || 0).toFixed(2)})</div>`).join("")
          : '<span style="color:#667085; font-size:12px;">None</span>';
        const total = Number(s.totalAmount ?? ((s.partsTotal || 0) + (s.labour || 0)));
        const bikeTitle = [v.bikeModel || "-", v.bikeVariant || ""].filter(Boolean).join(" ");
        return `
          <tr>
            <td>${esc(formatDateDDMMYYYY(s.date))}</td>
            <td><strong>${esc(c.name || "Customer")}</strong><br><span style="color:#667085; font-size:12px;">${esc(c.mobile1 || "")}</span></td>
            <td>${esc(bikeTitle)}<br><span style="color:#667085; font-size:12px;">${esc(s.regNo || v.regNo || "-")}</span></td>
            <td>${esc(s.type)}</td>
            <td>${partsHtml}</td>
            <td>₹${Number(s.labour || 0).toFixed(2)}</td>
            <td><strong>₹${total.toFixed(2)}</strong></td>
            <td>${isRegularService(s) ? esc(formatDateDDMMYYYY(s.nextServiceDate)) : "-"}</td>
            <td>
              <div class="action-row-single">
                <button type="button" class="primary" style="padding:4px 8px; font-size:12px;" onclick="openInvoiceModal('${s.id}')">Invoice</button>
                <button type="button" class="secondary" style="padding:4px 8px; font-size:12px;" onclick="openNewServiceForm('${s.customerId}', 0, '${s.id}')">Edit</button>
                <button type="button" class="btn-delete-red" onclick="deleteServiceRecord('${s.id}')">Delete</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }

    const spareSaleRowsEl = document.getElementById("spareSaleRows");
    if (spareSaleRowsEl) {
      const sq = (document.getElementById("spareSaleSearch")?.value || "").trim().toLowerCase();
      const buyerF = document.getElementById("spareBuyerFilter")?.value || "all";
      const filteredSales = [...(state.spareSales || [])]
        .sort((a, b) => compareDateStr(b.date, a.date) || (b.createdAt || 0) - (a.createdAt || 0))
        .filter(sale => {
          if (buyerF !== "all" && sale.buyerType !== buyerF) return false;
          if (!sq) return true;
          const partsText = (sale.partsList || []).map(p => p.name).join(" ");
          return [sale.buyerName, sale.contact, sale.note, sale.buyerType, partsText].join(" ").toLowerCase().includes(sq);
        });

      const spareEmptyEl = document.getElementById("spareSaleEmpty");
      if (spareEmptyEl) spareEmptyEl.style.display = filteredSales.length ? "none" : "block";

      spareSaleRowsEl.innerHTML = filteredSales.map(sale => {
        const typeBadge = sale.buyerType === "walkin"
          ? '<span class="badge badge-upcoming">Walk-In</span>'
          : '<span class="badge badge-ok">Customer</span>';
        const partsHtml = (sale.partsList || []).map(p =>
          `<div style="font-size:12px;">${esc(p.name)} (₹${Number(p.amount || 0).toFixed(2)})</div>`
        ).join("");
        return `
          <tr>
            <td>${esc(formatDateDDMMYYYY(sale.date))}</td>
            <td>${typeBadge}</td>
            <td><strong>${esc(sale.buyerName || "-")}</strong>${sale.contact ? `<br><span style="color:#667085; font-size:12px;">${esc(sale.contact)}</span>` : ""}</td>
            <td>${esc(sale.note || "-")}</td>
            <td>${partsHtml || "-"}</td>
            <td><strong>₹${Number(sale.totalAmount || 0).toFixed(2)}</strong></td>
            <td>
              <div class="action-row-single">
                <button type="button" class="secondary" style="padding:4px 8px; font-size:12px;" onclick="openSpareSaleForm('${sale.id}')">Edit</button>
                <button type="button" class="btn-delete-red" onclick="deleteSpareSale('${sale.id}')">Delete</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }

    renderMastersTab();
    renderMonthlySummary();
  } catch (e) {
    console.error("Error rendering views:", e);
  }
}

document.getElementById("searchInput")?.addEventListener("input", renderAll);
document.getElementById("branchFilter")?.addEventListener("change", renderAll);
document.getElementById("serviceFilter")?.addEventListener("change", renderAll);
document.getElementById("callStatusFilter")?.addEventListener("change", renderAll);
document.getElementById("historyCustomerSelect")?.addEventListener("change", e => {
  selectedHistoryCustomerId = e.target.value;
  selectedHistoryVehicleId = "";
  renderAll();
});
document.getElementById("historySearch")?.addEventListener("input", renderAll);
document.getElementById("historyTypeFilter")?.addEventListener("change", renderAll);
document.getElementById("spareSaleSearch")?.addEventListener("input", renderAll);
document.getElementById("spareBuyerFilter")?.addEventListener("change", renderAll);

// --- CSV IMPORT & EXPORT / BACKUP ---
function parseCsvLine(line, delimiter) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cur += ch; }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function parseCsvText(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim() !== "");
  if (!lines.length) return { headers: [], rows: [] };
  const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const headers = parseCsvLine(lines[0], delimiter);
  const rows = lines.slice(1).map(l => parseCsvLine(l, delimiter));
  return { headers, rows };
}

function guessMapping(header) {
  const h = header.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (h.includes("customer") || h === "name") return "name";
  if (h.includes("mobile1") || h.includes("mobilenumber1") || h === "mobile" || h === "mobileno" || h.includes("phone1")) return "mobile1";
  if (h.includes("mobile2") || h.includes("mobilenumber2") || h === "phone2") return "mobile2";
  if (h.includes("email")) return "email";
  if (h.includes("city")) return "city";
  if (h.includes("branch")) return "branch";
  if (h.includes("variant")) return "bikeVariant";
  if (h.includes("color") || h.includes("colour")) return "bikeColor";
  if (h.includes("model") || h.includes("bike") || h.includes("vehicle")) return "bikeModel";
  if (h.includes("reg")) return "regNo";
  if (h.includes("bought") || h.includes("delivery") || h.includes("date")) return "boughtDate";
  if (h.includes("chassis")) return "chassisNo";
  if (h.includes("motor")) return "motorNo";
  if (h.includes("battery")) return "batteryNo";
  if (h.includes("charger")) return "chargerNo";
  return "";
}

document.getElementById("csvFile")?.addEventListener("change", async e => {
  const file = e.target.files[0];
  if (!file) return;
  parsedCsv = parseCsvText(await file.text());
  const grid = document.getElementById("mappingGrid");
  grid.innerHTML = TARGET_FIELDS.map(tf => {
    const opts = parsedCsv.headers.map((h, i) => {
      const sel = guessMapping(h) === tf.key ? "selected" : "";
      return `<option value="${i}" ${sel}>${esc(h)}</option>`;
    }).join("");
    return `<label>${esc(tf.label)}<select data-target="${tf.key}"><option value="">-- Skip --</option>${opts}</select></label>`;
  }).join("");
  document.getElementById("mappingArea").hidden = false;
  document.getElementById("previewArea").hidden = true;
});

function buildMappedRows() {
  const map = {};
  document.querySelectorAll("#mappingGrid select[data-target]").forEach(sel => {
    if (sel.value !== "") map[sel.dataset.target] = Number(sel.value);
  });
  return parsedCsv.rows.map((cols, idx) => {
    const obj = {};
    TARGET_FIELDS.forEach(tf => {
      obj[tf.key] = map[tf.key] !== undefined ? (cols[map[tf.key]] || "").trim() : "";
    });
    const valid = Boolean(obj.name && /^\d{10}$/.test(obj.mobile1) && obj.bikeModel);
    return { serialNo: idx + 1, data: obj, valid };
  });
}

document.getElementById("previewImport")?.addEventListener("click", () => {
  currentPreview = buildMappedRows();
  const validCount = currentPreview.filter(r => r.valid).length;
  document.getElementById("previewSummary").textContent = `${validCount} of ${currentPreview.length} rows valid`;
  document.getElementById("previewRows").innerHTML = currentPreview.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${esc(r.data.name || "-")}</td>
      <td>${esc(r.data.mobile1 || "-")}</td>
      <td>${esc([r.data.bikeModel, r.data.bikeVariant].filter(Boolean).join(" ") || "-")}</td>
      <td>${esc(r.data.regNo || "-")}</td>
      <td>${r.valid ? '<span class="badge badge-ok">Valid</span>' : '<span class="badge badge-overdue">Missing/Invalid</span>'}</td>
    </tr>
  `).join("");
  document.getElementById("previewArea").hidden = false;
});

async function handleConfirmImport() {
  const validRows = currentPreview.filter(r => r.valid);
  if (!validRows.length) {
    await showCenterAlert("No valid rows found to save.", "Nothing to Import");
    return;
  }

  const invalidCount = currentPreview.length - validRows.length;
  const confirmText = invalidCount > 0
    ? `Only ${validRows.length} valid record(s) will be saved (${invalidCount} invalid row(s) will be skipped). Do you want to continue?`
    : `Only ${validRows.length} valid record(s) will be saved. Do you want to continue?`;

  const confirmed = await showCenterConfirm(confirmText, "Confirm Import");
  if (!confirmed) return;

  const prevCustomers = JSON.parse(JSON.stringify(state.customers));
  const prevMasters = JSON.parse(JSON.stringify(state.masters));

  validRows.forEach(({ data }) => {
    const branchVal = data.branch ? addUniqueMasterString("branches", data.branch) : (state.masters.branches[0] || "");
    const modelVal = data.bikeModel ? addUniqueMasterString("models", data.bikeModel) : "";
    const variantVal = data.bikeVariant ? addUniqueMasterString("variants", data.bikeVariant) : "";
    const colorVal = data.bikeColor ? addUniqueMasterString("colors", data.bikeColor) : "";
    const parsedBoughtIso = toIsoDate(data.boughtDate);

    const vehicle = {
      id: uid(),
      bikeModel: modelVal,
      bikeVariant: variantVal,
      bikeColor: colorVal,
      regNo: data.regNo,
      boughtDate: formatDateDDMMYYYY(parsedBoughtIso || todayIso()),
      chassisNo: data.chassisNo,
      motorNo: data.motorNo,
      batteryNo: data.batteryNo,
      chargerNo: data.chargerNo,
      odometer: 0,
      callStatus: "Pending",
      comments: ""
    };

    const existing = state.customers.find(c => c.mobile1 === data.mobile1 && c.name.toLowerCase() === data.name.toLowerCase());
    if (existing) {
      if (branchVal) existing.branch = branchVal;
      existing.vehicles.push(vehicle);
    } else {
      state.customers.unshift({
        id: "CUS-" + uid(),
        name: data.name,
        mobile1: data.mobile1,
        mobile2: data.mobile2,
        email: data.email,
        city: data.city,
        branch: branchVal,
        createdAt: Date.now(),
        vehicles: [vehicle]
      });
    }
  });

  if (!(await saveToFirebase())) {
    state.customers = prevCustomers;
    state.masters = prevMasters;
    return;
  }

  document.getElementById("csvFile").value = "";
  document.getElementById("mappingArea").hidden = true;
  document.getElementById("previewArea").hidden = true;
  currentPreview = [];

  await showCenterAlert(`Successfully saved ${validRows.length} valid record(s).`, "Import Complete");
  showPage("customers");
}

document.getElementById("confirmImport")?.addEventListener("click", handleConfirmImport);
document.getElementById("confirmImportTop")?.addEventListener("click", handleConfirmImport);

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function toCsv(rows) {
  return "\uFEFF" + rows.map(r => r.map(v => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
}

document.getElementById("exportCustomersCsv")?.addEventListener("click", () => {
  const rows = [["Customer ID", "Customer Name", "Mobile 1", "Mobile 2", "Email", "City", "Branch", "Bike Model", "Bike Variant", "Bike Color", "Reg No", "Bought Date", "Next Service Due", "Chassis No", "Motor No", "Battery No", "Charger No"]];
  state.customers.forEach(c => {
    (c.vehicles || []).forEach(v => {
      const due = getVehicleDueInfo(c.id, v);
      rows.push([c.id, c.name, c.mobile1, c.mobile2, c.email, c.city, c.branch, v.bikeModel, v.bikeVariant || "", v.bikeColor, v.regNo, formatDateDDMMYYYY(v.boughtDate), formatDateDDMMYYYY(due.nextDate), v.chassisNo, v.motorNo, v.batteryNo, v.chargerNo]);
    });
  });
  downloadFile("Showroom_Customers_Vehicles.csv", toCsv(rows), "text/csv;charset=utf-8;");
});

document.getElementById("exportServicesCsv")?.addEventListener("click", () => {
  const rows = [["Invoice / Service ID", "Date", "Customer Name", "Mobile 1", "Reg No", "Service Type", "Parts & Amounts", "Labour Charges", "Total Amount", "Next Due Date"]];
  state.services.forEach(s => {
    const c = state.customers.find(x => x.id === s.customerId) || {};
    const partsText = (s.partsList || []).map(formatPartLine).join("; ");
    const total = Number(s.totalAmount ?? ((s.partsTotal || 0) + (s.labour || 0)));
    rows.push([s.id, formatDateDDMMYYYY(s.date), c.name || "", c.mobile1 || "", s.regNo || "", s.type, partsText, s.labour, total.toFixed(2), formatDateDDMMYYYY(s.nextServiceDate)]);
  });
  downloadFile("Showroom_Service_History.csv", toCsv(rows), "text/csv;charset=utf-8;");
});

document.getElementById("exportSpareSalesCsv")?.addEventListener("click", () => {
  const rows = [["Sale ID", "Date", "Buyer Type", "Buyer Name", "Contact", "Vehicle / Note", "Spares & Amounts", "Total Amount"]];
  (state.spareSales || []).forEach(sale => {
        const partsText = (sale.partsList || []).map(formatPartLine).join("; ");
    rows.push([sale.id, formatDateDDMMYYYY(sale.date), sale.buyerType || "", sale.buyerName || "", sale.contact || "", sale.note || "", partsText, Number(sale.totalAmount || 0).toFixed(2)]);
  });
  downloadFile("Showroom_Spare_Sales.csv", toCsv(rows), "text/csv;charset=utf-8;");
});

document.getElementById("downloadJsonBackup")?.addEventListener("click", () => {
  downloadFile("Showroom_Full_Backup.json", JSON.stringify(state, null, 2), "application/json");
});

document.getElementById("restoreJsonFile")?.addEventListener("change", async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const parsed = JSON.parse(await f.text());
    if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.services)) throw new Error("Invalid format");
    const confirmed = await showCenterConfirm("Replace current data in Firebase with this JSON backup?", "Restore JSON Backup", true);
    if (confirmed) {
      const prevState = JSON.parse(JSON.stringify(state));
      state = normalizeDatabasePayload(parsed);
      if (!(await saveToFirebase())) {
        state = prevState;
        return;
      }
      renderAll();
      await showCenterAlert("Backup restored to Firebase.", "Restore Complete");
    }
  } catch (err) {
    await showCenterAlert("Invalid backup JSON file.", "Restore Error");
  }
  e.target.value = "";
});

// Expose module functions used by inline onclick handlers
window.showPage = showPage;
window.removeMasterItem = removeMasterItem;
window.startEditMasterString = startEditMasterString;
window.saveEditMasterString = saveEditMasterString;
window.cancelEditMasterString = cancelEditMasterString;
window.startEditPart = startEditPart;
window.saveEditPart = saveEditPart;
window.cancelEditPart = cancelEditPart;
window.openCustomerServiceHistory = openCustomerServiceHistory;
window.clearHistoryCustomerFilter = clearHistoryCustomerFilter;
window.editCustomer = editCustomer;
window.deleteCustomer = deleteCustomer;
window.openNewServiceForm = openNewServiceForm;
window.deleteServiceRecord = deleteServiceRecord;
window.switchOperationsSubView = switchOperationsSubView;
window.openSpareSaleForm = openSpareSaleForm;
window.deleteSpareSale = deleteSpareSale;
window.openInvoiceModal = openInvoiceModal;
window.closeInvoiceModal = closeInvoiceModal;
window.printInvoice = printInvoice;
window.updateVehicleFollowup = updateVehicleFollowup;



