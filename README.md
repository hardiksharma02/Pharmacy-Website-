# Pharmacy website and staff portal

One system for any number of pharmacies, retail or hospital. Each pharmacy gets:

- **A public website:** home page, categories, medicine search, medicine pages, order requests and order tracking, in English, Hindi and Marathi, plus the licence, pharmacist and stock disclosure page at `/p/name/stock`.
- **A staff portal:** orders, medicines and prices, stock file upload, website settings, licence details and logins.

You, the operator, see every pharmacy and approve new ones. The data is in PostgreSQL, and there is a JSON API. No payment is taken on the website.

## Try it

Needs Node.js 22.13 or later.

    npm install
    npm run demo

Open http://localhost:3000/p/demo-medical-store for the public website and http://localhost:3000/login for the portal. The logins are printed in the terminal. All demo data is fictional. Files to upload are in `samples/`.

## How it works

1. A pharmacy registers at `/register`. Only its own staff and the operator can see its website until the operator checks the licence and approves it. Email addresses are not verified, so call the pharmacy.
2. Staff add details, then upload a stock file or add medicines one by one. Every change passes the same checks and is published as a dated list that can be downloaded later.
3. A customer sends an order with a name and mobile number. Staff see it in the portal, confirm it, and leave a message. An order with a prescription medicine cannot be confirmed until someone records that a pharmacist checked the prescription.
4. Orders are deleted 90 days after their last change.

## Before a shop takes orders

- Orders are off until the pharmacy switches them on. The home delivery order G.S.R. 220(E) of 2020 is reported to name paper and email prescriptions, not websites or WhatsApp, and to limit delivery to the shop's own district. The shop should get its licensing office's answer in writing.
- Categories and prescription rules start as guesses from the salt name (`lib/catalogue.js`). A registered pharmacist must check them under Medicines > Categories and prescription rules. Unknown items cannot be added to a list until someone decides, and items marked for the shop only (Schedule H1, X, narcotics) never can.

## Run it on AWS Amplify

Amplify runs the app and keeps the data in its own PostgreSQL database. `amplify.jsonc` holds the settings, and every deployment applies new files in `migrations/`. You need AWS CLI 2 with `aws amplifygen3`, signed in to your own account.

1. Deploy a private preview, then note the address on the `Visit` line:

       aws amplifygen3 deploy --env preview

2. Tell the app its own address, or it refuses every form, and deploy again. A `production` environment knows its Amplify address, so it needs this only for your own main domain.

       aws amplifygen3 var set BASE_URL https://the-address --env preview
       aws amplifygen3 deploy --env preview

3. Create your login. The app makes it at the next start if there is no operator yet. Change the password under Your account after signing in, then remove both settings.

       aws amplifygen3 var set OPERATOR_EMAIL you@example.com --env preview
       aws amplifygen3 var set OPERATOR_PASSWORD --secret --env preview
       aws amplifygen3 deploy --env preview

- To change a table, add a new file to `migrations/` and list it in `lib/db.js`. Never edit a file that was deployed.
- On the free Basic plan the database pauses after 7 days without use and must be started again by hand, and backups go back one day. Use a paid plan for real shops.
- Each shop's own domain also has to be added in Amplify: `aws amplifygen3 domain add shop.example --env production`. One app can have 100 domains.
- The limits on wrong passwords, orders and registrations are counted in each running copy of the app, so they are looser when Amplify starts several copies.

## Run it on your own server

You need one server with Docker, and one main domain of your own.

1. Point the main domain's DNS **A** record to the server.
2. Copy `.env.example` to `.env` and fill it in.
3. Create your own login, then start everything. Only one program can use the database folder at a time, so stop the app (`docker compose stop app`) before adding a login this way later.

       docker compose run --rm --build -e OPERATOR_PASSWORD='a long password' app npm run create-operator -- you@example.com "Your name"
       docker compose up -d --build

4. Sign in at `https://your-main-domain/login`.

