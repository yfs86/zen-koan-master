/**
 * 《禪堂對坐》主互動邏輯控制器
 * 自然人機對談 + 百則公案全卷調閱 + 持續靜心伴音與引磬木魚清音
 */
(function () {
  const STATE_KEY = "zen_koan_state_v2";

  const defaultState = {
    unlockedKoans: {}
  };

  let state = loadState();
  let conversationHistory = [];
  let sessionUsedKoanIds = [];
  let lastKoan = null;
  let isBusy = false;
  let compendiumTopic = "all";
  let compendiumSearch = "";
  let audioUnlocked = false;

  const isTouchDevice = () =>
    Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

  const TOPIC_KEYWORDS = {
    "選擇": ["選擇", "猶豫", "後悔", "兩難", "決定", "辭職", "工作", "方向"],
    "焦慮": ["焦慮", "失眠", "內耗", "緊繃", "壓力", "胡思亂想", "恐慌", "不安"],
    "人際": ["委屈", "吵架", "別人", "誤會", "流言", "孤獨", "理解", "討好", "界線"],
    "放下": ["放下", "執著", "過去", "遺憾", "面子", "完美", "自責", "包袱"],
    "迷茫": ["迷茫", "空虛", "無聊", "意義", "平凡", "重複", "無常", "疲憊"]
  };

  const el = {
    koanProgress: document.getElementById("koanProgress"),
    masterStage: document.getElementById("masterStage"),
    portraitContainer: document.getElementById("portraitContainer"),
    soundRipple: document.getElementById("soundRipple"),
    masterName: document.getElementById("masterName"),
    masterSubtitle: document.getElementById("masterSubtitle"),
    masterGreeting: document.getElementById("masterGreeting"),
    starterRow: document.getElementById("starterRow"),
    chatStream: document.getElementById("chatStream"),
    askForm: document.getElementById("askForm"),
    questionInput: document.getElementById("questionInput"),
    btnSend: document.getElementById("btnSend"),
    btnAudio: document.getElementById("btnAudio"),
    btnBell: document.getElementById("btnBell"),
    btnWoodblock: document.getElementById("btnWoodblock"),
    ambientTrackSelect: document.getElementById("ambientTrackSelect"),
    btnAmbient: document.getElementById("btnAmbient"),
    ambientVolume: document.getElementById("ambientVolume"),
    audioUnlockHint: document.getElementById("audioUnlockHint"),
    btnCompendium: document.getElementById("btnCompendium"),
    btnResetChat: document.getElementById("btnResetChat"),
    compendiumModal: document.getElementById("compendiumModal"),
    compendiumSummary: document.getElementById("compendiumSummary"),
    koanSearch: document.getElementById("koanSearch"),
    topicFilterBar: document.getElementById("topicFilterBar"),
    koanGrid: document.getElementById("koanGrid"),
    toast: document.getElementById("toast")
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY) || localStorage.getItem("zen_koan_state_v1");
      if (!raw) return { ...defaultState, unlockedKoans: {} };
      const parsed = JSON.parse(raw);
      return {
        unlockedKoans: parsed.unlockedKoans && typeof parsed.unlockedKoans === "object" ? parsed.unlockedKoans : {}
      };
    } catch (_) {
      return { ...defaultState, unlockedKoans: {} };
    }
  }

  function saveState() {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.toast.classList.remove("show");
    }, 2600);
  }

  function triggerRipple() {
    el.soundRipple.classList.remove("pulse");
    void el.soundRipple.offsetWidth;
    el.soundRipple.classList.add("pulse");
  }

  function updateProgress() {
    const count = Object.keys(state.unlockedKoans).length;
    el.koanProgress.textContent = `${count}/${window.ZEN_KOANS.length}`;
  }

  function updateAudioUI() {
    const muted = window.ZenAudio.isMuted();
    const ambient = window.ZenAudio.isAmbientOn();
    el.btnAudio.textContent = muted ? "🔇 音效：關" : "🔔 音效：開";
    el.btnAmbient.textContent = ambient && !muted ? "🍃 伴音：開" : "🍃 伴音：關";
    el.btnAmbient.classList.toggle("on", ambient && !muted);
    el.ambientTrackSelect.value = window.ZenAudio.getAmbientTrack();
    el.ambientVolume.value = Math.round(window.ZenAudio.getAmbientVolume() * 100);
    if (muted || !ambient || audioUnlocked) {
      el.audioUnlockHint.classList.add("hidden");
    } else {
      el.audioUnlockHint.classList.remove("hidden");
    }
  }

  function ensureAudioUnlocked() {
    if (!audioUnlocked) {
      window.ZenAudio.unlockAndStart();
      audioUnlocked = true;
      updateAudioUI();
    }
  }

  /** 溫潤水墨老禪師 SVG 法相 */
  function renderPortrait(mood = "calm") {
    const robe = "#4a463f";
    const sash = "#8a5f36";
    const skin = "#ecd9c2";
    const ink = "#1f1d1a";

    let faceFeatures = "";
    if (mood === "smile" || mood === "tea") {
      faceFeatures = `
        <path d="M99 98 Q106 92 113 98" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <path d="M127 98 Q134 92 141 98" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <path d="M111 114 Q120 121 129 114" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      `;
    } else if (mood === "strike" || mood === "sharp") {
      faceFeatures = `
        <path d="M98 92 L113 96" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M142 92 L127 96" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="106" cy="100" r="2.4" fill="${ink}"/>
        <circle cx="134" cy="100" r="2.4" fill="${ink}"/>
        <path d="M113 116 L127 115" stroke="${ink}" stroke-width="2.3" stroke-linecap="round"/>
      `;
    } else {
      faceFeatures = `
        <path d="M99 95 Q106 91 112 95" stroke="${ink}" stroke-width="2.1" fill="none" stroke-linecap="round"/>
        <path d="M128 95 Q134 91 141 95" stroke="${ink}" stroke-width="2.1" fill="none" stroke-linecap="round"/>
        <circle cx="106" cy="100" r="2.2" fill="${ink}"/>
        <circle cx="134" cy="100" r="2.2" fill="${ink}"/>
        <path d="M114 114 Q120 117 126 114" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>
      `;
    }

    let propLayer = `
      <ellipse cx="120" cy="184" rx="22" ry="9" fill="${skin}" stroke="${ink}" stroke-width="2"/>
    `;

    if (mood === "tea") {
      propLayer = `
        <path d="M150 168 Q166 164 170 154" stroke="${skin}" stroke-width="9" stroke-linecap="round" fill="none"/>
        <path d="M156 144 L182 144 L177 162 Q169 166 161 162 Z" fill="#6f4e37" stroke="${ink}" stroke-width="2"/>
        <path d="M164 136 Q162 128 167 122 M173 137 Q176 128 171 122" stroke="#847c6f" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      `;
    } else if (mood === "finger") {
      propLayer = `
        <path d="M150 165 Q166 154 166 135" stroke="${skin}" stroke-width="9" stroke-linecap="round" fill="none"/>
        <line x1="166" y1="135" x2="166" y2="108" stroke="${skin}" stroke-width="6.5" stroke-linecap="round"/>
        <line x1="166" y1="135" x2="166" y2="108" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>
      `;
    } else if (mood === "strike") {
      propLayer = `
        <g transform="rotate(-20 168 158)">
          <rect x="160" y="84" width="11" height="86" rx="4" fill="#9a6434" stroke="${ink}" stroke-width="2"/>
        </g>
        <path d="M148 164 Q162 150 172 162" stroke="${skin}" stroke-width="9" stroke-linecap="round" fill="none"/>
      `;
    }

    el.portraitContainer.innerHTML = `
      <svg viewBox="0 0 240 250" width="100%" height="100%" aria-label="老禪師法相">
        <ellipse cx="120" cy="224" rx="82" ry="18" fill="#cbbba0" stroke="${ink}" stroke-width="2"/>
        <path d="M52 216 Q56 146 95 134 L145 134 Q184 146 188 216 Z" fill="${robe}" stroke="${ink}" stroke-width="2.4"/>
        <path d="M92 135 L138 194 L168 164" fill="none" stroke="${sash}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M95 135 L120 162 L145 135" fill="none" stroke="#fcf8f0" stroke-width="2.8" stroke-linecap="round"/>
        <ellipse cx="86" cy="103" rx="6" ry="12" fill="${skin}" stroke="${ink}" stroke-width="2"/>
        <ellipse cx="154" cy="103" rx="6" ry="12" fill="${skin}" stroke="${ink}" stroke-width="2"/>
        <circle cx="120" cy="98" r="34" fill="${skin}" stroke="${ink}" stroke-width="2.3"/>
        <path d="M92 91 Q102 87 112 90" stroke="#f7f4ee" stroke-width="3.2" fill="none" stroke-linecap="round"/>
        <path d="M148 91 Q138 87 128 90" stroke="#f7f4ee" stroke-width="3.2" fill="none" stroke-linecap="round"/>
        <path d="M108 123 Q120 152 132 123 Q120 142 108 123 Z" fill="#f4f0e8" stroke="${ink}" stroke-width="1.4"/>
        ${faceFeatures}
        ${propLayer}
      </svg>
    `;
  }

  function appendUserMessage(text, gestureLabel) {
    if (el.starterRow) {
      el.starterRow.style.display = "none";
    }
    const div = document.createElement("div");
    div.className = "msg-user";
    if (gestureLabel) {
      const tag = document.createElement("span");
      tag.className = "msg-tag";
      tag.textContent = gestureLabel;
      div.appendChild(tag);
    }
    const body = document.createElement("span");
    body.textContent = text;
    div.appendChild(body);
    el.chatStream.appendChild(div);
    scrollToBottom();
  }

  function appendLoading() {
    const div = document.createElement("div");
    div.className = "msg-loading";
    div.innerHTML = `<span class="dot-pulse"></span><span>老禪師靜聽片刻……</span>`;
    el.chatStream.appendChild(div);
    scrollToBottom();
    return div;
  }

  function unlockKoan(koan, userQuestion) {
    if (!koan || !koan.id) return;
    if (!state.unlockedKoans[koan.id]) {
      state.unlockedKoans[koan.id] = {
        unlockedAt: new Date().toISOString(),
        question: userQuestion
      };
      saveState();
      updateProgress();
      showToast(`📜 印證公案：〈${koan.title}〉已記於《問道錄》`);
    }
  }

  function appendMasterReply(result, userQuestion) {
    const isSharp = result.mood === "strike" || result.mood === "sharp";
    const card = document.createElement("article");
    card.className = `msg-master${isSharp ? " sharp" : ""}`;

    // 自然分段文字
    const prose = document.createElement("div");
    prose.className = "master-prose";
    const paragraphs = String(result.reply || "")
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    paragraphs.forEach((pText) => {
      const p = document.createElement("p");
      p.textContent = pText;
      prose.appendChild(p);
    });
    card.appendChild(prose);

    // 若無對應公案（寒暄、語意未明），提供柔和的引導話題，不硬套公案印記
    if (Array.isArray(result.suggestedTopics) && result.suggestedTopics.length > 0) {
      const topicRow = document.createElement("div");
      topicRow.className = "suggested-topics-row";
      result.suggestedTopics.forEach((topic) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "starter-chip";
        chip.textContent = topic;
        chip.addEventListener("click", () => {
          if (!isBusy) submitQuestion(topic);
        });
        topicRow.appendChild(chip);
      });
      card.appendChild(topicRow);
    }

    // 有契機公案時，在對話下方附上明確指引讓測試者點擊查閱公案原典
    if (result.koan) {
      lastKoan = result.koan;
      if (!sessionUsedKoanIds.includes(result.koan.id)) {
        sessionUsedKoanIds.push(result.koan.id);
      }

      const sealRow = document.createElement("div");
      sealRow.className = "koan-seal-row";

      const sealBtn = document.createElement("button");
      sealBtn.type = "button";
      sealBtn.className = "koan-seal-btn";
      sealBtn.textContent = `📖 欲了解此語背後的古人公案？點此查閱〈${result.koan.title}〉（${result.koan.source}） ▾`;
      sealRow.appendChild(sealBtn);
      card.appendChild(sealRow);

      const drawer = document.createElement("div");
      drawer.className = "koan-drawer";
      drawer.innerHTML = `
        <div class="koan-drawer-head">
          <span>${escapeHtml(result.koan.title)}（${escapeHtml(result.koan.master)}）</span>
          <span>${escapeHtml(result.koan.source)}</span>
        </div>
        <div class="koan-drawer-quote">「${escapeHtml(result.koan.quote)}」</div>
        <p>${escapeHtml(result.koan.story)}</p>
        <div class="koan-drawer-essence">破執心法：${escapeHtml(result.koan.essence)}</div>
      `;

      if (Array.isArray(result.relatedKoans) && result.relatedKoans.length > 0) {
        const relRow = document.createElement("div");
        relRow.className = "related-koans-row";
        relRow.innerHTML = `<span>相近公案：</span>`;
        result.relatedKoans.forEach((rk) => {
          const rBtn = document.createElement("button");
          rBtn.type = "button";
          rBtn.className = "related-koan-btn";
          rBtn.textContent = `〈${rk.title}〉`;
          rBtn.addEventListener("click", () => {
            if (!isBusy) {
              submitQuestion(`想聽師父聊聊〈${rk.title}〉這則公案。`);
            }
          });
          relRow.appendChild(rBtn);
        });
        drawer.appendChild(relRow);
      }

      sealBtn.addEventListener("click", () => {
        const opened = drawer.classList.toggle("open");
        sealBtn.textContent = opened
          ? `📖 收起公案原典〈${result.koan.title}〉 ▴`
          : `📖 欲了解此語背後的古人公案？點此查閱〈${result.koan.title}〉（${result.koan.source}） ▾`;
        window.ZenAudio.playWoodblock(0.6);
        scrollToBottom();
      });

      card.appendChild(drawer);
      unlockKoan(result.koan, userQuestion);
    }

    el.chatStream.appendChild(card);
    scrollToBottom();

    renderPortrait(result.mood);
    if (result.mood === "strike") {
      el.masterStage.classList.remove("shake-stage");
      void el.masterStage.offsetWidth;
      el.masterStage.classList.add("shake-stage");
    }
    window.ZenAudio.playByMood(result.mood);
    triggerRipple();
  }

  function appendErrorCard(message) {
    const errDiv = document.createElement("div");
    errDiv.className = "msg-master sharp";
    errDiv.innerHTML = `
      <div class="master-prose">
        <p style="color: var(--cinnabar);">${escapeHtml(message)}</p>
      </div>
    `;
    el.chatStream.appendChild(errDiv);
    scrollToBottom();
  }

  async function submitQuestion(rawText, gestureInfo = null) {
    if (isBusy) return;
    const text = (rawText || "").trim();
    if (!text) return;

    ensureAudioUnlocked();
    window.ZenAudio.playWoodblock(0.55);

    isBusy = true;
    el.btnSend.disabled = true;

    const gestureLabel = gestureInfo ? gestureInfo.label : null;
    appendUserMessage(text, gestureLabel);
    const loadingEl = appendLoading();

    try {
      const seenKoanIds = Object.keys(state.unlockedKoans);
      const result = await window.ZenEngine.ask(text, {
        history: conversationHistory,
        gesture: gestureInfo ? gestureInfo.code : null,
        seenKoanIds,
        sessionUsedKoanIds,
        lastKoan
      });

      loadingEl.remove();
      appendMasterReply(result, text);

      conversationHistory.push({ role: "user", text });
      conversationHistory.push({ role: "assistant", text: result.reply });
      if (conversationHistory.length > 24) {
        conversationHistory = conversationHistory.slice(-24);
      }
    } catch (err) {
      loadingEl.remove();
      appendErrorCard(err.message || "連線發生未知錯誤。");
    } finally {
      isBusy = false;
      el.btnSend.disabled = false;
      if (!isTouchDevice()) {
        el.questionInput.focus();
      }
    }
  }

  function matchesTopic(koan, topic, unlockedIds) {
    if (topic === "all") return true;
    if (topic === "unlocked") return Boolean(unlockedIds[koan.id]);
    const kws = TOPIC_KEYWORDS[topic] || [topic];
    const haystack = `${koan.title} ${koan.attachments.join(" ")} ${koan.keywords.join(" ")} ${koan.essence}`;
    return kws.some((kw) => haystack.includes(kw));
  }

  /** 《問道錄》全卷 100 則公案免金鑰完整調閱 */
  function renderCompendium() {
    const unlockedIds = state.unlockedKoans;
    const total = window.ZEN_KOANS.length;
    const count = Object.keys(unlockedIds).length;
    el.compendiumSummary.textContent = `百則公案藏全卷開放調閱（已於對談印證 ${count} / ${total} 則）`;

    el.topicFilterBar.querySelectorAll(".topic-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.topic === compendiumTopic);
    });

    const q = compendiumSearch.trim().toLowerCase();
    const list = window.ZEN_KOANS.filter((k) => {
      if (!matchesTopic(k, compendiumTopic, unlockedIds)) return false;
      if (!q) return true;
      return (
        k.title.toLowerCase().includes(q) ||
        k.master.toLowerCase().includes(q) ||
        k.source.toLowerCase().includes(q) ||
        k.quote.toLowerCase().includes(q) ||
        k.story.toLowerCase().includes(q) ||
        k.essence.toLowerCase().includes(q) ||
        k.attachments.some((a) => a.toLowerCase().includes(q)) ||
        k.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });

    el.koanGrid.innerHTML = "";
    if (list.length === 0) {
      el.koanGrid.innerHTML = `<p style="grid-column: 1 / -1; color: var(--ink-muted); padding: 20px 0;">查無符合條件的公案。</p>`;
      return;
    }

    list.forEach((koan) => {
      const record = unlockedIds[koan.id];
      const card = document.createElement("div");
      card.className = `koan-card${record ? " encountered" : ""}`;

      card.innerHTML = `
        <div class="koan-card-top">
          <h4>${escapeHtml(koan.title)}</h4>
          ${record
            ? `<span class="koan-card-badge">已印證</span>`
            : `<span class="koan-card-src">${escapeHtml(koan.source)}</span>`}
        </div>
        <div class="koan-card-src">${escapeHtml(koan.master)}・${escapeHtml(koan.source)}</div>
        <div class="koan-card-quote">「${escapeHtml(koan.quote)}」</div>
        <p class="koan-card-story">${escapeHtml(koan.story)}</p>
        <p class="koan-card-essence">破執心法：${escapeHtml(koan.essence)}</p>
        <div class="koan-card-footer">
          <span class="koan-card-asked">
            ${record ? `結緣提問：${escapeHtml(record.question)}` : `相契執念：${escapeHtml(koan.attachments.join("、"))}`}
          </span>
          <button class="koan-ask-btn" type="button">請教此公案</button>
        </div>
      `;

      card.querySelector(".koan-ask-btn").addEventListener("click", () => {
        closeModal(el.compendiumModal);
        if (!isBusy) {
          submitQuestion(`想請教老禪師關於〈${koan.title}〉這則公案。`);
        }
      });

      el.koanGrid.appendChild(card);
    });
  }

  function openModal(modalEl) {
    modalEl.classList.add("open");
  }

  function closeModal(modalEl) {
    modalEl.classList.remove("open");
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function scrollToBottom() {
    el.chatStream.scrollTop = el.chatStream.scrollHeight;
  }

  function resetChat() {
    conversationHistory = [];
    sessionUsedKoanIds = [];
    lastKoan = null;
    const children = Array.from(el.chatStream.children);
    children.slice(1).forEach((node) => node.remove());
    if (el.starterRow) {
      el.starterRow.style.display = "flex";
    }
    el.masterGreeting.textContent = window.ZEN_MASTER.greeting;
    renderPortrait("calm");
    triggerRipple();
    ensureAudioUnlocked();
    window.ZenAudio.playBell(0.8);
    showToast("已重新開始這場對話");
  }

  function bindEvents() {
    // 瀏覽器首次互動時自動啟動持續靜心伴音
    const firstGestureUnlock = () => {
      ensureAudioUnlocked();
      document.removeEventListener("pointerdown", firstGestureUnlock);
      document.removeEventListener("keydown", firstGestureUnlock);
    };
    document.addEventListener("pointerdown", firstGestureUnlock, { passive: true });
    document.addEventListener("keydown", firstGestureUnlock, { passive: true });

    el.audioUnlockHint.addEventListener("click", () => {
      ensureAudioUnlocked();
      showToast("🍃 禪堂靜心伴音已開啟");
    });

    // 起始引導提問
    document.querySelectorAll(".starter-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isBusy) {
          submitQuestion(btn.dataset.q);
        }
      });
    });

    // 禪堂法器清音互動
    el.btnBell.addEventListener("click", () => {
      if (window.ZenAudio.isMuted()) {
        window.ZenAudio.toggleMute();
      }
      ensureAudioUnlocked();
      updateAudioUI();
      window.ZenAudio.playBell(1.0);
      triggerRipple();
    });

    el.btnWoodblock.addEventListener("click", () => {
      if (window.ZenAudio.isMuted()) {
        window.ZenAudio.toggleMute();
      }
      ensureAudioUnlocked();
      updateAudioUI();
      window.ZenAudio.playWoodblock(1.0);
      triggerRipple();
    });

    el.ambientTrackSelect.addEventListener("change", (e) => {
      if (window.ZenAudio.isMuted()) {
        window.ZenAudio.toggleMute();
      }
      audioUnlocked = true;
      window.ZenAudio.setAmbientTrack(e.target.value);
      if (!window.ZenAudio.isAmbientOn()) {
        window.ZenAudio.toggleAmbient();
      }
      updateAudioUI();
      triggerRipple();
    });

    el.btnAmbient.addEventListener("click", () => {
      audioUnlocked = true;
      const isOn = window.ZenAudio.toggleAmbient();
      updateAudioUI();
      if (isOn) {
        triggerRipple();
        showToast("🍃 已開啟靜心伴音");
      } else {
        showToast("已暫停靜心伴音");
      }
    });

    el.ambientVolume.addEventListener("input", (e) => {
      window.ZenAudio.setAmbientVolume(Number(e.target.value) / 100);
    });

    // 奉茶 / 合十靜默 / 重置
    document.querySelectorAll(".gesture-btn[data-gesture]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (isBusy) return;
        const g = btn.dataset.gesture;
        if (g === "tea") {
          submitQuestion("端起茶壺替師父斟了一碗熱茶。", { code: "奉茶", label: "🍵 奉茶" });
        } else if (g === "silence") {
          submitQuestion("合十靜默坐著，沒有多說什麼。", { code: "靜默", label: "🙏 合十靜默" });
        }
      });
    });

    el.btnResetChat.addEventListener("click", resetChat);

    // 發話送出
    el.askForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = el.questionInput.value;
      if (!val.trim() || isBusy) return;
      el.questionInput.value = "";
      el.questionInput.style.height = "44px";
      submitQuestion(val);
    });

    el.questionInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !isTouchDevice()) {
        e.preventDefault();
        el.askForm.requestSubmit();
      }
    });

    el.questionInput.addEventListener("input", () => {
      el.questionInput.style.height = "44px";
      el.questionInput.style.height = `${Math.min(el.questionInput.scrollHeight, 120)}px`;
    });

    // 頂部總音效開關
    el.btnAudio.addEventListener("click", () => {
      audioUnlocked = true;
      window.ZenAudio.toggleMute();
      updateAudioUI();
    });

    // 《問道錄》百則公案藏
    el.btnCompendium.addEventListener("click", () => {
      renderCompendium();
      openModal(el.compendiumModal);
    });

    el.topicFilterBar.querySelectorAll(".topic-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        compendiumTopic = btn.dataset.topic;
        renderCompendium();
      });
    });

    el.koanSearch.addEventListener("input", (e) => {
      compendiumSearch = e.target.value;
      renderCompendium();
    });

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.close);
        if (target) closeModal(target);
      });
    });

    el.compendiumModal.addEventListener("click", (e) => {
      if (e.target === el.compendiumModal) closeModal(el.compendiumModal);
    });
  }

  function init() {
    updateProgress();
    updateAudioUI();
    renderPortrait("calm");
    bindEvents();
    window.ZenEngine.checkBackend().catch(() => {});
  }

  init();
})();
