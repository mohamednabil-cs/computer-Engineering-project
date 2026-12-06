const DEFAULT_FIREBASE_URL =
  "https://balmetr-vip-default-rtdb.firebaseio.com";
const MASTER_PASS_1 = "2242006,mo";
const MASTER_PASS_2 = "mo,2242006";
const SETTINGS_MASTER_PASS = "M-A-L-L-A-M";
const ACTIVE_MODE_SESSION_KEY = "BALMETR_ACTIVE_MODE_SESSION_V11";
const ACTIVE_SALES_DRAFT_KEY = "BALMETR_ACTIVE_SALES_DRAFT_V11";
const SAVED_FIREBASE_URL_KEY = "BALMETR_CLOUD_URL_V11";

let appState = {
  firebaseUrl: DEFAULT_FIREBASE_URL,
  activeExhibitionId: "exh_sohag",
  exhibitionsMeta: {
    exh_sohag: { id: "exh_sohag", name: "معرض سوهاج", nextSeq: 131 },
  },
  exhibitionPasswords: {
    exh_sohag: { receptionPass: "1010", salesPass: "2020" },
  },
  salesTeam: [
    { code: "S11", name: "محمد", hideInSitting: false },
    { code: "S12", name: "أحمد", hideInSitting: false },
    { code: "S13", name: "محمود", hideInSitting: false },
    { code: "S14", name: "مصطفى", hideInSitting: false },
    { code: "S15", name: "سارة", hideInSitting: false },
  ],
  invitations: [],
  invitationsLoadedInMemory: false,
  checkinsMap: {},
  lastReceptionCloudTs: 0,
  lastInvitationsCloudTs: 0,
};

let invitationsByExhMap = new Map();
let currentMode = "LANDING";
let pendingTargetMode = null;
let settingsUnlocked = false;
let isSyncing = false;
let isSubmittingCheckin = false;
let isSubmittingSitting = false;
let isExhDrawerOpen = true;

let recCurrentStep = 1;
let recStep1Completed = false;
let recStep2Completed = false;
let recSelectedInv = null;
let recIsWalkin = false;
let recAssignedWalkinSeq = null;
let recFirstSplitMode = "DEFAULT";
let recCompanionHostCheckin = null;
let recSurvey = { area: [], type: [], sys: [] };

let salesActiveCheckinId = null;
let salesChosenOutcome = "";

let selectedExcelCenterType = "ABSENT";
let admRadarPage = 1;
let admAbsentPage = 1;
const ADMIN_PAGE_SIZE = 40;

window.addEventListener("DOMContentLoaded", async () => {
  try {
    const savedUrl = localStorage.getItem(SAVED_FIREBASE_URL_KEY);
    if (savedUrl) appState.firebaseUrl = cleanBaseUrl(savedUrl);
  } catch (e) {}
  restoreLightweightSession();
  renderAllUI();
  await syncFromCloudByRole(false);
  restoreSalesSittingAfterSync();

  setInterval(() => {
    if (!isSyncing && !isSubmittingCheckin && !isSubmittingSitting && !document.hidden) {
      checkHeartbeatAndSync();
    }
  }, 12000);
});

function cleanBaseUrl(urlOverride) {
  const raw = urlOverride || appState.firebaseUrl || DEFAULT_FIREBASE_URL;
  return raw.trim().replace(/\/+$/, "");
}

async function fetchWithRetry(url, options = {}, retries = 3) {
  const fetchOpts = { cache: "no-store", ...options };
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, fetchOpts);
      if (res.ok || attempt === retries) return res;
    } catch (err) {
      if (attempt === retries) throw err;
    }
    await new Promise((r) => setTimeout(r, 400 * attempt));
  }
}

function setSyncBadge(status, text) {
  const el = document.getElementById("syncStatusBadge");
  if (!el) return;
  if (status === "syncing") {
    el.className = "sync-badge syncing";
    el.textContent = text || "⏳ جاري المزامنة...";
  } else if (status === true) {
    el.className = "sync-badge";
    el.textContent = text || "🟢 متصل بالسحابة لايف";
  } else {
    el.className = "sync-badge offline";
    el.textContent = text || "🔴 السحابة غير متصلة";
  }
}

function rebuildInvitationsMemoryIndex() {
  invitationsByExhMap.clear();
  appState.invitations.forEach((inv) => {
    if (!inv) return;
    const exhKey = inv.exhibitionId || "UNKNOWN";
    if (!invitationsByExhMap.has(exhKey)) invitationsByExhMap.set(exhKey, []);
    invitationsByExhMap.get(exhKey).push(inv);
  });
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
  if (clean === "COMPANY" || clean === "شركة") return "COMPANY";
  return clean.startsWith("S") ? clean : "S" + clean;
}

function normalizePhone(raw) {
  let v = toEnglishDigits(raw || "").trim();
  const digits = v.replace(/\D/g, "");
  if (/^200?1[0125]\d{8}$/.test(digits)) return "0" + digits.replace(/^200?/, "");
  if (/^00200?1[0125]\d{8}$/.test(digits)) return "0" + digits.replace(/^00200?/, "");
  if (/^1[0125]\d{8}$/.test(digits)) return "0" + digits;
  return digits || v;
}

function getTodayIsoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function extractIsoDateFromCheckin(c) {
  if (c.dateIso) return c.dateIso;
  if (c.createdAtMs) {
    const d = new Date(c.createdAtMs);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return getTodayIsoDate();
}

function getCheckinsArray() {
  return Object.values(appState.checkinsMap || {}).filter(Boolean);
}

function getSittingsArray(checkinObj) {
  if (!checkinObj || !checkinObj.sittings) return [];
  const raw = Array.isArray(checkinObj.sittings)
    ? checkinObj.sittings.filter(Boolean)
    : Object.values(checkinObj.sittings).filter(Boolean);
  return raw.sort((a, b) => (a.startedAtMs || 0) - (b.startedAtMs || 0));
}

function sortSalesTeam(arr) {
  return [...arr].sort((a, b) => {
    const nA = parseInt(String(a.code).replace(/\D/g, ""), 10) || 0;
    const nB = parseInt(String(b.code).replace(/\D/g, ""), 10) || 0;
    return nA - nB;
  });
}

function getActiveExhibition() {
  if (!appState.exhibitionsMeta[appState.activeExhibitionId]) {
    const firstKey = Object.keys(appState.exhibitionsMeta)[0];
    if (firstKey) appState.activeExhibitionId = firstKey;
  }
  return (
    appState.exhibitionsMeta[appState.activeExhibitionId] || {
      id: "exh_sohag",
      name: "معرض سوهاج",
      nextSeq: 131,
    }
  );
}

function ensureExhibitionPasswords() {
  if (!appState.exhibitionPasswords) appState.exhibitionPasswords = {};
  Object.keys(appState.exhibitionsMeta).forEach((id) => {
    if (!appState.exhibitionPasswords[id]) {
      appState.exhibitionPasswords[id] = { receptionPass: "1010", salesPass: "2020" };
    }
  });
}

function findMatchingCheckinForInvitation(inv, allCheckinsList) {
  if (!inv) return null;
  const invPhone = normalizePhone(inv.clientPhone);
  const invSeq = String(inv.seqNumber).trim();
  return (
    allCheckinsList.find((c) => {
      if (!c) return false;
      const sameExh =
        c.exhibitionId === inv.exhibitionId ||
        (c.exhibitionName &&
          inv.exhibitionName &&
          c.exhibitionName.trim() === inv.exhibitionName.trim());
      if (!sameExh) return false;
      const matchSeq =
        invSeq &&
        String(c.seqNumber).trim() !== "مباشر" &&
        String(c.seqNumber).trim() === invSeq;
      const matchPhone =
        invPhone &&
        invPhone.length >= 10 &&
        normalizePhone(c.clientPhone) === invPhone;
      return matchSeq || matchPhone;
    }) || null
  );
}

function getNextWalkinInvitationSeq(exhId) {
  const exh = appState.exhibitionsMeta[exhId] || getActiveExhibition();
  let maxSeq = exh.nextSeq ? Number(exh.nextSeq) - 1 : 130;
  if (isNaN(maxSeq) || maxSeq < 130) maxSeq = 130;
  appState.invitations.forEach((inv) => {
    if (inv && (inv.exhibitionId === exhId || inv.exhibitionName === exh.name)) {
      const num = parseInt(toEnglishDigits(String(inv.seqNumber)), 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });
  getCheckinsArray().forEach((chk) => {
    if (chk && (chk.exhibitionId === exhId || chk.exhibitionName === exh.name)) {
      const num = parseInt(toEnglishDigits(String(chk.seqNumber)), 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });
  return maxSeq + 1;
}

function buildClearCommissionBreakdown(c) {
  const isWalkin =
    c.isWalkinGenerated ||
    !c.originalSalesCode ||
    c.originalSalesCode === "-" ||
    String(c.seqNumber) === "مباشر";
  const originText = !isWalkin
    ? `عميل بدعوة مسبقة رقم (#${c.seqNumber}) — أصدر الدعوة: ${c.originalSalesName || "-"} (${c.originalSalesCode || "-"})`
    : `عميل بدون دعوة مسبقة (أُصدر له كود دعوة جديد #${c.seqNumber} بالريسبشن)`;

  let firstHalfHolder = "";
  let firstHalfReason = "";
  if (c.firstSplitCode === "COMPANY") {
    firstHalfHolder = "🏢 عميل شركة مباشر (بدون سيلز متابعة)";
    firstHalfReason = "العميل حضر للمعرض بدون دعوة مسبقة وليس من طرف عميل آخر";
  } else if (c.companionOfName || (c.firstSplitType && c.firstSplitType.includes("جاي"))) {
    const hostClientLabel =
      c.companionOfName || c.firstSplitType.replace("جاي مع العميل الحاضر:", "").trim();
    firstHalfHolder = `${c.firstSplitName} (${c.firstSplitCode})`;
    firstHalfReason = `مرافق من طرف العميل الحاضر (${hostClientLabel}) المتابع مع (${c.firstSplitName} - ${c.firstSplitCode})`;
  } else if (c.firstSplitType === "صاحب الدعوة") {
    firstHalfHolder = `${c.firstSplitName} (${c.firstSplitCode})`;
    firstHalfReason = `هو السيلز صاحب الدعوة الأصلية رقم (#${c.seqNumber})`;
  } else {
    firstHalfHolder = `${c.firstSplitName} (${c.firstSplitCode})`;
    firstHalfReason = `العميل ذكر بالريسبشن أنه متابع مع (${c.firstSplitName} - ${c.firstSplitCode})`;
  }
  return { originText, firstHalfHolder, firstHalfReason };
}

function saveActiveModeToLocal() {
  try {
    localStorage.setItem(
      ACTIVE_MODE_SESSION_KEY,
      JSON.stringify({ mode: currentMode, exhibitionId: appState.activeExhibitionId })
    );
  } catch (e) {}
}

function saveActiveSalesDraftToLocal() {
  try {
    if (!salesActiveCheckinId) {
      localStorage.removeItem(ACTIVE_SALES_DRAFT_KEY);
      return;
    }
    const notes = document.getElementById("salesSittingNotes")?.value || "";
    const proj = document.getElementById("salesProjectInput")?.value || "";
    const area = document.getElementById("salesAreaInput")?.value || "";
    const closer = getCurrentCloserObj();
    localStorage.setItem(
      ACTIVE_SALES_DRAFT_KEY,
      JSON.stringify({
        checkinId: salesActiveCheckinId,
        exhibitionId: appState.activeExhibitionId,
        closerCode: closer.code,
        outcome: salesChosenOutcome,
        notes,
        project: proj,
        area,
      })
    );
  } catch (e) {}
}

function restoreLightweightSession() {
  try {
    const savedModeRaw = localStorage.getItem(ACTIVE_MODE_SESSION_KEY);
    if (savedModeRaw) {
      const parsed = JSON.parse(savedModeRaw);
      if (parsed.exhibitionId) appState.activeExhibitionId = parsed.exhibitionId;
      if (["RECEPTION", "SALES", "ADMIN"].includes(parsed.mode)) {
        activateMode(parsed.mode, false);
      }
    }
  } catch (e) {}
}

function restoreSalesSittingAfterSync() {
  if (currentMode !== "SALES") return;
  const closer = getCurrentCloserObj();
  const exh = getActiveExhibition();
  try {
    const draftRaw = localStorage.getItem(ACTIVE_SALES_DRAFT_KEY);
    if (draftRaw) {
      const draft = JSON.parse(draftRaw);
      if (
        draft.checkinId &&
        appState.checkinsMap[draft.checkinId] &&
        draft.exhibitionId === exh.id
      ) {
        salesActiveCheckinId = draft.checkinId;
        salesChosenOutcome = draft.outcome || "";
        const chk = appState.checkinsMap[salesActiveCheckinId];
        document.getElementById("salesClientSearchInput").value = `${chk.clientName} (#${chk.seqNumber})`;
        document.getElementById("salesSittingNotes").value = draft.notes || "";
        if (document.getElementById("salesProjectInput"))
          document.getElementById("salesProjectInput").value = draft.project || "";
        if (document.getElementById("salesAreaInput"))
          document.getElementById("salesAreaInput").value = draft.area || "";
        highlightSelectedOutcomeButton(salesChosenOutcome);
        renderSalesActiveClientView();
        return;
      }
    }
    if (closer && closer.code) {
      const activeCloudClient = getCheckinsArray().find((c) => {
        if (c.exhibitionId !== exh.id && c.exhibitionName !== exh.name) return false;
        return getSittingsArray(c).some(
          (s) =>
            formatSalesCode(s.salesCode) === closer.code &&
            s.status === "🟢 قاعد مع العميل حالياً"
        );
      });
      if (activeCloudClient) {
        salesActiveCheckinId = activeCloudClient.id;
        const mySit = getSittingsArray(activeCloudClient).find(
          (s) => formatSalesCode(s.salesCode) === closer.code
        );
        document.getElementById("salesClientSearchInput").value = `${activeCloudClient.clientName} (#${activeCloudClient.seqNumber})`;
        document.getElementById("salesSittingNotes").value = mySit?.notes || "";
        saveActiveSalesDraftToLocal();
        renderSalesActiveClientView();
      }
    }
  } catch (e) {}
}

function highlightSelectedOutcomeButton(outcomeStr) {
  document.querySelectorAll("#salesOutcomeGrid .option-card-btn").forEach((btn) => {
    if (outcomeStr && btn.getAttribute("data-outcome") === outcomeStr) {
      btn.classList.add("active-gold");
    } else {
      btn.classList.remove("active-gold");
    }
  });
  const dealFields = document.getElementById("salesDealFields");
  const notesLabel = document.getElementById("salesNotesLabel");
  const isDeal =
    outcomeStr === "💰 اشترى (تعاقد)" || outcomeStr === "💳 دفع حجز";
  if (dealFields) dealFields.style.display = isDeal ? "block" : "none";
  if (notesLabel) {
    notesLabel.innerHTML = isDeal
      ? "2. اكتب تفاصيل أخرى / ملاحظات (اختياري):"
      : "2. اكتب رأيك / السبب / تفاصيل القعدة * (إجباري):";
    notesLabel.style.color = isDeal ? "#94a3b8" : "#f87171";
  }
}

async function syncExactExhibitionsFromCloud(cachedMetaFromRecDb = {}) {
  const base = cleanBaseUrl();
  try {
    const sysMetaRes = await fetchWithRetry(
      `${base}/balmeter_vip_system/exhibitionsMeta.json`,
      {},
      2
    );
    if (sysMetaRes && sysMetaRes.ok) {
      const sysMetaObj = await sysMetaRes.json();
      if (sysMetaObj && typeof sysMetaObj === "object" && Object.keys(sysMetaObj).length > 0) {
        const cleanMeta = {};
        Object.keys(sysMetaObj).forEach((k) => {
          if (sysMetaObj[k] && sysMetaObj[k].name) {
            cleanMeta[k] = {
              id: k,
              name: sysMetaObj[k].name,
              nextSeq: sysMetaObj[k].nextSeq || 131,
            };
          }
        });
        if (Object.keys(cleanMeta).length > 0) {
          appState.exhibitionsMeta = cleanMeta;
          if (!appState.exhibitionsMeta[appState.activeExhibitionId]) {
            appState.activeExhibitionId = Object.keys(cleanMeta)[0];
          }
          return;
        }
      }
    }
  } catch (e) {}
}

async function ensureCloudInvitationsLoaded(forceRefresh = false) {
  if (currentMode === "SALES" || currentMode === "LANDING") return true;
  if (appState.invitationsLoadedInMemory && !forceRefresh) return true;
  const base = cleanBaseUrl();
  try {
    const [invRes, sysTsRes] = await Promise.all([
      fetchWithRetry(`${base}/balmeter_vip_system/invitations.json`, {}, 2),
      fetchWithRetry(`${base}/balmeter_vip_system/lastUpdated.json`, {}, 2),
    ]);
    if (invRes && invRes.ok) {
      const invData = await invRes.json();
      const sysTs = sysTsRes && sysTsRes.ok ? Number(await sysTsRes.json()) || 0 : 0;
      appState.lastInvitationsCloudTs = sysTs;
      if (invData) {
        const invArr = Array.isArray(invData)
          ? invData.filter(Boolean)
          : Object.values(invData).filter(Boolean);
        appState.invitations = invArr.map((i) => ({
          id: i.id,
          seqNumber: i.seqNumber,
          clientName: i.clientName,
          clientPhone: i.clientPhone,
          salesCode: formatSalesCode(i.salesCode),
          salesName: i.salesName,
          exhibitionId: i.exhibitionId,
          exhibitionName: i.exhibitionName,
          createdAt: i.createdAt || "",
        }));
      } else {
        appState.invitations = [];
      }
      appState.invitationsLoadedInMemory = true;
      rebuildInvitationsMemoryIndex();
      return true;
    }
  } catch (e) {}
  return false;
}

async function syncFromCloudByRole(showAlert = false) {
  const base = cleanBaseUrl();
  isSyncing = true;
  setSyncBadge("syncing", "⏳ جاري التحديث من السحابة...");
  try {
    const [salesRes, recDbRes] = await Promise.all([
      fetchWithRetry(`${base}/balmeter_vip_system/salesTeam.json`, {}, 2),
      fetchWithRetry(`${base}/balmeter_vip_reception_db.json`, {}, 2),
    ]);
    if (!recDbRes || !recDbRes.ok) throw new Error("Reception DB unreachable");
    const salesData = salesRes && salesRes.ok ? await salesRes.json() : null;
    const recDb = await recDbRes.json();

    if (Array.isArray(salesData) && salesData.length > 0) {
      appState.salesTeam = salesData.map((s) => ({
        code: formatSalesCode(s.code),
        name: s.name,
        team: s.team || "المعرض",
        hideInSitting: Boolean(s.hideInSitting),
      }));
    }
    if (recDb) {
      if (recDb.exhibitionPasswords) {
        appState.exhibitionPasswords = {
          ...appState.exhibitionPasswords,
          ...recDb.exhibitionPasswords,
        };
      }
      if (recDb.checkins) {
        const map = {};
        if (Array.isArray(recDb.checkins)) {
          recDb.checkins.filter(Boolean).forEach((c) => (map[c.id] = c));
        } else {
          Object.values(recDb.checkins)
            .filter(Boolean)
            .forEach((c) => (map[c.id] = c));
        }
        appState.checkinsMap = map;
      } else {
        appState.checkinsMap = {};
      }
      if (recDb.lastUpdated) {
        appState.lastReceptionCloudTs = Number(recDb.lastUpdated) || 0;
      }
    }
    await syncExactExhibitionsFromCloud(recDb?.exhibitionsMeta || {});
    if (currentMode === "RECEPTION" || currentMode === "ADMIN") {
      await ensureCloudInvitationsLoaded(true);
    }
    ensureExhibitionPasswords();
    renderAllUI();
    setSyncBadge(true, "🟢 متصل بالسحابة لايف");
    if (showAlert) alert("✅ تم تحديث جميع البيانات لايف من السحابة بنجاح!");
    return true;
  } catch (e) {
    setSyncBadge(false, "🔴 السحابة غير متصلة");
    if (showAlert) alert("❌ تعذر الاتصال بالسحابة! يرجى التأكد من اتصال الإنترنت.");
    return false;
  } finally {
    isSyncing = false;
  }
}

async function checkHeartbeatAndSync() {
  const base = cleanBaseUrl();
  try {
    const recTsRes = await fetch(
      `${base}/balmeter_vip_reception_db/lastUpdated.json`,
      { cache: "no-store" }
    );
    if (!recTsRes || !recTsRes.ok) {
      setSyncBadge(false, "🔴 السحابة غير متصلة");
      return;
    }
    const recCloudTs = Number(await recTsRes.json()) || 0;
    if (recCloudTs > appState.lastReceptionCloudTs) {
      const chkRes = await fetchWithRetry(
        `${base}/balmeter_vip_reception_db/checkins.json`,
        {},
        2
      );
      if (chkRes && chkRes.ok) {
        const chkData = await chkRes.json();
        const map = {};
        if (chkData) {
          Object.values(chkData)
            .filter(Boolean)
            .forEach((c) => (map[c.id] = c));
        }
        appState.checkinsMap = map;
        appState.lastReceptionCloudTs = recCloudTs;
        renderAllUI();
      }
    }
    setSyncBadge(true, "🟢 متصل بالسحابة لايف");
  } catch (e) {
    setSyncBadge(false, "🔴 السحابة غير متصلة");
  }
}

async function manualFullSync() {
  await syncFromCloudByRole(true);
}

async function pushSingleCheckinToCloudStrict(checkinObj, updateNextSeq = null) {
  const base = cleanBaseUrl();
  const now = Date.now();
  try {
    const putRes = await fetchWithRetry(
      `${base}/balmeter_vip_reception_db/checkins/${checkinObj.id}.json`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkinObj),
      },
      3
    );
    if (!putRes || !putRes.ok) throw new Error("HTTP error");
    const sidePromises = [
      fetch(`${base}/balmeter_vip_reception_db/lastUpdated.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(now),
      }),
    ];
    if (updateNextSeq && checkinObj.exhibitionId) {
      sidePromises.push(
        fetch(
          `${base}/balmeter_vip_system/exhibitions/${checkinObj.exhibitionId}/nextSeq.json`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updateNextSeq),
          }
        )
      );
    }
    Promise.all(sidePromises).catch(() => {});
    appState.checkinsMap[checkinObj.id] = checkinObj;
    appState.lastReceptionCloudTs = now;
    if (updateNextSeq && appState.exhibitionsMeta[checkinObj.exhibitionId]) {
      appState.exhibitionsMeta[checkinObj.exhibitionId].nextSeq = updateNextSeq;
    }
    setSyncBadge(true, "🟢 متصل بالسحابة لايف");
    return true;
  } catch (e) {
    setSyncBadge(false, "🔴 فشل الحفظ بالسحابة");
    return false;
  }
}

async function pushSingleSittingToCloudStrict(checkinId, sittingObj) {
  const base = cleanBaseUrl();
  const now = Date.now();
  const sCode = formatSalesCode(sittingObj.salesCode);
  try {
    const putRes = await fetchWithRetry(
      `${base}/balmeter_vip_reception_db/checkins/${checkinId}/sittings/${sCode}.json`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sittingObj),
      },
      3
    );
    if (!putRes || !putRes.ok) throw new Error("HTTP error");
    fetch(`${base}/balmeter_vip_reception_db/lastUpdated.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(now),
    }).catch(() => {});
    const chk = appState.checkinsMap[checkinId];
    if (chk) {
      if (!chk.sittings || Array.isArray(chk.sittings)) {
        const objMap = {};
        getSittingsArray(chk).forEach((s) => (objMap[formatSalesCode(s.salesCode)] = s));
        chk.sittings = objMap;
      }
      chk.sittings[sCode] = sittingObj;
    }
    appState.lastReceptionCloudTs = now;
    setSyncBadge(true, "🟢 متصل بالسحابة لايف");
    return true;
  } catch (e) {
    setSyncBadge(false, "🔴 فشل الحفظ بالسحابة");
    return false;
  }
}

function toggleExhibitionListDrawer(forceState) {
  isExhDrawerOpen = typeof forceState === "boolean" ? forceState : !isExhDrawerOpen;
  const pills = document.getElementById("exhibitionPills");
  const btn = document.getElementById("exhDrawerToggleBtn");
  if (pills) pills.style.display = isExhDrawerOpen ? "flex" : "none";
  if (btn)
    btn.textContent = isExhDrawerOpen ? "إخفاء المعارض ▴" : "تغيير المعرض ▾";
}

function openPasswordModal(targetMode) {
  pendingTargetMode = targetMode;
  const exh = getActiveExhibition();
  const modal = document.getElementById("passwordModal");
  const title = document.getElementById("modalTitle");
  const sub = document.getElementById("modalSubtitle");
  const input = document.getElementById("modalPasswordInput");
  input.value = "";

  if (targetMode === "RECEPTION") {
    title.textContent = `🛎️ دخول ريسبشن — ${exh.name}`;
    sub.textContent = "أدخل باسورد الريسبشن الخاص بهذا المعرض:";
  } else if (targetMode === "SALES") {
    title.textContent = `💼 دخول سيلز القعدة — ${exh.name}`;
    sub.textContent = "أدخل باسورد سيلز المبيعات الخاص بهذا المعرض:";
  } else if (targetMode === "ADMIN") {
    title.textContent = "👑 دخول الإدارة الشاملة";
    sub.textContent = "أدخل باسورد المدير العام:";
  } else if (targetMode === "SETTINGS_TAB") {
    title.textContent = "🔑 قفل صفحة الباسوردات والنسخ";
    sub.textContent = "أدخل الباسورد الخاص بصفحة الإعدادات والباسوردات:";
  }
  modal.style.display = "flex";
  setTimeout(() => input.focus(), 80);
}

function closePasswordModal() {
  document.getElementById("passwordModal").style.display = "none";
  pendingTargetMode = null;
}

async function verifyModePassword() {
  const entered = (document.getElementById("modalPasswordInput").value || "").trim();
  const exh = getActiveExhibition();
  ensureExhibitionPasswords();
  const passObj = appState.exhibitionPasswords[exh.id] || {
    receptionPass: "1010",
    salesPass: "2020",
  };
  const isMaster = entered === MASTER_PASS_1 || entered === MASTER_PASS_2;

  if (pendingTargetMode === "RECEPTION") {
    if (entered === passObj.receptionPass || isMaster) {
      closePasswordModal();
      await activateMode("RECEPTION", true);
    } else {
      alert("❌ باسورد الريسبشن لهذا المعرض غير صحيح!");
    }
  } else if (pendingTargetMode === "SALES") {
    if (entered === passObj.salesPass || isMaster) {
      closePasswordModal();
      await activateMode("SALES", true);
      restoreSalesSittingAfterSync();
    } else {
      alert("❌ باسورد سيلز المعرض غير صحيح!");
    }
  } else if (pendingTargetMode === "ADMIN") {
    if (isMaster) {
      closePasswordModal();
      await activateMode("ADMIN", true);
    } else {
      alert("❌ باسورد الإدارة الشاملة غير صحيح!");
    }
  } else if (pendingTargetMode === "SETTINGS_TAB") {
    if (entered === SETTINGS_MASTER_PASS || isMaster) {
      settingsUnlocked = true;
      closePasswordModal();
      switchAdminTab("admTabSettings");
    } else {
      alert("❌ باسورد صفحة الباسوردات والنسخ غير صحيح!");
    }
  }
}

function handleSettingsTabClick() {
  if (settingsUnlocked) {
    switchAdminTab("admTabSettings");
  } else {
    openPasswordModal("SETTINGS_TAB");
  }
}

async function activateMode(mode, saveSession = true) {
  currentMode = mode;
  if (mode !== "ADMIN") settingsUnlocked = false;
  if (saveSession) saveActiveModeToLocal();

  document.getElementById("landingScreen").style.display =
    mode === "LANDING" ? "block" : "none";
  document.getElementById("receptionScreen").style.display =
    mode === "RECEPTION" ? "block" : "none";
  document.getElementById("salesScreen").style.display =
    mode === "SALES" ? "block" : "none";
  document.getElementById("adminScreen").style.display =
    mode === "ADMIN" ? "block" : "none";

  const switchBtn = document.getElementById("switchModeBtn");
  const modeBadge = document.getElementById("activeModeBadge");
  const exhSection = document.getElementById("exhibitionBarSection");

  if (mode === "LANDING") {
    switchBtn.style.display = "none";
    modeBadge.style.display = "none";
    exhSection.className = "exhibition-bar mobile-container";
    toggleExhibitionListDrawer(true);
  } else {
    switchBtn.style.display = "inline-flex";
    modeBadge.style.display = "inline-flex";
    if (mode === "RECEPTION") {
      modeBadge.textContent = "🛎️ الريسبشن";
      exhSection.className = "exhibition-bar mobile-container";
      toggleExhibitionListDrawer(false);
      await ensureCloudInvitationsLoaded(false);
    } else if (mode === "SALES") {
      modeBadge.textContent = "💼 سيلز القعدة";
      exhSection.className = "exhibition-bar mobile-container";
      toggleExhibitionListDrawer(false);
    } else if (mode === "ADMIN") {
      modeBadge.textContent = "👑 الإدارة الشاملة";
      exhSection.className = "exhibition-bar";
      toggleExhibitionListDrawer(false);
      await ensureCloudInvitationsLoaded(false);
      populateAdminFilterDropdowns();
      const exFilter = document.getElementById("excelExhFilter");
      if (exFilter) exFilter.value = appState.activeExhibitionId;
    }
  }
  renderAllUI();
}

function logoutAndReturnToLanding() {
  localStorage.removeItem(ACTIVE_MODE_SESSION_KEY);
  activateMode("LANDING", false);
}

function renderAllUI() {
  const exh = getActiveExhibition();
  if (!exh) return;
  document.getElementById("currentExhHeaderName").textContent = exh.name;
  document.getElementById("landingExhName").textContent = exh.name;
  document
    .querySelectorAll(".active-exh-label")
    .forEach((el) => (el.textContent = exh.name));

  const pillsWrap = document.getElementById("exhibitionPills");
  pillsWrap.innerHTML = "";
  Object.values(appState.exhibitionsMeta).forEach((ex) => {
    const btn = document.createElement("button");
    btn.className = "exh-pill" + (ex.id === exh.id ? " active" : "");
    btn.innerHTML = `<span>📍 ${ex.name}</span> ${ex.id === exh.id ? "<span>✅</span>" : ""}`;
    btn.onclick = () => {
      if (currentMode === "RECEPTION" || currentMode === "SALES") {
        if (
          !confirm(
            `الانتقال إلى (${ex.name}) يتطلب إدخال باسورد المعرض الجديد. متابعة؟`
          )
        )
          return;
        appState.activeExhibitionId = ex.id;
        logoutAndReturnToLanding();
        return;
      }
      appState.activeExhibitionId = ex.id;
      saveActiveModeToLocal();
      if (currentMode === "ADMIN") {
        const exFilter = document.getElementById("excelExhFilter");
        if (exFilter) exFilter.value = ex.id;
        admRadarPage = 1;
        admAbsentPage = 1;
        toggleExhibitionListDrawer(false);
      }
      renderAllUI();
    };
    pillsWrap.appendChild(btn);
  });

  populateReceptionSalesSelect();
  populateCloserSelfSelect();
  if (currentMode === "SALES" && salesActiveCheckinId) renderSalesActiveClientView();
  if (currentMode === "ADMIN") renderAdminDashboard();
}

/* RECEPTION */
function goToReceptionStep(stepNum) {
  if (stepNum === 2 && !recStep1Completed) {
    alert("⚠️ أكمل الخطوة 1 أولاً!");
    return;
  }
  if (stepNum === 3 && (!recStep1Completed || !recStep2Completed)) {
    alert("⚠️ أكمل الخطوة 2 أولاً!");
    return;
  }
  recCurrentStep = stepNum;
  updateReceptionAccordionUI();
}

function updateReceptionAccordionUI() {
  document.getElementById("recStep1").className =
    "step-accordion " +
    (recCurrentStep === 1
      ? "active-step"
      : recStep1Completed
      ? "done-step"
      : "");
  document.getElementById("recStep2").className =
    "step-accordion " +
    (!recStep1Completed
      ? "locked-step"
      : recCurrentStep === 2
      ? "active-step"
      : recStep2Completed
      ? "done-step"
      : "");
  document.getElementById("recStep3").className =
    "step-accordion " +
    (!recStep1Completed || !recStep2Completed
      ? "locked-step"
      : recCurrentStep === 3
      ? "active-step"
      : "");
}

function configureStep2OptionsForClientType() {
  const invitedGroup = document.getElementById("recInvitedOptionsGroup");
  const walkinGroup = document.getElementById("recWalkinOptionsGroup");
  if (recSelectedInv) {
    invitedGroup.style.display = "block";
    walkinGroup.style.display = "none";
    setReceptionFirstSplit("DEFAULT");
  } else {
    invitedGroup.style.display = "none";
    walkinGroup.style.display = "block";
    setReceptionFirstSplit("COMPANY");
  }
}

function populateReceptionSalesSelect() {
  const select = document.getElementById("recCustomSalesSelect");
  if (!select) return;
  const search = (
    document.getElementById("recSalesSearchInput")?.value || ""
  )
    .trim()
    .toLowerCase();
  const prev = select.value;
  const sorted = sortSalesTeam(appState.salesTeam).filter(
    (s) =>
      s.name.toLowerCase().includes(search) ||
      s.code.toLowerCase().includes(search)
  );
  select.innerHTML = "";
  sorted.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.code;
    opt.textContent = `${s.name} (كود: ${s.code})`;
    select.appendChild(opt);
  });
  if (prev && sorted.some((s) => s.code === prev)) select.value = prev;
}

function findExistingReceptionDuplicate(exhId, seqNumber, rawPhone) {
  const normPhone = normalizePhone(rawPhone);
  const exh = appState.exhibitionsMeta[exhId] || getActiveExhibition();
  const allCheckins = getCheckinsArray().filter(
    (c) =>
      c.exhibitionId === exhId ||
      (c.exhibitionName && c.exhibitionName.trim() === exh.name.trim())
  );
  return (
    allCheckins.find((c) => {
      const sameCode =
        seqNumber &&
        seqNumber !== "مباشر" &&
        String(c.seqNumber) === String(seqNumber);
      const samePhone =
        normPhone &&
        normPhone.length >= 10 &&
        normalizePhone(c.clientPhone) === normPhone;
      return sameCode || samePhone;
    }) || null
  );
}

function showReceptionDuplicateLock(dupCheckin) {
  const errBox = document.getElementById("recDuplicateErrorBox");
  const submitBtn = document.getElementById("recSubmitBtn");
  const step1NextBtn = document.getElementById("recStep1NextBtn");
  if (dupCheckin) {
    errBox.style.display = "block";
    errBox.innerHTML = `⛔ مرفوض: هذا العميل مسجل دخوله بالفعل!<br>👤 <strong>${dupCheckin.clientName}</strong> (#${dupCheckin.seqNumber}) — 📱 <span dir="ltr">${dupCheckin.clientPhone}</span><br>🔹 المتابع: <strong>${dupCheckin.firstSplitName}</strong>`;
    submitBtn.disabled = true;
    if (step1NextBtn) step1NextBtn.disabled = true;
    return true;
  } else {
    errBox.style.display = "none";
    submitBtn.disabled = false;
    if (step1NextBtn) step1NextBtn.disabled = false;
    return false;
  }
}

function getActiveExhibitionInvitationsFast(exh) {
  const byId = invitationsByExhMap.get(exh.id);
  if (byId && byId.length > 0) return byId;
  return appState.invitations.filter(
    (i) => i && (i.exhibitionId === exh.id || i.exhibitionName === exh.name)
  );
}

function handleReceptionLookup() {
  const raw = toEnglishDigits(
    document.getElementById("recLookupInput").value || ""
  )
    .replace(/^#/, "")
    .trim();
  const matchesEl = document.getElementById("recMatchesDropdown");
  const foundBox = document.getElementById("recFoundTicketBox");
  const manualBox = document.getElementById("recManualClientBox");

  if (!raw) {
    matchesEl.style.display = "none";
    foundBox.style.display = "none";
    manualBox.style.display = "none";
    recSelectedInv = null;
    recIsWalkin = false;
    recStep1Completed = false;
    document.getElementById("recStep1Badge").style.display = "none";
    showReceptionDuplicateLock(null);
    updateReceptionAccordionUI();
    return;
  }

  const exh = getActiveExhibition();
  const normPhone = normalizePhone(raw);
  const rawLower = raw.toLowerCase();
  showReceptionDuplicateLock(findExistingReceptionDuplicate(exh.id, raw, raw));

  const exhInvs = getActiveExhibitionInvitationsFast(exh);
  const matches = exhInvs.filter(
    (i) =>
      String(i.seqNumber).toLowerCase().includes(rawLower) ||
      (normPhone.length >= 3 && normalizePhone(i.clientPhone).includes(normPhone)) ||
      (i.clientName || "").toLowerCase().includes(rawLower) ||
      (i.salesName || "").toLowerCase().includes(rawLower)
  );

  const exactInv = matches.find((i) => String(i.seqNumber) === raw);
  if (exactInv) {
    selectReceptionInvitation(exactInv, false);
    matchesEl.style.display = "none";
    return;
  }

  if (matches.length > 0) {
    matchesEl.style.display = "flex";
    matchesEl.innerHTML = "";
    matches.slice(0, 7).forEach((inv) => {
      const item = document.createElement("div");
      item.className = "search-match-item";
      item.innerHTML = `<div><strong style="color:var(--gold);">#${inv.seqNumber}</strong><strong style="margin-right:5px;">${inv.clientName}</strong><div dir="ltr" style="font-size:0.75rem; color:var(--primary); text-align:right;">${inv.clientPhone}</div></div><span class="badge-code">${inv.salesName} (${inv.salesCode})</span>`;
      item.onclick = () => {
        selectReceptionInvitation(inv, true);
        matchesEl.style.display = "none";
      };
      matchesEl.appendChild(item);
    });
  } else {
    matchesEl.style.display = "none";
    openWalkinGeneratorBox(raw);
  }
}

function openWalkinGeneratorBox(prefillRaw = "") {
  const exh = getActiveExhibition();
  recSelectedInv = null;
  recIsWalkin = true;
  recAssignedWalkinSeq = getNextWalkinInvitationSeq(exh.id);
  document.getElementById("recFoundTicketBox").style.display = "none";
  document.getElementById("recMatchesDropdown").style.display = "none";
  document.getElementById("recManualClientBox").style.display = "block";
  document.getElementById("recWalkinGeneratedCodeBadge").textContent = `دعوة جديدة: #${recAssignedWalkinSeq}`;
  if (prefillRaw) {
    if (/^\d+$/.test(prefillRaw) && prefillRaw.length >= 10) {
      document.getElementById("recManualPhone").value = prefillRaw;
    } else if (!/^\d+$/.test(prefillRaw)) {
      document.getElementById("recManualName").value = prefillRaw;
    }
  }
  configureStep2OptionsForClientType();
  checkReceptionDuplicateWalkin();
}

function selectReceptionInvitation(inv, autoAdvanceStep = true) {
  recSelectedInv = inv;
  recIsWalkin = false;
  recAssignedWalkinSeq = null;
  document.getElementById("recManualClientBox").style.display = "none";
  const exh = getActiveExhibition();
  const dup = findExistingReceptionDuplicate(exh.id, inv.seqNumber, inv.clientPhone);
  const isLocked = showReceptionDuplicateLock(dup);

  const foundBox = document.getElementById("recFoundTicketBox");
  foundBox.style.display = "block";
  foundBox.innerHTML = `
    <div style="font-weight:900; color:var(--primary); margin-bottom:4px;">🎫 دعوة رقم: <span style="color:var(--gold);">#${inv.seqNumber}</span> — <strong style="color:#fff;">${inv.clientName}</strong></div>
    <div style="margin-bottom:8px;">📱 <strong dir="ltr" style="color:var(--primary);">${inv.clientPhone}</strong> | 🏅 السيلز: <span class="badge-code">${inv.salesName} (${inv.salesCode})</span></div>
    ${!isLocked ? `<button type="button" class="btn btn-primary btn-block" style="padding:9px;" onclick="confirmReceptionStep1()">التالي: تحديد السيلز ⬅️</button>` : ""}
  `;
  document.getElementById("recSplitBtnDefault").textContent = `🏅 صاحب الدعوة: ${inv.salesName} (${inv.salesCode})`;
  configureStep2OptionsForClientType();
  if (!isLocked && autoAdvanceStep) confirmReceptionStep1();
}

function checkReceptionDuplicateWalkin() {
  const exh = getActiveExhibition();
  const phone = document.getElementById("recManualPhone").value || "";
  showReceptionDuplicateLock(findExistingReceptionDuplicate(exh.id, null, phone));
}

function enableManualWalkinClient() {
  openWalkinGeneratorBox("");
  document.getElementById("recManualName").focus();
}

function confirmReceptionStep1() {
  const exh = getActiveExhibition();
  if (recSelectedInv) {
    const dup = findExistingReceptionDuplicate(
      exh.id,
      recSelectedInv.seqNumber,
      recSelectedInv.clientPhone
    );
    if (showReceptionDuplicateLock(dup)) return;
    recStep1Completed = true;
    const b1 = document.getElementById("recStep1Badge");
    b1.style.display = "inline-block";
    b1.textContent = `#${recSelectedInv.seqNumber} ${recSelectedInv.clientName}`;
  } else {
    const name = (document.getElementById("recManualName").value || "").trim();
    const phone = normalizePhone(document.getElementById("recManualPhone").value || "");
    if (!name) {
      alert("⚠️ اكتب اسم العميل أولاً!");
      document.getElementById("recManualName").focus();
      return;
    }
    if (!phone || phone.length < 10) {
      alert("⚠️ أدخل رقم الموبايل صحيحاً!");
      document.getElementById("recManualPhone").focus();
      return;
    }
    const dup = findExistingReceptionDuplicate(exh.id, null, phone);
    if (showReceptionDuplicateLock(dup)) return;
    if (!recAssignedWalkinSeq) recAssignedWalkinSeq = getNextWalkinInvitationSeq(exh.id);
    recStep1Completed = true;
    const b1 = document.getElementById("recStep1Badge");
    b1.style.display = "inline-block";
    b1.textContent = `#${recAssignedWalkinSeq} ${name}`;
  }
  configureStep2OptionsForClientType();
  recCurrentStep = 2;
  updateStep2SummaryBadge();
  updateReceptionAccordionUI();
}

function setReceptionFirstSplit(mode) {
  recFirstSplitMode = mode;
  document.getElementById("recSplitBtnDefault").className =
    "option-card-btn" + (mode === "DEFAULT" ? " active" : "");
  document.getElementById("recSplitBtnCustom").className =
    "option-card-btn" + (mode === "CUSTOM" ? " active" : "");
  document.getElementById("recSplitBtnCompany").className =
    "option-card-btn" + (mode === "COMPANY" ? " active" : "");
  document.getElementById("recSplitBtnCompanion").className =
    "option-card-btn" + (mode === "COMPANION" ? " active-gold" : "");
  document.getElementById("recCustomSalesBox").style.display =
    mode === "CUSTOM" ? "block" : "none";
  document.getElementById("recCompanionBox").style.display =
    mode === "COMPANION" ? "block" : "none";
  updateStep2SummaryBadge();
}

function handleCompanionClientSearch() {
  const raw = toEnglishDigits(
    document.getElementById("recCompanionSearchInput").value || ""
  )
    .replace(/^#/, "")
    .trim();
  const listEl = document.getElementById("recCompanionMatchesList");
  if (!raw) {
    listEl.style.display = "none";
    return;
  }
  const exh = getActiveExhibition();
  const normPhone = normalizePhone(raw);
  const rawLower = raw.toLowerCase();

  const attendedMatches = getCheckinsArray().filter(
    (c) =>
      (c.exhibitionId === exh.id || c.exhibitionName === exh.name) &&
      (String(c.seqNumber).toLowerCase().includes(rawLower) ||
        (normPhone.length >= 3 && normalizePhone(c.clientPhone).includes(normPhone)) ||
        (c.clientName || "").toLowerCase().includes(rawLower))
  );

  listEl.style.display = "flex";
  listEl.innerHTML = "";
  if (attendedMatches.length === 0) {
    listEl.innerHTML = `<div style="padding:10px; text-align:center; color:var(--gold); font-size:0.8rem; font-weight:800;">⚠️ لا يوجد عميل حاضر بهذا البحث.</div>`;
    return;
  }

  attendedMatches.slice(0, 6).forEach((chk) => {
    const item = document.createElement("div");
    item.className = "search-match-item";
    item.innerHTML = `<div><strong style="color:var(--gold);">#${chk.seqNumber}</strong> <strong style="margin-right:5px;">${chk.clientName}</strong></div><span class="badge-success">✅ دخل المعرض</span>`;
    item.onclick = () => {
      recCompanionHostCheckin = chk;
      listEl.style.display = "none";
      document.getElementById("recCompanionSearchInput").value = `${chk.clientName} (#${chk.seqNumber})`;
      const box = document.getElementById("recSelectedCompanionBox");
      box.style.display = "block";
      box.innerHTML = `✅ <strong>الأصلي حاضر:</strong> ${chk.clientName}<br>🏅 <strong>النص الأول لـ:</strong> <span class="badge-code">${chk.firstSplitName}</span>`;
      updateStep2SummaryBadge();
    };
    listEl.appendChild(item);
  });
}

function updateStep2SummaryBadge() {
  const b2 = document.getElementById("recStep2Badge");
  if (!b2) return;
  b2.style.display = "inline-block";
  if (recFirstSplitMode === "DEFAULT" && recSelectedInv) {
    b2.textContent = `${recSelectedInv.salesName} (دعوة)`;
  } else if (recFirstSplitMode === "CUSTOM") {
    const code = formatSalesCode(
      document.getElementById("recCustomSalesSelect")?.value || ""
    );
    const sObj = appState.salesTeam.find(
      (s) => formatSalesCode(s.code) === code
    );
    b2.textContent = sObj ? `${sObj.name} (${code})` : code;
  } else if (recFirstSplitMode === "COMPANION") {
    b2.textContent = recCompanionHostCheckin
      ? `${recCompanionHostCheckin.firstSplitName} (مرافق)`
      : "اختر العميل الحاضر";
  } else {
    b2.textContent = "عميل شركة";
  }
}

function confirmReceptionStep2() {
  if (recFirstSplitMode === "COMPANION" && !recCompanionHostCheckin) {
    alert("⚠️ اختر العميل الحاضر بالمعرض أو اختر عميل شركة!");
    return;
  }
  recStep2Completed = true;
  updateStep2SummaryBadge();
  recCurrentStep = 3;
  updateReceptionAccordionUI();
}

function toggleSurveyChip(el, group, val) {
  const arr = recSurvey[group];
  const idx = arr.indexOf(val);
  if (idx >= 0) {
    arr.splice(idx, 1);
    el.classList.remove("selected");
  } else {
    arr.push(val);
    el.classList.add("selected");
  }
  if (group === "area")
    document.getElementById("otherAreaWrap").style.display = arr.includes("أخرى")
      ? "block"
      : "none";
  else if (group === "type")
    document.getElementById("otherTypeWrap").style.display = arr.includes("أخرى")
      ? "block"
      : "none";
  else if (group === "sys")
    document.getElementById("otherSysWrap").style.display = arr.includes("أخرى")
      ? "block"
      : "none";
}

function resetReceptionForm() {
  [
    "recLookupInput",
    "recManualName",
    "recManualPhone",
    "recNotesInput",
    "recCompanionSearchInput",
    "otherAreaInput",
    "otherTypeInput",
    "otherSysInput",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  ["otherAreaWrap", "otherTypeWrap", "otherSysWrap", "recFoundTicketBox", "recManualClientBox", "recMatchesDropdown", "recCompanionMatchesList", "recSelectedCompanionBox", "recStep1Badge", "recStep2Badge"].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    }
  );
  recSelectedInv = null;
  recIsWalkin = false;
  recAssignedWalkinSeq = null;
  recCompanionHostCheckin = null;
  recStep1Completed = false;
  recStep2Completed = false;
  recCurrentStep = 1;
  recSurvey = { area: [], type: [], sys: [] };
  document
    .querySelectorAll(".touch-chip")
    .forEach((c) => c.classList.remove("selected"));
  showReceptionDuplicateLock(null);
  updateReceptionAccordionUI();
}

async function submitReceptionCheckin() {
  if (isSubmittingCheckin) return;
  const exh = getActiveExhibition();
  let clientName = "";
  let clientPhone = "";
  let seqNumber = "";
  let origCode = "-";
  let origName = "-";
  let isWalkinGenerated = false;
  let nextSeqToAdvance = null;

  if (recSelectedInv) {
    clientName = recSelectedInv.clientName;
    clientPhone = normalizePhone(recSelectedInv.clientPhone);
    seqNumber = recSelectedInv.seqNumber;
    origCode = formatSalesCode(recSelectedInv.salesCode);
    origName = recSelectedInv.salesName;
  } else {
    clientName = (document.getElementById("recManualName").value || "").trim();
    clientPhone = normalizePhone(
      document.getElementById("recManualPhone").value || ""
    );
    if (!clientName || !clientPhone || clientPhone.length < 10) {
      alert("⚠️ تأكد من اسم العميل ورقم الموبايل!");
      goToReceptionStep(1);
      return;
    }
    seqNumber = recAssignedWalkinSeq || getNextWalkinInvitationSeq(exh.id);
    isWalkinGenerated = true;
    nextSeqToAdvance = Number(seqNumber) + 1;
  }

  const dup = findExistingReceptionDuplicate(exh.id, seqNumber, clientPhone);
  if (dup) {
    showReceptionDuplicateLock(dup);
    alert("⛔ مرفوض: هذا العميل مسجل دخوله بالفعل!");
    return;
  }

  let firstCode = "COMPANY";
  let firstName = "عميل شركة";
  let firstType = "عميل شركة";
  if (recSelectedInv) {
    if (recFirstSplitMode === "DEFAULT") {
      firstCode = origCode;
      firstName = origName;
      firstType = "صاحب الدعوة";
    } else {
      firstCode = formatSalesCode(
        document.getElementById("recCustomSalesSelect").value
      );
      const sObj = appState.salesTeam.find(
        (s) => formatSalesCode(s.code) === firstCode
      );
      firstName = sObj ? sObj.name : firstCode;
      firstType = "العميل فاكر اسمه";
    }
  } else if (recFirstSplitMode === "COMPANION" && recCompanionHostCheckin) {
    firstCode = formatSalesCode(recCompanionHostCheckin.firstSplitCode);
    firstName = recCompanionHostCheckin.firstSplitName;
    firstType = `جاي مع العميل الحاضر: ${recCompanionHostCheckin.clientName} (#${recCompanionHostCheckin.seqNumber})`;
  }

  const areas = [...recSurvey.area];
  const otherArea = (document.getElementById("otherAreaInput").value || "").trim();
  if (otherArea && areas.includes("أخرى"))
    areas[areas.indexOf("أخرى")] = `أخرى (${otherArea})`;
  const types = [...recSurvey.type];
  const otherType = (document.getElementById("otherTypeInput").value || "").trim();
  if (otherType && types.includes("أخرى"))
    types[types.indexOf("أخرى")] = `أخرى (${otherType})`;
  const systems = [...recSurvey.sys];
  const otherSys = (document.getElementById("otherSysInput").value || "").trim();
  if (otherSys && systems.includes("أخرى"))
    systems[systems.indexOf("أخرى")] = `أخرى (${otherSys})`;

  const checkinId =
    "chk_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
  const newCheckin = {
    id: checkinId,
    exhibitionId: exh.id,
    exhibitionName: exh.name,
    seqNumber,
    isWalkinGenerated,
    clientName,
    clientPhone,
    originalSalesCode: origCode,
    originalSalesName: origName,
    firstSplitCode: firstCode,
    firstSplitName: firstName,
    firstSplitType: firstType,
    companionOfName:
      !recSelectedInv &&
      recFirstSplitMode === "COMPANION" &&
      recCompanionHostCheckin
        ? `${recCompanionHostCheckin.clientName} (#${recCompanionHostCheckin.seqNumber})`
        : "",
    interestedArea: areas.join(" ، ") || "غير محدد",
    investmentType: types.join(" ، ") || "غير محدد",
    preferredSystem: systems.join(" ، ") || "غير محدد",
    receptionNotes: (document.getElementById("recNotesInput").value || "").trim(),
    dateIso: getTodayIsoDate(),
    attendedAt: new Date().toLocaleTimeString("ar-EG"),
    createdAtMs: Date.now(),
    sittings: {},
  };

  const btn = document.getElementById("recSubmitBtn");
  isSubmittingCheckin = true;
  btn.disabled = true;
  btn.textContent = "⏳ جاري الحفظ الفوري بالسحابة...";
  try {
    const savedOk = await pushSingleCheckinToCloudStrict(
      newCheckin,
      nextSeqToAdvance
    );
    if (!savedOk) {
      alert("❌ تأكد من الإنترنت واضغط حفظ مرة أخرى.");
      return;
    }
    resetReceptionForm();
    alert(
      `✅ تم تسجيل دخول العميل (${clientName}) بكود (#${seqNumber})!\nالنص الأول (50%): ${firstName}`
    );
  } finally {
    isSubmittingCheckin = false;
    btn.disabled = false;
    btn.textContent = "✅ تسجيل دخول العميل وحفظ الكارت بالسحابة";
  }
}

/* SALES CLOSER */
function toggleCloserIdentityDrawer() {
  const drawer = document.getElementById("closerIdentityDrawer");
  if (drawer)
    drawer.style.display = drawer.style.display === "none" ? "block" : "none";
}

function getVisibleSittingSalesTeam() {
  const visibleOnly = appState.salesTeam.filter((s) => !s.hideInSitting);
  return visibleOnly.length > 0 ? visibleOnly : appState.salesTeam;
}

function populateCloserSelfSelect() {
  const select = document.getElementById("closerSelfSelect");
  if (!select) return;
  const search = (document.getElementById("closerSelfSearch")?.value || "")
    .trim()
    .toLowerCase();
  const saved = formatSalesCode(
    localStorage.getItem("BALMETR_CLOSER_CODE") || ""
  );
  const curr = select.value;
  const sorted = sortSalesTeam(getVisibleSittingSalesTeam()).filter(
    (s) =>
      s.name.toLowerCase().includes(search) ||
      s.code.toLowerCase().includes(search)
  );
  select.innerHTML = "";
  sorted.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.code;
    opt.textContent = `${s.name} (كود: ${s.code})`;
    select.appendChild(opt);
  });
  if (curr && sorted.some((s) => s.code === curr)) select.value = curr;
  else if (saved && sorted.some((s) => s.code === saved)) select.value = saved;
  updateCloserHeaderBadge();
}

