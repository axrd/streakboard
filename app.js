const STORAGE_KEY = "streakboardStateV1";
const MAX_HABITS = 6;
const DAY_MS = 86_400_000;
const AVERAGE_LIFESPAN_YEARS = 80;

const palette = ["#ff765f", "#7d9fff", "#79d39e", "#c58cff", "#f4bf5f", "#65cbd0"];

const defaultState = () => ({
  version: 1,
  name: "",
  age: null,
  todos: [],
  habits: [
    { id: crypto.randomUUID(), name: "Build / Ship", color: palette[0], logs: [] },
    { id: crypto.randomUUID(), name: "Publish / Share", color: palette[1], logs: [] },
    { id: crypto.randomUUID(), name: "Move / Workout", color: palette[2], logs: [] }
  ]
});

let state;
let settingsDraft = [];
let toastTimer;

const $ = (selector) => document.querySelector(selector);
const todayKey = () => formatDateKey(new Date());

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function calendarDayOrdinal(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function normalizeState(saved) {
  const fallback = defaultState();
  if (!saved || typeof saved !== "object") return fallback;
  const parsedAge = Number(saved.age);
  const age = saved.age === null || saved.age === undefined || saved.age === ""
    ? null
    : Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= 120 ? parsedAge : null;
  return {
    version: 1,
    name: typeof saved.name === "string" ? saved.name.slice(0, 40) : "",
    age,
    todos: Array.isArray(saved.todos)
      ? saved.todos.filter((todo) => todo && typeof todo.text === "string").map((todo) => ({
          id: todo.id || crypto.randomUUID(),
          text: todo.text.slice(0, 120),
          completed: Boolean(todo.completed),
          createdAt: todo.createdAt || new Date().toISOString()
        }))
      : [],
    habits: Array.isArray(saved.habits) && saved.habits.length
      ? saved.habits.slice(0, MAX_HABITS).map((habit, index) => ({
          id: habit.id || crypto.randomUUID(),
          name: typeof habit.name === "string" && habit.name.trim() ? habit.name.trim().slice(0, 50) : `Habit ${index + 1}`,
          color: /^#[0-9a-f]{6}$/i.test(habit.color) ? habit.color : palette[index % palette.length],
          logs: Array.isArray(habit.logs) ? [...new Set(habit.logs.filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)))] : []
        }))
      : fallback.habits
  };
}

async function loadState() {
  try {
    if (globalThis.chrome?.storage?.local) {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      return normalizeState(result[STORAGE_KEY]);
    }
    return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch (error) {
    console.warn("Could not load saved data", error);
    return defaultState();
  }
}

async function saveState() {
  try {
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch (error) {
    console.warn("Could not save data", error);
    showToast("Couldn’t save that change.");
  }
}

function render() {
  renderDate();
  renderTimeProgress();
  renderTodos();
  renderHabits();
  renderScore();
}

function renderDate() {
  const now = new Date();
  $("#today-label").textContent = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  }).format(now);

  const greeting = state.name.trim() ? `, ${state.name.trim().split(/\s+/)[0]},` : "";
  $("#hero-subtitle").textContent = `A clear view${greeting} of the few things that make everything else fall into place.`;
}

function renderTimeProgress() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const end = new Date(now.getFullYear() + 1, 0, 1);
  const dayFraction = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86_400;
  const elapsedDays = calendarDayOrdinal(now) - calendarDayOrdinal(start) + dayFraction;
  const daysInYear = calendarDayOrdinal(end) - calendarDayOrdinal(start);
  const yearPercent = Math.min(100, Math.max(0, (elapsedDays / daysInYear) * 100));
  const remaining = Math.max(0, calendarDayOrdinal(end) - calendarDayOrdinal(now));
  const weeksRemaining = Math.ceil(remaining / 7);

  $("#days-remaining").textContent = `${remaining} ${remaining === 1 ? "day" : "days"}`;
  $("#weeks-remaining").textContent = `${weeksRemaining} ${weeksRemaining === 1 ? "week" : "weeks"}`;
  $("#year-percentage").textContent = `${yearPercent.toFixed(1)}%`;
  $("#year-detail-percentage").textContent = `${yearPercent.toFixed(1)}%`;
  $("#year-progress").style.width = `${yearPercent}%`;

  const day = now.getDay() || 7;
  const dayPercent = dayFraction * 100;
  const weekPercent = ((day - 1 + dayFraction) / 7) * 100;
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const daysInMonth = calendarDayOrdinal(nextMonth) - calendarDayOrdinal(monthStart);
  const monthPercent = ((now.getDate() - 1 + dayFraction) / daysInMonth) * 100;
  const lifePercent = state.age === null ? null : Math.min(100, (state.age / AVERAGE_LIFESPAN_YEARS) * 100);

  $("#day-percentage").textContent = `${dayPercent.toFixed(1)}%`;
  $("#week-percentage").textContent = `${weekPercent.toFixed(1)}%`;
  $("#month-percentage").textContent = `${monthPercent.toFixed(1)}%`;
  $("#life-percentage").textContent = lifePercent === null ? "Set age" : `${lifePercent.toFixed(1)}%`;
}

