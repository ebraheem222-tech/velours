import { describe, expect, it } from "vitest";
import { webAddress } from "./web-address";

describe("web addresses from names", () => {
  it("uses the English name when there is one", () => {
    expect(webAddress({ ar: "كعكة", en: "Pistachio & Cherry Cake" })).toBe("pistachio-and-cherry-cake");
    expect(webAddress({ en: "Crème brûlée tart" })).toBe("creme-brulee-tart");
    expect(webAddress({ en: "Grandma's cake No. 2" })).toBe("grandmas-cake-no-2");
  });

  it("says everyday words in English when the name is only Arabic or Hebrew", () => {
    expect(webAddress({ ar: "كعكة الفستق والفراولة" })).toBe("cake-pistachio-strawberry");
    expect(webAddress({ ar: "كعكة بالشوكولاتة" })).toBe("cake-chocolate");
    expect(webAddress({ ar: "صينية مقبلات ٢٤" })).toBe("tray-appetizers-24");
    expect(webAddress({ he: "עוגת שוקולד" })).toBe("cake-chocolate");
    expect(webAddress({ ar: "كعكة الفستق مع توت العليق" })).toBe("cake-pistachio-with-raspberry");
    expect(webAddress({ ar: "تشيز كيك لعيد الميلاد" })).toBe("cheesecake-birthday");
    expect(webAddress({ he: "עוגת גבינה עם פטל" })).toBe("cheesecake-with-raspberry");
  });

  it("knows two words that are one thing, also with a letter written onto them", () => {
    const names: [string, string][] = [
      ["كعكة جوز الهند", "cake-coconut"],
      ["كعكة الشوكولاتة بجوز الهند", "cake-chocolate-coconut"],
      ["كعكة الجوز", "cake-walnut"],
      ["كعكة الفستق وتوت العليق", "cake-pistachio-raspberry"],
      ["كعكة الشوكولاتة بتوت العليق", "cake-chocolate-raspberry"],
      ["كعكة للتشيز كيك", "cake-cheesecake"],
      ["تشيزكيك بالتوت", "cheesecake-berry"],
      ["עוגה ליום הולדת", "cake-birthday"],
      ["עוגת אגוזי לוז", "cake-hazelnut"],
      ["שוקולד ועוגת גבינה", "chocolate-cheesecake"],
    ];
    for (const [name, address] of names) expect(webAddress(name), name).toBe(address);
  });

  it("spells the rest in Latin letters", () => {
    expect(webAddress({ ar: "كعكة سارة" })).toBe("cake-sara");
    expect(webAddress({ ar: "مُهَلَّبيّة" })).toBe("mhlbya");
    expect(webAddress("ڤيلور")).toBe("vylwr");
  });

  it("is always something an address can hold, or empty", () => {
    for (const name of ["🎂🎂", "   ", "!!!", "蛋糕", ""]) expect(webAddress({ ar: name })).toBe("");
    for (const name of ["-a-", "a — b", "كعكة/قهوة", "x".repeat(300), "كعكة ".repeat(60)]) {
      expect(webAddress(name)).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(webAddress(name).length).toBeLessThanOrEqual(80);
    }
  });
});
