const express = require('express');
const protect = require('../middleware/authMiddleware');
const { requirePermission } = require('../middleware/requirePermission');
const customers = require('../controllers/superAdminCustomerController');

const router = express.Router();
const canView = [protect, requirePermission('saas-catalog', 'view')];
const canCreate = [protect, requirePermission('saas-catalog', 'create')];
const canEdit = [protect, requirePermission('saas-catalog', 'edit')];

router.get('/', ...canView, customers.listCustomers);
router.post('/', ...canCreate, customers.createCustomer);
router.patch('/:id/status', ...canEdit, customers.updateCustomerStatus);

module.exports = router;