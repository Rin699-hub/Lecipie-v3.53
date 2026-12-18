(() => {
  // ==========================================
  // <use xlink:href="...png"> ロゴローダー（クリックでGIF切替）
  // ==========================================
  const STATIC_LOGO_URL =
    "https://raw.githubusercontent.com/Rin699-hub/Lecipie-v3.53/refs/heads/main/DHu81CQlmSSJyc11797506449_1797506552.png";
  const ANIMATED_LOGO_URL =
    "https://raw.githubusercontent.com/Rin699-hub/Lecipie-v3.53/refs/heads/main/DHu81CQlmSSJyc11797506449_1797506552.gif";

  document.querySelectorAll("svg.logo-icon").forEach((svgEl) => {
    const label = svgEl.getAttribute("aria-label") || "Lecipie";
    const img = document.createElement("img");
    img.src = STATIC_LOGO_URL;
    img.alt = label;
    img.className = "logo-icon-img";

    // GIFを先読みしておく
    const preloader = new Image();
    preloader.src = ANIMATED_LOGO_URL;

    let isAnimated = false;

    img.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.className = "logo-fallback-text";
      fallback.textContent = label;
      img.replaceWith(fallback);
    });

    const parentLink = svgEl.closest("a");
    if (parentLink) {
      parentLink.addEventListener("click", (e) => {
        if (!isAnimated) {
          e.preventDefault();
          isAnimated = true;
          // GIFを最初から再生させるためクエリを付与して切替
          img.src = `${ANIMATED_LOGO_URL}?t=${Date.now()}`;
          setTimeout(() => {
            window.location.href = parentLink.href;
          }, 900);
        }
      });
    } else {
      img.addEventListener("click", () => {
        if (!isAnimated) {
          isAnimated = true;
          img.src = `${ANIMATED_LOGO_URL}?t=${Date.now()}`;
        }
      });
    }

    svgEl.replaceWith(img);
  });

  const SESSION_KEY = "lecipie_active_username";

  async function apiJson(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `APIエラー (${res.status})`);
    }
    return data;
  }

  async function fetchCurrentUser() {
    const savedUsername = localStorage.getItem(SESSION_KEY);
    if (!savedUsername) return null;
    try {
      const data = await apiJson(`/api/auth?username=${encodeURIComponent(savedUsername)}`);
      if (!data.user) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return data.user;
    } catch {
      return null;
    }
  }

  function setSession(username) {
    localStorage.setItem(SESSION_KEY, username);
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  // ==========================================
  // .dat 変換ユーティリティ
  // ==========================================
  const DAT_HEADER = "LECIP_DAT_V1:";

  function encodeDatPayload(recipes) {
    const jsonStr = JSON.stringify({
      app: "Lecipie",
      version: 1,
      exportedAt: new Date().toISOString(),
      recipes,
    });
    const bytes = new TextEncoder().encode(jsonStr);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return DAT_HEADER + btoa(binary);
  }

  function decodeDatPayload(rawText) {
    const trimmed = rawText.trim();
    if (!trimmed.startsWith(DAT_HEADER)) {
      throw new Error("Lecipieの .dat フォーマットではありません。");
    }
    const base64Part = trimmed.slice(DAT_HEADER.length);
    const binary = atob(base64Part);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jsonStr = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed.recipes)) {
      throw new Error("レシピデータが含まれていません。");
    }
    return parsed.recipes;
  }

  function generateRecipeId() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_";
    let rand = "";
    for (let i = 0; i < 16; i++) {
      rand += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `lesi.${rand}`;
  }

  function normalizeTags(rawInput) {
    const matches = rawInput.match(/#[^\s#]+/g);
    if (matches && matches.length > 0) {
      return [...new Set(matches)];
    }
    return rawInput
      .split(/[\s,、]+/)
      .map((t) => t.replace(/^#+/, "").trim())
      .filter(Boolean)
      .map((t) => `#${t}`);
  }

  function extractYoutubeId(rawUrl) {
    const input = String(rawUrl || "").trim();
    if (!input) return "";

    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;

    try {
      const parsed = new URL(normalized);
      const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

      if (host === "youtu.be") {
        const id = parsed.pathname.split("/").filter(Boolean)[0] || "";
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : "";
      }

      if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
        const vParam = parsed.searchParams.get("v");
        if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
          return vParam;
        }
        const parts = parsed.pathname.split("/").filter(Boolean);
        if (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") {
          const id = parts[1] || "";
          return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : "";
        }
      }
    } catch {
      // パース失敗時は正規表現へフォールバック
    }

    const match = input.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{6,20})/);
    return match ? match[1] : "";
  }

  function buildYoutubeEmbedHtml(rawUrl) {
    const videoId = extractYoutubeId(rawUrl);
    if (!videoId) return "";
    const embedSrc = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`;
    return `
      <section class="detail-section video-section">
        <h2>YouTube参考動画</h2>
        <div class="video-embed-wrapper">
          <iframe
            src="${embedSrc}"
            title="YouTube video player"
            frameborder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerpolicy="strict-origin-when-cross-origin"
            allowfullscreen
          ></iframe>
        </div>
      </section>
    `;
  }

  function extractTiktokVideoId(rawUrl) {
    const input = String(rawUrl || "").trim();
    if (!input) return "";

    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;

    try {
      const parsed = new URL(normalized);
      const parts = parsed.pathname.split("/").filter(Boolean);
      const videoIdx = parts.indexOf("video");
      if (videoIdx !== -1 && parts[videoIdx + 1]) {
        const id = parts[videoIdx + 1].replace(/[^0-9]/g, "");
        if (/^\d{8,25}$/.test(id)) return id;
      }
      const playerIdx = parts.indexOf("v1");
      if (playerIdx !== -1 && parts[playerIdx + 1]) {
        const id = parts[playerIdx + 1].replace(/[^0-9]/g, "");
        if (/^\d{8,25}$/.test(id)) return id;
      }
    } catch {
      // パース失敗時は正規表現へフォールバック
    }

    const match = input.match(/(?:\/video\/|\/v1\/)(\d{8,25})/);
    return match ? match[1] : "";
  }

  function buildTiktokEmbedHtml(rawUrl) {
    const videoId = extractTiktokVideoId(rawUrl);
    if (!videoId) return "";
    const embedSrc = `https://www.tiktok.com/player/v1/${encodeURIComponent(videoId)}?embed_from=webapp_share&music_info=1&description=1&autoplay=1&muted=1`;
    return `
      <section class="detail-section video-section">
        <h2>TikTok参考動画</h2>
        <div class="tiktok-embed-wrapper">
          <iframe
            height="578"
            width="325"
            src="${embedSrc}"
            frameborder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
            allowfullscreen
            loading="lazy"
          ></iframe>
        </div>
      </section>
    `;
  }

  const pageType = document.body.dataset.page;

  // ==========================================
  // トップページ (index.html)
  // ==========================================
  if (pageType === "index") {
    let currentUser = null;
    let recipesCache = [];
    let currentMode = "dark";
    let currentCategory = "ALL";

    const grid = document.getElementById("recipeGrid");
    const searchInput = document.getElementById("searchInput");
    const themeToggle = document.getElementById("themeToggle");

    const currentUserBadge = document.getElementById("currentUserBadge");
    const openAuthModalBtn = document.getElementById("openAuthModalBtn");
    const logoutBtn = document.getElementById("logoutBtn");
    const openDeleteAccountBtn = document.getElementById("openDeleteAccountBtn");

    const authModal = document.getElementById("authModal");
    const authModalTitle = document.getElementById("authModalTitle");
    const closeAuthModalBtn = document.getElementById("closeAuthModalBtn");
    const tabRegister = document.getElementById("tabRegister");
    const tabLogin = document.getElementById("tabLogin");
    const authNotice = document.getElementById("authNotice");
    const registerForm = document.getElementById("registerForm");
    const loginForm = document.getElementById("loginForm");

    const deleteAccountModal = document.getElementById("deleteAccountModal");
    const closeDeleteModalBtn = document.getElementById("closeDeleteModalBtn");
    const cancelDeleteModalBtn = document.getElementById("cancelDeleteModalBtn");
    const deleteAccountForm = document.getElementById("deleteAccountForm");
    const deleteConfirmInput = document.getElementById("deleteConfirmInput");
    const deleteUserRecipesCheck = document.getElementById("deleteUserRecipesCheck");
    const confirmDeleteAccountBtn = document.getElementById("confirmDeleteAccountBtn");
    const REQUIRED_DELETE_PHRASE = "私のアカウントを削除します。";

    const exportDatBtn = document.getElementById("exportDatBtn");
    const importDatBtn = document.getElementById("importDatBtn");
    const importDatInput = document.getElementById("importDatInput");

    const postModal = document.getElementById("postModal");
    const openPostModalBtn = document.getElementById("openPostModalBtn");
    const closePostModalBtn = document.getElementById("closePostModalBtn");
    const cancelPostBtn = document.getElementById("cancelPostBtn");
    const recipePostForm = document.getElementById("recipePostForm");
    const postCreatorInput = document.getElementById("postCreator");
    const ingredientInputs = document.getElementById("ingredientInputs");
    const stepInputs = document.getElementById("stepInputs");
    const addIngredientBtn = document.getElementById("addIngredientBtn");
    const addStepBtn = document.getElementById("addStepBtn");

    async function loadRecipes() {
      const q = currentUser ? `?username=${encodeURIComponent(currentUser.username)}` : "";
      const data = await apiJson(`/api/recipes${q}`);
      recipesCache = data.recipes || [];
    }

    function updateAuthUI() {
      if (currentUser) {
        currentUserBadge.textContent = `${currentUser.nickname} (@${currentUser.username})`;
        currentUserBadge.classList.add("logged-in");
        openAuthModalBtn.hidden = true;
        logoutBtn.hidden = false;
        openDeleteAccountBtn.hidden = false;
        openPostModalBtn.title = `投稿者名: ${currentUser.nickname}`;
      } else {
        currentUserBadge.textContent = "未登録（ゲスト）";
        currentUserBadge.classList.remove("logged-in");
        openAuthModalBtn.hidden = false;
        logoutBtn.hidden = true;
        openDeleteAccountBtn.hidden = true;
        openPostModalBtn.title = "ユーザー登録すると投稿できます";
        if (currentCategory === "LIKED") {
          currentCategory = "ALL";
          document.querySelectorAll(".cat-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.cat === "ALL");
          });
        }
      }
    }

    function switchAuthTab(tab) {
      const isReg = tab === "register";
      tabRegister.classList.toggle("active", isReg);
      tabLogin.classList.toggle("active", !isReg);
      registerForm.hidden = !isReg;
      loginForm.hidden = isReg;
      authModalTitle.textContent = isReg ? "ユーザー登録" : "ログイン";
    }

    function openAuthModal(message = "", defaultTab = "register") {
      switchAuthTab(defaultTab);
      if (message) {
        authNotice.textContent = message;
        authNotice.hidden = false;
      } else {
        authNotice.textContent = "";
        authNotice.hidden = true;
      }
      authModal.hidden = false;
      if (defaultTab === "register") {
        document.getElementById("regUsername").focus();
      } else {
        document.getElementById("loginUsername").focus();
      }
    }

    function closeAuthModal() {
      authModal.hidden = true;
    }

    openAuthModalBtn.addEventListener("click", () => openAuthModal("", "register"));
    closeAuthModalBtn.addEventListener("click", closeAuthModal);
    authModal.addEventListener("click", (e) => {
      if (e.target === authModal) closeAuthModal();
    });
    tabRegister.addEventListener("click", () => switchAuthTab("register"));
    tabLogin.addEventListener("click", () => switchAuthTab("login"));

    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = document.getElementById("regUsername").value.trim();
      const password = document.getElementById("regPassword").value;
      const nickname = document.getElementById("regNickname").value.trim();

      if (!username || !password || !nickname) return;

      try {
        const data = await apiJson("/api/auth", {
          method: "POST",
          body: JSON.stringify({ action: "register", username, password, nickname }),
        });
        setSession(data.user.username);
        currentUser = data.user;
        registerForm.reset();
        closeAuthModal();
        updateAuthUI();
        await loadRecipes();
        renderRecipes();
      } catch (err) {
        alert(err.message);
      }
    });

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = document.getElementById("loginUsername").value.trim();
      const password = document.getElementById("loginPassword").value;

      try {
        const data = await apiJson("/api/auth", {
          method: "POST",
          body: JSON.stringify({ action: "login", username, password }),
        });
        setSession(data.user.username);
        currentUser = data.user;
        loginForm.reset();
        closeAuthModal();
        updateAuthUI();
        await loadRecipes();
        renderRecipes();
      } catch (err) {
        alert(err.message);
      }
    });

    logoutBtn.addEventListener("click", async () => {
      clearSession();
      currentUser = null;
      updateAuthUI();
      await loadRecipes();
      renderRecipes();
    });

    function openDeleteModal() {
      if (!currentUser) return;
      deleteConfirmInput.value = "";
      deleteUserRecipesCheck.checked = false;
      confirmDeleteAccountBtn.disabled = true;
      deleteAccountModal.hidden = false;
      deleteConfirmInput.focus();
    }

    function closeDeleteModal() {
      deleteAccountModal.hidden = true;
    }

    openDeleteAccountBtn.addEventListener("click", openDeleteModal);
    closeDeleteModalBtn.addEventListener("click", closeDeleteModal);
    cancelDeleteModalBtn.addEventListener("click", closeDeleteModal);
    deleteAccountModal.addEventListener("click", (e) => {
      if (e.target === deleteAccountModal) closeDeleteModal();
    });

    deleteConfirmInput.addEventListener("input", () => {
      confirmDeleteAccountBtn.disabled = deleteConfirmInput.value !== REQUIRED_DELETE_PHRASE;
    });

    deleteAccountForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser || deleteConfirmInput.value !== REQUIRED_DELETE_PHRASE) return;

      try {
        await apiJson("/api/auth", {
          method: "POST",
          body: JSON.stringify({
            action: "delete",
            username: currentUser.username,
            confirmPhrase: deleteConfirmInput.value,
            deleteRecipes: deleteUserRecipesCheck.checked,
          }),
        });
        clearSession();
        currentUser = null;
        closeDeleteModal();
        updateAuthUI();
        await loadRecipes();
        renderRecipes();
        alert("アカウントを削除しました。");
      } catch (err) {
        alert(err.message);
      }
    });

    function applyTheme() {
      document.body.setAttribute("data-theme", currentMode);
      themeToggle.textContent = currentMode === "dark" ? "☀️ ライトモードへ" : "🌙 ダークモードへ";
    }

    function buildViewerUrl(recipe) {
      const query = [
        `title=${encodeURIComponent(recipe.title)}`,
        `creator=${encodeURIComponent(recipe.creator)}`,
        `mode=${encodeURIComponent(currentMode)}`,
        `category_name=${encodeURIComponent(recipe.category_name)}`,
        `tag=${(recipe.tags || []).join("")}`,
        `recipi_id=${encodeURIComponent(recipe.recipi_id)}`,
      ].join("&");

      return `./lecipies/reader/viewer.html?${query}`;
    }

    function renderRecipes() {
      const keyword = searchInput.value.toLowerCase();
      grid.innerHTML = "";

      const filtered = recipesCache.filter((r) => {
        const matchCat =
          currentCategory === "ALL" ||
          (currentCategory === "LIKED" && Boolean(currentUser && r.likedByMe)) ||
          r.category_name === currentCategory;

        const matchText =
          (r.title || "").toLowerCase().includes(keyword) ||
          (r.creator || "").toLowerCase().includes(keyword) ||
          (r.tags || []).join("").toLowerCase().includes(keyword);

        return matchCat && matchText;
      });

      if (filtered.length === 0) {
        grid.innerHTML = `<p class="empty-msg">該当するレシピが見つかりませんでした。</p>`;
        return;
      }

      filtered.forEach((recipe) => {
        const liked = Boolean(currentUser && recipe.likedByMe);
        const count = Number(recipe.likeCount ?? recipe.initialLikes ?? 0);
        const canDelete =
          !recipe.isDefault &&
          currentUser &&
          (recipe.creatorUsername === currentUser.username || recipe.creator === currentUser.nickname);

        const card = document.createElement("div");
        card.className = "recipe-card";
        card.innerHTML = `
          <div class="card-top-row">
            <span class="card-badge">${recipe.category_name}</span>
            <div class="card-actions">
              <button type="button" class="like-btn ${liked ? "liked" : ""}" data-id="${recipe.recipi_id}">
                <span class="heart">${liked ? "❤️" : "🤍"}</span>
                <span class="like-count">${count}</span>
              </button>
              ${canDelete ? `<button type="button" class="btn-icon delete-recipe-btn" data-id="${recipe.recipi_id}" title="投稿を削除">🗑</button>` : ""}
            </div>
          </div>
          <a href="${buildViewerUrl(recipe)}" class="card-link">
            <h2>${recipe.title}</h2>
            <p class="creator">by @${recipe.creator}</p>
            <p class="desc">${recipe.description}</p>
            <div class="tags">${(recipe.tags || []).map((t) => `<span>${t}</span>`).join("")}</div>
            <div class="meta-id">ID: ${recipe.recipi_id}</div>
          </a>
        `;

        const likeBtn = card.querySelector(".like-btn");
        likeBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!currentUser) {
            openAuthModal("いいねするにはユーザー登録（またはログイン）が必要です。", "register");
            return;
          }
          try {
            const res = await apiJson("/api/likes", {
              method: "POST",
              body: JSON.stringify({
                recipi_id: recipe.recipi_id,
                username: currentUser.username,
              }),
            });
            recipe.likedByMe = res.liked;
            recipe.likeCount = res.likeCount;
            renderRecipes();
          } catch (err) {
            alert(err.message);
          }
        });

        const deleteBtn = card.querySelector(".delete-recipe-btn");
        if (deleteBtn) {
          deleteBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            if (!confirm(`「${recipe.title}」を削除しますか？`)) return;
            try {
              await apiJson(
                `/api/recipes?id=${encodeURIComponent(recipe.recipi_id)}&username=${encodeURIComponent(currentUser.username)}`,
                { method: "DELETE" }
              );
              await loadRecipes();
              renderRecipes();
            } catch (err) {
              alert(err.message);
            }
          });
        }

        grid.appendChild(card);
      });
    }

    exportDatBtn.addEventListener("click", () => {
      const datString = encodeDatPayload(recipesCache);
      const blob = new Blob([datString], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lecipie-recipes-${dateStr}.dat`;
      a.click();
      URL.revokeObjectURL(url);
    });

    importDatBtn.addEventListener("click", () => {
      importDatInput.value = "";
      importDatInput.click();
    });

    importDatInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const importedRecipes = decodeDatPayload(text);
        const res = await apiJson("/api/recipes", {
          method: "POST",
          body: JSON.stringify({ recipes: importedRecipes }),
        });
        await loadRecipes();
        renderRecipes();
        alert(`${res.imported}件のレシピを .dat からCloudflare D1へ読み込みました。`);
      } catch (err) {
        alert(`読み込みに失敗しました: ${err.message}`);
      }
    });

    function openModal() {
      if (!currentUser) {
        openAuthModal("レシピを投稿するにはユーザー登録（またはログイン）が必要です。", "register");
        return;
      }
      postCreatorInput.value = currentUser.nickname;
      postModal.hidden = false;
      document.getElementById("postTitle").focus();
    }

    function closeModal() {
      postModal.hidden = true;
    }

    function createIngredientRow() {
      const row = document.createElement("div");
      row.className = "dynamic-row";
      row.innerHTML = `
        <input type="text" class="ing-name" required placeholder="材料名">
        <input type="text" class="ing-amount" required placeholder="分量">
        <button type="button" class="btn-icon remove-row-btn" title="削除">🗑</button>
      `;
      return row;
    }

    function createStepRow(stepNumber) {
      const row = document.createElement("div");
      row.className = "dynamic-row";
      row.innerHTML = `
        <input type="text" class="step-text" required placeholder="手順${stepNumber}を入力">
        <button type="button" class="btn-icon remove-row-btn" title="削除">🗑</button>
      `;
      return row;
    }

    openPostModalBtn.addEventListener("click", openModal);
    closePostModalBtn.addEventListener("click", closeModal);
    cancelPostBtn.addEventListener("click", closeModal);
    postModal.addEventListener("click", (e) => {
      if (e.target === postModal) closeModal();
    });

    addIngredientBtn.addEventListener("click", () => {
      ingredientInputs.appendChild(createIngredientRow());
    });

    addStepBtn.addEventListener("click", () => {
      const nextNum = stepInputs.querySelectorAll(".dynamic-row").length + 1;
      stepInputs.appendChild(createStepRow(nextNum));
    });

    document.addEventListener("click", (e) => {
      const removeBtn = e.target.closest(".remove-row-btn");
      if (!removeBtn) return;
      const list = removeBtn.closest(".dynamic-list");
      if (list && list.querySelectorAll(".dynamic-row").length > 1) {
        removeBtn.closest(".dynamic-row").remove();
      }
    });

    recipePostForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser) {
        closeModal();
        openAuthModal("レシピを投稿するにはユーザー登録（またはログイン）が必要です。", "register");
        return;
      }

      const ingredients = [...ingredientInputs.querySelectorAll(".dynamic-row")]
        .map((row) => ({
          name: row.querySelector(".ing-name").value.trim(),
          amount: row.querySelector(".ing-amount").value.trim(),
        }))
        .filter((item) => item.name && item.amount);

      const steps = [...stepInputs.querySelectorAll(".step-text")]
        .map((input) => input.value.trim())
        .filter(Boolean);

      if (ingredients.length === 0 || steps.length === 0) return;

      const youtubeUrl = document.getElementById("postYoutubeUrl")?.value.trim() || "";
      const tiktokUrl = document.getElementById("postTiktokUrl")?.value.trim() || "";

      const payload = {
        username: currentUser.username,
        recipi_id: generateRecipeId(),
        title: document.getElementById("postTitle").value.trim(),
        category_name: document.getElementById("postCategory").value,
        tags: normalizeTags(document.getElementById("postTags").value),
        youtubeUrl,
        tiktokUrl,
        description: document.getElementById("postDesc").value.trim(),
        time: document.getElementById("postTime").value.trim() || "15分",
        servings: document.getElementById("postServings").value.trim() || "2人分",
        ingredients,
        steps,
      };

      try {
        await apiJson("/api/recipes", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await loadRecipes();
        recipePostForm.reset();
        postCreatorInput.value = currentUser.nickname;
        ingredientInputs.innerHTML = "";
        ingredientInputs.appendChild(createIngredientRow());
        stepInputs.innerHTML = "";
        stepInputs.appendChild(createStepRow(1));
        closeModal();
        renderRecipes();
      } catch (err) {
        alert(err.message);
      }
    });

    themeToggle.addEventListener("click", () => {
      currentMode = currentMode === "dark" ? "light" : "dark";
      applyTheme();
      renderRecipes();
    });

    document.querySelectorAll(".cat-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.cat === "LIKED" && !currentUser) {
          openAuthModal("いいね済みを見るにはユーザー登録（またはログイン）が必要です。", "register");
          return;
        }
        document.querySelectorAll(".cat-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentCategory = btn.dataset.cat;
        renderRecipes();
      });
    });

    searchInput.addEventListener("input", renderRecipes);

    applyTheme();
    (async () => {
      currentUser = await fetchCurrentUser();
      updateAuthUI();
      await loadRecipes();
      renderRecipes();
    })();
  }

  // ==========================================
  // レシピ詳細ページ (lecipies/reader/viewer.html)
  // ==========================================
  if (pageType === "viewer") {
    function parseLecipieParams() {
      const rawQuery = (window.location.search + window.location.hash).replace(/^\?/, "");
      const result = {};
      rawQuery.split("&").forEach((pair) => {
        if (!pair) return;
        const eqIndex = pair.indexOf("=");
        if (eqIndex === -1) return;
        const key = decodeURIComponent(pair.slice(0, eqIndex));
        const val = decodeURIComponent(pair.slice(eqIndex + 1));
        result[key] = val;
      });
      return result;
    }

    const params = parseLecipieParams();
    const title = params.title || "無題のレシピ";
    const creator = params.creator || "unknown";
    let mode = params.mode || "light";
    const categoryName = params.category_name || "未分類";
    const rawTag = params.tag || "";
    const recipiId = params.recipi_id || "";

    document.title = `${title} (${creator}) - Lecipie`;

    function applyViewerTheme() {
      document.body.setAttribute("data-theme", mode);
    }
    applyViewerTheme();

    document.getElementById("modeSwitchBtn").addEventListener("click", () => {
      mode = mode === "dark" ? "light" : "dark";
      applyViewerTheme();
      const updatedUrl = `./viewer.html?title=${encodeURIComponent(title)}&creator=${encodeURIComponent(creator)}&mode=${mode}&category_name=${encodeURIComponent(categoryName)}&tag=${rawTag}&recipi_id=${encodeURIComponent(recipiId)}`;
      history.replaceState(null, "", updatedUrl);
    });

    const tagList = rawTag
      .split("#")
      .filter((t) => t.trim() !== "")
      .map((t) => `#${t}`);

    const container = document.getElementById("recipeContent");
    const viewerUserBadge = document.getElementById("viewerUserBadge");

    (async () => {
      const currentUser = await fetchCurrentUser();
      if (viewerUserBadge) {
        if (currentUser) {
          viewerUserBadge.textContent = `${currentUser.nickname} (@${currentUser.username})`;
          viewerUserBadge.classList.add("logged-in");
        } else {
          viewerUserBadge.textContent = "未登録（ゲスト）";
          viewerUserBadge.classList.remove("logged-in");
        }
      }

      let recipeDetail = null;
      if (recipiId) {
        const q = new URLSearchParams({ id: recipiId });
        if (currentUser) q.set("username", currentUser.username);
        const data = await apiJson(`/api/recipes?${q.toString()}`).catch(() => ({ recipe: null }));
        recipeDetail = data.recipe;
      }

      const likedInit = Boolean(currentUser && recipeDetail?.likedByMe);
      const countInit = Number(recipeDetail?.likeCount ?? recipeDetail?.initialLikes ?? 0);

      const likeHtml = recipiId
        ? `
          <button type="button" id="detailLikeBtn" class="like-btn like-btn-lg ${likedInit ? "liked" : ""}">
            <span class="heart">${likedInit ? "❤️" : "🤍"}</span>
            <span>いいね</span>
            <strong class="like-count">${countInit}</strong>
          </button>
        `
        : "";

      if (recipeDetail) {
        const youtubeHtml = buildYoutubeEmbedHtml(recipeDetail.youtubeUrl);
        const tiktokHtml = buildTiktokEmbedHtml(recipeDetail.tiktokUrl);
        container.innerHTML = `
          <div class="detail-header">
            <span class="badge-category">カテゴリ: ${categoryName}</span>
            <span class="badge-id">ID: ${recipiId}</span>
          </div>
          <div class="detail-title-row">
            <h1 class="detail-title">${title}</h1>
            ${likeHtml}
          </div>
          <p class="detail-creator">投稿者: <strong>@${creator}</strong></p>
          <div class="detail-tags">
            ${tagList.map((tag) => `<span class="tag-pill">${tag}</span>`).join("")}
          </div>
          <p class="detail-desc">${recipeDetail.description}</p>
          <div class="detail-meta-box">
            <span>⏱ 調理時間: ${recipeDetail.time}</span>
            <span>🍽 分量: ${recipeDetail.servings}</span>
          </div>
          ${youtubeHtml}
          ${tiktokHtml}
          <section class="detail-section">
            <h2>材料</h2>
            <ul class="ingredient-list">
              ${recipeDetail.ingredients.map((ing) => `
                <li><span>${ing.name}</span><strong>${ing.amount}</strong></li>
              `).join("")}
            </ul>
          </section>
          <section class="detail-section">
            <h2>作り方</h2>
            <ol class="step-list">
              ${recipeDetail.steps.map((step) => `<li>${step}</li>`).join("")}
            </ol>
          </section>
        `;
      } else {
        container.innerHTML = `
          <div class="detail-header">
            <span class="badge-category">カテゴリ: ${categoryName}</span>
            <span class="badge-id">ID: ${recipiId || "なし"}</span>
          </div>
          <div class="detail-title-row">
            <h1 class="detail-title">${title}</h1>
            ${likeHtml}
          </div>
          <p class="detail-creator">投稿者: <strong>@${creator}</strong></p>
          <div class="detail-tags">
            ${tagList.map((tag) => `<span class="tag-pill">${tag}</span>`).join("")}
          </div>
          <div class="notice-box">
            このレシピID（<code>${recipiId}</code>）の本文データはCloudflare D1にまだ登録されていません。
          </div>
        `;
      }

      const detailLikeBtn = document.getElementById("detailLikeBtn");
      if (detailLikeBtn && recipiId) {
        detailLikeBtn.addEventListener("click", async () => {
          if (!currentUser) {
            alert("いいねするにはユーザー登録が必要です。トップページから登録してください。");
            window.location.href = "../../index.html";
            return;
          }
          try {
            const res = await apiJson("/api/likes", {
              method: "POST",
              body: JSON.stringify({
                recipi_id: recipiId,
                username: currentUser.username,
              }),
            });
            detailLikeBtn.classList.toggle("liked", res.liked);
            detailLikeBtn.querySelector(".heart").textContent = res.liked ? "❤️" : "🤍";
            detailLikeBtn.querySelector(".like-count").textContent = res.likeCount;
          } catch (err) {
            alert(err.message);
          }
        });
      }
    })();
  }
})();