# Printing KOTs, bills and invoices at Birch

Short version: keep printing from the browser, with Chrome in kiosk-printing mode, on one 80 mm thermal printer per print point. It needs no installed software, works with the free Vercel and Supabase plans, and is what the kitchen screen and counter already use. Add a small print bridge (QZ Tray) only when one computer has to send tickets to more than one printer.

## What prints where

| Document | Page | Paper |
|---|---|---|
| Kitchen ticket (KOT) | Kitchen screen, printed once when an order is confirmed (Auto-print KOT), or Print KOT | 80 mm (58 mm switch on the screen) |
| Restaurant bill / tax invoice | Kitchen screen, Print bill after Payment received; Counter billing | 80 mm |
| Hotel tax invoice | Admin, Front desk, the guest, Print invoice | A4, or "Receipt size (80 mm)" |
| Quotation | Admin, Quotations, Print or save as PDF | A4 (or PDF to send) |
| Day summary (Z report) | Admin, Day close and GST, Print the day summary | 80 mm |

## The options we looked at

**1. Browser printing with Chrome `--kiosk-printing` (chosen).** The page is laid out for the 80 mm roll in CSS and `window.print()` sends it to the Windows default printer with no dialog. Works with any USB, LAN or Wi-Fi thermal printer that has a Windows driver (the ATPOS AT-302 does). Nothing to install apart from the printer driver, nothing extra to host, and the website can stay on Vercel's free plan because the printing happens on the computer, not on the server. Limits: one printer per Chrome window (the default printer), and no cash-drawer kick or partial-cut commands beyond what the driver does ("cut after each page" in the driver gives one cut per ticket).

**2. WebUSB / Web Serial (direct ESC/POS from the page).** Sends raw ESC/POS bytes, so it can cut paper and open the drawer. But on Windows the printer's own driver holds the USB port, and WebUSB cannot open it until that driver is swapped for WinUSB with a tool like Zadig ([WebZLP notes](https://cellivar.github.io/WebZLP/docs/windows_driver)). After the swap the printer stops working for everything else. Too fragile for a front desk.

**3. Web Bluetooth.** Works only with Bluetooth Low Energy printers, which many cheap receipt printers are not, and pairing is per browser. Not reliable enough for the kitchen.

**4. A local print bridge (QZ Tray, or a small Node app).** Runs on the counter computer; the web page talks to it over a local WebSocket and it sends raw ESC/POS to any named printer, USB or LAN (port 9100) ([QZ Tray getting started](https://www.github.com/qzind/tray/wiki/getting-started), [raw printing](https://github.com/qzind/tray/wiki/Raw)). This is how desktop POS systems route a KOT to the kitchen printer and the bill to the counter printer from one screen. It is free and open source, but silent printing needs a signing certificate on each computer, and it is one more program to keep running.

Vercel cannot print by itself: the server is in a data centre and cannot reach a printer inside the hotel. Every option prints from a device in the building.

## How Petpooja-style KOT routing works, and how to do it here

Restaurant POS systems map each menu category to a kitchen station (main kitchen, bar, tandoor, juice counter) and each station to a printer, so one order prints one ticket per station ([UrbanPiper example](https://help.urbanpiper.com/store-manager/prime-web/print-kot-for-kitchen-stations)).

At Birch today there is one kitchen and one printer, so every KOT goes to it. When a second station is added (a bar or a tandoor with its own printer):

- **Without new software:** put a second device (an old laptop or a mini PC) next to that printer, open the kitchen screen in Chrome kiosk-printing mode, and switch Auto-print KOT on there. This needs a small code change: a station on each category, and the KOT printing only that station's dishes, with one print claim per station instead of per order.
- **With QZ Tray:** keep one counter computer and let it send each station's ticket to that station's LAN printer.

## Setting up a print point (unchanged)

1. Install the printer's Windows driver; connect by USB or LAN; make it the default printer.
2. In the printer preferences choose the 80 mm roll and "cut after each page".
3. Start Chrome with `--kiosk-printing` at the end of the shortcut's target, opening `https://birchrestro.com/kitchen` (or `/kitchen/pos` at the counter).
4. On the kitchen screen of that computer, switch **Auto-print KOT** on.

A4 documents (hotel invoices for companies, quotations) print best from a normal Chrome window to an office printer, or with "Save as PDF" to send by email or WhatsApp. The hotel invoice also has a "Receipt size" button for the 80 mm printer at the desk.
