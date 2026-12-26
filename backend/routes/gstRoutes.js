const express = require('express');
const { createGstController } = require('../controllers/gstController');

function createGstRouter(gstService) {
  const router = express.Router();
  const controller = createGstController(gstService);

  router.get('/verify/:gstin', controller.verify);

  return router;
}

module.exports = { createGstRouter };
