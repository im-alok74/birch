# Birch Restaurant

Website, QR table ordering, kitchen screen and admin panel for Birch, Jaipur. Next.js 16 (App Router, Cache Components), Supabase, Cloudinary.

## How an order moves (the Birch flow)

1. **Guest sits and scans the one QR** (`/scan`). They choose *See the menu and order*, or *Call a waiter* (they type their table number and a waiter alert appears on the kitchen screen).
2. **They add dishes and place the order**, entering name, phone and table number. It arrives on the kitchen screen under **New orders**.
3. **A waiter (or anyone watching the kitchen screen) presses Confirm order.** Only now does the order count as accepted and its kitchen ticket (KOT) print.
4. **Guests who need help** press *Call a waiter* (on the scan screen, or on their order page). A waiter comes and can place the order from their own phone: Kitchen screen, **+ New order for a guest**, then name, phone and table number. That order goes straight to the kitchen, already confirmed.
5. **When the food reaches the guest**, press **Served**. The kitchen screen has only two lists: New orders and Confirmed.
6. **Payment is always offline** (UPI QR or cash), never on the website. Press **Payment received** on the order. **The bill can only be printed after that.**
7. **Delivery** (own riders; anyone can order): the order arrives under New with the address, a map pin and a call button. Call the customer to verify, collect payment by UPI QR, then press **Payment received · send to kitchen**. Only then does it go to the kitchen and print its KOT. Press **Delivered** when it arrives.
8. **Takeaway** works like dine-in: Confirm, then Served, payment at the counter, bill after payment.

## Birch operations guide

**One QR for every table.** Admin, Tables and QR, "Print the restaurant QR". The code opens `/scan`, which remembers the guest is dining in and shows the menu. At checkout the guest enters their table number, name and phone, so every order carries them. (Per-table codes still exist under it, optional.) Set `NEXT_PUBLIC_SITE_URL` to the real website address before printing.

**Customers.** Admin, Customers: everyone who has ordered, grouped by phone, with orders, total spent and last order, a WhatsApp link, and a CSV download.

**Bill and WhatsApp.** After **Payment received**, press **Print bill** on the order in the Kitchen screen (any staff), or open it from Admin, Orders. An unpaid order refuses the bill. The bill is laid out for an 80 mm printer (GSTIN, CGST and SGST, total). **Send bill on WhatsApp** opens WhatsApp Web, which stays signed in on the billing computer, with the customer's number and the bill typed in; press Send. It cannot send by itself: that needs the paid WhatsApp Business API.

**KOT and bill printing (ATPOS AT-302, 80 mm).**
1. Install the printer driver, connect by USB or LAN, and make it the Windows default printer.
2. In the printer's preferences set the paper to the 80 mm roll and turn on "cut after each page" (auto cutter).
3. Make a Chrome shortcut with `--kiosk-printing` at the end of its target, for example `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing https://YOUR-SITE/kitchen`. Printing from that window goes straight to the default printer, no dialog.
4. On the Kitchen screen of the computer that has the printer, switch **Auto-print KOT** on. Each order's ticket prints once, when it is confirmed (even if a waiter confirms it from a phone), and never twice. Orders confirmed before you switched it on are not reprinted. The choice is remembered on that computer.

**Delivery.** Switched on in the database (`flags.delivery`). Anyone, signed in or not, can open the website, add dishes, choose Delivery, share their location (or type the address), enter their name and phone, and see the exact fee before ordering. The order appears on the Kitchen screen with their address, distance, a map link to their GPS pin, and a call button, marked "call to verify". After the call and the UPI payment, press **Payment received · send to kitchen** (or Cancel). Rates are in Admin, Delivery (base fare, per km, maximum distance, minimum order).

**Discontinued or sold-out items.** Kitchen screen, "Sold out / discontinued": switch a dish, or one size of it (for example Small pizza), off and on. Owner and manager can also open **Menu control** (Admin, Menu and photos) to change prices, photos, hide or show items. Admin, Menu has a "Discontinued sizes" filter, and each size has a Discontinued tick in the item editor. The database refuses an order for a switched-off size.

