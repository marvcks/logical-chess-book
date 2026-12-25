/* =========================================================
   拆棋书房 · 公共组件（赞赏弹窗 + 反馈/报错弹窗 + Toast）
   ========================================================= */

(function () {
  "use strict";

  const cfg = window.CHESS_SITE_CONFIG || {};
  const FEEDBACK_TYPES = ["棋谱/文字勘误", "Bug 反馈", "功能建议", "想看的新书"];

  let toastTimer = null;
  function showToast(msg) {
    let el = document.getElementById("ui-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ui-toast";
      el.className = "ui-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2200);
  }

  function injectModals() {
    if (document.getElementById("sponsor-modal")) return;

    const sponsor = cfg.sponsor || {};
    const html = `
      <!-- WeChat Sponsor Modal -->
      <div id="sponsor-modal" class="ui-modal-backdrop" hidden>
        <div class="ui-modal-card sponsor-card" role="dialog" aria-modal="true" aria-labelledby="sponsor-modal-title">
          <div class="ui-modal-head">
            <h3 id="sponsor-modal-title">${sponsor.title || "赞赏支持"}</h3>
            <button type="button" class="ui-btn ui-btn-icon" data-close-modal="sponsor-modal" aria-label="关闭">✕</button>
          </div>
          <div class="ui-modal-body">
            <p class="sponsor-intro">${sponsor.subtitle || "如果这个互动棋书对你有帮助，欢迎微信扫码赞赏支持！"}</p>
            <div class="sponsor-qr-frame">
              <img src="${sponsor.image || "assets/sponsor.jpg"}" alt="微信赞赏二维码" loading="lazy" />
            </div>
            <div class="sponsor-wechat-tag">
              <img src="assets/wechat-icon.svg" alt="" />
              <span>微信扫一扫 · ${sponsor.footerNote || "感谢支持"}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- In-Page Feedback / Bug Modal -->
      <div id="feedback-modal" class="ui-modal-backdrop" hidden>
        <div class="ui-modal-card" role="dialog" aria-modal="true" aria-labelledby="feedback-modal-title">
          <div class="ui-modal-head">
            <h3 id="feedback-modal-title">意见反馈 / 勘误 / 报错</h3>
            <button type="button" class="ui-btn ui-btn-icon" data-close-modal="feedback-modal" aria-label="关闭">✕</button>
          </div>
          <div class="ui-modal-body">
            <form id="feedback-form">
              <div class="fb-label">反馈类型</div>
              <div class="fb-types" id="fb-types">
                ${FEEDBACK_TYPES.map(
                  (t, i) =>
                    `<button type="button" class="fb-type-chip${i === 0 ? " active" : ""}" data-fb-type="${t}">${t}</button>`
                ).join("")}
              </div>

              <div class="fb-field">
                <label class="fb-label" for="fb-message">具体内容（直接输入文字即可）</label>
                <textarea id="fb-message" class="fb-textarea" required placeholder="例如：第 12 步某处文字有误、某步变例点不动、或者想看哪本经典棋书…"></textarea>
              </div>

              <div class="fb-field">
                <label class="fb-label" for="fb-contact">联系方式 / 昵称（选填，方便回复你）</label>
                <input id="fb-contact" class="fb-input" type="text" placeholder="微信 / 邮箱 / B站昵称（可不填）" />
              </div>

              <div id="fb-context-box" class="fb-context-box" hidden>
                <label class="fb-context-check">
                  <input type="checkbox" id="fb-include-ctx" checked />
                  <div>
                    <div>自动附带当前阅读位置（便于快速定位勘误或 Bug）</div>
                    <div id="fb-context-detail" class="fb-context-detail"></div>
                  </div>
                </label>
              </div>

              <div class="fb-actions">
                <button type="button" class="ui-btn" data-close-modal="feedback-modal">取消</button>
                <button type="submit" id="fb-submit-btn" class="ui-btn ui-btn-primary">提交反馈</button>
              </div>
            </form>

            <div id="fb-result" class="fb-result" hidden></div>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", html);
    wireModalEvents();
  }

  let selectedType = FEEDBACK_TYPES[0];
  let currentContext = null;

  function setFeedbackType(type) {
    if (!FEEDBACK_TYPES.includes(type)) return;
    selectedType = type;
    document.querySelectorAll("#fb-types .fb-type-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.fbType === type);
    });
  }

  function buildContextText() {
    if (typeof window.getChessBookFeedbackContext === "function") {
      return window.getChessBookFeedbackContext();
    }
    return {
      summary: `书架首页 (${window.location.href})`,
      fen: null,
    };
  }

  function openSponsorModal() {
    injectModals();
    document.getElementById("sponsor-modal").hidden = false;
  }

  function openFeedbackModal(opts = {}) {
    injectModals();
    const modal = document.getElementById("feedback-modal");
    const msgEl = document.getElementById("fb-message");
    const resultEl = document.getElementById("fb-result");
    const ctxBox = document.getElementById("fb-context-box");
    const ctxDetail = document.getElementById("fb-context-detail");

    resultEl.hidden = true;
    resultEl.innerHTML = "";
    if (opts.type) setFeedbackType(opts.type);
    if (opts.prefill !== undefined) msgEl.value = opts.prefill;

    currentContext = buildContextText();
    if (currentContext && currentContext.summary) {
      ctxBox.hidden = false;
      ctxDetail.textContent = currentContext.fen
        ? `${currentContext.summary} | FEN: ${currentContext.fen}`
        : currentContext.summary;
    } else {
      ctxBox.hidden = true;
    }

    modal.hidden = false;
    setTimeout(() => msgEl.focus(), 50);
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  function buildPlainReport(type, message, contact, ctxStr) {
    const lines = [
      `【反馈类型】${type}`,
      `【反馈内容】\n${message}`,
    ];
    if (contact) lines.push(`【联系方式】${contact}`);
    if (ctxStr) lines.push(`【页面上下文】${ctxStr}`);
    lines.push(`【提交时间】${new Date().toLocaleString()}`);
    return lines.join("\n\n");
  }

  function buildGithubIssueUrl(type, message, contact, ctxStr) {
    const repo = cfg.githubRepo || "marvcks/logical-chess-book";
    const title = `[${type}] ${message.replace(/\s+/g, " ").slice(0, 48)}`;
    const body = buildPlainReport(type, message, contact, ctxStr);
    return `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  }

  function wireModalEvents() {
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    ["sponsor-modal", "feedback-modal"].forEach((id) => {
      const backdrop = document.getElementById(id);
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(id);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal("sponsor-modal");
        closeModal("feedback-modal");
      }
    });

    document.querySelectorAll("#fb-types .fb-type-chip").forEach((btn) => {
      btn.addEventListener("click", () => setFeedbackType(btn.dataset.fbType));
    });

    const form = document.getElementById("feedback-form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msgEl = document.getElementById("fb-message");
      const contactEl = document.getElementById("fb-contact");
      const includeCtx = document.getElementById("fb-include-ctx").checked;
      const submitBtn = document.getElementById("fb-submit-btn");
      const resultEl = document.getElementById("fb-result");

      const message = msgEl.value.trim();
      const contact = contactEl.value.trim();
      if (!message) return;

      const ctxStr =
        includeCtx && currentContext
          ? currentContext.fen
            ? `${currentContext.summary} | FEN: ${currentContext.fen}`
            : currentContext.summary
          : "";

      const fbCfg = cfg.feedback || {};
      const hasWeb3 = Boolean(fbCfg.web3formsKey && fbCfg.web3formsKey.trim());
      const hasFormspree = Boolean(fbCfg.formspreeEndpoint && fbCfg.formspreeEndpoint.trim());

      submitBtn.disabled = true;
      submitBtn.textContent = "提交中…";
      resultEl.hidden = true;

      try {
        if (hasWeb3) {
          const res = await fetch("https://api.web3forms.com/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              access_key: fbCfg.web3formsKey.trim(),
              subject: `[拆棋书房·${selectedType}] 新读者反馈`,
              from_name: contact || "互动棋书读者",
              type: selectedType,
              message,
              contact: contact || "未填写",
              context: ctxStr || "无",
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) throw new Error(data.message || "提交失败");

          resultEl.className = "fb-result success";
          resultEl.innerHTML = "✅ <strong>已收到你的反馈！</strong>非常感谢帮助改进互动棋书。";
          resultEl.hidden = false;
          msgEl.value = "";
          showToast("反馈已发送成功");
          return;
        }

        if (hasFormspree) {
          const res = await fetch(fbCfg.formspreeEndpoint.trim(), {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              type: selectedType,
              message,
              contact: contact || "未填写",
              context: ctxStr || "无",
            }),
          });
          if (!res.ok) throw new Error("Formspree 提交失败");

          resultEl.className = "fb-result success";
          resultEl.innerHTML = "✅ <strong>已收到你的反馈！</strong>非常感谢帮助改进互动棋书。";
          resultEl.hidden = false;
          msgEl.value = "";
          showToast("反馈已发送成功");
          return;
        }

        // No email key configured yet -> instant non-blocking fallback!
        const plainReport = buildPlainReport(selectedType, message, contact, ctxStr);
        const issueUrl = buildGithubIssueUrl(selectedType, message, contact, ctxStr);

        // Save in localStorage so user never loses what they typed
        try {
          const saved = JSON.parse(localStorage.getItem("chessbook_feedback_drafts") || "[]");
          saved.unshift({ type: selectedType, message, contact, ctxStr, ts: Date.now() });
          localStorage.setItem("chessbook_feedback_drafts", JSON.stringify(saved.slice(0, 20)));
        } catch (_) {}

        resultEl.className = "fb-result fallback";
        resultEl.innerHTML = `
          <div><strong>内容已整理好！</strong>当前站长尚未填入邮箱直收密钥，你可以直接选择以下任一方式发给作者：</div>
          <div class="fb-result-actions">
            <a class="ui-btn ui-btn-primary" href="${issueUrl}" target="_blank" rel="noopener">一键提交到 GitHub Issue ↗</a>
            <button type="button" class="ui-btn" id="fb-copy-report">复制反馈内容</button>
          </div>
        `;
        resultEl.hidden = false;

        document.getElementById("fb-copy-report").onclick = async () => {
          try {
            await navigator.clipboard.writeText(plainReport);
            showToast("已复制完整反馈内容");
          } catch (_) {
            showToast("复制失败，请手动复制");
          }
        };
      } catch (err) {
        const plainReport = buildPlainReport(selectedType, message, contact, ctxStr);
        const issueUrl = buildGithubIssueUrl(selectedType, message, contact, ctxStr);
        resultEl.className = "fb-result fallback";
        resultEl.innerHTML = `
          <div>网络直交暂不可用（${err.message || "请求失败"}），你可以直接复制内容或通过 GitHub Issue 提交：</div>
          <div class="fb-result-actions">
            <a class="ui-btn ui-btn-primary" href="${issueUrl}" target="_blank" rel="noopener">提交到 GitHub Issue ↗</a>
            <button type="button" class="ui-btn" id="fb-copy-report-err">复制反馈内容</button>
          </div>
        `;
        resultEl.hidden = false;
        document.getElementById("fb-copy-report-err").onclick = async () => {
          try {
            await navigator.clipboard.writeText(plainReport);
            showToast("已复制反馈内容");
          } catch (_) {}
        };
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "提交反馈";
      }
    });
  }

  // Bind any button on any page with data-open-sponsor or data-open-feedback
  document.addEventListener("DOMContentLoaded", () => {
    injectModals();
    document.addEventListener("click", (e) => {
      const sponsorBtn = e.target.closest("[data-open-sponsor]");
      if (sponsorBtn) {
        e.preventDefault();
        openSponsorModal();
        return;
      }
      const fbBtn = e.target.closest("[data-open-feedback]");
      if (fbBtn) {
        e.preventDefault();
        openFeedbackModal({
          type: fbBtn.dataset.feedbackType || undefined,
          prefill: fbBtn.dataset.feedbackPrefill || undefined,
        });
      }
    });
  });

  window.ChessSiteUI = {
    openSponsorModal,
    openFeedbackModal,
    showToast,
  };
})();
