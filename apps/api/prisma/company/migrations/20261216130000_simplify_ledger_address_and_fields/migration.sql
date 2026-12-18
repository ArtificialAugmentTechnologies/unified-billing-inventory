-- Merge existing addressLine2..4 into addressLine1 before dropping columns
UPDATE `Ledger`
SET `addressLine1` = TRIM(CONCAT_WS(', ',
  NULLIF(TRIM(`addressLine1`), ''),
  NULLIF(TRIM(`addressLine2`), ''),
  NULLIF(TRIM(`addressLine3`), ''),
  NULLIF(TRIM(`addressLine4`), '')
));

-- Drop removed columns
ALTER TABLE `Ledger`
  DROP COLUMN `addressLine2`,
  DROP COLUMN `addressLine3`,
  DROP COLUMN `addressLine4`,
  DROP COLUMN `preferredLanguage`,
  DROP COLUMN `creditDays`,
  DROP COLUMN `creditLimit`;
