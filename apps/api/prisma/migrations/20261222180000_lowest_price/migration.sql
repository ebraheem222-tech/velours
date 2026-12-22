-- Lists sort and filter by the product's own price: with sizes it is the cheapest one on sale.
UPDATE "Product" p SET "basePriceMinor" = m."low"
FROM (SELECT "productId", MIN("priceMinor") AS "low" FROM "ProductVariant" WHERE "isActive" GROUP BY "productId") m
WHERE m."productId" = p."id" AND p."basePriceMinor" <> m."low";
