# Menu audit: printed menu vs database vs website vs offline POS

Source: `D:\ig reels\Copy of birch hotal menu.pptx` (19 slides, photos of the printed menu plus some typed text).
Checked on 2026-12-01 against the live Supabase database, the live website (birchrestro.com/menu) and the offline POS data source (`/api/pos/menu`).

## Counts

| Where | Items |
|---|---|
| Printed menu (as read from the slides) | **235** |
| Database, total | 261 (231 shown, 30 hidden) |
| Website `/menu` | 231 (same as the database "shown") |
| Offline POS | same source as the website (`getMenu`), so 231 |

Of the 235 printed items: **198 are in the database** (161 with the right price, 37 with a different price) and **37 are missing from the database**.
The database also has **63 items that are not on the printed menu** (33 shown, 30 hidden).

## A. In the database with a different price (37)

| Printed menu | Menu price | Database name | Database price |
|---|---|---|---|
| Tomato Soup | 117 | Tomato Soup | 120 |
| Manchow Soup (veg) | 127 | Manchow Soup Veg | 130 |
| Hot & Sour Soup (veg) | 127 | Hot & Sour Soup Veg | 130 |
| Lemon Coriander Soup (veg) | 127 | Lemon Coriander Soup Veg | 130 |
| Cream of Mushroom Soup | 137 | same | 130 |
| Cream of Broccoli Soup | 137 | same | 150 |
| Manchow Chicken Soup | 147 | Manchow Soup Chicken | 140 |
| Hot & Sour Chicken Soup | 147 | Hot & Sour Soup Chicken | 140 |
| Lemon Coriander Chicken Soup | 147 | Lemon Coriander Soup Chicken | 140 |
| Cream of Chicken Soup | 157 | same | 140 |
| Paya Soup | 207 | same | 209 |
| Greek Salad | 187 | same | 190 |
| Russian Salad | 167 | same | 200 |
| Murgh Afghani (Half 377 / Full 587) | 377 | Chicken Afgani Kabab | Half 337 / Full 587 |
| Murgh Kali Mirch Tikka | 377 | Murgh Kali Mirch Kabab | 357 |
| Stuffed Tangri Kabab | 387 | Murgh Tangari Kabab | 337 |
| Chicken Cheese Seekh Kabab | 387 | Chicken Cheese Sheek Kabab | 347 |
| Mutton Seekh Kabab | 467 | Mutton Sheek Kabab | 437 |
| Paneer Tikka | 257 | same | 237 |
| Paneer Malai Tikka | 277 | Paneer Malai Tikka Kabab | 297 |
| French Fries | 137 | Classic French Fries | 100 |
| Chilli Paneer | 297 | Paneer Chilly | 299 |
| Paneer 65 | 287 | same | 299 |
| Veg Manchurian | 237 | same | 279 |
| Mushroom Chilli | 277 | Mushroom Chilly | 299 |
| Veg Fried Rice | 187 | same | 179 |
| Hakka Noodles | 207 | Veg Hakka Noodles | 199 |
| Schezwan Noodles | 217 | Veg Schezwan Noodles | 219 |
| Chilli Chicken (Bone 277 / Boneless 297) | 277 / 297 | Chicken Chilly | 299 (no sizes) |
| Chicken 65 | 277 | same | 299 |
| Chicken Lollipop | 347 | same | 325 |
| Chicken Drumstick | 347 | same | 299 |
| Crispy Chicken | 377 | same | 309 |
| Chicken Hot Garlic Sauce | 297 | Hot Garlic Chicken | 299 |
| Butter Garlic Chicken | 297 | same | 299 |
| Schezwan Lollipop | 367 | same | 350 |
| Chicken Manchurian | 267 | same | 269 |

## B. Printed menu items that are not in the database (37)

