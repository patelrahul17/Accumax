ALTER TABLE `SuperAdminQuotation`
  ADD COLUMN `templateId` VARCHAR(191) NULL,
  ADD INDEX `SuperAdminQuotation_templateId_idx` (`templateId`);

ALTER TABLE `SuperAdminQuotation`
  ADD CONSTRAINT `SuperAdminQuotation_templateId_fkey`
  FOREIGN KEY (`templateId`) REFERENCES `SuperAdminProductMatrixTemplate`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
