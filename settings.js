const apiKeyInput = document.querySelector("#apiKeyInput");
const modelInput = document.querySelector("#modelInput");
const form = document.querySelector("#settingsForm");
const connectGoogleButton = document.querySelector("#connectGoogleButton");
const backToChatButton = document.querySelector("#backToChatButton");
const statusPanel = document.querySelector("#settingsStatus");

function setStatus(message, isError = false) {
  statusPanel.textContent = message;
  statusPanel.classList.toggle("hidden", !message);
  statusPanel.classList.toggle("error", isError);
}

async function loadSettings() {
  const { openaiApiKey = "", openaiModel = "gpt-4.1-mini" } = await chrome.storage.sync.get([
    "openaiApiKey",
    "openaiModel"
  ]);
  apiKeyInput.value = openaiApiKey;
  modelInput.value = openaiModel;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await chrome.storage.sync.set({
    openaiApiKey: apiKeyInput.value.trim(),
    openaiModel: modelInput.value.trim() || "gpt-4.1-mini"
  });
  setStatus("Saved. New tabs will use this key and model.");
});

connectGoogleButton.addEventListener("click", async () => {
  setStatus("Opening Google authorization...");
  const response = await chrome.runtime.sendMessage({ type: "google-auth" });
  if (response?.ok) {
    setStatus("Google is connected.");
  } else {
    setStatus(response?.error || "Google connection failed.", true);
  }
});

backToChatButton.addEventListener("click", () => {
  window.location.href = chrome.runtime.getURL("newtab.html");
});

loadSettings();
