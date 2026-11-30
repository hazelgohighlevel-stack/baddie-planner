# Baddie Planner setup

Live address: https://planner.yourghlbaddie.com (Vercel project `baddie-planner`, team Hazel GHL)

Already done: Vercel project, the planner.yourghlbaddie.com domain, session and cron secrets, time zone (New York).

Two things only you can do, about 15 minutes total.

## 1. Connect a database (2 minutes)

1. Open https://vercel.com/hazel-ghl/baddie-planner/stores
2. Click **Connect Database**, pick **Supabase** (you already have it installed, free plan), create a new database named `baddie-planner`, region close to you.
3. Make sure it is connected to **Production** and **Preview**. Vercel adds the `POSTGRES_URL` setting for you. The planner creates its own table the first time it runs.

## 2. Create your Google login keys (10 minutes)

Do this signed in to Google as the account whose Gmail and Drive the planner should use.

1. Go to https://console.cloud.google.com/projectcreate, name it `Baddie Planner`, click **Create**, and make sure it is selected at the top.
2. Turn on the two APIs (click **Enable** on each):
   - https://console.cloud.google.com/apis/library/gmail.googleapis.com
   - https://console.cloud.google.com/apis/library/drive.googleapis.com
3. Go to https://console.cloud.google.com/auth/branding and fill in:
   - App name: `Baddie Planner`, support email: your email
   - Audience: **External** (or **Internal** if this is a Google Workspace account on your own domain, which is even better)
   - Developer contact: your email
4. Under **Audience**, click **Publish app** so the status says **In production**. Skip verification. This matters: in "Testing" mode Google logs you out every 7 days. When you sign in you'll see a "Google hasn't verified this app" screen; click **Advanced** then **Go to Baddie Planner**. That's expected for a private app only you use.
5. Under **Data access**, click **Add or remove scopes** and add: `gmail.readonly`, `gmail.send`, `drive.file`, plus `openid` and `email`.
6. Go to https://console.cloud.google.com/auth/clients, click **Create client**:
   - Application type: **Web application**, name `Baddie Planner`
   - Authorized redirect URI: `https://planner.yourghlbaddie.com/api/auth/callback`
   - Click **Create**, then copy the **Client ID** and **Client secret**.
7. In Vercel, open https://vercel.com/hazel-ghl/baddie-planner/settings/environment-variables and add (Production and Preview):
   - `GOOGLE_CLIENT_ID` = the client ID
   - `GOOGLE_CLIENT_SECRET` = the client secret (mark as Sensitive)
   - `ALLOWED_EMAIL` = the Google address you'll sign in with. Only this address can open the planner. Separate several with commas.
8. Tell Claude it's done, and it will redeploy and test the sign-in with you.

## How it works

- **Clients**: each has a color, a responsible email, a list of email senders (a full address, or `@theirdomain.com` for anyone there), and its own Google Drive folder inside a `Baddie Planner` folder.
- **Email to task**: the planner checks Gmail every morning at 8 AM New York time, and whenever you press **Check Gmail**. New emails from a client's senders land in **To review**; **Make task** turns one into a task with the email linked.
- **Tasks**: start and finish time, status, labels, notes, checklist, files (uploaded straight to the client's Drive folder), responsible email, and a start/stop timer.
- **Notifications** are sent from your Gmail to the responsible email: when assigned, the day before the finish time, and once when overdue.
- **Views**: Board (drag between To do, Doing, Done), Calendar, To review, Clients & goals (projects with goals and progress), Time (hours per client per week or month), Settings (your emails and labels).
- Only Gmail emails from the senders you list are ever read, and only their subject and preview. Drive access is limited to files the planner itself creates.