Caddy gets the HTTPS certificates by itself, for the main domain and for every shop domain you save. It refuses domains that are not in the control panel.

- The main domain goes into QR codes. Settle it before printing any poster.
- The database is a folder in the `app-data` volume (PGlite, which is PostgreSQL inside Node). Back it up daily with the app stopped. Run one copy of the app only.
- `SIGNUP=off` closes `/register`. Health check: `/healthz`.
- Never run `npm run demo` against the live database.

Without Docker: set `BASE_URL`, `DB_PATH`, `SERVER_IP`, and `TRUST_PROXY=1` when exactly one HTTPS proxy is in front, then `npm start`. The app accepts connections only from the same machine unless `HOST=0.0.0.0` is set.

## Public demo on Vercel

Import the repository in Vercel and deploy. No settings are needed. Vercel keeps no files between runs, so there the app is always a **demo**: made-up shops, open logins, and a reset at least every hour. Real shops need one of the other setups here, because their stock and orders would be lost on Vercel.

## Real site on Vercel with an online database

1. Import the repository as a second Vercel project and set `REAL_SITE=1`, so it can never turn into the open demo.
2. Under Storage, create a Neon database and connect it to that project. This sets `DATABASE_URL`. The app creates its tables at the first visit.
3. Set `OPERATOR_EMAIL` and `OPERATOR_PASSWORD` (10 characters or more, marked Sensitive), then deploy again. After signing in, change the password and remove both settings. Or, while only you can open the site (Vercel's Deployment Protection is on), set `FIRST_SETUP` to `on` instead, deploy, and create the login at `/setup`. That page closes once an admin exists. Never use it on a site that strangers can open, because the first visitor gets the login.

To show a made-up shop on a real site, set `SAMPLE_SHOP` to `on` and deploy again. It opens at `/p/demo-medical-store`. Set it to `off` and deploy again to delete that shop and its orders. No other shop is touched.

`DATABASE_URL` also works with any other PostgreSQL server, and with `npm start`. Vercel's free plan is for non-commercial use only, so move to a paid plan before charging shops.

## Many shops, one system

- **Shared address:** every shop starts at `https://your-main-domain/p/shop-name`.
- **Own domain:** open the shop, then Plan and domain. Save the domain, add the two DNS records shown there, and press the check button. It is switched on only when it really reaches that shop. From then on the old address leads to the new one, so printed QR codes keep working. Staff always sign in at the main address.
- **Plans and renewals:** set prices under Plans, and record each payment on the shop's page. The control panel lists payments due within 30 days (7 for monthly plans), late ones, and domains to renew. It keeps a record only and does not collect money, and a late shop stays online until you take it offline.
- Buy each domain in the shop owner's name, so it is legally theirs.

## API

| Call | Use |
| --- | --- |
| `GET /api/v1/pharmacies/:slug` | Public details |
| `GET /api/v1/pharmacies/:slug/stock?q=&page=` | Current list, 100 per page |
| `POST /api/v1/stock` | Send a CSV as the body with `Authorization: Bearer KEY`. It waits for review and is never published automatically |

## Limits

- CSV only, not Excel files.
- Stock files and photos up to 4 MB.
- Nothing is sent by email or SMS. Staff see new orders by opening the portal, and the operator resets forgotten passwords.
- No online payment or prescription upload.
- The published fields were checked against a scan of UP FSDA order 838 of 1 October 2026, hosted by a vendor (dawaiqr.com). Get an official copy from the district drug inspector.
- That order tells each pharmacy to set up "its own" public website. Ask the inspector whether a page on a shared domain is accepted, or give the shop its own domain.

## Code

`server.js` routes · `lib/db.js` database connection · `lib/store.js` database queries and publishing · `lib/stock.js` file reading and checks · `lib/domains.js` own domains · `lib/billing.js` plans and dates · `lib/catalogue.js` categories and prescription rules · `lib/portal-views.js`, `lib/shop-views.js`, `lib/public-views.js` pages · `npm test`
