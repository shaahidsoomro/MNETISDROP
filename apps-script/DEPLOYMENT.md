# MentisDrop | by MENTISERA — Deployment Checklist

Complete zero-cost deployment guide on the 100% Google Stack (Google Sheets + Gmail + Google Apps Script), with optional Firebase Hosting binding for `mentisdrop.mentisera.pk`.

---

## Step 1: Google Sheet Setup (`Sheet1`)

1. Sign in to Google Drive with `sh.hussain@gmail.com`.
2. Create a new Google Spreadsheet named **MentisDrop Database**.
3. Confirm the first tab is named **`Sheet1`** (case-sensitive).
4. Paste the following exact headers into **Row 1** (`A1:J1`):
   - `A1`: `Name`
   - `B1`: `Alias`
   - `C1`: `LabelName`
   - `D1`: `BatchId`
   - `E1`: `Status`
   - `F1`: `CreatedAt`
   - `G1`: `ExpiresAt`
   - `H1`: `EmailCount`
   - `I1`: `TrashedCount`
   - `J1`: `Notes`
5. Freeze Row 1 (`View -> Freeze -> 1 row`). (Running `setupSheet()` in Apps Script also verifies and creates these headers automatically.)

---

## Step 2: Google Apps Script Project Setup

1. Inside the **MentisDrop Database** Google Sheet, open **`Extensions -> Apps Script`**.
2. Rename the Apps Script project to **MentisDrop Backend**.
3. Replace the default contents of **`Code.gs`** with the complete `Code.gs` file.
4. Click the **`+`** icon next to **Files** -> choose **HTML** -> name it **`Index`** (Apps Script saves it as `Index.html`).
5. Paste the complete `Index.html` file into `Index.html` and save (`Ctrl+S` / `Cmd+S`).
6. In the top toolbar of the Apps Script editor, select **`setupSheet`** from the function dropdown and click **Run**.
7. Grant the requested Google permissions (`Google Sheets` and `Gmail`) when prompted.

---

## Step 3: Deploy as Apps Script Web App

1. Click **Deploy -> New deployment** -> **Web app**.
2. Set **Execute as:** `Me (sh.hussain@gmail.com)`.
3. Set **Who has access:** `Only myself` (for private use) or `Anyone` (if connecting an external frontend on `mentisdrop.mentisera.pk` with the Operator Passcode Gate enabled).
4. Click **Deploy** and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

---

## Step 4: Time-Driven Trigger Setup (Every 5 Minutes)

1. Open **Triggers** (clock icon) in Apps Script -> **`+ Add Trigger`**.
2. Select **`routeToNamedInboxes`**, Event source: **`Time-driven`**, Type: **`Minutes timer`**, Interval: **`Every 5 minutes`** -> Save.
3. *(Shortcut: Run `installTriggers()` once from the editor to register both the 5-minute router and the daily 3:00 AM `cleanupExpiredRecords` trigger.)*

---

## Step 5: Scaling Pool, Archive Tab, Webhook Alerts, Send-Mail-As, & Operator Gate

1. **Multi-Gmail Account Pool:** Add extra `@gmail.com` accounts inside the **Base Accounts Pool** dialog to expand beyond 256 dot combinations. Configure Gmail auto-forwarding on secondary accounts so all incoming mail reaches `sh.hussain@gmail.com` for single-scan routing.
2. **Archive Sheet Tab & Cumulative Audit Metrics:** `cleanupExpiredRecords()` automatically creates an **`Archive`** sheet tab (`Sheet1` columns plus `ArchivedAt`) and moves expired rows older than 7 days there instead of deleting historical counts, preserving cumulative received/blocked metrics while freeing dot combinations.
3. **Telegram & Slack Webhook Delivery Logs & Retry:** Open **Webhook Alerts** in the dashboard to configure a Slack Incoming Webhook URL or Telegram Bot Token + Chat ID. `routeToNamedInboxes()` logs every delivery (`sent` / `failed`, HTTP status, error) in Script Properties (`MENTISDROP_WEBHOOK_LOGS`) and supports one-click **Retry Failed** from the dashboard.
4. **Per-Batch TTL Presets, Unread Badges, Mail Merge, & Attachment Downloads:** Choose `1h`, `24h`, `72h`, or `7d` batch lifetimes, view unread indicators per alias/batch (auto-marked read when opened), download attachments directly inside the Email Reader, and format recipient notifications with the Mail-Merge Generator.
5. **Reply-From-Alias:** To send replies directly *from* a dot alias rather than `Reply-To`, add the alias in Gmail (`Settings -> Accounts and Import -> Send mail as`).
6. **Operator Login Gate (`mentisdrop.mentisera.pk`):** In Apps Script **Project Settings -> Script Properties**, set:
   - `MENTISDROP_OPERATOR_PASSCODE` (required passcode for operator login sessions)
   - `MENTISDROP_API_KEY` (optional shared API key)
   - `MENTISDROP_ALLOWED_EMAILS` (optional comma-separated Google emails)

