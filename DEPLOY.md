# Putting Natiq online (about 30–45 minutes, all free)

You need: a GitHub account, the Vercel and Neon accounts you made, and your Gmail.
Use ONE personal GitHub account (not a GitHub "organization"): Vercel's free plan only deploys private repos from a personal account, and only commits made by the account that owns the Vercel project.

## 1. Neon (the database)
1. Neon dashboard -> create a project. Region: **Europe (Frankfurt)**.
2. Click **Connect**, copy the connection string (starts with `postgresql://`). Keep it for step 4. Tables are created automatically.

## 2. Gmail app password (so the site can email you)
1. Google Account -> Security -> turn on **2-Step Verification**.
2. In the account search box type **App passwords**, create one named `Natiq`, copy the 16 letters (remove spaces).

## 3. GitHub (a PRIVATE repository)
1. New repository -> name `natiq` -> **Private** -> create.
2. "Add file -> Upload files": drag everything from this folder (the folders `api`, `lib`, `public` and the files `server.js`, `package.json`, `package-lock.json`, `vercel.json`, `.gitignore`, `.env.example`, `README.md`, `DEPLOY.md`).
   Do NOT upload `.env`, `data` or `node_modules`.

## 4. Vercel
1. Add New -> Project -> import the `natiq` repo. Framework Preset: **Other**. Leave build settings empty.
2. Open **Environment Variables** and add (names exactly as written):
   - `DATABASE_URL`  = the Neon string
   - `AUTH_SECRET`   = 40+ random characters (make one: run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `SETUP_KEY`      = a secret word only you know (used once)
   - `GMAIL_USER`    = your Gmail address
   - `GMAIL_APP_PASSWORD` = the 16 letters
   - `OWNER_EMAIL`   = your Gmail address
3. Deploy. When it finishes, copy your site address (`https://....vercel.app`), add it as `SITE_URL` (no slash at the end), then Deployments -> Redeploy.

## 5. First use
1. Open `https://YOUR-SITE/setup.html`, enter the setup key, create the owner administrator (this page closes itself forever afterwards).
2. Sign in, open Admin, and use **Import** to load your old `natiq-samples.json` / `signbridge-samples.json` backup.
3. Optional: delete `SETUP_KEY` from Vercel (the page is already closed).

## If something fails
Vercel -> your project -> Logs. Send the red error line to Claude.


## Extra setup for the weekly backup (new)
1. In Vercel -> Settings -> Environment Variables add `CRON_SECRET` = any long random text (same way you made `AUTH_SECRET`).
2. Redeploy. Every Monday morning Vercel sends the backup email by itself (Hobby plan allows this).
3. Test it now: sign in as owner -> Team page -> **Email me a backup now**. Large collections arrive as several emails (parts); you can select all the attached files at once in Admin -> Backup -> Import (no need to unzip).

## Optional: make the hand-tracking start faster
The files in `public/vendor/mediapipe` are included. For the last piece, download this one file and save it as
`public/vendor/mediapipe/gesture_recognizer.task`:
https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task
Until you do, the site loads that model from Google like before. The home page "Pre-demo check" tells you which one is used.
