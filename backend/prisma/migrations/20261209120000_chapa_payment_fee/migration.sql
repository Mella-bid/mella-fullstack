-- Chapa's fee taken out of what Mella received for an online payment.
ALTER TABLE "Payment" ADD COLUMN "providerFee" DECIMAL(14,2);

-- Fill it in for online payments already confirmed: their confirmation event recorded the fee.
-- When Mella was credited the whole amount the customer paid, the fee came out of Mella's share.
UPDATE "Payment" p
SET "providerFee" = CASE
    WHEN (e.metadata->>'amount')::numeric = (e.metadata->>'paidByCustomer')::numeric THEN COALESCE((e.metadata->>'chapaFee')::numeric, 0)
    ELSE 0
  END
FROM (
  SELECT DISTINCT ON ("paymentId") "paymentId", metadata
  FROM "PaymentEvent"
  WHERE type IN ('CHAPA_CONFIRMED', 'CHAPA_HELD')
    AND metadata ? 'amount' AND metadata ? 'paidByCustomer'
    AND (metadata->>'amount') ~ '^[0-9]+(\.[0-9]+)?$' AND (metadata->>'paidByCustomer') ~ '^[0-9]+(\.[0-9]+)?$'
  ORDER BY "paymentId", "createdAt" DESC
) e
WHERE e."paymentId" = p.id AND p.provider = 'CHAPA';
