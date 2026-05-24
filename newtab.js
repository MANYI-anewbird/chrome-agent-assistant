const form = document.querySelector("#intentForm");
const input = document.querySelector("#intentInput");
const runButton = document.querySelector("#runButton");
const settingsButton = document.querySelector("#settingsButton");
const statusPanel = document.querySelector("#statusPanel");
const resultPanel = document.querySelector("#resultPanel");
const emailPicker = document.querySelector("#emailPicker");
const emailList = document.querySelector("#emailList");
const refreshEmailsButton = document.querySelector("#refreshEmailsButton");
const historyPanel = document.querySelector("#historyPanel");
const historyList = document.querySelector("#historyList");
const clearHistoryButton = document.querySelector("#clearHistoryButton");
const modeHint = document.querySelector("#modeHint");
const modeTabs = [...document.querySelectorAll(".mode-tab")];
const suggestionButtons = [...document.querySelectorAll(".suggestions button")];

let selectedMode = "auto";
let unreadEmails = [];
let conversationHistory = [];
let pendingTurn = null;

function setStatus(message, isError = false) {
  statusPanel.textContent = message;
  statusPanel.classList.toggle("hidden", !message);
  statusPanel.classList.toggle("error", isError);
}

function setResult(html) {
  resultPanel.innerHTML = html;
  resultPanel.classList.toggle("hidden", !html);
}

