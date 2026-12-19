import type { PageDoc, PageSlug } from "@velours/shared";
import { t } from "./seed-data";

/**
 * Starting text for the information pages. Policies describe how this software actually handles
 * data and orders; the merchant should have them reviewed for their own business before launch.
 */
export const PAGES: Record<PageSlug, PageDoc> = {
  about: {
    title: t("About Velours", "عن ڤيلور", "על ולור"),
    intro: t(
      "A small patisserie kitchen where every cake is assembled by hand, a few hours before it leaves.",
      "مطبخ حلويات صغير تُركَّب فيه كل كعكة يدويًا قبل ساعات من خروجها.",
      "מטבח קונדיטוריה קטן שבו כל עוגה מורכבת ביד, כמה שעות לפני שהיא יוצאת.",
    ),
    blocks: [
      {
        type: "text",
        title: t("What we make", "ما نصنعه", "מה אנחנו מכינים"),
        body: t(
          "French entremets, layer cakes, cheesecakes and the Arabic sweets we grew up with. We bake in small batches, which is why most cakes need a day or two of notice.",
          "أنتريميه فرنسية وكعكات طبقات وتشيز كيك، والحلويات العربية التي كبرنا عليها. نخبز بكميات صغيرة، ولهذا تحتاج معظم الكعكات إلى يوم أو يومين من الحجز المسبق.",
          "אנטרמה צרפתיים, עוגות שכבות, עוגות גבינה והמתוקים הערביים שגדלנו עליהם. אנחנו אופים בכמויות קטנות, ולכן רוב העוגות צריכות יום או יומיים של הזמנה מראש.",
        ),
      },
      {
        type: "steps",
        title: t("How an order moves through the kitchen", "كيف يمر الطلب في المطبخ", "איך הזמנה עוברת במטבח"),
        items: [
          { title: t("Bake", "الخَبز", "אפייה"), text: t("Sponges and bases are baked the day before.", "يُخبز الإسفنج والقواعد في اليوم السابق.", "ספוגים ובסיסים נאפים יום קודם.") },
          { title: t("Fill", "الحشو", "מילוי"), text: t("Creams, confits and mousses are made fresh and layered.", "تُحضَّر الكريمات والكونفي والموس طازجة وتُرتَّب في طبقات.", "קרמים, קונפי ומוסים מוכנים טריים ומסודרים בשכבות.") },
          { title: t("Finish", "التغطية", "גימור"), text: t("Glaze, velvet or buttercream, then decoration.", "تغطية لامعة أو مخملية أو كريمة زبدة، ثم التزيين.", "ציפוי מראה, קטיפה או קרם חמאה, ואז קישוט.") },
          { title: t("Pack", "التغليف", "אריזה"), text: t("Boxed cold, with a card if you asked for one.", "تُعبأ باردة، مع بطاقة إن طلبتها.", "נארזת קרה, עם כרטיס אם ביקשתם.") },
        ],
      },
    ],
    seo: { title: t("About us", "من نحن", "אודות"), description: t("A small patisserie kitchen.", "مطبخ حلويات صغير.", "מטבח קונדיטוריה קטן.") },
  },
  faq: {
    title: t("Questions", "أسئلة شائعة", "שאלות נפוצות"),
    intro: t("What people ask us most.", "أكثر ما يسألنا عنه الناس.", "מה ששואלים אותנו הכי הרבה."),
    blocks: [
      {
        type: "faq",
        items: [
          {
            q: t("How far ahead should I order?", "كم يومًا قبل الموعد يجب أن أطلب؟", "כמה זמן מראש צריך להזמין?"),
            a: t(
              "Cookies and brownies: the same day. Most cakes: two days. Custom cakes: from two days, more for tiered cakes. Wedding cakes: two weeks. The calendar at checkout only shows dates we can still make.",
              "الكوكيز والبراونيز: في اليوم نفسه. معظم الكعكات: يومان. الكعكات حسب الطلب: من يومين وأكثر للطوابق. كعكات الأعراس: أسبوعان. لا يعرض التقويم عند الدفع إلا المواعيد التي ما زال بإمكاننا تحضيرها.",
              "עוגיות ובראוניז: באותו יום. רוב העוגות: יומיים. עוגות בהתאמה אישית: מיומיים, יותר לעוגות קומות. עוגות חתונה: שבועיים. לוח השנה בקופה מציג רק תאריכים שעוד אפשר להכין בהם.",
            ),
          },
          {
            q: t("Do you list allergens?", "هل تذكرون مسببات الحساسية؟", "האם אתם מציינים אלרגנים?"),
            a: t(
              "Each product page shows the allergens in its recipe once our kitchen has checked them. Everything is made in one kitchen that handles nuts, gluten, milk, eggs and sesame, so we cannot promise any product is free of traces. If an allergy is serious, call us before ordering.",
              "تعرض صفحة كل منتج مسببات الحساسية في وصفته بعد أن يراجعها مطبخنا. نصنع كل شيء في مطبخ واحد يتعامل مع المكسرات والغلوتين والحليب والبيض والسمسم، لذلك لا نستطيع أن نضمن خلو أي منتج من الآثار. إن كانت الحساسية شديدة فاتصل بنا قبل الطلب.",
              "בעמוד של כל מוצר מופיעים האלרגנים שבמתכון אחרי שהמטבח שלנו בדק אותם. הכול מוכן במטבח אחד שעובד עם אגוזים, גלוטן, חלב, ביצים ושומשום, ולכן איננו יכולים להבטיח שמוצר כלשהו נקי משאריות. אם האלרגיה חמורה, התקשרו אלינו לפני ההזמנה.",
            ),
          },
          {
            q: t("Will my custom cake look exactly like the 3D preview?", "هل ستبدو كعكتي تمامًا كالمعاينة ثلاثية الأبعاد؟", "האם העוגה שלי תיראה בדיוק כמו התצוגה בתלת־ממד?"),
            a: t(
              "No. The preview shows your choices of shape, layers, colours and decorations so you can plan, but every cake is finished by hand, so colours, proportions and decoration placement will differ. Our pastry chef reviews each design and contacts you if something needs to change.",
              "لا. تعرض المعاينة اختياراتك من الشكل والطبقات والألوان والزينة لتساعدك على التخطيط، لكن كل كعكة تُنجز يدويًا، لذلك ستختلف الألوان والنسب ومواضع الزينة. يراجع الشيف كل تصميم ويتواصل معك إن احتاج شيء إلى تغيير.",
              "לא. התצוגה מראה את הבחירות שלכם בצורה, בשכבות, בצבעים ובקישוטים כדי לעזור לתכנן, אבל כל עוגה מוגמרת ביד, ולכן הצבעים, הפרופורציות ומיקום הקישוטים יהיו שונים. הקונדיטור בודק כל עיצוב ויוצר קשר אם צריך לשנות משהו.",
            ),
          },
          {
            q: t("Can I change or cancel an order?", "هل يمكنني تعديل الطلب أو إلغاؤه؟", "אפשר לשנות או לבטל הזמנה?"),
            a: t(
              "Contact us at least 72 hours before your delivery or pickup time and we will change or cancel it with a full refund. After that the ingredients are already bought and work has started.",
              "تواصل معنا قبل 72 ساعة على الأقل من موعد التوصيل أو الاستلام وسنعدّل الطلب أو نلغيه مع استرداد كامل. بعد ذلك تكون المكونات قد اشتُريت وبدأ العمل.",
              "פנו אלינו לפחות 72 שעות לפני מועד המשלוח או האיסוף ונשנה או נבטל עם החזר מלא. אחרי זה חומרי הגלם כבר נקנו והעבודה התחילה.",
            ),
          },
          {
            q: t("How do you keep cakes cold on the way?", "كيف تحافظون على برودة الكعكات في الطريق؟", "איך העוגות נשמרות קרות בדרך?"),
            a: t(
              "Cakes travel in a cooled van and leave the kitchen as close to your time slot as we can manage. Put it in the fridge when it arrives; take it out 20 minutes before serving.",
              "تُنقل الكعكات في سيارة مبردة وتخرج من المطبخ في أقرب وقت ممكن من موعدك. ضعها في الثلاجة عند وصولها وأخرجها قبل التقديم بعشرين دقيقة.",
              "העוגות נוסעות ברכב מקורר ויוצאות מהמטבח קרוב ככל האפשר לחלון הזמן שלכם. הכניסו למקרר כשהיא מגיעה והוציאו 20 דקות לפני ההגשה.",
            ),
          },
        ],
      },
    ],
    seo: { title: t("Questions", "أسئلة شائعة", "שאלות נפוצות"), description: t("Ordering, allergens, delivery and custom cakes.", "الطلب ومسببات الحساسية والتوصيل والكعكات حسب الطلب.", "הזמנות, אלרגנים, משלוחים ועוגות בהתאמה אישית.") },
  },
  delivery: {
    title: t("Delivery and pickup", "التوصيل والاستلام", "משלוח ואיסוף"),
    intro: t(
      "We deliver in cooled vans to the areas below, or you can collect from our kitchen.",
      "نوصّل بسيارات مبردة إلى المناطق أدناه، أو يمكنك الاستلام من مطبخنا.",
      "אנחנו משלחים ברכבים מקוררים לאזורים שלמטה, או שאפשר לאסוף מהמטבח שלנו.",
    ),
    blocks: [
      {
        type: "text",
        title: t("Areas and fees", "المناطق والرسوم", "אזורים ועלויות"),
        body: t(
          "The delivery fee and minimum order depend on the area and are shown at checkout as soon as you enter your city. Larger orders travel free in each area above a set amount.",
          "تعتمد رسوم التوصيل والحد الأدنى للطلب على المنطقة، وتظهر عند الدفع بمجرد إدخال مدينتك. الطلبات الأكبر توصَّل مجانًا فوق مبلغ محدد في كل منطقة.",
          "דמי המשלוח וסכום ההזמנה המינימלי תלויים באזור ומוצגים בקופה ברגע שמזינים עיר. הזמנות גדולות נשלחות בחינם מעל סכום מסוים בכל אזור.",
        ),
      },
      {
        type: "text",
        title: t("Time slots", "مواعيد التوصيل", "חלונות זמן"),
        body: t(
          "Choose a morning, afternoon or evening window. On Fridays we only offer pickup until early afternoon, and we are closed on Saturdays.",
          "اختر فترة صباحية أو ظهرية أو مسائية. يوم الجمعة نوفر الاستلام فقط حتى بعد الظهر بقليل، ونغلق يوم السبت.",
          "בחרו חלון בוקר, צהריים או ערב. בימי שישי יש איסוף בלבד עד שעות הצהריים, ובשבת אנחנו סגורים.",
        ),
      },
      {
        type: "notice",
        body: t(
          "Someone needs to be there to receive the cake. If nobody answers, the driver will call you and wait up to 15 minutes.",
          "يجب أن يكون هناك من يستلم الكعكة. إن لم يجب أحد، سيتصل بك السائق وينتظر حتى 15 دقيقة.",
          "מישהו צריך להיות שם כדי לקבל את העוגה. אם אף אחד לא עונה, הנהג יתקשר ויחכה עד 15 דקות.",
        ),
      },
    ],
    seo: { title: t("Delivery and pickup", "التوصيل والاستلام", "משלוח ואיסוף"), description: t("Areas, fees and time slots.", "المناطق والرسوم والمواعيد.", "אזורים, עלויות וחלונות זמן.") },
  },
  privacy: {
    title: t("Privacy", "الخصوصية", "פרטיות"),
    intro: t(
      "What we collect when you order, why, and what you can ask us to do with it.",
      "ما نجمعه عند الطلب، ولماذا، وما يمكنك أن تطلبه منا بشأنه.",
      "מה אנחנו אוספים כשאתם מזמינים, למה, ומה אפשר לבקש מאיתנו לעשות עם זה.",
    ),
    blocks: [
      {
        type: "text",
        title: t("What we collect", "ما نجمعه", "מה אנחנו אוספים"),
        body: t(
          "Your name, email and phone number, the delivery address when you choose delivery, what you ordered and any message for the card. If you create an account we also keep your saved addresses, wishlist and cake designs. A reference photo you upload for a custom cake is visible only to our staff.",
          "اسمك وبريدك الإلكتروني ورقم هاتفك، وعنوان التوصيل عند اختيار التوصيل، وما طلبته وأي رسالة للبطاقة. إذا أنشأت حسابًا نحتفظ أيضًا بعناوينك المحفوظة وقائمة الأمنيات وتصاميم الكعكات. الصورة المرجعية التي ترفعها لكعكة حسب الطلب لا يراها إلا فريقنا.",
          "השם, האימייל ומספר הטלפון שלכם, כתובת המשלוח כשבוחרים משלוח, מה הזמנתם וכל הודעה לכרטיס. אם פותחים חשבון אנחנו שומרים גם כתובות, רשימת משאלות ועיצובי עוגות. תמונת השראה שאתם מעלים לעוגה בהתאמה אישית גלויה רק לצוות שלנו.",
        ),
      },
      {
        type: "text",
        title: t("Payments", "المدفوعات", "תשלומים"),
        body: t(
          "Card payments are taken on our payment provider's secure page. We never see or store your card number; we only receive a confirmation that the payment succeeded.",
          "تُدفع البطاقات على صفحة آمنة لدى مزوّد الدفع. لا نرى رقم بطاقتك ولا نحفظه أبدًا، بل نتلقى فقط تأكيدًا بنجاح الدفع.",
          "תשלומי אשראי מתבצעים בעמוד המאובטח של ספק התשלומים. איננו רואים או שומרים את מספר הכרטיס; אנחנו מקבלים רק אישור שהתשלום עבר.",
        ),
      },
      {
        type: "text",
        title: t("Cookies", "ملفات تعريف الارتباط", "עוגיות דפדפן"),
        body: t(
          "We use three cookies, all needed for the shop to work: one keeps your bag, one keeps you signed in, and one keeps staff signed in to the admin. We do not use advertising or tracking cookies.",
          "نستخدم ثلاثة ملفات تعريف ارتباط ضرورية لعمل المتجر: واحد يحفظ سلتك، وواحد يبقيك مسجّل الدخول، وواحد لدخول الفريق إلى لوحة الإدارة. لا نستخدم ملفات إعلانية أو للتتبّع.",
          "אנחנו משתמשים בשלוש עוגיות, כולן נחוצות לפעולת החנות: אחת שומרת את הסל, אחת משאירה אתכם מחוברים, ואחת משאירה את הצוות מחובר לניהול. איננו משתמשים בעוגיות פרסום או מעקב.",
        ),
      },
      {
        type: "text",
        title: t("Emails", "الرسائل", "מיילים"),
        body: t(
          "We email you about your order. We send the newsletter only if you subscribed and confirmed by email, and every newsletter has a link to leave.",
          "نراسلك بشأن طلبك. لا نرسل النشرة البريدية إلا إذا اشتركت وأكدت ذلك عبر البريد، وفي كل نشرة رابط لإلغاء الاشتراك.",
          "אנחנו שולחים מיילים לגבי ההזמנה. את הניוזלטר נשלח רק אם נרשמתם ואישרתם במייל, ובכל ניוזלטר יש קישור להסרה.",
        ),
      },
      {
        type: "text",
        title: t("Your choices", "خياراتك", "הבחירות שלכם"),
        body: t(
          "You can see and edit your details in your account, and close the account there, which erases your personal details. We keep order records that tax law requires. For anything else, write to us using the contact page.",
          "يمكنك رؤية بياناتك وتعديلها في حسابك، وإغلاق الحساب من هناك، ما يمحو بياناتك الشخصية. نحتفظ بسجلات الطلبات التي يتطلبها قانون الضرائب. لأي أمر آخر، راسلنا من صفحة التواصل.",
          "אפשר לראות ולערוך את הפרטים בחשבון, ולסגור שם את החשבון, מה שמוחק את הפרטים האישיים. אנחנו שומרים רשומות הזמנה שחוק המס מחייב. לכל דבר אחר, כתבו לנו דרך עמוד יצירת הקשר.",
        ),
      },
    ],
    seo: { title: t("Privacy", "الخصوصية", "פרטיות"), description: t("How we handle your details.", "كيف نتعامل مع بياناتك.", "איך אנחנו מטפלים בפרטים שלכם.") },
  },
  terms: {
    title: t("Terms of sale", "شروط البيع", "תנאי מכירה"),
    intro: t("The rules for ordering from us.", "قواعد الطلب منا.", "הכללים להזמנה מאיתנו."),
    blocks: [
      {
        type: "text",
        title: t("Prices and payment", "الأسعار والدفع", "מחירים ותשלום"),
        body: t(
          "Prices are shown in shekels. The total, including delivery, is shown before you pay. An order is confirmed once payment succeeds; unpaid orders are released after 30 minutes.",
          "تُعرض الأسعار بالشيكل. يظهر المجموع شاملًا التوصيل قبل الدفع. يُؤكَّد الطلب عند نجاح الدفع، وتُلغى الطلبات غير المدفوعة بعد 30 دقيقة.",
          "המחירים מוצגים בשקלים. הסכום הכולל, כולל משלוח, מוצג לפני התשלום. הזמנה מאושרת כשהתשלום עובר; הזמנות שלא שולמו משתחררות אחרי 30 דקות.",
        ),
      },
      {
        type: "text",
        title: t("Custom cakes", "الكعكات حسب الطلب", "עוגות בהתאמה אישית"),
        body: t(
          "Custom designs are reviewed by our pastry chef after payment. If we cannot make a design, we suggest a change; if we cannot agree, we refund you in full. The 3D preview is a guide, and the finished cake will differ because it is made by hand.",
          "يراجع الشيف التصاميم الخاصة بعد الدفع. إن لم نستطع تنفيذ تصميم ما نقترح تعديلًا، وإن لم نتفق نعيد المبلغ كاملًا. المعاينة ثلاثية الأبعاد للإرشاد فقط، وستختلف الكعكة النهائية لأنها مصنوعة يدويًا.",
          "עיצובים אישיים נבדקים על ידי הקונדיטור אחרי התשלום. אם לא נוכל להכין עיצוב, נציע שינוי; אם לא נגיע להסכמה, נחזיר את מלוא הסכום. התצוגה בתלת־ממד היא הכוונה בלבד, והעוגה המוגמרת תהיה שונה כי היא עבודת יד.",
        ),
      },
      {
        type: "text",
        title: t("Changes and cancellations", "التعديل والإلغاء", "שינויים וביטולים"),
        body: t(
          "Our products are perishable and made for your date. You can change or cancel free of charge up to 72 hours before delivery or pickup. After that we cannot refund, except when something is wrong with the order.",
          "منتجاتنا قابلة للتلف ومصنوعة لموعدك. يمكنك التعديل أو الإلغاء مجانًا حتى 72 ساعة قبل التوصيل أو الاستلام. بعد ذلك لا نستطيع الاسترداد إلا إذا كان هناك خطأ في الطلب.",
          "המוצרים שלנו מתכלים ומוכנים לתאריך שלכם. אפשר לשנות או לבטל ללא עלות עד 72 שעות לפני המשלוח או האיסוף. אחרי זה לא נוכל להחזיר כסף, אלא אם משהו בהזמנה לא תקין.",
        ),
      },
      {
        type: "text",
        title: t("If something is wrong", "إن كان هناك خطأ", "אם משהו לא בסדר"),
        body: t(
          "Tell us the same day with a photo. We will remake the item or refund it.",
          "أخبرنا في اليوم نفسه مع صورة، وسنعيد تحضير المنتج أو نعيد ثمنه.",
          "ספרו לנו באותו יום עם תמונה, ונכין מחדש או נחזיר את הכסף.",
        ),
      },
    ],
    seo: { title: t("Terms of sale", "شروط البيع", "תנאי מכירה"), description: t("Payment, custom cakes and cancellations.", "الدفع والكعكات حسب الطلب والإلغاء.", "תשלום, עוגות אישיות וביטולים.") },
  },
  accessibility: {
    title: t("Accessibility", "إمكانية الوصول", "נגישות"),
    intro: t(
      "We want everyone to be able to order from this site, whatever device or assistive technology they use.",
      "نريد أن يتمكن الجميع من الطلب من هذا الموقع مهما كان الجهاز أو التقنية المساعدة التي يستخدمونها.",
      "אנחנו רוצים שכולם יוכלו להזמין באתר הזה, בכל מכשיר ובכל טכנולוגיה מסייעת.",
    ),
    blocks: [
      {
        type: "text",
        title: t("What the site supports", "ما يدعمه الموقع", "מה האתר תומך בו"),
        body: t(
          "The whole purchase can be completed with a keyboard. Images have text descriptions, form errors are announced, text meets contrast guidelines, and the site follows your device's reduced-motion setting by replacing animations with still images. Arabic and Hebrew are laid out right to left.",
          "يمكن إتمام الشراء كاملًا بلوحة المفاتيح. للصور أوصاف نصية، وتُعلَن أخطاء النماذج، ويحقق النص إرشادات التباين، ويتبع الموقع إعداد تقليل الحركة في جهازك فيستبدل الرسوم المتحركة بصور ثابتة. تُعرض العربية والعبرية من اليمين إلى اليسار.",
          "אפשר להשלים את כל הרכישה עם מקלדת. לתמונות יש תיאור טקסטואלי, שגיאות בטפסים מוכרזות, הטקסט עומד בהנחיות הניגודיות, והאתר מכבד את הגדרת הפחתת התנועה במכשיר ומחליף אנימציות בתמונות סטטיות. ערבית ועברית מוצגות מימין לשמאל.",
        ),
      },
      {
        type: "text",
        title: t("Tell us about a problem", "أخبرنا عن مشكلة", "ספרו לנו על בעיה"),
        body: t(
          "If something on the site does not work for you, write to us through the contact page or call us. We will help you complete your order by phone in the meantime.",
          "إن لم يعمل شيء في الموقع معك، راسلنا من صفحة التواصل أو اتصل بنا، وسنساعدك على إتمام طلبك بالهاتف في الأثناء.",
          "אם משהו באתר לא עובד עבורכם, כתבו לנו דרך עמוד יצירת הקשר או התקשרו. בינתיים נעזור לכם להשלים את ההזמנה בטלפון.",
        ),
      },
    ],
    seo: { title: t("Accessibility", "إمكانية الوصول", "נגישות"), description: t("Accessibility statement.", "بيان إمكانية الوصول.", "הצהרת נגישות.") },
  },
  weddings: {
    title: t("Wedding cakes", "كعكات الأعراس", "עוגות חתונה"),
    intro: t(
      "We make a small number of wedding cakes each month, so we can give each one the time it needs.",
      "نصنع عددًا قليلًا من كعكات الأعراس كل شهر، لنمنح كل واحدة الوقت الذي تحتاجه.",
      "אנחנו מכינים מספר קטן של עוגות חתונה בכל חודש, כדי לתת לכל אחת את הזמן שהיא צריכה.",
    ),
    blocks: [
      {
        type: "steps",
        title: t("How it works", "كيف يتم الأمر", "איך זה עובד"),
        items: [
          { title: t("Send a request", "أرسل طلبًا", "שלחו בקשה"), text: t("Tell us the date, the venue and roughly how many guests.", "أخبرنا بالتاريخ والقاعة وعدد الضيوف التقريبي.", "ספרו לנו על התאריך, האולם ומספר האורחים המשוער.") },
          { title: t("Tasting", "التذوق", "טעימה"), text: t("Come to the kitchen and taste four flavours with us.", "تعال إلى المطبخ وتذوّق أربع نكهات معنا.", "בואו למטבח וטעמו איתנו ארבעה טעמים.") },
          { title: t("Design", "التصميم", "עיצוב"), text: t("We sketch the cake and send a written quote.", "نرسم الكعكة ونرسل عرض سعر مكتوبًا.", "אנחנו משרטטים את העוגה ושולחים הצעת מחיר בכתב.") },
          { title: t("On the day", "يوم الحفل", "ביום האירוע"), text: t("We deliver and set up the cake at the venue.", "نوصّل الكعكة ونجهّزها في القاعة.", "אנחנו מביאים ומציבים את העוגה באולם.") },
        ],
      },
    ],
    seo: { title: t("Wedding cakes", "كعكات الأعراس", "עוגות חתונה"), description: t("Tiered wedding cakes, planned with you.", "كعكات أعراس بطوابق نخطط لها معك.", "עוגות חתונה בקומות שמתוכננות איתכם.") },
  },
  events: {
    title: t("Events and catering", "المناسبات والضيافة", "אירועים וקייטרינג"),
    intro: t(
      "Dessert tables for engagements, company events and family evenings, from 30 guests.",
      "طاولات حلويات للخطوبات ومناسبات الشركات والسهرات العائلية، ابتداءً من 30 ضيفًا.",
      "שולחנות קינוחים לאירוסין, לאירועי חברה ולערבים משפחתיים, החל מ־30 אורחים.",
    ),
    blocks: [
      {
        type: "text",
        title: t("What we can do", "ما يمكننا تقديمه", "מה אנחנו יכולים לעשות"),
        body: t(
          "Petits fours, individual entremets, knafeh served warm, ma'amoul and a centre cake. We bring stands and set the table, and collect them the next day.",
          "بيتي فور وأنتريميه فردية وكنافة تقدَّم ساخنة ومعمول وكعكة رئيسية. نحضر الحوامل ونرتب الطاولة ونستعيدها في اليوم التالي.",
          "פטי פור, אנטרמה אישיים, כנאפה חמה, מעמול ועוגה מרכזית. אנחנו מביאים מעמדים, עורכים את השולחן ואוספים למחרת.",
        ),
      },
    ],
    seo: { title: t("Events and catering", "المناسبات والضيافة", "אירועים וקייטרינג"), description: t("Dessert tables for events.", "طاولات حلويات للمناسبات.", "שולחנות קינוחים לאירועים.") },
  },
  gifts: {
    title: t("Gifts", "الهدايا", "מתנות"),
    intro: t(
      "Boxes that travel well, wrapped in our black box with a card written in your words.",
      "علب تتحمّل التنقل، مغلّفة بعلبتنا السوداء مع بطاقة بكلماتك.",
      "מארזים שנוסעים היטב, בקופסה השחורה שלנו עם כרטיס במילים שלכם.",
    ),
    blocks: [
      {
        type: "text",
        title: t("Sending to someone else", "الإرسال إلى شخص آخر", "שליחה למישהו אחר"),
        body: t(
          "Enter their address at checkout and write your message in the gift card field. Prices never appear in the box.",
          "أدخل عنوانه عند الدفع واكتب رسالتك في خانة بطاقة الهدية. لا تظهر الأسعار أبدًا داخل العلبة.",
          "הזינו את הכתובת שלהם בקופה וכתבו את ההודעה בשדה כרטיס המתנה. מחירים אף פעם לא מופיעים בקופסה.",
        ),
      },
    ],
    seo: { title: t("Gifts", "الهدايا", "מתנות"), description: t("Gift boxes with a card.", "علب هدايا مع بطاقة.", "מארזי מתנה עם כרטיס.") },
  },
  contact: {
    title: t("Contact", "تواصل معنا", "צור קשר"),
    intro: t(
      "Write to us and we will reply within one working day. For an order in the next 48 hours, call us.",
      "راسلنا وسنرد خلال يوم عمل واحد. للطلبات خلال 48 ساعة القادمة، اتصل بنا.",
      "כתבו לנו ונענה תוך יום עבודה אחד. להזמנה ב־48 השעות הקרובות, התקשרו.",
    ),
    blocks: [],
    seo: { title: t("Contact", "تواصل معنا", "צור קשר"), description: t("Write or call the kitchen.", "راسل المطبخ أو اتصل به.", "כתבו או התקשרו למטבח.") },
  },
};
