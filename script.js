"use strict";

// Барлық деректер браузердің localStorage-інде осы кілтпен сақталады
const STORAGE_KEY = "kitap-jolu";
const MIN_REVIEW_WORDS = 40;
const MIN_BOOKS_FOR_PDF = 5;
const THEMES = ["library", "magic", "galaxy"];
const DEFAULT_YEAR_GOAL = 12;
const MAX_YEAR_GOAL = 365;

const $ = (id) => document.getElementById(id);

let state = loadState();
let selectedRating = 0;

// ===== Деректерді оқу және сақтау =====

// state құрылымы: { profiles: { кілт: профиль }, current: кілт | null, theme }
function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved.profiles === "object") return saved;
  } catch {
    // деректер бүлінген не қолжетімсіз болса, бос күйден бастаймыз
  }
  return { profiles: {}, current: null, theme: "library" };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    showToast("Деректерді сақтау мүмкін болмады. Браузер баптауларын тексеріңіз.");
    return false;
  }
}

function currentProfile() {
  return state.current ? state.profiles[state.current] || null : null;
}

// ===== Көмекші функциялар =====

// Ішінде кемі бір әріп не сан бар бөлік қана сөз болып саналады
function countWords(text) {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "2026-10-26" түріндегі күнді "26 қазан 2026 ж." түріне айналдырады
function formatDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return formatDate(new Date(y, m - 1, d));
}

// Браузерлер қазақша ай аттарын әрқашан дұрыс көрсетпейді, сондықтан өзіміз жазамыз
const MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым",
  "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];

function formatDate(date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()} ж.`;
}

function starsText(rating) {
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function sortedBooks(profile) {
  return [...profile.books].sort((a, b) => b.finished.localeCompare(a.finished) || b.addedAt - a.addedAt);
}

function profileStats(profile) {
  const books = profile.books;
  const year = String(new Date().getFullYear());
  const avg = books.length
    ? (books.reduce((sum, b) => sum + b.rating, 0) / books.length).toFixed(1)
    : "—";

  // Ең көп кездесетін автор
  const counts = {};
  books.forEach((b) => { counts[b.author] = (counts[b.author] || 0) + 1; });
  const topAuthor = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || "—";

  return {
    count: books.length,
    avg,
    thisYear: booksInYear(profile, year),
    topAuthor,
  };
}

// ===== Жылдық оқу мақсаты =====

// Кітап «бітірген күні» бойынша сол жылға есептеледі (1 қаңтар – 31 желтоқсан)
function booksInYear(profile, year) {
  return profile.books.filter((b) => b.finished.startsWith(String(year))).length;
}

// Әр жылдың өз мақсаты бар; жазылмаған болса — 12 кітап
function goalFor(profile, year) {
  const goal = profile.goals && profile.goals[String(year)];
  return Number.isInteger(goal) && goal > 0 ? goal : DEFAULT_YEAR_GOAL;
}

function goalState(profile, today) {
  const year = today.getFullYear();
  const count = booksInYear(profile, year);
  const goal = goalFor(profile, year);
  const reached = count >= goal;

  // Өткен жыл: кітап болған, бірақ мақсатқа жетпеген болса ғана көрсетеміз
  const lastCount = booksInYear(profile, year - 1);
  const lastGoal = goalFor(profile, year - 1);
  const lastYear = lastCount > 0 && lastCount < lastGoal
    ? { year: year - 1, count: lastCount, goal: lastGoal }
    : null;

  return {
    year,
    count,
    goal,
    reached,
    pct: Math.round((count / goal) * 100),
    progress: Math.min(count / goal, 1),
    // 1 қарашадан бастап (қараша — 10-шы ай, санау 0-ден) жартысына жетпесе ескертеміз
    warn: !reached && today.getMonth() >= 10 && count / goal < 0.5,
    lastYear,
  };
}

// Ракетаның суреті: от (.rocket-flame) бөлек топ, сондықтан оны жеке өшіруге болады
const ROCKET_SVG = `
<svg class="rocket" viewBox="0 0 40 64" focusable="false">
  <g class="rocket-flame">
    <path class="flame-outer" d="M12 45 Q20 70 28 45 Z"/>
    <path class="flame-inner" d="M15.5 45 Q20 60 24.5 45 Z"/>
  </g>
  <path class="rocket-fin" d="M11 30 L2 46 L13 44 Z"/>
  <path class="rocket-fin" d="M29 30 L38 46 L27 44 Z"/>
  <path class="rocket-body" d="M20 2 C31 12 32 29 29 46 L11 46 C8 29 9 12 20 2 Z"/>
  <circle class="rocket-window" cx="20" cy="22" r="5"/>
