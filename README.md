# Natiq

Arabic / English sign-language interpreter website (graduation project).

## Run on your computer
1. Install Node.js (LTS). Open a terminal in this folder.
2. `node server.js`  ->  open http://localhost:3000 in Chrome.
3. First time only: open http://localhost:3000/setup.html, enter the setup key printed in the terminal and create the owner administrator.
   (To choose your own key and to send real emails, copy `.env.example` to `.env` and fill it in.)
4. Signs are saved in the `data` folder. Accounts are stored in `data/_meta`.
   Without Gmail settings, the "new administrator" approval links are printed in the terminal.

## Put it online (Vercel + Neon + Gmail)
Follow DEPLOY.md, step by step.

## Where things are
- `public/` the website. `public/lang/ar.js` and `en.js` hold all texts. `public/assets/` logos, `public/assets/tiles/` block pictures.
- `api/[...path].js` + `lib/` the server code (login, accounts, signs). Same code runs on Vercel and locally.
- `public/sign.js`, `public/recog.js` the sign recognizer (runs in the browser; unchanged by the account work).
