// ================= الدخول والخروج والتنقل بين صفحات المدير =================
function handleAdminButtonClick() {
  if (isAdminMode) {
    logoutAdmin();
  } else {
    document.getElementById("pinModalInput").value = "";
    document.getElementById("pinModal").style.display = "flex";
    setTimeout(
      () => document.getElementById("pinModalInput").focus(),
      100,
    );
  }
}

function closePinModal() {
  document.getElementById("pinModal").style.display = "none";
}

async function verifyAdminPin() {
  const entered = (
    document.getElementById("pinModalInput").value || ""
  ).trim();

  if (entered === DEFAULT_ADMIN_PIN) {
    isAdminMode = true;
    closePinModal();
    document.getElementById("salesWorkspaceView").style.display = "none";
    document.getElementById("adminPanel").style.display = "block";
    document.getElementById("adminToggleBtn").textContent =
      "🎫 العودة لشاشة الدعوات";
    renderAllUI();
    window.scrollTo({ top: 0, behavior: "smooth" });
    await syncFromCloud(false, false);
  } else {
    alert("❌ كلمة سر المدير غير صحيحة!");
  }
}

function logoutAdmin() {
  isAdminMode = false;
  ensureValidActiveExhibition();
  document.getElementById("adminPanel").style.display = "none";
  document.getElementById("salesWorkspaceView").style.display = "grid";
  document.getElementById("adminToggleBtn").textContent = "🔒 وضع المدير";
  renderAllUI();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function switchAdminPage(pageId, btnEl) {
  document
    .querySelectorAll(".admin-page")
    .forEach((el) => el.classList.remove("active"));
  document
    .querySelectorAll(".admin-nav-btn")
    .forEach((el) => el.classList.remove("active"));

  const targetPage = document.getElementById(pageId);
  if (targetPage) targetPage.classList.add("active");

  if (btnEl) {
    btnEl.classList.add("active");
  } else {
    const matchingBtn = document.querySelector(
      `.admin-nav-btn[onclick*="${pageId}"]`,
    );
    if (matchingBtn) matchingBtn.classList.add("active");
  }
  scheduleRenderAllCanvases();
}

function setSalesViewMode(mode) {
  salesViewMode = mode;
  const btnTeams = document.getElementById("viewTeamsBtn");
  const btnAll = document.getElementById("viewAllBtn");
  if (mode === "teams") {
    btnTeams.className = "btn btn-gold";
    btnAll.className = "btn btn-outline";
  } else {
    btnTeams.className = "btn btn-outline";
    btnAll.className = "btn btn-gold";
  }
  renderAdminDashboard();
}

function setSalesSortMode(mode) {
  salesSortMode = mode;
  const btnCode = document.getElementById("sortCodeBtn");
  const btnCount = document.getElementById("sortCountBtn");
  if (mode === "code") {
    btnCode.className = "btn btn-primary";
    btnCount.className = "btn btn-outline";
  } else {
    btnCode.className = "btn btn-outline";
    btnCount.className = "btn btn-primary";
  }
  renderAdminDashboard();
}

// ================= دوال التقرير المجمع لكل المعارض =================
function setGlobalReportMode(mode) {
  globalReportMode = mode;
  const allTimeBtn = document.getElementById("modeAllTimeBtn");
  const singleDateBtn = document.getElementById("modeSingleDateBtn");
  const dateInput = document.getElementById("globalReportDateInput");

  if (mode === "ALL_TIME") {
    allTimeBtn.className = "btn btn-gold";
    singleDateBtn.className = "btn btn-outline";
  } else {
    allTimeBtn.className = "btn btn-outline";
    singleDateBtn.className = "btn btn-gold";
    if (!globalReportDate) {
      globalReportDate = getLocalYYYYMMDD(new Date());
    }
    if (dateInput) dateInput.value = globalReportDate;
  }
  renderGlobalExhibitionsReport();
}

function onGlobalDateChange(val) {
  if (!val) {
    setGlobalReportMode("ALL_TIME");
    return;
  }
  globalReportDate = val;
  setGlobalReportMode("DATE");
}

function setQuickGlobalDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  globalReportDate = getLocalYYYYMMDD(d);
  const dateInput = document.getElementById("globalReportDateInput");
  if (dateInput) dateInput.value = globalReportDate;
  setGlobalReportMode("DATE");
}

function getExhibitionsGlobalStats() {
  const exhibitionsList = Object.values(appState.exhibitions);
  let grandSelectedTotal = 0;
  let grandAllTimeTotal = 0;

  const stats = exhibitionsList.map((exh) => {
    const allExhInvs = appState.invitations.filter(
      (i) => i && i.exhibitionId === exh.id,
    );
    const dayExhInvs = allExhInvs.filter(
      (i) => getInvitationDateYYYYMMDD(i) === globalReportDate,
    );

    const selectedInvs =
      globalReportMode === "DATE" ? dayExhInvs : allExhInvs;

    grandSelectedTotal += selectedInvs.length;
    grandAllTimeTotal += allExhInvs.length;

    let topSales = "-";
    let maxCount = 0;
    const countsBySales = {};
    selectedInvs.forEach((inv) => {
      const code = formatSalesCode(inv.salesCode);
      countsBySales[code] = (countsBySales[code] || 0) + 1;
      if (countsBySales[code] > maxCount) {
        maxCount = countsBySales[code];
        topSales = `${inv.salesName} (${maxCount})`;
      }
    });

    return {
      exh,
      selectedCount: selectedInvs.length,
      allTimeCount: allExhInvs.length,
      dayCount: dayExhInvs.length,
      nextSeq: getCalculatedNextSeq(exh.id),
      topSales,
    };
  });

  return { stats, grandSelectedTotal, grandAllTimeTotal };
}

