const DEFAULT_FIREBASE_URL =
  "https://balmetr-vip-default-rtdb.firebaseio.com";

const DEFAULT_ADMIN_PIN = "123456";

const APP_BUILD_VERSION = 16;
const STORAGE_KEY = "BALMETER_VIP_LIGHT_STATE_V10";
const IDB_NAME = "BalmetrVIP_LocalDB_V10";
const IDB_STORE_TEMPLATES = "templates";
const IDB_STORE_STATE = "state_snapshot";

const OBSOLETE_LOCAL_KEYS = [
  "BALMETER_VIP_UNIFIED_STATE_V9",
  "BALMETER_VIP_UNIFIED_STATE_V8",
  "BALMETER_VIP_UNIFIED_STATE_V7",
  "BALMETER_VIP_UNIFIED_STATE_V6",
  "BALMETER_VIP_UNIFIED_STATE_V5",
  "BALMETER_VIP_TEMPLATES_CACHE_V9",
  "BALMETER_VIP_TEMPLATES_CACHE_V8",
  "BALMETER_SAVED_SALES_CODE",
];

const SALES_TEAMS = ["المعرض", "الجمعية", "الوديعة", "القاهرة"];

const INITIAL_SALES_TEAM = [
  { code: "S11", name: "محمد", team: "المعرض", hideInSitting: false },
  { code: "S12", name: "أحمد", team: "المعرض", hideInSitting: false },
  { code: "S13", name: "محمود", team: "المعرض", hideInSitting: false },
  { code: "S14", name: "مصطفى", team: "المعرض", hideInSitting: false },
  { code: "S15", name: "سارة", team: "الجمعية", hideInSitting: false },
  { code: "S16", name: "نور", team: "الجمعية", hideInSitting: false },
  { code: "S17", name: "هدى", team: "الجمعية", hideInSitting: false },
  { code: "S18", name: "كريم", team: "الوديعة", hideInSitting: false },
  { code: "S19", name: "ياسمين", team: "الوديعة", hideInSitting: false },
  { code: "S20", name: "عمر", team: "الوديعة", hideInSitting: false },
  { code: "S21", name: "خالد", team: "القاهرة", hideInSitting: false },
  { code: "S22", name: "ندى", team: "القاهرة", hideInSitting: false },
  { code: "S23", name: "إسلام", team: "القاهرة", hideInSitting: false },
  { code: "S24", name: "آية", team: "القاهرة", hideInSitting: false },
];

let appState = {
  firebaseUrl: DEFAULT_FIREBASE_URL,
  activeExhibitionId: "exh_sohag",
  lastUpdated: 0,
  configUpdated: 0,
  minRequiredVersion: APP_BUILD_VERSION,
  salesTeam: [...INITIAL_SALES_TEAM],
  exhibitions: {
    exh_sohag: {
      id: "exh_sohag",
      name: "معرض سوهاج",
      nextSeq: 131,
      templateDataUrl: "",
      hasTemplate: false,
      hideInSales: false,
      nameX: 50,
      nameY: 59,
      nameSize: 52,
      nameBoxWidth: 80,
      nameColor: "#ffffff",
      codeX: 50,
      codeY: 90.5,
      codeSize: 32,
      codeColor: "#f59e0b",
    },
    exh_mansoura: {
      id: "exh_mansoura",
      name: "معرض المنصورة",
      nextSeq: 131,
      templateDataUrl: "",
      hasTemplate: false,
      hideInSales: false,
      nameX: 50,
      nameY: 59,
      nameSize: 52,
      nameBoxWidth: 80,
      nameColor: "#ffffff",
      codeX: 50,
      codeY: 90.5,
      codeSize: 32,
      codeColor: "#f59e0b",
    },
  },
  invitations: [],
};

let currentSelectedSalesCode = "";
let isAdminMode = false;
let loadedTemplateImg = null;
let lastLoadedTemplateSrc = "";
let isFetchingTemplate = false;
const fetchingTemplatesMap = {};
const checkedCloudTemplatesMap = {};
let lastIssuedTicket = null;
let unlockedDuplicateTicket = null;
let isSyncing = false;
let isIssuing = false;
let draggingTarget = null;
let rafCanvasPending = false;
let nextCloudInvitationIndex = 0;

let salesViewMode = "teams";
let salesSortMode = "code";

let globalReportMode = "ALL_TIME";
let globalReportDate = "";
let currentLogsPage = 1;
const LOGS_PER_PAGE = 25;
const ROWS_PER_PDF_PAGE = 25;

// ================= ذاكرة IndexedDB محمية بـ Timeout لمنع تعليق المتصفح =================
let idbInstance = null;
function openLocalIndexedDB() {
  if (idbInstance) return Promise.resolve(idbInstance);
  return new Promise((resolve) => {
    if (!window.indexedDB) {
      resolve(null);
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 600);

    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE_TEMPLATES)) {
          db.createObjectStore(IDB_STORE_TEMPLATES);
        }
        if (!db.objectStoreNames.contains(IDB_STORE_STATE)) {
          db.createObjectStore(IDB_STORE_STATE);
        }
      };
      req.onsuccess = (e) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          idbInstance = e.target.result;
          idbInstance.onversionchange = () => {
            idbInstance.close();
            idbInstance = null;
          };
          resolve(idbInstance);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      };
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function idbGet(storeName, key) {
  const db = await openLocalIndexedDB();
  if (!db) return null;
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 500);
    try {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(req.result || null);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      };
    } catch (e) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function idbSet(storeName, key, val) {
  const db = await openLocalIndexedDB();
  if (!db) return false;
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, 500);
    try {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(val, key);
      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(true);
        }
      };
      tx.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      };
    } catch (e) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(false);
      }
    }
  });
}

function normalizeTeamName(team) {
  if (team && SALES_TEAMS.includes(String(team).trim())) {
    return String(team).trim();
  }
  return "المعرض";
}

function getLocalYYYYMMDD(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getInvitationDateYYYYMMDD(inv) {
  if (!inv) return "";
  if (inv.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(inv.dateISO)) {
    return inv.dateISO;
  }
  if (inv.timestamp && !isNaN(Number(inv.timestamp))) {
    return getLocalYYYYMMDD(new Date(Number(inv.timestamp)));
  }
  if (inv.id) {
    const idMatch = String(inv.id).match(/^inv_(\d{10,15})/);
    if (idMatch) {
      return getLocalYYYYMMDD(new Date(Number(idMatch[1])));
    }
  }
  if (inv.createdAt) {
    const cleanStr = toEnglishDigits(inv.createdAt);
    const dmyMatch = cleanStr.match(
      /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/,
    );
    if (dmyMatch) {
      const day = dmyMatch[1].padStart(2, "0");
      const month = dmyMatch[2].padStart(2, "0");
      const year = dmyMatch[3];
      return `${year}-${month}-${day}`;
    }
    const ymdMatch = cleanStr.match(
      /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/,
    );
    if (ymdMatch) {
      const year = ymdMatch[1];
      const month = ymdMatch[2].padStart(2, "0");
      const day = ymdMatch[3].padStart(2, "0");
      return `${year}-${month}-${day}`;
    }
  }
  return "";
}

function setupVisibilitySync() {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !isSyncing && !isIssuing && !draggingTarget) {
      checkCloudHeartbeat();
    }
  });
}

// ================= تشغيل فوري للواجهة بدون انتظار أي وعود =================
let appInitialized = false;
function startApplication() {
  if (appInitialized) return;
  appInitialized = true;

  try {
    globalReportDate = getLocalYYYYMMDD(new Date());
    const dateInput = document.getElementById("globalReportDateInput");
    if (dateInput) dateInput.value = globalReportDate;

    try {
      const lsRaw = localStorage.getItem(STORAGE_KEY);
      if (lsRaw) {
        mergeState(JSON.parse(lsRaw));
      }
    } catch (e) {}

    setupStudioCanvasDragging();
    setupVisibilitySync();

    renderAllUI();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => scheduleRenderAllCanvases());
    }
  } catch (initErr) {
    console.error("Immediate UI init error:", initErr);
  }

  (async () => {
    await loadLocalState();
    renderAllUI();
    await syncFromCloud(false, false);
    await ensureActiveExhibitionTemplateLoaded();
  })();

  setInterval(() => {
    if (!isSyncing && !isIssuing && !draggingTarget && !document.hidden) {
      checkCloudHeartbeat();
    }
  }, 45000);
}


function toEnglishDigits(str) {
  if (!str) return "";
  return String(str)
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
}

