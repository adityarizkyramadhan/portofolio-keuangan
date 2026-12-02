const express = require('express');
const router = express.Router();
const quickDashboardController = require('../controllers/quickDashboardController');
const authMiddleware = require('../middlewares/authMiddleware');

router.use(authMiddleware);

router.get('/', (req, res, next) => quickDashboardController.getDashboard(req, res, next));
router.get('/snapshots', (req, res, next) => quickDashboardController.listSnapshots(req, res, next));
router.post('/snapshots', (req, res, next) => quickDashboardController.createSnapshot(req, res, next));
router.get('/snapshots/:id', (req, res, next) => quickDashboardController.getSnapshot(req, res, next));
router.delete('/snapshots/:id', (req, res, next) => quickDashboardController.deleteSnapshot(req, res, next));

module.exports = router;
