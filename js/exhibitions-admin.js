/* ADMIN */
function switchAdminTab(tabId, btnEl) {
  if (tabId === "admTabSettings" && !settingsUnlocked) {
    openPasswordModal("SETTINGS_TAB");
    return;
  }
  document
    .querySelectorAll(".adm-subtab")
    .forEach((el) => (el.style.display = "none"));
  document
    .querySelectorAll(".admin-tab-btn")
    .forEach((el) => el.classList.remove("active"));
  const target = document.getElementById(tabId);
  if (target) target.style.display = "block";
  if (btnEl) {
    btnEl.classList.add("active");
  } else {
    const matchingBtn = document.querySelector(
      `.admin-tab-btn[data-tab="${tabId}"]`
    );
    if (matchingBtn) matchingBtn.classList.add("active");
  }
  renderAdminDashboard();
}

function resetAdminPagesAndRender() {
  admRadarPage = 1;
  admAbsentPage = 1;
  renderAdminDashboard();
}

function getAllEffectiveSalesReps() {
  const map = new Map();
  sortSalesTeam(appState.salesTeam).forEach((s) => {
    map.set(formatSalesCode(s.code), {
      code: formatSalesCode(s.code),
      name: s.name,
      hideInSitting: Boolean(s.hideInSitting),
    });
  });
  appState.invitations.forEach((i) => {
    if (i && i.salesCode) {
      const c = formatSalesCode(i.salesCode);
      if (!map.has(c))
        map.set(c, { code: c, name: i.salesName || c, hideInSitting: false });
    }
  });
  getCheckinsArray().forEach((chk) => {
    if (chk.firstSplitCode && chk.firstSplitCode !== "COMPANY") {
      const c = formatSalesCode(chk.firstSplitCode);
      if (!map.has(c))
        map.set(c, {
          code: c,
          name: chk.firstSplitName || c,
          hideInSitting: false,
        });
    }
    getSittingsArray(chk).forEach((sit) => {
      if (sit.salesCode) {
        const c = formatSalesCode(sit.salesCode);
        if (!map.has(c))
          map.set(c, {
            code: c,
            name: sit.salesName || c,
            hideInSitting: false,
          });
      }
    });
  });
  return [
    ...Array.from(map.values()),
    { code: "COMPANY", name: "🏢 عميل شركة مباشر", hideInSitting: true },
  ];
}

function populateAdminFilterDropdowns() {
  const exhSel = document.getElementById("excelExhFilter");
  const dateSel = document.getElementById("excelDateFilter");
  const salesSel = document.getElementById("excelSalesFilter");
  const centerSalesSel = document.getElementById("excelCenterSalesSelect");
  if (!exhSel || !dateSel || !salesSel) return;

  const prevExh = exhSel.value || appState.activeExhibitionId;
  const prevDate = dateSel.value || "ALL";
  const prevSales = salesSel.value || "ALL";

  exhSel.innerHTML = `<option value="ALL">🌍 كل المعارض مجمعة</option>`;
  Object.values(appState.exhibitionsMeta).forEach((ex) => {
    const opt = document.createElement("option");
    opt.value = ex.id;
    opt.textContent = `📍 ${ex.name}`;
    exhSel.appendChild(opt);
  });
  exhSel.value =
    prevExh === "ALL" || appState.exhibitionsMeta[prevExh]
      ? prevExh
      : appState.activeExhibitionId;

  const datesSet = new Set([getTodayIsoDate()]);
  getCheckinsArray().forEach((c) => datesSet.add(extractIsoDateFromCheckin(c)));
  const sortedDates = Array.from(datesSet).sort().reverse();
  dateSel.innerHTML = `<option value="ALL">📅 كل الأيام والتواريخ</option>`;
  sortedDates.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = `📅 يوم: ${d}`;
    dateSel.appendChild(opt);
  });
  if (sortedDates.includes(prevDate) || prevDate === "ALL") dateSel.value = prevDate;

  const allReps = getAllEffectiveSalesReps();
  salesSel.innerHTML = `<option value="ALL">👥 المجمع لكل السيلز (الجميع)</option>`;
  if (centerSalesSel)
    centerSalesSel.innerHTML = `<option value="ALL">-- أو اختر سيلز محدد ليخرج تقريره لوحده --</option>`;
  allReps.forEach((rep) => {
    const label = `👤 ${rep.name} (${rep.code === "COMPANY" ? "شركة" : rep.code})`;
    const opt = document.createElement("option");
    opt.value = rep.code;
    opt.textContent = label;
    salesSel.appendChild(opt);
    if (centerSalesSel) {
      const opt2 = document.createElement("option");
      opt2.value = rep.code;
      opt2.textContent = label;
      centerSalesSel.appendChild(opt2);
    }
  });
  salesSel.value = prevSales;
  if (centerSalesSel) centerSalesSel.value = prevSales;
}

function onAdminFilterChange() {
  const exVal = document.getElementById("excelExhFilter").value;
  if (exVal && exVal !== "ALL" && appState.exhibitionsMeta[exVal]) {
    appState.activeExhibitionId = exVal;
    saveActiveModeToLocal();
  }
  admRadarPage = 1;
  admAbsentPage = 1;
  renderAllUI();
}

function onGlobalSalesFilterChange() {
  const val = document.getElementById("excelSalesFilter").value;
  const centerSel = document.getElementById("excelCenterSalesSelect");
  if (centerSel) centerSel.value = val;
  admRadarPage = 1;
  admAbsentPage = 1;
  updateExcelCenterScopeButtonsUI(val);
  renderAdminDashboard();
}

function matchesExhibitionScope(item, exhFilter) {
  if (exhFilter === "ALL") return true;
  const targetExh = appState.exhibitionsMeta[exhFilter];
  if (!targetExh) return item.exhibitionId === exhFilter;
  return (
    item.exhibitionId === targetExh.id ||
    (item.exhibitionName &&
      item.exhibitionName.trim() === targetExh.name.trim())
  );
}

