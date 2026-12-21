import type { BannersDoc, HomeDoc, SiteDoc, ThemeDoc } from "@velours/shared";

/** What the store shows before the merchant edits anything. Every text exists in all three languages. */
export const DEFAULT_SITE: SiteDoc = {
  storeName: { en: "Velours", ar: "ڤيلور", he: "וֶלוּר" },
  tagline: {
    en: "Cakes and pastries made by hand, layer by layer.",
    ar: "كعكات وحلويات مصنوعة باليد، طبقة فوق طبقة.",
    he: "עוגות ומאפים בעבודת יד, שכבה אחר שכבה.",
  },
  logoMediaId: null,
  contact: { email: "", phone: "", whatsapp: "", address: {}, mapUrl: "" },
  social: { instagram: "", facebook: "", tiktok: "" },
  footerNote: {
    en: "Every cake is made by hand, so yours may differ slightly from the pictures.",
    ar: "كل كعكة تُصنع باليد، لذلك قد تختلف كعكتك قليلًا عن الصور.",
    he: "כל עוגה נעשית בעבודת יד, ולכן שלך עשויה להיות שונה מעט מהתמונות.",
  },
  seo: {
    titleSuffix: "Velours",
    description: {
      en: "Signature cakes, custom celebration cakes, wedding cakes, pastries and gift boxes, made to order.",
      ar: "كعكات مميزة وكعكات مناسبات حسب الطلب وكعكات أعراس وحلويات وعلب هدايا، تُحضّر عند الطلب.",
      he: "עוגות דגל, עוגות חגיגה בהתאמה אישית, עוגות חתונה, מאפים ומארזי מתנה, בהכנה לפי הזמנה.",
    },
    ogImageMediaId: null,
  },
};

export const DEFAULT_THEME: ThemeDoc = { key: "rose", overrides: {} };

export const DEFAULT_BANNERS: BannersDoc = {
  announcement: {
    enabled: true,
    text: {
      en: "Order by noon for cakes two days later. Custom cakes need 48 hours.",
      ar: "اطلب قبل الظهر لتستلم الكعكة بعد يومين. الكعكات حسب الطلب تحتاج 48 ساعة.",
      he: "הזמינו עד הצהריים לעוגה בעוד יומיים. עוגות בהתאמה אישית דורשות 48 שעות.",
    },
    href: "/delivery",
  },
  promos: [],
};

