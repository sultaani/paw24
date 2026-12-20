# Pleasant Art World: Art Experience 4.0 registration and ticketing

Next.js 15 + Neon Postgres, deployed on Vercel. Customers pick activities, place an order, pay by bank transfer and send the receipt on WhatsApp. An admin confirms payment, which activates the order and emails PDF tickets with QR codes. Staff scan QR codes at the gate.

## 1. Database (Neon)
1. Create a Neon project. Copy the **pooled** connection string (host contains `-pooler`).
2. Locally, create `.env.local` from `.env.example`, then run:
   ```
   npm install
   npm run db:setup
   ```
   This creates the tables and seeds the event, 4 activities, carousel, FAQs and your first Super Admin (from `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).

## 2. Gmail
Turn on 2-Step Verification for pleasantartworld24@gmail.com, then create an **App Password** (Google Account > Security > App passwords). Use that 16-character password as `GMAIL_APP_PASSWORD`, never the normal password. Gmail allows roughly 500 emails a day.

## 3. Vercel
Import the project and set these environment variables:

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon pooled URL |
| `AUTH_SECRET` | long random string (32+ chars). **Never change it after tickets are issued**: QR codes depend on it |
| `SITE_URL` | final public URL, e.g. `https://tickets.example.com`. Set it correctly **before** issuing tickets, because it is encoded in the QR codes |
| `GMAIL_USER` | pleasantartworld24@gmail.com |
| `GMAIL_APP_PASSWORD` | the App Password |
| `MAIL_FROM_NAME` | Pleasant Art World |

Deploy, then open `/admin`.

## 4. First login checklist
1. Change your password (My account).
2. Activities and tickets: set the **capacity** for each activity (blank means unlimited).
3. Website content: add the venue address and upload real photos for the carousel and activities.
4. Settings: check bank details and WhatsApp number, then press **Send test email**.
5. Place a test order on the public site, activate it, confirm the ticket email and scan the QR code.
6. Create staff accounts (Admin users). The Check-in role sees only the scanner.

## Event day
- Use two or more phones for scanning, signed in as separate staff.
- Export the gate list (Reports and exports) as a CSV backup before doors open.
- The scanner's search box works when a camera or QR fails. Walk-in sales go through Orders > Walk-in order.
- Registration closes automatically at 23 Dec 2026, 11:59 PM (Lagos); the admin can change this under Website content.

## Notes
- Scanning needs an internet connection (no offline mode).
- Run `npm run assets:embed` only if you replace `assets/logo.png` or fonts.

## Newsletter
After deploying, run `npm run db:migrate` once against Neon (safe to repeat) to create the newsletter tables.
- **Admin > Subscribers:** import a CSV (preview first, invalid emails and "No" answers skipped, unsubscribed people never re-added), add people, export.
- **Admin > Newsletters:** write, preview, send a test, then send to everyone or one list. Sending runs in small batches while the page is open; it can be paused and continued.
- **Sign-up points:** website footer, and an unticked box at checkout. Only people who tick it join the list.
- Every email has a personal unsubscribe link. Gmail allows about 500 emails a day, counting ticket emails.
- Give staff the "Manage subscribers and send newsletters" permission under Admin users. Super admins have it already.
