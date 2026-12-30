CREATE TABLE `SuperAdminCustomer` (
  `id` VARCHAR(191) NOT NULL,
  `companyName` VARCHAR(191) NOT NULL,
  `contactName` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `mobile` VARCHAR(191) NOT NULL DEFAULT '',
  `address` TEXT NOT NULL,
  `gstNumber` VARCHAR(191) NOT NULL DEFAULT '',
  `productId` INTEGER NULL,
  `productName` VARCHAR(191) NOT NULL,
  `planId` VARCHAR(191) NOT NULL,
  `planName` VARCHAR(191) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'Active',
  `registrationDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `modules` JSON NOT NULL,
  `selectedConfiguration` JSON NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `SuperAdminCustomer_email_key` (`email`),
  INDEX `SuperAdminCustomer_status_registrationDate_idx` (`status`, `registrationDate`),
  INDEX `SuperAdminCustomer_companyName_idx` (`companyName`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SuperAdminSubscription` (
  `id` VARCHAR(191) NOT NULL,
  `customerId` VARCHAR(191) NOT NULL,
  `planName` VARCHAR(191) NOT NULL,
  `billingCycle` VARCHAR(191) NOT NULL,
  `startDate` DATETIME(3) NOT NULL,
  `expiryDate` DATETIME(3) NOT NULL,
  `amount` DECIMAL(18, 4) NOT NULL,
  `discount` DECIMAL(8, 4) NOT NULL DEFAULT 0,
  `status` VARCHAR(191) NOT NULL DEFAULT 'Active',
  `renewal` VARCHAR(191) NOT NULL DEFAULT 'Manual',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `SuperAdminSubscription_customerId_status_idx` (`customerId`, `status`),
  INDEX `SuperAdminSubscription_expiryDate_idx` (`expiryDate`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SuperAdminSubscription`
  ADD CONSTRAINT `SuperAdminSubscription_customerId_fkey`
  FOREIGN KEY (`customerId`) REFERENCES `SuperAdminCustomer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;