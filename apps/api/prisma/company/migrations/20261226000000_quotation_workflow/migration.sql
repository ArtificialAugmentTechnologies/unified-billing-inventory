-- AlterTable
ALTER TABLE `Bill`
  ADD COLUMN `quotationStatus` ENUM('PENDING', 'CONVERTED', 'LOST') NULL,
  ADD COLUMN `validUntil` DATE NULL,
  ADD COLUMN `lostReason` TEXT NULL,
  ADD COLUMN `convertedBillId` VARCHAR(36) NULL;

-- Backfill existing active quotations/estimations to PENDING so they can be managed
UPDATE `Bill`
SET `quotationStatus` = 'PENDING'
WHERE `docType` IN ('QUOTATION', 'ESTIMATE')
  AND `quotationStatus` IS NULL;
