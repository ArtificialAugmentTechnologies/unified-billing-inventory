-- CreateTable
CREATE TABLE `CompanyProfile` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `addressLines` JSON NOT NULL,
    `email` VARCHAR(191) NULL,
    `phones` JSON NOT NULL,
    `gstin` VARCHAR(20) NULL,
    `stateCode` VARCHAR(10) NOT NULL DEFAULT '33',
    `bankName` VARCHAR(120) NULL,
    `bankAccount` VARCHAR(64) NULL,
    `bankIfsc` VARCHAR(20) NULL,
    `bankBranch` VARCHAR(120) NULL,
    `terms` TEXT NULL,
    `logoDataUrl` LONGTEXT NULL,
    `chipColor` VARCHAR(20) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CompanyProfile_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FinancialYear` (
    `id` VARCHAR(36) NOT NULL,
    `label` VARCHAR(32) NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,
    `isCurrent` BOOLEAN NOT NULL DEFAULT false,
    `isClosed` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `FinancialYear_label_key`(`label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Setting` (
    `key` VARCHAR(100) NOT NULL,
    `value` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `NumberSeries` (
    `id` VARCHAR(36) NOT NULL,
    `docType` ENUM('SALE_GST', 'SALE_EXPORT', 'SALE_HARDWARE', 'ESTIMATE', 'QUOTATION', 'SALES_ORDER', 'DELIVERY_CHALLAN', 'SALE_RETURN', 'PURCHASE', 'PURCHASE_RETURN', 'PURCHASE_ORDER', 'INWARD', 'RCM', 'RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA', 'DEBIT_NOTE', 'CREDIT_NOTE', 'PRODUCTION') NOT NULL,
    `financialYearId` VARCHAR(36) NOT NULL,
    `prefix` VARCHAR(32) NOT NULL DEFAULT '',
    `format` VARCHAR(64) NOT NULL DEFAULT '{number}/{fy}',
    `padding` INTEGER NOT NULL DEFAULT 0,
    `nextNumber` INTEGER NOT NULL DEFAULT 1,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `NumberSeries_docType_financialYearId_key`(`docType`, `financialYearId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `State` (
    `code` VARCHAR(10) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `isIndia` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RegionTaxRule` (
    `region` ENUM('PRIMARY', 'SECONDARY', 'THIRD') NOT NULL,
    `taxMode` ENUM('CGST_SGST', 'IGST', 'EXEMPT') NOT NULL,
    `notes` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`region`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TaxRate` (
    `id` VARCHAR(36) NOT NULL,
    `percent` DECIMAL(5, 2) NOT NULL,
    `label` VARCHAR(64) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `TaxRate_percent_key`(`percent`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Unit` (
    `id` VARCHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(64) NOT NULL,

    UNIQUE INDEX `Unit_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ItemGroup` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `ItemGroup_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Area` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `Area_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PriceList` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `PriceList_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Ledger` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `category` ENUM('BUYER', 'SELLER') NOT NULL,
    `region` ENUM('PRIMARY', 'SECONDARY', 'THIRD') NOT NULL,
    `addressLine1` TEXT NOT NULL,
    `addressLine2` VARCHAR(191) NULL,
    `addressLine3` VARCHAR(191) NULL,
    `addressLine4` VARCHAR(191) NULL,
    `city` VARCHAR(100) NULL,
    `pin` VARCHAR(20) NULL,
    `stateCode` VARCHAR(64) NULL,
    `country` VARCHAR(100) NOT NULL DEFAULT 'India',
    `gstin` VARCHAR(20) NULL,
    `mobile` VARCHAR(30) NOT NULL,
    `whatsappNumber` VARCHAR(30) NULL,
    `whatsappConsent` BOOLEAN NOT NULL DEFAULT false,
    `doNotRemind` BOOLEAN NOT NULL DEFAULT false,
    `preferredLanguage` VARCHAR(10) NOT NULL DEFAULT 'EN',
    `email` VARCHAR(191) NULL,
    `creditDays` INTEGER NULL,
    `creditLimit` DECIMAL(14, 2) NULL,
    `areaId` VARCHAR(36) NULL,
    `priceListId` VARCHAR(36) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `hasTransactions` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Ledger_name_key`(`name`),
    INDEX `Ledger_gstin_idx`(`gstin`),
    INDEX `Ledger_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LedgerOpeningBalance` (
    `id` VARCHAR(36) NOT NULL,
    `ledgerId` VARCHAR(36) NOT NULL,
    `financialYearId` VARCHAR(36) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `type` ENUM('DR', 'CR') NOT NULL,

    UNIQUE INDEX `LedgerOpeningBalance_ledgerId_financialYearId_key`(`ledgerId`, `financialYearId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Item` (
    `id` VARCHAR(36) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `printName` VARCHAR(191) NULL,
    `itemType` ENUM('FINISHED', 'RAW', 'TRADING') NOT NULL,
    `unitId` VARCHAR(36) NOT NULL,
    `groupId` VARCHAR(36) NULL,
    `hsn` VARCHAR(20) NOT NULL,
    `gstPercent` DECIMAL(5, 2) NOT NULL,
    `purchaseRate` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `costRate` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `saleRate` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `mrp` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `minStock` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `packing` VARCHAR(64) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `hasTransactions` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Item_code_key`(`code`),
    INDEX `Item_name_idx`(`name`),
    INDEX `Item_isActive_idx`(`isActive`),
    INDEX `Item_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockMovement` (
    `id` VARCHAR(36) NOT NULL,
    `itemId` VARCHAR(36) NOT NULL,
    `date` DATE NOT NULL,
    `financialYearId` VARCHAR(36) NOT NULL,
    `qty` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `sourceType` ENUM('OPENING', 'SALE', 'SALE_RETURN', 'PURCHASE', 'PURCHASE_RETURN', 'PRODUCTION_IN', 'PRODUCTION_OUT', 'ADJUSTMENT') NOT NULL,
    `sourceId` VARCHAR(36) NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StockMovement_itemId_date_idx`(`itemId`, `date`),
    INDEX `StockMovement_sourceType_sourceId_idx`(`sourceType`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(36) NOT NULL,
    `entity` VARCHAR(64) NOT NULL,
    `entityId` VARCHAR(36) NOT NULL,
    `action` VARCHAR(64) NOT NULL,
    `staffName` VARCHAR(100) NULL,
    `reason` TEXT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_entity_entityId_idx`(`entity`, `entityId`),
    INDEX `AuditLog_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Bill` (
    `id` VARCHAR(36) NOT NULL,
    `docType` ENUM('SALE_GST', 'SALE_EXPORT', 'SALE_HARDWARE', 'ESTIMATE', 'QUOTATION', 'SALES_ORDER', 'DELIVERY_CHALLAN', 'SALE_RETURN', 'PURCHASE', 'PURCHASE_RETURN', 'PURCHASE_ORDER', 'INWARD', 'RCM', 'RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA', 'DEBIT_NOTE', 'CREDIT_NOTE', 'PRODUCTION') NOT NULL,
    `billNumber` VARCHAR(64) NOT NULL,
    `seriesNumber` INTEGER NOT NULL,
    `date` DATE NOT NULL,
    `financialYearId` VARCHAR(36) NOT NULL,
    `partyId` VARCHAR(36) NOT NULL,
    `shipToId` VARCHAR(36) NULL,
    `region` ENUM('PRIMARY', 'SECONDARY', 'THIRD') NOT NULL,
    `taxMode` ENUM('CGST_SGST', 'IGST', 'EXEMPT') NOT NULL,
    `counter` VARCHAR(64) NOT NULL DEFAULT 'Main Counter',
    `saleType` ENUM('RETAIL', 'WHOLESALE', 'EXPORT') NOT NULL DEFAULT 'WHOLESALE',
    `creditCash` ENUM('CREDIT', 'CASH') NOT NULL DEFAULT 'CREDIT',
    `supplierBillNo` VARCHAR(64) NULL,
    `supplierBillDate` DATE NULL,
    `freight` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `otherCharges` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `taxable` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `cgst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `sgst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `igst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `roundOff` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `received` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `oldBalance` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `status` ENUM('ACTIVE', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `cancelReason` TEXT NULL,
    `transport` JSON NULL,
    `convertedFromId` VARCHAR(36) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Bill_date_idx`(`date`),
    INDEX `Bill_partyId_idx`(`partyId`),
    INDEX `Bill_partyId_date_seriesNumber_idx`(`partyId`, `date`, `seriesNumber`),
    INDEX `Bill_docType_status_idx`(`docType`, `status`),
    UNIQUE INDEX `Bill_docType_financialYearId_billNumber_key`(`docType`, `financialYearId`, `billNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BillLine` (
    `id` VARCHAR(36) NOT NULL,
    `billId` VARCHAR(36) NOT NULL,
    `sno` INTEGER NOT NULL,
    `itemId` VARCHAR(36) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `hsn` VARCHAR(20) NOT NULL,
    `gstPercent` DECIMAL(5, 2) NOT NULL,
    `qty` DECIMAL(14, 3) NOT NULL,
    `unitId` VARCHAR(36) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `discountPct` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `discountAmt` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `taxable` DECIMAL(14, 2) NOT NULL,
    `cgst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `sgst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `igst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `amount` DECIMAL(14, 2) NOT NULL,

    INDEX `BillLine_billId_idx`(`billId`),
    INDEX `BillLine_itemId_idx`(`itemId`),
    INDEX `BillLine_itemId_billId_idx`(`itemId`, `billId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BillTaxSummary` (
    `id` VARCHAR(36) NOT NULL,
    `billId` VARCHAR(36) NOT NULL,
    `hsn` VARCHAR(20) NOT NULL,
    `gstPercent` DECIMAL(5, 2) NOT NULL,
    `taxable` DECIMAL(14, 2) NOT NULL,
    `cgst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `sgst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `igst` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `totalTax` DECIMAL(14, 2) NOT NULL,

    INDEX `BillTaxSummary_billId_idx`(`billId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ItemBom` (
    `id` VARCHAR(36) NOT NULL,
    `finishedItemId` VARCHAR(36) NOT NULL,
    `rawItemId` VARCHAR(36) NOT NULL,
    `qtyPerUnit` DECIMAL(14, 3) NOT NULL,

    UNIQUE INDEX `ItemBom_finishedItemId_rawItemId_key`(`finishedItemId`, `rawItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Production` (
    `id` VARCHAR(36) NOT NULL,
    `prodNumber` VARCHAR(64) NOT NULL,
    `date` DATE NOT NULL,
    `financialYearId` VARCHAR(36) NOT NULL,
    `finishedItemId` VARCHAR(36) NOT NULL,
    `qtyProduced` DECIMAL(14, 3) NOT NULL,
    `note` TEXT NULL,
    `status` ENUM('ACTIVE', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Production_date_idx`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionInput` (
    `id` VARCHAR(36) NOT NULL,
    `productionId` VARCHAR(36) NOT NULL,
    `rawItemId` VARCHAR(36) NOT NULL,
    `qtyConsumed` DECIMAL(14, 3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Voucher` (
    `id` VARCHAR(36) NOT NULL,
    `docType` ENUM('SALE_GST', 'SALE_EXPORT', 'SALE_HARDWARE', 'ESTIMATE', 'QUOTATION', 'SALES_ORDER', 'DELIVERY_CHALLAN', 'SALE_RETURN', 'PURCHASE', 'PURCHASE_RETURN', 'PURCHASE_ORDER', 'INWARD', 'RCM', 'RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA', 'DEBIT_NOTE', 'CREDIT_NOTE', 'PRODUCTION') NOT NULL,
    `voucherNumber` VARCHAR(64) NOT NULL,
    `date` DATE NOT NULL,
    `financialYearId` VARCHAR(36) NOT NULL,
    `narration` TEXT NULL,
    `totalAmount` DECIMAL(14, 2) NOT NULL,
    `status` ENUM('ACTIVE', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `cancelReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Voucher_date_idx`(`date`),
    INDEX `Voucher_docType_idx`(`docType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `VoucherLine` (
    `id` VARCHAR(36) NOT NULL,
    `voucherId` VARCHAR(36) NOT NULL,
    `ledgerId` VARCHAR(36) NOT NULL,
    `type` ENUM('DR', 'CR') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,

    INDEX `VoucherLine_ledgerId_idx`(`ledgerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `VoucherAllocation` (
    `id` VARCHAR(36) NOT NULL,
    `voucherId` VARCHAR(36) NOT NULL,
    `billId` VARCHAR(36) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,

    INDEX `VoucherAllocation_billId_idx`(`billId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PrintTemplate` (
    `id` VARCHAR(36) NOT NULL,
    `formatKey` VARCHAR(64) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `paperSize` VARCHAR(32) NOT NULL DEFAULT 'A4',
    `status` VARCHAR(32) NOT NULL DEFAULT 'PENDING_SIGNOFF',
    `html` LONGTEXT NULL,
    `css` LONGTEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PrintTemplate_formatKey_key`(`formatKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OutboxMessage` (
    `id` VARCHAR(36) NOT NULL,
    `channel` VARCHAR(32) NOT NULL,
    `recipient` VARCHAR(191) NOT NULL,
    `subject` VARCHAR(255) NULL,
    `payload` JSON NOT NULL,
    `status` ENUM('QUEUED', 'SENT', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` TEXT NULL,
    `externalId` VARCHAR(128) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `OutboxMessage_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WhatsappTemplate` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `language` VARCHAR(20) NOT NULL,
    `category` VARCHAR(32) NOT NULL DEFAULT 'UTILITY',
    `body` TEXT NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'APPROVED',

    UNIQUE INDEX `WhatsappTemplate_name_language_key`(`name`, `language`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReminderBatch` (
    `id` VARCHAR(36) NOT NULL,
    `approvedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `staffName` VARCHAR(100) NULL,
    `totalCount` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReminderMessage` (
    `id` VARCHAR(36) NOT NULL,
    `batchId` VARCHAR(36) NOT NULL,
    `ledgerId` VARCHAR(36) NOT NULL,
    `whatsappNumber` VARCHAR(30) NOT NULL,
    `language` VARCHAR(10) NOT NULL DEFAULT 'EN',
    `pendingAmount` DECIMAL(14, 2) NOT NULL,
    `billNumbers` TEXT NOT NULL,
    `oldestBillDate` DATE NOT NULL,
    `status` ENUM('PENDING', 'QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `metaMessageId` VARCHAR(128) NULL,
    `error` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ReminderMessage_ledgerId_createdAt_idx`(`ledgerId`, `createdAt`),
    INDEX `ReminderMessage_metaMessageId_idx`(`metaMessageId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WhatsappStatusEvent` (
    `id` VARCHAR(36) NOT NULL,
    `metaMessageId` VARCHAR(128) NOT NULL,
    `status` VARCHAR(32) NOT NULL,
    `rawPayload` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `WhatsappStatusEvent_metaMessageId_idx`(`metaMessageId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `NumberSeries` ADD CONSTRAINT `NumberSeries_financialYearId_fkey` FOREIGN KEY (`financialYearId`) REFERENCES `FinancialYear`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Ledger` ADD CONSTRAINT `Ledger_areaId_fkey` FOREIGN KEY (`areaId`) REFERENCES `Area`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Ledger` ADD CONSTRAINT `Ledger_priceListId_fkey` FOREIGN KEY (`priceListId`) REFERENCES `PriceList`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LedgerOpeningBalance` ADD CONSTRAINT `LedgerOpeningBalance_ledgerId_fkey` FOREIGN KEY (`ledgerId`) REFERENCES `Ledger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LedgerOpeningBalance` ADD CONSTRAINT `LedgerOpeningBalance_financialYearId_fkey` FOREIGN KEY (`financialYearId`) REFERENCES `FinancialYear`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Item` ADD CONSTRAINT `Item_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Item` ADD CONSTRAINT `Item_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `ItemGroup`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `Item`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_financialYearId_fkey` FOREIGN KEY (`financialYearId`) REFERENCES `FinancialYear`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Bill` ADD CONSTRAINT `Bill_financialYearId_fkey` FOREIGN KEY (`financialYearId`) REFERENCES `FinancialYear`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Bill` ADD CONSTRAINT `Bill_partyId_fkey` FOREIGN KEY (`partyId`) REFERENCES `Ledger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Bill` ADD CONSTRAINT `Bill_shipToId_fkey` FOREIGN KEY (`shipToId`) REFERENCES `Ledger`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillLine` ADD CONSTRAINT `BillLine_billId_fkey` FOREIGN KEY (`billId`) REFERENCES `Bill`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillLine` ADD CONSTRAINT `BillLine_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `Item`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillLine` ADD CONSTRAINT `BillLine_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BillTaxSummary` ADD CONSTRAINT `BillTaxSummary_billId_fkey` FOREIGN KEY (`billId`) REFERENCES `Bill`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ItemBom` ADD CONSTRAINT `ItemBom_finishedItemId_fkey` FOREIGN KEY (`finishedItemId`) REFERENCES `Item`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ItemBom` ADD CONSTRAINT `ItemBom_rawItemId_fkey` FOREIGN KEY (`rawItemId`) REFERENCES `Item`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Production` ADD CONSTRAINT `Production_financialYearId_fkey` FOREIGN KEY (`financialYearId`) REFERENCES `FinancialYear`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Production` ADD CONSTRAINT `Production_finishedItemId_fkey` FOREIGN KEY (`finishedItemId`) REFERENCES `Item`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionInput` ADD CONSTRAINT `ProductionInput_productionId_fkey` FOREIGN KEY (`productionId`) REFERENCES `Production`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductionInput` ADD CONSTRAINT `ProductionInput_rawItemId_fkey` FOREIGN KEY (`rawItemId`) REFERENCES `Item`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Voucher` ADD CONSTRAINT `Voucher_financialYearId_fkey` FOREIGN KEY (`financialYearId`) REFERENCES `FinancialYear`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VoucherLine` ADD CONSTRAINT `VoucherLine_voucherId_fkey` FOREIGN KEY (`voucherId`) REFERENCES `Voucher`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VoucherLine` ADD CONSTRAINT `VoucherLine_ledgerId_fkey` FOREIGN KEY (`ledgerId`) REFERENCES `Ledger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VoucherAllocation` ADD CONSTRAINT `VoucherAllocation_voucherId_fkey` FOREIGN KEY (`voucherId`) REFERENCES `Voucher`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VoucherAllocation` ADD CONSTRAINT `VoucherAllocation_billId_fkey` FOREIGN KEY (`billId`) REFERENCES `Bill`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReminderMessage` ADD CONSTRAINT `ReminderMessage_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `ReminderBatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReminderMessage` ADD CONSTRAINT `ReminderMessage_ledgerId_fkey` FOREIGN KEY (`ledgerId`) REFERENCES `Ledger`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