function formatSalesCode(code) {
  if (!code) return "S11";
  const clean = toEnglishDigits(String(code)).trim().toUpperCase();
  if (!clean) return "S11";
  return clean.startsWith("S") ? clean : "S" + clean;
}

function sortSalesTeamByCode(teamArray) {
  return [...teamArray].sort((a, b) => {
    const numA = parseInt(String(a.code).replace(/\D/g, ""), 10) || 0;
    const numB = parseInt(String(b.code).replace(/\D/g, ""), 10) || 0;
    if (numA !== numB) return numA - numB;
    return String(a.code).localeCompare(String(b.code), "ar");
  });
}

function handlePhoneInput(inputEl) {
  let val = toEnglishDigits(inputEl.value);

  const hasPlus = val.trim().startsWith("+");
  let digits = val.replace(/\D/g, "");
  val = (hasPlus ? "+" : "") + digits;

  if (val.startsWith("+20")) {
    if (val.startsWith("+200")) val = "+20" + val.slice(4);
    val = val.slice(0, 13);
  } else if (val.startsWith("0020")) {
    if (val.startsWith("00200")) val = "0020" + val.slice(5);
    val = val.slice(0, 14);
  } else if (val.startsWith("201")) {
    val = val.slice(0, 12);
  } else if (val.startsWith("+")) {
    val = val.slice(0, 15);
  } else if (val.startsWith("00")) {
    val = val.slice(0, 16);
  } else {
    if (/^1[0125]/.test(val)) {
      val = "0" + val;
    }
    val = val.slice(0, 11);
  }

  inputEl.value = val;
  updatePhoneHelperUI(val);
  onClientInputChange();
}

function normalizePhoneNumber(raw) {
  let v = toEnglishDigits(raw || "").trim();
  const hasPlus = v.startsWith("+");
  const digits = v.replace(/\D/g, "");
  v = (hasPlus ? "+" : "") + digits;

  if (/^\+200?1[0125]\d{8}$/.test(v)) {
    return "0" + v.replace(/^\+200?/, "");
  }
  if (/^00200?1[0125]\d{8}$/.test(v)) {
    return "0" + v.replace(/^00200?/, "");
  }
  if (/^200?1[0125]\d{8}$/.test(v)) {
    return "0" + v.replace(/^200?/, "");
  }
  if (/^1[0125]\d{8}$/.test(v)) {
    return "0" + v;
  }
  return v;
}

function validatePhoneNumber(raw) {
  const normalized = normalizePhoneNumber(raw);

  if (
    normalized.startsWith("01") ||
    raw.startsWith("+20") ||
    raw.startsWith("0020") ||
    raw.startsWith("20")
  ) {
    if (/^01[0125]\d{8}$/.test(normalized)) {
      return { valid: true, normalized };
    }
    return {
      valid: false,
      message:
        "⚠️ رقم التليفون المصري يجب أن يتكون من 11 رقم صحيح باللغة الإنجليزية (يبدأ بـ 010 أو 011 أو 012 أو 015)!",
    };
  }

  if (
    (normalized.startsWith("+") || normalized.startsWith("00")) &&
    normalized.replace(/\D/g, "").length >= 10
  ) {
    return { valid: true, normalized };
  }

  return {
    valid: false,
    message:
      "⚠️ يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم (أو رقم دولي يبدأ بكود الدولة مثل +20)!",
  };
}

function updatePhoneHelperUI(val) {
  const hintEl = document.getElementById("phoneStatusHint");
  const counterEl = document.getElementById("phoneCounterBadge");
  if (!hintEl || !counterEl) return;

  if (!val) {
    hintEl.textContent = "يقبل 11 رقم مصري (أو كود الدولة +20)";
    hintEl.style.color = "var(--text-muted)";
    counterEl.textContent = "0 / 11";
    counterEl.style.color = "var(--primary)";
    return;
  }

  const normalized = normalizePhoneNumber(val);
  const check = validatePhoneNumber(val);

  if (check.valid) {
    hintEl.textContent = `✅ رقم صحيح (${normalized})`;
    hintEl.style.color = "var(--success)";
    counterEl.textContent =
      normalized.length === 11 ? "11 / 11" : `${normalized.length}`;
    counterEl.style.color = "var(--success)";
  } else {
    const digitsLen = normalized.replace(/\D/g, "").length;
    hintEl.textContent = "⏳ أكمل الرقم (11 رقم مصري أو كود الدولة)";
    hintEl.style.color = "#fbbf24";
    counterEl.textContent = `${digitsLen} / 11`;
    counterEl.style.color = "#fbbf24";
  }
}

function cleanFirebaseUrl(url) {
  if (!url) return DEFAULT_FIREBASE_URL;
  const cleaned = url.trim().replace(/\/+$/, "");
  if (cleaned.includes("balmeter-vip-default-rtdb")) {
    return DEFAULT_FIREBASE_URL;
  }
  return cleaned;
}

function getExhibitionsMetadataOnly() {
  const meta = {};
  Object.keys(appState.exhibitions).forEach((k) => {
    const ex = appState.exhibitions[k];
    if (!ex) return;
    meta[k] = {
      id: ex.id,
      name: ex.name,
      nextSeq: ex.nextSeq || 131,
      hideInSales: Boolean(ex.hideInSales),
      nameX: ex.nameX ?? 50,
      nameY: ex.nameY ?? 59,
      nameSize: ex.nameSize ?? 52,
      nameBoxWidth: ex.nameBoxWidth ?? 80,
      nameColor: ex.nameColor || "#ffffff",
      codeX: ex.codeX ?? 50,
      codeY: ex.codeY ?? 90.5,
      codeSize: ex.codeSize ?? 32,
      codeColor: ex.codeColor || "#f59e0b",
      hasTemplate: Boolean(
        ex.hasTemplate ||
        (ex.templateDataUrl && ex.templateDataUrl.length > 100),
      ),
    };
  });
  return meta;
}

async function loadLocalState() {
  try {
    OBSOLETE_LOCAL_KEYS.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    });

    const idbState = await idbGet(IDB_STORE_STATE, "main");
    const lsRaw = localStorage.getItem(STORAGE_KEY);
    const lsState = lsRaw ? JSON.parse(lsRaw) : null;

    if (
      idbState &&
      (!lsState ||
        (idbState.invitations?.length || 0) >=
          (lsState.invitations?.length || 0))
    ) {
      mergeState(idbState);
    } else if (lsState) {
      mergeState(lsState);
    }

    for (const exhId of Object.keys(appState.exhibitions)) {
      const cachedTpl = await idbGet(IDB_STORE_TEMPLATES, exhId);
      if (cachedTpl && !appState.exhibitions[exhId].templateDataUrl) {
        appState.exhibitions[exhId].templateDataUrl = cachedTpl;
        appState.exhibitions[exhId].hasTemplate = true;
      }
    }
  } catch (e) {
    console.warn("Local state load warning:", e);
  }
  appState.firebaseUrl = cleanFirebaseUrl(
    appState.firebaseUrl || DEFAULT_FIREBASE_URL,
  );
}

async function saveLocalState() {
  try {
    const lightExhibitions = {};
    for (const k of Object.keys(appState.exhibitions)) {
      const ex = appState.exhibitions[k];
      const hasTpl = Boolean(
        ex.hasTemplate ||
        (ex.templateDataUrl && ex.templateDataUrl.length > 100),
      );
      if (ex.templateDataUrl && ex.templateDataUrl.length > 100) {
        idbSet(IDB_STORE_TEMPLATES, k, ex.templateDataUrl);
      }
      lightExhibitions[k] = {
        ...ex,
        hasTemplate: hasTpl,
        hideInSales: Boolean(ex.hideInSales),
        templateDataUrl: "",
      };
    }

    const lightState = {
      firebaseUrl: appState.firebaseUrl,
      activeExhibitionId: appState.activeExhibitionId,
      lastUpdated: appState.lastUpdated,
      configUpdated: appState.configUpdated,
      minRequiredVersion: appState.minRequiredVersion,
      salesTeam: appState.salesTeam,
      exhibitions: lightExhibitions,
      invitations: appState.invitations,
    };

    idbSet(IDB_STORE_STATE, "main", lightState);

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...lightState, invitations: [] }),
      );
    } catch (quotaErr) {}
  } catch (e) {
    console.warn("Save state warning:", e);
  }
}

