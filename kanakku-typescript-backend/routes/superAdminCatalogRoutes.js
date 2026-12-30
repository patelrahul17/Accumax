const express = require('express');
const protect = require('../middleware/authMiddleware');
const { requirePermission } = require('../middleware/requirePermission');
const catalog = require('../controllers/superAdminCatalogController');

const router = express.Router();
const canView = [protect, requirePermission('saas-catalog', 'view')];
const canCreate = [protect, requirePermission('saas-catalog', 'create')];
const canEdit = [protect, requirePermission('saas-catalog', 'edit')];
const canDelete = [protect, requirePermission('saas-catalog', 'delete')];

router.get('/catalog', ...canView, catalog.getCatalog);

router.get('/products', ...canView, catalog.listProducts);
router.post('/products', ...canCreate, catalog.saveProduct);
router.get('/products/:id', ...canView, catalog.getProduct);
router.put('/products/:id', ...canEdit, catalog.saveProduct);
router.delete('/products/:id', ...canDelete, catalog.deleteProduct);

router.get('/modules', ...canView, catalog.listModules);
router.post('/modules', ...canCreate, catalog.saveModule);
router.put('/modules/:id', ...canEdit, catalog.saveModule);
router.delete('/modules/:id', ...canDelete, catalog.deleteModule);

router.get('/submodules', ...canView, catalog.listSubmodules);
router.post('/submodules', ...canCreate, catalog.saveSubmodule);
router.put('/submodules/:id', ...canEdit, catalog.saveSubmodule);
router.delete('/submodules/:id', ...canDelete, catalog.deleteSubmodule);

router.get('/features', ...canView, catalog.listFeatures);
router.post('/features', ...canCreate, catalog.saveFeature);
router.put('/features/:id', ...canEdit, catalog.saveFeature);
router.delete('/features/:id', ...canDelete, catalog.deleteFeature);

module.exports = router;
