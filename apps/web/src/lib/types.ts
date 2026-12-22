import type { CakeAnatomy, CakeConfig, CakePreviewSpec, CakeQuote, HomeSection, LocalizedText, OrderStatus, PageDoc, PaymentStatus, SiteDoc, ThemeDoc, BannersDoc, BuilderCatalog } from "@velours/shared";

/** Shapes of the API's JSON responses, as the storefront uses them. */

export interface Media {
  id: string;
  kind: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: LocalizedText | null;
  blur: string | null;
  transparent: boolean;
  sources: { type: string; srcSet: string }[];
  /** Videos only. */
  mime?: string;
}

export interface Category {
  id: string;
  slug: string;
  name: LocalizedText;
  description?: LocalizedText | null;
  image?: Media | null;
  productCount?: number;
}

export interface ProductCard {
  id: string;
  slug: string;
  type: "STANDARD" | "APPETIZER" | "CUSTOM_CAKE" | "GIFT_BOX" | "BUNDLE" | "GIFT_CARD";
  name: LocalizedText;
  subtitle: LocalizedText | null;
  category: { id: string; slug: string; name: LocalizedText } | null;
  priceFromMinor: number;
  salePriceFromMinor: number | null;
  compareAtMinor: number | null;
  hasRange: boolean;
  sizes: { id: string; name: LocalizedText; servings: number | null; priceMinor: number }[];
  flavours: string[];
  anatomy: CakeAnatomy | null;
  servingsText: LocalizedText | null;
  leadTimeHours: number;
  available: boolean;
  lowStock: boolean;
  allergens: string[] | null;
  allergensConfirmed: boolean;
  isFeatured: boolean;
  isSignature: boolean;
  cardStyle: string | null;
  rating: { average: number; count: number } | null;
  image: Media | null;
  hoverImage: Media | null;
  isDemo: boolean;
}

/** What the small buttons on a card need to know. Kept short: it travels with every card. */
export type ProductRef = Pick<ProductCard, "id" | "slug" | "type" | "name" | "available">;

/** What the drawn cakes need to know of a product: this travels to the browser, the rest stays. */
export type CakeSubject = Pick<ProductCard, "id" | "slug" | "name" | "category" | "flavours" | "anatomy" | "image" | "hoverImage">;

export function cakeSubject(p: ProductCard): CakeSubject {
  const { id, slug, name, category, flavours, anatomy, image, hoverImage } = p;
  return { id, slug, name, category, flavours, anatomy, image, hoverImage };
}

export interface ProductDetail extends ProductCard {
  description: LocalizedText | null;
  story: LocalizedText | null;
  discountPercent: number;
  gallery: Media[];
  variants: {
    id: string;
    name: LocalizedText;
    servings: number | null;
    diameterCm: number | null;
    priceMinor: number;
    compareAtMinor: number | null;
    isDefault: boolean;
    inStock: boolean;
  }[];
  optionGroups: {
    id: string;
    key: string;
    name: LocalizedText;
    kind: "SINGLE" | "MULTI";
    required: boolean;
    options: { id: string; name: LocalizedText; priceMinor: number; color: string | null }[];
  }[];
  ingredients: { id: string; name: LocalizedText }[];
  /** What a gift box or package holds; no slug when the thing has no page of its own now. */
  contents?: { slug: string | null; name: LocalizedText; quantity: number; image: Media | null }[];
  mayContain: string[] | null;
  allowInscription: boolean;
  inscriptionMaxLength: number;
  seo: { title?: LocalizedText; description?: LocalizedText } | null;
}

export interface Collection {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText | null;
  kind: string;
  image: Media | null;
  products?: ProductCard[];
}

export interface Review {
  id: string;
  author: string;
  rating: number;
  title: string | null;
  body: string;
  isDemo: boolean;
  createdAt: string;
  product?: { slug: string; name: LocalizedText; image?: Media | null };
}

export interface Bootstrap {
  preview: boolean;
  site: SiteDoc & { logo?: Media | null };
  theme: ThemeDoc;
  banners: BannersDoc & { promotions: { id: string; name: LocalizedText; percentOff: number }[] };
  store: { currency: "ILS"; locales: string[]; defaultLocale: string; timezone: string; demoMode: boolean; demoSite?: boolean };
  tax: { enabled: boolean; ratePercent: number; pricesIncludeTax: boolean; label: LocalizedText };
  checkout: { deliveryEnabled: boolean; pickupEnabled: boolean; guestCheckout: boolean };
  categories: Category[];
  /** The bakery's own wording of interface texts, in this page's language: { "common.addToBag": "…" }. */
  words?: Record<string, string>;
}

