const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const DOCS_API = "https://docs.googleapis.com/v1/documents";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((response) => sendResponse({ ok: true, ...response }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function handleMessage(message) {
  if (message.type === "google-auth") {
    await refreshGoogleAuth();
    return {};
  }

  if (message.type === "answer-question") {
    return { answer: await answerQuestion(message.prompt, message.history || []) };
  }

  if (message.type === "create-report") {
    return createReport(message.prompt, message.history || []);
  }

  if (message.type === "list-unread-emails") {
    return { emails: await listUnreadEmails() };
  }

  if (message.type === "summarize-unread-emails") {
    return { summary: await summarizeUnreadEmails(message.prompt, message.history || []) };
  }

  if (message.type === "search-emails") {
    return searchEmails(message.prompt);
  }

  if (message.type === "draft-email-reply") {
    return draftEmailReply(message.messageId, message.userInstruction);
  }

  if (message.type === "compose-email-draft") {
    return composeEmailDraft(message.prompt, message.history || []);
  }

  throw new Error("Unknown assistant request.");
}

async function getSettings() {
  const { openaiApiKey, openaiModel = "gpt-4.1-mini" } = await chrome.storage.sync.get([
    "openaiApiKey",
    "openaiModel"
  ]);

  if (!openaiApiKey) {
    throw new Error("Add your OpenAI API key in settings first.");
  }

  return { openaiApiKey, openaiModel };
}

async function callOpenAI(input, instructions, { useWebSearch = false } = {}) {
  const { openaiApiKey, openaiModel } = await getSettings();
  const body = {
    model: openaiModel,
    instructions,
    input
  };

  if (useWebSearch) {
    body.tools = [{ type: "web_search" }];
    body.tool_choice = "auto";
  }

  const response = await fetch(OPENAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${openaiApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || "OpenAI request failed.");
  }

  return extractResponseText(data);
}

function withHistory(prompt, history = []) {
  if (!history.length) return prompt;
  const context = history
    .slice(-10)
    .map((turn, index) => `Turn ${index + 1}\nUser: ${turn.user}\nAssistant: ${turn.assistant}`)
    .join("\n\n");
  return `Recent conversation context:\n${context}\n\nCurrent user request:\n${prompt}`;
}

function extractResponseText(data) {
  if (data.output_text) return data.output_text;

  const chunks = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) chunks.push(content.text);
    }
  }
  return chunks.join("\n").trim();
}

async function refreshGoogleAuth() {
  try {
    const currentToken = await getGoogleToken(false);
    await chrome.identity.removeCachedAuthToken({ token: currentToken });
  } catch (_error) {
    // No cached token yet.
  }
  return getGoogleToken(true);
}

async function getGoogleToken(interactive = false) {
  try {
    const token = await chrome.identity.getAuthToken({ interactive });
    if (typeof token === "string") return token;
    if (token?.token) return token.token;
    throw new Error("Google authorization was not completed.");
  } catch (error) {
    if (error.message?.includes("bad client id")) {
      throw new Error("Bad Google OAuth client ID. Create a Chrome Extension OAuth client for this extension ID, put it in manifest.json, then reload the extension.");
    }
    throw error;
  }
}

async function googleFetch(url, options = {}, retry = true) {
  const token = await getGoogleToken(true);
  const response = await fetch(url, {
    ...options,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && retry) {
      await chrome.identity.removeCachedAuthToken({ token });
      return googleFetch(url, options, false);
    }
    if (response.status === 403) {
      throw new Error((data.error?.message || "Google permission denied.") + " Reopen Settings, click Connect Google again, approve Docs/Drive access, then retry. Also make sure Google Docs API and Google Drive API are enabled in Google Cloud.");
    }
    throw new Error(data.error?.message || "Google API request failed.");
  }
  return data;
}

async function answerQuestion(prompt, history = []) {
  return callOpenAI(
    withHistory(prompt, history),
    "Answer the user's question directly and use clear structure. Use web search when current or source-grounded information would improve the answer.",
    { useWebSearch: true }
  );
}

