const quickDashboardService = require('../services/quickDashboardService');

class QuickDashboardController {
  async getDashboard(req, res, next) {
    try {
      const { year, month } = req.query;
      const data = await quickDashboardService.getDashboardData(req.userId, year, month);
      res.status(200).json({
        success: true,
        message: 'Berhasil mengambil data Dasbor Keuangan',
        data
      });
    } catch (error) {
      next(error);
    }
  }

  async createSnapshot(req, res, next) {
    try {
      const data = await quickDashboardService.createSnapshot(req.userId, req.body && req.body.note);
      res.status(201).json({ success: true, message: 'Snapshot keuangan berhasil disimpan', data });
    } catch (error) {
      next(error);
    }
  }

  async listSnapshots(req, res, next) {
    try {
      const data = await quickDashboardService.listSnapshots(req.userId);
      res.status(200).json({ success: true, message: 'Berhasil mengambil daftar snapshot', data });
    } catch (error) {
      next(error);
    }
  }

  async getSnapshot(req, res, next) {
    try {
      const data = await quickDashboardService.getSnapshot(req.params.id, req.userId);
      if (!data) return res.status(404).json({ success: false, message: 'Snapshot tidak ditemukan' });
      res.status(200).json({ success: true, message: 'Berhasil mengambil snapshot', data });
    } catch (error) {
      next(error);
    }
  }

  async deleteSnapshot(req, res, next) {
    try {
      const ok = await quickDashboardService.deleteSnapshot(req.params.id, req.userId);
      if (!ok) return res.status(404).json({ success: false, message: 'Snapshot tidak ditemukan' });
      res.status(200).json({ success: true, message: 'Snapshot berhasil dihapus' });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new QuickDashboardController();