**Hotel rooms and banquet hall.** The website has a **Rooms** page and a **Banquet** page (also on the home page).
- Rooms: 15 rooms at ₹2,500 + GST per night, 10% off a first-time guest. Guests pick dates and rooms; the page shows the live price and how many rooms are free, then they send a request. The numbers are in the database settings (key `rooms`: `count`, `price`, `gst_percent`, `first_stay_discount_percent`), so you can change them without code. GST on rooms is set to 5% (confirmed by the owner); change `gst_percent` if the rate ever changes.
- "First guest" means a phone number that has never made a booking request. The database checks this; the website only shows it.
- A request holds its rooms for 24 hours while waiting for you; after that, if nobody confirmed it, the rooms free up again. Confirmed bookings hold their rooms until check-out. Two guests can never take the same last room (the database locks while it checks).
- Admin, **Hotel and banquet**: see requests, call the guest, press **Confirm**, **Checked out** or **Cancel**; see how many rooms are booked tonight; handle banquet enquiries (I called them, Booked, Close). Payment is at the hotel (cash or UPI), never on the website.
- Banquet: a guest sends the event, date, number of guests and phone; you call them back with a quote.

**Billing: settle, front desk, GST invoices, quotations (owner and manager; settling also for the kitchen role).**
- **Settle a bill.** On the kitchen screen, **Payment received** opens the settle sheet: Cash, UPI, Card, Split (any mix), or **To room** for a hotel guest (the bill goes on the guest's room bill and is paid at check-out). It works pressed offline too (except To room, which needs the live room list). Optional **Company GST invoice**: name, GSTIN (checked, including its check digit) and address print as "Billed to" on the bill. The counter screen has the same company option, and records cash and UPI for split bills. An owner or manager can add company details to a bill after payment from the bill page.
- **Front desk** (Admin, Billing, Front desk): every room at a glance, check-in (walk-in or from a booking request), add charges to a room (laundry, extra bed, with GST 0, 5, 18 or 40%), take advances and refunds, edit the company details and a room discount, and check out. Check-out adds the room nights, refuses to close a bill that is not fully paid, and numbers the hotel tax invoice `BH/26-27/000001`. The invoice prints on A4 (company guests) or on the 80 mm roll. Room GST follows the rule from 22 September 2025: 5% up to Rs 7,500 a room a night, 18% above, set in the `rooms` setting (`gst_percent`, `gst_percent_high`, `gst_slab_limit`). Restaurant bills sent to a room keep their own restaurant invoice and are not taxed again on the hotel invoice. Rooms and their usual prices: Front desk, Rooms and rates (seeded as 101 to 115 at Rs 2,500; rename them).
- **Day close and GST** (Admin, Billing): one day's money by cash, UPI, card and bank, restaurant and hotel side by side, cash expected in the drawer, unpaid and cancelled bills; type the counted cash to close the day; print the day summary on the receipt printer. **Download CSV** gives the month's GST register (every restaurant and hotel invoice, B2B with GSTIN or B2C, taxable value, CGST, SGST) for the accountant's GSTR-1.
- **Quotations** (Admin, Billing): client and company with GSTIN, lines with SAC, quantity, unit, rate, discount and GST per line (ready-made lines for rooms, hall rent and buffet plates), live totals, numbered `BIRCH/QT/2026/001` on save, status (draft, sent, accepted, declined), A4 print or Save as PDF with the bank details and terms, and a WhatsApp summary. Company name, GSTIN, bank, UPI, default terms and validity: Admin, Day close and GST, Company and bank (owner).
- **For the accountant to confirm:** SAC codes (996311 rooms, 996331 restaurant, 997212 hall rent, 996334 event catering are suggestions), the rates on service charges and banquet lines, and the separate invoice series (restaurant `BR/`, counter `BR/<year>/A-…`, hotel `BH/`).
- **Printing:** see [docs/printing.md](docs/printing.md) for how KOTs, bills and invoices print and why browser kiosk printing was kept.

**Free plans (Vercel and Supabase).** The app is built to stay small: public pages are cached, so guests cost no database calls; lists are paged on the server; the dashboard is one query; the kitchen uses Realtime with a slow fallback poll that stops while the screen is off; a guest's order tracker polls only their own order; photos come from Cloudinary, not from Vercel or Supabase, and there is no video on the site. Things to watch:
- Supabase Free: 500 MB database, and a project that gets no traffic for a week is paused (a daily restaurant will not hit this). There are no automatic backups on Free, so download Orders and Customers as CSV regularly, or move to Pro.
- Vercel Hobby is for personal, non-commercial use under Vercel's terms. A restaurant taking orders is commercial, so Vercel Pro is the compliant choice. The code runs the same on either.
- Cloudinary Free gives 25 credits a month for storage and bandwidth together. The site uses photos only (the heavy home video was removed), and Cloudinary resizes each photo for the visitor's screen.
- Delivery address lookup uses the free OpenStreetMap service (about one request per second), fine at restaurant volume.

## Launch checklist (do these, in order)

1. **Deploy on Vercel (about 3 minutes).** vercel.com, Add New, Project, import `im-alok74/birch` (Vercel asks to connect GitHub once). Add these environment variables: `NEXT_PUBLIC_SITE_URL=https://birchrestro.com`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (both in Supabase, Project settings, API), `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=efgleg53`, and for photo uploads in the admin `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Deploy. Then Settings, Domains, add `birchrestro.com` and set the DNS records Vercel shows at your domain seller.
2. **Supabase, Authentication, URL configuration:** set Site URL to `https://birchrestro.com` and add `https://birchrestro.com/auth/callback` (and `http://localhost:3000/auth/callback` for testing) to Redirect URLs. Also turn on **Leaked password protection** (Authentication, Providers, Email).
3. **Rotate the database password** (Supabase, Project settings, Database): it was shared in chat.
4. **Fill in the facts only you know:** FSSAI licence number (Supabase table `settings`, key `legal`, field `fssai`), delivery rates (Admin, Delivery), check-in and check-out times, room amenities, banquet capacity, and the name of your grievance officer (privacy page says "Grievance Officer" with the restaurant's contact).
5. **Google sign-in (stops prank orders).** Google Cloud Console, create a project, APIs and Services, OAuth consent screen (External, app name Birch), then Credentials, Create OAuth client ID, Web application. Authorised redirect URI: `https://smdulihzatzpslpazwne.supabase.co/auth/v1/callback`. Copy the client ID and secret into Supabase, Authentication, Providers, Google, switch it on. Then open **Admin, Team, Security**: turn on the switch and tick what should need Google (takeaway, delivery, rooms, banquet are the sensible ones; dine-in is confirmed by the waiter). The page refuses to turn it on until Supabase has Google enabled, so you cannot lock guests out by mistake.
6. **Dish photos:** only a few dishes have photos yet. Upload the rest in Admin, Menu and photos (owner and manager). Do not copy photos from Pinterest or Google: they belong to their owners; use your own photos or free-to-use ones.
7. **Vercel Hobby is for non-commercial use** under Vercel's terms; a restaurant should use Vercel Pro (about $20 a month) when it goes live.

**Security and legal, already done:** the database enforces every rule (hours, limits per phone, hotel capacity, who may see what); staff-only functions are closed to the public; customer details on orders are removed after 12 months and order lines after 24 months by a nightly job; tax invoices get one unbroken number per financial year (`BR/26-27/000001`); the website has privacy, terms and cancellation pages. Have a lawyer or CA glance at the three legal pages and the SAC code for room rent before you promote the site.

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (also run in CI). Database checks: `scripts/db-test.sh` applies every migration to an empty Postgres 16 and runs `supabase/tests/billing.sql` (also run in CI).

## Environment variables

| Variable | Needed from | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Phase 1 | `http://localhost:3000` locally |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Phase 1 | Supabase project settings, API |
| `SUPABASE_SERVICE_ROLE_KEY` | Phase 4 | Server only. Never expose to the browser. Orders and payments use it. The admin panel does not need it. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Phase 3 | Photo uploads in the admin. Key and secret: Cloudinary dashboard, Settings, API Keys. |
| `RAZORPAY_*` | Phase 6 | Payments and webhook |
| `UPSTASH_REDIS_REST_*` | Phase 4 | Rate limiting |
| `RESEND_API_KEY`, `SENTRY_DSN` | Phase 9 | Email, errors |

Values are validated at server start in `src/env.ts`.

## Database

SQL lives in `supabase/migrations` (applied in order) and `supabase/seed.sql` (menu, 16 tables, settings). Every table has row level security. Orders are created only by the `place_order` database function, which re-checks prices, opening hours and options on the server; customers cannot write to the orders table directly. The app itself needs no service-role key.

Each table's QR code is the random `code` column on `benches`, used as `/t/<code>`.

**First owner (one time).** There is no staff sign-up. After the migrations and seed, open Supabase, SQL editor, and run this once with your own email and a strong password (8 to 72 characters). Do not save the password in the repo.

```sql
insert into public.staff_roles (user_id, cafe_id, role)
select public._make_user('owner@example.com', 'choose-a-strong-password', '{}'::jsonb), id, 'owner'
from public.cafes where slug = 'birch';
```

Sign in at `/admin/login`, then add managers and kitchen staff from the Staff page. Clear the SQL editor tab afterwards so the password is not left in its history.

Backups: enable daily backups in Supabase (Pro plan), and restore from Dashboard, Database, Backups. A restore note will be expanded in the Phase 9 runbook.

## Architecture: fewest database requests

The rule is that a page makes as few database calls as it can, and never more as traffic grows.

**Three layers of cache**

| Layer | What | Lifetime | Cleared by |
|---|---|---|---|
| Server cache (`use cache`) | menu, site settings, gallery, hero, offers, blog, table lookup (`/t/<code>`) | 1 minute to 1 hour | `updateTag` from the admin action that changed it (`menu`, `settings`, `benches`). Gallery, hero, offers and blog have no admin editor yet, so they refresh when their time is up (1 hour, 1 hour, 1 minute, 1 minute) |
| Pre-rendered pages | every public page except the signed-in ones | until its data tags change | same tags |
| Browser | cart (localStorage), theme, order tracker state | the device | the customer |

Public visitors therefore cost **zero** database requests: a thousand people opening the home page or the menu read the same cached copy. Orders, checkout prices and anything signed-in are never cached.

**One call per screen, aggregated in SQL**

- The owner/manager dashboard is `public.dashboard_summary` (migrations `0020`, `0021`): sales, deltas, daily and hourly charts, top dishes, sections, repeat customers, time to ready, the live pipeline, menu counts, table requests and recent orders come back as one JSON document. It used to be about ten requests, one of them pulling up to 3,000 orders into Node. It runs as the signed-in staff member and checks the role inside the function, so there is no service-role secret in the app for this. The inner `_dashboard_summary` is not callable by anyone but the database owner.
- `orders(cafe_id, placed_at desc)` is indexed for the range scans behind the dashboard, the orders list and the CSV export.

**Pagination, always server-side**

Lists never load everything and filter in the browser. `src/lib/paginate.ts` turns `?page=` into a safe range (capped, tested) and `src/components/pager.tsx` draws Newer / Older. A page and its total count come back in the same request (`count: "exact"`).

- Admin orders: 25 per page, with period, status, type and search all applied in the query. Search input is stripped of filter syntax first.
- Audit log: 40 per page. Customer order history: 10 per page, and only the dishes those orders used are sent to the browser, not the whole menu.
- The CSV export is the one deliberate exception: it is capped at 5,000 rows.

**Fewer auth round trips**

The proxy and the server pages verify the session with `getClaims()` (checks the signed token locally, no call to the Auth server on a normal request) instead of `getUser()`. A staff member's role is still read fresh from `staff_roles` on each request, so removing someone takes effect at once. Password changes and sign-in still use `getUser()` / password checks, since they are rare and must be authoritative.

**Live screens poll less**

- Kitchen board: Realtime pushes changes; a burst of events is merged into one reload (300 ms), the fallback poll runs every 30 s while connected (5 s if the socket drops) and pauses while the screen is hidden.
- Order tracker (a customer's phone): polls every 4 s for the first minute after the status changes, then every 12 s, and every 30 s in a background tab. It stops once the order is served or cancelled.

**Known ceilings, and what to do when you reach them**

- The dashboard is computed on each load, not cached, because it runs as the staff member. At one cafe's volume it is a single indexed aggregate. If it ever gets heavy, move the result into a small `daily_stats` table written by a trigger, or a materialized view refreshed every minute.
- Offset pagination is fine into the tens of thousands of orders. Past that, switch to keyset pagination on `(placed_at, id)`.
- Order search matches name, phone, order number and table hint, not the table's printed label. Add a trigram index if you need fuzzy search on large data.

Motion tokens are in `src/lib/motion/tokens.ts`; colour, radius and shadow tokens are in `src/app/globals.css`.

## Admin panel (`/admin`)

Staff sign in with an email and a password. The owner creates, re-roles, resets and removes staff accounts on the Staff page (owner only); everyone changes their own password by clicking their email in the top bar. The role (owner, manager, kitchen) comes from the `staff_roles` table, checked on the server for every page and action. The first owner and a manager are created with the SQL in migration `0017` (`public._make_user`); there is no public staff sign-up.

| Page | Who | What |
|---|---|---|
| Menu | owner, manager | Edit prices inline, sold out, hidden, today's special, bulk actions, drag to reorder, add and edit items, sizes/options, badges, time windows, photos with crop |
| Categories | owner, manager | Add, edit, hide, delivery on/off, time window, drag to reorder |
| Tables | owner, manager | One QR per table, rename, disable, make a new QR, print all |
| Staff | owner | Invite by email, change role, remove |
| Audit log | owner | Every create, edit and delete with who and when |

Every admin save refreshes the public site (`updateTag("menu")`). Set `NEXT_PUBLIC_SITE_URL` to the real address before printing QR codes; the Tables page warns while it still says localhost.


### Dish photos

Owner and manager can add or change a dish photo from the Menu list (tap the small photo square on a row, or open the item). The editor crops (square, 4:3 or 3:4), zooms, rotates and adjusts brightness, contrast and colour, and can re-edit a photo already saved. The result is saved at up to 2000 px (JPEG 92%) straight to Cloudinary from the browser with a server-signed request, and Cloudinary hands each phone a smaller copy automatically. This needs `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in `.env.local` (Cloudinary dashboard, Settings, API Keys); until then the Menu page says uploads are not switched on. The Menu list can be filtered to dishes with no photo.

### Dashboards by role (`/admin`, `/kitchen`)

The sidebar and the dashboard change with the role, and every page and action is still checked on the server.

- **Owner and manager** see the live queue, sales, orders, average order, repeat customers and average time to ready, each against the previous period (switch 7, 14 or 30 days), plus graphs for sales and orders per day, busiest hours, order types, top dishes and sales by menu section. They also get menu health (sold out, hidden, no photo) and quick actions. The owner alone also gets Staff and Audit log.
- **Orders** can be searched and filtered by status and type, opened to see the dishes, and downloaded as CSV (owner and manager).
- **Kitchen** sees a live queue and a "to cook now" list with no money figures. The kitchen screen (`/kitchen`) is always dark, colours tickets by stage, turns the age bar amber then red, filters by order type, and lets the kitchen mark a dish sold out (or back) without any other menu access (`set_item_sold_out`, migration `0018`).

## Ordering (`/t/<code>`, `/order/<id>`, `/kitchen`)

**Guests** scan the QR on their table, which opens `/t/<code>` with "You're at Table N" always shown. They add items (options, extras, a note), review the order, choose dine in or takeaway, and pay at the counter. No login. The order page `/order/<id>` shows live progress and has Call a waiter and Request the bill.

**How an order is made safely:** the browser sends only item ids, options and quantities. The database function `place_order` prices everything itself in one transaction (menu prices, options, extras, GST from settings), refuses sold-out, hidden or out-of-hours items, limits orders per table and per cafe, and returns the same order if the same request key arrives twice (double tap). Direct writes to orders are blocked for everyone, including staff.

**Staff** open `/kitchen` (owner, manager, kitchen roles): new orders appear live with a sound, status buttons move an order one step, "Mark paid" records counter payment, "Print KOT" prints a ticket, and table requests (waiter, bill) show at the top. Realtime does the updates; if the socket drops it falls back to polling every 5 seconds and shows a banner when offline.

Guests' tracking page checks every 4 seconds (it holds the unguessable order id, so no login is needed).

Tuning lives in the `ops` setting: `prep_base_minutes`, `per_order_minutes` (estimated wait), `max_orders_per_bench_10min`, `max_orders_cafe_10min`, and `enforce_hours` (refuse orders when the cafe is closed).

Not yet: online payment (Phase 6), offers and loyalty (Phases 6 and 7), delivery (off by default).

## Customer accounts (`/login`, `/account`)

Guests can always order. An account is optional and gives order history, one-tap "Order again", favourites (heart on a dish while ordering), and an account page where the customer edits their name, changes their password, turns marketing messages on or off, and can delete their account and personal data.

**Sign-in is a password.** A customer registers with a mobile number or an email plus a password (at least 8 characters), then signs in the same way. No SMS provider, email delivery or setup is needed. Accounts are made by the `register_customer` function (migration `0017`); a mobile number is kept behind a private address like `919876543210@phone.birch.invalid` so one password login serves both, and that address is never shown.

Because nothing is sent to the number or email, it is not verified: someone could register with a number that is not theirs. For that reason past guest orders are **not** merged into an account by phone number (that would expose someone else's orders), and a password cannot be recovered by the customer. Staff can reset a customer password from the Supabase dashboard (Authentication, Users). If you later want verified numbers or "forgot password", add an SMS or email provider in Supabase and switch registration to it.

Privacy: `/privacy` is a draft written from what the system does; have it reviewed before launch.

## Local development notes

`npm run dev` runs on http://localhost:3000. In Next 16.3 `next dev` throws a false cookie error when a page re-renders after a server action; `src/lib/supabase/server.ts` reads the Cookie header directly to avoid it. Pages that read the session are not prefetched (`prefetch={false}`), which avoids dev-only "uncached data" warnings.

## SEO

Built in: unique title and description per page, canonical links, Open Graph and Twitter cards (branded share image at `/opengraph-image`), `sitemap.xml`, `robots.txt` (staff, ordering and account pages are blocked), web manifest and icons, and schema.org data (Restaurant with address, hours, coordinates and order action; WebSite; Menu with every dish and price; BreadcrumbList on inner pages).

Before launch, do these (they need your accounts, so they are not in the code):
1. Set `NEXT_PUBLIC_SITE_URL` to the real address, with `https://` and no trailing slash. Canonical links, the sitemap, share cards and table QR codes all use it. Also pick one of `www` or the bare domain and redirect the other in Vercel.
2. Google Search Console: add the site, copy the verification token into `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, then submit `/sitemap.xml`.
3. Google Business Profile: claim "Birch Restaurant", use the exact same name, address and phone as the website, set hours, add the website and menu links, and upload photos. For a cafe, this drives more local traffic than anything on the site.
4. Ask happy customers for Google reviews (a table card with a review link works well) and keep the name, address and phone identical on Instagram, Zomato, Swiggy and other listings.
5. Upload dish photos and write their descriptions in admin. Pages with real photos and text rank and convert better.