function mergeState(incoming) {
  if (!incoming || typeof incoming !== "object") return;
  if (incoming.lastUpdated) appState.lastUpdated = incoming.lastUpdated;
  if (incoming.configUpdated)
    appState.configUpdated = incoming.configUpdated;
  if (incoming.minRequiredVersion)
    appState.minRequiredVersion = Number(incoming.minRequiredVersion);

  if (
    incoming.salesTeam &&
    Array.isArray(incoming.salesTeam) &&
    incoming.salesTeam.length > 0
  ) {
    appState.salesTeam = incoming.salesTeam.map((s) => ({
      ...s,
      code: formatSalesCode(s.code),
      team: normalizeTeamName(s.team),
      hideInSitting: Boolean(s.hideInSitting),
    }));
  }

  const incomingExhs = incoming.exhibitions || incoming.exhibitionsMeta;
  if (incomingExhs && typeof incomingExhs === "object") {
    const mergedExhibitions = {};
    Object.keys(incomingExhs).forEach((k) => {
      const ex = incomingExhs[k];
      if (!ex || typeof ex !== "object") return;
      const prevEx = appState.exhibitions[k] || {};
      const incomingTpl =
        ex.templateDataUrl && ex.templateDataUrl.length > 100
          ? ex.templateDataUrl
          : "";
      const finalTpl = incomingTpl || prevEx.templateDataUrl || "";
      const hasTpl = Boolean(
        ex.hasTemplate || prevEx.hasTemplate || finalTpl.length > 100,
      );

      mergedExhibitions[k] = {
        ...prevEx,
        ...ex,
        templateDataUrl: finalTpl,
        hasTemplate: hasTpl,
        hideInSales:
          ex.hideInSales !== undefined
            ? Boolean(ex.hideInSales)
            : Boolean(prevEx.hideInSales),
        nameX: ex.nameX ?? prevEx.nameX ?? 50,
        nameY: ex.nameY ?? prevEx.nameY ?? 59,
        nameSize: ex.nameSize ?? prevEx.nameSize ?? 52,
        nameBoxWidth: ex.nameBoxWidth ?? prevEx.nameBoxWidth ?? 80,
        nameColor: ex.nameColor || prevEx.nameColor || "#ffffff",
        codeX: ex.codeX ?? prevEx.codeX ?? 50,
        codeY: ex.codeY ?? prevEx.codeY ?? 90.5,
        codeSize: ex.codeSize ?? prevEx.codeSize ?? 32,
        codeColor: ex.codeColor || prevEx.codeColor || "#f59e0b",
      };
    });
    if (Object.keys(mergedExhibitions).length > 0) {
      appState.exhibitions = mergedExhibitions;
    }
  }

  if (incoming.invitations !== undefined) {
    let rawInvs = incoming.invitations;
    if (Array.isArray(rawInvs)) {
      nextCloudInvitationIndex = rawInvs.length;
      appState.invitations = rawInvs.filter(Boolean).map((inv) => ({
        ...inv,
        salesCode: formatSalesCode(inv.salesCode),
      }));
    } else if (rawInvs && typeof rawInvs === "object") {
      const keys = Object.keys(rawInvs);
      let maxKey = keys.length;
      keys.forEach((k) => {
        const n = parseInt(k, 10);
        if (!isNaN(n) && n >= maxKey) maxKey = n + 1;
      });
      nextCloudInvitationIndex = maxKey;
      appState.invitations = Object.values(rawInvs)
        .filter(Boolean)
        .map((inv) => ({
          ...inv,
          salesCode: formatSalesCode(inv.salesCode),
        }));
    } else {
      nextCloudInvitationIndex = 0;
      appState.invitations = [];
    }
  }

  ensureValidActiveExhibition();
}

// التأكد من أن السيلز يقف دائماً على معرض ظاهر وغير مخفي
function ensureValidActiveExhibition() {
  const allExhs = Object.values(appState.exhibitions);
  if (allExhs.length === 0) return;

  if (!isAdminMode) {
    const visibleExhs = allExhs.filter((e) => !e.hideInSales);
    const currentExh = appState.exhibitions[appState.activeExhibitionId];
    if (
      visibleExhs.length > 0 &&
      (!currentExh || currentExh.hideInSales)
    ) {
      appState.activeExhibitionId = visibleExhs[0].id;
    } else if (!currentExh) {
      appState.activeExhibitionId = allExhs[0].id;
    }
  } else {
    if (!appState.exhibitions[appState.activeExhibitionId]) {
      appState.activeExhibitionId = allExhs[0].id;
    }
  }
}

function updateSyncBadge(status, text) {
  const badge = document.getElementById("syncStatusBadge");
  if (!badge) return;
  if (status === "syncing") {
    badge.className = "sync-badge syncing";
    badge.textContent = text || "⏳ جاري تحديث البيانات...";
  } else if (status === true) {
    badge.className = "sync-badge";
    badge.textContent = text || "🟢 متصل بالسحابة لايف";
  } else {
    badge.className = "sync-badge offline";
    badge.textContent = text || "🔴 السحابة غير متصلة (تحقق من الإنترنت)";
  }
}

// ================= تحميل قالب المعرض النشط تلقائياً بدون تعليق عند التبديل =================
async function ensureActiveExhibitionTemplateLoaded() {
  const exh = getActiveExhibition();
  if (!exh) return false;
  const targetExhId = exh.id;

  if (exh.templateDataUrl && exh.templateDataUrl.length > 100) {
    await loadActiveExhibitionTemplateAsync();
    return true;
  }

  const cachedInIdb = await idbGet(IDB_STORE_TEMPLATES, targetExhId);
  if (cachedInIdb && cachedInIdb.length > 100) {
    exh.templateDataUrl = cachedInIdb;
    exh.hasTemplate = true;
    await loadActiveExhibitionTemplateAsync();
    return true;
  }

  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  if (!baseUrl || fetchingTemplatesMap[targetExhId]) return false;

  fetchingTemplatesMap[targetExhId] = true;
  isFetchingTemplate = true;
  scheduleRenderAllCanvases();

  try {
    const res = await fetch(
      `${baseUrl}/balmeter_vip_system/exhibitions/${targetExhId}.json`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const exhCloudObj = await res.json();
      checkedCloudTemplatesMap[targetExhId] = true;
      if (exhCloudObj && typeof exhCloudObj === "object") {
        const hasCloudTpl = Boolean(
          exhCloudObj.templateDataUrl &&
          exhCloudObj.templateDataUrl.length > 100,
        );
        appState.exhibitions[targetExhId] = {
          ...appState.exhibitions[targetExhId],
          ...exhCloudObj,
          hasTemplate: hasCloudTpl,
        };
        if (hasCloudTpl) {
          await idbSet(
            IDB_STORE_TEMPLATES,
            targetExhId,
            exhCloudObj.templateDataUrl,
          );
          if (getActiveExhibition()?.id === targetExhId) {
            await loadActiveExhibitionTemplateAsync();
          }
          return true;
        }
      }
    }
  } catch (e) {
    console.warn("Template auto-fetch warning:", e);
  } finally {
    delete fetchingTemplatesMap[targetExhId];
    isFetchingTemplate = Object.keys(fetchingTemplatesMap).length > 0;
    scheduleRenderAllCanvases();
  }
  return Boolean(
    appState.exhibitions[targetExhId]?.templateDataUrl &&
    appState.exhibitions[targetExhId].templateDataUrl.length > 100,
  );
}

// ================= نظام المزامنة الذكي فائق السرعة =================
async function checkCloudHeartbeat() {
  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  if (!baseUrl || isSyncing || isIssuing) return;

  try {
    const res = await fetch(
      `${baseUrl}/balmeter_vip_system/lastUpdated.json`,
      { cache: "no-store" },
    );
    if (!res.ok) throw new Error("Status " + res.status);
    const cloudLastUpdated = await res.json();

    updateSyncBadge(true, "🟢 متصل بالسحابة لايف");

    if (
      cloudLastUpdated &&
      Number(cloudLastUpdated) !== Number(appState.lastUpdated)
    ) {
      await syncFromCloud(false, false);
    }
  } catch (err) {
    updateSyncBadge(false, "🔴 السحابة غير متصلة");
  }
}