async function createReport(prompt, history = []) {
  const report = await callOpenAI(
    withHistory(prompt, history),
    "Write a full structured research report. Use web search for current or source-grounded facts. Include a concise title, executive summary, useful sections, and a short next-steps section. Return clean plain Markdown for a Google Doc. Do not include a table of contents with anchor links. Do not include Markdown links to headings.",
    { useWebSearch: true }
  );
  const title = titleFromPrompt(prompt) || titleFromMarkdown(report) || "Assistant Research Report";
  const doc = await googleFetch(DOCS_API, {
    method: "POST",
    body: JSON.stringify({ title })
  });

  await googleFetch(`${DOCS_API}/${doc.documentId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          insertText: {
            location: { index: 1 },
            text: markdownToPlainText(report)
          }
        }
      ]
    })
  });

  return {
    title,
    url: `https://docs.google.com/document/d/${doc.documentId}/edit`
  };
}

function titleFromPrompt(prompt) {
  const quotedName = prompt.match(/(?:name|title|called|save(?: it)? as)\s*(?:as|it)?\s*["']([^"']{1,120})["']/i);
  if (quotedName) return quotedName[1].trim();


  const plainName = prompt.match(/(?:name|title|called|save(?: it)? as)\s*(?:as|it)?\s+([A-Za-z0-9_ -]{1,120})/i);
  return plainName?.[1]?.trim();
}

