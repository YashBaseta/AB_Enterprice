function handleWhatsappError(res, err, fallbackMessage = 'WhatsApp operation failed.') {
  const status = err?.statusCode || 500;
  const code = err?.code || 'WHATSAPP_ERROR';
  console.error(`[WhatsApp:${code}]`, err?.message || err);
  return res.status(status).json({
    success: false,
    code,
    error: err?.message || fallbackMessage
  });
}

function createWhatsappController(whatsappService) {
  return {
    async getConfig(req, res) {
      try {
        const config = await whatsappService.getPublicConfig(req.auth);
        return res.json({ success: true, config });
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to load WhatsApp configuration.');
      }
    },

    async updateConfig(req, res) {
      try {
        const config = await whatsappService.updateTenantConfig(req.auth, req.body || {});
        return res.json({ success: true, config });
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to update WhatsApp configuration.');
      }
    },

    async getPoPdf(req, res) {
      try {
        const poType = String(req.query.poType || 'auto').toLowerCase();
        const result = await whatsappService.getPoPdf(req.params.poId, poType);

        // Enforce PO type permission
        const perms = new Set(req.auth?.permissions || []);
        const isOwner = req.auth?.roleId === 'role-owner';
        if (result.poType === 'procurement' && !isOwner && !perms.has('procurement')) {
          return res.status(403).json({ success: false, error: 'Procurement permission required.' });
        }
        if (result.poType === 'supplier' && !isOwner && !perms.has('suppliers') && !perms.has('procurement')) {
          return res.status(403).json({ success: false, error: 'Supplier permission required.' });
        }

        const disposition = req.query.download === '1' ? 'attachment' : 'inline';
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `${disposition}; filename="${result.filename}"`);
        res.setHeader('X-PO-SHA256', result.sha256);
        res.setHeader('Cache-Control', 'no-store');
        return res.send(result.buffer);
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to retrieve Purchase Order PDF.');
      }
    },

    async sendPo(req, res) {
      try {
        const result = await whatsappService.sendPoViaWhatsApp({
          auth: req.auth,
          body: req.body || {}
        });
        return res.json(result);
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to send Purchase Order via WhatsApp.');
      }
    },

    async sendDocument(req, res) {
      try {
        const result = await whatsappService.sendDocumentViaWhatsApp({
          auth: req.auth,
          body: req.body || {}
        });
        return res.json(result);
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to send PDF document via WhatsApp.');
      }
    },

    async getMessageStatus(req, res) {
      try {
        const message = await whatsappService.getMessageStatus({
          auth: req.auth,
          messageId: req.params.messageId
        });
        return res.json({ success: true, message });
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to retrieve WhatsApp message status.');
      }
    },

    async getPoHistory(req, res) {
      try {
        const history = await whatsappService.getPoHistory({
          auth: req.auth,
          poId: req.params.poId
        });
        return res.json({ success: true, history });
      } catch (err) {
        return handleWhatsappError(res, err, 'Failed to retrieve PO WhatsApp history.');
      }
    },

    async webhookVerify(req, res) {
      try {
        const result = await whatsappService.verifyWebhookChallenge(req.query);
        return res.status(result.statusCode).type('text/plain').send(result.body);
      } catch (err) {
        return res.status(500).type('text/plain').send('Webhook verification error');
      }
    },

    async webhookEvent(req, res) {
      try {
        const signatureHeader = req.get('X-Hub-Signature-256') || '';
        const result = await whatsappService.processWebhookPayload({
          rawBody: req.rawBody,
          body: req.body || {},
          signatureHeader
        });
        return res.status(200).json(result);
      } catch (err) {
        const status = err?.statusCode || 500;
        console.error('[WhatsApp Webhook]', err?.message || err);
        return res.status(status).json({ error: err?.message || 'Webhook processing failed' });
      }
    }
  };
}

module.exports = { createWhatsappController };