function renderTodos() {
  const list = $("#todo-list");
  list.replaceChildren();
  const fragment = document.createDocumentFragment();
  const template = $("#todo-template");

  state.todos.forEach((todo) => {
    const item = template.content.firstElementChild.cloneNode(true);
    item.dataset.id = todo.id;
    item.classList.toggle("is-complete", todo.completed);
    const checkbox = item.querySelector("input");
    checkbox.checked = todo.completed;
    checkbox.setAttribute("aria-label", `Mark ${todo.text} ${todo.completed ? "incomplete" : "complete"}`);
    item.querySelector(".todo-text").textContent = todo.text;
    item.querySelector(".todo-delete").setAttribute("aria-label", `Delete ${todo.text}`);
    fragment.append(item);
  });

  list.append(fragment);
  const openCount = state.todos.filter((todo) => !todo.completed).length;
  $("#todo-count").textContent = openCount;
  $("#todo-label").textContent = openCount === 1 ? "TODO" : "TODOs";
  $("#todo-empty").hidden = state.todos.length > 0;
  $("#clear-completed").hidden = !state.todos.some((todo) => todo.completed);
}

function getYearGrid() {
  const year = new Date().getFullYear();
  const first = new Date(year, 0, 1);
  const last = new Date(year, 11, 31);
  const gridStart = new Date(first);
  const firstDay = first.getDay() || 7;
  gridStart.setDate(first.getDate() - (firstDay - 1));
  const totalWeeks = Math.floor((calendarDayOrdinal(last) - calendarDayOrdinal(gridStart)) / 7) + 1;
  const days = [];

  for (let cursor = new Date(first); cursor <= last; cursor.setDate(cursor.getDate() + 1)) {
    const date = new Date(cursor);
    const week = Math.floor((calendarDayOrdinal(date) - calendarDayOrdinal(gridStart)) / 7) + 1;
    days.push({
      key: formatDateKey(date),
      date,
      week,
      row: date.getDay() || 7
    });
  }

  const months = [];
  for (let month = 0; month < 12; month += 1) {
    const date = new Date(year, month, 1);
    months.push({
      label: date.toLocaleString(undefined, { month: "short" }),
      week: Math.floor((calendarDayOrdinal(date) - calendarDayOrdinal(gridStart)) / 7) + 1
    });
  }

  return { days, months, totalWeeks };
}

