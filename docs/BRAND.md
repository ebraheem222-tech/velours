# Velours brand guide

How the store looks, moves and speaks, so new pages, pictures and emails stay consistent with it.
The colours and typefaces below are generated from `packages/shared/src/themes.ts`, the single
source the storefront uses; change them there (or as overrides in the admin), not in CSS.

## Principles

- **The cake is the hero.** Layout, colour and motion exist to show what the bakery makes.
  Pictures are large and calm; text is short.
- **One theatrical moment per page.** The homepage's 3D cake or the builder's preview carries the
  drama; everything around it stays quiet. Motion answers the visitor (opening, adding to the bag,
  changing a choice) rather than decorating.
- **Three languages as equals.** Arabic and Hebrew read right to left with their own typefaces,
  not a Latin face with borrowed glyphs. Layouts mirror; nothing is designed in English and
  translated afterwards.
- **Honest.** The 3D preview is a plan, not a promise, and says so. Allergen information is shown
  only after someone at the bakery has confirmed it, and the store never claims a certification
  the bakery does not hold.

## Themes

Six themes, chosen in Admin › Pages and homepage › Theme. A theme is a complete direction: colours,
typefaces for each script, the homepage hero, which product card style each section uses, section
layouts, texture, ornament, button shape, motion and the 3D lighting. The merchant may override
its colours and typefaces; the rest stays together.

### Chocolat Noir (`noir`, dark)

Espresso darkness, warm gold light and cinematic shadows. The cake sits under a single spotlight.

| Role | Colour |
| --- | --- |
| Page background | `#140C08` |
| Panels and cards | `#1E130D` |
| Raised panels | `#2A1B13` |
| Text | `#F1E6D6` |
| Secondary text | `#C2AD94` |
| Rules and borders | `#3E2C21` |
| Buttons and links | `#CFA862` |
| Text on buttons | `#140C08` |
| Badges and alerts | `#B4483E` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Bodoni Moda | Jost |
| Arabic | Reem Kufi | IBM Plex Sans Arabic |
| Hebrew | Frank Ruhl Libre | IBM Plex Sans Hebrew |

Heading scale 1.414, weight 500. Hero: spotlight. Product cards: cinematic in lists, magazine for featured, floating for bestsellers, gift for gifts, fullbleed for seasonal. Collections: filmstrip; flavours: orbit. Texture: grain; ornament: hairline; buttons: solid; entrance: mask; particles: cocoa.

### Parisian Patisserie (`parisian`, light)

Ivory, almond and champagne with dusty pink. A shop-window arch and fine editorial type.

| Role | Colour |
| --- | --- |
| Page background | `#F5EFE6` |
| Panels and cards | `#FBF8F3` |
| Raised panels | `#EADCCB` |
| Text | `#3B2F2C` |
| Secondary text | `#6B5B55` |
| Rules and borders | `#D8C6B4` |
| Buttons and links | `#8A565B` |
| Text on buttons | `#FFFFFF` |
| Badges and alerts | `#D6A9A8` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Bellefair | Jost |
| Arabic | Amiri | IBM Plex Sans Arabic |
| Hebrew | Bellefair | IBM Plex Sans Hebrew |

Heading scale 1.333, weight 400. Hero: vitrine. Product cards: editorial in lists, magazine for featured, minimal for bestsellers, gift for gifts, horizontal for seasonal. Collections: arches; flavours: index. Texture: paper; ornament: hairline; buttons: outline; entrance: fade; particles: sugar.

### Strawberry Atelier (`strawberry`, light)

Strawberry red on pale pink and cream. Organic shapes, fruit cut-outs and a playful rhythm.

| Role | Colour |
| --- | --- |
| Page background | `#FBF0EE` |
| Panels and cards | `#FFFAF8` |
| Raised panels | `#F5D3D6` |
| Text | `#4A0E1A` |
| Secondary text | `#7A3A45` |
| Rules and borders | `#EBC1C6` |
| Buttons and links | `#BF1E31` |
| Text on buttons | `#FFFFFF` |
| Badges and alerts | `#3F6B3A` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Young Serif | Outfit |
| Arabic | Marhey | Readex Pro |
| Hebrew | Suez One | IBM Plex Sans Hebrew |

Heading scale 1.5, weight 400. Hero: composition. Product cards: interactive in lists, floating for featured, ingredient for bestsellers, gift for gifts, fullbleed for seasonal. Collections: blobs; flavours: swatches. Texture: none; ornament: organic; buttons: pill; entrance: bloom; particles: seeds.

### Pistachio Garden (`pistachio`, light)

Pistachio green, muted olive and warm cream. Botanical drawings, natural materials, slow motion.

| Role | Colour |
| --- | --- |
| Page background | `#EFE7D4` |
| Panels and cards | `#F8F3E8` |
| Raised panels | `#DCE0C1` |
| Text | `#27301F` |
| Secondary text | `#545C42` |
| Rules and borders | `#CBC9A9` |
| Buttons and links | `#56613A` |
| Text on buttons | `#FFFFFF` |
| Badges and alerts | `#93A66A` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Gilda Display | Figtree |
| Arabic | Lateef | IBM Plex Sans Arabic |
| Hebrew | Frank Ruhl Libre | IBM Plex Sans Hebrew |

Heading scale 1.333, weight 400. Hero: garden. Product cards: ingredient in lists, horizontal for featured, editorial for bestsellers, gift for gifts, minimal for seasonal. Collections: plinths; flavours: garden. Texture: linen; ornament: botanical; buttons: solid; entrance: rise; particles: pistachio.

### Royal Celebration (`royal`, light)

