/* ============================================================
   L'Oréal Routine Builder — front-end logic
   ============================================================ */

/* ---------- 1. CONFIG — your Cloudflare Worker ---------- */
const WORKER_URL = 'https://local-worker.bxm3289.workers.dev';
  "[local-worker.bxm3289.workers.dev](https://local-worker.bxm3289.workers.dev)";
("[local-worker.bxm3289.workers.dev](https://local-worker.bxm3289.workers.dev)");

/* ---------- 2. STATE ---------- */
const STORAGE_KEY = "loreal-selected-products";
const HISTORY_KEY = "loreal-chat-history";

let allProducts = []; // everything from products.json
let selectedIds = []; // product ids, in selection order
let messages = []; // chat history sent to the model

/* ---------- 3. DOM SHORTCUTS ---------- */
const $ = (sel) => document.querySelector(sel);

const el = {
  category: $("#categoryFilter"),
  search: $("#searchFilter"),
  grid: $("#productsContainer"),
  selectedList: $("#selectedList"),
  selectedSection: $("#selectedProducts"),
  clearAll: $("#clearAll"),
  generateBtn: $("#generateRoutine"),
  chat: $("#chatWindow"),
  chatForm: $("#chatForm"),
  chatInput: $("#chatInput"),
  modal: $("#descriptionModal"),
  modalTitle: $("#modalTitle"),
  modalBody: $("#modalBody"),
  modalClose: $("#modalClose"),
  dirToggle: $("#dirToggle"),
};

/* ============================================================
   4. LOAD + RENDER PRODUCTS
   ============================================================ */
async function loadProducts() {
  try {
    const res = await fetch("products.json");
    if (!res.ok) throw new Error(`products.json returned ${res.status}`);
    const data = await res.json();
    allProducts = Array.isArray(data) ? data : (data.products ?? []);
  } catch (err) {
    console.error("Could not load products.json:", err);
    el.grid.innerHTML = '<p class="empty">Could not load the product list.</p>';
    return;
  }
  renderProducts();
}

/** Products surviving BOTH the category filter and the search box. */
function visibleProducts() {
  const cat = el.category.value;
  const term = el.search.value.trim().toLowerCase();

  return allProducts.filter((p) => {
    const matchesCategory = !cat || p.category === cat;
    if (!matchesCategory) return false;

    if (!term) return true;
    const haystack = [p.name, p.brand, p.category, p.description]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(term);
  });
}

function renderProducts() {
  const list = visibleProducts();
  el.grid.innerHTML = "";

  if (list.length === 0) {
    el.grid.innerHTML =
      '<p class="empty">No products match that filter. Try a different search.</p>';
    return;
  }

  for (const p of list) {
    const card = document.createElement("article");
    card.className = "product-card";
    card.dataset.id = p.id;
    card.tabIndex = 0;
    card.setAttribute("role", "button");

    const isSelected = selectedIds.includes(p.id);
    if (isSelected) card.classList.add("is-selected");
    card.setAttribute("aria-pressed", String(isSelected));

    card.innerHTML = `
      <img src="${p.image ?? ""}" alt="" class="product-img">
      <p class="product-brand">${p.brand ?? ""}</p>
      <h3 class="product-name">${p.name ?? "Unnamed product"}</h3>
      <p class="product-category">${p.category ?? ""}</p>
      <button type="button" class="info-btn" aria-label="Read description of ${p.name ?? "this product"}">
        Details
      </button>
      <span class="check" aria-hidden="true">✓ Selected</span>
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest(".info-btn")) return;
      toggleProduct(p.id);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleProduct(p.id);
      }
    });

    card.querySelector(".info-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openDescription(p);
    });

    el.grid.appendChild(card);
  }
}

/* ============================================================
   5. SELECTION
   ============================================================ */
function toggleProduct(id) {
  const i = selectedIds.indexOf(id);
  if (i === -1) selectedIds.push(id);
  else selectedIds.splice(i, 1);

  saveSelection();
  renderProducts();
  renderSelected();
}

function removeProduct(id) {
  selectedIds = selectedIds.filter((x) => x !== id);
  saveSelection();
  renderProducts();
  renderSelected();
}

function renderSelected() {
  el.selectedList.innerHTML = "";

  const chosen = selectedIds
    .map((id) => allProducts.find((p) => p.id === id))
    .filter(Boolean);

  if (chosen.length === 0) {
    el.selectedList.innerHTML =
      '<li class="empty">Nothing selected yet — click a product to add it.</li>';
  } else {
    for (const p of chosen) {
      const li = document.createElement("li");
      li.className = "selected-item";
      li.innerHTML = `
        <span>
          <strong>${p.name ?? "Unnamed product"}</strong>
          <small>${p.brand ?? ""} · ${p.category ?? ""}</small>
        </span>
        <button type="button" class="remove-btn"
                aria-label="Remove ${p.name ?? "this product"}">✕</button>
      `;
      li.querySelector(".remove-btn").addEventListener("click", () =>
        removeProduct(p.id),
      );
      el.selectedList.appendChild(li);
    }
  }

  el.generateBtn.disabled = chosen.length === 0;
  el.clearAll.hidden = chosen.length === 0;
}

/* ---------- localStorage ---------- */
function saveSelection() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedIds));
  } catch (err) {
    console.warn("Could not save selection:", err);
  }
}

function loadSelection() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    selectedIds = Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    selectedIds = [];
  }
}

/* ============================================================
   6. DESCRIPTION MODAL (accessible)
   ============================================================ */
let lastFocused = null;

function openDescription(p) {
  lastFocused = document.activeElement;
  el.modalTitle.textContent = `${p.name ?? "Product"}${p.brand ? " — " + p.brand : ""}`;
  el.modalBody.textContent = p.description ?? "No description available.";
  el.modal.hidden = false;
  el.modalClose.focus();
}

function closeDescription() {
  el.modal.hidden = true;
  if (lastFocused) lastFocused.focus();
}

/* ============================================================
   7. WORKER CALLS
   ============================================================ */
async function callWorker(payload) {
  const res = await fetch(WORKER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Worker responded ${res.status}. ${text}`);
  }
  const data = await res.json();
  if (!data.reply) throw new Error("Worker returned no reply.");
  return data.reply;
}