function titleFromMarkdown(markdown) {
  const heading = markdown.match(/^#\s+(.+)$/m);
  if (heading) return heading[1].trim().slice(0, 120);
  const firstLine = markdown.split("\n").find((line) => line.trim());
  return firstLine?.replace(/^#+\s*/, "").trim().slice(0, 120);
}

function markdownToPlainText(markdown) {
  return markdown
    .replace(/\[([^\]]+)\]\(#[^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-*]\s+/gm, "- ")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/%([0-9A-F]{2})/gi, (_match, hex) => {
      try {
        return String.fromCharCode(parseInt(hex, 16));
      } catch (_error) {
        return "";
      }
    })
    .trim() + "\n";
}

async function summarizeUnreadEmails(prompt, history = []) {
  const emails = await listUnreadEmails();
  if (!emails.length) {
    return "You have no unread emails right now.";
  }

  const emailText = emails.map((email, index) => [
    `Email ${index + 1}`,
    `From: ${email.from || "Unknown sender"}`,
    `Subject: ${email.subject || "(No subject)"}`,
    `Date: ${email.date || ""}`,
    `Snippet: ${email.snippet || ""}`
  ].join("\n")).join("\n\n");

  return callOpenAI(
    withHistory(`${prompt}\n\nUnread emails:\n${emailText}`, history),
    "Summarize the user's unread emails clearly and concisely. Group similar promotional emails. Highlight anything that looks important or time-sensitive. Do not ask the user to pick an email unless they explicitly want to reply."
  );
}

async function searchEmails(prompt) {
  const query = gmailQueryFromPrompt(prompt);
  const list = await googleFetch(`${GMAIL_API}/messages?q=${encodeURIComponent(query)}&maxResults=8`);
  const messages = list.messages || [];
  const emails = await Promise.all(messages.map((message) => getEmailSummary(message.id)));
  return { query, emails: emails.filter(Boolean).map((email) => ({
    ...email,
    url: `https://mail.google.com/mail/u/0/#inbox/${email.id}`
  })) };
}

function gmailQueryFromPrompt(prompt) {
  const normalized = prompt
    .replace(/help me to/gi, " ")
    .replace(/search my email/gi, " ")
    .replace(/search email/gi, " ")
    .replace(/search gmail/gi, " ")
    .replace(/look for/gi, " ")
    .replace(/find/gi, " ")
    .replace(/to see whether there is/gi, " ")
    .replace(/whether there is/gi, " ")
    .replace(/is there/gi, " ")
    .replace(/search|find|look for|email|gmail|inbox/gi, " ")
    .replace(/[,?.!，。？]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized || prompt;
}

async function listUnreadEmails() {
  const list = await googleFetch(`${GMAIL_API}/messages?q=is:unread&maxResults=10`);
  const messages = list.messages || [];
  const emails = await Promise.all(messages.map((message) => getEmailSummary(message.id)));
  return emails.filter(Boolean);
}

async function getEmailSummary(id) {
  const message = await googleFetch(`${GMAIL_API}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
  const headers = Object.fromEntries((message.payload?.headers || []).map((header) => [header.name.toLowerCase(), header.value]));
  return {
    id,
    threadId: message.threadId,
    from: headers.from,
    subject: headers.subject,
    date: headers.date,
    snippet: message.snippet
  };
}

async function composeEmailDraft(prompt, history = []) {
  const to = extractEmailAddress(prompt);
  if (!to) {
    throw new Error("I need the recipient email address to create a Gmail draft.");
  }

  const generated = await callOpenAI(
    withHistory(prompt, history),
    "Write an email draft from the user's point of view. Return JSON only with keys subject and body. Do not send the email."
  );
  const email = parseGeneratedEmail(generated);
  const raw = makeRawEmail({
    to,
    subject: email.subject || "Quick question",
    body: email.body || generated
  });

  const draft = await googleFetch(`${GMAIL_API}/drafts`, {
    method: "POST",
    body: JSON.stringify({ message: { raw } })
  });

  return {
    id: draft.id,
    to,
    subject: email.subject || "Quick question",
    url: "https://mail.google.com/mail/u/0/#drafts"
  };
}

function extractEmailAddress(text) {
  return text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
}

function parseGeneratedEmail(text) {
  try {
    const json = JSON.parse(text.replace(/^\`\`\`json\s*/i, "").replace(/\`\`\`$/i, "").trim());
    return {
      subject: String(json.subject || "").trim(),
      body: String(json.body || "").trim()
    };
  } catch (_error) {
    const subject = text.match(/^Subject:\s*(.+)$/im)?.[1]?.trim();
    const body = text.replace(/^Subject:\s*.+$/im, "").trim();
    return { subject, body };
  }
}

async function draftEmailReply(messageId, userInstruction = "") {
  const original = await googleFetch(`${GMAIL_API}/messages/${messageId}?format=full`);
  const headers = Object.fromEntries((original.payload?.headers || []).map((header) => [header.name.toLowerCase(), header.value]));
  const originalBody = extractMessageBody(original.payload);
  const replyText = await callOpenAI(
    [
      `User instruction: ${userInstruction || "Draft a helpful, concise reply."}`,
      `From: ${headers.from || ""}`,
      `Subject: ${headers.subject || ""}`,
      `Email body:\n${originalBody}`
    ].join("\n\n"),
    "Draft a polished email reply from the user's point of view. Return only the reply body, with no subject line."
  );

  const to = parseEmailAddress(headers.from || "");
  const subject = headers.subject?.toLowerCase().startsWith("re:") ? headers.subject : `Re: ${headers.subject || ""}`;
  const raw = makeRawEmail({
    to,
    subject,
    body: replyText,
    inReplyTo: headers["message-id"],
    references: headers.references || headers["message-id"]
  });

  const draft = await googleFetch(`${GMAIL_API}/drafts`, {
    method: "POST",
    body: JSON.stringify({
      message: {
        raw,
        threadId: original.threadId
      }
    })
  });

  return {
    id: draft.id,
    url: "https://mail.google.com/mail/u/0/#drafts"
  };
}

function extractMessageBody(payload) {
  if (!payload) return "";
  if (payload.body?.data) return decodeBase64Url(payload.body.data);
  for (const part of payload.parts || []) {
    if (part.mimeType === "text/plain" && part.body?.data) {
      return decodeBase64Url(part.body.data);
    }
  }
  for (const part of payload.parts || []) {
    const nested = extractMessageBody(part);
    if (nested) return nested;
  }
  return "";
}

function decodeBase64Url(value) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  return decodeURIComponent(
    escape(atob(normalized))
  );
}

function parseEmailAddress(value) {
  const match = value.match(/<([^>]+)>/);
  return match ? match[1] : value;
}

function encodeMailHeader(value = "") {
  if (/^[\x00-\x7F]*$/.test(value)) return value;
  return `=?UTF-8?B?${btoa(unescape(encodeURIComponent(value)))}?=`;
}

function makeRawEmail({ to, subject, body, inReplyTo, references }) {
  const headers = [
    `To: ${to}`,
    `Subject: ${encodeMailHeader(subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`] : []),
    ...(references ? [`References: ${references}`] : [])
  ];
  const source = `${headers.join("\r\n")}\r\n\r\n${body}`;
  return btoa(unescape(encodeURIComponent(source)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
