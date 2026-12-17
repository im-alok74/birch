# Petpooja's counter flow, and how Birch copies it

The manager only knows Petpooja, so the offline counter (`/kitchen/pos`) follows Petpooja's own billing flow, screen by screen,
and leaves out the extras. Sources (Petpooja's official "Petpooja POSS" tutorials on YouTube, English playlist
"English | Petpooja - Billing", read 17 Dec 2026):

- Introduction To Billing: <https://www.youtube.com/watch?v=r31yc2AXJoQ>
- Order to Table: <https://www.youtube.com/watch?v=nlKZSznM6H0>
- Bill & KOT: <https://www.youtube.com/watch?v=VfziggfQZYI>
- Order Assigning (table colours, Hold): <https://www.youtube.com/watch?v=0THG1AG7UCM>
- Types Of Payment: <https://www.youtube.com/watch?v=lTWIwcqRGyM>
- Settlement Types: <https://www.youtube.com/watch?v=Z_HS4eu4ibw>
- Customer Details: <https://www.youtube.com/watch?v=rmcgQ0pDc88>
- Learn All About Petpooja (webinar demo): <https://www.youtube.com/watch?v=8j5wgMbkiWs>

## What Petpooja does (from those videos)

1. **Login** with user name and password.
2. **Table view** is the first screen. Each table's colour shows its state: blank (empty), blue (running), yellow (KOT printed,
   food being prepared), green (bill printed). "The biller just selects the table ... and punches the order. Whenever I print a
   bill for a particular customer, the table turns green."
3. **Select a table: the billing screen opens for that table.** Left: the menu, with the search bar at the top left. Right: the
   running order (item, quantity, price), the table number, customer details (name, mobile), and an order comment. The order
   type (Dine In, Delivery, Pick Up) is chosen at the top right.
4. **KOT buttons:** "KOT" sends the order to the kitchen; "KOT & Print" also prints the kitchen ticket.
5. **Bill buttons:** "Save", "Save & Print" (prints the bill), "Save & eBill" (bill to the customer's mobile).
6. **Hold** pauses an order, for example starters now, mains later.
7. The **up arrow** at the bottom of the bill opens subtotal, tax, discount and grand total.
8. **Payment modes:** Cash, Card, Due (pays later), Other (UPI and apps), Part (more than one mode).
9. **Settlement screen:** after the bill is final, it shows the payment mode, the total, the change to return, and the final
   amount to settle.

## Birch, screen by screen

| Step | Screen | What the manager does |
| --- | --- | --- |
| 1 | Login | Staff ID and password (as before). |
| 2 | **Table view** | Opens first. Tables in their areas (AC, Garden...), Petpooja colours, minutes and amount on each. **Pick Up** at the top starts a counter (takeaway) order. |
| 3 | **Billing screen of the table** | Tap any table, whatever its colour. Categories on the left, dishes in the middle, the table's bill on the right. |
| 4 | KOT | **KOT** (kitchen screen) or **KOT & Print** (also prints the slip). Back to Table view, table turns yellow. Add more dishes later and press KOT again: only the new dishes go. |
| 5 | Hold | Keeps the order without a KOT. Table stays blue. |
| 6 | Bill | **Save & Print** prints the bill, **Save** keeps it without printing, **Save & eBill** sends it on WhatsApp. Table turns green. |
| 7 | **Settle** | Tap the green table, then **Settle & Save**: the settlement screen shows the mode (Cash, UPI, Card, Due, Part), the total, what the customer paid and the change. Table is blank again. |

Pick Up works the same way, on the same billing screen, but the guest pays at once: Save & Print saves the paid bill and prints
the bill and the KOT.

## Left out on purpose

Split bill, Move table, Merge table, the "Open tables" list, the separate "Quick bill" screen, "+ New item", "Change price" and
"Billed by". Discount, service charge, packing charge, round off, company GST invoice and the order note stay, inside the bill's
up arrow and Customer details, as on Petpooja.

## Not checked

The tutorials name the buttons and colours but do not show every screen in text, and the exact screens could not be viewed from
here. The manager should try one order once and say what looks different from the Petpooja screen they use.
