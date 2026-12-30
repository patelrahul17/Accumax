CREATE TABLE `SuperAdminProductMatrixTemplate` (
  `id` VARCHAR(191) NOT NULL,
  `productId` INTEGER NOT NULL,
  `productName` VARCHAR(191) NOT NULL,
  `description` TEXT NOT NULL,
  `modules` JSON NOT NULL,
  `selectedFeatures` JSON NOT NULL,
  `subtotal` DECIMAL(18, 4) NOT NULL,
  `discountType` VARCHAR(191) NOT NULL,
  `discountValue` DECIMAL(18, 4) NOT NULL,
  `discountAmount` DECIMAL(18, 4) NOT NULL,
  `finalPrice` DECIMAL(18, 4) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `SuperAdminProductMatrixTemplate_productId_createdAt_idx` (`productId`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SuperAdminProductMatrixTemplate`
  ADD CONSTRAINT `SuperAdminProductMatrixTemplate_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