async function syncFromCloud(
  showToast = false,
  forceAllTemplates = false,
) {
  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  if (!baseUrl) return false;

  isSyncing = true;
  updateSyncBadge("syncing", "⏳ جاري تحديث البيانات...");

  try {
    if (forceAllTemplates) {
      const res = await fetch(`${baseUrl}/balmeter_vip_system.json`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Network response not ok");
      const cloudData = await res.json();

      if (cloudData) {
        mergeState(cloudData);
        await saveLocalState();
        renderAllUI();
        patchCloudData({
          exhibitionsMeta: getExhibitionsMetadataOnly(),
        });
      }
    } else {
      const [invRes, teamRes, metaRes, lastUpRes] = await Promise.all([
        fetch(`${baseUrl}/balmeter_vip_system/invitations.json`, {
          cache: "no-store",
        }),
        fetch(`${baseUrl}/balmeter_vip_system/salesTeam.json`, {
          cache: "no-store",
        }),
        fetch(`${baseUrl}/balmeter_vip_system/exhibitionsMeta.json`, {
          cache: "no-store",
        }),
        fetch(`${baseUrl}/balmeter_vip_system/lastUpdated.json`, {
          cache: "no-store",
        }),
      ]);

      if (!invRes.ok) throw new Error("Invitations fetch failed");

      const [invData, teamData, metaData, cloudLastUp] =
        await Promise.all([
          invRes.json(),
          teamRes.ok ? teamRes.json() : null,
          metaRes.ok ? metaRes.json() : null,
          lastUpRes.ok ? lastUpRes.json() : null,
        ]);

      let exhibitionsPayload = null;
      if (metaData && typeof metaData === "object") {
        exhibitionsPayload = metaData;
      } else {
        const exhRes = await fetch(
          `${baseUrl}/balmeter_vip_system/exhibitions.json`,
          { cache: "no-store" },
        );
        if (exhRes.ok) {
          exhibitionsPayload = await exhRes.json();
        }
      }

      mergeState({
        invitations: invData || [],
        ...(teamData ? { salesTeam: teamData } : {}),
        ...(exhibitionsPayload
          ? { exhibitions: exhibitionsPayload }
          : {}),
        ...(cloudLastUp ? { lastUpdated: cloudLastUp } : {}),
      });

      if (!metaData && exhibitionsPayload) {
        patchCloudData({
          exhibitionsMeta: getExhibitionsMetadataOnly(),
        });
      }

      await saveLocalState();
      renderAllUI();
    }

    await ensureActiveExhibitionTemplateLoaded();
    updateSyncBadge(true, "🟢 متصل بالسحابة لايف");
    if (showToast) alert("تم تحديث البيانات من السحابة بنجاح ✅");
    return true;
  } catch (err) {
    console.warn("Cloud sync warning:", err);
    updateSyncBadge(false, "🔴 تعذر الاتصال بالسحابة");
    if (showToast) {
      alert(
        "❌ تعذر الاتصال بقاعدة البيانات السحابية! تأكد من الإنترنت أو من صلاحيات Firebase.",
      );
    }
    return false;
  } finally {
    isSyncing = false;
  }
}

async function patchCloudData(partialPayload) {
  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  await saveLocalState();
  if (!baseUrl) return false;

  try {
    const nowTs = Date.now();
    appState.lastUpdated = nowTs;
    const payload = {
      ...partialPayload,
      minRequiredVersion: APP_BUILD_VERSION,
      lastUpdated: nowTs,
    };

    const res = await fetch(`${baseUrl}/balmeter_vip_system.json`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) throw new Error("HTTP " + res.status);
    updateSyncBadge(true, "🟢 متصل بالسحابة لايف");
    return true;
  } catch (e) {
    console.error("Patch error:", e);
    updateSyncBadge(false, "🔴 خطأ في الحفظ بالسحابة");
    return false;
  }
}

async function pushActiveExhibitionToCloud(customExh = null) {
  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  const exh = customExh || getActiveExhibition();
  const nowTs = Date.now();
  appState.lastUpdated = nowTs;
  appState.configUpdated = nowTs;
  await saveLocalState();
  if (!baseUrl || !exh) return false;

  try {
    const exhPayload = { ...exh };
    if (!exhPayload.templateDataUrl && exh.hasTemplate) {
      delete exhPayload.templateDataUrl;
    }

    const exRes = await fetch(
      `${baseUrl}/balmeter_vip_system/exhibitions/${exh.id}.json`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(exhPayload),
      },
    );

    const metaRes = await fetch(`${baseUrl}/balmeter_vip_system.json`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        salesTeam: appState.salesTeam,
        exhibitionsMeta: getExhibitionsMetadataOnly(),
        minRequiredVersion: APP_BUILD_VERSION,
        lastUpdated: nowTs,
        configUpdated: nowTs,
      }),
    });

    if (exRes.ok && metaRes.ok) {
      updateSyncBadge(true, "🟢 متصل بالسحابة لايف");
      return true;
    }
  } catch (e) {
    console.error("Push exhibition config error:", e);
    updateSyncBadge(false, "🔴 خطأ في الرفع للسحابة");
  }
  return false;
}

async function pushFullStateToCloud() {
  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  const nowTs = Date.now();
  appState.lastUpdated = nowTs;
  appState.configUpdated = nowTs;
  await saveLocalState();
  if (!baseUrl) return false;

  try {
    const payload = {
      salesTeam: appState.salesTeam,
      exhibitions: appState.exhibitions,
      exhibitionsMeta: getExhibitionsMetadataOnly(),
      invitations: appState.invitations,
      minRequiredVersion: APP_BUILD_VERSION,
      lastUpdated: nowTs,
      configUpdated: nowTs,
    };
    const res = await fetch(`${baseUrl}/balmeter_vip_system.json`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      updateSyncBadge(true, "🟢 متصل بالسحابة لايف");
      return true;
    }
  } catch (e) {
    console.error("Push full error:", e);
    updateSyncBadge(false, "🔴 خطأ في الرفع للسحابة");
  }
  return false;
}

function renderAllUI() {
  ensureValidActiveExhibition();
  renderExhibitionPills();
  renderSalesSelectDropdown();
  loadActiveExhibitionTemplateAsync();
  updateSalesSelectionLockUI();
  if (isAdminMode) {
    renderAdminDashboard();
  }
}

function getActiveExhibition() {
  ensureValidActiveExhibition();
  return (
    appState.exhibitions[appState.activeExhibitionId] ||
    Object.values(appState.exhibitions)[0]
  );
}

function renderExhibitionPills() {
  const container = document.getElementById("exhibitionPills");
  if (!container) return;
  container.innerHTML = "";
  const activeExh = getActiveExhibition();

  const allExhs = Object.values(appState.exhibitions);
  const listToRender = isAdminMode
    ? allExhs
    : allExhs.filter((e) => !e.hideInSales);

  const finalList = listToRender.length > 0 ? listToRender : allExhs;

  finalList.forEach((exh) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "exh-pill" +
      (exh.id === activeExh?.id ? " active" : "") +
      (isAdminMode && exh.hideInSales ? " hidden-exh" : "");

    if (isAdminMode) {
      const hiddenTag = exh.hideInSales ? " 🚫 (مخفي عن السيلز)" : "";
      btn.textContent = `${exh.name} (#${getCalculatedNextSeq(exh.id)})${hiddenTag}`;
    } else {
      btn.textContent = exh.name;
    }

    btn.onclick = async () => {
      appState.activeExhibitionId = exh.id;
      lastIssuedTicket = null;
      unlockedDuplicateTicket = null;
      currentLogsPage = 1;
      document.getElementById("ticketConfirmBox").style.display = "none";
      document.getElementById("previewTopActions").style.display = "none";
      await saveLocalState();
      renderAllUI();
      await ensureActiveExhibitionTemplateLoaded();
    };
    container.appendChild(btn);
  });

  const titleEl = document.getElementById("activeExhTitle");
  if (titleEl) {
    titleEl.textContent = activeExh ? activeExh.name : "";
  }
}

// ================= إدارة اختيار السيلز الإجباري وقفل الحقول =================
function getSelectedSalesRepObj() {
  if (!currentSelectedSalesCode) return null;
  return (
    appState.salesTeam.find(
      (s) => formatSalesCode(s.code) === currentSelectedSalesCode,
    ) || null
  );
}