function setBusy(isBusy) {
  runButton.disabled = isBusy;
  runButton.classList.toggle("is-busy", isBusy);
  if (isBusy) {
    runButton.textContent = "";
    runButton.setAttribute("aria-label", "Working");
    return;
  }
  runButton.textContent = selectedMode === "google" ? "⌕" : "→";
  runButton.setAttribute("aria-label", selectedMode === "google" ? "Search Google" : "Submit");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function loadConversationHistory() {
  const { conversationHistory: savedHistory = [] } = await chrome.storage.local.get("conversationHistory");
  conversationHistory = savedHistory.slice(-10);
  renderConversationHistory();
}

async function saveConversationHistory() {
  conversationHistory = conversationHistory.slice(-10);
  await chrome.storage.local.set({ conversationHistory });
  renderConversationHistory();
}

async function rememberTurn(user, assistant, assistantHtml = "") {
  conversationHistory.push({
    user,
    assistant: stripHtml(assistant).slice(0, 1200),
    assistantHtml: assistantHtml || markdownishToHtml(assistant),
    createdAt: new Date().toISOString()
  });
  await saveConversationHistory();
}

function stripHtml(value) {
  const container = document.createElement("div");
  container.innerHTML = value;
  return container.textContent || container.innerText || String(value);
}

function renderConversationHistory() {
  const turns = [...conversationHistory];
  if (pendingTurn) turns.push(pendingTurn);

  const hasTurns = turns.length > 0;
  historyPanel.classList.toggle("hidden", !hasTurns);
  resultPanel.classList.toggle("hidden", !hasTurns);
  resultPanel.classList.toggle("chat-thread", hasTurns);

  resultPanel.innerHTML = turns
    .map((turn) => `
      <article class="chat-message user-message">
        <div class="chat-bubble">${escapeHtml(turn.user)}</div>
      </article>
      <article class="chat-message assistant-message">
        <div class="chat-bubble">${turn.pending ? `<span class="typing-dot">${escapeHtml(turn.assistant || "Thinking...")}</span>` : (turn.assistantHtml || markdownishToHtml(turn.assistant || ""))}</div>
      </article>
    `)
    .join("");

  resultPanel.scrollTop = resultPanel.scrollHeight;
}

function historyPayload() {
  return conversationHistory.map(({ user, assistant }) => ({ user, assistant }));
}

function markdownishToHtml(text) {
  return escapeHtml(text)
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replaceAll("\n", "<br>")}</p>`)
    .join("");
}

async function send(type, payload = {}) {
  const response = await chrome.runtime.sendMessage({ type, ...payload });
  if (!response?.ok) {
    throw new Error(response?.error || "The assistant could not complete that request.");
  }
  return response;
}

function activateMode(mode) {
  selectedMode = mode;
  for (const tab of modeTabs) {
    tab.classList.toggle("active", tab.dataset.mode === mode);
  }

  const placeholders = {
    answer: "Ask anything",
    auto: "Ask, write, research, or act",
    google: "Search Google"
  };
  const hints = {
    answer: "Ask uses your recent context and answers directly.",
    auto: "Agent routes tasks to answers, docs, email, or search.",
    google: "Google opens a standard web search result."
  };

  input.placeholder = placeholders[mode] || placeholders.auto;
  modeHint.textContent = hints[mode] || hints.auto;
  setBusy(false);
}

function openGoogleSearch(query) {
  window.location.href = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function detectMode(prompt) {
  if (selectedMode !== "auto") return selectedMode;
  const normalized = prompt.toLowerCase();
  if (/(email|gmail|reply|draft|inbox|unread)/.test(normalized)) return "email";
  if (/(report|doc|document|research|write.*full|structured)/.test(normalized)) return "report";
  return "answer";
}

function thinkingLabel(mode, prompt) {
  if (mode === "report") return "Creating a document...";
  if (mode === "email" && shouldSummarizeUnreadEmail(prompt)) return "Summarizing unread email...";
  if (mode === "email" && shouldSearchEmail(prompt)) return "Searching Gmail...";
  if (mode === "email" && shouldComposeEmail(prompt)) return "Writing a Gmail draft...";
  if (mode === "email") return "Checking unread email...";
  if (mode === "answer") return "Reading your request...";
  return "Planning next step...";
}

function shouldSummarizeUnreadEmail(prompt) {
  const normalized = prompt.toLowerCase();
  return /(summarize|summary|digest|brief|recap)/.test(normalized)
    && /(unread|inbox|email|gmail|mail)/.test(normalized);
}

function shouldSearchEmail(prompt) {
  const normalized = prompt.toLowerCase();
  return /(search|find|look for|coupon|discount|promo|deal)/.test(normalized)
    && /(email|gmail|mail|inbox)/.test(normalized);
}

function shouldComposeEmail(prompt) {
  const normalized = prompt.toLowerCase();
  return /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(prompt)
    || /(send|compose|write|draft)/.test(normalized);
}

async function runIntent(prompt) {
  const mode = detectMode(prompt);
  if (mode === "google") {
    openGoogleSearch(prompt);
    return;
  }

  emailPicker.classList.add("hidden");
  pendingTurn = { user: prompt, assistant: thinkingLabel(mode, prompt), pending: true };
  renderConversationHistory();
  setBusy(true);

  try {
    if (mode === "answer") {
      setStatus("Thinking through the question...");
      const response = await send("answer-question", { prompt, history: historyPayload() });
      setStatus("");
      const resultHtml = markdownishToHtml(response.answer);
      pendingTurn = null;
      await rememberTurn(prompt, response.answer, resultHtml);
      return;
    }

    if (mode === "report") {
      setStatus("Researching, drafting, and creating a Google Doc...");
      const response = await send("create-report", { prompt, history: historyPayload() });
      setStatus("");
      const resultHtml = `
        <div class="action-card">
          <span class="action-label">Document created</span>
          <h2>${escapeHtml(response.title)}</h2>
          <a class="action-link" href="${escapeHtml(response.url)}" target="_blank" rel="noreferrer">Open in Google Docs</a>
        </div>
      `;
      pendingTurn = null;
      await rememberTurn(prompt, `Report created: ${response.title}. ${response.url}`, resultHtml);
      return;
    }

    if (shouldSummarizeUnreadEmail(prompt)) {
      setStatus("Summarizing unread email...");
      const response = await send("summarize-unread-emails", { prompt, history: historyPayload() });
      setStatus("");
      const resultHtml = markdownishToHtml(response.summary);
      pendingTurn = null;
      await rememberTurn(prompt, response.summary, resultHtml);
      return;
    }

    if (shouldSearchEmail(prompt)) {
      setStatus("Searching Gmail...");
      const response = await send("search-emails", { prompt });
      setStatus("");
      const resultHtml = renderEmailSearchResults(response.emails, response.query);
      pendingTurn = null;
      await rememberTurn(prompt, summarizeEmailSearch(response.emails, response.query), resultHtml);
      return;
    }

    if (shouldComposeEmail(prompt)) {
      setStatus("Writing a Gmail draft...");
      const response = await send("compose-email-draft", { prompt, history: historyPayload() });
      setStatus("");
      const resultHtml = `
        <div class="action-card">
          <span class="action-label">Draft ready</span>
          <h2>${escapeHtml(response.subject)}</h2>
          <p>To: ${escapeHtml(response.to)}</p>
          <a class="action-link" href="${escapeHtml(response.url)}" target="_blank" rel="noreferrer">Review in Gmail</a>
        </div>
      `;
      pendingTurn = null;
      await rememberTurn(prompt, `Draft saved to ${response.to}. Subject: ${response.subject}`, resultHtml);
      return;
    }

    setStatus("Loading unread emails...");
    await loadUnreadEmails();
    setStatus("Pick an email and I will draft a reply.");
  } catch (error) {
    pendingTurn = {
      user: prompt,
      assistant: error.message,
      assistantHtml: `<p>${escapeHtml(error.message)}</p>`
    };
    renderConversationHistory();
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

function renderEmailSearchResults(emails = [], query = "") {
  if (!emails.length) {
    return `
      <div class="action-card">
        <span class="action-label">Gmail search</span>
        <h2>No matching emails</h2>
        <p>Query: ${escapeHtml(query || "email search")}</p>
      </div>
    `;
  }

  return `
    <div class="action-card email-results-card">
      <span class="action-label">Gmail search</span>
      <h2>${emails.length} matching email${emails.length === 1 ? "" : "s"}</h2>
      <p>Query: ${escapeHtml(query)}</p>
      <div class="compact-email-results">
        ${emails.map((email) => `
          <a class="compact-email-result" href="${escapeHtml(email.url)}" target="_blank" rel="noreferrer">
            <strong>${escapeHtml(email.subject || "(No subject)")}</strong>
            <span>${escapeHtml(email.from || "Unknown sender")}</span>
            <small>${escapeHtml(email.snippet || "")}</small>
          </a>
        `).join("")}
      </div>
    </div>
  `;
}

function summarizeEmailSearch(emails = [], query = "") {
  if (!emails.length) return `No matching emails for: ${query}`;
  return `Found ${emails.length} matching email${emails.length === 1 ? "" : "s"} for: ${query}`;
}

async function loadUnreadEmails() {
  const response = await send("list-unread-emails");
  unreadEmails = response.emails || [];
  renderEmails();
  emailPicker.classList.remove("hidden");
}

function renderEmails() {
  if (!unreadEmails.length) {
    emailList.innerHTML = `<p class="email-snippet">No unread emails found.</p>`;
    return;
  }

  emailList.innerHTML = unreadEmails
    .map((email, index) => `
      <button class="email-item" type="button" data-index="${index}">
        <p class="email-meta">${escapeHtml(email.from || "Unknown sender")} · ${escapeHtml(email.date || "")}</p>
        <h3>${escapeHtml(email.subject || "(No subject)")}</h3>
        <p class="email-snippet">${escapeHtml(email.snippet || "")}</p>
      </button>
    `)
    .join("");
}

emailList.addEventListener("click", async (event) => {
  const button = event.target.closest(".email-item");
  if (!button) return;

  const email = unreadEmails[Number(button.dataset.index)];
  if (!email) return;

  setBusy(true);
  setStatus("Generating a reply draft in Gmail...");
  setResult("");

  try {
    const response = await send("draft-email-reply", {
      messageId: email.id,
      userInstruction: input.value.trim()
    });
    setStatus("");
    setResult(`
      <h2>Draft saved</h2>
      <p>A reply draft is waiting in Gmail.</p>
      <p><a href="${escapeHtml(response.url)}" target="_blank" rel="noreferrer">Review Gmail draft</a></p>
    `);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const prompt = input.value.trim();
  if (!prompt) {
    setStatus("Type what you want the assistant to do.", true);
    return;
  }
  input.value = "";
  await runIntent(prompt);
});

modeTabs.forEach((tab) => {
  tab.addEventListener("click", () => activateMode(tab.dataset.mode));
});

suggestionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    input.value = button.dataset.prompt;
    input.focus();
  });
});

clearHistoryButton.addEventListener("click", async () => {
  conversationHistory = [];
  pendingTurn = null;
  await saveConversationHistory();
});

historyList.addEventListener("click", (event) => {
  const item = event.target.closest(".history-item");
  if (!item) return;
  input.value = item.dataset.prompt || "";
  input.focus();
});

refreshEmailsButton.addEventListener("click", async () => {
  try {
    setStatus("Refreshing unread emails...");
    await loadUnreadEmails();
    setStatus("");
  } catch (error) {
    setStatus(error.message, true);
  }
});

settingsButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

activateMode(selectedMode);
loadConversationHistory();