function getAdminFilteredCheckins(dealsOnly = false) {
  const exhFilter =
    document.getElementById("excelExhFilter")?.value ||
    appState.activeExhibitionId;
  const dateFilter =
    document.getElementById("excelDateFilter")?.value || "ALL";
  const salesFilter =
    document.getElementById("excelSalesFilter")?.value || "ALL";
  const statusFilter =
    document.getElementById("admStatusFilter")?.value || "ALL";
  const search = toEnglishDigits(
    document.getElementById("admRadarSearch")?.value || ""
  )
    .trim()
    .toLowerCase();

  return getCheckinsArray()
    .filter((c) => matchesExhibitionScope(c, exhFilter))
    .filter(
      (c) => dateFilter === "ALL" || extractIsoDateFromCheckin(c) === dateFilter
    )
    .filter((c) => {
      if (salesFilter === "ALL") return true;
      const isFirst = formatSalesCode(c.firstSplitCode) === salesFilter;
      const isOrig = formatSalesCode(c.originalSalesCode) === salesFilter;
      const isSecond = getSittingsArray(c).some(
        (s) => formatSalesCode(s.salesCode) === salesFilter
      );
      return isFirst || isOrig || isSecond;
    })
    .filter((c) => {
      const sits = getSittingsArray(c);
      if (dealsOnly) {
        return sits.some(
          (s) =>
            s.status === "💰 اشترى (تعاقد)" || s.status === "💳 دفع حجز"
        );
      }
      if (statusFilter === "ALL") return true;
      if (statusFilter === "NO_SITTING") return sits.length === 0;
      if (statusFilter === "LIVE_NOW")
        return sits.some((s) => s.status === "🟢 قاعد مع العميل حالياً");
      return sits.some((s) => s.status === statusFilter);
    })
    .filter((c) => {
      if (!search) return true;
      const sitsStr = getSittingsArray(c)
        .map(
          (s) =>
            `${s.salesName} ${s.salesCode} ${s.notes || ""} ${s.project || ""}`
        )
        .join(" ")
        .toLowerCase();
      return (
        (c.clientName || "").toLowerCase().includes(search) ||
        String(c.seqNumber).toLowerCase().includes(search) ||
        String(c.clientPhone).includes(search) ||
        (c.firstSplitName || "").toLowerCase().includes(search) ||
        sitsStr.includes(search)
      );
    })
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

function getAdminFilteredNotAttendedInvitations(ignoreTextSearch = false) {
  const exhFilter =
    document.getElementById("excelExhFilter")?.value ||
    appState.activeExhibitionId;
  const salesFilter =
    document.getElementById("excelSalesFilter")?.value || "ALL";
  const search = ignoreTextSearch
    ? ""
    : toEnglishDigits(
        document.getElementById("admAbsentSearch")?.value || ""
      )
        .trim()
        .toLowerCase();

  const attendedSeqSet = new Set();
  const attendedPhoneSet = new Set();
  getCheckinsArray().forEach((c) => {
    if (!c || !matchesExhibitionScope(c, exhFilter)) return;
    if (c.seqNumber && String(c.seqNumber) !== "مباشر") {
      attendedSeqSet.add(`${c.exhibitionId}_${String(c.seqNumber).trim()}`);
      attendedSeqSet.add(`ANY_${String(c.seqNumber).trim()}`);
    }
    const normP = normalizePhone(c.clientPhone);
    if (normP && normP.length >= 10) {
      attendedPhoneSet.add(`${c.exhibitionId}_${normP}`);
      attendedPhoneSet.add(`ANY_${normP}`);
    }
  });

  return appState.invitations
    .filter((inv) => inv && matchesExhibitionScope(inv, exhFilter))
    .filter((inv) => {
      if (salesFilter !== "ALL" && formatSalesCode(inv.salesCode) !== salesFilter)
        return false;
      const seqKey = `${inv.exhibitionId}_${String(inv.seqNumber).trim()}`;
      const phoneNorm = normalizePhone(inv.clientPhone);
      const phoneKey = `${inv.exhibitionId}_${phoneNorm}`;
      return !(
        attendedSeqSet.has(seqKey) ||
        (exhFilter !== "ALL" &&
          attendedSeqSet.has(`ANY_${String(inv.seqNumber).trim()}`)) ||
        (phoneNorm.length >= 10 &&
          (attendedPhoneSet.has(phoneKey) ||
            (exhFilter !== "ALL" && attendedPhoneSet.has(`ANY_${phoneNorm}`))))
      );
    })
    .filter((inv) => {
      if (!search) return true;
      return (
        (inv.clientName || "").toLowerCase().includes(search) ||
        String(inv.seqNumber).toLowerCase().includes(search) ||
        String(inv.clientPhone || "").includes(search) ||
        (inv.salesName || "").toLowerCase().includes(search) ||
        formatSalesCode(inv.salesCode).toLowerCase().includes(search)
      );
    })
    .sort((a, b) => (Number(a.seqNumber) || 0) - (Number(b.seqNumber) || 0));
}

function renderAdminDashboard() {
  populateAdminFilterDropdowns();
  const exhFilter =
    document.getElementById("excelExhFilter")?.value ||
    appState.activeExhibitionId;
  const dateFilter =
    document.getElementById("excelDateFilter")?.value || "ALL";
  const salesFilter =
    document.getElementById("excelSalesFilter")?.value || "ALL";

  const allCheckins = getCheckinsArray();
  const scopeInvs = appState.invitations.filter(
    (i) =>
      i &&
      matchesExhibitionScope(i, exhFilter) &&
      (salesFilter === "ALL" || formatSalesCode(i.salesCode) === salesFilter)
  );
  const scopeCheckins = allCheckins.filter(
    (c) =>
      matchesExhibitionScope(c, exhFilter) &&
      (dateFilter === "ALL" || extractIsoDateFromCheckin(c) === dateFilter)
  );
  const notAttendedList = getAdminFilteredNotAttendedInvitations(true);

  let sittingNow = 0,
    completedSittings = 0,
    deals = 0,
    followups = 0;
  scopeCheckins.forEach((c) => {
    getSittingsArray(c).forEach((s) => {
      if (s.status === "🟢 قاعد مع العميل حالياً") sittingNow++;
      else completedSittings++;
      if (s.status === "💰 اشترى (تعاقد)" || s.status === "💳 دفع حجز")
        deals++;
      if (
        [
          "🔥 مهتم وعاوز متابعة",
          "🏢 مهتم بمشروع آخر",
          "📅 تواصل لاحقاً",
        ].includes(s.status)
      )
        followups++;
    });
  });

  document.getElementById("admKpiInvitations").textContent = scopeInvs.length;
  document.getElementById("admKpiAttended").textContent = scopeCheckins.length;
  document.getElementById("admKpiNotAttended").textContent =
    notAttendedList.length;
  document.getElementById("admKpiSittingNow").textContent = sittingNow;
  document.getElementById("admKpiTotalSittings").textContent =
    completedSittings;
  document.getElementById("admKpiDeals").textContent = deals;
  document.getElementById("admKpiFollowups").textContent = followups;

  renderAdminRadarTable();
  renderAdminNotAttendedTable();
  renderAdminDealsTable();
  renderAdminExcelCenterSummary();
  renderAdminSalesStatsTable(exhFilter, scopeCheckins, allCheckins);
  renderAdminSettingsTab();
}

function changeAdminRadarPage(delta) {
  admRadarPage += delta;
  renderAdminRadarTable();
}

function renderAdminRadarTable() {
  const tbody = document.getElementById("admRadarTbody");
  if (!tbody) return;
  const list = getAdminFilteredCheckins();
  document.getElementById("admRadarCount").textContent = list.length;
  const totalPages = Math.max(1, Math.ceil(list.length / ADMIN_PAGE_SIZE));
  if (admRadarPage > totalPages) admRadarPage = totalPages;
  if (admRadarPage < 1) admRadarPage = 1;
  const startIdx = (admRadarPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = list.slice(startIdx, startIdx + ADMIN_PAGE_SIZE);

  document.getElementById(
    "admRadarPageInfo"
  ).textContent = `صفحة ${admRadarPage} من ${totalPages} (إجمالي: ${list.length})`;
  document.getElementById("admRadarPrevBtn").disabled = admRadarPage <= 1;
  document.getElementById("admRadarNextBtn").disabled =
    admRadarPage >= totalPages;

  tbody.innerHTML = "";
  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">لا توجد سجلات.</td></tr>`;
    return;
  }

  pageItems.forEach((c) => {
    const sits = getSittingsArray(c);
    const commInfo = buildClearCommissionBreakdown(c);
    const sittingsHTML =
      sits.length > 0
        ? sits
            .map((s, idx) => {
              const isLive = s.status === "🟢 قاعد مع العميل حالياً";
              return `<div class="history-sitting-card ${isLive ? "live-now" : ""}" style="margin-bottom:6px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;"><strong>${idx + 1}. 💼 يستحقه: ${s.salesName} (${s.salesCode})</strong><span class="${isLive ? "badge-live" : "badge-gold"}">${s.status}</span></div>
                ${s.project ? `<div style="font-size:0.8rem; color:#6ee7b7; margin-top:4px;">🏢 المشروع: ${s.project} | المساحة: ${s.area}</div>` : ""}
                <div style="font-size:0.82rem; color:#fde68a; margin-top:4px; font-weight:700;">💬 الرأي: ${s.notes || "جاري الجلسة الآن..."}</div>
              </div>`;
            })
            .join("")
        : `<span style="color:var(--gold); font-weight:800; font-size:0.8rem;">⏳ في الانتظار</span>`;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong style="color:var(--gold); font-size:0.98rem;">#${c.seqNumber}</strong><div style="font-size:0.74rem; color:var(--text-muted); margin-top:2px;">📅 ${extractIsoDateFromCheckin(c)} | 🕒 ${c.attendedAt || ""}</div></td>
      <td><div style="font-weight:900; font-size:0.94rem; color:#fff;">${c.clientName}</div><div dir="ltr" style="text-align:right; color:var(--primary); font-weight:800; font-size:0.84rem;">${c.clientPhone}</div></td>
      <td style="min-width:280px;"><div class="comm-detail-box"><div style="margin-bottom:4px;">🎫 <strong>أصل العميل:</strong> <span style="color:#e2e8f0;">${commInfo.originText}</span></div><div style="margin-bottom:4px;">💰 <strong>النص الأول:</strong> <span class="badge-code">${commInfo.firstHalfHolder}</span></div><div style="font-size:0.76rem; color:var(--gold); font-weight:700;">📌 <strong>السبب:</strong> ${commInfo.firstHalfReason}</div></div></td>
      <td style="font-size:0.79rem; line-height:1.6;"><div>📍 ${c.interestedArea || "-"}</div><div>🏢 ${c.investmentType || "-"}</div><div>⚙️ ${c.preferredSystem || "-"}</div>${c.receptionNotes ? `<div style="color:var(--gold);">📝 ${c.receptionNotes}</div>` : ""}</td>
      <td style="min-width:280px;">${sittingsHTML}</td>
      <td><div style="display:flex; flex-direction:column; gap:6px;"><button class="btn btn-outline" style="padding:5px 10px; font-size:0.75rem; border-color:var(--primary); color:var(--primary);" onclick="openEditCheckinModal('${c.id}')">✏️ تعديل</button><button class="btn btn-danger" style="padding:5px 10px; font-size:0.75rem;" onclick="adminDeleteCheckin('${c.id}')">🗑️ حذف</button></div></td>
    `;
    tbody.appendChild(tr);
  });
}

async function adminDeleteCheckin(checkinId) {
  const chk = appState.checkinsMap[checkinId];
  if (!chk) return;
  if (
    !confirm(
      `هل أنت متأكد من حذف سجل العميل (${chk.clientName} #${chk.seqNumber}) نهائياً من السحابة؟`
    )
  )
    return;
  const base = cleanBaseUrl();
  const now = Date.now();
  try {
    await fetchWithRetry(
      `${base}/balmeter_vip_reception_db/checkins/${checkinId}.json`,
      { method: "DELETE" },
      2
    );
    await fetch(`${base}/balmeter_vip_reception_db/lastUpdated.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(now),
    });
    delete appState.checkinsMap[checkinId];
    appState.lastReceptionCloudTs = now;
    renderAdminDashboard();
    alert("✅ تم حذف السجل من السحابة.");
  } catch (e) {
    alert("❌ تعذر الحذف من السحابة.");
  }
}

function openEditCheckinModal(checkinId) {
  const chk = appState.checkinsMap[checkinId];
  if (!chk) return;
  document.getElementById("editCheckinIdInput").value = chk.id;
  document.getElementById("editClientNameInput").value = chk.clientName || "";
  document.getElementById("editClientPhoneInput").value = chk.clientPhone || "";
  document.getElementById("editFirstSplitTypeInput").value =
    chk.firstSplitType || "";
  document.getElementById("editRecNotesInput").value = chk.receptionNotes || "";
  const sel = document.getElementById("editFirstSplitSelect");
  sel.innerHTML = "";
  getAllEffectiveSalesReps().forEach((rep) => {
    const opt = document.createElement("option");
    opt.value = rep.code;
    opt.textContent =
      rep.code === "COMPANY"
        ? "🏢 عميل شركة مباشر"
        : `${rep.name} (كود: ${rep.code})`;
    sel.appendChild(opt);
  });
  sel.value = formatSalesCode(chk.firstSplitCode || "COMPANY");
  document.getElementById("editCheckinModal").style.display = "flex";
}

function closeEditCheckinModal() {
  document.getElementById("editCheckinModal").style.display = "none";
}

async function saveAdminEditedCheckin() {
  const id = document.getElementById("editCheckinIdInput").value;
  const chk = appState.checkinsMap[id];
  if (!chk) return;
  const newName = (document.getElementById("editClientNameInput").value || "").trim();
  const newPhone = normalizePhone(
    document.getElementById("editClientPhoneInput").value || ""
  );
  const newSplitCode = formatSalesCode(
    document.getElementById("editFirstSplitSelect").value
  );
  const newSplitType = (
    document.getElementById("editFirstSplitTypeInput").value || ""
  ).trim();
  const newRecNotes = (
    document.getElementById("editRecNotesInput").value || ""
  ).trim();
  if (!newName || !newPhone) {
    alert("⚠️ اسم العميل ورقم التليفون مطلوبان!");
    return;
  }

  let newSplitName = "عميل شركة";
  if (newSplitCode !== "COMPANY") {
    const repObj = getAllEffectiveSalesReps().find(
      (r) => r.code === newSplitCode
    );
    newSplitName = repObj ? repObj.name : newSplitCode;
  }
  const updatedCheckin = {
    ...chk,
    clientName: newName,
    clientPhone: newPhone,
    firstSplitCode: newSplitCode,
    firstSplitName: newSplitName,
    firstSplitType:
      newSplitType ||
      (newSplitCode === "COMPANY" ? "عميل شركة" : "تعديل بواسطة الإدارة"),
    receptionNotes: newRecNotes,
  };

  const btn = document.getElementById("saveEditCheckinBtn");
  btn.disabled = true;
  btn.textContent = "⏳ جاري الحفظ...";
  try {
    const ok = await pushSingleCheckinToCloudStrict(updatedCheckin, null);
    if (!ok) {
      alert("❌ تعذر حفظ التعديل في السحابة!");
      return;
    }
    closeEditCheckinModal();
    renderAdminDashboard();
    alert("✅ تم التعديل بالسحابة بنجاح!");
  } finally {
    btn.disabled = false;
    btn.textContent = "💾 حفظ التعديل بالسحابة";
  }
}

function changeAdminAbsentPage(delta) {
  admAbsentPage += delta;
  renderAdminNotAttendedTable();
}

function renderAdminNotAttendedTable() {
  const tbody = document.getElementById("admAbsentTbody");
  if (!tbody) return;
  const absentList = getAdminFilteredNotAttendedInvitations(false);
  document.getElementById("admAbsentCount").textContent = absentList.length;

  const totalPages = Math.max(
    1,
    Math.ceil(absentList.length / ADMIN_PAGE_SIZE)
  );
  if (admAbsentPage > totalPages) admAbsentPage = totalPages;
  if (admAbsentPage < 1) admAbsentPage = 1;
  const startIdx = (admAbsentPage - 1) * ADMIN_PAGE_SIZE;
  const pageItems = absentList.slice(startIdx, startIdx + ADMIN_PAGE_SIZE);

  document.getElementById(
    "admAbsentPageInfo"
  ).textContent = `صفحة ${admAbsentPage} من ${totalPages} (إجمالي الغائبين: ${absentList.length})`;
  document.getElementById("admAbsentPrevBtn").disabled = admAbsentPage <= 1;
  document.getElementById("admAbsentNextBtn").disabled =
    admAbsentPage >= totalPages;

  tbody.innerHTML = "";
  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--success); font-weight:800;">🎉 لا يوجد عملاء غائبين!</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems
    .map((inv) => {
      const sCode = formatSalesCode(inv.salesCode);
      const cleanPhone = normalizePhone(inv.clientPhone || "");
      return `<tr><td><strong style="color:var(--gold); font-size:0.96rem;">#${inv.seqNumber}</strong></td><td style="color:var(--primary); font-weight:800;">${inv.exhibitionName || "-"}</td><td style="font-weight:900; color:#fff; font-size:0.92rem;">${inv.clientName}</td><td dir="ltr" style="text-align:right;"><a href="tel:${cleanPhone}" style="color:#38bdf8; font-weight:900; text-decoration:none;">📞 ${inv.clientPhone || "-"}</a></td><td><span class="badge-code">${inv.salesName} (${sCode})</span></td><td style="font-size:0.78rem; color:var(--text-muted);">${inv.createdAt || "-"}</td><td><span class="badge-danger">❌ لم يحضر</span></td></tr>`;
    })
    .join("");
}

function renderAdminDealsTable() {
  const tbody = document.getElementById("admDealsTbody");
  if (!tbody) return;
  const list = getAdminFilteredCheckins(true);
  let dealRowsCount = 0;
  tbody.innerHTML = "";

  list.forEach((c) => {
    const sits = getSittingsArray(c).filter(
      (s) => s.status === "💰 اشترى (تعاقد)" || s.status === "💳 دفع حجز"
    );
    sits.forEach((s) => {
      dealRowsCount++;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong style="color:var(--gold);">#${c.seqNumber}</strong><br><span style="font-size:0.75rem; color:var(--text-muted);">${extractIsoDateFromCheckin(c)}</span></td>
        <td><strong style="color:#fff;">${c.clientName}</strong><br><span dir="ltr" style="color:var(--primary); font-size:0.8rem;">${c.clientPhone}</span></td>
        <td><span class="${s.status.includes("اشترى") ? "badge-success" : "badge-gold"}">${s.status}</span></td>
        <td><strong style="color:#6ee7b7;">المشروع: ${s.project || "-"}</strong><br><span style="color:#e2e8f0; font-size:0.8rem;">المساحة: ${s.area || "-"}</span></td>
        <td><span class="badge-code">${c.firstSplitName} (${c.firstSplitCode})</span></td>
        <td><span class="badge-gold">${s.salesName} (${s.salesCode})</span></td>
      `;
      tbody.appendChild(tr);
    });
  });

  document.getElementById("admDealsCount").textContent = dealRowsCount;
  if (dealRowsCount === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">لا توجد مبيعات أو حجوزات مطابقة للفلاتر.</td></tr>`;
  }
}

function selectExcelCenterType(typeKey) {
  selectedExcelCenterType = typeKey;
  [
    "ABSENT",
    "ATTENDED",
    "DEALS",
    "ALL_INVITATIONS",
    "SALES_SUMMARY",
  ].forEach((k) => {
    const card = document.getElementById("excelCard_" + k);
    if (card) card.className = "excel-type-card" + (k === typeKey ? " active" : "");
  });
  renderAdminExcelCenterSummary();
}

function setExcelCenterSalesScope(salesVal) {
  const globalSalesSel = document.getElementById("excelSalesFilter");
  const centerSalesSel = document.getElementById("excelCenterSalesSelect");
  if (globalSalesSel) globalSalesSel.value = salesVal;
  if (centerSalesSel) centerSalesSel.value = salesVal;
  admRadarPage = 1;
  admAbsentPage = 1;
  updateExcelCenterScopeButtonsUI(salesVal);
  renderAdminDashboard();
}

function updateExcelCenterScopeButtonsUI(salesVal) {
  const allBtn = document.getElementById("excelScopeAllSalesBtn");
  if (allBtn)
    allBtn.className = salesVal === "ALL" ? "btn btn-gold" : "btn btn-outline";
}

function renderAdminExcelCenterSummary() {
  const exhFilter =
    document.getElementById("excelExhFilter")?.value ||
    appState.activeExhibitionId;
  const salesFilter =
    document.getElementById("excelSalesFilter")?.value || "ALL";

  const absentList = getAdminFilteredNotAttendedInvitations(true);
  const attendedList = getAdminFilteredCheckins();
  const dealsList = getAdminFilteredCheckins(true);
  const allInvsList = appState.invitations.filter(
    (inv) =>
      inv &&
      matchesExhibitionScope(inv, exhFilter) &&
      (salesFilter === "ALL" || formatSalesCode(inv.salesCode) === salesFilter)
  );
  const allReps = getAllEffectiveSalesReps().filter(
    (r) => salesFilter === "ALL" || r.code === salesFilter
  );

  document.getElementById("excelBadgeCount_ABSENT").textContent =
    absentList.length;
  document.getElementById("excelBadgeCount_ATTENDED").textContent =
    attendedList.length;
  document.getElementById("excelBadgeCount_DEALS").textContent =
    dealsList.length;
  document.getElementById("excelBadgeCount_ALL_INVITATIONS").textContent =
    allInvsList.length;
  document.getElementById("excelBadgeCount_SALES_SUMMARY").textContent =
    allReps.length;

  const previewBox = document.getElementById("excelCenterPreviewSummary");
  if (!previewBox) return;
  const exhName =
    exhFilter === "ALL"
      ? "كل المعارض"
      : appState.exhibitionsMeta[exhFilter]?.name || exhFilter;
  const salesObj = getAllEffectiveSalesReps().find(
    (r) => r.code === salesFilter
  );
  const salesLabel =
    salesFilter === "ALL"
      ? "🌐 الكل مجمع (جميع السيلز)"
      : `👤 السيلز: ${salesObj ? salesObj.name : salesFilter} (${salesFilter})`;

  const labelsMap = {
    ABSENT: ["📵 تقرير الغائبين", `${absentList.length} عميل غائب`],
    ATTENDED: ["✅ تقرير الحاضرين", `${attendedList.length} عميل حاضر`],
    DEALS: ["💰 تقرير المبيعات والحجوزات", `${dealsList.length} عميل`],
    ALL_INVITATIONS: [
      "📋 تقرير كل الدعوات",
      `${allInvsList.length} دعوة`,
    ],
    SALES_SUMMARY: [
      "📈 تقرير ملخص إنجاز السيلز",
      `${allReps.length} سيلز`,
    ],
  };
  const [typeLabel, countLabel] = labelsMap[selectedExcelCenterType] || [
    "",
    "",
  ];
  previewBox.innerHTML = `📄 جاهز للتصدير: <span style="color:var(--gold);">${typeLabel}</span><br>📍 المعرض: <span style="color:var(--primary);">${exhName}</span> &nbsp;|&nbsp; 👥 النطاق: <span style="color:#34d399;">${salesLabel}</span> &nbsp;|&nbsp; 🔢 العدد: <span class="badge-gold">${countLabel}</span>`;
}

function downloadSelectedExcelFromCenter() {
  const map = {
    ABSENT: exportNotAttendedExcel,
    ATTENDED: exportFilteredMasterExcel,
    DEALS: exportDealsExcel,
    ALL_INVITATIONS: exportAllInvitationsWithAttendanceStatusExcel,
    SALES_SUMMARY: exportSalesTeamSummaryExcel,
  };
  if (map[selectedExcelCenterType]) map[selectedExcelCenterType]();
}

function downloadSelectedPDFFromCenter() {
  const map = {
    ABSENT: exportNotAttendedPDF,
    ATTENDED: exportMasterPDF,
    DEALS: exportDealsPDF,
    ALL_INVITATIONS: exportAllInvitationsPDF,
    SALES_SUMMARY: exportSalesTeamSummaryPDF,
  };
  if (map[selectedExcelCenterType]) map[selectedExcelCenterType]();
}

function copySelectedReportWhatsAppFromCenter() {
  const map = {
    ABSENT: copyNotAttendedWhatsAppReport,
    ATTENDED: copyAdminWhatsAppReport,
    ALL_INVITATIONS: copyAllInvitationsStatusWhatsAppReport,
  };
  if (map[selectedExcelCenterType]) map[selectedExcelCenterType]();
  else alert("يرجى استخدام زر PDF أو CSV لهذا النوع من التقارير.");
}

/* PDF A4 LANDSCAPE ENGINE (25 ROWS PER PAGE) */
function printHTMLAsPDF(title, headers, allRows) {
  const CHUNK_SIZE = 25;
  const totalPages = Math.max(1, Math.ceil(allRows.length / CHUNK_SIZE));
  const exhFilter = document.getElementById("excelExhFilter").value;
  const exhName =
    exhFilter === "ALL"
      ? "كل المعارض"
      : appState.exhibitionsMeta[exhFilter]?.name || exhFilter;
  const salesFilter = document.getElementById("excelSalesFilter").value;
  const salesObj = getAllEffectiveSalesReps().find(
    (r) => r.code === salesFilter
  );
  const salesName =
    salesFilter === "ALL"
      ? "الكل مجمع"
      : salesObj
      ? salesObj.name
      : salesFilter;
  const dateStr = getTodayIsoDate();

  let html = "";
  if (allRows.length === 0) {
    html = `<div class="print-page"><div class="print-header"><h2>${title}</h2><div class="meta">📍 المعرض: ${exhName} | 📅 ${dateStr}</div></div><h3 style="text-align:center; padding:30px;">لا توجد بيانات مطابقة</h3></div>`;
  } else {
    for (let i = 0; i < allRows.length; i += CHUNK_SIZE) {
      const chunk = allRows.slice(i, i + CHUNK_SIZE);
      const pageNum = Math.floor(i / CHUNK_SIZE) + 1;
      html += `
        <div class="print-page">
          <div class="print-header">
            <h2>${title}</h2>
            <div class="meta">📍 المعرض: ${exhName} | 👤 السيلز: ${salesName}<br>📅 التاريخ: ${dateStr} | 📄 صفحة ${pageNum} من ${totalPages} | 🔢 إجمالي: ${allRows.length}</div>
          </div>
          <table class="print-table">
            <thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
            <tbody>
              ${chunk
                .map(
                  (row) =>
                    `<tr>${row.map((cell) => `<td>${cell || "-"}</td>`).join("")}</tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }
  }
  document.getElementById("printArea").innerHTML = html;
  window.print();
}

function exportMasterPDF() {
  const list = getAdminFilteredCheckins();
  const headers = [
    "رقم الدعوة",
    "اسم العميل",
    "التليفون",
    "أصل العميل",
    "النص الأول (50%)",
    "الاهتمامات",
    "القرار / النص الثاني والآراء",
  ];
  const rows = list.map((c) => {
    const sits = getSittingsArray(c);
    const commInfo = buildClearCommissionBreakdown(c);
    const sitsSummary =
      sits.length > 0
        ? sits
            .map(
              (s, idx) =>
                `[${idx + 1}] ${s.salesName}: ${s.status}${s.project ? ` (${s.project} - ${s.area})` : ""} - ${s.notes || ""}`
            )
            .join(" | ")
        : "لم يقعد";
    return [
      c.seqNumber,
      c.clientName,
      c.clientPhone,
      commInfo.originText.split("—")[0],
      commInfo.firstHalfHolder,
      `${c.interestedArea} | ${c.investmentType}`,
      sitsSummary,
    ];
  });
  printHTMLAsPDF(
    "تقرير العملاء الحاضرين بالمعرض وتفاصيل الكومشن والآراء",
    headers,
    rows
  );
}

function exportNotAttendedPDF() {
  const list = getAdminFilteredNotAttendedInvitations(false);
  const headers = [
    "م",
    "رقم الدعوة",
    "اسم العميل",
    "رقم التليفون",
    "السيلز صاحب الدعوة",
    "تاريخ الإصدار",
    "الحالة",
  ];
  const rows = list.map((inv, idx) => [
    idx + 1,
    inv.seqNumber,
    inv.clientName,
    inv.clientPhone,
    `${inv.salesName} (${inv.salesCode})`,
    inv.createdAt,
    "لم يحضر",
  ]);
  printHTMLAsPDF("كشف العملاء الغائبين (لم يحضروا المعرض)", headers, rows);
}

function exportDealsPDF() {
  const list = getAdminFilteredCheckins(true);
  const headers = [
    "كود الدعوة",
    "اسم العميل",
    "التليفون",
    "القرار",
    "اسم المشروع",
    "المساحة",
    "50% الأولى",
    "50% الثانية",
  ];
  const rows = [];
  list.forEach((c) => {
    getSittingsArray(c)
      .filter(
        (s) => s.status.includes("اشترى") || s.status.includes("حجز")
      )
      .forEach((s) => {
        rows.push([
          c.seqNumber,
          c.clientName,
          c.clientPhone,
          s.status,
          s.project || "-",
          s.area || "-",
          c.firstSplitName,
          s.salesName,
        ]);
      });
  });
  printHTMLAsPDF("كشف المبيعات والحجوزات الفعلي", headers, rows);
}

function exportAllInvitationsPDF() {
  const exhFilter = document.getElementById("excelExhFilter").value;
  const salesFilter = document.getElementById("excelSalesFilter").value;
  const allCheckins = getCheckinsArray();
  const list = appState.invitations.filter(
    (inv) =>
      inv &&
      matchesExhibitionScope(inv, exhFilter) &&
      (salesFilter === "ALL" || formatSalesCode(inv.salesCode) === salesFilter)
  );
  const headers = [
    "رقم الدعوة",
    "اسم العميل",
    "التليفون",
    "السيلز",
    "حالة الحضور",
    "وقت الحضور",
  ];
  const rows = list.map((inv) => {
    const chk = findMatchingCheckinForInvitation(inv, allCheckins);
    return [
      inv.seqNumber,
      inv.clientName,
      inv.clientPhone,
      inv.salesName,
      chk ? "حضر" : "لم يحضر",
      chk ? chk.attendedAt : "-",
    ];
  });
  printHTMLAsPDF("التقرير الشامل لكل الدعوات", headers, rows);
}

function exportSalesTeamSummaryPDF() {
  const exhFilter = document.getElementById("excelExhFilter").value;
  const dateFilter = document.getElementById("excelDateFilter").value;
  const salesFilter = document.getElementById("excelSalesFilter").value;
  const scopeInvs = appState.invitations.filter(
    (i) => i && matchesExhibitionScope(i, exhFilter)
  );
  const scopeCheckins = getCheckinsArray().filter(
    (c) =>
      matchesExhibitionScope(c, exhFilter) &&
      (dateFilter === "ALL" || extractIsoDateFromCheckin(c) === dateFilter)
  );
  const headers = [
    "السيلز",
    "الدعوات",
    "حضر",
    "غاب",
    "نص أول (50%)",
    "قعدات",
    "بيع/حجز",
    "متابعة",
  ];
  const reps = getAllEffectiveSalesReps().filter(
    (r) => salesFilter === "ALL" || r.code === salesFilter
  );
  const rows = reps.map((rep) => {
    const repInvs =
      rep.code === "COMPANY"
        ? []
        : scopeInvs.filter(
            (i) => formatSalesCode(i.salesCode) === rep.code
          );
    let att = 0,
      abs = 0;
    repInvs.forEach((inv) => {
      if (findMatchingCheckinForInvitation(inv, getCheckinsArray())) att++;
      else abs++;
    });
    const first = scopeCheckins.filter(
      (c) => formatSalesCode(c.firstSplitCode) === rep.code
    ).length;
    let sits = 0,
      deals = 0,
      follow = 0;
    scopeCheckins.forEach((c) => {
      const mySit = getSittingsArray(c).find(
        (s) => formatSalesCode(s.salesCode) === rep.code
      );
      if (mySit) {
        sits++;
        if (
          mySit.status.includes("اشترى") ||
          mySit.status.includes("حجز")
        )
          deals++;
        else if (
          mySit.status.includes("متابعة") ||
          mySit.status.includes("مشروع") ||
          mySit.status.includes("تواصل")
        )
          follow++;
      }
    });
    return [
      rep.name,
      repInvs.length,
      att,
      abs,
      first,
      sits,
      deals,
      follow,
    ];
  });
  printHTMLAsPDF("ملخص أرقام وإنجاز السيلز", headers, rows);
}

/* CSV EXPORTS */
function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return `"${String(val).replace(/"/g, '""')}"`;
}

function downloadCSVFile(csvContent, fileName) {
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function exportFilteredMasterExcel() {
  const list = getAdminFilteredCheckins();
  if (list.length === 0) {
    alert("⚠️ لا توجد بيانات!");
    return;
  }
  const headers = [
    "التاريخ",
    "وقت الدخول",
    "المعرض",
    "كود العميل",
    "اسم العميل",
    "تليفون",
    "أصل العميل",
    "النص الأول (50%)",
    "الاهتمامات",
    "الاستثمار",
    "النظام",
    "ملاحظات الريسبشن",
    "عدد القعدات",
    "ملخص القعدات والآراء",
  ];
  let csv = headers.map(csvEscape).join(",") + "\n";
  list.forEach((c) => {
    const sits = getSittingsArray(c);
    const commInfo = buildClearCommissionBreakdown(c);
    const summary =
      sits.length > 0
        ? sits
            .map(
              (s, idx) =>
                `[${idx + 1}] ${s.salesName}: ${s.status}${s.project ? ` (${s.project} - ${s.area})` : ""} - ${s.notes || ""}`
            )
            .join(" /// ")
        : "لم يقعد";
    csv +=
      [
        extractIsoDateFromCheckin(c),
        c.attendedAt || "",
        c.exhibitionName || "",
        c.seqNumber,
        c.clientName,
        c.clientPhone,
        commInfo.originText,
        commInfo.firstHalfHolder,
        c.interestedArea || "",
        c.investmentType || "",
        c.preferredSystem || "",
        c.receptionNotes || "",
        sits.length,
        summary,
      ]
        .map(csvEscape)
        .join(",") + "\n";
  });
  downloadCSVFile(csv, `شيت_الحاضرين_${getTodayIsoDate()}.csv`);
}

function exportDealsExcel() {
  const list = getAdminFilteredCheckins(true);
  if (list.length === 0) {
    alert("⚠️ لا توجد مبيعات!");
    return;
  }
  const headers = [
    "المعرض",
    "التاريخ",
    "كود العميل",
    "اسم العميل",
    "التليفون",
    "القرار",
    "المشروع",
    "المساحة",
    "النص الأول (50%)",
    "النص الثاني (50%)",
  ];
  let csv = headers.map(csvEscape).join(",") + "\n";
  list.forEach((c) => {
    getSittingsArray(c)
      .filter(
        (s) => s.status.includes("اشترى") || s.status.includes("حجز")
      )
      .forEach((s) => {
        csv +=
          [
            c.exhibitionName,
            extractIsoDateFromCheckin(c),
            c.seqNumber,
            c.clientName,
            c.clientPhone,
            s.status,
            s.project || "",
            s.area || "",
            c.firstSplitName,
            s.salesName,
          ]
            .map(csvEscape)
            .join(",") + "\n";
      });
  });
  downloadCSVFile(csv, `شيت_المبيعات_والحجوزات_${getTodayIsoDate()}.csv`);
}

function exportNotAttendedExcel() {
  const list = getAdminFilteredNotAttendedInvitations(false);
  if (list.length === 0) {
    alert("⚠️ لا يوجد غائبين!");
    return;
  }
  const headers = [
    "كود الدعوة",
    "المعرض",
    "العميل",
    "التليفون",
    "صاحب الدعوة",
    "كود السيلز",
    "تاريخ الإصدار",
  ];
  let csv = headers.map(csvEscape).join(",") + "\n";
  list.forEach((inv) => {
    csv +=
      [
        inv.seqNumber,
        inv.exhibitionName || "",
        inv.clientName || "",
        inv.clientPhone || "",
        inv.salesName || "",
        formatSalesCode(inv.salesCode),
        inv.createdAt || "",
      ]
        .map(csvEscape)
        .join(",") + "\n";
  });
  downloadCSVFile(csv, `شيت_الغائبين_${getTodayIsoDate()}.csv`);
}

function exportAllInvitationsWithAttendanceStatusExcel() {
  const exhFilter = document.getElementById("excelExhFilter").value;
  const salesFilter = document.getElementById("excelSalesFilter").value;
  const allCheckins = getCheckinsArray();
  const list = appState.invitations.filter(
    (inv) =>
      inv &&
      matchesExhibitionScope(inv, exhFilter) &&
      (salesFilter === "ALL" || formatSalesCode(inv.salesCode) === salesFilter)
  );
  const headers = [
    "كود الدعوة",
    "المعرض",
    "العميل",
    "التليفون",
    "صاحب الدعوة",
    "الحالة",
    "وقت الحضور",
  ];
  let csv = headers.map(csvEscape).join(",") + "\n";
  list.forEach((inv) => {
    const chk = findMatchingCheckinForInvitation(inv, allCheckins);
    csv +=
      [
        inv.seqNumber,
        inv.exhibitionName || "",
        inv.clientName || "",
        inv.clientPhone || "",
        inv.salesName || "",
        chk ? "✅ حضر" : "❌ لم يحضر",
        chk ? chk.attendedAt : "-",
      ]
        .map(csvEscape)
        .join(",") + "\n";
  });
  downloadCSVFile(csv, `شيت_حالة_الدعوات_${getTodayIsoDate()}.csv`);
}

function exportSalesTeamSummaryExcel() {
  const exhFilter = document.getElementById("excelExhFilter").value;
  const dateFilter = document.getElementById("excelDateFilter").value;
  const salesFilter = document.getElementById("excelSalesFilter").value;
  const scopeInvs = appState.invitations.filter(
    (i) => i && matchesExhibitionScope(i, exhFilter)
  );
  const scopeCheckins = getCheckinsArray().filter(
    (c) =>
      matchesExhibitionScope(c, exhFilter) &&
      (dateFilter === "ALL" || extractIsoDateFromCheckin(c) === dateFilter)
  );
  const headers = [
    "كود السيلز",
    "الاسم",
    "الدعوات",
    "حضر",
    "غاب",
    "نص أول",
    "قعدات",
    "بيع/حجز",
    "متابعة",
  ];
  let csv = headers.map(csvEscape).join(",") + "\n";
  getAllEffectiveSalesReps()
    .filter((r) => salesFilter === "ALL" || r.code === salesFilter)
    .forEach((rep) => {
      const code = rep.code;
      const repInvs =
        code === "COMPANY"
          ? []
          : scopeInvs.filter(
              (i) => formatSalesCode(i.salesCode) === code
            );
      let att = 0,
        abs = 0;
      repInvs.forEach((inv) => {
        if (findMatchingCheckinForInvitation(inv, getCheckinsArray())) att++;
        else abs++;
      });
      const firstCount = scopeCheckins.filter(
        (c) => formatSalesCode(c.firstSplitCode) === code
      ).length;
      let sitCount = 0,
        deals = 0,
        follow = 0;
      scopeCheckins.forEach((c) => {
        const mySit = getSittingsArray(c).find(
          (s) => formatSalesCode(s.salesCode) === code
        );
        if (mySit) {
          sitCount++;
          if (
            mySit.status.includes("اشترى") ||
            mySit.status.includes("حجز")
          )
            deals++;
          else if (
            mySit.status.includes("متابعة") ||
            mySit.status.includes("مشروع") ||
            mySit.status.includes("تواصل")
          )
            follow++;
        }
      });
      csv +=
        [
          code,
          rep.name,
          repInvs.length,
          att,
          abs,
          firstCount,
          sitCount,
          deals,
          follow,
        ]
          .map(csvEscape)
          .join(",") + "\n";
    });
  downloadCSVFile(csv, `ملخص_إنجاز_السيلز_${getTodayIsoDate()}.csv`);
}

function exportSpecificSalesRepExcel(code) {
  const prev = document.getElementById("excelSalesFilter").value;
  document.getElementById("excelSalesFilter").value = code;
  exportFilteredMasterExcel();
  document.getElementById("excelSalesFilter").value = prev;
}

function copyAdminWhatsAppReport() {
  const list = getAdminFilteredCheckins();
  if (list.length === 0) return;
  let text = `👑 *تقرير رادار الإدارة*\nإجمالي الحاضرين: *${list.length}*\n------------------\n`;
  list.forEach((c) => {
    const sits = getSittingsArray(c);
    const commInfo = buildClearCommissionBreakdown(c);
    const sitsText =
      sits.length > 0
        ? sits.map((s) => `${s.salesName}: ${s.status}`).join(" + ")
        : "لم يقعد";
    text += `🎫 #${c.seqNumber} | *${c.clientName}*\n💰 نص أول: ${commInfo.firstHalfHolder}\n💼 نص تاني: ${sitsText}\n\n`;
  });
  navigator.clipboard
    .writeText(text)
    .then(() => alert("✅ تم النسخ للواتساب!"));
}

function copyNotAttendedWhatsAppReport() {
  const list = getAdminFilteredNotAttendedInvitations(false);
  if (list.length === 0) return;
  let text = `📵 *كشف الغائبين*\nإجمالي: *${list.length}*\n------------------\n`;
  list.forEach((inv, idx) => {
    text += `${idx + 1}. 🎫 #${inv.seqNumber} | *${inv.clientName}* — 📱 ${inv.clientPhone} (${inv.salesName})\n`;
  });
  navigator.clipboard
    .writeText(text)
    .then(() => alert("✅ تم النسخ للواتساب!"));
}

function copyAllInvitationsStatusWhatsAppReport() {
  const list = appState.invitations;
  if (list.length === 0) return;
  let text = `📋 *التقرير الشامل للدعوات*\n------------------\n`;
  list.forEach((inv) => {
    text += `#${inv.seqNumber} | *${inv.clientName}* — ${findMatchingCheckinForInvitation(inv, getCheckinsArray()) ? "✅ حضر" : "❌ غاب"} [${inv.salesName}]\n`;
  });
  navigator.clipboard
    .writeText(text)
    .then(() => alert("✅ تم النسخ للواتساب!"));
}

function renderAdminSalesStatsTable(exhFilter, scopeCheckins, allCheckins) {
  const tbody = document.getElementById("admSalesStatsTbody");
  if (!tbody) return;
  tbody.innerHTML = "";
  const allExhInvs = appState.invitations.filter(
    (i) => i && matchesExhibitionScope(i, exhFilter)
  );
  getAllEffectiveSalesReps().forEach((rep) => {
    const code = rep.code;
    const repInvs =
      code === "COMPANY"
        ? []
        : allExhInvs.filter(
            (i) => formatSalesCode(i.salesCode) === code
          );
    let att = 0,
      abs = 0;
    repInvs.forEach((inv) => {
      if (findMatchingCheckinForInvitation(inv, allCheckins)) att++;
      else abs++;
    });
    const firstCount = scopeCheckins.filter(
      (c) => formatSalesCode(c.firstSplitCode) === code
    ).length;
    let secCount = 0,
      live = 0,
      deals = 0,
      follow = 0;
    scopeCheckins.forEach((c) => {
      const mySit = getSittingsArray(c).find(
        (s) => formatSalesCode(s.salesCode) === code
      );
      if (mySit) {
        secCount++;
        if (mySit.status === "🟢 قاعد مع العميل حالياً") live++;
        if (
          mySit.status.includes("اشترى") ||
          mySit.status.includes("حجز")
        )
          deals++;
        if (
          mySit.status.includes("مهتم") ||
          mySit.status.includes("تواصل")
        )
          follow++;
      }
    });
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="badge-code">${code === "COMPANY" ? "شركة" : code}</span></td>
      <td style="font-weight:900;">${rep.name}</td>
      <td>${code === "COMPANY" ? "-" : rep.hideInSitting ? "🚫 مخفي" : "🟢 ظاهر"}</td>
      <td><strong>${code === "COMPANY" ? "-" : repInvs.length}</strong></td>
      <td><span class="badge-success">${code === "COMPANY" ? "-" : att}</span></td>
      <td style="color:#f87171;">${code === "COMPANY" ? "-" : abs}</td>
      <td><span class="badge-code">${firstCount}</span></td>
      <td><span class="badge-gold">${secCount}</span></td>
      <td>${live > 0 ? `🟢 ${live}` : "0"}</td>
      <td><span class="badge-success">${deals}</span></td>
      <td style="color:var(--purple);">${follow}</td>
      <td><button class="btn btn-outline" style="padding:4px 8px; font-size:0.73rem;" onclick="exportSpecificSalesRepExcel('${code}')">📥 شيت السيلز</button></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderAdminSettingsTab() {
  ensureExhibitionPasswords();
  const passContainer = document.getElementById("admPasswordsList");
  const urlInput = document.getElementById("admFirebaseUrlInput");
  if (urlInput) urlInput.value = cleanBaseUrl();
  if (!passContainer) return;

  passContainer.innerHTML = "";
  Object.values(appState.exhibitionsMeta).forEach((ex) => {
    const p = appState.exhibitionPasswords[ex.id] || {
      receptionPass: "1010",
      salesPass: "2020",
    };
    const box = document.createElement("div");
    box.style.cssText =
      "background:var(--bg-input); border:1px solid var(--border-light); border-radius:10px; padding:10px; margin-bottom:10px;";
    box.innerHTML = `
      <div style="font-weight:900; color:var(--gold); margin-bottom:8px;">📍 ${ex.name}</div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div>
          <label class="form-label" style="font-size:0.74rem;">باسورد الريسبشن:</label>
          <input type="text" class="form-control" id="recPass_${ex.id}" value="${p.receptionPass || "1010"}" dir="ltr" />
        </div>
        <div>
          <label class="form-label" style="font-size:0.74rem;">باسورد السيلز:</label>
          <input type="text" class="form-control" id="salesPass_${ex.id}" value="${p.salesPass || "2020"}" dir="ltr" />
        </div>
      </div>
    `;
    passContainer.appendChild(box);
  });
}

async function saveAdminPasswords() {
  const updated = {};
  Object.keys(appState.exhibitionsMeta).forEach((id) => {
    updated[id] = {
      receptionPass:
        (document.getElementById(`recPass_${id}`)?.value || "1010").trim(),
      salesPass:
        (document.getElementById(`salesPass_${id}`)?.value || "2020").trim(),
    };
  });
  appState.exhibitionPasswords = updated;
  const base = cleanBaseUrl();
  try {
    await fetchWithRetry(
      `${base}/balmeter_vip_reception_db/exhibitionPasswords.json`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      },
      2
    );
    alert("✅ تم حفظ الباسوردات في السحابة!");
  } catch (e) {
    alert("❌ تعذر الحفظ في السحابة!");
  }
}

async function adminAddExhibition() {
  const name = (document.getElementById("admNewExhName").value || "").trim();
  if (!name) {
    alert("⚠️ اكتب اسم المعرض أولاً!");
    return;
  }
  const id = "exh_" + Date.now();
  const newExh = { id, name, nextSeq: 131 };
  appState.exhibitionsMeta[id] = newExh;
  appState.exhibitionPasswords[id] = {
    receptionPass: "1010",
    salesPass: "2020",
  };
  document.getElementById("admNewExhName").value = "";
  const base = cleanBaseUrl();
  try {
    await Promise.all([
      fetchWithRetry(
        `${base}/balmeter_vip_system/exhibitionsMeta/${id}.json`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newExh),
        },
        2
      ),
      fetchWithRetry(
        `${base}/balmeter_vip_reception_db/exhibitionPasswords/${id}.json`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(appState.exhibitionPasswords[id]),
        },
        2
      ),
    ]);
    renderAllUI();
    alert(`✅ تم إضافة (${name}) بنجاح!`);
  } catch (e) {
    alert("❌ تعذر إضافة المعرض بالسحابة!");
  }
}

function saveFirebaseUrlSetting() {
  const val = cleanBaseUrl(
    document.getElementById("admFirebaseUrlInput").value
  );
  if (!val.startsWith("https://")) {
    alert("⚠️ الرابط يجب أن يبدأ بـ https://");
    return;
  }
  appState.firebaseUrl = val;
  localStorage.setItem(SAVED_FIREBASE_URL_KEY, val);
  syncFromCloudByRole(true);
}

function downloadReceptionFullBackupJSON() {
  const payload = {
    backupType: "BALMETR_VIP_V11",
    exportedAt: new Date().toISOString(),
    exhibitionsMeta: appState.exhibitionsMeta,
    exhibitionPasswords: appState.exhibitionPasswords,
    checkins: appState.checkinsMap,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8;",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Balmeter_Backup_${getTodayIsoDate()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function restoreReceptionFullBackupJSON(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function (ev) {
    try {
      const parsed = JSON.parse(ev.target.result);
      const data = parsed.balmeter_vip_reception_db || parsed;
      if (!data || typeof data !== "object") throw new Error("Invalid");
      if (!confirm("تأكيد استعادة النسخة الاحتياطية ورفعها للسحابة؟")) return;
      const now = Date.now();
      const payload = {
        exhibitionsMeta: data.exhibitionsMeta || appState.exhibitionsMeta,
        exhibitionPasswords:
          data.exhibitionPasswords || appState.exhibitionPasswords,
        checkins: data.checkins || {},
        lastUpdated: now,
      };
      const res = await fetchWithRetry(
        `${cleanBaseUrl()}/balmeter_vip_reception_db.json`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        3
      );
      if (res && res.ok) {
        await syncFromCloudByRole(false);
        alert("✅ تم الاستعادة بنجاح!");
      } else {
        alert("❌ تعذر الرفع للسحابة!");
      }
    } catch (err) {
      alert("❌ ملف النسخة غير صالح!");
    }
  };
  reader.readAsText(file);
}