Cream, champagne gold and burgundy. Symmetry, tall tiered cakes and a ceremonial pace.

| Role | Colour |
| --- | --- |
| Page background | `#F4ECDF` |
| Panels and cards | `#FBF7EF` |
| Raised panels | `#E9D8C5` |
| Text | `#3A0F1A` |
| Secondary text | `#6A3F47` |
| Rules and borders | `#D9C2A2` |
| Buttons and links | `#6B1E2E` |
| Text on buttons | `#FBF7EF` |
| Badges and alerts | `#B38F52` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Marcellus | EB Garamond |
| Arabic | Aref Ruqaa | Amiri |
| Hebrew | Bellefair | Frank Ruhl Libre |

Heading scale 1.414, weight 400. Hero: procession. Product cards: minimal in lists, magazine for featured, floating for bestsellers, gift for gifts, horizontal for seasonal. Collections: tiers; flavours: ribbons. Texture: silk; ornament: filigree; buttons: solid; entrance: curtain; particles: gold.

### Modern Artisan (`artisan`, light)

Warm beige, terracotta and flour-dusted surfaces. A plain grid that lets the bakes speak.

| Role | Colour |
| --- | --- |
| Page background | `#E5DACA` |
| Panels and cards | `#EEE6D9` |
| Raised panels | `#D6C6AE` |
| Text | `#2E2925` |
| Secondary text | `#594F47` |
| Rules and borders | `#C4B39B` |
| Buttons and links | `#963F25` |
| Text on buttons | `#FFFFFF` |
| Badges and alerts | `#6E7C5D` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Familjen Grotesk | Newsreader |
| Arabic | Readex Pro | IBM Plex Sans Arabic |
| Hebrew | IBM Plex Sans Hebrew | IBM Plex Sans Hebrew |

Heading scale 1.25, weight 600. Hero: workbench. Product cards: fullbleed in lists, horizontal for featured, minimal for bestsellers, gift for gifts, editorial for seasonal. Collections: grid; flavours: table. Texture: flour; ornament: stamp; buttons: underline; entrance: cut; particles: flour.

## Contrast

Measured with the WCAG 2.2 formula for every theme. Normal text needs 4.5:1; every pair below
passes, and `packages/shared/src/themes-contrast.test.ts` fails the build if a change breaks one.

| Theme | Text on page | Secondary text on page | Text on panels | Button text on button | Links on page |
| --- | --- | --- | --- | --- | --- |
| Chocolat Noir | 15.7:1 | 8.9:1 | 14.8:1 | 8.7:1 | 8.7:1 |
| Parisian Patisserie | 11.3:1 | 5.6:1 | 12.2:1 | 5.9:1 | 5.2:1 |
| Strawberry Atelier | 13.7:1 | 7.5:1 | 14.8:1 | 6.1:1 | 5.5:1 |
| Pistachio Garden | 11.2:1 | 5.7:1 | 12.4:1 | 6.6:1 | 5.4:1 |
| Royal Celebration | 14.2:1 | 7.4:1 | 15.6:1 | 10.6:1 | 9.7:1 |
| Modern Artisan | 10.4:1 | 5.8:1 | 11.6:1 | 6.9:1 | 5.0:1 |

When overriding a theme's colours in the admin, keep these ratios: check the pair in any WCAG
contrast checker before publishing.

## Typography

- Each theme sets a heading face and a text face per script (tables above). All are from Google
  Fonts, served by the store itself; a browser downloads only the faces of the current theme and
  language.
- Headings follow the theme's modular scale. English headings may be letter-spaced as the theme
  sets; **Arabic and Hebrew are never letter-spaced**, which would break joined letters and
  readability.
- Sentence case everywhere: headings, buttons and labels. No capitals-only labels.
- Prices follow each language's own convention: ₪240 in English, 240 ₪ in Arabic and Hebrew,
  always with Western digits. Agorot appear only when an amount has them.

## Product cards

Ten card styles, each suited to a different section: `editorial`, `floating`, `cinematic`,
`fullbleed`, `minimal`, `ingredient`, `horizontal`, `interactive`, `gift` and `magazine`. Each
theme assigns them to its sections (tables above), so a theme reads consistently from the
homepage to the shop.

## Motion

- Easing, duration, stagger and the entrance style come from the theme (`motion` in each theme).
- The 3D hero and scroll effects run only on larger screens, after the page has loaded. Phones,
  and every visitor whose device asks for reduced motion, see still pictures; nothing is lost but
  the movement.
- Never animate prices, totals, form errors or anything a customer must read in a hurry.

## Pictures

- **Products:** one subject, generous space around it, soft directional light matching the
  theme's mood; transparent or plain backgrounds work in every theme. At least 2000 px on the long
  side; the store makes the smaller sizes.
- **Cross-sections** for layered cakes: the cut face lit from the side, so the layers read.
- Use only photographs the bakery made or has a licence for, never pictures from other bakeries
  (see [ASSETS.md](ASSETS.md)).
- Every picture gets a description (alternative text) saying what is in it: "Chocolate mirror
  glaze cake with gold leaf", not "cake1".

## Voice

The store speaks like a good patissier at the counter: warm, precise, unhurried.

- Name things by what customers know: "bag", "delivery day", "notice needed", not system terms.
- Describe taste and texture plainly ("dark chocolate mousse, hazelnut praliné, a crisp base");
  no superlatives the bakery cannot stand behind.
- Buttons say what happens: "Add to bag", "Pay ₪240" (with the real total).
- Errors say what went wrong and what to do next, without blame: "That date is fully booked.
  Please choose another."
- The same words in every language mean the same thing; translate meaning, not word order.