function renderSalesSelectDropdown() {
  const select = document.getElementById("salesSelect");
  if (!select) return;
  const quickPillsContainer = document.getElementById("salesQuickPills");
  const searchVal = toEnglishDigits(
    document.getElementById("salesSearchInput")?.value || "",
  )
    .trim()
    .toLowerCase();

  const sortedTeam = sortSalesTeamByCode(appState.salesTeam);
  const filtered = sortedTeam.filter(
    (s) =>
      s.name.toLowerCase().includes(searchVal) ||
      formatSalesCode(s.code).toLowerCase().includes(searchVal),
  );

  select.innerHTML = "";

  const placeholderOpt = document.createElement("option");
  placeholderOpt.value = "";
  placeholderOpt.textContent = searchVal
    ? `👇 اختر اسمك من نتائج البحث (${filtered.length})`
    : "⚠️ -- اختر اسمك وكودك من هنا أولاً --";
  select.appendChild(placeholderOpt);

  filtered.forEach((s) => {
    const formattedCode = formatSalesCode(s.code);
    const opt = document.createElement("option");
    opt.value = formattedCode;
    opt.textContent = `${s.name} (كود: ${formattedCode})`;
    select.appendChild(opt);
  });

  if (
    currentSelectedSalesCode &&
    filtered.some(
      (s) => formatSalesCode(s.code) === currentSelectedSalesCode,
    )
  ) {
    select.value = currentSelectedSalesCode;
  } else {
    select.value = "";
  }

  if (quickPillsContainer) {
    if (searchVal.length > 0) {
      quickPillsContainer.style.display = "flex";
      if (filtered.length === 0) {
        quickPillsContainer.innerHTML = `<span style="font-size:0.78rem; color:#fda4af; font-weight:700;">❌ لا يوجد سيلز مطابق للبحث</span>`;
      } else {
        quickPillsContainer.innerHTML = filtered
          .map((s) => {
            const code = formatSalesCode(s.code);
            const isActive = code === currentSelectedSalesCode;
            return `<button type="button" class="sales-quick-pill ${isActive ? "active" : ""}" onclick="selectSalesRepByCode('${code}')">👤 ${escapeHtmlStr(s.name)} (${code})</button>`;
          })
          .join("");
      }
    } else {
      quickPillsContainer.style.display = "none";
      quickPillsContainer.innerHTML = "";
    }
  }

  updateSalesSelectionLockUI();
  scheduleRenderAllCanvases();
}

function selectSalesRepByCode(code) {
  currentSelectedSalesCode = code ? formatSalesCode(code) : "";
  const select = document.getElementById("salesSelect");
  if (select) {
    select.value = currentSelectedSalesCode;
  }
  renderSalesSelectDropdown();
  if (currentSelectedSalesCode) {
    const clientNameEl = document.getElementById("clientNameInput");
    if (clientNameEl && !clientNameEl.disabled) {
      clientNameEl.focus();
    }
  }
}

function clearSelectedSalesRep() {
  currentSelectedSalesCode = "";
  unlockedDuplicateTicket = null;
  const searchInput = document.getElementById("salesSearchInput");
  const select = document.getElementById("salesSelect");
  const clientNameInput = document.getElementById("clientNameInput");
  const clientPhoneInput = document.getElementById("clientPhoneInput");

  if (searchInput) searchInput.value = "";
  if (select) select.value = "";
  if (clientNameInput) clientNameInput.value = "";
  if (clientPhoneInput) clientPhoneInput.value = "";
  updatePhoneHelperUI("");

  renderSalesSelectDropdown();
}

function filterSalesDropdown() {
  currentSelectedSalesCode = "";
  renderSalesSelectDropdown();
}

function onSalesRepChange() {
  const rawCode = document.getElementById("salesSelect").value;
  currentSelectedSalesCode = rawCode ? formatSalesCode(rawCode) : "";
  renderSalesSelectDropdown();
  if (currentSelectedSalesCode) {
    const clientNameEl = document.getElementById("clientNameInput");
    if (clientNameEl && !clientNameEl.disabled) {
      clientNameEl.focus();
    }
  }
}

function updateSalesSelectionLockUI() {
  const repObj = getSelectedSalesRepObj();
  const lockWrap = document.getElementById("clientFormLockWrap");
  const stepBox = document.getElementById("salesStepBox");
  const banner = document.getElementById("salesSelectionBanner");
  const clientNameInput = document.getElementById("clientNameInput");
  const clientPhoneInput = document.getElementById("clientPhoneInput");

  if (!lockWrap || !banner || !clientNameInput || !clientPhoneInput)
    return;

  if (repObj) {
    lockWrap.classList.remove("locked");
    if (stepBox) stepBox.classList.add("selected");
    clientNameInput.disabled = false;
    clientPhoneInput.disabled = false;
    clientNameInput.placeholder = "مثال: أ / أحمد محمود عبد الرحمن";
    clientPhoneInput.placeholder = "01012345678 أو +201012345678";

    banner.className = "sales-status-banner selected";
    banner.innerHTML = `
      <span>✅ السيلز المختار: <strong>${escapeHtmlStr(repObj.name)}</strong> (كود: <strong>${formatSalesCode(repObj.code)}</strong>)</span>
      <button type="button" class="btn btn-outline" style="padding:3px 10px; font-size:0.74rem;" onclick="clearSelectedSalesRep()">🔄 تغيير الاسم</button>
    `;
  } else {
    lockWrap.classList.add("locked");
    if (stepBox) stepBox.classList.remove("selected");
    clientNameInput.disabled = true;
    clientPhoneInput.disabled = true;
    clientNameInput.placeholder =
      "🔒 اختر اسم السيلز أولاً في الخطوة (1)...";
    clientPhoneInput.placeholder = "🔒 اختر اسم السيلز أولاً...";

    banner.className = "sales-status-banner unselected";
    banner.innerHTML = `<span>⚠️ يجب اختيار اسم السيلز أولاً لفتح بيانات العميل وإصدار الدعوة</span>`;
  }

  updateDuplicateAlertUI();
}

function findDuplicateInvitation(exhId, rawPhone) {
  const target = normalizePhoneNumber(rawPhone);
  if (!target || target.length < 10) return null;
  return (
    appState.invitations.find(
      (inv) =>
        inv &&
        inv.exhibitionId === exhId &&
        normalizePhoneNumber(inv.clientPhone) === target,
    ) || null
  );
}

// ================= استخراج الدعوة المسجلة مسبقاً بكود السيلز الأصلي =================
async function unlockAndShareDuplicateInvitation() {
  const typedPhone = (
    document.getElementById("clientPhoneInput")?.value || ""
  ).trim();
  const typedName = (
    document.getElementById("clientNameInput")?.value || ""
  ).trim();
  const exh = getActiveExhibition();
  if (!typedPhone || !exh) return;

  const dupInv = findDuplicateInvitation(exh.id, typedPhone);
  if (!dupInv) return;

  if (!loadedTemplateImg) {
    await ensureActiveExhibitionTemplateLoaded();
  }

  // الاحتفاظ بكود السيلز الأصلي ورقم الدعوة الأصلي، مع استخدام اسم العميل المسجل أو المكتوب
  unlockedDuplicateTicket = {
    ...dupInv,
    clientName: typedName || dupInv.clientName,
    salesCode: formatSalesCode(dupInv.salesCode),
    salesName: dupInv.salesName,
    seqNumber: dupInv.seqNumber,
  };
  lastIssuedTicket = unlockedDuplicateTicket;

  updateDuplicateAlertUI();

  const canvas = document.getElementById("invitationCanvas");
  drawSingleCanvas(canvas, unlockedDuplicateTicket, false, true);

  const origCode = formatSalesCode(dupInv.salesCode);
  const confirmBox = document.getElementById("ticketConfirmBox");
  const confirmText = document.getElementById("ticketConfirmText");
  confirmBox.style.display = "block";
  confirmText.innerHTML = `🔓 تم إظهار الدعوة للعميل <strong>${escapeHtmlStr(unlockedDuplicateTicket.clientName)}</strong> برقمها الأصلي <strong>#${dupInv.seqNumber}</strong> وكود السيلز الأصلي المحفوظ <strong>(${escapeHtmlStr(dupInv.salesName)} - ${origCode})</strong> بدون تكرار في السجل:`;
  document.getElementById("previewTopActions").style.display = "flex";

  await shareCurrentCanvas(
    `${exh.name}_${unlockedDuplicateTicket.clientName}_${dupInv.seqNumber}.png`,
    unlockedDuplicateTicket,
  );
}

