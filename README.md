# Chrome Agent Assistant

Chrome Agent Assistant is a Chrome extension prototype that turns the browser's new tab page into an AI-powered intent layer.

Instead of starting from a blank tab or a standard search box, users can type what they want to accomplish in natural language. The assistant can answer questions, search Google, work with Gmail, and create Google Docs on the user's behalf.

## Product Concept

The extension is designed around a simple idea: the browser new tab page should not only help users search for information, but also help them take action.

Users can open a new tab and type requests such as:

- "Summarize my unread email."
- "Search my email for a lululemon coupon."
- "Research OpenAI's latest technology and create a Google Doc named openai_tech."
- "Draft an email to hmy@bu.edu asking about RA opportunities."
- "Search Google for the latest AI agent products."

The assistant interprets the user's intent and routes the request to the right workflow.

## Core Capabilities

### 1. Agent Mode

Agent mode is the default experience. It detects the user's intent and routes the task automatically.

Supported workflows include:

- Direct question answering
- Research report generation
- Google Doc creation
- Gmail search
- Unread email summarization
- New Gmail draft creation
- Gmail reply draft creation

### 2. Ask Mode

Ask mode is for direct AI answers. It uses the user's recent conversation context and returns the response inside the new tab page.

### 3. Google Mode

Google mode behaves like a standard Google search bar. It sends the query directly to Google Search and does not call OpenAI or store the query in the assistant conversation history.

## Gmail Workflows

The extension can work with Gmail in several ways:

- Search Gmail using natural language requests
- Summarize recent unread emails
- Display unread emails for review
- Generate reply drafts for selected unread emails
- Create new email drafts for a specified recipient

The assistant saves email outputs as Gmail drafts. It does not send emails automatically. Users always review and send drafts manually in Gmail.

## Google Docs Workflow

For research tasks, the assistant can generate a structured report and create a new Google Doc.

The workflow is:

1. The user asks for a research report.
2. OpenAI generates the report content.
3. The extension creates a Google Doc.
4. The report is written into the document.
5. The user receives a direct link to open the Google Doc.

The extension can also detect document names from prompts such as:

- "name it openai_tech"
- "save it as market_report"
- "create a doc called ai_research"

## Conversation Memory

The extension stores the most recent 10 conversation turns locally using Chrome storage.

This allows the assistant to understand follow-up requests such as:

- "Make it shorter."
- "Use the same topic and create a report."
- "Now draft an email about this."

Users can clear the conversation memory at any time with the **Clear chat** button.

## User Interface

The interface is designed to feel like a lightweight OpenAI-style command bar for the browser:

- Minimal new tab layout
- OpenAI-inspired neutral color palette
- Three simple modes: Agent, Ask, and Google
- Scrollable chat window
- Action cards for completed tasks
- Clear settings entry point for API and Google connection setup

## Technical Overview

This is a Manifest V3 Chrome extension.

Main files:

- `manifest.json` — Chrome extension configuration, permissions, OAuth scopes, and new tab override
- `newtab.html` — New tab interface
- `newtab.js` — Frontend intent handling, UI state, conversation memory, and Chrome runtime messaging
- `service_worker.js` — Background logic for OpenAI, Gmail, Google Docs, and Google OAuth
- `settings.html` — Settings page
- `settings.js` — API key storage and Google connection flow
- `styles.css` — UI styling

## APIs Used

### OpenAI

The extension uses the OpenAI Responses API for:

- Natural language understanding
- Question answering
- Report generation
- Email draft generation
- Unread email summarization

For answer and research workflows, the extension can use OpenAI's hosted web search tool when supported by the selected model.

### Google APIs

The extension uses Google OAuth through the Chrome Identity API.

Google services used:

- Gmail API
- Google Docs API
- Google Drive API

Requested OAuth scopes:

- `https://www.googleapis.com/auth/gmail.readonly`
- `https://www.googleapis.com/auth/gmail.compose`
- `https://www.googleapis.com/auth/documents`
- `https://www.googleapis.com/auth/drive.file`
- `https://www.googleapis.com/auth/drive`

## Setup Instructions

### 1. Load the Extension

1. Open Chrome.
2. Go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select this extension folder.

### 2. Configure Google OAuth

1. Open Google Cloud Console.
2. Create or select a Google Cloud project.
3. Enable the following APIs:
   - Gmail API
   - Google Docs API
   - Google Drive API
4. Configure the OAuth consent screen.
5. Add the test user account if the app is in testing mode.
6. Create an OAuth client with application type **Chrome Extension**.
7. Copy the extension ID from `chrome://extensions`.
8. Add that extension ID to the OAuth client.
9. Copy the generated OAuth client ID.
10. Put the client ID in `manifest.json` under `oauth2.client_id`.
11. Reload the extension in `chrome://extensions`.

### 3. Configure OpenAI

1. Open the extension's Settings page.
2. Enter an OpenAI API key.
3. Confirm or update the model name.
4. Click **Save**.

### 4. Connect Google

1. Open Settings.
2. Click **Connect Google**.
3. Approve the requested Gmail, Docs, and Drive permissions.

## Example Demo Flow

1. Open a new tab.
2. Use Agent mode.
3. Try: "Summarize my unread email."
4. Try: "Search my email for a lululemon coupon."
5. Try: "Research OpenAI's latest technology and create a Google Doc named openai_tech."
6. Try: "Draft an email to hmy@bu.edu asking about RA opportunities."
7. Switch to Google mode and search a normal web query.

## Privacy and Safety Notes

- The user's OpenAI API key is stored in Chrome extension storage.
- Conversation memory is stored locally in Chrome storage.
- Emails are not sent automatically.
- The extension creates Gmail drafts only.
- The user must review and send emails manually.
- Google access is controlled through OAuth and can be revoked from the user's Google Account settings.

## Current Prototype Limitations

- This is a working prototype, not a production-ready extension.
- The UI and routing logic are optimized for demonstration and iteration.
- Gmail search currently returns message-level summaries based on Gmail metadata and snippets.
- Google Docs output is plain text rather than fully formatted rich document content.
- OAuth setup currently requires a Google Cloud project and a Chrome Extension OAuth client.

## Vision

The long-term vision is to make the browser new tab page an intelligent action surface.

Instead of switching between search, email, documents, and AI tools, users can express an intent once and let the assistant route the work to the right service.
