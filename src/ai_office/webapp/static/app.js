/* ==========================================================================
   VN AI Office Command Center v3.0 — Client Logic (`app.js`)
   ========================================================================== */

(function () {
  "use strict";

  function escapeHtml(value) {
    const str = String(value == null ? "" : value);
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById("toast-banner");
    if (!el) return;
    el.textContent = message;
    el.classList.add("visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("visible"), 3200);
  }

  async function apiJson(url, options) {
    const resp = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...(options || {}),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.detail || data.error || "Yêu cầu thất bại");
    }
    return data;
  }

  // Tab Navigation
  function setupTabs() {
    const buttons = document.querySelectorAll(".nav-tab");
    const panels = document.querySelectorAll(".tab-panel");
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-target");
        buttons.forEach((b) => {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        panels.forEach((p) => {
          p.classList.toggle("active", p.id === targetId);
        });
      });
    });
  }

  function renderDecisions(decisions) {
    const tbody = document.getElementById("decisions-tbody");
    const pendingCount = decisions.filter((d) => d.state === "pending").length;
    document.getElementById("stat-pending-decisions").textContent = String(pendingCount);
    document.getElementById("badge-pending-count").textContent = String(pendingCount);

    if (!decisions.length) {
      tbody.innerHTML =
        '<tr><td colspan="5">Chưa có đề xuất nào trong `ops/DECISIONS.md`.</td></tr>';
      return;
    }

    tbody.innerHTML = decisions
      .map((item) => {
        let tagClass = "tag-pending";
        if (item.state === "approved") tagClass = "tag-approved";
        else if (item.state === "rejected") tagClass = "tag-rejected";

        return `
          <tr data-decision-id="${escapeHtml(item.decision_id)}">
            <td><code>${escapeHtml(item.decision_id)}</code><br/><small>${escapeHtml(item.date)}</small></td>
            <td><span class="tag tag-dept">${escapeHtml(item.department)}</span></td>
            <td>${escapeHtml(item.proposal)}</td>
            <td><span class="tag ${tagClass}">${escapeHtml(item.ceo_decision)}</span></td>
            <td>
              <div class="btn-group">
                <button type="button" class="btn btn-approve js-verdict-btn" data-id="${escapeHtml(item.decision_id)}" data-action="approve">
                  Duyệt
                </button>
                <button type="button" class="btn btn-revise js-verdict-btn" data-id="${escapeHtml(item.decision_id)}" data-action="revise">
                  Sửa
                </button>
                <button type="button" class="btn btn-reject js-verdict-btn" data-id="${escapeHtml(item.decision_id)}" data-action="reject">
                  Bác bỏ
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".js-verdict-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const decisionId = btn.getAttribute("data-id");
        const action = btn.getAttribute("data-action");
        const note = document.getElementById("input-ceo-note").value.trim();
        try {
          const out = await apiJson("/api/decisions/verdict", {
            method: "POST",
            body: JSON.stringify({
              decision_id: decisionId,
              action: action,
              actor_name: "CEO Web Console",
              note: note,
            }),
          });
          renderDecisions(out.decisions || []);
          showToast(`Đã ghi nhận [${out.verdict_label}] cho mã ${decisionId}`);
        } catch (err) {
          showToast(`Lỗi: ${err.message}`);
        }
      });
    });
  }

  async function loadOverview() {
    const data = await apiJson("/api/overview");
    const st = data.stats || {};
    document.getElementById("stat-neural-mode").textContent = st.neural_vec_enabled
      ? "E5-Small INT8 + FTS5"
      : "VN-FTS5 Lexical";
    const activeCnt = (st.memories_by_status && st.memories_by_status.active) || 0;
    document.getElementById("stat-active-memories").textContent = String(activeCnt);
    document.getElementById("stat-promoted-lessons").textContent = String(st.promoted_lessons || 0);

    renderDecisions(data.decisions || []);

    const hBody = document.getElementById("handoffs-tbody");
    const handoffs = data.handoffs || [];
    hBody.innerHTML = handoffs.length
      ? handoffs
          .map(
            (h) => `
          <tr>
            <td><span class="tag tag-dept">${escapeHtml(h.department)}</span></td>
            <td>${escapeHtml(h.working_on)}</td>
            <td>${escapeHtml(h.blocked_by || "Không")}</td>
            <td>${escapeHtml(h.next_steps)}</td>
          </tr>
        `
          )
          .join("")
      : '<tr><td colspan="4">Chưa có bàn giao.</td></tr>';

    const assetGrid = document.getElementById("rendered-assets-grid");
    const assets = data.rendered_assets || [];
    assetGrid.innerHTML = assets.length
      ? assets
          .map(
            (a) => `
          <figure class="asset-figure">
            <img src="${escapeHtml(a.url)}" alt="${escapeHtml(a.name)}" loading="lazy" />
            <figcaption>${escapeHtml(a.campaign_path)}</figcaption>
          </figure>
        `
          )
          .join("")
      : '<p class="panel-caption">Chưa có file PNG được render trong thư mục `campaigns/`. Chạy `./bin/ai-office render-assets` để tạo ngay.</p>';
  }

  async function runMemorySearch() {
    const query = document.getElementById("input-memory-query").value.trim();
    const asOf = document.getElementById("input-memory-asof").value.trim();
    if (!query) return;

    const container = document.getElementById("memory-results-container");
    const res = await apiJson("/api/memory/recall", {
      method: "POST",
      body: JSON.stringify({ query: query, as_of: asOf || null, limit: 6 }),
    });

    const items = res.results || [];
    if (!items.length) {
      container.innerHTML =
        '<div class="result-item"><p class="result-body">Không tìm thấy sự thật phù hợp ở mốc thời gian này.</p></div>';
      return;
    }

    container.innerHTML = items
      .map(
        (m) => `
        <article class="result-item">
          <div class="result-meta">
            <span>#${m.id}</span>
            <span>[${escapeHtml(m.department)}]</span>
            <span>Hiệu lực: ${escapeHtml(m.valid_from)} → ${escapeHtml(m.valid_until || "Hiện tại")}</span>
            <span>Trạng thái: ${escapeHtml(m.status)}</span>
            <span>Chế độ: ${escapeHtml(res.mode)}</span>
          </div>
          <h3 class="result-title">${escapeHtml(m.title)}</h3>
          <p class="result-body">${escapeHtml(m.content)}</p>
        </article>
      `
      )
      .join("");
  }

  async function runCopyQa() {
    const text = document.getElementById("input-qa-text").value;
    const format = document.getElementById("select-qa-format").value;
    const res = await apiJson("/api/qa/verify-copy", {
      method: "POST",
      body: JSON.stringify({
        text: text,
        content_format: format,
        require_citations_for_numbers: true,
      }),
    });

    const box = document.getElementById("qa-results-container");
    const badgeClass = res.passed_qa ? "tag-approved" : "tag-rejected";
    const statusText = res.passed_qa ? "ĐẠT CHUẨN XUẤT BẢN NHÁP" : "CHẶN LẠI — CẦN CHỈNH SỬA";

    const issueHtml = (res.issues || [])
      .map(
        (iss) => `
        <div class="result-item">
          <div class="result-meta">
            <span>Dòng ${iss.line}</span>
            <span>Loại lỗi: ${escapeHtml(iss.type)}</span>
          </div>
          <p class="result-title">Phát hiện: "${escapeHtml(iss.matched)}"</p>
          <p class="result-body"><strong>Lý do:</strong> ${escapeHtml(iss.reason)}<br/><strong>Cách sửa:</strong> ${escapeHtml(iss.suggestion)}</p>
        </div>
      `
      )
      .join("");

    box.innerHTML = `
      <div class="result-item">
        <div class="result-meta">
          <span class="tag ${badgeClass}">${statusText}</span>
          <span>Điểm tự nhiên: ${res.naturalness_score}/100</span>
          <span>Số lỗi: ${res.issue_count}</span>
        </div>
      </div>
      ${issueHtml}
    `;
  }

  function updateQuotaEstimate() {
    const campaigns = Number(document.getElementById("input-campaigns-week").value || 5);
    const leads = Number(document.getElementById("input-leads-day").value || 35);
    // Empirical Dual-Pool modeling: Sonnet 5.5 + Prompt Cache 0.05x for 85% ops, Opus 5.5 for 15% Strategy/QA
    const weeklyPoolPct = Math.min(98, Math.round(campaigns * 6.5 + leads * 0.22));
    const monthlyApiCreditsUsd = Math.min(200, Math.round((leads * 30 * 0.0028 + campaigns * 4 * 0.85) * 10) / 10);

    document.getElementById("quota-estimate-box").innerHTML = `
      <div class="result-item">
        <div class="result-meta"><span>BỂ 1: CLAUDE CLI SUBSCRIPTION POOL (TUẦN)</span></div>
        <h3 class="result-title">Ước tính tiêu thụ ~${weeklyPoolPct}% hạn mức tuần trên 1 ghế Claude Ultra</h3>
        <p class="result-body">Nhờ bộ nhớ ngoài SQLite giữ phiên làm việc gọn nhẹ và tận dụng hệ số đọc Prompt Cache 0.05x (Sonnet 5.5 đảm nhiệm 85% tác vụ, Opus 5.5 đảm nhiệm 15% duyệt chiến lược).</p>
      </div>
      <div class="result-item">
        <div class="result-meta"><span>BỂ 2: $200 CREDITS CONSOLE API TẶNG KÈM / THÁNG</span></div>
        <h3 class="result-title">Ước tính dùng ~$${monthlyApiCreditsUsd} / $200 USD miễn phí mỗi tháng</h3>
        <p class="result-body">Đủ chạy toàn bộ Webhook phân loại Lead Zalo/Lark 24/7 và job chưng cất bộ nhớ ban đêm mà không phát sinh thêm hóa đơn vượt gói.</p>
      </div>
    `;
  }

  document.addEventListener("DOMContentLoaded", async () => {
    setupTabs();
    updateQuotaEstimate();

    document.getElementById("input-campaigns-week").addEventListener("input", updateQuotaEstimate);
    document.getElementById("input-leads-day").addEventListener("input", updateQuotaEstimate);

    document.getElementById("form-enqueue-decision").addEventListener("submit", async (e) => {
      e.preventDefault();
      const did = document.getElementById("input-dec-id").value.trim();
      const dept = document.getElementById("select-dec-dept").value;
      const prop = document.getElementById("input-dec-proposal").value.trim();
      try {
        const out = await apiJson("/api/decisions/enqueue", {
          method: "POST",
          body: JSON.stringify({ decision_id: did, department: dept, proposal: prop }),
        });
        renderDecisions(out.decisions || []);
        document.getElementById("input-dec-proposal").value = "";
        showToast(`Đã thêm tờ trình ${did} vào hàng đợi Làn Đỏ`);
      } catch (err) {
        showToast(`Lỗi: ${err.message}`);
      }
    });

    document.getElementById("form-memory-search").addEventListener("submit", async (e) => {
      e.preventDefault();
      await runMemorySearch();
    });

    document.getElementById("btn-preset-unaccented").addEventListener("click", async () => {
      document.getElementById("input-memory-query").value = "da nang dak lak";
      document.getElementById("input-memory-asof").value = "";
      await runMemorySearch();
    });

    document.getElementById("btn-preset-timetravel").addEventListener("click", async () => {
      document.getElementById("input-memory-query").value = "gia goi growth bao nhieu";
      document.getElementById("input-memory-asof").value = "2026-05-15";
      await runMemorySearch();
    });

    document.getElementById("form-memory-remember").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await apiJson("/api/memory/remember", {
          method: "POST",
          body: JSON.stringify({
            title: document.getElementById("input-rem-title").value.trim(),
            department: document.getElementById("select-rem-dept").value,
            subject_key: document.getElementById("input-rem-key").value.trim() || null,
            content: document.getElementById("input-rem-content").value.trim(),
          }),
        });
        document.getElementById("input-rem-title").value = "";
        document.getElementById("input-rem-content").value = "";
        await loadOverview();
        await runMemorySearch();
        showToast(`Đã lưu sự thật #${res.id} (đóng cũ: ${(res.superseded_old_ids || []).length})`);
      } catch (err) {
        showToast(`Lỗi: ${err.message}`);
      }
    });

    document.getElementById("form-copy-qa").addEventListener("submit", async (e) => {
      e.preventDefault();
      await runCopyQa();
    });

    document.getElementById("btn-load-clean-copy").addEventListener("click", async () => {
      document.getElementById("input-qa-text").value =
        "Gói vận hành ViệtFlow Growth có mức phí 4.900.000đ/tháng [FACT-012], bàn giao trọn bộ trong 5 ngày làm việc. Mọi ấn phẩm đều dừng ở trạng thái Nháp chờ CEO bấm duyệt.";
      await runCopyQa();
    });

    document.getElementById("form-coaching").addEventListener("submit", async (e) => {
      e.preventDefault();
      const box = document.getElementById("coaching-results-container");
      try {
        const res = await apiJson("/api/coaching/learn", {
          method: "POST",
          body: JSON.stringify({
            department: document.getElementById("select-coach-dept").value,
            rule_summary: document.getElementById("input-coach-rule").value.trim(),
            ai_draft: document.getElementById("input-coach-draft").value,
            ceo_final: document.getElementById("input-coach-final").value,
            force_promote: document.getElementById("check-force-promote").checked,
          }),
        });
        const isPromoted = res.status === "promoted_to_permanent_rule";
        const diffTxt = (res.diff_analysis && res.diff_analysis.diff_excerpt) || "";
        box.innerHTML = `
          <div class="result-item">
            <div class="result-meta">
              <span class="tag ${isPromoted ? "tag-approved" : "tag-pending"}">${
          isPromoted ? "ĐÃ THĂNG CẤP LUẬT CỨNG" : "LƯU KHO TẠM (1/2)"
        }</span>
              <span>Số lần xác nhận: ${res.occurrences}</span>
            </div>
            <p class="result-body">${escapeHtml(
              res.message || `Đã ghi vào ${res.lessons_file} và ghim vào Bộ nhớ Neural!`
            )}</p>
            ${diffTxt ? `<pre class="diff-box">${escapeHtml(diffTxt)}</pre>` : ""}
          </div>
        `;
        await loadOverview();
        showToast(isPromoted ? "Đã thăng cấp thành Quy tắc Cứng!" : "Đã ghi nhận mẫu sửa bài (1/2)");
      } catch (err) {
        showToast(`Lỗi: ${err.message}`);
      }
    });

    await loadOverview();
    await runMemorySearch();
  });
})();
