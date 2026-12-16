/* ==========================================================================
   De Grote Jos & Mariette Quiz (42 jaar getrouwd) — Applicatielogica
   ========================================================================== */

(function () {
  "use strict";

  const CFG = window.QUIZ_CONFIG || {};
  const ROUNDS = Array.isArray(CFG.ROUNDS) ? CFG.ROUNDS : [];
  const TABLE_NAME = CFG.SUPABASE_TABLE || "jubileum_quiz_questions";
  const LOCAL_KEY = "jos_mariette_quiz_questions_v1";
  const AUTHOR_KEY = "jos_mariette_quiz_last_author";

  // --------------------------------------------------------------------------
  // State
  // --------------------------------------------------------------------------
  let questions = [];
  let supabaseClient = null;
  let isCloudConnected = false;

  let currentView = "home"; // 'home' | 'add' | 'manage' | 'play'
  let selectedRound = null;
  let selectedPerson = null; // 'jos' | 'mariette' | null
  let editingId = null;

  let manageFilter = "all"; // 'all' | 1 | 2 | 3 | 4
  let showAnswersInManage = false;

  // Play state
  let playSlides = [];
  let playIndex = 0;
  let playAnswerRevealed = false;
  let playTotalQuestions = 0;
  let playActiveRounds = [];

  // --------------------------------------------------------------------------
  // DOM helpers
  // --------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getRoundConfig(roundNum) {
    return ROUNDS.find((r) => r.number === Number(roundNum)) || ROUNDS[0];
  }

  function pluralVragen(count) {
    return count === 1 ? "1 vraag" : `${count} vragen`;
  }

  function generateLocalId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "local-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
  }

  // Fisher-Yates shuffle (geeft nieuwe geshuffelde kopie terug)
  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  // --------------------------------------------------------------------------
  // Toast
  // --------------------------------------------------------------------------
  let toastTimer = null;
  function showToast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("visible");
    }, 2800);
  }

  // --------------------------------------------------------------------------
  // Storage (Supabase + localStorage fallback)
  // --------------------------------------------------------------------------
  function readLocalQuestions() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeLocalQuestions(list) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn("Kon niet lokaal opslaan:", e);
    }
  }

  function updateStorageBadge() {
    const badge = $("storage-badge");
    const notice = $("setup-notice");
    if (!badge) return;

    if (isCloudConnected) {
      badge.className = "status-pill status-live";
      badge.textContent = "Live gedeeld";
      if (notice) notice.classList.add("hidden");
    } else {
      badge.className = "status-pill status-local";
      badge.textContent = "Lokaal (teststand)";
      if (notice) notice.classList.remove("hidden");
    }
  }

  function initSupabaseClient() {
    if (
      CFG.SUPABASE_URL &&
      CFG.SUPABASE_ANON_KEY &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
    ) {
      try {
        supabaseClient = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
      } catch (err) {
        console.warn("Kon Supabase client niet starten:", err);
        supabaseClient = null;
      }
    }
  }

  async function loadQuestions(silent) {
    // Eerst lokale cache laden zodat de UI direct iets toont
    const cached = readLocalQuestions();
    if (questions.length === 0 && cached.length > 0) {
      questions = cached;
      renderAllNonPlayViews();
    }

    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient
          .from(TABLE_NAME)
          .select("id, round, target_person, question, answer, author, created_at")
          .order("created_at", { ascending: true });

        if (error) throw error;

        questions = Array.isArray(data) ? data : [];
        isCloudConnected = true;
        writeLocalQuestions(questions);
        updateStorageBadge();
        renderAllNonPlayViews();
        if (!silent) showToast("Vragen bijgewerkt!");
        return;
      } catch (err) {
        console.warn("Supabase tabel niet bereikbaar, terugval op lokaal:", err);
        isCloudConnected = false;
      }
    }

    questions = readLocalQuestions();
    updateStorageBadge();
    renderAllNonPlayViews();
    if (!silent) showToast("Lokale vragen geladen.");
  }

  async function createQuestionRecord(payload) {
    if (isCloudConnected && supabaseClient) {
      const { data, error } = await supabaseClient
        .from(TABLE_NAME)
        .insert([
          {
            round: payload.round,
            target_person: payload.target_person,
            question: payload.question,
            answer: payload.answer,
            author: payload.author
          }
        ])
        .select("id, round, target_person, question, answer, author, created_at")
        .single();

      if (error) throw error;
      questions.push(data);
      writeLocalQuestions(questions);
      return data;
    }

    const localItem = {
      id: generateLocalId(),
      round: payload.round,
      target_person: payload.target_person,
      question: payload.question,
      answer: payload.answer,
      author: payload.author,
      created_at: new Date().toISOString()
    };
    questions.push(localItem);
    writeLocalQuestions(questions);
    return localItem;
  }

  async function updateQuestionRecord(id, payload) {
    if (isCloudConnected && supabaseClient) {
      const { data, error } = await supabaseClient
        .from(TABLE_NAME)
        .update({
          round: payload.round,
          target_person: payload.target_person,
          question: payload.question,
          answer: payload.answer,
          author: payload.author
        })
        .eq("id", id)
        .select("id, round, target_person, question, answer, author, created_at")
        .single();

      if (error) throw error;
      questions = questions.map((q) => (q.id === id ? data : q));
      writeLocalQuestions(questions);
      return data;
    }

    questions = questions.map((q) =>
      q.id === id ? Object.assign({}, q, payload) : q
    );
    writeLocalQuestions(questions);
    return questions.find((q) => q.id === id);
  }

  async function deleteQuestionRecord(id) {
    if (isCloudConnected && supabaseClient) {
      const { error } = await supabaseClient
        .from(TABLE_NAME)
        .delete()
        .eq("id", id);

      if (error) throw error;
    }
    questions = questions.filter((q) => q.id !== id);
    writeLocalQuestions(questions);
  }

  // --------------------------------------------------------------------------
  // Navigatie tussen schermen
  // --------------------------------------------------------------------------
  function showView(name) {
    currentView = name;
    const views = ["home", "add", "manage", "play"];
    views.forEach((v) => {
      const el = $("view-" + v);
      if (el) el.classList.toggle("hidden", v !== name);
    });

    const isPlaying = name === "play";
    $("app-header").classList.toggle("hidden", isPlaying);
    document.body.classList.toggle("playing-mode", isPlaying);

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderAllNonPlayViews() {
    renderHome();
    if (currentView === "manage") {
      renderManage();
    }
  }

  // --------------------------------------------------------------------------
  // SCHERM 1: HOME
  // --------------------------------------------------------------------------
  function renderHome() {
    const total = questions.length;
    $("home-total-badge").textContent = pluralVragen(total);
    $("home-total-text").textContent = `${pluralVragen(total)} in totaal`;

    const grid = $("rounds-overview-grid");
    if (!grid) return;

    grid.innerHTML = ROUNDS.map((r) => {
      const roundQs = questions.filter((q) => Number(q.round) === r.number);
      let extraInfo = "";
      if (r.hasTargetPerson) {
        const josCount = roundQs.filter((q) => q.target_person === "jos").length;
        const marietteCount = roundQs.filter((q) => q.target_person === "mariette").length;
        extraInfo = `<span class="round-sub-counts">Mariette: ${marietteCount} • Jos: ${josCount}</span>`;
      } else {
        extraInfo = `<span class="round-sub-counts">Met antwoord</span>`;
      }

      return `
        <article class="round-card ${esc(r.accent)}">
          <div class="round-card-top">
            <span class="round-tag">${esc(r.shortName)}</span>
            <span class="round-count-badge">${esc(pluralVragen(roundQs.length))}</span>
          </div>
          <h3>${esc(r.title)}</h3>
          <p>${esc(r.description)}</p>
          <div class="round-card-footer">
            ${extraInfo}
            <button type="button" class="mini-add-btn" data-quick-add="${r.number}">+ Vraag</button>
          </div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll("[data-quick-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openAddForm(Number(btn.getAttribute("data-quick-add")));
      });
    });
  }

  // --------------------------------------------------------------------------
  // SCHERM 2: VRAAG TOEVOEGEN / BEWERKEN
  // --------------------------------------------------------------------------
  function buildRoundPicker() {
    const container = $("round-picker");
    if (!container) return;

    container.innerHTML = ROUNDS.map(
      (r) => `
        <button type="button" class="round-option" data-round="${r.number}" aria-pressed="false">
          <span class="round-option-num">${esc(r.shortName)}</span>
          <span class="round-option-title">${esc(r.title)}</span>
          <span class="round-option-sub">${esc(r.subtitle)}</span>
        </button>
      `
    ).join("");

    container.querySelectorAll(".round-option").forEach((btn) => {
      btn.addEventListener("click", () => {
        setSelectedRound(Number(btn.getAttribute("data-round")));
      });
    });
  }

  function setSelectedRound(roundNum) {
    selectedRound = roundNum;
    clearFieldError("err-round");

    document.querySelectorAll("#round-picker .round-option").forEach((btn) => {
      const isSelected = Number(btn.getAttribute("data-round")) === roundNum;
      btn.classList.toggle("selected", isSelected);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });

    const roundCfg = getRoundConfig(roundNum);
    const isRound4 = roundCfg && roundCfg.hasTargetPerson;

    $("target-person-group").classList.toggle("hidden", !isRound4);
    $("answer-group").classList.toggle("hidden", isRound4);

    if (isRound4) {
      $("label-question").textContent = "3. De vraag";
      $("input-question").placeholder =
        "Bijv. Wat is je lievelingsnummer? Of: Waar zou je het liefst nog eens op vakantie gaan?";
    } else {
      selectedPerson = null;
      updatePersonPickerUI();
      $("label-question").textContent = "2. De vraag";
      $("label-answer").textContent = "3. Het juiste antwoord";
      if (roundNum === 1) {
        $("input-question").placeholder = "Bijv. Waar hebben Jos en Mariette elkaar voor het eerst ontmoet?";
      } else if (roundNum === 2) {
        $("input-question").placeholder = "Bijv. Waar gingen we vroeger altijd op zomervakantie?";
      } else if (roundNum === 3) {
        $("input-question").placeholder = "Bijv. Wat maakt oma altijd als de kleinkinderen komen logeren?";
      } else {
        $("input-question").placeholder = "Typ hier je vraag…";
      }
    }
  }

  function setSelectedPerson(person) {
    selectedPerson = person;
    clearFieldError("err-person");
    updatePersonPickerUI();
  }

  function updatePersonPickerUI() {
    document.querySelectorAll(".person-choice").forEach((btn) => {
      const match = btn.getAttribute("data-person") === selectedPerson;
      btn.classList.toggle("selected", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });
  }

  function clearFieldError(id) {
    const el = $(id);
    if (el) el.classList.add("hidden");
  }

  function clearAllFormErrors() {
    ["err-round", "err-person", "err-question", "err-answer"].forEach(clearFieldError);
  }

  function openAddForm(preselectRound) {
    editingId = null;
    selectedRound = null;
    selectedPerson = null;

    $("edit-question-id").value = "";
    $("form-view-title").textContent = "Vraag toevoegen";
    $("btn-submit-question").textContent = "Vraag opslaan";
    $("btn-cancel-edit").classList.add("hidden");

    $("input-question").value = "";
    $("input-answer").value = "";
    $("input-author").value = localStorage.getItem(AUTHOR_KEY) || "";
    clearAllFormErrors();

    $("form-card").classList.remove("hidden");
    $("add-success-card").classList.add("hidden");

    // Reset picker visuals
    document.querySelectorAll("#round-picker .round-option").forEach((btn) => {
      btn.classList.remove("selected");
      btn.setAttribute("aria-pressed", "false");
    });
    updatePersonPickerUI();
    $("target-person-group").classList.add("hidden");
    $("answer-group").classList.remove("hidden");

    if (preselectRound) {
      setSelectedRound(preselectRound);
    }

    showView("add");
  }

  function openEditForm(questionObj) {
    editingId = questionObj.id;
    $("edit-question-id").value = questionObj.id;
    $("form-view-title").textContent = "Vraag bewerken";
    $("btn-submit-question").textContent = "Wijzigingen opslaan";
    $("btn-cancel-edit").classList.remove("hidden");

    clearAllFormErrors();
    $("form-card").classList.remove("hidden");
    $("add-success-card").classList.add("hidden");

    setSelectedRound(Number(questionObj.round));
    if (Number(questionObj.round) === 4 && questionObj.target_person) {
      setSelectedPerson(questionObj.target_person);
    }

    $("input-question").value = questionObj.question || "";
    $("input-answer").value = questionObj.answer || "";
    $("input-author").value = questionObj.author || "";

    showView("add");
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    clearAllFormErrors();

    let valid = true;
    if (!selectedRound) {
      $("err-round").classList.remove("hidden");
      valid = false;
    }

    const roundCfg = selectedRound ? getRoundConfig(selectedRound) : null;
    const isRound4 = roundCfg && roundCfg.hasTargetPerson;

    if (isRound4 && !selectedPerson) {
      $("err-person").classList.remove("hidden");
      valid = false;
    }

    const questionText = $("input-question").value.trim();
    if (!questionText) {
      $("err-question").classList.remove("hidden");
      valid = false;
    }

    const answerText = $("input-answer").value.trim();
    if (selectedRound && !isRound4 && !answerText) {
      $("err-answer").classList.remove("hidden");
      valid = false;
    }

    if (!valid) return;

    const authorText = $("input-author").value.trim();
    if (authorText) {
      try {
        localStorage.setItem(AUTHOR_KEY, authorText);
      } catch (err) {
        // negeer
      }
    }

    const payload = {
      round: selectedRound,
      target_person: isRound4 ? selectedPerson : null,
      question: questionText,
      answer: isRound4 ? null : answerText,
      author: authorText || null
    };

    const submitBtn = $("btn-submit-question");
    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Bezig met opslaan…";

    try {
      if (editingId) {
        await updateQuestionRecord(editingId, payload);
        renderHome();
        renderManage();
        showToast("Vraag bijgewerkt!");
        showView("manage");
      } else {
        await createQuestionRecord(payload);
        renderHome();

        const personLabel =
          isRound4
            ? ` (voor ${selectedPerson === "jos" ? CFG.COUPLE_NAMES.jos : CFG.COUPLE_NAMES.mariette})`
            : "";
        $("add-success-text").textContent = `Je vraag staat nu in ${roundCfg.shortName}: ${roundCfg.title}${personLabel}.`;
        $("form-card").classList.add("hidden");
        $("add-success-card").classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err) {
      console.error("Opslaan mislukt:", err);
      showToast("Oeps, opslaan lukte niet. Controleer je verbinding en probeer opnieuw.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  }

  // --------------------------------------------------------------------------
  // SCHERM 3: ALLE VRAGEN BEKIJKEN & BEWERKEN
  // --------------------------------------------------------------------------
  function renderManage() {
    renderManageFilters();

    const toggleBtn = $("btn-toggle-answers");
    if (toggleBtn) {
      toggleBtn.textContent = showAnswersInManage
        ? "🙈 Antwoorden verbergen"
        : "👁 Antwoorden tonen";
    }

    const listEl = $("manage-list");
    if (!listEl) return;

    const filtered =
      manageFilter === "all"
        ? questions.slice().sort((a, b) => Number(a.round) - Number(b.round))
        : questions.filter((q) => Number(q.round) === Number(manageFilter));

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <p>${
            manageFilter === "all"
              ? "Er zijn nog geen vragen toegevoegd."
              : `Er zitten nog geen vragen in Ronde ${manageFilter}.`
          }</p>
          <button type="button" class="btn btn-primary" id="btn-empty-add">+ Eerste vraag toevoegen</button>
        </div>
      `;
      const btn = $("btn-empty-add");
      if (btn) {
        btn.addEventListener("click", () => {
          openAddForm(manageFilter === "all" ? null : Number(manageFilter));
        });
      }
      return;
    }

    listEl.innerHTML = filtered
      .map((q) => {
        const r = getRoundConfig(q.round);
        const isRound4 = Number(q.round) === 4;
        let personBadge = "";
        if (isRound4 && q.target_person) {
          const isJos = q.target_person === "jos";
          personBadge = `<span class="badge ${isJos ? "badge-jos" : "badge-mariette"}">Vraag aan ${
            isJos ? esc(CFG.COUPLE_NAMES.jos) : esc(CFG.COUPLE_NAMES.mariette)
          }</span>`;
        }

        let answerBlock = "";
        if (!isRound4) {
          if (showAnswersInManage) {
            answerBlock = `<div class="q-item-answer"><strong>Antwoord:</strong> ${esc(q.answer)}</div>`;
          } else {
            answerBlock = `<div class="q-item-answer masked">Antwoord verborgen (klik op 'Antwoorden tonen')</div>`;
          }
        }

        const authorText = q.author ? `Toegevoegd door ${esc(q.author)}` : "Anoniem toegevoegd";

        return `
          <article class="q-item">
            <div class="q-item-meta">
              <span class="badge badge-r${Number(q.round)}">${esc(r.shortName)} • ${esc(r.title)}</span>
              ${personBadge}
            </div>
            <p class="q-item-question">${esc(q.question)}</p>
            ${answerBlock}
            <div class="q-item-footer">
              <span class="q-item-author">${authorText}</span>
              <div class="q-item-actions">
                <button type="button" class="text-action-btn" data-edit-id="${esc(q.id)}">Bewerken</button>
                <button type="button" class="text-action-btn danger" data-delete-id="${esc(q.id)}">Verwijderen</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-edit-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = questions.find((item) => item.id === btn.getAttribute("data-edit-id"));
        if (q) openEditForm(q);
      });
    });

    listEl.querySelectorAll("[data-delete-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-delete-id");
        if (!window.confirm("Weet je zeker dat je deze vraag wilt verwijderen?")) return;
        try {
          await deleteQuestionRecord(id);
          renderHome();
          renderManage();
          showToast("Vraag verwijderd.");
        } catch (err) {
          console.error("Verwijderen mislukt:", err);
          showToast("Verwijderen lukte niet. Probeer het opnieuw.");
        }
      });
    });
  }

  function renderManageFilters() {
    const container = $("manage-filters");
    if (!container) return;

    const pills = [{ key: "all", label: `Alle (${questions.length})` }].concat(
      ROUNDS.map((r) => {
        const count = questions.filter((q) => Number(q.round) === r.number).length;
        return { key: String(r.number), label: `${r.shortName} (${count})` };
      })
    );

    container.innerHTML = pills
      .map(
        (p) => `
          <button type="button" class="filter-pill ${String(manageFilter) === p.key ? "active" : ""}" data-filter="${p.key}">
            ${esc(p.label)}
          </button>
        `
      )
      .join("");

    container.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-filter");
        manageFilter = val === "all" ? "all" : Number(val);
        renderManage();
      });
    });
  }

  // --------------------------------------------------------------------------
  // SCHERM 4: SPEEL DE QUIZ
  // --------------------------------------------------------------------------
  function startQuiz() {
    if (questions.length === 0) {
      showToast("Voeg eerst minstens één vraag toe om de quiz te spelen!");
      return;
    }

    playSlides = [];
    playActiveRounds = [];
    let overallCounter = 0;

    // Bouw deck: strikt Ronde 1 -> Ronde 2 -> Ronde 3 -> Ronde 4,
    // en binnen elke ronde de vragen in willekeurige volgorde!
    const totalCount = questions.length;
    playTotalQuestions = totalCount;

    ROUNDS.forEach((roundCfg) => {
      const roundQs = questions.filter((q) => Number(q.round) === roundCfg.number);
      if (roundQs.length === 0) return;

      const shuffledQs = shuffle(roundQs);
      const introSlideIndex = playSlides.length;

      playActiveRounds.push({
        round: roundCfg,
        introSlideIndex,
        count: shuffledQs.length
      });

      playSlides.push({
        type: "intro",
        round: roundCfg,
        count: shuffledQs.length
      });

      shuffledQs.forEach((q, idx) => {
        overallCounter += 1;
        playSlides.push({
          type: "question",
          round: roundCfg,
          question: q,
          indexInRound: idx + 1,
          totalInRound: shuffledQs.length,
          overallNumber: overallCounter
        });
      });
    });

    playSlides.push({
      type: "finish",
      totalQuestions: totalCount,
      roundCount: playActiveRounds.length
    });

    // Vul ronde-springmenu in de topbalk
    const select = $("play-round-select");
    select.innerHTML = playActiveRounds
      .map(
        (entry) =>
          `<option value="${entry.introSlideIndex}">${esc(entry.round.shortName)}: ${esc(entry.round.title)}</option>`
      )
      .join("");

    playIndex = 0;
    playAnswerRevealed = false;

    showView("play");
    renderPlaySlide();
  }

  function renderPlaySlide() {
    const slide = playSlides[playIndex];
    if (!slide) return;

    playAnswerRevealed = false;

    const introEl = $("play-round-intro");
    const questionEl = $("play-question-card");
    const finishEl = $("play-finish-card");
    const bottomNav = $("play-bottom-nav");
    const roundSelect = $("play-round-select");

    introEl.classList.add("hidden");
    questionEl.classList.add("hidden");
    finishEl.classList.add("hidden");
    bottomNav.classList.add("hidden");

    // Synchroniseer ronde-dropdown
    if (slide.round) {
      const matchRound = playActiveRounds.find((r) => r.round.number === slide.round.number);
      if (matchRound && roundSelect) {
        roundSelect.value = String(matchRound.introSlideIndex);
      }
    }

    if (slide.type === "intro") {
      introEl.classList.remove("hidden");
      $("intro-round-kicker").textContent = slide.round.shortName.toUpperCase();
      $("intro-round-title").textContent = slide.round.title;
      $("intro-round-desc").textContent = slide.round.description;
      $("intro-round-count").textContent = `${pluralVragen(slide.count)} • willekeurige volgorde`;
      $("intro-round4-rules").classList.toggle("hidden", !slide.round.hasTargetPerson);
      $("btn-begin-round").textContent = `Start ${slide.round.shortName} →`;

      // Voortgang op basis van vragen tot nu toe
      const completedBefore = countQuestionsBefore(playIndex);
      updatePlayProgress(completedBefore, playTotalQuestions);
      return;
    }

    if (slide.type === "question") {
      questionEl.classList.remove("hidden");
      bottomNav.classList.remove("hidden");

      const q = slide.question;
      const isRound4 = slide.round.hasTargetPerson;

      $("play-card-round-badge").textContent = `${slide.round.shortName} • ${slide.round.title}`;
      $("play-card-counter").textContent = `Vraag ${slide.indexInRound} van ${slide.totalInRound}`;
      $("play-question-text").textContent = q.question;

      const authorEl = $("play-question-author");
      if (q.author) {
        authorEl.textContent = `Ingezonden door ${q.author}`;
        authorEl.classList.remove("hidden");
      } else {
        authorEl.classList.add("hidden");
      }

      // Ronde 4: toon duidelijke banner voor Jos of Mariette en verberg antwoordgebied
      const targetBanner = $("play-target-banner");
      const answerArea = $("play-answer-area");

      if (isRound4) {
        const isJos = q.target_person === "jos";
        const targetName = isJos ? CFG.COUPLE_NAMES.jos : CFG.COUPLE_NAMES.mariette;
        const guesserName = isJos ? CFG.COUPLE_NAMES.mariette : CFG.COUPLE_NAMES.jos;

        targetBanner.className = `play-target-banner ${isJos ? "is-jos" : "is-mariette"}`;
        $("play-target-title").textContent = `Vraag aan ${targetName}`;
        $("play-target-sub").textContent = `${targetName} schrijft op • ${guesserName} raadt!`;
        targetBanner.classList.remove("hidden");
        answerArea.classList.add("hidden");
      } else {
        targetBanner.classList.add("hidden");
        answerArea.classList.remove("hidden");
        $("play-answer-text").textContent = q.answer || "—";
        $("play-answer-box").classList.add("hidden");
        $("btn-reveal-answer").textContent = "👁 Toon antwoord";
      }

      // Vorige / Volgende knoppen
      const prevBtn = $("btn-prev-question");
      const nextBtn = $("btn-next-question");
      prevBtn.disabled = playIndex <= 0;

      const nextSlide = playSlides[playIndex + 1];
      if (nextSlide && nextSlide.type === "intro") {
        nextBtn.textContent = `Naar ${nextSlide.round.shortName} →`;
      } else if (nextSlide && nextSlide.type === "finish") {
        nextBtn.textContent = "Quiz afronden →";
      } else {
        nextBtn.textContent = "Volgende vraag →";
      }

      updatePlayProgress(slide.overallNumber, playTotalQuestions);
      return;
    }

    if (slide.type === "finish") {
      finishEl.classList.remove("hidden");
      $("play-finish-summary").textContent = `Alle ${pluralVragen(slide.totalQuestions)} uit ${
        slide.roundCount === 1 ? "1 ronde" : `${slide.roundCount} rondes`
      } zijn gespeeld. Tijd om de punten bij elkaar op te tellen!`;
      updatePlayProgress(playTotalQuestions, playTotalQuestions);
    }
  }

  function countQuestionsBefore(slideIdx) {
    let count = 0;
    for (let i = 0; i < slideIdx; i++) {
      if (playSlides[i] && playSlides[i].type === "question") count += 1;
    }
    return count;
  }

  function updatePlayProgress(current, total) {
    const pct = total > 0 ? Math.round((current / total) * 100) : 0;
    $("play-progress-bar").style.width = `${pct}%`;
    $("play-progress-label").textContent = `${current} / ${total}`;
  }

  function toggleRevealAnswer() {
    playAnswerRevealed = !playAnswerRevealed;
    $("play-answer-box").classList.toggle("hidden", !playAnswerRevealed);
    $("btn-reveal-answer").textContent = playAnswerRevealed
      ? "🙈 Verberg antwoord"
      : "👁 Toon antwoord";
  }

  function goToNextSlide() {
    if (playIndex < playSlides.length - 1) {
      playIndex += 1;
      renderPlaySlide();
    }
  }

  function goToPrevSlide() {
    if (playIndex > 0) {
      playIndex -= 1;
      renderPlaySlide();
    }
  }

  function exitQuiz() {
    const currentSlide = playSlides[playIndex];
    const isFinished = currentSlide && currentSlide.type === "finish";
    if (!isFinished) {
      const ok = window.confirm("Wil je stoppen met de quiz en terug naar het startscherm?");
      if (!ok) return;
    }
    showView("home");
    renderHome();
  }

  // --------------------------------------------------------------------------
  // Link delen
  // --------------------------------------------------------------------------
  async function shareQuizLink() {
    const url = window.location.href;
    const shareText =
      "Help mee met de jubileumquiz voor Jos & Mariette (42 jaar getrouwd)! Voeg via deze link je eigen vragen (met antwoorden) toe:";

    if (navigator.share) {
      try {
        await navigator.share({
          title: CFG.TITLE || "De Grote Jos & Mariette Quiz",
          text: shareText,
          url
        });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        showToast("Link gekopieerd! Plak hem in de familie-app.");
        return;
      } catch (err) {
        // fallback hieronder
      }
    }

    window.prompt("Kopieer deze link om te delen met de familie:", url);
  }

  // --------------------------------------------------------------------------
  // Events & Initialisatie
  // --------------------------------------------------------------------------
  function bindEvents() {
    // Header
    $("btn-refresh").addEventListener("click", () => loadQuestions(false));

    // Home
    $("btn-open-add").addEventListener("click", () => openAddForm(null));
    $("btn-start-quiz").addEventListener("click", startQuiz);
    $("btn-open-manage").addEventListener("click", () => {
      renderManage();
      showView("manage");
    });
    $("btn-share-link").addEventListener("click", shareQuizLink);

    // Add / Edit view
    $("btn-add-back").addEventListener("click", () => {
      showView(editingId ? "manage" : "home");
    });
    $("btn-cancel-edit").addEventListener("click", () => {
      editingId = null;
      showView("manage");
    });
    $("question-form").addEventListener("submit", handleFormSubmit);

    document.querySelectorAll(".person-choice").forEach((btn) => {
      btn.addEventListener("click", () => {
        setSelectedPerson(btn.getAttribute("data-person"));
      });
    });

    $("btn-add-another").addEventListener("click", () => {
      const keepRound = selectedRound;
      openAddForm(keepRound);
    });
    $("btn-success-home").addEventListener("click", () => showView("home"));

    // Manage view
    $("btn-manage-back").addEventListener("click", () => showView("home"));
    $("btn-manage-add").addEventListener("click", () => {
      openAddForm(manageFilter === "all" ? null : Number(manageFilter));
    });
    $("btn-toggle-answers").addEventListener("click", () => {
      showAnswersInManage = !showAnswersInManage;
      renderManage();
    });

    // Play view
    $("btn-exit-play").addEventListener("click", exitQuiz);
    $("btn-begin-round").addEventListener("click", goToNextSlide);
    $("btn-reveal-answer").addEventListener("click", toggleRevealAnswer);
    $("btn-next-question").addEventListener("click", goToNextSlide);
    $("btn-prev-question").addEventListener("click", goToPrevSlide);
    $("btn-replay-quiz").addEventListener("click", startQuiz);
    $("btn-finish-home").addEventListener("click", () => showView("home"));

    $("play-round-select").addEventListener("change", (e) => {
      const targetIdx = Number(e.target.value);
      if (!Number.isNaN(targetIdx) && playSlides[targetIdx]) {
        playIndex = targetIdx;
        renderPlaySlide();
      }
    });

    // Toetsenbord-ondersteuning tijdens het spelen (handig op laptop/tablet)
    document.addEventListener("keydown", (e) => {
      if (currentView !== "play") return;
      const slide = playSlides[playIndex];
      if (!slide) return;

      if (e.key === "ArrowRight") {
        goToNextSlide();
      } else if (e.key === "ArrowLeft" && slide.type === "question") {
        goToPrevSlide();
      } else if (e.key === " " && slide.type === "question" && !slide.round.hasTargetPerson) {
        e.preventDefault();
        toggleRevealAnswer();
      }
    });

    // Ververs automatisch als gebruiker terugkeert naar tabblad (niet tijdens spelen)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && currentView !== "play") {
        loadQuestions(true);
      }
    });
  }

  function init() {
    if (CFG.TITLE) $("site-title").textContent = CFG.TITLE;
    if (CFG.SUBTITLE) $("site-subtitle").textContent = CFG.SUBTITLE;

    buildRoundPicker();
    bindEvents();
    initSupabaseClient();
    renderHome();
    loadQuestions(true);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