function updateDuplicateAlertUI() {
  const typedPhone = (
    document.getElementById("clientPhoneInput")?.value || ""
  ).trim();
  const exh = getActiveExhibition();
  const dupBox = document.getElementById("duplicateWarningBox");
  const issueBtn = document.getElementById("issueBtn");
  const repObj = getSelectedSalesRepObj();
  if (!dupBox || !issueBtn) return;

  if (!repObj) {
    dupBox.style.display = "none";
    issueBtn.disabled = true;
    issueBtn.style.opacity = "0.55";
    issueBtn.style.cursor = "not-allowed";
    issueBtn.textContent = "🔒 اختر اسم السيلز أولاً لتفعيل إصدار الدعوة";
    return;
  }

  if (typedPhone && exh) {
    const dupInv = findDuplicateInvitation(exh.id, typedPhone);
    if (dupInv) {
      const sCode = formatSalesCode(dupInv.salesCode);
      const isUnlocked =
        unlockedDuplicateTicket &&
        unlockedDuplicateTicket.id === dupInv.id;

      if (isUnlocked) {
        dupBox.className = "duplicate-warning-box unlocked-mode";
        dupBox.innerHTML = `
          <div>🔓 تم فتح بطاقة الدعوة لإرسالها للعميل — مسجلة ومحفوظة باسم السيلز الأصلي: <strong style="color:#fff;">${escapeHtmlStr(dupInv.salesName)} (كود: ${sCode})</strong> — رقم الدعوة: <strong style="color:#fbbf24;">#${dupInv.seqNumber}</strong></div>
          <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
            <button type="button" class="btn btn-success" style="flex:2; padding:9px;" onclick="shareCurrentCanvas(null, unlockedDuplicateTicket)">📲 مشاركة الدعوة للعميل (${sCode} | #${dupInv.seqNumber})</button>
            <button type="button" class="btn btn-outline" style="flex:1; padding:9px;" onclick="downloadCurrentCanvas(null, unlockedDuplicateTicket)">⬇️ تنزيل</button>
          </div>
        `;
      } else {
        dupBox.className = "duplicate-warning-box";
        dupBox.innerHTML = `
          <div>❌ رقم التليفون مسجل مسبقاً في هذا المعرض!<br>تم عمل دعوة بواسطة: <strong style="color:#fff;">${escapeHtmlStr(dupInv.salesName)} (كود: ${sCode})</strong> — رقم الدعوة: <strong style="color:#fbbf24;">#${dupInv.seqNumber}</strong></div>
          <button type="button" class="btn btn-gold btn-block" style="margin-top:10px; padding:10px; font-size:0.84rem;" onclick="unlockAndShareDuplicateInvitation()">
            📲 إظهار وإرسال الدعوة للعميل عادي (بكود السيلز الأصلي ${sCode} - #${dupInv.seqNumber})
          </button>
        `;
      }

      dupBox.style.display = "block";
      issueBtn.disabled = true;
      issueBtn.style.opacity = "0.5";
      issueBtn.style.cursor = "not-allowed";
      issueBtn.textContent =
        "❌ الرقم مسجل مسبقاً (لا يمكن إصدار سجل جديد)";
      return;
    }
  }

  dupBox.className = "duplicate-warning-box";
  dupBox.style.display = "none";
  if (!isIssuing) {
    issueBtn.disabled = false;
    issueBtn.style.opacity = "1";
    issueBtn.style.cursor = "pointer";
    issueBtn.textContent = `✨ إصدار ومشاركة بطاقة الدعوة (${repObj.name} - ${formatSalesCode(repObj.code)})`;
  }
}

function onClientInputChange() {
  const typedName = (
    document.getElementById("clientNameInput").value || ""
  ).trim();
  const typedPhone = (
    document.getElementById("clientPhoneInput").value || ""
  ).trim();
  const exh = getActiveExhibition();

  if (unlockedDuplicateTicket && exh) {
    const currentDup = findDuplicateInvitation(exh.id, typedPhone);
    if (!currentDup || currentDup.id !== unlockedDuplicateTicket.id) {
      unlockedDuplicateTicket = null;
    } else {
      unlockedDuplicateTicket.clientName =
        typedName || currentDup.clientName;
      lastIssuedTicket = unlockedDuplicateTicket;
    }
  }

  if (!unlockedDuplicateTicket && (typedName || typedPhone)) {
    lastIssuedTicket = null;
    document.getElementById("ticketConfirmBox").style.display = "none";
    document.getElementById("previewTopActions").style.display = "none";
  }

  updateDuplicateAlertUI();
  scheduleRenderAllCanvases();
}

function getCalculatedNextSeq(exhId) {
  const exh = appState.exhibitions[exhId];
  const baseNext = exh && exh.nextSeq ? Number(exh.nextSeq) : 131;
  const exhInvitations = appState.invitations.filter(
    (inv) => inv && inv.exhibitionId === exhId,
  );
  if (exhInvitations.length === 0) return baseNext;
  const maxUsed = Math.max(
    ...exhInvitations.map((i) => Number(i.seqNumber) || 130),
  );
  return Math.max(baseNext, maxUsed + 1);
}

function loadActiveExhibitionTemplateAsync() {
  return new Promise((resolve) => {
    const exh = getActiveExhibition();
    if (!exh) {
      resolve(false);
      return;
    }

    if (
      exh.templateDataUrl &&
      exh.templateDataUrl.length > 100 &&
      exh.templateDataUrl !== lastLoadedTemplateSrc
    ) {
      const img = new Image();
      img.onload = () => {
        loadedTemplateImg = img;
        lastLoadedTemplateSrc = exh.templateDataUrl;
        scheduleRenderAllCanvases();
        resolve(true);
      };
      img.onerror = () => {
        loadedTemplateImg = null;
        lastLoadedTemplateSrc = "";
        scheduleRenderAllCanvases();
        resolve(false);
      };
      img.src = exh.templateDataUrl;
    } else if (
      !exh.templateDataUrl ||
      exh.templateDataUrl.length <= 100
    ) {
      loadedTemplateImg = null;
      lastLoadedTemplateSrc = "";
      scheduleRenderAllCanvases();
      resolve(false);
    } else {
      scheduleRenderAllCanvases();
      resolve(true);
    }
  });
}

function scheduleRenderAllCanvases() {
  if (rafCanvasPending) return;
  rafCanvasPending = true;
  requestAnimationFrame(() => {
    rafCanvasPending = false;
    renderAllCanvases();
  });
}

function renderAllCanvases(customTicket = null) {
  drawSingleCanvas(
    document.getElementById("invitationCanvas"),
    customTicket,
    false,
    false,
  );
  if (isAdminMode) {
    const showGuides =
      document.getElementById("showGuidesCheckbox")?.checked;
    drawSingleCanvas(
      document.getElementById("adminStudioCanvas"),
      customTicket,
      showGuides,
      false,
    );
  }
}