</svg>`;

function renderGoal(profile) {
  const s = goalState(profile, new Date());

  const sky = $("goal-sky");
  sky.style.setProperty("--progress", s.progress);
  sky.classList.toggle("launched", s.reached);
  sky.setAttribute("aria-valuemax", s.goal);
  sky.setAttribute("aria-valuenow", Math.min(s.count, s.goal));
  sky.setAttribute("aria-valuetext", `${s.goal} кітаптың ${s.count}-і оқылды`);

  $("goal-title").textContent = `${s.year} жылғы мақсат`;
  $("goal-count").textContent = `${s.count} / ${s.goal} кітап`;
  $("goal-pct").textContent = `· ${s.pct}%`;
  $("goal-msg").textContent = s.reached
    ? "🎉 Мақсатқа жеттіңіз! Ракета ұшып кетті."
    : `Тағы ${s.goal - s.count} кітап оқысаңыз, ракета ұшып кетеді.`;
  $("goal-msg").classList.toggle("done", s.reached);

  $("goal-warn").hidden = !s.warn;
  $("goal-warn").textContent = s.warn
    ? `Жыл аяқталуына аз қалды, ал мақсаттың жартысы да орындалмады. Үлгеру үшін тағы ${s.goal - s.count} кітап оқу керек.`
    : "";

  $("goal-last").hidden = !s.lastYear;
  $("goal-last-text").textContent = s.lastYear
    ? `${s.lastYear.year} жылғы нәтиже: ${s.lastYear.count} / ${s.lastYear.goal} кітап. Мақсатқа жетпей, ракетаның оты сөнді. Кітаптарыңыз профильде сақтаулы.`
    : "";

  $("goal-edit-btn").hidden = false;
  $("goal-form").hidden = true;
  $("goal-error").hidden = true;
}

function saveGoal(e) {
  e.preventDefault();
  const profile = currentProfile();
  if (!profile) return;

  const input = $("goal-input");
  const value = Number(input.value);
  if (!Number.isInteger(value) || value < 1 || value > MAX_YEAR_GOAL) {
    $("goal-error").textContent = `1-ден ${MAX_YEAR_GOAL}-ке дейінгі бүтін сан жазыңыз.`;
    $("goal-error").hidden = false;
    input.classList.add("invalid");
    input.focus();
    return;
  }

  // Тек мақсат өзгереді — кітаптарға тиіспейміз
  const year = String(new Date().getFullYear());
  const previous = profile.goals;
  profile.goals = { ...(previous || {}), [year]: value };
  if (!saveState()) {
    profile.goals = previous;
    return;
  }
  input.classList.remove("invalid");
  renderGoal(profile);
  showToast(`Жаңа мақсат: жылына ${value} кітап.`);
}

let toastTimer;
function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}

// ===== Дизайн ауыстыру =====

function applyTheme(theme) {
  if (!THEMES.includes(theme)) theme = "library";
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.dataset.themeChoice === theme));
  });
}

function setTheme(theme) {
  state.theme = theme;
  const profile = currentProfile();
  if (profile) profile.theme = theme;
  saveState();
  applyTheme(theme);
}

// ===== Кіру және шығу =====

function profileKey(nickname) {
  return nickname.toLocaleLowerCase("kk");
}

function login(key) {
  state.current = key;
  const profile = currentProfile();
  if (profile.theme) state.theme = profile.theme;
  saveState();
  render();
  window.scrollTo(0, 0);
}

function logout() {
  state.current = null;
  saveState();
  render();
}

// ===== Экранға шығару =====

function render() {
  const profile = currentProfile();
  applyTheme(profile ? profile.theme : state.theme);

  $("login-view").hidden = Boolean(profile);
  $("profile-view").hidden = !profile;
  $("user-box").hidden = !profile;

  if (profile) renderProfile(profile);
  else renderLogin();
}

function renderLogin() {
  const keys = Object.keys(state.profiles);
  $("profiles-block").hidden = keys.length === 0;

  const chips = $("profile-chips");
  chips.innerHTML = "";
  keys.forEach((key) => {
    const profile = state.profiles[key];
    const btn = el("button", "", `@${profile.nickname} · ${profile.books.length} кітап`);
    btn.type = "button";
    btn.addEventListener("click", () => login(key));
    const li = el("li");
    li.append(btn);
    chips.append(li);
  });
}

function renderProfile(profile) {
  $("user-name").textContent = `@${profile.nickname}`;
  $("avatar").textContent = profile.nickname.charAt(0).toLocaleUpperCase("kk");
  $("profile-name").textContent = profile.nickname;
  $("profile-since").textContent = `Профиль ашылған күн: ${formatDate(new Date(profile.createdAt))}`;

  $("bio-text").textContent = profile.bio;
  $("bio-text").hidden = !profile.bio;
  $("bio-edit-btn").textContent = profile.bio ? "Өңдеу" : "Өзім туралы жазу";
  $("bio-edit-btn").hidden = false;
  $("bio-form").hidden = true;

  const stats = profileStats(profile);
  $("stat-books").textContent = stats.count;
  $("stat-rating").textContent = stats.avg;
  $("stat-year").textContent = stats.thisYear;

  renderGoal(profile);

  // PDF батырмасы тек 5 кітаптан кейін ашылады
  const missing = MIN_BOOKS_FOR_PDF - stats.count;
  $("pdf-btn").disabled = missing > 0;
  $("pdf-hint").textContent = missing > 0
    ? `PDF жүктеу үшін тағы ${missing} кітап бітіріңіз (кемі ${MIN_BOOKS_FOR_PDF} кітап керек).`
    : "Резюмеңіз дайын! Оны жүктеп алып, бөлісе аласыз.";

  renderBooks(profile);
}

function renderBooks(profile) {
  const list = $("book-list");
  list.innerHTML = "";
  $("empty-msg").hidden = profile.books.length > 0;

  sortedBooks(profile).forEach((book) => {
    const li = el("li", "book-card");
    li.append(el("div", "book-spine"));

    const body = el("div", "book-body");

    const head = el("div", "book-head");
    head.append(el("h3", "", book.title));
    const del = el("button", "btn btn-ghost btn-sm btn-delete", "Өшіру");
    del.type = "button";
    del.setAttribute("aria-label", `«${book.title}» кітабын өшіру`);
    del.addEventListener("click", () => deleteBook(book.id));
    head.append(del);

    const meta = el("div", "book-meta");
    const stars = el("span", "stars", starsText(book.rating));
    stars.setAttribute("aria-label", `Бағасы: 5-тен ${book.rating}`);
    meta.append(stars, el("span", "", `Бітірді: ${formatDay(book.finished)}`));

    body.append(head, el("p", "book-author", book.author), meta, el("p", "book-review", book.review));
    li.append(body);
    list.append(li);
  });
}

// ===== Кітап қосу және өшіру =====

function paintStars(value) {
  document.querySelectorAll("#star-input button").forEach((btn) => {
    const v = Number(btn.dataset.value);
    btn.classList.toggle("active", v <= value);
    btn.setAttribute("aria-checked", String(v === value));
  });
}

function updateWordCounter() {
  const n = countWords($("book-review").value);
  const counter = $("word-counter");
  if (n >= MIN_REVIEW_WORDS) {
    counter.textContent = `✓ ${n} сөз — жеткілікті`;
    counter.className = "word-counter ok";
  } else {
    counter.textContent = `${n} сөз жазылды · тағы ${MIN_REVIEW_WORDS - n} сөз керек`;
    counter.className = n > 0 ? "word-counter short" : "word-counter";
  }
}

function showBookError(message, fieldId) {
  const error = $("book-error");
  error.textContent = message;
  error.hidden = false;
  document.querySelectorAll("#book-form .invalid").forEach((f) => f.classList.remove("invalid"));
  if (fieldId) {
    $(fieldId).classList.add("invalid");
    $(fieldId).focus();
  }
}

function handleBookSubmit(e) {
  e.preventDefault();
  const profile = currentProfile();
  if (!profile) return;

  const title = $("book-title").value.trim();
  const author = $("book-author").value.trim();
  const finished = $("book-finished").value;
  const review = $("book-review").value.trim();
  const words = countWords(review);

  if (!title) return showBookError("Кітаптың атын жазыңыз.", "book-title");
  if (!author) return showBookError("Автордың атын жазыңыз.", "book-author");
  if (!finished) return showBookError("Кітапты бітірген күнді таңдаңыз.", "book-finished");
  if (finished > todayISO()) return showBookError("Бітірген күн болашақта бола алмайды.", "book-finished");
  if (selectedRating < 1) return showBookError("Бағасын таңдаңыз: 1-ден 5-ке дейін жұлдыз.");
  if (words < MIN_REVIEW_WORDS) {
    return showBookError(
      `Пікір тым қысқа: ${words} сөз жазылды, тағы ${MIN_REVIEW_WORDS - words} сөз керек.`,
      "book-review"
    );
  }

  const book = { id: makeId(), title, author, finished, rating: selectedRating, review, addedAt: Date.now() };
  profile.books.push(book);
  if (!saveState()) {
    profile.books.pop();
    return;
  }

  $("book-form").reset();
  $("book-error").hidden = true;
  document.querySelectorAll("#book-form .invalid").forEach((f) => f.classList.remove("invalid"));
  selectedRating = 0;
  paintStars(0);
  updateWordCounter();
  renderProfile(profile);
  showToast(`«${title}» профиліңізге қосылды!`);
}

function deleteBook(id) {
  const profile = currentProfile();
  const book = profile.books.find((b) => b.id === id);
  if (!book || !confirm(`«${book.title}» кітабын өшіресіз бе?`)) return;
  profile.books = profile.books.filter((b) => b.id !== id);
  saveState();
  renderProfile(profile);
  showToast("Кітап өшірілді.");
}

// ===== PDF резюме =====

// PDF-ке айналатын резюме бетін жасайды
function buildResume(profile) {
  const stats = profileStats(profile);
  const resume = el("div", "resume");

  const header = el("div", "resume-header");
  header.append(el("h1", "", profile.nickname), el("p", "resume-subtitle", "Кітап оқу резюмесі"));
  if (profile.bio) header.append(el("p", "resume-bio", profile.bio));
  resume.append(header);

  const statsRow = el("div", "resume-stats");
  [
    [stats.count, "бітірген кітап"],
    [stats.avg, "орташа баға"],
    [stats.thisYear, "осы жылы оқылды"],
    [stats.topAuthor, "ең көп оқылған автор"],
  ].forEach(([value, label]) => {
    const box = el("div", "resume-stat");
    box.append(el("b", "", String(value)), el("span", "", label));
    statsRow.append(box);
  });
  resume.append(statsRow);

  resume.append(el("h2", "", "Оқыған кітаптарым"));
  sortedBooks(profile).forEach((book) => {
    const item = el("div", "resume-book");
    const meta = el("div", "resume-book-meta");
    meta.append(el("span", "stars", starsText(book.rating)), ` · ${book.author} · бітірді: ${formatDay(book.finished)}`);
    item.append(el("h3", "", book.title), meta, el("p", "", book.review));
    resume.append(item);
  });

  resume.append(el("div", "resume-footer", `Кітап жолы · жасалған күн: ${formatDate(new Date())}`));
  return resume;
}

function pdfOptions(profile) {
  return {
    margin: [12, 12, 14, 12],
    filename: `${profile.nickname}-kitap-rezyumesi.pdf`,
    image: { type: "jpeg", quality: 0.95 },
    html2canvas: { scale: 2, backgroundColor: "#ffffff", logging: false },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    pagebreak: { mode: ["css", "legacy"], avoid: ".resume-book" },
  };
}

async function downloadPdf() {
  const profile = currentProfile();
  if (!profile || profile.books.length < MIN_BOOKS_FOR_PDF) return;
  if (typeof window.html2pdf !== "function") {
    showToast("PDF жасау құралы жүктелмеді. Интернетті тексеріп, бетті жаңартыңыз.");
    return;
  }

  const btn = $("pdf-btn");
  btn.disabled = true;
  btn.textContent = "PDF дайындалуда…";
  try {
    await window.html2pdf().set(pdfOptions(profile)).from(buildResume(profile)).save();
    showToast("Резюме жүктелді!");
  } catch {
    showToast("PDF жасау кезінде қате шықты. Қайталап көріңіз.");
  } finally {
    btn.textContent = "Резюмені PDF қылып жүктеу";
    renderProfile(profile);
  }
}

// ===== Оқиғаларды байланыстыру =====

document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
  btn.addEventListener("click", () => setTheme(btn.dataset.themeChoice));
});

$("brand").addEventListener("click", (e) => {
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

$("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const nickname = $("nickname").value.trim();
  const error = $("login-error");

  if (!/^[\p{L}\p{N}_.-]{2,30}$/u.test(nickname)) {
    error.textContent = "Никнейм 2–30 таңбадан тұруы керек: әріп, сан және _ . - белгілерін қолдануға болады.";
    error.hidden = false;
    $("nickname").classList.add("invalid");
    return;
  }

  error.hidden = true;
  $("nickname").classList.remove("invalid");
  const key = profileKey(nickname);
  if (!state.profiles[key]) {
    state.profiles[key] = {
      nickname,
      bio: "",
      theme: state.theme,
      createdAt: new Date().toISOString(),
      books: [],
    };
  }
  $("login-form").reset();
  login(key);
});

$("logout-btn").addEventListener("click", logout);

$("bio-edit-btn").addEventListener("click", () => {
  $("bio-input").value = currentProfile().bio;
  $("bio-form").hidden = false;
  $("bio-edit-btn").hidden = true;
  $("bio-input").focus();
});
$("bio-cancel").addEventListener("click", () => renderProfile(currentProfile()));
$("bio-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const profile = currentProfile();
  profile.bio = $("bio-input").value.trim();
  saveState();
  renderProfile(profile);
});

document.querySelectorAll("#star-input button").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedRating = Number(btn.dataset.value);
    paintStars(selectedRating);
  });
});

$("goal-edit-btn").addEventListener("click", () => {
  const profile = currentProfile();
  $("goal-input").value = goalFor(profile, new Date().getFullYear());
  $("goal-form").hidden = false;
  $("goal-edit-btn").hidden = true;
  $("goal-input").focus();
});
$("goal-cancel").addEventListener("click", () => {
  $("goal-input").classList.remove("invalid");
  renderGoal(currentProfile());
});
$("goal-form").addEventListener("submit", saveGoal);

// Ракета суретін екі орынға (негізгі және өткен жыл) саламыз
document.querySelectorAll("[data-rocket]").forEach((box) => { box.innerHTML = ROCKET_SVG; });

$("book-review").addEventListener("input", updateWordCounter);
$("book-form").addEventListener("submit", handleBookSubmit);
$("pdf-btn").addEventListener("click", downloadPdf);

$("book-finished").max = todayISO();
updateWordCounter();
render();
