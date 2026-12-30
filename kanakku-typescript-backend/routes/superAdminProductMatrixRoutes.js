const express = require('express');
const protect = require('../middleware/authMiddleware');
const { requirePermission } = require('../middleware/requirePermission');
const productMatrix = require('../controllers/superAdminProductMatrixController');

const router = express.Router();
const canView = [protect, requirePermission('saas-catalog', 'view')];
const canCreate = [protect, requirePermission('saas-catalog', 'create')];
const canEdit = [protect, requirePermission('saas-catalog', 'edit')];
const canDelete = [protect, requirePermission('saas-catalog', 'delete')];

router.get('/products/:productId/templates', ...canView, productMatrix.listProductMatrixTemplates);
router.get('/products/:productId/templates/:templateId', ...canView, productMatrix.getProductMatrixTemplate);
router.post('/products/:productId/templates', ...canCreate, productMatrix.createProductMatrixTemplate);
router.put('/products/:productId/templates/:templateId', ...canEdit, productMatrix.updateProductMatrixTemplate);
router.delete('/products/:productId/templates/:templateId', ...canDelete, productMatrix.deleteProductMatrixTemplate);

router.post('/templates', ...canCreate, productMatrix.saveProductMatrixTemplate);

module.exports = router;