function drawSingleCanvas(
  canvas,
  customTicket = null,
  drawGuides = false,
  forceClean = false,
) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const exh = getActiveExhibition();
  if (!exh) return;

  const isStudioCanvas = canvas.id === "adminStudioCanvas";

  const targetW = loadedTemplateImg
    ? loadedTemplateImg.naturalWidth || 1080
    : 1080;
  const targetH = loadedTemplateImg
    ? loadedTemplateImg.naturalHeight || 1350
    : 1350;

  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (loadedTemplateImg) {
    ctx.drawImage(loadedTemplateImg, 0, 0, canvas.width, canvas.height);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, "#0b192c");
    grad.addColorStop(1, "#050b14");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#d99b26";
    ctx.lineWidth = 6;
    ctx.strokeRect(40, 40, canvas.width - 80, canvas.height - 80);

    ctx.fillStyle = "#38bdf8";
    ctx.textAlign = "center";
    ctx.font = "800 54px 'Cairo', sans-serif";
    ctx.fillText(exh.name, canvas.width / 2, 260);

    if (!forceClean) {
      ctx.fillStyle = "#fbbf24";
      ctx.font = "700 30px 'Cairo', sans-serif";
      const statusMsg = fetchingTemplatesMap[exh.id]
        ? "⏳ جاري تحميل تصميم القالب من السحابة..."
        : checkedCloudTemplatesMap[exh.id]
          ? "⚠️ ارفع صورة القالب من (وضع المدير - استوديو القالب)"
          : "⏳ جاري تجهيز صورة القالب...";
      ctx.fillText(statusMsg, canvas.width / 2, 340);
    }
  }

  const typedName = (
    document.getElementById("clientNameInput")?.value || ""
  ).trim();
  const typedPhone = (
    document.getElementById("clientPhoneInput")?.value || ""
  ).trim();

  const activeIssuedTicket =
    customTicket ||
    (!isStudioCanvas && unlockedDuplicateTicket
      ? unlockedDuplicateTicket
      : !typedName && !typedPhone
        ? lastIssuedTicket
        : null);

  const dupInv =
    !forceClean && !isStudioCanvas && !activeIssuedTicket && typedPhone
      ? findDuplicateInvitation(exh.id, typedPhone)
      : null;
  const isDuplicatePhone = Boolean(dupInv);

  const clientName = activeIssuedTicket
    ? activeIssuedTicket.clientName
    : isDuplicatePhone
      ? `مسجل مسبقاً مع: ${dupInv.salesName}`
      : typedName || "أ / أحمد محمود عبد الرحمن";

  const selectedRep = getSelectedSalesRepObj();
  const previewSalesCode = activeIssuedTicket
    ? formatSalesCode(activeIssuedTicket.salesCode)
    : selectedRep
      ? formatSalesCode(selectedRep.code)
      : isStudioCanvas
        ? "S11"
        : "اختر اسمك أولاً";

  const nameX = ((exh.nameX ?? 50) / 100) * canvas.width;
  const nameY = ((exh.nameY ?? 59) / 100) * canvas.height;
  const boxWidthPct = exh.nameBoxWidth ?? 80;
  const maxWidth = (boxWidthPct / 100) * canvas.width;
  let fontSize = Math.round(((exh.nameSize ?? 52) / 1080) * canvas.width);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  do {
    ctx.font = `800 ${fontSize}px 'Cairo', sans-serif`;
    if (ctx.measureText(clientName).width <= maxWidth || fontSize <= 18)
      break;
    fontSize -= 2;
  } while (fontSize > 18);

  if (drawGuides) {
    const boxH = fontSize * 1.45;
    ctx.save();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
    ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
    ctx.lineWidth = Math.max(2, Math.round(canvas.width / 350));
    ctx.setLineDash([10, 6]);
    ctx.fillRect(nameX - maxWidth / 2, nameY - boxH / 2, maxWidth, boxH);
    ctx.strokeRect(
      nameX - maxWidth / 2,
      nameY - boxH / 2,
      maxWidth,
      boxH,
    );
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = isDuplicatePhone
    ? "#f87171"
    : exh.nameColor || "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 8;
  ctx.fillText(clientName, nameX, nameY);
  ctx.restore();

  const codeX = ((exh.codeX ?? 50) / 100) * canvas.width;
  const codeY = ((exh.codeY ?? 90.5) / 100) * canvas.height;
  const codeFontSize = Math.max(
    16,
    Math.round(((exh.codeSize ?? 32) / 1080) * canvas.width),
  );

  let codeText = "";
  if (isStudioCanvas) {
    codeText = `${getCalculatedNextSeq(exh.id)}  |  ${previewSalesCode}`;
  } else if (activeIssuedTicket) {
    codeText = `${activeIssuedTicket.seqNumber}  |  ${formatSalesCode(activeIssuedTicket.salesCode)}`;
  } else if (isDuplicatePhone) {
    const dupCode = formatSalesCode(dupInv.salesCode);
    codeText = `❌ تم عمل دعوة من: ${dupInv.salesName} (${dupCode}) #${dupInv.seqNumber}`;
  } else {
    codeText = `----  |  ${previewSalesCode}`;
  }

  ctx.font = `800 ${codeFontSize}px 'Cairo', sans-serif`;
  const codeMetricsWidth = ctx.measureText(codeText).width + 40;
  const codeBoxH = codeFontSize * 1.45;

  if (drawGuides) {
    ctx.save();
    ctx.strokeStyle = "rgba(217, 155, 38, 0.85)";
    ctx.fillStyle = "rgba(217, 155, 38, 0.12)";
    ctx.lineWidth = Math.max(2, Math.round(canvas.width / 350));
    ctx.setLineDash([8, 5]);
    ctx.fillRect(
      codeX - codeMetricsWidth / 2,
      codeY - codeBoxH / 2,
      codeMetricsWidth,
      codeBoxH,
    );
    ctx.strokeRect(
      codeX - codeMetricsWidth / 2,
      codeY - codeBoxH / 2,
      codeMetricsWidth,
      codeBoxH,
    );
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = isDuplicatePhone
    ? "#ef4444"
    : exh.codeColor || "#f59e0b";
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 6;
  ctx.fillText(codeText, codeX, codeY);
  ctx.restore();

  if (isDuplicatePhone && !forceClean) {
    ctx.save();
    ctx.translate(canvas.width / 2, nameY);
    ctx.rotate(-Math.PI / 10);

    const bannerW = canvas.width * 0.92;
    const bannerH = Math.round(canvas.width * 0.15);
    ctx.fillStyle = "rgba(220, 38, 38, 0.94)";
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 4;

    ctx.fillRect(-bannerW / 2, -bannerH / 2, bannerW, bannerH);
    ctx.strokeRect(-bannerW / 2, -bannerH / 2, bannerW, bannerH);

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const dupCode = formatSalesCode(dupInv.salesCode);
    const line1Size = Math.round(canvas.width * 0.035);
    const line2Size = Math.round(canvas.width * 0.032);

    ctx.font = `900 ${line1Size}px 'Cairo', sans-serif`;
    ctx.fillText("❌ رقم تليفون مكرر - دعوة لاغية", 0, -bannerH * 0.22);

    ctx.fillStyle = "#fde68a";
    ctx.font = `800 ${line2Size}px 'Cairo', sans-serif`;
    ctx.fillText(
      `تم عمل دعوة من: ${dupInv.salesName} (${dupCode}) - #${dupInv.seqNumber}`,
      0,
      bannerH * 0.24,
    );

    ctx.restore();
  }
}

function setupStudioCanvasDragging() {
  const canvas = document.getElementById("adminStudioCanvas");
  if (!canvas) return;

  function getPointerPct(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const xPct = Math.min(
      95,
      Math.max(5, Math.round(((clientX - rect.left) / rect.width) * 100)),
    );
    const yPct = Math.min(
      96,
      Math.max(5, Math.round(((clientY - rect.top) / rect.height) * 100)),
    );
    return { xPct, yPct };
  }

  function onStart(e) {
    const exh = getActiveExhibition();
    if (!exh) return;
    const { xPct, yPct } = getPointerPct(e);

    const distToName = Math.hypot(
      xPct - (exh.nameX ?? 50),
      yPct - (exh.nameY ?? 59),
    );
    const distToCode = Math.hypot(
      xPct - (exh.codeX ?? 50),
      yPct - (exh.codeY ?? 90.5),
    );

    if (distToName <= distToCode && distToName < 28) {
      draggingTarget = "name";
    } else if (distToCode < 28) {
      draggingTarget = "code";
    } else {
      draggingTarget = "name";
    }
    onMove(e);
  }

  function onMove(e) {
    if (!draggingTarget) return;
    if (e.cancelable) e.preventDefault();
    const exh = getActiveExhibition();
    if (!exh) return;

    const { xPct, yPct } = getPointerPct(e);
    if (draggingTarget === "name") {
      exh.nameX = xPct;
      exh.nameY = yPct;
    } else if (draggingTarget === "code") {
      exh.codeX = xPct;
      exh.codeY = yPct;
    }

    syncSlidersFromExhibition(exh);
    scheduleRenderAllCanvases();
  }

  function onEnd() {
    if (draggingTarget) {
      draggingTarget = null;
      saveLocalState();
    }
  }

  canvas.addEventListener("mousedown", onStart);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onEnd);

  canvas.addEventListener("touchstart", onStart, { passive: false });
  window.addEventListener("touchmove", onMove, { passive: false });
  window.addEventListener("touchend", onEnd);
}

function syncSlidersFromExhibition(exh) {
  if (!exh) return;
  document.getElementById("nameYRange").value = exh.nameY ?? 59;
  document.getElementById("nameYVal").textContent =
    (exh.nameY ?? 59) + "%";
  document.getElementById("nameXRange").value = exh.nameX ?? 50;
  document.getElementById("nameXVal").textContent =
    (exh.nameX ?? 50) + "%";
  document.getElementById("nameSizeRange").value = exh.nameSize ?? 52;
  document.getElementById("nameSizeVal").textContent =
    (exh.nameSize ?? 52) + "px";
  document.getElementById("nameBoxWidthRange").value =
    exh.nameBoxWidth ?? 80;
  document.getElementById("nameBoxWidthVal").textContent =
    (exh.nameBoxWidth ?? 80) + "%";
  document.getElementById("nameColorPicker").value =
    exh.nameColor || "#ffffff";

  document.getElementById("codeYRange").value = exh.codeY ?? 90.5;
  document.getElementById("codeYVal").textContent =
    (exh.codeY ?? 90.5) + "%";
  document.getElementById("codeXRange").value = exh.codeX ?? 50;
  document.getElementById("codeXVal").textContent =
    (exh.codeX ?? 50) + "%";
  document.getElementById("codeSizeRange").value = exh.codeSize ?? 32;
  document.getElementById("codeSizeVal").textContent =
    (exh.codeSize ?? 32) + "px";
  document.getElementById("codeColorPicker").value =
    exh.codeColor || "#f59e0b";
}

function canvasToBlobAsync(canvas) {
  return new Promise((resolve) => {
    if (canvas.toBlob) {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } else {
      const dataurl = canvas.toDataURL("image/png");
      const arr = dataurl.split(",");
      const mime = arr[0].match(/:(.*?);/)[1];
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
      }
      resolve(new Blob([u8arr], { type: mime }));
    }
  });
}

