// trainer.js — runs inside VSCode webview
// Communicates with the extension host via acquireVsCodeApi()

(function () {
  const vscode = acquireVsCodeApi();

  /* ---------- word banks ---------- */
  const BANKS = {
    ru: [
      "и","в","не","на","я","что","он","с","как","но","да","к","у","за","о",
      "это","так","мы","вы","от","же","для","до","по","еще","или","там","тут",
      "дом","книга","солнце","город","работа","музыка","друг","утро","вечер",
      "вода","камень","ветер","облако","море","лес","дорога","свет","звезда",
      "программа","сообщение","клавиатура","разработка","эксперимент",
      "интерфейс","алгоритм","последовательность","оптимизация","архитектура"
    ],
    en: [
      "the","and","you","that","for","not","with","but","are","this","have",
      "from","they","one","all","can","when","what","your","make","like","time",
      "code","data","file","input","output","value","array","object","string",
      "model","prompt","token","query","logic","cache","stream","buffer",
      "experiment","developer","keyboard","framework","interface","algorithm"
    ],
    code: [
      "function","return","const","let","async","await","import","export",
      "class","extends","try","catch","throw","new","null","undefined","this",
      "if","else","for","while","switch","case","break","continue","yield",
      "Promise","Array","Object","Map","Set","forEach","filter","reduce",
      "console.log","Math.random","JSON.parse","Array.from"
    ]
  };
  function getBank() {
    const lang = (document.body.dataset.wordlang || "mixed").toLowerCase();
    if (lang === "ru") return BANKS.ru;
    if (lang === "en") return BANKS.en;
    if (lang === "code") return BANKS.code;
    return BANKS.ru.concat(BANKS.en);
  }

  /* ---------- state ---------- */
  const state = {
    active: false,        // LLM считается «думающей»
    words: [],
    wordIdx: 0,
    charIdx: 0,
    charsTyped: 0,
    errors: 0,
    sessionStart: null,
    sessions: 0,
  };

  /* ---------- DOM ---------- */
  const dot          = document.getElementById("dot");
  const statusText   = document.getElementById("status-text");
  const wordsBox     = document.getElementById("words");
  const wordsInner   = document.getElementById("words-inner");
  const pauseOverlay = document.getElementById("pause-overlay");
  const hiddenInput  = document.getElementById("hidden-input");
  const reasonEl     = document.getElementById("reason");

  /* ---------- words ---------- */
  function pickWords(n) {
    const bank = getBank();
    const out = [];
    for (let i = 0; i < n; i++) out.push(bank[Math.floor(Math.random() * bank.length)]);
    return out;
  }
  function ensureBuffer() {
    if (state.words.length - state.wordIdx < 12) {
      state.words = state.words.concat(pickWords(30));
    }
  }
  function escapeHTML(s) {
    return s.replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
  }
  function renderWords() {
    let html = "";
    for (let w = 0; w < state.words.length; w++) {
      const word = state.words[w];
      const isDone = w < state.wordIdx;
      const isCurrent = w === state.wordIdx;
      html += `<span class="word ${isDone ? "done" : ""}">`;
      for (let c = 0; c < word.length; c++) {
        let cls = "pending";
        if (isDone) cls = "correct";
        else if (isCurrent) {
          if (c < state.charIdx) cls = "correct";
          else if (c === state.charIdx) cls = "current pending";
          else cls = "pending";
        }
        html += `<span class="ch ${cls}">${escapeHTML(word[c])}</span>`;
      }
      html += `</span>`;
    }
    wordsInner.innerHTML = html;
  }

  /* ---------- stats ---------- */
  function updateStats() {
    const acc = state.charsTyped === 0
      ? 100
      : Math.max(0, Math.round(((state.charsTyped - state.errors) / state.charsTyped) * 100));
    document.getElementById("stat-acc").textContent = acc + "%";
    document.getElementById("stat-chars").textContent = state.charsTyped;
    document.getElementById("stat-err").textContent = state.errors;
    let wpm = 0;
    if (state.sessionStart) {
      const minutes = (performance.now() - state.sessionStart) / 60000;
      if (minutes > 0) wpm = Math.round((state.charsTyped / 5) / minutes);
    }
    document.getElementById("stat-wpm").textContent = wpm;
    document.getElementById("stat-sessions").textContent = state.sessions;
  }

  /* ---------- typing ---------- */
  function handleKey(e) {
    if (!state.active) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") return;
    if (state.sessionStart === null) state.sessionStart = performance.now();

    const word = state.words[state.wordIdx];
    if (!word) return;

    if (e.key === " ") {
      e.preventDefault();
      if (state.charIdx >= word.length) {
        state.wordIdx++; state.charIdx = 0;
      } else {
        state.errors++; state.wordIdx++; state.charIdx = 0;
      }
      ensureBuffer(); renderWords(); updateStats();
      return;
    }
    if (e.key === "Backspace") {
      e.preventDefault();
      if (state.charIdx > 0) { state.charIdx--; renderWords(); }
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      const expected = word[state.charIdx];
      state.charsTyped++;
      if (e.key === expected) state.charIdx++;
      else state.errors++;
      renderWords(); updateStats();
    }
  }

  /* ---------- start / stop ---------- */
  function start(reason) {
    state.active = true;
    state.sessionStart = null;
    state.sessions++;
    state.words = pickWords(30);
    state.wordIdx = 0; state.charIdx = 0;
    pauseOverlay.classList.remove("shown");
    wordsBox.classList.remove("disabled");
    statusText.textContent = "LLM думает — тренируйся";
    dot.className = "dot thinking";
    reasonEl.textContent = reason ? `источник: ${reason}` : "";
    hiddenInput.focus({ preventScroll: true });
    renderWords(); updateStats();
  }
  function stop(reason) {
    state.active = false;
    pauseOverlay.classList.add("shown");
    wordsBox.classList.add("disabled");
    statusText.textContent = "LLM ответила — фокус ушёл";
    dot.className = "dot ready";
    reasonEl.textContent = reason ? `источник: ${reason}` : "";
    // host will refocus terminal/editor based on user config
    vscode.postMessage({ type: "focusRequested" });
  }

  /* ---------- host messages ---------- */
  window.addEventListener("message", (event) => {
    const m = event.data || {};
    if (m.type === "llm:start") start(m.reason || "manual");
    else if (m.type === "llm:stop") stop(m.reason || "manual");
    else if (m.type === "llm:toggle") {
      if (state.active) stop("toggle"); else start("toggle");
    }
  });

  /* ---------- global key listener ---------- */
  document.addEventListener("keydown", (e) => {
    if (!state.active) return;
    handleKey(e);
  });
  wordsBox.addEventListener("click", () => {
    if (state.active) hiddenInput.focus({ preventScroll: true });
  });

  /* ---------- init ---------- */
  state.words = pickWords(30);
  renderWords();
  updateStats();
  vscode.postMessage({ type: "ready" });
})();
