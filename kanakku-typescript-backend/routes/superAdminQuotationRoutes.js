const express = require('express');
const protect = require('../middleware/authMiddleware');
const { requirePermission } = require('../middleware/requirePermission');
const quotations = require('../controllers/superAdminQuotationController');

const router = express.Router();
const canView = [protect, requirePermission('saas-catalog', 'view')];
const canCreate = [protect, requirePermission('saas-catalog', 'create')];
const canEdit = [protect, requirePermission('saas-catalog', 'edit')];
const canDelete = [protect, requirePermission('saas-catalog', 'delete')];

router.get('/', ...canView, quotations.listQuotations);
router.post('/', ...canCreate, quotations.saveQuotation);
router.put('/:id', ...canEdit, quotations.saveQuotation);
router.delete('/:id', ...canDelete, quotations.deleteQuotation);

module.exports = router;