/** A scroll scene: a film as pictures, every frame's address in order (computer and phone sizes). */
export interface SceneFrames {
  id: string;
  width: number;
  height: number;
  urls: string[];
  small: string[];
}

export type HomeSectionData = HomeSection & {
  featured?: ProductCard | null;
  poster?: Media | null;
  video?: Media | null;
  frames?: SceneFrames | null;
  collections?: Collection[];
  collection?: { slug: string; name: LocalizedText } | null;
  products?: ProductCard[];
  product?: ProductDetail | ProductCard | null;
  reviews?: Review[];
  media?: Media[];
  mediaItem?: Media | null;
};

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

export interface CartLine {
  id: string;
  productId: string;
  slug: string;
  type: ProductCard["type"];
  name: LocalizedText;
  variantId: string | null;
  variantName: LocalizedText | null;
  image: Media | null;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  promotionMinor: number;
  options: { group: LocalizedText; name: LocalizedText; priceMinor: number }[];
  inscription: string;
  cake: { config: CakeConfig; lines: { name: LocalizedText; amountMinor: number }[]; servings: number } | null;
  capacityUnits: number;
  leadTimeHours: number;
  stockMode: string;
  problem: string | null;
}

export interface Cart {
  id: string | null;
  preferredDay: string | null;
  couponCode: string | null;
  currency: "ILS";
  lines: CartLine[];
  subtotalMinor: number;
  promotionMinor: number;
  coupon: { code: string; discountMinor: number; freeDelivery: boolean } | null;
  couponError: string | null;
  deliveryFeeMinor: number;
  giftCards: { last4: string; appliedMinor: number; balanceMinor: number }[];
  giftCardErrors: string[];
  giftCardMinor: number;
  taxMinor: number;
  taxIncluded: boolean;
  totalMinor: number;
  capacityUnits: number;
  leadTimeHours: number;
  hasProblems: boolean;
  requiresApproval: boolean;
  count: number;
}

export interface CheckoutOptions {
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  guestCheckout: boolean;
  giftMessages: boolean;
  minOrderMinor: number;
  pendingPaymentMinutes: number;
  termsVersion: string;
  pickupAddress: LocalizedText;
  zones: { id: string; name: LocalizedText; cities: string[]; feeMinor: number; freeOverMinor: number | null; minOrderMinor: number; extraLeadHours: number }[];
  payments: { key: string; label: LocalizedText; test: boolean }[];
}

export interface SlotAvailability {
  key: string;
  label: LocalizedText;
  start: string;
  end: string;
  available: boolean;
  reason?: string;
}

export interface DayAvailability {
  day: string;
  open: boolean;
  reason?: string;
  remainingUnits: number;
  slots: SlotAvailability[];
}

export interface Availability {
  leadTimeHours: number;
  capacityUnits: number;
  days: DayAvailability[];
}

export interface Me {
  customer: { id: string; email: string; name: string; locale: string } | null;
}

export type { CakeQuote, BuilderCatalog, CakePreviewSpec, PageDoc };

export interface PublicOrder {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  approvalStatus: string;
  fulfillment: "DELIVERY" | "PICKUP";
  day: string;
  slotLabel: LocalizedText | null;
  address: { recipient?: string; phone?: string; city?: string; street?: string; building?: string; floor?: string; apartment?: string; notes?: string } | null;
  name: string;
  email: string;
  phone: string;
  currency: "ILS";
  subtotalMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  giftCardMinor: number;
  taxMinor: number;
  totalMinor: number;
  refundedMinor: number;
  giftMessage: string;
  createdAt: string;
  expiresAt: string | null;
  trackingToken?: string;
  canPay: boolean;
  items: {
    id: string;
    slug: string;
    type: ProductCard["type"];
    name: LocalizedText;
    variantName: LocalizedText | null;
    options: { group: LocalizedText; name: LocalizedText }[] | null;
    inscription: string;
    quantity: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
    imageUrl: string | null;
  }[];
  events: { type: string; message: string; at: string }[];
}
