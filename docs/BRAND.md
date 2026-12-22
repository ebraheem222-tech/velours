# Velours brand guide

How the store looks, moves and speaks, so new pages, pictures and emails stay consistent with it.
The colours and typefaces below are generated from `packages/shared/src/themes.ts`, the single
source the storefront uses; change them there (or as overrides in the admin), not in CSS.

## Principles

- **The cake is the hero.** Layout, colour and motion exist to show what the bakery makes.
  Pictures are large and calm; text is short.
- **One theatrical moment per page.** The homepage's curtain and cake or the builder's preview carries the
  drama; everything around it stays quiet. Motion answers the visitor (opening, adding to the bag,
  changing a choice) rather than decorating.
- **Three languages as equals.** Arabic and Hebrew read right to left with their own typefaces,
  not a Latin face with borrowed glyphs. Layouts mirror; nothing is designed in English and
  translated afterwards.
- **Honest.** The 3D preview is a plan, not a promise, and says so. Allergen information is shown
  only after someone at the bakery has confirmed it, and the store never claims a certification
  the bakery does not hold.

## Themes

Eight themes, chosen in Admin › Pages and homepage › Theme. A theme is a complete direction: colours,
typefaces for each script, the homepage hero, which product card style each section uses, section
layouts, texture, ornament, button shape, motion and the 3D lighting. The merchant may override
its colours and typefaces; the rest stays together.

Rose Velours and Rose Noir are one design in light and dark. Whichever the merchant publishes, the
visitor can change to the other with the sun and moon button in the header; the choice is kept in a
cookie, and pages arrive from the server already in the right colours.

### Rose Velours (`rose`, light)

Sugar-icing pink and black cherry. Satin curtains open on the cake like a stage, and glaze pours in each flavour's colour.

| Role | Colour |
| --- | --- |
| Page background | `#FDE8ED` |
| Panels and cards | `#FFF6F8` |
| Raised panels | `#F9CBD7` |
| Text | `#3F0A1F` |
| Secondary text | `#7B3350` |
| Rules and borders | `#F1BACA` |
| Buttons and links | `#AE1450` |
| Text on buttons | `#FFF6F8` |
| Badges and alerts | `#D94A78` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Yeseva One | Figtree |
| Arabic | El Messiri | Readex Pro |
| Hebrew | Frank Ruhl Libre | IBM Plex Sans Hebrew |

Heading scale 1.414, weight 400 (Arabic 600). Hero: theatre. Product cards: glaze in lists, for featured and bestsellers, gift for gifts, cinematic for seasonal. Collections: loges; flavours: drops. Texture: none; ornament: none; buttons: pill; entrance: curtain; particles: motes.

#### The idea behind the Rose themes

*Velours* is velvet, and velvet means the theatre. The homepage opens like one: a satin curtain
parts on the cake, standing on a glazed podium in two beams of light. That is the one large idea;
two smaller ones support it and nothing else is added:

- **Poured glaze.** It runs off the stage, down the product cards in each cake's own flavour
  colour, and along the list of flavours.
- **Loges.** Collections are small arched boxes with their own curtains.

Two other directions were considered and set aside: a page built only on poured glaze (too little
structure for a shop) and a pink patisserie box (charming for gifts, narrow for weddings).

The curtain is live cloth (`components/motion/cloth.ts`, WebGL): it opens when the page does, stirs
when the visitor scrolls and gives way to the pointer. Its colours are the `--cloth-*` and `--cord-*`
values in `styles/rose.css`. Still satin takes its place without WebGL or with reduced motion.

"How a cake is made" is a film on the same stage (`three/Film.tsx`): ingredients, melted chocolate,
layers, glaze and decoration, and a slice that is served. Scrolling plays it, forwards and back, on
phones too.

The still satin is drawn by `scripts/draw-drapes.mjs` (`npm run assets:drapes`), about 36 KB per
colour. After changing the Rose colours in the admin, the cloth keeps its original pink: change
`CLOTHS` in that script and run it again.

### Rose Noir (`roseNoir`, dark)

The same stage after dark: black cherry velvet, pink light, and the cake under the beam.

| Role | Colour |
| --- | --- |
| Page background | `#1F0712` |
| Panels and cards | `#2D0C1B` |
| Raised panels | `#451529` |
| Text | `#FFE6ED` |
| Secondary text | `#E0A9BB` |
| Rules and borders | `#5A2239` |
| Buttons and links | `#FF9DB8` |
| Text on buttons | `#2B0614` |
| Badges and alerts | `#FF6F98` |

