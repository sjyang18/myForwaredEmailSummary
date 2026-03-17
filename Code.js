// --- 1. CONFIGURATION ---
// Store secrets via: Project Settings > Script Properties
// Required properties: GEMINI_API_KEY, RECIPIENT_EMAIL, SOURCE_ACCOUNTS
const PROPS = PropertiesService.getScriptProperties();
const GEMINI_API_KEY = PROPS.getProperty("GEMINI_API_KEY");
const RECIPIENT_EMAIL = PROPS.getProperty("RECIPIENT_EMAIL");
const SOURCE_ACCOUNTS = PROPS.getProperty("SOURCE_ACCOUNTS");

// --- 2. MAIN WORKFLOW ---
function summarizeDailyEmails() {
  if (!GEMINI_API_KEY) {
    console.error("GEMINI_API_KEY not set in Script Properties. Go to Project Settings > Script Properties to add it.");
    return;
  }

  try {
    const now = new Date();
    const yesterday = new Date(now.getTime() - (24 * 60 * 60 * 1000));
    
    // Format date for Gmail search (YYYY/MM/DD)
    const dateString = yesterday.getFullYear() + "/" + (yesterday.getMonth() + 1) + "/" + yesterday.getDate();
    
    // Search query: includes both accounts and looks 'in:anywhere' to find things trapped in Spam
    const searchQuery = `from:${SOURCE_ACCOUNTS} after:${dateString} in:anywhere`;
    console.log("Searching with query: " + searchQuery);
    
    const threads = GmailApp.search(searchQuery);
    let emailContent = "";

    if (threads.length === 0) {
      console.log("No emails found from the source accounts in the last 24 hours.");
    } else {
      // Loop through found threads and extract content
      threads.forEach(thread => {
        const messages = thread.getMessages();
        const lastMessage = messages[messages.length - 1]; 
        
        const subject = lastMessage.getSubject();
        // Grab first 2000 characters for context
        const body = lastMessage.getPlainBody().substring(0, 2000); 
        
        emailContent += `--- ARTICLE START ---\nSubject: ${subject}\nContent: ${body}\n--- ARTICLE END ---\n\n`;
      });

      // Call the AI Agent
      const htmlSummary = callGemini(emailContent);

      // Send the beautifully formatted HTML email
      MailApp.sendEmail({
        to: RECIPIENT_EMAIL,
        subject: `Daily Briefing: Barron's & WSJ (${now.toLocaleDateString()})`,
        htmlBody: `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; line-height: 1.6; color: #2c3e50; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;">
            <h1 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px;">Daily Financial Digest</h1>
            <p style="color: #7f8c8d;">Summarized news forwarded from Hotmail and Yahoo.</p>
            <div style="background-color: #fdfdfd; padding: 15px; border-radius: 5px;">
              ${htmlSummary}
            </div>
            <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="font-size: 11px; color: #bdc3c7; text-align: center;">
              Powered by Gemini 3 Flash Preview Agent • Generated at ${now.toLocaleTimeString()}
            </p>
          </div>
        `
      });
      console.log("Summary email sent to " + RECIPIENT_EMAIL);
    }

    // Run cleanup after summarization
    cleanupOldEmails();
  } catch (err) {
    console.error("summarizeDailyEmails failed: " + err.message);
    // Send a failure notice so you know the trigger broke
    MailApp.sendEmail({
      to: RECIPIENT_EMAIL,
      subject: "Daily Briefing FAILED",
      body: "The daily email summarizer encountered an error:\n\n" + err.message + "\n\n" + err.stack
    });
  }
}

/**
 * Cleanup function to delete emails from source accounts older than 30 days.
 * Processes in batches of 100 (GmailApp limit).
 */
function cleanupOldEmails() {
  const expirationDate = new Date();
  expirationDate.setDate(expirationDate.getDate() - 30);
  const dateString = expirationDate.getFullYear() + "/" + (expirationDate.getMonth() + 1) + "/" + expirationDate.getDate();
  
  // Search for emails from source accounts older than 30 days
  const oldQuery = `from:${SOURCE_ACCOUNTS} before:${dateString}`;
  const oldThreads = GmailApp.search(oldQuery);
  
  if (oldThreads.length > 0) {
    console.log(`Cleaning up ${oldThreads.length} old threads.`);
    // moveThreadsToTrash accepts max 100 threads at a time
    for (let i = 0; i < oldThreads.length; i += 100) {
      GmailApp.moveThreadsToTrash(oldThreads.slice(i, i + 100));
    }
  } else {
    console.log("No old emails found for cleanup.");
  }
}

// --- 3. AI AGENT LOGIC ---
function callGemini(text) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_API_KEY}`;
  
  const payload = {
    "systemInstruction": {
      "parts": [{
        "text": "You are a professional financial news analyst. Analyze the provided emails from Barron's and WSJ. " +
                "Create a structured summary in RAW HTML. Use <h3> for topic headers, <ul> and <li> for bullet points, " +
                "and <strong> to highlight stock tickers or company names. Do NOT use markdown code blocks like ```html. " +
                "Do NOT include <script> tags or event handler attributes. " +
                "Focus on market trends, earnings, and stock recommendations."
      }]
    },
    "contents": [{
      "parts": [{
        "text": "Email Content:\n" + text
      }]
    }]
  };

  const options = {
    "method": "post",
    "contentType": "application/json",
    "payload": JSON.stringify(payload),
    "muteHttpExceptions": true 
  };

  const response = UrlFetchApp.fetch(url, options);
  const responseCode = response.getResponseCode();
  const responseText = response.getContentText();

  if (responseCode !== 200) {
    console.error("Gemini API Error " + responseCode + ": " + responseText);
    return "<p style='color:red;'>Error generating AI summary. Please check your API key and logs.</p>";
  }

  try {
    const json = JSON.parse(responseText);
    const summary = json.candidates
      && json.candidates[0]
      && json.candidates[0].content
      && json.candidates[0].content.parts
      && json.candidates[0].content.parts[0]
      && json.candidates[0].content.parts[0].text;

    if (!summary) {
      console.error("Unexpected Gemini response structure: " + responseText.substring(0, 500));
      return "<p style='color:red;'>AI returned an unexpected response format.</p>";
    }

    // Strip <script> tags and on* event attributes from AI output
    return summary
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/\bon\w+\s*=\s*["'][^"']*["']/gi, "");
  } catch (parseErr) {
    console.error("Failed to parse Gemini response: " + parseErr.message);
    return "<p style='color:red;'>Error parsing AI response.</p>";
  }
}