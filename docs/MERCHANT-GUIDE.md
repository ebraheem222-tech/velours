# Running the bakery with Velours

For the bakery's owner and staff. The admin is at your store's address followed by `/admin`. It
works in Arabic, Hebrew and English (the language menu at the top of every page), on a computer,
tablet or phone.

## Before you open

Work through this once, in order:

1. **Your account.** Change the password you were given (My account) and switch on two-step
   sign-in: after the password, the admin asks for a 6-digit code from an authenticator app on your
   phone.
2. **Store settings.** The languages offered, order number prefix, tax, the checkout rules and
   terms version, and the notifications you want. Saving settings asks for your password again,
   because some change what customers pay.
3. **Delivery and hours.** Opening hours, closed days, delivery areas (with their cities, fee,
   minimum order and free-delivery threshold), the delivery and pickup times customers can choose,
   and how much the kitchen can make on a normal day.
4. **Ingredients**, then **Products.** Ingredients carry their allergens, so products that use them
   start with the right list (see [Allergens](#allergens)). Replace the demo products with your
   own, or edit them.
5. **Cake builder.** The sizes, tiers, shapes, sponges, fillings, finishes and decorations offered,
   with their prices and which ones cannot be combined.
6. **Pages and homepage.** The store's name and contact details, a theme, your logo and
   pictures, and the pages (about, delivery, terms, privacy, allergens). Then publish.
7. **Switch off demo mode** (Store settings). While it is on, the store shows a notice that
   products, reviews and pictures are examples.
8. **Staff.** Add each person with the smallest role that fits (see [Staff and roles](#staff-and-roles)).
9. **A test order** with the payment provider's test mode: pay it, refund it, and check the emails
   arrive.

## A day in the bakery

**Overview** shows sales, the week ahead in the kitchen, and what is waiting for a decision, such
as custom cake designs to review.

**Kitchen** shows how full each day is. Open a day for:

- the **order sheet**: every item to make, with the customer's choices and notes, printable;
- **tasks** for the team, ticked off as they are done;
- the **ingredient list**: totals worked out from the recipes of confirmed orders (custom cakes and
  products without recipe amounts are listed separately).

You can give a single day a different capacity (a short-staffed day, a holiday rush) or close it.

## Orders

An order moves through these stages. Paying, failing to pay and expiring happen by themselves;
the rest are yours to move, from the order's page.

```
waiting for payment ─▶ paid ─▶ confirmed ─▶ in the kitchen ─▶ ready ─▶ picked up
                        │                                       └──▶ out for delivery ─▶ delivered
                        └─▶ waiting for design approval (custom cakes) ─▶ confirmed
```

- The customer gets an email at each step they care about, and can follow the order on the
  store's tracking page.
- Within "in the kitchen" you can also mark the kitchen stage (baking, filling, decorating,
  packed). It is for the team; customers do not see it.
- **Notes** on an order are for staff only. **Message the customer** sends an email.
- An unpaid order expires by itself after a while and frees its kitchen place. If the payment
  still arrives afterwards, the order is accepted and marked paid, with a note for the team to
  check that day's capacity.
- If the payment for an order **you cancelled** arrives afterwards, it is refunded automatically.

### Custom cakes

A custom cake order waits for a decision before it can be confirmed. Its page shows the design,
the price the store worked out, and any reference photos the customer uploaded (only staff can
see those). You can:

- **Approve** it: the order is confirmed.
- **Ask for changes**, with a note the customer sees.
- **Reject and cancel**, with a note: the order is cancelled and refunded in full (this needs the
  refund permission as well).

The builder tells customers that the 3D preview is a plan: the cake is made by hand, so colours,
proportions and decoration will differ.

### Cancelling and refunding

Cancelling tells the customer, frees the kitchen place and returns stocked items to stock. It
does **not** send money back: refund separately, on the same page. Refunds can be partial (for
example one missing item), are sent through the payment provider, ask for your password, and are
recorded in the order's history. A refund cannot be undone.

## Products

- **Prices and sizes:** each product has one or more sizes, each with its own price.
- **Kitchen and stock:** a product is either *made to order* (limited by the day's kitchen
  capacity; each product says how many units of capacity it uses) or *kept in stock* (a count you
  manage under Stock). Products can also need extra notice, in hours.
- **Pictures** come from Pictures and files. Upload JPEG, PNG, WebP or AVIF photos up to 15 MB;
  the store makes the sizes every screen needs, and removes hidden information such as the
  location a photo was taken.
- A product that is switched off disappears from the store but keeps its order history.

### Allergens

Each product lists the allergens it **contains** and those it **may contain**, from the 14 that
must be declared. They start from the ingredients you set, and then a person has to confirm them:
tick "I checked this list against the recipe and labels". Until someone does, the product shows
as unconfirmed and never matches a "free from" filter. Changing either list clears the
confirmation.

The store never adds a certification (kosher, halal, gluten-free, vegan and so on) by itself. Write
one in a product's description only if the bakery actually holds it.

## Selling

- **Discounts and gift cards:** codes customers type at checkout (a percentage or an amount, with
  an optional minimum order, maximum discount, dates, usage limits, and products or categories
  they apply to), discounts that apply by themselves, and gift
  cards. A gift card's code is shown once, when it is issued: copy it or email it to the recipient
  straight away. Customers can spend a gift card over several orders.
- **Customers:** people with an account, their orders, and whether they agreed to receive news. Guests who
  checked out without an account appear only on their orders.
- **Newsletter:** only addresses that confirmed by email receive campaigns, and every email has a
  one-click unsubscribe link. Downloading the list asks for your password.
- **Reviews** wait until you publish them. Only people who received the product can review it, and
  the stars on the site count published reviews only.
- **Messages:** what customers sent through the contact form, and every email and text the store
  sent, with its status. "Not sent" means that service is not connected yet.

## The website

**Pages and homepage** works with drafts: edit, press Preview to see the draft on the real site
(only signed-in staff see drafts), then Publish. Customers keep seeing the published version until
then. Every text has an Arabic, a Hebrew and an English version: fill in all three before publishing.
Where one is empty, the store shows another language's text instead.

**Theme:** six designs, each with its own colours, typefaces, homepage layout and motion (see
[BRAND.md](BRAND.md)). You can adjust a theme's colours and typefaces; everything else stays
consistent with it. The 3D cake and moving effects appear only on larger screens, and never for
visitors who have asked their device for less motion; everyone else sees still pictures.

## Staff and roles

| Role | Can |
| --- | --- |
| Owner | Everything |
| Store manager | Everything except staff and roles, and store settings |
| Pastry chef | The overview, the kitchen (tasks, kitchen stages, daily limits), approving or questioning custom cake designs, and stock; sees orders and products |
| Baker / decorator | Sees the kitchen, orders and products |
| Customer service | Moves orders along and messages customers; customers, messages and reviews; sees products and the kitchen |
| Delivery | Sees orders and the kitchen |
| Marketing and content | The overview, discounts, gift cards and the newsletter, reviews, page drafts (publishing is for the owner or manager); sees customers and products |

The exact permissions are listed under Staff and roles, where the owner can also make new roles.
Switching a person's access off, or changing their role, signs them out everywhere at once.
Refunds, deleting products, store settings and staff changes ask for the password again, even
when already signed in.

**Security log:** every sensitive change (settings, refunds, staff, roles), who made it and when,
and the devices signed in to the admin.

**Locked out?** After 8 wrong passwords an account locks for 15 minutes. If the owner loses their
password or two-step phone, whoever runs the server can reset it with the staff command
([DEPLOY.md](DEPLOY.md#useful-commands)).
