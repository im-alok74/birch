# Tables, KOT and settlement (Petpooja style)

The counter laptop (`/kitchen/pos`) opens on **Tables**: tables 1 to 30 (change the number in Admin, Counter and billing).

| Colour | Meaning |
| --- | --- |
| White | Free |
| Brown | Running: dishes ordered, bill not printed |
| Gold | Bill printed, waiting for payment |

## The flow

1. Tap a table, tap dishes.
2. **KOT** prints a small kitchen ticket (no prices) for the dishes not sent yet, and returns to the floor. Add more dishes later
   and press KOT again: only the new dishes go, marked "Add-on 1", "Add-on 2" and so on. KOT numbers start at 1 each day.
3. **Print bill** prints the tax invoice with "Amount due" and turns the table gold. The bill number is fixed now. Dishes can
   still be added; press Print bill again and the new total prints under the same number.
4. When the guest pays: open the table, pick Cash, UPI, Cash + UPI or Pay later, press **Settle**. The table is free again and the
   bill goes into the day's sales (sent to Supabase when the internet is on).

Discount, service charge, company GST invoice, split bill and the kitchen note work as on a quick bill and are kept on the table.
**Quick bill** is the old counter screen for takeaway and walk-ins.

## Kitchen

- Make a kitchen login in Admin, Staff: type an ID such as `kitchen1`, a password, role Kitchen. The kitchen signs in with that ID
  and lands on **Kitchen tickets** (`/kitchen/kots`): tickets to cook, oldest first, with Ready, Print, sound and auto-print.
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