function updateCloserHeaderBadge() {
  const badge = document.getElementById("closerActiveNameBadge");
  if (!badge) return;
  const c = getCurrentCloserObj();
  badge.textContent = `${c.name} (${c.code})`;
}

function onCloserIdentityChange() {
  const val = document.getElementById("closerSelfSelect").value;
  if (val) localStorage.setItem("BALMETR_CLOSER_CODE", formatSalesCode(val));
  updateCloserHeaderBadge();
  document.getElementById("closerIdentityDrawer").style.display = "none";
  if (salesActiveCheckinId) {
    triggerAutoSittingNow(salesActiveCheckinId);
    saveActiveSalesDraftToLocal();
  } else {
    restoreSalesSittingAfterSync();
  }
}

function getCurrentCloserObj() {
  const sel = document.getElementById("closerSelfSelect");
  const code = formatSalesCode(sel?.value || "");
  return (
    appState.salesTeam.find((s) => formatSalesCode(s.code) === code) || {
      code: code || "S11",
      name: code || "سيلز",
    }
  );
}

function handleSalesSearchInput() {
  const raw = toEnglishDigits(
    document.getElementById("salesClientSearchInput").value || ""
  )
    .replace(/^#/, "")
    .trim();
  const listEl = document.getElementById("salesMatchesList");
  if (!raw) {
    listEl.style.display = "none";
    return;
  }
  const exh = getActiveExhibition();
  const normPhone = normalizePhone(raw);
  const rawLower = raw.toLowerCase();

  const checkins = getCheckinsArray().filter(
    (c) =>
      (c.exhibitionId === exh.id || c.exhibitionName === exh.name) &&
      (String(c.seqNumber).toLowerCase().includes(rawLower) ||
        (normPhone.length >= 3 && normalizePhone(c.clientPhone).includes(normPhone)) ||
        (c.clientName || "").toLowerCase().includes(rawLower) ||
        (c.firstSplitName || "").toLowerCase().includes(rawLower))
  );

  listEl.style.display = "flex";
  listEl.innerHTML = "";
  if (checkins.length === 0) {
    listEl.innerHTML = `<div style="padding:10px; text-align:center; color:var(--gold); font-size:0.82rem;">⚠️ لا يوجد عميل مسجل بالريسبشن بهذا البحث (${raw}).</div>`;
    return;
  }

  checkins.slice(0, 10).forEach((c) => {
    const sittings = getSittingsArray(c);
    const item = document.createElement("div");
    item.className = "search-match-item";
    item.innerHTML = `<div><strong style="color:var(--gold); font-size:0.92rem;">#${c.seqNumber}</strong> <strong style="margin-right:5px; font-size:0.92rem;">${c.clientName}</strong><div style="font-size:0.74rem; color:var(--text-muted);">📱 <span dir="ltr">${c.clientPhone}</span> | 🔹 متابع: ${c.firstSplitName} | 👥 قعدات: ${sittings.length}</div></div><span class="btn btn-success" style="padding:6px 10px; font-size:0.76rem;">ابدأ القعدة 👈</span>`;
    item.onclick = () => openClientForSalesSitting(c.id);
    listEl.appendChild(item);
  });
}

async function openClientForSalesSitting(checkinId) {
  salesActiveCheckinId = checkinId;
  salesChosenOutcome = "";
  highlightSelectedOutcomeButton("");
  document.getElementById("salesMatchesList").style.display = "none";
  const chk = appState.checkinsMap[checkinId];
  if (!chk) return;
  document.getElementById("salesClientSearchInput").value = `${chk.clientName} (#${chk.seqNumber})`;
  const closer = getCurrentCloserObj();
  const existingSit = getSittingsArray(chk).find(
    (s) => formatSalesCode(s.salesCode) === closer.code
  );
  document.getElementById("salesSittingNotes").value = existingSit?.notes || "";
  if (document.getElementById("salesProjectInput"))
    document.getElementById("salesProjectInput").value = existingSit?.project || "";
  if (document.getElementById("salesAreaInput"))
    document.getElementById("salesAreaInput").value = existingSit?.area || "";
  saveActiveSalesDraftToLocal();
  await triggerAutoSittingNow(checkinId);
  renderSalesActiveClientView();
}

async function triggerAutoSittingNow(checkinId) {
  const chk = appState.checkinsMap[checkinId];
  if (!chk) return;
  const closer = getCurrentCloserObj();
  if (!closer || !closer.code) return;
  const existingSit = getSittingsArray(chk).find(
    (s) => formatSalesCode(s.salesCode) === closer.code
  );
  const nowTime = new Date().toLocaleTimeString("ar-EG");
  const sittingPayload = {
    salesCode: closer.code,
    salesName: closer.name,
    status: "🟢 قاعد مع العميل حالياً",
    notes:
      document.getElementById("salesSittingNotes")?.value ||
      existingSit?.notes ||
      "",
    project:
      document.getElementById("salesProjectInput")?.value ||
      existingSit?.project ||
      "",
    area:
      document.getElementById("salesAreaInput")?.value ||
      existingSit?.area ||
      "",
    startedAt: existingSit?.startedAt || nowTime,
    startedAtMs: existingSit?.startedAtMs || Date.now(),
    updatedAt: nowTime,
  };
  await pushSingleSittingToCloudStrict(checkinId, sittingPayload);
}

function renderSalesActiveClientView() {
  const workspace = document.getElementById("salesActiveClientWorkspace");
  const chk = appState.checkinsMap[salesActiveCheckinId];
  if (!chk) {
    workspace.style.display = "none";
    return;
  }
  workspace.style.display = "block";
  const closer = getCurrentCloserObj();
  const commInfo = buildClearCommissionBreakdown(chk);
  document.getElementById(
    "salesSittingNowBanner"
  ).innerHTML = `🟢 مسجل حالياً: <strong>(${closer.name} - ${closer.code})</strong> قاعد مع <strong>(${chk.clientName} #${chk.seqNumber})</strong>`;
  document.getElementById("salesClientProfileCard").innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px dashed var(--border-light); padding-bottom:6px; margin-bottom:6px;">
      <div><strong style="color:var(--gold); font-size:0.96rem;">#${chk.seqNumber}</strong> <strong style="font-size:0.96rem; color:#fff;">${chk.clientName}</strong></div>
      <span dir="ltr" style="color:var(--primary); font-weight:800; font-size:0.84rem;">📱 ${chk.clientPhone}</span>
    </div>
    <div style="font-size:0.81rem; line-height:1.65;">
      <div>🎫 <strong>أصل العميل:</strong> <span style="color:#cbd5e1;">${commInfo.originText}</span></div>
      <div>🔹 <strong>النص الأول (50%):</strong> <span class="badge-code">${commInfo.firstHalfHolder}</span></div>
      <div>📍 <strong>اهتمامات:</strong> <span style="color:#fff; font-weight:800;">${chk.interestedArea || "-"} | ${chk.investmentType || "-"} | ${chk.preferredSystem || "-"}</span></div>
      ${chk.receptionNotes ? `<div>📝 <strong>ملاحظة الريسبشن:</strong> <span style="color:var(--gold);">${chk.receptionNotes}</span></div>` : ""}
    </div>
  `;
  const prevContainer = document.getElementById("salesPreviousOpinionsList");
  const allSits = getSittingsArray(chk);
  if (allSits.length === 0) {
    prevContainer.innerHTML = `<div style="font-size:0.8rem; color:var(--text-muted);">لا توجد قعدات سابقة.</div>`;
  } else {
    prevContainer.innerHTML = allSits
      .map((s, idx) => {
        const isLive = s.status === "🟢 قاعد مع العميل حالياً";
        return `<div class="history-sitting-card ${isLive ? "live-now" : ""}">
          <div style="display:flex; justify-content:space-between; gap:4px;"><strong style="color:#fff; font-size:0.83rem;">${idx + 1}. 💼 ${s.salesName}</strong><span class="${isLive ? "badge-live" : "badge-gold"}">${s.status}</span></div>
          ${s.project ? `<div style="font-size:0.8rem; color:#6ee7b7; margin-top:4px;">🏢 المشروع: ${s.project} | المساحة: ${s.area}</div>` : ""}
          <div style="font-size:0.81rem; color:#e2e8f0; margin-top:4px; font-weight:700;">💬 الرأي: <span style="color:${s.notes ? "#fde68a" : "var(--text-muted)"};">${s.notes || "..."}</span></div>
        </div>`;
      })
      .join("");
  }
}

function selectSalesOutcome(statusText) {
  salesChosenOutcome = statusText;
  highlightSelectedOutcomeButton(statusText);
  saveActiveSalesDraftToLocal();
}

function clearActiveSalesSessionAndReset() {
  salesActiveCheckinId = null;
  salesChosenOutcome = "";
  localStorage.removeItem(ACTIVE_SALES_DRAFT_KEY);
  document.getElementById("salesClientSearchInput").value = "";
  document.getElementById("salesSittingNotes").value = "";
  if (document.getElementById("salesProjectInput"))
    document.getElementById("salesProjectInput").value = "";
  if (document.getElementById("salesAreaInput"))
    document.getElementById("salesAreaInput").value = "";
  document.getElementById("salesMatchesList").style.display = "none";
  document.getElementById("salesActiveClientWorkspace").style.display = "none";
}

async function submitSalesFinalOutcome() {
  if (isSubmittingSitting) return;
  if (!salesActiveCheckinId || !appState.checkinsMap[salesActiveCheckinId]) {
    alert("⚠️ ابحث عن العميل واختره أولاً!");
    return;
  }
  if (!salesChosenOutcome) {
    alert("⚠️ إجباري: يجب اختيار القرار النهائي للقعدة!");
    return;
  }

  const isDeal =
    salesChosenOutcome === "💰 اشترى (تعاقد)" ||
    salesChosenOutcome === "💳 دفع حجز";
  let proj = "";
  let area = "";
  if (isDeal) {
    proj = (document.getElementById("salesProjectInput").value || "").trim();
    area = (document.getElementById("salesAreaInput").value || "").trim();
    if (!proj || !area) {
      alert("⚠️ إجباري: يجب كتابة اسم المشروع والمساحة لحالات الشراء والحجز!");
      return;
    }
  }

  const opinionNotes = (
    document.getElementById("salesSittingNotes").value || ""
  ).trim();
  if (!isDeal && (!opinionNotes || opinionNotes.length < 3)) {
    alert("⚠️ إجباري: لازم تكتب رأيك أو السبب!");
    document.getElementById("salesSittingNotes").focus();
    return;
  }

  const closer = getCurrentCloserObj();
  const chk = appState.checkinsMap[salesActiveCheckinId];
  const existingSit = getSittingsArray(chk).find(
    (s) => formatSalesCode(s.salesCode) === closer.code
  );
  const nowTime = new Date().toLocaleTimeString("ar-EG");
  const finalSitting = {
    salesCode: closer.code,
    salesName: closer.name,
    status: salesChosenOutcome,
    notes: opinionNotes,
    project: proj,
    area,
    startedAt: existingSit?.startedAt || nowTime,
    startedAtMs: existingSit?.startedAtMs || Date.now(),
    endedAt: nowTime,
    updatedAt: nowTime,
  };

  const btn = document.getElementById("salesSaveFinalBtn");
  isSubmittingSitting = true;
  btn.disabled = true;
  btn.textContent = "⏳ جاري الحفظ...";
  try {
    const savedOk = await pushSingleSittingToCloudStrict(
      salesActiveCheckinId,
      finalSitting
    );
    if (!savedOk) {
      alert("❌ تعذر الحفظ! تأكد من الإنترنت.");
      return;
    }
    alert(`✅ تم تسجيل قرارك (${salesChosenOutcome}) بنجاح!`);
    clearActiveSalesSessionAndReset();
  } finally {
    isSubmittingSitting = false;
    btn.disabled = false;
    btn.textContent = "✅ إنهاء القعدة وحفظ قراري بالسحابة";
  }
}