/** Only the fields the model needs. */
function productsForApi() {
  return selectedIds
    .map((id) => allProducts.find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => ({
      name: p.name,
      brand: p.brand,
      category: p.category,
      description: p.description,
    }));
}

/* ============================================================
   8. CHAT RENDERING
   ============================================================ */
function addBubble(role, text, citations) {
  const wrap = document.createElement("div");
  wrap.className = `bubble ${role}`;

  const label = document.createElement("span");
  label.className = "bubble-role";
  label.textContent = role === "user" ? "You" : "Advisor";

  const body = document.createElement("div");
  body.className = "bubble-body";
  body.textContent = text;

  wrap.append(label, body);

  if (Array.isArray(citations) && citations.length) {
    const list = document.createElement("ul");
    list.className = "citations";
    for (const c of citations) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = c.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = c.title || c.url;
      li.appendChild(a);
      list.appendChild(li);
    }
    wrap.appendChild(list);
  }

  el.chat.appendChild(wrap);
  el.chat.scrollTop = el.chat.scrollHeight;
}

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(messages));
  } catch (err) {
    console.warn("Could not save chat history:", err);
  }
}

/* ============================================================
   9. GENERATE ROUTINE
   ============================================================ */
async function generateRoutine() {
  const products = productsForApi();
  if (products.length === 0) return;

  el.generateBtn.disabled = true;
  el.generateBtn.textContent = "Building your routine…";

  messages = [];
  el.chat.innerHTML = "";

  const request =
    "Build a personalised routine using ONLY these products:\n" +
    JSON.stringify(products, null, 2);

  addBubble("user", "Generate a routine with my selected products.");
  addBubble("assistant", "Working on it…");

  messages.push({ role: "user", content: request });

  try {
    const reply = await callWorker({ messages, products });
    el.chat.lastChild.remove();
    addBubble("assistant", reply);
    messages.push({ role: "assistant", content: reply });
    saveHistory();
  } catch (err) {
    el.chat.lastChild.remove();
    addBubble("assistant", `Sorry — something went wrong.\n\n${err.message}`);
  } finally {
    el.generateBtn.disabled = false;
    el.generateBtn.textContent = "Generate Routine";
  }
}

/* ============================================================
   10. FOLLOW-UP CHAT
   ============================================================ */
async function sendFollowUp(text) {
  addBubble("user", text);
  messages.push({ role: "user", content: text });
  addBubble("assistant", "Thinking…");

  try {
    const reply = await callWorker({ messages, products: productsForApi() });
    el.chat.lastChild.remove();
    addBubble("assistant", reply);
    messages.push({ role: "assistant", content: reply });
    saveHistory();
  } catch (err) {
    el.chat.lastChild.remove();
    addBubble("assistant", `Sorry — something went wrong.\n\n${err.message}`);
  }
}

/* ============================================================
   11. RTL TOGGLE
   ============================================================ */
function toggleDir() {
  const html = document.documentElement;
  const next = html.getAttribute("dir") === "rtl" ? "ltr" : "rtl";
  html.setAttribute("dir", next);
  localStorage.setItem("loreal-dir", next);
  el.dirToggle.textContent = next === "rtl" ? "LTR" : "RTL";
}

/* ============================================================
   12. WIRE IT ALL UP
   ============================================================ */
async function init() {
  const savedDir = localStorage.getItem("loreal-dir");
  if (savedDir) {
    document.documentElement.setAttribute("dir", savedDir);
    el.dirToggle.textContent = savedDir === "rtl" ? "LTR" : "RTL";
  }

  loadSelection();
  await loadProducts();
  renderSelected();

  el.category.addEventListener("change", renderProducts);
  el.search.addEventListener("input", renderProducts);
  el.clearAll.addEventListener("click", () => {
    selectedIds = [];
    saveSelection();
    renderProducts();
    renderSelected();
  });

  el.generateBtn.addEventListener("click", generateRoutine);

  el.chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = el.chatInput.value.trim();
    if (!text) return;
    if (messages.length === 0) {
      addBubble(
        "assistant",
        "Generate a routine first, then ask me anything about it.",
      );
      return;
    }
    el.chatInput.value = "";
    sendFollowUp(text);
  });

  el.modalClose.addEventListener("click", closeDescription);
  el.modal.addEventListener("click", (e) => {
    if (e.target === el.modal) closeDescription();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.modal.hidden) closeDescription();
  });

  el.dirToggle.addEventListener("click", toggleDir);
}

init();