export const DEFAULT_HOME: HomeDoc = {
  sections: [
    {
      id: "hero",
      type: "hero",
      enabled: true,
      headline: {
        en: "Every layer, made in our kitchen.",
        ar: "كل طبقة تُصنع في مطبخنا.",
        he: "כל שכבה נעשית במטבח שלנו.",
      },
      sub: {
        en: "Order a signature cake for the day after tomorrow, or design your own and watch it come together layer by layer.",
        ar: "اطلب كعكة مميزة لبعد غد، أو صمّم كعكتك وشاهدها تكتمل طبقة بعد طبقة.",
        he: "הזמינו עוגת דגל למחרתיים, או עצבו עוגה משלכם וראו אותה נבנית שכבה אחר שכבה.",
      },
      ctaShop: { en: "Shop cakes", ar: "تسوّق الكعكات", he: "לעוגות" },
      ctaCustom: { en: "Design a custom cake", ar: "صمّم كعكتك", he: "עצבו עוגה" },
      featuredProductId: null,
      posterMediaId: null,
      videoMediaId: null,
      videoLayout: "backdrop",
      shade: 35,
    },
    {
      id: "collections",
      type: "collections",
      enabled: true,
      title: { en: "Collections", ar: "المجموعات", he: "קולקציות" },
      intro: {
        en: "Small collections, baked in small batches.",
        ar: "مجموعات صغيرة تُخبز بكميات صغيرة.",
        he: "קולקציות קטנות, נאפות במנות קטנות.",
      },
      collectionIds: [],
    },
    {
      id: "bestsellers",
      type: "bestsellers",
      enabled: true,
      title: { en: "Most ordered this month", ar: "الأكثر طلبًا هذا الشهر", he: "הכי מוזמנות החודש" },
      limit: 6,
    },
    {
      id: "story",
      type: "story",
      enabled: true,
      title: { en: "How a Velours cake is made", ar: "كيف تُصنع كعكة ڤيلور", he: "איך נעשית עוגת וֶלוּר" },
      intro: {
        en: "Scroll to follow one cake from its ingredients to the finished piece.",
        ar: "مرّر لتتابع كعكة واحدة من مكوناتها حتى تكتمل.",
        he: "גללו כדי ללוות עוגה אחת מהמרכיבים ועד היצירה המוגמרת.",
      },
      stages: [
        {
          title: { en: "Ingredients", ar: "المكوّنات", he: "המרכיבים" },
          text: {
            en: "Cocoa, hazelnuts, butter, cream and eggs, weighed by hand every morning.",
            ar: "كاكاو وبندق وزبدة وقشطة وبيض، تُوزن باليد كل صباح.",
            he: "קקאו, אגוזי לוז, חמאה, שמנת וביצים, נשקלים ביד בכל בוקר.",
          },
        },
        {
          title: { en: "Melted chocolate", ar: "الشوكولاتة الذائبة", he: "שוקולד מומס" },
          text: {
            en: "Chocolate is melted slowly and tempered for the glaze.",
            ar: "تُذاب الشوكولاتة ببطء وتُضبط حرارتها من أجل التغطية.",
            he: "השוקולד נמס לאט ומטופל בטמפרור לקראת הציפוי.",
          },
        },
        {
          title: { en: "The layers", ar: "الطبقات", he: "השכבות" },
          text: {
            en: "Sponge, praliné and crémeux are built one layer at a time.",
            ar: "الإسفنج والبرالين والكريمو تُبنى طبقة بعد طبقة.",
            he: "ספוג, פרלין וקרמו נבנים שכבה אחר שכבה.",
          },
        },
        {
          title: { en: "Cream and decoration", ar: "الكريمة والتزيين", he: "קרם וקישוט" },
          text: {
            en: "The glaze closes the cake; fruit, chocolate and gold leaf go on last.",
            ar: "التغطية تُغلق الكعكة، ثم تأتي الفاكهة والشوكولاتة وورق الذهب في النهاية.",
            he: "הציפוי סוגר את העוגה; פירות, שוקולד ועלי זהב מונחים אחרונים.",
          },
        },
        {
          title: { en: "The finished cake", ar: "الكعكة المكتملة", he: "העוגה המוגמרת" },
          text: {
            en: "Boxed by hand and ready for your table.",
            ar: "تُعبّأ باليد وتصبح جاهزة لمائدتك.",
            he: "נארזת ביד ומוכנה לשולחן שלכם.",
          },
        },
      ],
      videoMediaId: null,
      posterMediaId: null,
      videoMode: "scroll",
    },
    {
      id: "flavours",
      type: "flavours",
      enabled: true,
      title: { en: "Find your flavour", ar: "اكتشف نكهتك", he: "מצאו את הטעם שלכם" },
      intro: {
        en: "Pick a flavour to see the cakes made with it. Allergen details come from each recipe card.",
        ar: "اختر نكهة لترى الكعكات المصنوعة منها. تفاصيل مسببات الحساسية مأخوذة من بطاقة وصفة كل كعكة.",
        he: "בחרו טעם כדי לראות את העוגות שמכינים ממנו. פרטי האלרגנים לקוחים מכרטיס המתכון של כל עוגה.",
      },
    },
    {
      id: "signature",
      type: "signature",
      enabled: true,
      title: { en: "The signature cake", ar: "كعكتنا المميزة", he: "עוגת הדגל" },
      body: {
        en: "Seventy per cent chocolate, a hazelnut praliné crunch and a mirror glaze. The cake we are known for.",
        ar: "شوكولاتة سبعين بالمئة وبرالين بندق مقرمش وتغطية لامعة كالمرآة. الكعكة التي نُعرف بها.",
        he: "שוקולד שבעים אחוז, פרלין אגוזי לוז פריך וציפוי מראה. העוגה שבזכותה מכירים אותנו.",
      },
      productId: null,
    },
    {
      id: "seasonal",
      type: "seasonal",
      enabled: true,
      title: { en: "This season", ar: "هذا الموسم", he: "העונה" },
      body: {
        en: "Made while the fruit is at its best, and gone when it is not.",
        ar: "تُصنع حين تكون الفاكهة في أفضل حالاتها، وتختفي حين لا تكون.",
        he: "נעשות כשהפרי במיטבו, ונעלמות כשהוא כבר לא.",
      },
      collectionId: null,
    },
    {
      id: "builder",
      type: "builder",
      enabled: true,
      title: { en: "Build it layer by layer", ar: "ابنِها طبقة بعد طبقة", he: "בנו אותה שכבה אחר שכבה" },
      body: {
        en: "Choose tiers, sponge, filling and finish. The preview turns as you choose and the price updates with every change.",
        ar: "اختر الطبقات والإسفنج والحشوة واللمسة النهائية. المعاينة تدور مع كل اختيار والسعر يتحدث مع كل تغيير.",
        he: "בחרו קומות, ספוג, מילוי וגימור. התצוגה מסתובבת עם כל בחירה והמחיר מתעדכן בכל שינוי.",
      },
    },
    {
      id: "weddings",
      type: "weddings",
      enabled: true,
      title: { en: "Weddings and events", ar: "الأعراس والمناسبات", he: "חתונות ואירועים" },
      body: {
        en: "Tiered cakes, dessert tables and tasting appointments. Tell us the date and we will plan it with you.",
        ar: "كعكات طبقات وطاولات حلويات ومواعيد تذوّق. أخبرنا بالتاريخ وسنخطط معك.",
        he: "עוגות קומות, שולחנות קינוחים ופגישות טעימה. ספרו לנו את התאריך ונתכנן יחד.",
      },
      mediaId: null,
    },
    {
      id: "gifts",
      type: "gifts",
      enabled: true,
      title: { en: "Gift boxes", ar: "علب الهدايا", he: "מארזי מתנה" },
      body: {
        en: "Macarons, chocolates and small cakes, boxed with a handwritten card.",
        ar: "ماكرون وشوكولاتة وكعكات صغيرة، في علبة مع بطاقة مكتوبة باليد.",
        he: "מקרונים, שוקולדים ועוגות קטנות, ארוזים עם כרטיס בכתב יד.",
      },
      collectionId: null,
    },
    {
      id: "atelier",
      type: "atelier",
      enabled: true,
      title: { en: "Our kitchen", ar: "مطبخنا", he: "המטבח שלנו" },
      body: {
        en: "A small team of pastry chefs who start before sunrise. We bake to order, so nothing waits on a shelf.",
        ar: "فريق صغير من الطهاة يبدأ قبل شروق الشمس. نخبز عند الطلب، فلا شيء ينتظر على الرف.",
        he: "צוות קטן של קונדיטורים שמתחיל לפני הזריחה. אנחנו אופים לפי הזמנה, כך ששום דבר לא מחכה על מדף.",
      },
      mediaId: null,
    },
    {
      id: "reviews",
      type: "reviews",
      enabled: true,
      title: { en: "From our customers", ar: "من زبائننا", he: "מהלקוחות שלנו" },
    },
    {
      id: "gallery",
      type: "gallery",
      enabled: true,
      title: { en: "From the counter", ar: "من الواجهة", he: "מהדלפק" },
      handle: "",
      mediaIds: [],
    },
    {
      id: "newsletter",
      type: "newsletter",
      enabled: true,
      title: { en: "Hear about new cakes first", ar: "اعرف بالكعكات الجديدة أولًا", he: "שמעו ראשונים על עוגות חדשות" },
      body: {
        en: "One email when a new collection opens. No more than that.",
        ar: "رسالة واحدة عند افتتاح مجموعة جديدة. لا أكثر.",
        he: "מייל אחד כשנפתחת קולקציה חדשה. לא יותר מזה.",
      },
    },
  ],
};
