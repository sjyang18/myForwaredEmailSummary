# Forwarded Email Summary

A Google Apps Script that summarizes daily forwarded emails from Barron's and WSJ using the Gemini API, then sends a formatted HTML digest to your inbox. Old forwarded emails are automatically cleaned up after 30 days.

## Setup

### Prerequisites
- [clasp](https://github.com/google/clasp) installed (`npm install -g @google/clasp`)
- A Google account with Gmail and Apps Script access
- A Gemini API key from [AI Studio](https://aistudio.google.com/)

### 1. Clone & push to Apps Script
```bash
clasp clone <your-script-id>
# or, if starting fresh:
clasp create --type standalone
clasp push
```

### 2. Configure Script Properties
In the Apps Script editor, go to **Project Settings** (gear icon) > **Script Properties** and add:

| Property | Value |
|---|---|
| `GEMINI_API_KEY` | Your Gemini API key |
| `RECIPIENT_EMAIL` | Email address to receive the daily digest |
| `SOURCE_ACCOUNTS` | Gmail search filter, e.g. `(user@hotmail.com OR user@yahoo.com)` |

### 3. Set up a daily trigger
In Apps Script, go to **Triggers** (clock icon) and create a time-driven trigger for `summarizeDailyEmails` to run daily (e.g. every morning).

## How it works
1. Searches Gmail for emails from your source accounts in the last 24 hours.
2. Extracts the subject and body of each email.
3. Sends the content to the Gemini API for a structured financial summary.
4. Emails the HTML summary to your configured recipient.
5. Cleans up forwarded emails older than 30 days.
