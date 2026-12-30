CREATE TABLE `SuperAdminProduct` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(191) NOT NULL,
  `description` VARCHAR(191) NOT NULL DEFAULT '',
  `owner` VARCHAR(191) NOT NULL,
  `displayOrder` INTEGER NOT NULL DEFAULT 1,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `SuperAdminProduct_name_key` (`name`),
  INDEX `SuperAdminProduct_status_displayOrder_idx` (`status`, `displayOrder`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SuperAdminModule` (
  `id` VARCHAR(191) NOT NULL,
  `productId` INTEGER NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `code` VARCHAR(191) NOT NULL,
  `description` VARCHAR(191) NOT NULL DEFAULT '',
  `icon` VARCHAR(191) NOT NULL DEFAULT 'Boxes',
  `displayOrder` INTEGER NOT NULL DEFAULT 1,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `monthlyPrice` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  `yearlyPrice` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `SuperAdminModule_productId_code_key` (`productId`, `code`),
  INDEX `SuperAdminModule_productId_status_displayOrder_idx` (`productId`, `status`, `displayOrder`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SuperAdminSubmodule` (
  `id` VARCHAR(191) NOT NULL,
  `productId` INTEGER NOT NULL,
  `moduleId` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `code` VARCHAR(191) NOT NULL,
  `description` VARCHAR(191) NOT NULL DEFAULT '',
  `icon` VARCHAR(191) NOT NULL DEFAULT 'Package',
  `displayOrder` INTEGER NOT NULL DEFAULT 1,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `monthlyPrice` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  `yearlyPrice` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `SuperAdminSubmodule_moduleId_code_key` (`moduleId`, `code`),
  INDEX `SuperAdminSubmodule_productId_status_displayOrder_idx` (`productId`, `status`, `displayOrder`),
  INDEX `SuperAdminSubmodule_moduleId_displayOrder_idx` (`moduleId`, `displayOrder`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SuperAdminFeature` (
  `id` VARCHAR(191) NOT NULL,
  `productId` INTEGER NOT NULL,
  `submoduleId` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `code` VARCHAR(191) NOT NULL,
  `description` VARCHAR(191) NOT NULL DEFAULT '',
  `icon` VARCHAR(191) NOT NULL DEFAULT 'Sparkles',
  `displayOrder` INTEGER NOT NULL DEFAULT 1,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `monthlyPrice` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  `yearlyPrice` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `SuperAdminFeature_submoduleId_code_key` (`submoduleId`, `code`),
  INDEX `SuperAdminFeature_productId_status_displayOrder_idx` (`productId`, `status`, `displayOrder`),
  INDEX `SuperAdminFeature_submoduleId_displayOrder_idx` (`submoduleId`, `displayOrder`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SuperAdminModule`
  ADD CONSTRAINT `SuperAdminModule_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SuperAdminSubmodule`
  ADD CONSTRAINT `SuperAdminSubmodule_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `SuperAdminSubmodule_moduleId_fkey`
  FOREIGN KEY (`moduleId`) REFERENCES `SuperAdminModule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SuperAdminFeature`
  ADD CONSTRAINT `SuperAdminFeature_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `SuperAdminFeature_submoduleId_fkey`
  FOREIGN KEY (`submoduleId`) REFERENCES `SuperAdminSubmodule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
