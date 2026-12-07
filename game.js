(function () {
  "use strict";

  const BASE_CONFIG = window.ESCAPE_CONFIG;
  const STATE_KEY = "escape_mat_colorful_state_v2";
  const CFG_KEY = "escape_mat_colorful_cfg_v2";

  let cfg = loadConfig();
  let state = loadState();
  let timerId = null;
  let audioCtx = null;
  let activeKeyHandler = null;
  let confettiAnimId = null;

  const startScreen = document.getElementById("start-screen");
  const gameShell = document.getElementById("game-shell");
  const teamInput = document.getElementById("team-name-input");
  const btnStart = document.getElementById("btn-start-game");
  const btnResume = document.getElementById("btn-resume-game");

  const hudTeamName = document.getElementById("hud-team-name");
  const hudTimer = document.getElementById("hud-timer");
  const btnSound = document.getElementById("btn-sound");
  const trayPrompt = document.getElementById("tray-prompt");
  const papersStrip = document.getElementById("papers-strip");

  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalKicker = document.getElementById("modal-kicker");
  const modalTitle = document.getElementById("modal-title");
  const modalBody = document.getElementById("modal-body");
  const modalClose = document.getElementById("modal-close");

  function defaultState() {
    return {
      started: false,
      teamName: "Equipa Arquimedes",
      soundEnabled: true,
      elapsedSeconds: 0,
      unlocked: { box1: false, box2: false, box3: false, door: false }
    };
  }

  function cloneConfig(source) {
    return JSON.parse(JSON.stringify(source));
  }

  function decodeBase64Json(b64) {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const jsonStr = new TextDecoder().decode(bytes);
    return JSON.parse(jsonStr);
  }

  function encodeBase64Json(obj) {
    const jsonStr = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(jsonStr);
    let bin = "";
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin);
  }

  function sanitizeConfig(raw) {
    const base = cloneConfig(BASE_CONFIG);
    base.requireAllBoxes = raw && typeof raw.requireAllBoxes === "boolean" ? raw.requireAllBoxes : true;
    if (raw && Array.isArray(raw.boxes)) {
      base.boxes = base.boxes.map((defBox, idx) => {
        const inc = raw.boxes[idx] || {};
        const digits = defBox.digits;
        const codeOk = typeof inc.code === "string" && new RegExp("^\\d{" + digits + "}$").test(inc.code);
        const letter = typeof inc.letter === "string" && inc.letter.trim() ? inc.letter.trim().slice(0, 6) : defBox.letter;
        return {
          ...defBox,
          code: codeOk ? inc.code : defBox.code,
          letter
        };
      });
    }
    if (raw && raw.door) {
      const doorCodeOk = typeof raw.door.code === "string" && /^\d{4}$/.test(raw.door.code);
      if (doorCodeOk) base.door.code = raw.door.code;
    }
    return base;
  }

  function loadConfig() {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlCfg = params.get("cfg");
      if (urlCfg) {
        return sanitizeConfig(decodeBase64Json(urlCfg));
      }
    } catch (_) {
      // Ignorar parâmetro inválido
    }
    try {
      const saved = localStorage.getItem(CFG_KEY);
      if (saved) return sanitizeConfig(JSON.parse(saved));
    } catch (_) {
      // Ignorar
    }
    return sanitizeConfig(BASE_CONFIG);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        unlocked: { ...defaultState().unlocked, ...(parsed.unlocked || {}) }
      };
    } catch (_) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignorar
    }
  }

  function playTone(kind) {
    if (!state.soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const tone = (freq, delay, dur, type, vol) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + delay);
        gain.gain.setValueAtTime(vol, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur);
      };

      if (kind === "tick") tone(420, 0, 0.045, "triangle", 0.04);
      else if (kind === "error") {
        tone(190, 0, 0.12, "sawtooth", 0.05);
        tone(155, 0.1, 0.14, "sawtooth", 0.05);
      } else if (kind === "unlock") {
        tone(523.25, 0, 0.12, "sine", 0.08);
        tone(659.25, 0.1, 0.12, "sine", 0.08);
        tone(783.99, 0.2, 0.24, "sine", 0.09);
      } else if (kind === "victory") {
        tone(523.25, 0, 0.15, "triangle", 0.08);
        tone(659.25, 0.12, 0.15, "triangle", 0.08);
        tone(783.99, 0.24, 0.15, "triangle", 0.08);
        tone(1046.5, 0.36, 0.45, "triangle", 0.1);
      }
    } catch (_) {
      // Sem som
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function startTimer() {
    stopTimer();
    timerId = window.setInterval(() => {
      if (state.started && !state.unlocked.door) {
        state.elapsedSeconds += 1;
        hudTimer.textContent = formatTime(state.elapsedSeconds);
        if (state.elapsedSeconds % 5 === 0) saveState();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function getBox(id) {
    return cfg.boxes.find((b) => b.id === id);
  }

  // Caixa realista em madeira de carvalho e latão envelhecido — discreta e numerada
  function buildRealisticBoxSvg(boxId, label, num, isUnlocked) {
    const woodId = "wood_" + boxId;
    const brassId = "brass_" + boxId;

    return `
      <svg viewBox="0 0 120 96" aria-hidden="true">
        <defs>
          <linearGradient id="${woodId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#6b4222"/>
            <stop offset="55%" stop-color="#472a13"/>
            <stop offset="100%" stop-color="#2b180a"/>
          </linearGradient>
          <linearGradient id="${brassId}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#c99f54"/>
            <stop offset="50%" stop-color="#946a29"/>
            <stop offset="100%" stop-color="#624315"/>
          </linearGradient>
        </defs>

        <!-- Corpo da caixa -->
        <polygon points="10,36 110,36 114,84 6,84" fill="url(#${woodId})" stroke="#1c0e04" stroke-width="2"/>
        <!-- Cantoneiras de latão envelhecido -->
        <path d="M6,72 L18,72 L18,84 L6,84 Z" fill="url(#${brassId})" opacity="0.82"/>
        <path d="M102,72 L114,72 L114,84 L102,84 Z" fill="url(#${brassId})" opacity="0.82"/>

        ${
          isUnlocked
            ? `
          <polygon points="12,24 108,24 112,38 8,38" fill="#1e1005"/>
          <polygon points="34,26 86,23 89,37 31,37" fill="#ebe0c9" stroke="#b39e79" stroke-width="1"/>
          <polygon points="8,10 112,10 108,26 12,26" fill="url(#${woodId})" stroke="#1c0e04" stroke-width="2"/>
        `
            : `
          <polygon points="14,22 106,22 112,38 8,38" fill="#553216" stroke="#1c0e04" stroke-width="2"/>
          <rect x="53" y="32" width="14" height="12" rx="2" fill="url(#${brassId})" stroke="#2c1b07" stroke-width="1.2"/>
        `
        }

        <!-- Placa gravada apenas com o número da caixa -->
        <rect x="44" y="50" width="32" height="22" rx="4" fill="url(#${brassId})" stroke="#3b260b" stroke-width="1.2"/>
        <text x="60" y="66" text-anchor="middle" font-family="Georgia, serif" font-size="14.5" font-weight="900" fill="#1e1104">${num}</text>
      </svg>
    `;
  }

  function renderRoomState() {
    cfg.boxes.forEach((box, idx) => {
      const unlocked = Boolean(state.unlocked[box.id]);
      const visual = document.getElementById("visual-" + box.id);
      if (visual) {
        visual.innerHTML = buildRealisticBoxSvg(box.id, box.label, idx + 1, unlocked);
      }

      const invSlot = document.getElementById("inv-" + box.id);
      const invState = document.getElementById("inv-state-" + box.id);
      if (invSlot && invState) {
        invSlot.classList.toggle("unlocked", unlocked);
        invState.textContent = unlocked ? "Letra: " + box.letter : "🔒 " + box.digits + " dígitos";
      }
    });

    const doorSlot = document.getElementById("inv-door");
    const doorState = document.getElementById("inv-state-door");
    if (doorSlot && doorState) {
      doorSlot.classList.toggle("unlocked", state.unlocked.door);
      doorState.textContent = state.unlocked.door ? "🔓 Aberta!" : "🔒 4 dígitos";
    }

    papersStrip.innerHTML = cfg.boxes
      .map((box) => {
        const found = Boolean(state.unlocked[box.id]);
        return `
          <button type="button" class="paper-chip ${found ? "found" : ""}" data-open-box="${box.id}">
            <span>${box.label}:</span>
            <span class="paper-chip-letter">${found ? escapeHtml(box.letter) : "?"}</span>
          </button>
        `;
      })
      .join("");

    papersStrip.querySelectorAll("[data-open-box]").forEach((btn) => {
      btn.addEventListener("click", () => {
        playTone("tick");
        openBoxModal(btn.dataset.openBox);
      });
    });

    const foundCount = cfg.boxes.filter((b) => state.unlocked[b.id]).length;
    if (state.unlocked.door) {
      trayPrompt.innerHTML = "<strong>Parabéns!</strong> Abriram todas as caixas e destrancaram a Porta de Saída.";
    } else if (foundCount === 3) {
      trayPrompt.innerHTML =
        "Já tens os <strong>3 pedaços de papel</strong>! Clica na <strong>Porta de Saída</strong> (à direita) e insere o código final de 4 dígitos.";
    } else {
      trayPrompt.innerHTML =
        "<strong>Encontra 3 caixas</strong> na sala para inserires os códigos. Papéis encontrados: <strong>" +
        foundCount +
        "/3</strong>.";
    }
  }

  function init() {
    btnStart.addEventListener("click", () => {
      const name = teamInput.value.trim() || "Equipa Arquimedes";
      const keepSound = state.soundEnabled;
      state = defaultState();
      state.started = true;
      state.teamName = name;
      state.soundEnabled = keepSound;
      saveState();
      enterRoom();
    });

    btnResume.addEventListener("click", () => {
      const typed = teamInput.value.trim();
      if (typed) state.teamName = typed;
      saveState();
      enterRoom();
    });

    if (state.started) {
      btnResume.classList.remove("hidden");
      teamInput.value = state.teamName || "";
    }

    document.getElementById("btn-teacher-start").addEventListener("click", requestTeacherPanel);
    document.getElementById("btn-teacher-hud").addEventListener("click", requestTeacherPanel);

    btnSound.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      btnSound.textContent = state.soundEnabled ? "Som: On" : "Som: Off";
      btnSound.setAttribute("aria-pressed", String(state.soundEnabled));
      saveState();
      if (state.soundEnabled) playTone("tick");
    });

    document.getElementById("btn-reset-game").addEventListener("click", () => {
      if (!window.confirm("Queres reiniciar a sessão e voltar ao início?")) return;
      stopTimer();
      const sound = state.soundEnabled;
      state = defaultState();
      state.soundEnabled = sound;
      saveState();
      closeModal();
      btnResume.classList.add("hidden");
      gameShell.classList.add("hidden");
      startScreen.classList.remove("hidden");
    });

    document.querySelectorAll("[data-box]").forEach((el) => {
      el.addEventListener("click", () => {
        playTone("tick");
        const target = el.dataset.box;
        if (target === "door") openDoorModal();
        else openBoxModal(target);
      });
    });

    document.querySelectorAll(".hud-inventory [data-open-box]").forEach((el) => {
      el.addEventListener("click", () => {
        playTone("tick");
        const target = el.dataset.openBox;
        if (target === "door") openDoorModal();
        else openBoxModal(target);
      });
    });

    modalClose.addEventListener("click", closeModal);
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modalBackdrop.classList.contains("hidden")) {
        closeModal();
      }
    });
  }

  function enterRoom() {
    playTone("tick");
    startScreen.classList.add("hidden");
    gameShell.classList.remove("hidden");
    hudTeamName.textContent = state.teamName;
    hudTimer.textContent = formatTime(state.elapsedSeconds);
    btnSound.textContent = state.soundEnabled ? "Som: On" : "Som: Off";
    btnSound.setAttribute("aria-pressed", String(state.soundEnabled));
    renderRoomState();
    startTimer();
  }

  function openModal(kicker, title, html) {
    cleanupModalKeys();
    modalKicker.textContent = kicker;
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    cleanupModalKeys();
    modalBackdrop.classList.add("hidden");
    modalBody.innerHTML = "";
  }

  function cleanupModalKeys() {
    if (activeKeyHandler) {
      document.removeEventListener("keydown", activeKeyHandler);
      activeKeyHandler = null;
    }
  }

  // =====================================================================
  // CAIXA COM CÓDIGO + PEDAÇO DE PAPEL COM LETRA
  // =====================================================================
  function openBoxModal(boxId) {
    const box = getBox(boxId);
    if (!box) return;

    if (state.unlocked[box.id]) {
      showOpenedPaper(box);
      return;
    }

    openModal(
      "Caixa Encontrada na Sala",
      box.label + " (" + box.digits + " algarismos)",
      `<div class="lockbox-panel" id="lockbox-panel"></div>`
    );

    mountTumblerLock(document.getElementById("lockbox-panel"), {
      plaque: box.label,
      subtitle: "Insere o código de " + box.digits + " algarismos para abrir a caixa:",
      digits: box.digits,
      expectedCode: box.code,
      buttonLabel: "Abrir Caixa",
      onSuccess: () => {
        state.unlocked[box.id] = true;
        saveState();
        renderRoomState();
        playTone("unlock");
        showOpenedPaper(box);
      }
    });
  }

  function showOpenedPaper(box) {
    openModal(
      box.label + " Aberta",
      "Encontraste um pedaço de papel!",
      `
        <div class="opened-box-reveal">
          <div class="brass-plaque">${box.label} • Código ${box.code}</div>
          <p class="lock-instruction">Dentro da caixa estava dobrado este pedaço de papel:</p>
          <div class="paper-scrap-card" role="region" aria-label="Pedaço de papel com a letra ${escapeHtml(box.letter)}">
            <span class="paper-scrap-caption">${box.label}</span>
            <div class="paper-scrap-letter">${escapeHtml(box.letter)}</div>
          </div>
          <button id="btn-close-paper" type="button" class="btn btn-brass">Guardar e Voltar à Sala</button>
        </div>
      `
    );
    document.getElementById("btn-close-paper").addEventListener("click", closeModal);
  }

  // =====================================================================
  // PORTA DE SAÍDA (4 algarismos)
  // =====================================================================
  function openDoorModal() {
    if (state.unlocked.door) {
      openVictoryModal();
      return;
    }

    const missingBoxes = cfg.boxes.filter((b) => !state.unlocked[b.id]);
    if (cfg.requireAllBoxes && missingBoxes.length > 0) {
      const list = missingBoxes.map((b) => `<strong>${b.label}</strong>`).join(", ");
      openModal(
        "Porta de Saída",
        "A Porta Está Trancada",
        `
          <div class="lockbox-panel">
            <div class="brass-plaque">Porta Final • 4 algarismos</div>
            <p class="lock-instruction" style="margin-top:8px;">
              Ainda não abriste todas as caixas escondidas na sala!<br>
              Faltam: ${list}.
            </p>
            <button id="btn-door-back" type="button" class="btn btn-dark">Continuar a Procurar na Sala</button>
          </div>
        `
      );
      document.getElementById("btn-door-back").addEventListener("click", closeModal);
      return;
    }

    const lettersSummary = cfg.boxes
      .map((b) => {
        const ok = state.unlocked[b.id];
        return `<span style="margin:0 6px;">${b.label}: <strong>${ok ? escapeHtml(b.letter) : "?"}</strong></span>`;
      })
      .join("•");

    openModal(
      "Saída da Sala",
      "Porta Final (4 algarismos)",
      `<div class="lockbox-panel" id="door-lock-panel"></div>`
    );

    mountTumblerLock(document.getElementById("door-lock-panel"), {
      plaque: "Porta de Saída",
      subtitle:
        "Papéis encontrados → " +
        lettersSummary +
        "<br><br>Insere o código final de <strong>4 algarismos</strong> para abrir a porta:",
      digits: 4,
      expectedCode: cfg.door.code,
      buttonLabel: "Destrancar Porta",
      onSuccess: () => {
        state.unlocked.door = true;
        saveState();
        renderRoomState();
        stopTimer();
        playTone("victory");
        launchConfetti();
        openVictoryModal();
      }
    });
  }

  // =====================================================================
  // FECHADURA DE LATÃO (RODAS + TECLADO)
  // =====================================================================
  function mountTumblerLock(container, opts) {
    const dials = Array(opts.digits).fill(0);
    let cursor = 0;

    function render(errMsg = "") {
      const tumblersHtml = dials
        .map(
          (val, idx) => `
          <div class="tumbler">
            <button type="button" class="tumbler-step" data-up="${idx}" aria-label="Aumentar dígito ${idx + 1}">▲</button>
            <div class="tumbler-wheel" style="${idx === cursor ? "box-shadow:0 0 0 2px #ffd479, inset 0 4px 10px rgba(0,0,0,0.4);" : ""}">${val}</div>
            <button type="button" class="tumbler-step" data-down="${idx}" aria-label="Diminuir dígito ${idx + 1}">▼</button>
          </div>
        `
        )
        .join("");

      const numBtns = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]
        .map((n) => `<button type="button" class="num-mini" data-num="${n}">${n}</button>`)
        .join("");

      container.innerHTML = `
        <div class="brass-plaque">${opts.plaque}</div>
        <p class="lock-instruction">${opts.subtitle}</p>
        <div class="tumblers-row">${tumblersHtml}</div>
        <div class="quick-numpad" aria-label="Teclado rápido">
          ${numBtns}
          <button type="button" class="num-mini" data-act="bs" title="Apagar dígito">⌫</button>
          <button type="button" class="num-mini" data-act="clr" title="Repor zeros">00</button>
        </div>
        <button type="button" class="btn btn-brass btn-lg" id="lock-submit-btn">${opts.buttonLabel}</button>
        <div class="feedback-line ${errMsg ? "err" : ""}" id="lock-feedback">${errMsg}</div>
      `;

      container.querySelectorAll("[data-up]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.up);
          cursor = idx;
          dials[idx] = (dials[idx] + 1) % 10;
          playTone("tick");
          render();
        });
      });
      container.querySelectorAll("[data-down]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.down);
          cursor = idx;
          dials[idx] = (dials[idx] + 9) % 10;
          playTone("tick");
          render();
        });
      });
      container.querySelectorAll("[data-num]").forEach((btn) => {
        btn.addEventListener("click", () => typeDigit(Number(btn.dataset.num)));
      });
      container.querySelector('[data-act="bs"]').addEventListener("click", backspaceDigit);
      container.querySelector('[data-act="clr"]').addEventListener("click", () => {
        dials.fill(0);
        cursor = 0;
        playTone("tick");
        render();
      });
      document.getElementById("lock-submit-btn").addEventListener("click", verifyCode);
    }

    function typeDigit(d) {
      playTone("tick");
      dials[cursor] = d;
      cursor = (cursor + 1) % opts.digits;
      render();
    }

    function backspaceDigit() {
      playTone("tick");
      cursor = (cursor - 1 + opts.digits) % opts.digits;
      dials[cursor] = 0;
      render();
    }

    function verifyCode() {
      const attempt = dials.join("");
      if (attempt === opts.expectedCode) {
        opts.onSuccess();
      } else {
        playTone("error");
        container.classList.remove("shake");
        void container.offsetWidth;
        container.classList.add("shake");
        render("Código incorreto. Tenta novamente!");
      }
    }

    cleanupModalKeys();
    activeKeyHandler = (e) => {
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        typeDigit(Number(e.key));
      } else if (e.key === "Backspace") {
        e.preventDefault();
        backspaceDigit();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        cursor = (cursor - 1 + opts.digits) % opts.digits;
        render();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        cursor = (cursor + 1) % opts.digits;
        render();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        dials[cursor] = (dials[cursor] + 1) % 10;
        playTone("tick");
        render();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        dials[cursor] = (dials[cursor] + 9) % 10;
        playTone("tick");
        render();
      } else if (e.key === "Enter") {
        e.preventDefault();
        verifyCode();
      }
    };
    document.addEventListener("keydown", activeKeyHandler);

    render();
  }

  // =====================================================================
  // CONFIGURAÇÃO DO PROFESSOR (Protegida pelo código 143)
  // =====================================================================
  function requestTeacherPanel() {
    openModal(
      "Acesso Restrito",
      "Área do Professor",
      `
        <div class="lockbox-panel" id="teacher-pin-panel">
          <div class="brass-plaque">Código de Acesso</div>
          <p class="lock-instruction">Introduz o código do professor para configurar as caixas, letras e porta:</p>
          <form id="teacher-pin-form" style="display:flex;flex-direction:column;align-items:center;gap:12px;">
            <input
              id="teacher-pin-input"
              type="password"
              inputmode="numeric"
              maxlength="10"
              autocomplete="off"
              placeholder="Código"
              style="width:170px;text-align:center;padding:11px 14px;border-radius:10px;border:1px solid #3c7785;background:#08171b;color:#fbf7f0;font-family:Consolas,monospace;font-size:1.35rem;letter-spacing:0.2em;"
              required
            >
            <button type="submit" class="btn btn-brass">Entrar</button>
            <div id="teacher-pin-err" class="feedback-line" style="margin-top:0;"></div>
          </form>
        </div>
      `
    );

    const pinInput = document.getElementById("teacher-pin-input");
    const pinForm = document.getElementById("teacher-pin-form");
    const pinPanel = document.getElementById("teacher-pin-panel");
    const pinErr = document.getElementById("teacher-pin-err");
    const expectedPin = String(BASE_CONFIG.teacherPin || "143");

    pinInput.focus();
    pinForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (pinInput.value.trim() === expectedPin) {
        playTone("unlock");
        openTeacherConfigModal();
      } else {
        playTone("error");
        pinPanel.classList.remove("shake");
        void pinPanel.offsetWidth;
        pinPanel.classList.add("shake");
        pinErr.className = "feedback-line err";
        pinErr.textContent = "Código incorreto.";
        pinInput.value = "";
        pinInput.focus();
      }
    });
  }

  function openTeacherConfigModal() {
    const b1 = getBox("box1");
    const b2 = getBox("box2");
    const b3 = getBox("box3");

    openModal(
      "Área do Professor",
      "Definir Códigos e Letras",
      `
        <p class="lock-instruction" style="text-align:left;">
          Personaliza os códigos que combinam com as tuas atividades em papel e a letra revelada dentro de cada caixa:
        </p>
        <form id="teacher-cfg-form" class="cfg-grid">
          <div class="cfg-row">
            <div><strong>Caixa 1</strong><br><span style="font-size:0.8rem;color:#b6d1d6;">Estante ao fundo</span></div>
            <div>
              <label for="cfg-c1">Código (2 dígitos)</label>
              <input id="cfg-c1" type="text" maxlength="2" pattern="\\d{2}" required value="${escapeHtml(b1.code)}">
            </div>
            <div>
              <label for="cfg-l1">Letra no papel</label>
              <input id="cfg-l1" type="text" maxlength="6" required value="${escapeHtml(b1.letter)}">
            </div>
          </div>

          <div class="cfg-row">
            <div><strong>Caixa 2</strong><br><span style="font-size:0.8rem;color:#b6d1d6;">Debaixo da secretária</span></div>
            <div>
              <label for="cfg-c2">Código (2 dígitos)</label>
              <input id="cfg-c2" type="text" maxlength="2" pattern="\\d{2}" required value="${escapeHtml(b2.code)}">
            </div>
            <div>
              <label for="cfg-l2">Letra no papel</label>
              <input id="cfg-l2" type="text" maxlength="6" required value="${escapeHtml(b2.letter)}">
            </div>
          </div>

          <div class="cfg-row">
            <div><strong>Caixa 3</strong><br><span style="font-size:0.8rem;color:#b6d1d6;">Dentro do armário de vidro</span></div>
            <div>
              <label for="cfg-c3">Código (4 dígitos)</label>
              <input id="cfg-c3" type="text" maxlength="4" pattern="\\d{4}" required value="${escapeHtml(b3.code)}">
            </div>
            <div>
              <label for="cfg-l3">Letra no papel</label>
              <input id="cfg-l3" type="text" maxlength="6" required value="${escapeHtml(b3.letter)}">
            </div>
          </div>

          <div class="cfg-row door-cfg">
            <div><strong>Porta de Saída</strong><br><span style="font-size:0.8rem;color:#b6d1d6;">Código final da sala</span></div>
            <div>
              <label for="cfg-cdoor">Código (4 dígitos)</label>
              <input id="cfg-cdoor" type="text" maxlength="4" pattern="\\d{4}" required value="${escapeHtml(cfg.door.code)}">
            </div>
          </div>

          <label class="cfg-check">
            <input id="cfg-req-all" type="checkbox" ${cfg.requireAllBoxes ? "checked" : ""}>
            Exigir que as 3 Caixas estejam abertas antes de destrancar a Porta
          </label>

          <div class="cfg-actions">
            <button type="submit" class="btn btn-brass">Guardar Configuração</button>
            <button type="button" id="cfg-copy-link" class="btn btn-dark">Copiar Link com Códigos</button>
            <button type="button" id="cfg-reset-def" class="btn btn-dark">Repor Padrão</button>
          </div>
          <div id="cfg-msg" class="feedback-line" style="text-align:left;"></div>
        </form>
      `
    );

    const form = document.getElementById("teacher-cfg-form");
    const msgEl = document.getElementById("cfg-msg");

    function readFormConfig() {
      const c1 = document.getElementById("cfg-c1").value.trim();
      const l1 = document.getElementById("cfg-l1").value.trim();
      const c2 = document.getElementById("cfg-c2").value.trim();
      const l2 = document.getElementById("cfg-l2").value.trim();
      const c3 = document.getElementById("cfg-c3").value.trim();
      const l3 = document.getElementById("cfg-l3").value.trim();
      const cdoor = document.getElementById("cfg-cdoor").value.trim();
      const reqAll = document.getElementById("cfg-req-all").checked;

      if (!/^\d{2}$/.test(c1) || !/^\d{2}$/.test(c2) || !/^\d{4}$/.test(c3) || !/^\d{4}$/.test(cdoor)) {
        return { error: "Verifica os dígitos: Caixa 1 (2), Caixa 2 (2), Caixa 3 (4) e Porta (4)." };
      }
      if (!l1 || !l2 || !l3) {
        return { error: "Escreve a letra que aparece dentro de cada uma das 3 caixas." };
      }
      return {
        config: {
          requireAllBoxes: reqAll,
          boxes: [
            { id: "box1", label: "Caixa 1", digits: 2, code: c1, letter: l1 },
            { id: "box2", label: "Caixa 2", digits: 2, code: c2, letter: l2 },
            { id: "box3", label: "Caixa 3", digits: 4, code: c3, letter: l3 }
          ],
          door: { id: "door", label: "Porta de Saída", digits: 4, code: cdoor }
        }
      };
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const res = readFormConfig();
      if (res.error) {
        msgEl.className = "feedback-line err";
        msgEl.textContent = res.error;
        return;
      }
      cfg = sanitizeConfig(res.config);
      try {
        localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
      } catch (_) {
        // Ignorar
      }
      renderRoomState();
      msgEl.className = "feedback-line ok";
      msgEl.textContent = "Configuração guardada! Os novos códigos e letras já estão ativos.";
    });

    document.getElementById("cfg-copy-link").addEventListener("click", () => {
      const res = readFormConfig();
      if (res.error) {
        msgEl.className = "feedback-line err";
        msgEl.textContent = res.error;
        return;
      }
      const encoded = encodeURIComponent(encodeBase64Json(res.config));
      const baseHref = window.location.href.split("?")[0].split("#")[0];
      const shareUrl = baseHref + "?cfg=" + encoded;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(shareUrl)
          .then(() => {
            msgEl.className = "feedback-line ok";
            msgEl.textContent = "Link copiado! Podes enviá-lo ou abri-lo nos computadores dos alunos.";
          })
          .catch(() => {
            window.prompt("Copia este link para os computadores dos alunos:", shareUrl);
          });
      } else {
        window.prompt("Copia este link para os computadores dos alunos:", shareUrl);
      }
    });

    document.getElementById("cfg-reset-def").addEventListener("click", () => {
      try {
        localStorage.removeItem(CFG_KEY);
      } catch (_) {
        // Ignorar
      }
      cfg = sanitizeConfig(BASE_CONFIG);
      renderRoomState();
      openTeacherConfigModal();
    });
  }

  // =====================================================================
  // VITÓRIA
  // =====================================================================
  function openVictoryModal() {
    const scrapsHtml = cfg.boxes
      .map((b) => `<div class="victory-scrap" title="${b.label}">${escapeHtml(b.letter)}</div>`)
      .join("");

    openModal(
      "Porta Aberta",
      "Escaparam da Sala!",
      `
        <div class="victory-box">
          <div style="font-size:2.3rem;">🗝️</div>
          <h3>Parabéns, ${escapeHtml(state.teamName)}!</h3>
          <p style="color:#dfecee;margin:4px 0 12px;">
            Abriram as três caixas escondidas na sala e destrancaram a Porta de Saída em
            <strong>${formatTime(state.elapsedSeconds)}</strong>.
          </p>
          <div class="victory-letters">${scrapsHtml}</div>
          <div style="display:flex;justify-content:center;gap:10px;margin-top:16px;flex-wrap:wrap;">
            <button id="btn-victory-reset" type="button" class="btn btn-brass">Jogar Novamente</button>
            <button id="btn-victory-close" type="button" class="btn btn-dark">Ver Sala</button>
          </div>
        </div>
      `
    );

    document.getElementById("btn-victory-close").addEventListener("click", closeModal);
    document.getElementById("btn-victory-reset").addEventListener("click", () => {
      document.getElementById("btn-reset-game").click();
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function launchConfetti() {
    const canvas = document.getElementById("confetti-canvas");
    if (!canvas) return;
    canvas.classList.remove("hidden");
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#f2be59", "#fbf7f0", "#34d399", "#38bdf8", "#fb7185"];
    const pieces = Array.from({ length: 100 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 7,
      vy: 2.5 + Math.random() * 3.2,
      vx: -1.4 + Math.random() * 2.8,
      rot: Math.random() * Math.PI * 2,
      vr: -0.07 + Math.random() * 0.14,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frames = 0;
    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      frames += 1;
      if (frames < 170) {
        confettiAnimId = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add("hidden");
      }
    }
    confettiAnimId = requestAnimationFrame(step);
  }

  init();
})();