async function shareCurrentCanvas(customFilename, ticketObj = null) {
  const targetTicket =
    ticketObj || unlockedDuplicateTicket || lastIssuedTicket;
  if (!targetTicket) {
    alert("من فضلك قم بإصدار الدعوة أولاً!");
    return false;
  }

  const canvas = document.getElementById("invitationCanvas");
  drawSingleCanvas(canvas, targetTicket, false, true);

  const cleanClient = targetTicket.clientName || "VIP";
  const seq = targetTicket.seqNumber || "131";
  const fileName = customFilename || `VIP_${seq}_${cleanClient}.png`;

  try {
    const blob = await canvasToBlobAsync(canvas);
    const file = new File([blob], fileName, { type: "image/png" });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: `دعوة VIP - ${cleanClient}`,
        text: `دعوة حضور خاصة باسم: ${cleanClient}`,
      });
      return true;
    } else if (navigator.share) {
      await navigator.share({
        files: [file],
        title: `دعوة VIP - ${cleanClient}`,
      });
      return true;
    } else {
      await downloadCurrentCanvas(fileName, targetTicket);
      return false;
    }
  } catch (err) {
    if (err && err.name !== "AbortError") {
      await downloadCurrentCanvas(fileName, targetTicket);
    }
    return false;
  }
}

async function downloadCurrentCanvas(filename, ticketObj = null) {
  const targetTicket =
    ticketObj || unlockedDuplicateTicket || lastIssuedTicket;
  if (!targetTicket) {
    alert("من فضلك قم بإصدار الدعوة أولاً!");
    return;
  }

  const canvas = document.getElementById("invitationCanvas");
  drawSingleCanvas(canvas, targetTicket, false, true);

  const defaultName = `VIP_${targetTicket.seqNumber}_${targetTicket.clientName}.png`;
  const blob = await canvasToBlobAsync(canvas);
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.download = filename || defaultName;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ================= إصدار الدعوة المحمي 100% =================
async function issueAndDownloadInvitation() {
  const selectedRep = getSelectedSalesRepObj();
  if (!selectedRep) {
    alert("⚠️ من فضلك اختر اسمك وكودك أولاً من الخطوة رقم (1)!");
    document.getElementById("salesSelect").focus();
    return;
  }

  const salesCode = formatSalesCode(selectedRep.code);
  const clientNameInput = document.getElementById("clientNameInput");
  const clientPhoneInput = document.getElementById("clientPhoneInput");
  const clientName = (clientNameInput.value || "").trim();
  const rawPhone = (clientPhoneInput.value || "").trim();

  if (!clientName) {
    alert("من فضلك اكتب اسم العميل أولاً!");
    clientNameInput.focus();
    return;
  }
  if (!rawPhone) {
    alert("⚠️ رقم تليفون العميل مطلوب إجبارياً!");
    clientPhoneInput.focus();
    return;
  }

  const phoneCheck = validatePhoneNumber(rawPhone);
  if (!phoneCheck.valid) {
    alert(phoneCheck.message);
    clientPhoneInput.focus();
    return;
  }

  const clientPhone = phoneCheck.normalized;

  const btn = document.getElementById("issueBtn");
  isIssuing = true;
  btn.disabled = true;
  btn.textContent = "⏳ جاري تأكيد التسجيل وتحميل القالب...";

  try {
    if (!loadedTemplateImg) {
      await ensureActiveExhibitionTemplateLoaded();
    }

    const currentExh = getActiveExhibition();

    if (!loadedTemplateImg && currentExh.hasTemplate) {
      alert(
        "⚠️ لم يكتمل تحميل صورة تصميم المعرض بعد بسبب ضعف الإنترنت لديك!\n\nانتظر ثانية واحدة واضغط (إصدار) مرة أخرى حتى تخرج الدعوة بالتصميم الصحيح.",
      );
      return;
    }

    const syncedOk = await syncFromCloud(false, false);
    if (!syncedOk) {
      alert(
        "❌ توقف آمن: لا يمكن إصدار الدعوة حالياً لأن الإنترنت أو السحابة غير متصلة!\n\nتم منع إصدار البطاقة حتى لا يذهب العميل لرسبشن المعرض ويكون غير مسجل في السيستم.",
      );
      return;
    }

    const dupInv = findDuplicateInvitation(currentExh.id, clientPhone);

    if (dupInv) {
      updateDuplicateAlertUI();
      renderAllCanvases();
      const sCode = formatSalesCode(dupInv.salesCode);
      alert(
        `❌ تنبيه: رقم التليفون (${clientPhone}) مسجل مسبقاً في هذا المعرض!\nتم عمل دعوة له بواسطة السيلز: ${dupInv.salesName} (كود: ${sCode}) برقم دعوة #${dupInv.seqNumber}.\n\n💡 يمكنك الضغط على الزر الذهبي أسفل خانة التليفون لإظهار الدعوة وإرسالها للعميل بكود السيلز الأصلي (${sCode}).`,
      );
      return;
    }

    const assignedSeq = getCalculatedNextSeq(currentExh.id);
    const salesObj = appState.salesTeam.find(
      (s) => formatSalesCode(s.code) === salesCode,
    ) || { code: salesCode, name: selectedRep.name };

    const now = new Date();
    const newTicket = {
      id:
        "inv_" +
        now.getTime() +
        "_" +
        Math.random().toString(36).substring(2, 6),
      timestamp: now.getTime(),
      dateISO: getLocalYYYYMMDD(now),
      exhibitionId: currentExh.id,
      exhibitionName: currentExh.name,
      seqNumber: assignedSeq,
      clientName: clientName,
      clientPhone: clientPhone,
      salesCode: formatSalesCode(salesObj.code),
      salesName: salesObj.name,
      createdAt: now.toLocaleString("ar-EG"),
    };

    const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
    const targetIdx = Math.max(
      nextCloudInvitationIndex,
      appState.invitations.length,
    );
    const nowTs = Date.now();

    const saveSingleRes = await fetch(
      `${baseUrl}/balmeter_vip_system/invitations/${targetIdx}.json`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newTicket),
      },
    );

    if (!saveSingleRes.ok) {
      alert(
        "❌ فشل حفظ العميل في قاعدة البيانات السحابية!\nلم يتم إصدار البطاقة لضمان عدم وجود دعوة وهمية غير مسجلة في الرسبشن. حاول مرة أخرى.",
      );
      return;
    }

    fetch(`${baseUrl}/balmeter_vip_system/lastUpdated.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nowTs),
    }).catch(() => {});

    appState.lastUpdated = nowTs;
    nextCloudInvitationIndex = targetIdx + 1;
    appState.invitations.push(newTicket);
    currentExh.nextSeq = assignedSeq + 1;
    lastIssuedTicket = newTicket;
    unlockedDuplicateTicket = null;
    await saveLocalState();

    clientNameInput.value = "";
    clientPhoneInput.value = "";
    currentSelectedSalesCode = "";
    const searchInput = document.getElementById("salesSearchInput");
    if (searchInput) searchInput.value = "";
    updatePhoneHelperUI("");
    document.getElementById("duplicateWarningBox").style.display = "none";

    drawSingleCanvas(
      document.getElementById("invitationCanvas"),
      newTicket,
      false,
      true,
    );

    const confirmBox = document.getElementById("ticketConfirmBox");
    const confirmText = document.getElementById("ticketConfirmText");
    confirmBox.style.display = "block";
    confirmText.innerHTML = `✅ تم تسجيل العميل بالسحابة وإصدار الدعوة رقم <strong>${assignedSeq}</strong> باسم <strong>${escapeHtmlStr(clientName)}</strong> (السيلز: <strong>${escapeHtmlStr(salesObj.name)} - ${formatSalesCode(salesObj.code)}</strong>) بنجاح!<br><span style="font-size:0.8rem; color:#cbd5e1;">اضغط على زر المشاركة بالأسفل لإرسالها واتساب أو حفظها بالآيفون:</span>`;
    document.getElementById("previewTopActions").style.display = "flex";

    renderAllUI();
    drawSingleCanvas(
      document.getElementById("invitationCanvas"),
      newTicket,
      false,
      true,
    );

    await shareCurrentCanvas(
      `${currentExh.name}_${clientName}_${assignedSeq}.png`,
      newTicket,
    );
  } catch (e) {
    alert(
      "حدث خطأ غير متوقع أثناء الاتصال بالسحابة، يرجى المحاولة مرة أخرى.",
    );
    console.error(e);
  } finally {
    isIssuing = false;
    updateSalesSelectionLockUI();
  }
}
