/* =========================================================
   拆棋书房 · 书架首页渲染脚本
   ========================================================= */

(function () {
  "use strict";

  const catalog = window.CHESS_BOOK_CATALOG || [];
  const grid = document.getElementById("book-grid");
  let activeFilter = "all";

  function renderBooks() {
    const items = catalog.filter((b) => {
      if (activeFilter === "available") return b.status === "available";
      if (activeFilter === "upcoming") return b.status !== "available";
      return true;
    });

    grid.innerHTML = "";

    items.forEach((book) => {
      const isLive = book.status === "available";
      const pct = book.totalCount > 0 ? Math.max(isLive ? 6 : 0, Math.round((book.readyCount / book.totalCount) * 100)) : 0;

      const card = document.createElement("article");
      card.className = "book-card" + (isLive && activeFilter === "all" ? " featured" : "");

      const shortAuthor = book.author.split("(")[0].trim();

      const isComplete = isLive && book.readyCount === book.totalCount;
      const quickGamesHtml = isLive && book.chapters
        ? `<div class="chapter-index">${book.chapters.map((chapter) => {
            const games = chapter.games.filter((game) => game.ready);
            if (!games.length) return "";
            return `<details class="chapter-index-section" name="contents-${book.id}">
              <summary>${chapter.title}</summary>
              <div class="quick-games-row">${games.map((game) =>
                `<a class="quick-game-link" href="reader.html?book=${book.id}&game=${game.id}">
                  <span>对局 ${game.num} · ${game.title}</span>
                  <small>${game.meta}</small>
                </a>`
              ).join("")}</div>
            </details>`;
          }).join("")}</div>`
        : "";

      card.innerHTML = `
        <div class="book-cover cover-${book.coverTheme || "vermilion"}" aria-hidden="true">
          <div>
            <div class="cover-top-tag">${book.category}</div>
            <div class="cover-title">${book.title}</div>
          </div>
          <div class="cover-bottom">
            <div class="cover-author">${shortAuthor}</div>
            <div class="cover-glyph">${book.coverGlyph || "♞"}</div>
          </div>
        </div>

        <div class="book-info">
          <div class="book-meta-row">
            <span class="book-status-badge ${isLive ? "badge-live" : "badge-upcoming"}">
              ${isLive ? `${isComplete ? "已完结" : "连载中"} · ${book.readyCount}/${book.totalCount} ${book.unit || "局"}` : "筹备中"}
            </span>
            <span class="book-cat-tag">${book.level}</span>
          </div>

          <h3 class="book-heading">${book.title}</h3>
          <div class="book-author-line">${book.author} · ${book.englishTitle}</div>
          <p class="book-summary">${book.summary}</p>

          ${
            isLive && !isComplete
              ? `<div class="book-progress-wrap">
                   <div class="progress-labels">
                     <span>当前已交互化进度</span>
                     <span>${book.readyCount} / ${book.totalCount} ${book.unit || "局"}</span>
                   </div>
                   <div class="progress-track">
                     <div class="progress-fill" style="width:${pct}%"></div>
                   </div>
                 </div>`
              : ""
          }

          ${quickGamesHtml}

          <div class="book-actions">
            ${
              isLive
                ? `<a class="ui-btn ui-btn-primary" href="${book.readerUrl}">打开互动书开始阅读 →</a>`
                : `<button type="button" class="ui-btn" data-open-feedback data-feedback-type="想看的新书" data-feedback-prefill="希望优先上线《${book.title}》的互动版！">我想看这本 · 催更</button>`
            }
          </div>
        </div>
      `;

      grid.appendChild(card);
    });
  }

  document.querySelectorAll(".filter-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-chip").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeFilter = btn.dataset.filter;
      renderBooks();
    });
  });

  renderBooks();
})();