- Veg Soups: Sweet Corn Soup 127. Non-Veg Soups: Sweet Corn Chicken Soup 147.
- Salads: Pasta Salad 167, Fruit Salad 167.
- Tandoor Non-Veg: Murgh Tikka 357, Murgh Lahsuni Tikka 377, Murgh Malai Tikka 377, Tandoori Chicken (Half 299 / Full 499), Leg Kabab (Half 209 / Full 399), Chicken Pahadi Kabab 377, Chicken Angara Kabab 357, Fish Fingers 297, Fish Malai Tikka 347, Fish & Chips 297.
- Tandoor Veg: Dahi Kabab 267, Hara Bhara Kabab 257, Tandoori Soya Chaap 297, Tandoori Malai Soya Chaap 297, Paneer Haryali 287, Multani Mushroom Tikka 287, Mushroom Kurkure 307, Corn Matar Tikki (Special) 277.
- Veg Starters: Spring Rolls 237, Cheesy Balls 237, Baby Corn Chilli 257, Crispy Baby Corn 257, Corn Salt & Pepper 247, Honey Chilli Potato 197, Gobi Manchurian 197.
- Veg Noodles & Rice: Schezwan Fried Rice 197.
- Non-Veg Starters: Paper Chicken 377, Fish Chilli 287.
- Non-Veg Noodles & Rice: Egg Fried Rice 187, Chicken Fried Rice 207, Chicken Schezwan Fried Rice 217, Chicken Hakka Noodles 217, Chicken Schezwan Noodles 227.

## C. Pizzas (18)

The printed menu has only **Medium (6 pcs)** and **Large (8 pcs)**. Those prices match the database for all 18 pizzas.
The database also has a **Small (4 pcs)** size that is not on the menu, and the "from" price on the website is the Small price (for example Margherita shows "from 210" while the menu starts at 275).

## D. In the database but not on the printed menu (63)

Shown (33): Paneer Achari Tikka, Paneer Pahadi Kabab, Peshawari Paneer Tikka, Mushroom Tikka, Veg Sheek Kabab, Chicken Black Pepper, Honey Chilly Chicken, Murgh Achari Tikka, Murgh Peshawari Kabab, Peri Peri Fries, Veg Cutlets, Garlic Bread, Masala Corn, Veg Cheese Loaded Fries, Chicken Cutlets, Loaded Fries Chicken, Cheese Loaded Fries Chicken, Dynamite Shrimp, Clear Soup Chicken, BBQ Paneer Salad, Paneer Sizzler, Veg Sizzler, Grilled Chicken Sizzler, and the 10 Breakfast items.
Hidden (30): already hidden from guests (7 non-veg starters such as Korean Crispy Fried Chicken and Dragon Chicken, 2 quick bites, 9 salads, 12 sizzlers and rice bowls).

## E. Matches (161)

Hot Beverages (9), Alternate Drinks (4), Mocktails (11), Shakes (8), all Main Course (Vegetables & Kofta 13, Paneer 9, Egg & Chicken 13, Fish & Mutton 6), Biryani (8), Dal (4), Rice & Pulao (6), Breads (6, with all sizes), South Indian (9), Raita & Papad (5), Desserts (3), Ice Cream (6), Burgers (8), Sandwiches & Subs (10), Momos (3), Pizza Medium and Large prices (18), Cheese Burst add-on (Medium 180 / Large 200), and a few others.

## Things I could not read with certainty

- Cream of Chicken Soup 157 and Paya Soup 207: the two prices are typed on the slide without a clear pairing; I paired them in order.
- Non-Veg Noodles & Rice: only Egg Fried Rice is visible in the photo; the four chicken items are typed text. There may be more rows hidden under the heading strip.
- Diet Coke 300 ml / 500 ml is printed as "MRP" (no price); the database has it at 0, which matches how staff enter the price at billing.

## Applied on 2026-12-01

The 37 price/name fixes, the 37 missing items and the pizza Small-size removal are applied to the live database (migration 0036). A copy of the old items and sizes is in the database schema `backup` (`items_20261201`, `item_variants_20261201`).
Re-check after the change: all 235 printed items now match the database by name, price and sizes. The database has 298 items (268 shown); the 63 items that are not on the printed menu were left as they were.

## Extras hidden on 2026-12-01

All 63 items that are not on the printed menu are now hidden (not deleted). Guests, the website and the counter billing screen no longer show them. To bring one back, turn off "Hidden" for it in Admin > Menu.
