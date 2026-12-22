import type { LocalizedText } from "./locales";

/*
 * A product's web address from its name, so that whoever adds a product never has to write one. The
 * English name is used as it is. Without one, words a bakery uses every day are said in English
 * ("كعكة الفستق" → cake-pistachio) and the rest is spelled in Latin letters.
 */

/** Two words that are one thing in English. */
const PAIRS: [RegExp, string][] = (
  [
    ["توت\\s+(?:ال)?عليق", "raspberry"],
    ["جوز\\s+(?:ال)?هند", "coconut"],
    ["عيد\\s+(?:ال)?ميلاد", "birthday"],
    ["تشيز\\s*كيك", "cheesecake"],
    ["كب\\s*كيك", "cupcakes"],
    ["עוגת\\s+(?:ה)?גבינה", "cheesecake"],
    ["יום\\s+(?:ה)?הולדת", "birthday"],
    ["אגוזי\\s+(?:ה)?לוז", "hazelnut"],
    ["אגוזי\\s+(?:ה)?מלך", "walnut"],
  ] as const
).map(([pair, word]) => {
  // "And", "with", "for" and the article may be written onto the first of the two.
  const joined = /[א-ת]/.test(pair) ? "[ובלה]{0,2}" : "(?:[وبلك]{0,2}(?:ال)?|و?لل)";
  // (No look-behind: Safari learnt it only with 16.4, and this file is part of the store too.)
  return [new RegExp(`(^|[^\\p{L}])${joined}${pair}(?!\\p{L})`, "gu"), `$1${word}`];
});

/** Everyday shop words, without the article (ال / ה). */
const WORDS: Record<string, string> = {
  // Arabic
  مع: "with",
  بدون: "without",
  كعكة: "cake",
  كعكه: "cake",
  كعك: "cake",
  كيكة: "cake",
  كيكه: "cake",
  كيك: "cake",
  تورتة: "torte",
  تارت: "tart",
  تشيز: "cheese",
  تشيزكيك: "cheesecake",
  كنافة: "knafeh",
  بقلاوة: "baklava",
  معمول: "maamoul",
  كوكيز: "cookies",
  ماكرون: "macarons",
  دونات: "doughnuts",
  براونيز: "brownies",
  شوكولاتة: "chocolate",
  شوكولاته: "chocolate",
  شوكولا: "chocolate",
  فانيلا: "vanilla",
  فراولة: "strawberry",
  فراوله: "strawberry",
  توت: "berry",
  فستق: "pistachio",
  بندق: "hazelnut",
  لوز: "almond",
  مكسرات: "nuts",
  جوز: "walnut",
  كراميل: "caramel",
  ليمون: "lemon",
  قهوة: "coffee",
  عسل: "honey",
  لوتس: "lotus",
  تمر: "dates",
  ورد: "rose",
  عيد: "holiday",
  ميلاد: "birthday",
  عرس: "wedding",
  خطوبة: "engagement",
  تخرج: "graduation",
  مقبلات: "appetizers",
  صينية: "tray",
  صينيه: "tray",
  سمبوسك: "sambusak",
  سمبوسة: "sambusak",
  فطاير: "pastries",
  فطائر: "pastries",
  مناقيش: "manakish",
  سبانخ: "spinach",
  جبنة: "cheese",
  جبنه: "cheese",
  جبن: "cheese",
  زعتر: "zaatar",
  دجاج: "chicken",
  لحم: "meat",
  لحمة: "meat",
  خضار: "vegetables",
  بيتزا: "pizza",
  ساندويش: "sandwich",
  ساندويشات: "sandwiches",
  سلطة: "salad",
  حمص: "hummus",
  كبة: "kibbeh",
  صغيرة: "small",
  كبيرة: "large",
  مشكلة: "mixed",
  مشكل: "mixed",
  هدية: "gift",
  هدايا: "gifts",
  علبة: "box",
  باقة: "bouquet",
  سلة: "basket",
  // Hebrew
  עם: "with",
  ללא: "without",
  עוגה: "cake",
  עוגת: "cake",
  עוגות: "cakes",
  טארט: "tart",
  גבינה: "cheese",
  שוקולד: "chocolate",
  וניל: "vanilla",
  תות: "strawberry",
  תותים: "strawberry",
  פטל: "raspberry",
  פיסטוק: "pistachio",
  לוז: "hazelnut",
  שקדים: "almond",
  אגוזים: "nuts",
  קוקוס: "coconut",
  קרמל: "caramel",
  לימון: "lemon",
  קפה: "coffee",
  דבש: "honey",
  הולדת: "birthday",
  יום: "day",
  חתונה: "wedding",
  מגש: "tray",
  מאפים: "pastries",
  מאפה: "pastry",
  בורקס: "bourekas",
  סלט: "salad",
  חומוס: "hummus",
  כריכים: "sandwiches",
  מתנה: "gift",
  מתנות: "gifts",
  מארז: "box",
  קופסה: "box",
  זר: "bouquet",
};

const LETTERS: Record<string, string> = {
  ا: "a", أ: "a", إ: "i", آ: "a", ٱ: "a", ى: "a", ب: "b", پ: "p", ت: "t", ة: "a", ث: "th", ج: "j", چ: "ch", ح: "h", خ: "kh",
  د: "d", ذ: "th", ر: "r", ز: "z", س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z", ع: "a", غ: "gh", ف: "f", ڤ: "v", ق: "q",
  ك: "k", گ: "g", ل: "l", م: "m", ن: "n", ه: "h", و: "w", ؤ: "w", ي: "y", ئ: "y", ء: "",
  א: "a", ב: "b", ג: "g", ד: "d", ה: "h", ו: "v", ז: "z", ח: "ch", ט: "t", י: "y", כ: "k", ך: "k", ל: "l", מ: "m", ם: "m",
  נ: "n", ן: "n", ס: "s", ע: "a", פ: "p", ף: "f", צ: "ts", ץ: "ts", ק: "k", ר: "r", ש: "sh", ת: "t",
};

/** Arabic vowel marks and the stretching line, Hebrew points. */
const MARKS = /[\u064B-\u065F\u0670\u0640\u0591-\u05C7]/g;

function known(word: string): string | undefined {
  if (WORDS[word]) return WORDS[word];
  // With the article, "and" or "with" written onto the word: والفستق, بالشوكولاتة, לשוקולד.
  for (const joined of [/^(?:[وبلك]?ال|لل)(.{2,})$/, /^[وبل](.{3,})$/, /^[הובל](.{2,})$/]) {
    const rest = joined.exec(word)?.[1];
    if (rest && WORDS[rest]) return WORDS[rest];
  }
  return undefined;
}

function latin(word: string): string {
  const own = known(word);
  if (own) return own;
  const bare = word.replace(/^(?:و?ال)(?=.{2,})/, "");
  return [...bare].map((ch) => LETTERS[ch] ?? ch).join("");
}

/** Lower-case letters, numbers and dashes, 80 at most. Empty when the name has nothing to write. */
export function webAddress(name: LocalizedText | string | null | undefined): string {
  const text = typeof name === "string" ? name : name?.en?.trim() || name?.ar?.trim() || name?.he?.trim() || "";
  const plain = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .normalize("NFC")
    .replace(MARKS, "");
  return PAIRS.reduce((s, [pair, word]) => s.replace(pair, word), plain)
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^\p{L}\p{N}\p{M}'’]+/u)
    .map(latin)
    .join("-")
    .normalize("NFKD")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}