function renderHabits() {
  const container = $("#habit-list");
  container.replaceChildren();
  const { days, months, totalWeeks } = getYearGrid();
  const today = todayKey();
  const dateFormatter = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

  state.habits.forEach((habit) => {
    const card = document.createElement("article");
    card.className = "habit-card";
    card.dataset.id = habit.id;
    card.style.setProperty("--habit-color", habit.color);

    const meta = document.createElement("div");
    meta.className = "habit-meta";
    const currentStreak = calculateHabitStreak(habit.logs);
    const checkedToday = habit.logs.includes(today);
    meta.innerHTML = `
      <div>
        <div class="habit-name-row"><span class="habit-color"></span><h3 class="habit-name"></h3></div>
        <p class="habit-stat"><strong>${currentStreak}</strong> day streak · ${habit.logs.filter((key) => key.startsWith(String(new Date().getFullYear()))).length} this year</p>
      </div>
      <button class="checkin-button${checkedToday ? " is-done" : ""}" type="button" data-action="checkin">${checkedToday ? "Completed today" : "Mark today done"}</button>`;
    meta.querySelector(".habit-name").textContent = habit.name;

    const scroll = document.createElement("div");
    scroll.className = "heatmap-scroll";
    scroll.setAttribute("aria-label", `${habit.name} activity for ${new Date().getFullYear()}`);
    const inner = document.createElement("div");
    inner.className = "heatmap-inner";
    inner.style.setProperty("--weeks", totalWeeks);

    const monthRow = document.createElement("div");
    monthRow.className = "month-row";
    months.forEach(({ label, week }) => {
      const month = document.createElement("span");
      month.textContent = label;
      month.style.gridColumn = String(week);
      monthRow.append(month);
    });

    const heatmapRow = document.createElement("div");
    heatmapRow.className = "heatmap-row";
    const labels = document.createElement("div");
    labels.className = "day-labels";
    labels.innerHTML = "<span></span><span>Tu</span><span></span><span>Th</span><span></span><span>Sa</span><span></span>";
    const grid = document.createElement("div");
    grid.className = "heatmap-grid";

    days.forEach((day) => {
      const cell = document.createElement("button");
      const isFuture = day.key > today;
      const isDone = habit.logs.includes(day.key);
      cell.type = "button";
      cell.className = `heatmap-cell${isDone ? " is-done" : ""}${isFuture ? " is-future" : ""}${day.key === today ? " is-today" : ""}`;
      cell.dataset.date = day.key;
      cell.style.gridColumn = String(day.week);
      cell.style.gridRow = String(day.row);
      cell.disabled = isFuture;
      cell.title = `${dateFormatter.format(day.date)} · ${isDone ? "Completed" : "Not completed"}`;
      cell.setAttribute("aria-label", `${habit.name}, ${dateFormatter.format(day.date)}, ${isDone ? "completed" : "not completed"}`);
      grid.append(cell);
    });

    heatmapRow.append(labels, grid);
    inner.append(monthRow, heatmapRow);
    scroll.append(inner);
    card.append(meta, scroll);
    container.append(card);

    requestAnimationFrame(() => { scroll.scrollLeft = scroll.scrollWidth; });
  });
}

