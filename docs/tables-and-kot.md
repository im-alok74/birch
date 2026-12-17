# Tables, KOT and settlement (Petpooja style)

The counter laptop (`/kitchen/pos`) opens on **Tables**: tables 1 to 30 (change the number in Admin, Counter and billing).

The colours and button names follow Petpooja, which the manager already uses.

| Colour | Petpooja name | Meaning |
| --- | --- | --- |
| Dashed outline | Blank table | Free |
| Blue | Running table | Dishes added, nothing sent to the kitchen yet |
| Yellow | Running KOT table | Dishes in the kitchen, bill not printed (or changed since it was printed) |
| Green | Printed table | Bill printed, waiting for payment |

## The flow

1. Tap a table, tap dishes.
2. **KOT & Print** prints a small kitchen ticket (Item and Qty, no prices) for the dishes not sent yet and shows it on the kitchen
   display. **KOT** only sends it to the kitchen display. **Hold** keeps the order without sending it. Add more dishes later and
   press KOT again: only the new dishes go, marked "Add-on 1", "Add-on 2". KOT numbers start at 1 each day.
3. **Save & Print** prints the tax invoice with "Amount due" and turns the table green. The bill number is fixed now. Dishes can
   still be added (the table turns yellow); press Save & Print again and the new total prints under the same number.
4. When the guest pays: tap the green table, pick **Cash**, **UPI**, **Part** (cash + UPI) or **Due** (pay later), type what the
   customer paid to see the change, press **Settle & Save**. The table is blank again and the bill goes into the day's sales
   (sent to Supabase when the internet is on). From the order screen, Settle & Save does the same.

Discount, service charge, company GST invoice, split bill, Move table and the kitchen note are kept on the table.
**Quick bill** is the counter screen for Pick Up and walk-ins (Save & Print, KOT print, eBill on WhatsApp).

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