| Script | Headings | Text |
| --- | --- | --- |
| Latin | Yeseva One | Figtree |
| Arabic | El Messiri | Readex Pro |
| Hebrew | Frank Ruhl Libre | IBM Plex Sans Hebrew |

Heading scale 1.414, weight 400 (Arabic 600). Hero: theatre. Product cards: glaze in lists, for featured and bestsellers, gift for gifts, cinematic for seasonal. Collections: loges; flavours: drops. Texture: grain; ornament: none; buttons: pill; entrance: curtain; particles: motes.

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
| Rose Velours | 14.1:1 | 7.4:1 | 15.5:1 | 6.6:1 | 5.9:1 |
| Rose Noir | 16.2:1 | 9.6:1 | 15.1:1 | 9.5:1 | 9.8:1 |

When overriding a theme's colours in the admin, keep these ratios: check the pair in any WCAG
contrast checker before publishing.

## Typography

- Each theme sets a heading face and a text face per script (tables above). All are from Google
  Fonts, served by the store itself; a browser downloads only the faces of the current theme and
  language.
- Headings follow the theme's modular scale. English headings may be letter-spaced as the theme
  sets; **Arabic and Hebrew are never letter-spaced**, which would break joined letters and
  readability.
- **Arabic sizes are corrected per typeface.** Arabic faces differ widely in how large they look at
  the same setting (Lateef draws at about 60% of Readex Pro). `ARABIC_FIT` in
  `apps/web/src/lib/theme-css.ts` brings them to one apparent size, so any typeface chosen in the
  admin stays readable. Small Arabic text never falls below 15 px (13.5 px for tags).
- Sentence case everywhere: headings, buttons and labels. No capitals-only labels.
- Prices follow each language's own convention: ₪240 in English, 240 ₪ in Arabic and Hebrew,
  always with Western digits. Agorot appear only when an amount has them.

## Product cards

Eleven card styles, each suited to a different section: `editorial`, `floating`, `cinematic`,
`fullbleed`, `minimal`, `ingredient`, `horizontal`, `interactive`, `gift`, `magazine` and `glaze`.
Each theme assigns them to its sections (tables above), so a theme reads consistently from the
homepage to the shop.

One card at a time comes alive: the one the pointer rests on, the one the keyboard reaches or, on
phones, the one in the middle of the screen. A pointer that only passes by sets nothing off. First
glaze in the flavour's colour runs down behind the cake, then a round cake is cut: a slice slides
out and is taken away, and the layers are seen. Leaving closes it quickly, before the next one
opens. At rest a card is quiet: the cake on a plate in a light tone of its own flavour. The cut uses
the store's own pairs of pictures (whole and cross-section from the same camera). Products with the bakery's own photographs turn from the first picture to the
second instead, so give layered cakes a cross-section as their second picture. Names and prices
never move.

## Motion

- Easing, duration, stagger and the entrance style come from the theme (`motion` in each theme).
- The hero shows a picture and keeps it. When the page is idle, its missing slice comes back and is
  cut out again; pressing the cake repeats it. The layers are named beside the cake, each joined to
  its name by a line (`LayerCallouts`), as on the product page and by the signature cake.
- Live 3D runs in the scroll story and in the cake builder. In the Rose themes the story is a film
  that fills the screen, on phones too; in the others it is a small stage, on larger screens only.
- The film is drawn the way fast games are. Each pixel's movement between two pictures (dx, dy) is
  known from its depth and the camera (`three/darkroom.ts`). With it the scene is drawn small and
  completed over several pictures; it is drawn in eight steps spread over as many beats of the screen
  as the device needs; and every picture on the screen is made from the last finished one, moved to
  where the camera is at that moment (`three/Projector.tsx`). So the camera moves at the screen's
  full rate on a laptop too; only what moves in the scene is renewed less often there.
- Before the film starts, everything it will show is prepared in the background, hidden things too
  (`three/prepare.ts`): a graphics driver needs up to a tenth of a second for each new material, and
  the page stood still meanwhile. On computers this happens while the visitor is still at the top.
- Browsers also prepare a program for each new kind of gradient, rounded edge or shadow they paint.
  Once the top of the page is quiet, a faint copy of each section is painted, a few parts at a time
  (`components/motion/Primer.tsx`), so that this does not happen while scrolling. Gradients between
  colours made with `color-mix` take `var(--in)` after their direction: without it they are blended
  in another colour space, which costs a program of its own.