function calculateHabitStreak(logs) {
  const set = new Set(logs);
  let cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (!set.has(formatDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (set.has(formatDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function calculateOverallStreak() {
  if (!state.habits.length) return 0;
  let cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  const isComplete = (key) => state.habits.every((habit) => habit.logs.includes(key));
  if (!isComplete(formatDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (isComplete(formatDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function renderScore() {
  const today = todayKey();
  const habitsDone = state.habits.filter((habit) => habit.logs.includes(today)).length;
  const todosDone = state.todos.filter((todo) => todo.completed).length;
  const total = state.habits.length + state.todos.length;
  const complete = habitsDone + todosDone;
  const percentage = total ? Math.round((complete / total) * 100) : 0;
  const streak = calculateOverallStreak();

  $("#progress-ring").style.setProperty("--progress", percentage);
  $("#progress-value").textContent = `${percentage}%`;
  $("#streak-value").textContent = streak;
  $("#score-note").textContent = percentage === 100
    ? "Everything important is done."
    : percentage > 0
      ? `${Math.max(0, total - complete)} ${total - complete === 1 ? "commitment" : "commitments"} left today.`
      : "Start with one check-in.";
}

function toggleHabitDate(habitId, key) {
  const habit = state.habits.find((item) => item.id === habitId);
  if (!habit || key > todayKey()) return;
  const index = habit.logs.indexOf(key);
  if (index >= 0) habit.logs.splice(index, 1);
  else habit.logs.push(key);
  saveState();
  renderHabits();
  renderScore();
}

function openSettings() {
  settingsDraft = state.habits.map((habit) => ({ id: habit.id, name: habit.name, color: habit.color }));
  $("#name-input").value = state.name;
  $("#age-input").value = state.age ?? "";
  renderHabitSettings();
  $("#settings-dialog").showModal();
}

function renderHabitSettings() {
  const container = $("#habit-settings-list");
  container.replaceChildren();
  settingsDraft.forEach((habit) => {
    const row = document.createElement("div");
    row.className = "habit-settings-item";
    row.dataset.id = habit.id;
    row.innerHTML = `
      <input class="habit-color-input" type="color" aria-label="Habit color" />
      <input class="habit-name-input" type="text" maxlength="50" aria-label="Habit name" />
      <button class="remove-habit" type="button" aria-label="Remove habit">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
      </button>`;
    row.querySelector(".habit-color-input").value = habit.color;
    row.querySelector(".habit-name-input").value = habit.name;
    container.append(row);
  });
  $("#add-habit-button").disabled = settingsDraft.length >= MAX_HABITS;
}

function syncSettingsDraft() {
  document.querySelectorAll(".habit-settings-item").forEach((row) => {
    const habit = settingsDraft.find((item) => item.id === row.dataset.id);
    if (!habit) return;
    habit.name = row.querySelector(".habit-name-input").value.trim();
    habit.color = row.querySelector(".habit-color-input").value;
  });
}

function saveSettings() {
  syncSettingsDraft();
  const valid = settingsDraft.filter((habit) => habit.name);
  if (!valid.length) {
    showToast("Keep at least one named habit.");
    return;
  }
  const existing = new Map(state.habits.map((habit) => [habit.id, habit]));
  state.name = $("#name-input").value.trim().slice(0, 40);
  const ageValue = $("#age-input").value.trim();
  const parsedAge = Number(ageValue);
  state.age = ageValue === "" || !Number.isFinite(parsedAge)
    ? null
    : Math.min(120, Math.max(0, Math.round(parsedAge)));
  state.habits = valid.map((habit) => ({
    ...habit,
    logs: existing.get(habit.id)?.logs || []
  }));
  saveState();
  render();
  $("#settings-dialog").close();
  showToast("Settings saved.");
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
}

function bindEvents() {
  $("#todo-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#todo-input");
    const text = input.value.trim();
    if (!text) return;
    state.todos.unshift({ id: crypto.randomUUID(), text: text.slice(0, 120), completed: false, createdAt: new Date().toISOString() });
    input.value = "";
    saveState();
    renderTodos();
    renderScore();
  });

  $("#todo-list").addEventListener("change", (event) => {
    if (!event.target.matches('input[type="checkbox"]')) return;
    const item = event.target.closest(".todo-item");
    const todo = state.todos.find((entry) => entry.id === item.dataset.id);
    if (!todo) return;
    todo.completed = event.target.checked;
    saveState();
    renderTodos();
    renderScore();
  });

  $("#todo-list").addEventListener("click", (event) => {
    const button = event.target.closest(".todo-delete");
    if (!button) return;
    const item = button.closest(".todo-item");
    state.todos = state.todos.filter((todo) => todo.id !== item.dataset.id);
    saveState();
    renderTodos();
    renderScore();
  });

  $("#clear-completed").addEventListener("click", () => {
    state.todos = state.todos.filter((todo) => !todo.completed);
    saveState();
    renderTodos();
    renderScore();
  });

  $("#habit-list").addEventListener("click", (event) => {
    const card = event.target.closest(".habit-card");
    if (!card) return;
    if (event.target.closest('[data-action="checkin"]')) toggleHabitDate(card.dataset.id, todayKey());
    const cell = event.target.closest(".heatmap-cell");
    if (cell && !cell.disabled) toggleHabitDate(card.dataset.id, cell.dataset.date);
  });

  $("#settings-button").addEventListener("click", openSettings);
  $("#save-settings-button").addEventListener("click", saveSettings);

  $("#add-habit-button").addEventListener("click", () => {
    syncSettingsDraft();
    if (settingsDraft.length >= MAX_HABITS) return;
    settingsDraft.push({ id: crypto.randomUUID(), name: `Habit ${settingsDraft.length + 1}`, color: palette[settingsDraft.length % palette.length] });
    renderHabitSettings();
  });

  $("#habit-settings-list").addEventListener("click", (event) => {
    const button = event.target.closest(".remove-habit");
    if (!button) return;
    syncSettingsDraft();
    const row = button.closest(".habit-settings-item");
    settingsDraft = settingsDraft.filter((habit) => habit.id !== row.dataset.id);
    renderHabitSettings();
  });

  $("#reset-button").addEventListener("click", async () => {
    if (!confirm("Reset every TODO, habit, and streak? This cannot be undone.")) return;
    state = defaultState();
    await saveState();
    render();
    $("#settings-dialog").close();
    showToast("Streakboard reset.");
  });

  $("#settings-dialog").addEventListener("click", (event) => {
    if (event.target === $("#settings-dialog")) $("#settings-dialog").close();
  });
}

async function init() {
  state = await loadState();
  bindEvents();
  render();
}

init();
