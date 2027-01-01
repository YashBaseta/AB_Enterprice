const express = require('express');
const { createWhatsappController } = require('../controllers/whatsappController');

function createWhatsappRouter(whatsappService, { requireAnyModule, requireOwner } = {}) {
  const router = express.Router();
  const controller = createWhatsappController(whatsappService);

  const allowPoAccess = requireAnyModule ? requireAnyModule(['procurement', 'suppliers']) : (_req, _res, next) => next();
  const allowAnyDocAccess = requireAnyModule
    ? requireAnyModule(['quotations', 'jobs', 'machines', 'dispatch', 'suppliers', 'procurement', 'billing'])
    : (_req, _res, next) => next();
  const allowOwner = requireOwner || ((_req, _res, next) => next());

  router.get('/config', allowPoAccess, controller.getConfig);
  router.put('/config', allowOwner, controller.updateConfig);
  router.post('/send-po', allowPoAccess, controller.sendPo);
  router.post('/send-document', allowAnyDocAccess, controller.sendDocument);
  router.get('/message-status/:messageId', allowAnyDocAccess, controller.getMessageStatus);
  router.get('/po/:poId/history', allowPoAccess, controller.getPoHistory);
  router.get('/po-pdf/:poId', allowPoAccess, controller.getPoPdf);

  return router;
}

function createWhatsappWebhookRouter(whatsappService) {
  const router = express.Router();
  const controller = createWhatsappController(whatsappService);

  router.get('/whatsapp', controller.webhookVerify);
  router.post('/whatsapp', controller.webhookEvent);

  return router;
}

module.exports = {
  createWhatsappRouter,
  createWhatsappWebhookRouter
};
