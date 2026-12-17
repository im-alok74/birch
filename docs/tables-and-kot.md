# Tables, KOT and settlement (Petpooja style)

The counter laptop (`/kitchen/pos`) opens on **Tables**: tables 1 to 30 (change the number in Admin, Counter and billing).
Floor sections such as "AC 1-12, Garden 13-24, Family 25-30" group the tables, as on Petpooja (also in Admin, Counter and billing).

The colours and button names follow Petpooja, which the manager already uses.

| Colour | Petpooja name | Meaning |
| --- | --- | --- |
| Dashed outline | Blank table | Free |
| Blue | Running table | Dishes added, nothing sent to the kitchen yet |
| Yellow | Running KOT table | Dishes in the kitchen, bill not printed (or changed since it was printed) |
| Green | Printed table | Bill printed, waiting for payment |

## The flow (same as Petpooja)

The full screen-by-screen comparison with Petpooja's own tutorials is in `docs/petpooja-flow.md`.

1. **Table View** is the first screen. Tap a table, whatever its colour: that table's billing screen opens (menu on the left,
   the table's bill on the right). **Pick Up** at the top opens the same screen for a takeaway order.
2. Tap dishes. **KOT & Print** prints a small kitchen ticket (Item and Qty, no prices) for the dishes not sent yet and shows it on
   the kitchen display; **KOT** only sends it to the kitchen display; **Hold** keeps the order without sending it. Each one goes
   back to Table View. Add more dishes later and press KOT again: only the new dishes go, marked "Add-on 1", "Add-on 2". KOT
   numbers start at 1 each day.
3. **Save & Print** prints the tax invoice with "Amount due" and turns the table green (**Save** does the same without printing,
   **Save & eBill** sends it on WhatsApp to the mobile in Customer details). The bill number is fixed now. Dishes can still be
   added (the table turns yellow); press Save & Print again and the new total prints under the same number.
4. When the guest pays: tap the green table, choose **Cash**, **UPI**, **Card**, **Due** (pays later) or **Part** (cash + UPI), and
   press **Settle & Save**. The settlement screen shows the total and, for cash, the change to return. The table is blank again
   and the bill goes into the day's sales (sent to Supabase when the internet is on).

Pick Up is paid at once: Save & Print saves the paid bill and prints the bill and the KOT. A Pick Up order kept open with KOT or
Hold needs the guest's name and shows in the Pick Up row of Table View.

The up arrow next to Total opens subtotal, discount, service and packing charge, GST and round off. Customer details holds the
name, mobile, the order comment for the kitchen and the company GST bill. Split bill, Move table, Quick bill, New item and Change
price were taken out so the screen matches Petpooja's basic flow.

## Back button and Exit POS

Once the counter is open, the browser's (or phone's) Back button stays inside the POS, because the website behind it needs the
internet: Back closes an open window, goes from a table's bill to Table View, and on Table View asks "Exit POS?". The only way
out is **Exit POS** (top left), which asks first and says when the laptop is offline. A table on screen keeps its order; a Pick
Up order that was not saved or held is flagged before leaving.

## Kitchen

- Make a kitchen login in Admin, Staff: type an ID such as `kitchen1`, a password, role Kitchen. The kitchen signs in with that ID
  and lands on the **Kitchen display** (`/kitchen/kots`): Pending KOTs oldest first, with Food Ready, Print, sound and auto-print.
- On the counter laptop, the **Kitchen tickets** button opens the same screen in its own window. It reads the tickets straight from
  the laptop, so it works with no internet.
- A kitchen tablet or PC reads the tickets from Supabase, so it needs the internet. With no internet the printed KOT is the
  kitchen's copy; the laptop sends the tickets as soon as the connection is back.

## Without internet

Everything on the counter (floor, orders, KOT, bills, settlement) is kept on the laptop. Open `/kitchen/pos` and `/kitchen/kots`
once while online so the laptop saves the pages. Bills and tickets wait on the laptop ("waiting to send") and go when the
internet returns; sending twice never makes two bills or two tickets.

Kitchen tickets on the server need the database update `supabase/migrations/0042_kitchen_tickets.sql`. Until it is run, the
kitchen screen shows the laptop's tickets only and says so.

## Card and round off

Bills round to the nearest rupee, as on Petpooja: GST is worked out first, then the "Round off" line (between -0.50 and +0.50)
takes the total to a whole rupee. It can be switched off in Admin, Counter and billing. Card is a payment mode next to Cash and UPI.

Both need the database update `supabase/migrations/0043_pos_card_and_round_off.sql` (a `round_off` column on orders, Card in
the counter bill sync). The counter asks the database whether it has them, so until 0043 is run it keeps to Cash, UPI and exact
totals, and nothing breaks if the app is deployed first.
