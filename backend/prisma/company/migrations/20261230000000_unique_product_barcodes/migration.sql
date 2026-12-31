-- Unique serialized barcode per product unit + status history
ALTER TABLE `Item`
  ADD COLUMN `lastBarcodeSerial` INTEGER NOT NULL DEFAULT 0;

CREATE TABLE `ProductBarcode` (
  `id` VARCHAR(36) NOT NULL,
  `itemId` VARCHAR(36) NOT NULL,
  `serialNumber` INTEGER NOT NULL,
  `barcode` VARCHAR(100) NOT NULL,
  `status` ENUM('AVAILABLE', 'SOLD', 'VOID') NOT NULL DEFAULT 'AVAILABLE',
  `billId` VARCHAR(36) NULL,
  `soldAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `ProductBarcode_barcode_key`(`barcode`),
  UNIQUE INDEX `ProductBarcode_itemId_serialNumber_key`(`itemId`, `serialNumber`),
  INDEX `ProductBarcode_itemId_status_serialNumber_idx`(`itemId`, `status`, `serialNumber`),
  INDEX `ProductBarcode_billId_idx`(`billId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ProductBarcodeHistory` (
  `id` VARCHAR(36) NOT NULL,
  `barcodeId` VARCHAR(36) NOT NULL,
  `fromStatus` ENUM('AVAILABLE', 'SOLD', 'VOID') NULL,
  `toStatus` ENUM('AVAILABLE', 'SOLD', 'VOID') NOT NULL,
  `billId` VARCHAR(36) NULL,
  `reason` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `ProductBarcodeHistory_barcodeId_createdAt_idx`(`barcodeId`, `createdAt`),
  INDEX `ProductBarcodeHistory_billId_idx`(`billId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ProductBarcode`
  ADD CONSTRAINT `ProductBarcode_itemId_fkey`
    FOREIGN KEY (`itemId`) REFERENCES `Item`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `ProductBarcode_billId_fkey`
    FOREIGN KEY (`billId`) REFERENCES `Bill`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ProductBarcodeHistory`
  ADD CONSTRAINT `ProductBarcodeHistory_barcodeId_fkey`
    FOREIGN KEY (`barcodeId`) REFERENCES `ProductBarcode`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