- The bakery's own videos (`components/scene/`) can take the place of the 3D film, stand behind the
  opening scene or fill cinematic scenes between sections. They load a screen ahead, appear over
  their poster once they have a picture (never a black frame), start silent, pause off screen and
  have a pause button. Words over a video sit on a veil the bakery sets. A video that follows the
  scrolling moves towards the page's position a little every beat and asks for a new frame only
  when the last one is on screen, so a slow seek never piles up.
- A scene can also be a film of pictures (scroll frames, `components/scene/FramesPlayer.tsx`), drawn
  on a canvas: fetched coarse to fine (the first and last, then every 16th, 8th…) so it can be
  scrolled at once, the phone size on small screens, and between two frames the next is laid over
  the last in proportion, so it moves at the screen's full rate with a few dozen pictures.
- The homepage is sent with its first screen only; the other sections are drawn on the server and
  fetched three at a time two screens before the visitor reaches them (`home/LazySection.tsx`).
- Nothing moves where nobody sees it: the hero, its curtain and the film stop off screen.
- Scroll effects, cards and page changes are CSS that moves only position and opacity,
  so they stay smooth on phones.
- Phones get the same stage: the searching lights, the sugar dust, fruit and petals drifting around the
  cake, and the camera moving in as the cake goes up the screen. Headings, words and cards there arrive
  in their own time once they are a little way up the screen (`motion/arrivals.ts`): tied to the
  scrolling, their entrance would be over at the lower edge before anyone sees it. Browsers without
  scroll-driven animation (iPhones before iOS 26, Firefox) get everything that way. Without scripts
  everything is simply in place.
- What a pointer sets off by resting on something, a phone plays in the middle of the screen: cards,
  the curtains of the collections, the flavours, one at a time. A thumb brushes the big curtain. Only
  the lean of a card towards the pointer has no counterpart. The film has no cinema bars on phones, where
  its captions stand, and the layers of the hero's cake are a list there.
- Pressing a card carries its cake across to the product page.
- On the product page one picture gives way to the next as a cake would (`product/Turn.tsx`,
  `lib/turn.ts`), in about a second and a half. From the whole cake to the cake cut open, a knife makes
  two cuts and the piece comes out towards the viewer on a cake server; back again, it slides into its
  place. The knife, the server and the piece's way are worked out with the picture's own camera
  (`lib/slice.ts`), so this is for the store's own drawings of round cakes. Every other pair, and the
  3D view, changes under glaze in the cake's own colour that runs down over the one and off the other;
  a picture or a 3D view that is still loading is waited for under it, three seconds at most. The button
  answers at once. Choosing again hurries the change along and ends the waiting, so what comes out is what
  is wanted by then. A message on the cake goes with the piece, and stays beside it until the piece leaves.
  Things that look the same whole and cut open (macarons, boxes) show their picture once.
- Something put in the bag flies there: its cake is lifted off its picture, goes over in a bow, small
  early and on the screen from the top of its bow on (it sets out from behind the edge when its picture
  is scrolled away), and drops into a small wicker basket (`cart/MiniBasket.tsx`,
  `lib/basket.ts`), which gives way and springs back while sugar jumps out. The basket holds the
  visitor's own cakes, the newest in front. It stands beside the title of the bag's panel, under the
  button of the quick view, and empty where the bag is. The one in the header has a cake looking out
  once there is something in it, and hops when the panel closes over something new. The bag itself is
  up to date before any of this begins: nobody waits for it.
- However fast the page is thrown up or down, the film shows whole pictures only, never one stretched to
  where the camera has got to (`three/leash.ts`).
- Visitors whose device asks for reduced motion get none of it; nothing is lost but the movement.
- Never animate prices, totals, form errors or anything a customer must read in a hurry.

## Pictures

- **Products:** one subject, generous space around it, soft directional light matching the
  theme's mood; transparent or plain backgrounds work in every theme. At least 2000 px on the long
  side; the store makes the smaller sizes.
- **Cross-sections** for layered cakes: the cut face lit from the side, so the layers read.
- The store's own drawings (demo products, flavours' ingredients, the podium) share one studio:
  a large soft light from the back left, a fill from the right, a white dome. Photographs lit the
  same way sit well beside them.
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
