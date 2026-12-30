ALTER TABLE `SuperAdminModule`
  DROP FOREIGN KEY `SuperAdminModule_productId_fkey`;

ALTER TABLE `SuperAdminSubmodule`
  DROP FOREIGN KEY `SuperAdminSubmodule_productId_fkey`;

ALTER TABLE `SuperAdminFeature`
  DROP FOREIGN KEY `SuperAdminFeature_productId_fkey`;

ALTER TABLE `SuperAdminProduct`
  ADD COLUMN `newId` INTEGER NOT NULL AUTO_INCREMENT,
  ADD UNIQUE INDEX `SuperAdminProduct_newId_key` (`newId`);

ALTER TABLE `SuperAdminModule`
  ADD COLUMN `newProductId` INTEGER NULL;

ALTER TABLE `SuperAdminSubmodule`
  ADD COLUMN `newProductId` INTEGER NULL;

ALTER TABLE `SuperAdminFeature`
  ADD COLUMN `newProductId` INTEGER NULL;

UPDATE `SuperAdminModule` AS m
JOIN `SuperAdminProduct` AS p ON p.`id` = m.`productId`
SET m.`newProductId` = p.`newId`;

UPDATE `SuperAdminSubmodule` AS s
JOIN `SuperAdminProduct` AS p ON p.`id` = s.`productId`
SET s.`newProductId` = p.`newId`;

UPDATE `SuperAdminFeature` AS f
JOIN `SuperAdminProduct` AS p ON p.`id` = f.`productId`
SET f.`newProductId` = p.`newId`;

ALTER TABLE `SuperAdminModule`
  DROP INDEX `SuperAdminModule_productId_code_key`,
  DROP INDEX `SuperAdminModule_productId_status_displayOrder_idx`,
  DROP COLUMN `productId`,
  CHANGE COLUMN `newProductId` `productId` INTEGER NOT NULL,
  ADD UNIQUE INDEX `SuperAdminModule_productId_code_key` (`productId`, `code`),
  ADD INDEX `SuperAdminModule_productId_status_displayOrder_idx` (`productId`, `status`, `displayOrder`);

ALTER TABLE `SuperAdminSubmodule`
  DROP INDEX `SuperAdminSubmodule_productId_status_displayOrder_idx`,
  DROP COLUMN `productId`,
  CHANGE COLUMN `newProductId` `productId` INTEGER NOT NULL,
  ADD INDEX `SuperAdminSubmodule_productId_status_displayOrder_idx` (`productId`, `status`, `displayOrder`);

ALTER TABLE `SuperAdminFeature`
  DROP INDEX `SuperAdminFeature_productId_status_displayOrder_idx`,
  DROP COLUMN `productId`,
  CHANGE COLUMN `newProductId` `productId` INTEGER NOT NULL,
  ADD INDEX `SuperAdminFeature_productId_status_displayOrder_idx` (`productId`, `status`, `displayOrder`);

ALTER TABLE `SuperAdminProduct`
  DROP PRIMARY KEY,
  DROP COLUMN `id`,
  CHANGE COLUMN `newId` `id` INTEGER NOT NULL AUTO_INCREMENT,
  DROP INDEX `SuperAdminProduct_newId_key`,
  ADD PRIMARY KEY (`id`);

ALTER TABLE `SuperAdminModule`
  ADD CONSTRAINT `SuperAdminModule_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SuperAdminSubmodule`
  ADD CONSTRAINT `SuperAdminSubmodule_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SuperAdminFeature`
  ADD CONSTRAINT `SuperAdminFeature_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `SuperAdminProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