function renderGlobalExhibitionsReport() {
  const gridEl = document.getElementById("allExhibitionsSummaryGrid");
  const tbodyEl = document.getElementById("allExhibitionsSummaryTbody");
  const statusBanner = document.getElementById(
    "globalFilterStatusBanner",
  );
  const colHeader = document.getElementById(
    "globalTableDynamicColHeader",
  );
  if (!gridEl || !tbodyEl) return;

  const { stats, grandSelectedTotal, grandAllTimeTotal } =
    getExhibitionsGlobalStats();

  if (globalReportMode === "DATE") {
    statusBanner.innerHTML = `📅 عرض تقرير يوم محدد: <span style="color:#fbbf24;" dir="ltr">${globalReportDate}</span> (مع التوتال التراكمي من أول كل معرض)`;
    colHeader.textContent = `دعوات يوم (${globalReportDate})`;
  } else {
    statusBanner.innerHTML = `🌐 عرض التقرير الشامل: <span style="color:#fbbf24;">التوتال من أول المعرض (جميع الأيام)</span>`;
    colHeader.textContent = `إجمالي الدعوات (من أول المعرض)`;
  }

  gridEl.innerHTML = "";
  tbodyEl.innerHTML = "";

  const totalBox = document.createElement("div");
  totalBox.className = "exh-summary-box total-highlight";
  totalBox.innerHTML = `
    <div class="exh-title">
      <span>🔥 إجمالي كل المعارض</span>
      <span class="badge-team">${stats.length} معارض</span>
    </div>
    <div class="main-num">${grandSelectedTotal} <span style="font-size:0.86rem; font-weight:700;">دعوة</span></div>
    <div class="sub-meta">
      <span>${globalReportMode === "DATE" ? `يوم ${globalReportDate}` : "منذ بداية المعارض"}</span>
      <span style="color:var(--text-main);">التوتال الكلي: ${grandAllTimeTotal}</span>
    </div>
  `;
  gridEl.appendChild(totalBox);

  stats.forEach((item) => {
    const hiddenBadge = item.exh.hideInSales
      ? `<span style="font-size:0.72rem; color:#fda4af;">(مخفي عن السيلز)</span>`
      : "";
    const card = document.createElement("div");
    card.className = "exh-summary-box";
    card.innerHTML = `
      <div class="exh-title">
        <span>📍 ${escapeHtmlStr(item.exh.name)} ${hiddenBadge}</span>
        <span class="badge-code">#${item.nextSeq}</span>
      </div>
      <div class="main-num">${item.selectedCount} <span style="font-size:0.86rem; font-weight:700; color:var(--text-muted);">دعوة</span></div>
      <div class="sub-meta">
        <span>التوتال من أول المعرض: <strong style="color:#fbbf24;">${item.allTimeCount}</strong></span>
        <span>الأعلى: ${escapeHtmlStr(item.topSales)}</span>
      </div>
    `;
    gridEl.appendChild(card);

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="font-weight:800; color:var(--text-main);">📍 ${escapeHtmlStr(item.exh.name)} ${hiddenBadge}</td>
      <td><span class="badge-count">${item.selectedCount} دعوة</span></td>
      <td><strong style="color:#fbbf24;">${item.allTimeCount} دعوة</strong></td>
      <td><span class="badge-code">#${item.nextSeq}</span></td>
      <td style="font-weight:700; color:var(--primary);">${escapeHtmlStr(item.topSales)}</td>
      <td>
        <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:0.75rem;" onclick="openExhibitionLogs('${item.exh.id}')">
          🔍 السجل
        </button>
      </td>
    `;
    tbodyEl.appendChild(tr);
  });

  const totalTr = document.createElement("tr");
  totalTr.style.background = "rgba(217, 155, 38, 0.06)";
  totalTr.innerHTML = `
    <td style="font-weight:900; color:#fbbf24;">🔥 الإجمالي الكلي</td>
    <td><strong style="color:var(--success);">${grandSelectedTotal} دعوة</strong></td>
    <td><strong style="color:#fbbf24;">${grandAllTimeTotal} دعوة</strong></td>
    <td colspan="3" style="color:var(--text-muted); font-weight:700;">مجموع كل المعارض بالنظام</td>
  `;
  tbodyEl.appendChild(totalTr);
}

async function openExhibitionLogs(exhId) {
  appState.activeExhibitionId = exhId;
  switchAdminPage("pageClientLogs");
  document.getElementById("logExhFilter").value = "ACTIVE";
  if (globalReportMode === "DATE") {
    document.getElementById("logDateFilter").value = globalReportDate;
  } else {
    document.getElementById("logDateFilter").value = "";
  }
  currentLogsPage = 1;
  renderAllUI();
  await ensureActiveExhibitionTemplateLoaded();
}

function copyGlobalWhatsAppReport() {
  const { stats, grandSelectedTotal, grandAllTimeTotal } =
    getExhibitionsGlobalStats();

  let text = "";
  if (globalReportMode === "DATE") {
    text += `📊 *التقرير الموحد لكل المعارض (يومي + تراكمي)*\n`;
    text += `📅 *التاريخ المحدد:* ${globalReportDate}\n`;
    text += `==========================\n`;
    stats.forEach((item) => {
      text += `📍 *${item.exh.name}:*\n`;
      text += `   • دعوات يوم (${globalReportDate}): *${item.selectedCount}* دعوة\n`;
      text += `   • التوتال من أول المعرض: *${item.allTimeCount}* دعوة\n`;
      text += `--------------------------\n`;
    });
    text += `✅ *إجمالي دعوات اليوم (كل المعارض):* ${grandSelectedTotal} دعوة\n`;
    text += `🔥 *التوتال الكلي من أول المعارض:* ${grandAllTimeTotal} دعوة`;
  } else {
    text += `📊 *التقرير الشامل لكل المعارض (من أول المعرض)*\n`;
    text += `🗓️ *تاريخ التقرير:* ${getLocalYYYYMMDD(new Date())}\n`;
    text += `==========================\n`;
    stats.forEach((item) => {
      text += `📍 *${item.exh.name}:* *${item.allTimeCount}* دعوة\n`;
    });
    text += `==========================\n`;
    text += `🔥 *الإجمالي الكلي لكل المعارض:* *${grandAllTimeTotal}* دعوة`;
  }

  navigator.clipboard.writeText(text).then(() => {
    alert("✅ تم نسخ تقرير كل المعارض الموحد للواتساب بنجاح!");
  });
}

// ================= محرك توليد وطباعة ملفات PDF =================
function escapeHtmlStr(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildAndOpenPDFPages(
  invitationsList,
  reportTitle,
  periodSubtitle,
) {
  if (!invitationsList || invitationsList.length === 0) {
    alert("⚠️ لا توجد بيانات عملاء لتصديرها في ملف PDF!");
    return;
  }

  const totalClients = invitationsList.length;
  const chunks = [];
  for (let i = 0; i < totalClients; i += ROWS_PER_PDF_PAGE) {
    chunks.push(invitationsList.slice(i, i + ROWS_PER_PDF_PAGE));
  }

  const totalPages = chunks.length;
  const pagesHtml = chunks
    .map((pageItems, pageIndex) => {
      const startNum = pageIndex * ROWS_PER_PDF_PAGE + 1;
      const endNum = startNum + pageItems.length - 1;

      const rowsHtml = pageItems
        .map((inv, idx) => {
          const rowSerial = startNum + idx;
          const sCode = formatSalesCode(inv.salesCode);
          const dateStr = getInvitationDateYYYYMMDD(inv) || "-";
          return `
            <tr>
              <td class="center-cell">${rowSerial}</td>
              <td class="center-cell">#${escapeHtmlStr(inv.seqNumber)}</td>
              <td style="font-weight:700;">${escapeHtmlStr(inv.exhibitionName || "-")}</td>
              <td style="font-weight:800;">${escapeHtmlStr(inv.clientName || "-")}</td>
              <td class="phone-cell">${escapeHtmlStr(inv.clientPhone || "-")}</td>
              <td style="font-weight:700;">${escapeHtmlStr(inv.salesName || "-")}</td>
              <td class="center-cell">${escapeHtmlStr(sCode)}</td>
              <td class="center-cell" dir="ltr">${escapeHtmlStr(dateStr)}</td>
              <td style="font-size:10px;">${escapeHtmlStr(inv.createdAt || "-")}</td>
            </tr>
          `;
        })
        .join("");

      return `
        <section class="pdf-sheet">
          <div class="pdf-sheet-header">
            <div>
              <div class="pdf-sheet-title">B.almeter VIP | ${escapeHtmlStr(reportTitle)}</div>
            </div>
            <div class="pdf-sheet-subtitle">
              ${escapeHtmlStr(periodSubtitle)} — (إجمالي الكشف: ${totalClients} عميل)
            </div>
            <div class="pdf-sheet-meta">
              صفحة ${pageIndex + 1} من ${totalPages} | العملاء (${startNum} إلى ${endNum})
            </div>
          </div>
          <table class="pdf-table">
            <thead>
              <tr>
                <th style="width: 5%;">م</th>
                <th style="width: 8%;">رقم الدعوة</th>
                <th style="width: 13%;">المعرض</th>
                <th style="width: 22%;">اسم العميل</th>
                <th style="width: 13%;">رقم التليفون</th>
                <th style="width: 12%;">اسم السيلز</th>
                <th style="width: 7%;">كود السيلز</th>
                <th style="width: 9%;">تاريخ اليوم</th>
                <th style="width: 11%;">التوقيت الكامل</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </section>
      `;
    })
    .join("");

  const container = document.getElementById("pdfPagesContainer");
  const summaryText = document.getElementById("pdfPreviewSummaryText");
  if (container) container.innerHTML = pagesHtml;
  if (summaryText) {
    summaryText.textContent = `📄 جاهز للطباعة (A4 بالعرض): ${totalClients} عميل مقسمين على ${totalPages} صفحة (25 عميل في كل صفحة)`;
  }

  document.body.classList.add("printing-pdf-mode");
  window.scrollTo({ top: 0, behavior: "instant" });

  setTimeout(() => {
    window.print();
  }, 250);
}

function closePdfPrintView() {
  document.body.classList.remove("printing-pdf-mode");
  const container = document.getElementById("pdfPagesContainer");
  if (container) container.innerHTML = "";
}

async function exportGlobalPDF() {
  await syncFromCloud(false, false);

  const relevantInvs = appState.invitations
    .filter(Boolean)
    .filter(
      (i) =>
        globalReportMode === "ALL_TIME" ||
        getInvitationDateYYYYMMDD(i) === globalReportDate,
    );

  const reportTitle = "الكشف الشامل الموحد لكل المعارض";
  const periodSubtitle =
    globalReportMode === "DATE"
      ? `تقرير يوم: ${globalReportDate}`
      : "التوتال الشامل منذ بداية المعارض";

  buildAndOpenPDFPages(relevantInvs, reportTitle, periodSubtitle);
}

async function exportLogsPDF() {
  await syncFromCloud(false, false);

  const exh = getActiveExhibition();
  const list = getFilteredReportList();
  const exhFilter =
    document.getElementById("logExhFilter")?.value || "ACTIVE";
  const dateFilter = (
    document.getElementById("logDateFilter")?.value || ""
  ).trim();
  const salesFilter = document.getElementById("logSalesFilter").value;
  const salesObj = appState.salesTeam.find(
    (s) => formatSalesCode(s.code) === formatSalesCode(salesFilter),
  );

  const exhTitle =
    exhFilter === "ALL"
      ? "كل المعارض"
      : exhFilter === "ACTIVE"
        ? exh.name
        : appState.exhibitions[exhFilter]?.name || exh.name;

  const salesTitle = salesObj
    ? ` — السيلز: ${salesObj.name} (${formatSalesCode(salesObj.code)})`
    : " — كل السيلز";

  const periodSubtitle = dateFilter
    ? `يوم: ${dateFilter}${salesTitle}`
    : `التوتال من أول المعرض${salesTitle}`;

  buildAndOpenPDFPages(list, `كشف عملاء (${exhTitle})`, periodSubtitle);
}

// ================= عرض إنجاز السيلز =================
function sortSalesStatsArray(arr) {
  if (salesSortMode === "count") {
    return [...arr].sort(
      (a, b) =>
        b.currentCount - a.currentCount ||
        (parseInt(String(a.code).replace(/\D/g, ""), 10) || 0) -
          (parseInt(String(b.code).replace(/\D/g, ""), 10) || 0),
    );
  }
  return [...arr].sort(
    (a, b) =>
      (parseInt(String(a.code).replace(/\D/g, ""), 10) || 0) -
      (parseInt(String(b.code).replace(/\D/g, ""), 10) || 0),
  );
}

function buildSalesRowsHTML(list, showTeamColumn = false) {
  if (list.length === 0) {
    return `<tr><td colspan="${showTeamColumn ? 7 : 6}" style="text-align:center; color:var(--text-muted); padding:14px;">لا يوجد سيلز مسجلين في هذا القسم.</td></tr>`;
  }
  return list
    .map((s) => {
      const isHidden = Boolean(s.hideInSitting);
      const sittingBadgeBtn = isHidden
        ? `<button type="button" class="btn btn-danger" style="padding:4px 9px; font-size:0.73rem;" onclick="toggleSalesSittingVisibility('${s.code}')" title="اضغط لإظهاره في سيلز القعدة">🚫 مخفي من القعدة</button>`
        : `<button type="button" class="btn btn-success" style="padding:4px 9px; font-size:0.73rem;" onclick="toggleSalesSittingVisibility('${s.code}')" title="اضغط لإخفائه من سيلز القعدة">🟢 ظاهر في القعدة</button>`;

      return `
    <tr>
      <td><span class="badge-code">${s.code}</span></td>
      <td style="font-weight:700;">${escapeHtmlStr(s.name)}</td>
      ${showTeamColumn ? `<td><span class="badge-team">${escapeHtmlStr(s.team)}</span></td>` : ""}
      <td><span class="badge-count">${s.currentCount} عميل</span></td>
      <td style="color:var(--text-muted); font-weight:700;">${s.allCount}</td>
      <td>${sittingBadgeBtn}</td>
      <td>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:0.74rem;" onclick="filterLogsBySales('${s.code}')">عملائه</button>
          <button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:0.74rem;" onclick="deleteSalesRep('${s.code}')">حذف</button>
        </div>
      </td>
    </tr>
  `;
    })
    .join("");
}

function renderSalesPerformanceView(salesStats) {
  const container = document.getElementById("salesPerformanceContainer");
  if (!container) return;

  if (salesViewMode === "all") {
    const sortedAll = sortSalesStatsArray(salesStats);
    container.innerHTML = `
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>الكود</th>
              <th>اسم السيلز</th>
              <th>التيم</th>
              <th>عملاء المعرض النشط</th>
              <th>التوتال في كل المعارض</th>
              <th>ظهوره في قعدة المعرض</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${buildSalesRowsHTML(sortedAll, true)}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  let html = "";
  SALES_TEAMS.forEach((teamName, idx) => {
    const teamMembers = sortSalesStatsArray(
      salesStats.filter((s) => normalizeTeamName(s.team) === teamName),
    );
    const teamActiveTotal = teamMembers.reduce(
      (sum, item) => sum + item.currentCount,
      0,
    );
    const teamAllTimeTotal = teamMembers.reduce(
      (sum, item) => sum + item.allCount,
      0,
    );

    html += `
      <div class="team-block">
        <div class="team-block-header">
          <div class="team-block-title">
            <span>🏢 تيم ${teamName}</span>
            <span class="badge-code">${teamMembers.length} سيلز</span>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <span class="badge-count">إنجاز المعرض: ${teamActiveTotal} دعوة</span>
            <span class="badge-team">توتال التيم: ${teamAllTimeTotal}</span>
          </div>
        </div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>الكود</th>
                <th>اسم السيلز</th>
                <th>عملاء المعرض النشط</th>
                <th>التوتال في كل المعارض</th>
                <th>ظهوره في قعدة المعرض</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${buildSalesRowsHTML(teamMembers, false)}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (idx < SALES_TEAMS.length - 1) {
      html += `<hr class="team-divider" />`;
    }
  });

  container.innerHTML = html;
}

// ================= جدول إدارة ظهور وإخفاء المعارض =================
function renderExhibitionsManagementTable() {
  const tbody = document.getElementById("exhibitionsManageTbody");
  if (!tbody) return;

  const allExhs = Object.values(appState.exhibitions);
  tbody.innerHTML = allExhs
    .map((exh) => {
      const isHidden = Boolean(exh.hideInSales);
      const isActive = exh.id === appState.activeExhibitionId;
      const visBtn = isHidden
        ? `<button type="button" class="btn btn-danger" style="padding:4px 10px; font-size:0.75rem;" onclick="toggleExhibitionSalesVisibility('${exh.id}')">🚫 مخفي عن السيلز (اضغط لإظهاره)</button>`
        : `<button type="button" class="btn btn-success" style="padding:4px 10px; font-size:0.75rem;" onclick="toggleExhibitionSalesVisibility('${exh.id}')">🟢 ظاهر للسيلز (اضغط لإخفائه)</button>`;

      return `
        <tr>
          <td style="font-weight:800; color:${isActive ? "var(--primary)" : "var(--text-main)"};">
            📍 ${escapeHtmlStr(exh.name)} ${isActive ? "(النشط)" : ""}
          </td>
          <td>${visBtn}</td>
          <td>
            <button type="button" class="btn btn-danger" style="padding:4px 9px; font-size:0.74rem;" onclick="deleteExhibitionById('${exh.id}')">🗑️ حذف</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function toggleExhibitionSalesVisibility(exhId) {
  const exh = appState.exhibitions[exhId];
  if (!exh) return;

  const allExhs = Object.values(appState.exhibitions);
  const visibleCount = allExhs.filter((e) => !e.hideInSales).length;

  if (!exh.hideInSales && visibleCount <= 1) {
    alert(
      "⚠️ لا يمكن إخفاء جميع المعارض عن السيلز! يجب ترك معرض واحد ظاهر على الأقل.",
    );
    return;
  }

  exh.hideInSales = !exh.hideInSales;
  await saveLocalState();
  renderAllUI();
  await pushActiveExhibitionToCloud(exh);
}

async function deleteExhibitionById(exhId) {
  const keys = Object.keys(appState.exhibitions);
  if (keys.length <= 1) {
    alert("لا يمكن حذف المعرض الوحيد في النظام!");
    return;
  }
  const exh = appState.exhibitions[exhId];
  if (!exh) return;
  if (!confirm(`هل أنت متأكد من حذف (${exh.name})؟`)) return;

  const baseUrl = cleanFirebaseUrl(appState.firebaseUrl);
  delete appState.exhibitions[exhId];
  ensureValidActiveExhibition();
  await saveLocalState();
  renderAllUI();

  if (baseUrl) {
    fetch(`${baseUrl}/balmeter_vip_system/exhibitions/${exhId}.json`, {
      method: "DELETE",
    }).catch(() => {});
    await patchCloudData({
      exhibitionsMeta: getExhibitionsMetadataOnly(),
    });
  }
}

// ================= جدول نقل السيلز بين التيمات =================
function renderTeamManagementTable() {
  const tbody = document.getElementById("teamManageTbody");
  if (!tbody) return;

  const q = (
    document.getElementById("teamManageSearchInput")?.value || ""
  )
    .trim()
    .toLowerCase();

  const sorted = sortSalesTeamByCode(appState.salesTeam).filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      formatSalesCode(s.code).toLowerCase().includes(q) ||
      normalizeTeamName(s.team).toLowerCase().includes(q),
  );

  if (sorted.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:16px; color:var(--text-muted);">لا يوجد سيلز مطابق للبحث.</td></tr>`;
    return;
  }

  tbody.innerHTML = sorted
    .map((s) => {
      const code = formatSalesCode(s.code);
      const currentTeam = normalizeTeamName(s.team);
      const isHidden = Boolean(s.hideInSitting);
      const optionsHtml = SALES_TEAMS.map(
        (t) =>
          `<option value="${t}" ${t === currentTeam ? "selected" : ""}>تيم ${t}</option>`,
      ).join("");

      const visibilityBtnHtml = isHidden
        ? `<button type="button" class="btn btn-danger" style="padding:5px 12px; font-size:0.76rem;" onclick="toggleSalesSittingVisibility('${code}')">🚫 مخفي من القعدة (اضغط لإظهاره)</button>`
        : `<button type="button" class="btn btn-success" style="padding:5px 12px; font-size:0.76rem;" onclick="toggleSalesSittingVisibility('${code}')">🟢 ظاهر في القعدة (اضغط لإخفائه)</button>`;

      return `
        <tr>
          <td><span class="badge-code">${code}</span></td>
          <td style="font-weight:700;">${escapeHtmlStr(s.name)}</td>
          <td>
            <select
              class="form-control"
              style="padding:5px 10px; font-size:0.82rem; max-width:190px;"
              onchange="changeSalesRepTeam('${code}', this.value)"
            >
              ${optionsHtml}
            </select>
          </td>
          <td>${visibilityBtnHtml}</td>
          <td>
            <button type="button" class="btn btn-danger" style="padding:4px 10px; font-size:0.75rem;" onclick="deleteSalesRep('${code}')">
              حذف
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function toggleSalesSittingVisibility(code) {
  const targetCode = formatSalesCode(code);
  const rep = appState.salesTeam.find(
    (s) => formatSalesCode(s.code) === targetCode,
  );
  if (!rep) return;

  rep.hideInSitting = !rep.hideInSitting;
  await saveLocalState();
  renderAllUI();
  await patchCloudData({ salesTeam: appState.salesTeam });
}

async function setAllSalesSittingVisibility(hideFlag) {
  const msg = hideFlag
    ? "هل تريد إخفاء جميع السيلز من شاشة (سيلز القعدة بالمعرض)؟\n\n(ملاحظة: سيظلون ظاهرين في الدعوات وفي الريسبشن والتقارير، ويمكنك بعدها الضغط على من تريد فقط لإظهاره في القعدة)"
    : "هل تريد إظهار جميع السيلز في شاشة (سيلز القعدة بالمعرض)؟";
  if (!confirm(msg)) return;

  appState.salesTeam.forEach((s) => {
    s.hideInSitting = Boolean(hideFlag);
  });
  await saveLocalState();
  renderAllUI();
  await patchCloudData({ salesTeam: appState.salesTeam });
}

function changeSalesRepTeam(code, newTeam) {
  const targetCode = formatSalesCode(code);
  const rep = appState.salesTeam.find(
    (s) => formatSalesCode(s.code) === targetCode,
  );
  if (!rep) return;

  rep.team = normalizeTeamName(newTeam);
  saveLocalState();
  renderAllUI();
  patchCloudData({ salesTeam: appState.salesTeam });
}

function renderAdminDashboard() {
  const exh = getActiveExhibition();
  if (!exh) return;

  renderGlobalExhibitionsReport();
  renderExhibitionsManagementTable();

  const exhInvs = appState.invitations.filter(
    (i) => i && i.exhibitionId === exh.id,
  );

  document.getElementById("kpiCurrentExhTotal").textContent =
    exhInvs.length;
  document.getElementById("kpiNextSeq").textContent =
    getCalculatedNextSeq(exh.id);
  document.getElementById("kpiSalesCount").textContent =
    appState.salesTeam.length;
  document.getElementById("studioExhName").textContent = exh.name;
  document.getElementById("salesPerfExhTitle").textContent = exh.name;
  document.getElementById("manageActiveExhName").textContent = exh.name;

  let topSalesName = "-";
  let topSalesCount = 0;

  const activeCountsMap = {};
  const allCountsMap = {};

  appState.invitations.forEach((inv) => {
    if (!inv) return;
    const c = formatSalesCode(inv.salesCode);
    allCountsMap[c] = (allCountsMap[c] || 0) + 1;
    if (inv.exhibitionId === exh.id) {
      activeCountsMap[c] = (activeCountsMap[c] || 0) + 1;
    }
  });

  const salesStats = appState.salesTeam.map((s) => {
    const formattedCode = formatSalesCode(s.code);
    const currentCount = activeCountsMap[formattedCode] || 0;
    const allCount = allCountsMap[formattedCode] || 0;
    if (currentCount > topSalesCount) {
      topSalesCount = currentCount;
      topSalesName = `${s.name} (${currentCount})`;
    }
    return {
      ...s,
      code: formattedCode,
      team: normalizeTeamName(s.team),
      hideInSitting: Boolean(s.hideInSitting),
      currentCount,
      allCount,
    };
  });

  document.getElementById("kpiTopSales").textContent = topSalesName;

  renderSalesPerformanceView(salesStats);
  renderTeamManagementTable();

  const logFilter = document.getElementById("logSalesFilter");
  const currentFilterVal = logFilter.value || "ALL";
  logFilter.innerHTML = `<option value="ALL">كل السيلز (الجميع)</option>`;

  const sortedForFilter = sortSalesTeamByCode(appState.salesTeam);
  sortedForFilter.forEach((s) => {
    const formattedCode = formatSalesCode(s.code);
    const opt = document.createElement("option");
    opt.value = formattedCode;
    opt.textContent = `${s.name} (${formattedCode}) - ${normalizeTeamName(s.team)}`;
    logFilter.appendChild(opt);
  });
  logFilter.value = currentFilterVal;

  const logExhFilter = document.getElementById("logExhFilter");
  const currentExhFilterVal = logExhFilter.value || "ACTIVE";
  logExhFilter.innerHTML = `
    <option value="ACTIVE">المعرض النشط (${exh.name})</option>
    <option value="ALL">🌐 كل المعارض معاً</option>
  `;
  Object.values(appState.exhibitions).forEach((exItem) => {
    if (exItem.id !== exh.id) {
      const opt = document.createElement("option");
      opt.value = exItem.id;
      opt.textContent = exItem.name;
      logExhFilter.appendChild(opt);
    }
  });
  logExhFilter.value = currentExhFilterVal;

  renderClientLogsTable();

  document.getElementById("adminNextSeqInput").value =
    getCalculatedNextSeq(exh.id);
  syncSlidersFromExhibition(exh);

  document.getElementById("firebaseUrlInput").value =
    appState.firebaseUrl;
  scheduleRenderAllCanvases();
}

function resetLogsPageAndRender() {
  currentLogsPage = 1;
  renderClientLogsTable();
}

function changeLogsPage(delta) {
  currentLogsPage += delta;
  renderClientLogsTable();
}

function clearLogDateFilter() {
  const el = document.getElementById("logDateFilter");
  if (el) el.value = "";
  currentLogsPage = 1;
  renderClientLogsTable();
}

function getNextAvailableSalesCode() {
  let maxNum = 10;
  appState.salesTeam.forEach((s) => {
    const match = String(s.code).match(/\d+/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  });
  return "S" + (maxNum + 1);
}

function addSingleSalesRep() {
  const nameInput = document.getElementById("newSalesName");
  const codeInput = document.getElementById("newSalesCode");
  const teamSelect = document.getElementById("newSalesTeamSelect");
  const name = (nameInput.value || "").trim();
  let rawCode = (codeInput.value || "").trim();
  const team = normalizeTeamName(teamSelect?.value);

  if (!name) {
    alert("اكتب اسم السيلز أولاً!");
    return;
  }
  const code = rawCode
    ? formatSalesCode(rawCode)
    : getNextAvailableSalesCode();

  if (
    appState.salesTeam.some(
      (s) => formatSalesCode(s.code).toUpperCase() === code,
    )
  ) {
    alert("هذا الكود موجود بالفعل لسيلز آخر!");
    return;
  }

  appState.salesTeam.push({
    code,
    name,
    team,
    hideInSitting: false,
  });
  nameInput.value = "";
  codeInput.value = "";
  saveLocalState();
  renderAllUI();
  patchCloudData({ salesTeam: appState.salesTeam });
  alert(`✅ تم إضافة (${name} - كود ${code}) في تيم (${team}) بنجاح!`);
}

function addBulkSalesReps() {
  const raw = document.getElementById("bulkSalesTextarea").value || "";
  const team = normalizeTeamName(
    document.getElementById("bulkSalesTeamSelect")?.value,
  );
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    alert("اكتب اسماً واحداً على الأقل في المربع!");
    return;
  }

  let addedCount = 0;
  lines.forEach((line) => {
    const code = getNextAvailableSalesCode();
    appState.salesTeam.push({
      code,
      name: line,
      team,
      hideInSitting: false,
    });
    addedCount++;
  });

  document.getElementById("bulkSalesTextarea").value = "";
  saveLocalState();
  renderAllUI();
  patchCloudData({ salesTeam: appState.salesTeam });
  alert(`✅ تم إضافة ${addedCount} سيلز في تيم (${team}) بنجاح!`);
}

function deleteSalesRep(code) {
  const targetCode = formatSalesCode(code);
  if (!confirm(`هل أنت متأكد من حذف السيلز كود (${targetCode})؟`)) return;
  appState.salesTeam = appState.salesTeam.filter(
    (s) => formatSalesCode(s.code) !== targetCode,
  );
  if (currentSelectedSalesCode === targetCode) {
    currentSelectedSalesCode = "";
  }
  saveLocalState();
  renderAllUI();
  patchCloudData({ salesTeam: appState.salesTeam });
}

function filterLogsBySales(code) {
  switchAdminPage("pageClientLogs");
  document.getElementById("logSalesFilter").value = formatSalesCode(code);
  currentLogsPage = 1;
  renderClientLogsTable();
}

function getFilteredReportList() {
  const exh = getActiveExhibition();
  if (!exh) return [];

  const search = toEnglishDigits(
    (document.getElementById("logSearchInput")?.value || "")
      .trim()
      .toLowerCase(),
  );
  const exhFilter =
    document.getElementById("logExhFilter")?.value || "ACTIVE";
  const salesFilter =
    document.getElementById("logSalesFilter")?.value || "ALL";
  const dateFilter = (
    document.getElementById("logDateFilter")?.value || ""
  ).trim();

  const res = [];
  const invs = appState.invitations;
  for (let idx = invs.length - 1; idx >= 0; idx--) {
    const i = invs[idx];
    if (!i) continue;

    if (exhFilter === "ACTIVE" && i.exhibitionId !== exh.id) continue;
    if (
      exhFilter !== "ALL" &&
      exhFilter !== "ACTIVE" &&
      i.exhibitionId !== exhFilter
    )
      continue;

    if (
      salesFilter !== "ALL" &&
      formatSalesCode(i.salesCode) !== formatSalesCode(salesFilter)
    )
      continue;

    if (dateFilter && getInvitationDateYYYYMMDD(i) !== dateFilter)
      continue;

    if (search) {
      const matchName =
        i.clientName && i.clientName.toLowerCase().includes(search);
      const matchPhone =
        i.clientPhone && i.clientPhone.toLowerCase().includes(search);
      const matchSeq = String(i.seqNumber).includes(search);
      const matchSales =
        (i.salesName && i.salesName.toLowerCase().includes(search)) ||
        formatSalesCode(i.salesCode).toLowerCase().includes(search);
      const matchExh =
        i.exhibitionName &&
        i.exhibitionName.toLowerCase().includes(search);

      if (
        !matchName &&
        !matchPhone &&
        !matchSeq &&
        !matchSales &&
        !matchExh
      )
        continue;
    }

    res.push(i);
  }
  return res;
}

function renderClientLogsTable() {
  const tbody = document.getElementById("clientLogsTbody");
  if (!tbody) return;
  tbody.innerHTML = "";

  const exh = getActiveExhibition();
  const exhFilter =
    document.getElementById("logExhFilter")?.value || "ACTIVE";
  const dateFilter = (
    document.getElementById("logDateFilter")?.value || ""
  ).trim();

  const list = getFilteredReportList();

  let headerLabel =
    exhFilter === "ALL"
      ? "كل المعارض"
      : exhFilter === "ACTIVE"
        ? exh.name
        : appState.exhibitions[exhFilter]?.name || exh.name;
  if (dateFilter) {
    headerLabel += ` - يوم ${dateFilter} (${list.length})`;
  } else {
    headerLabel += ` - التوتال (${list.length})`;
  }
  const reportExhNameEl = document.getElementById("reportExhName");
  if (reportExhNameEl) reportExhNameEl.textContent = headerLabel;

  const totalPages = Math.max(1, Math.ceil(list.length / LOGS_PER_PAGE));
  if (currentLogsPage > totalPages) currentLogsPage = totalPages;
  if (currentLogsPage < 1) currentLogsPage = 1;

  const startIdx = (currentLogsPage - 1) * LOGS_PER_PAGE;
  const pageItems = list.slice(startIdx, startIdx + LOGS_PER_PAGE);

  const pageInfoEl = document.getElementById("logsPaginationInfo");
  const prevBtn = document.getElementById("prevLogsPageBtn");
  const nextBtn = document.getElementById("nextLogsPageBtn");

  if (pageInfoEl) {
    pageInfoEl.textContent = `صفحة ${currentLogsPage} من ${totalPages} (الإجمالي: ${list.length})`;
  }
  if (prevBtn) prevBtn.disabled = currentLogsPage <= 1;
  if (nextBtn) nextBtn.disabled = currentLogsPage >= totalPages;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:20px;">لا توجد دعوات مسجلة مطابقة للبحث.</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems
    .map((inv) => {
      const sCode = formatSalesCode(inv.salesCode);
      return `
      <tr>
        <td><strong style="color:#fbbf24;">${escapeHtmlStr(inv.seqNumber)}</strong></td>
        <td style="font-weight:700; color:#fbbf24; white-space:nowrap;">${escapeHtmlStr(inv.exhibitionName || "-")}</td>
        <td style="font-weight:700;">${escapeHtmlStr(inv.clientName)}</td>
        <td dir="ltr" style="text-align:right; font-weight:700; color:var(--primary);">${escapeHtmlStr(inv.clientPhone || "-")}</td>
        <td><span class="badge-code">${escapeHtmlStr(inv.salesName)} (${sCode})</span></td>
        <td style="font-size:0.76rem; color:var(--text-muted); white-space:nowrap;">${escapeHtmlStr(inv.createdAt || "-")}</td>
        <td>
          <div style="display:flex; gap:5px;">
            <button type="button" class="btn btn-success" style="padding:4px 8px; font-size:0.74rem;" title="مشاركة" onclick="shareOldInvitation('${inv.id}')">📲</button>
            <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:0.74rem;" title="تنزيل" onclick="redownloadOldInvitation('${inv.id}')">⬇️</button>
            <button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:0.74rem;" title="حذف فوري" onclick="deleteInvitationRecord('${inv.id}')">🗑️</button>
          </div>
        </td>
      </tr>
    `;
    })
    .join("");
}

async function shareOldInvitation(invId) {
  const inv = appState.invitations.find((i) => i && i.id === invId);
  if (!inv) return;
  if (
    inv.exhibitionId &&
    appState.exhibitions[inv.exhibitionId] &&
    appState.activeExhibitionId !== inv.exhibitionId
  ) {
    appState.activeExhibitionId = inv.exhibitionId;
    await ensureActiveExhibitionTemplateLoaded();
  }
  lastIssuedTicket = inv;
  unlockedDuplicateTicket = null;
  document.getElementById("clientNameInput").value = "";
  document.getElementById("clientPhoneInput").value = "";
  updatePhoneHelperUI("");
  updateDuplicateAlertUI();
  await shareCurrentCanvas(
    `${inv.exhibitionName}_${inv.clientName}_${inv.seqNumber}.png`,
    inv,
  );
}

async function redownloadOldInvitation(invId) {
  const inv = appState.invitations.find((i) => i && i.id === invId);
  if (!inv) return;
  if (
    inv.exhibitionId &&
    appState.exhibitions[inv.exhibitionId] &&
    appState.activeExhibitionId !== inv.exhibitionId
  ) {
    appState.activeExhibitionId = inv.exhibitionId;
    await ensureActiveExhibitionTemplateLoaded();
  }
  lastIssuedTicket = inv;
  unlockedDuplicateTicket = null;
  document.getElementById("clientNameInput").value = "";
  document.getElementById("clientPhoneInput").value = "";
  updatePhoneHelperUI("");
  updateDuplicateAlertUI();
  await downloadCurrentCanvas(
    `${inv.exhibitionName}_${inv.clientName}_${inv.seqNumber}.png`,
    inv,
  );
}

async function deleteInvitationRecord(invId) {
  if (!confirm("هل تريد حذف هذه الدعوة فوراً من السجل؟")) return;
  await syncFromCloud(false, false);
  appState.invitations = appState.invitations.filter(
    (i) => i && i.id !== invId,
  );
  nextCloudInvitationIndex = appState.invitations.length;
  await saveLocalState();
  renderAllUI();
  await patchCloudData({ invitations: appState.invitations });
}

function copyWhatsAppReport() {
  const exh = getActiveExhibition();
  const list = getFilteredReportList();
  const exhFilter =
    document.getElementById("logExhFilter")?.value || "ACTIVE";
  const dateFilter = (
    document.getElementById("logDateFilter")?.value || ""
  ).trim();
  const salesFilter = document.getElementById("logSalesFilter").value;
  const salesObj = appState.salesTeam.find(
    (s) => formatSalesCode(s.code) === formatSalesCode(salesFilter),
  );

  const exhTitle =
    exhFilter === "ALL"
      ? "كل المعارض"
      : exhFilter === "ACTIVE"
        ? exh.name
        : appState.exhibitions[exhFilter]?.name || exh.name;
  const titleName = salesObj
    ? `للسيلز: ${salesObj.name} (${formatSalesCode(salesObj.code)})`
    : "لكل السيلز";
  const dateTitle = dateFilter
    ? `ليوم: ${dateFilter}`
    : "من أول المعرض (التوتال)";

  if (list.length === 0) {
    alert("لا توجد بيانات لنسخها!");
    return;
  }

  let text = `📊 *تقرير دعوات (${exhTitle}) - ${titleName}*\n`;
  text += `🗓️ *الفترة:* ${dateTitle}\n`;
  text += `إجمالي الدعوات: *${list.length}* عميل\n`;
  text += `--------------------------\n`;
  text += `🎫 *قائمة العملاء وأرقامهم:*\n`;
  list.forEach((i) => {
    const exhTag = exhFilter === "ALL" ? `[${i.exhibitionName}] ` : "";
    text += `${i.seqNumber} | ${exhTag}${i.clientName} (${i.clientPhone}) - ${i.salesName} (${formatSalesCode(i.salesCode)})\n`;
  });

  navigator.clipboard.writeText(text).then(() => {
    alert("✅ تم نسخ التقرير المخصص بنجاح!");
  });
}

function handleTemplateUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = async function () {
      const offCanvas = document.createElement("canvas");
      const maxDim = 1080;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      offCanvas.width = w;
      offCanvas.height = h;
      const offCtx = offCanvas.getContext("2d");
      offCtx.drawImage(img, 0, 0, w, h);

      const compressedDataUrl = offCanvas.toDataURL("image/jpeg", 0.78);
      const exh = getActiveExhibition();
      exh.templateDataUrl = compressedDataUrl;
      exh.hasTemplate = true;
      checkedCloudTemplatesMap[exh.id] = true;

      await idbSet(IDB_STORE_TEMPLATES, exh.id, compressedDataUrl);
      await pushActiveExhibitionToCloud();
      await loadActiveExhibitionTemplateAsync();
      alert("✅ تم رفع القالب وحفظه بالسحابة بنجاح!");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function updateTemplatePlacement() {
  const exh = getActiveExhibition();
  if (!exh) return;

  exh.nameY = Number(document.getElementById("nameYRange").value);
  exh.nameX = Number(document.getElementById("nameXRange").value);
  exh.nameSize = Number(document.getElementById("nameSizeRange").value);
  exh.nameBoxWidth = Number(
    document.getElementById("nameBoxWidthRange").value,
  );
  exh.nameColor = document.getElementById("nameColorPicker").value;

  exh.codeY = Number(document.getElementById("codeYRange").value);
  exh.codeX = Number(document.getElementById("codeXRange").value);
  exh.codeSize = Number(document.getElementById("codeSizeRange").value);
  exh.codeColor = document.getElementById("codeColorPicker").value;

  syncSlidersFromExhibition(exh);
  scheduleRenderAllCanvases();
}

async function saveExhibitionSettings() {
  const exh = getActiveExhibition();
  if (!exh) return;

  const newSeq = parseInt(
    document.getElementById("adminNextSeqInput").value,
    10,
  );
  if (!isNaN(newSeq) && newSeq > 0) {
    exh.nextSeq = newSeq;
  }

  await pushActiveExhibitionToCloud();
  renderAllUI();
  alert("✅ تم حفظ المقاسات في السحابة!");
}

async function addNewExhibition() {
  const input = document.getElementById("newExhNameInput");
  const name = (input.value || "").trim();
  if (!name) {
    alert("اكتب اسم المعرض أولاً!");
    return;
  }

  const id = "exh_" + Date.now();
  appState.exhibitions[id] = {
    id,
    name,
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
  };
  appState.activeExhibitionId = id;
  input.value = "";

  await saveLocalState();
  renderAllUI();
  await pushActiveExhibitionToCloud();
  alert(`✅ تم إضافة (${name}) بنجاح!`);
}

async function deleteCurrentExhibition() {
  const exh = getActiveExhibition();
  if (!exh) return;
  await deleteExhibitionById(exh.id);
}

async function saveCloudAndSecuritySettings() {
  const newUrl = cleanFirebaseUrl(
    document.getElementById("firebaseUrlInput").value,
  );

  if (newUrl) appState.firebaseUrl = newUrl;

  await patchCloudData({
    exhibitionsMeta: getExhibitionsMetadataOnly(),
  });
  alert("✅ تم حفظ رابط السحابة بنجاح!");
}

// ================= النسخ الاحتياطي الكامل واستعادته =================
function downloadFullBackupJSON() {
  const backupObj = {
    salesTeam: appState.salesTeam,
    exhibitions: appState.exhibitions,
    exhibitionsMeta: getExhibitionsMetadataOnly(),
    invitations: appState.invitations,
    minRequiredVersion: APP_BUILD_VERSION,
    lastUpdated: Date.now(),
    configUpdated: Date.now(),
  };
  const jsonStr = JSON.stringify(backupObj, null, 2);
  const blob = new Blob([jsonStr], {
    type: "application/json;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Balmeter_VIP_Backup_${getLocalYYYYMMDD(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function restoreFullBackupJSON(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function (e) {
    try {
      const parsed = JSON.parse(e.target.result);
      const dataToMerge = parsed.balmeter_vip_system || parsed;
      if (!dataToMerge || typeof dataToMerge !== "object") {
        throw new Error("Invalid backup file");
      }
      if (
        !confirm(
          "هل تريد استعادة هذه النسخة الاحتياطية ورفعها إلى السحابة الحالية؟",
        )
      ) {
        return;
      }
      mergeState(dataToMerge);
      await saveLocalState();
      renderAllUI();
      const ok = await pushFullStateToCloud();
      if (ok) {
        alert("✅ تم استعادة النسخة الاحتياطية ورفعها للسحابة بنجاح!");
      } else {
        alert(
          "⚠️ تم استعادة النسخة على الجهاز، ولكن تعذر رفعها للسحابة حالياً.",
        );
      }
    } catch (err) {
      alert("❌ ملف النسخة الاحتياطية غير صالح!");
    }
  };
  reader.readAsText(file);
}
    

// ================= تشغيل التطبيق بعد تحميل كافة الملفات =================
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startApplication);
} else {
  startApplication();
}
