const crypto = require('crypto');
const { DEFAULT_TENANT_ID } = require('../../db');
const {
  STATUS_RANK,
  verifyWebhookSignature,
  validateSendPoPayload,
  validateSendDocumentPayload
} = require('../../validators/whatsappValidator');
const { generatePoPdfFromDb } = require('./poPdfService');
const { MetaApiError, createMetaCloudService } = require('./metaCloudService');

function nowIso() {
  return new Date().toISOString();
}

function nowTimestamp() {
  const d = new Date();
  const date = d.toISOString().slice(0, 10);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${date} ${hh}:${mm}`;
}

function unixSecondsToIso(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return nowIso();
  return new Date(n * 1000).toISOString();
}

function getTenantEncryptionKey() {
  const raw =
    process.env.WHATSAPP_TENANT_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.DATABASE_URL ||
    'ab-enterprise-whatsapp-tenant-secret';
  return crypto.createHash('sha256').update(String(raw)).digest();
}

function encryptSecret(plaintext) {
  const val = String(plaintext || '').trim();
  if (!val) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getTenantEncryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecret(stored) {
  const val = String(stored || '').trim();
  if (!val) return '';
  if (!val.startsWith('enc:v1:')) return val;
  try {
    const [, , ivHex, tagHex, encHex] = val.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getTenantEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final()
    ]).toString('utf8');
  } catch {
    return '';
  }
}

function mapWhatsappMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    poId: row.po_id || '',
    poType: row.po_type || 'procurement',
    poNumber: row.po_number || '',
    documentType: row.document_type || 'Purchase Order',
    documentFilename: row.document_filename || '',
    documentSha256: row.document_sha256 || '',
    vendorId: row.vendor_id || '',
    vendorName: row.vendor_name || '',
    recipientPhone: row.recipient_phone || '',
    metaMessageId: row.meta_message_id || '',
    mediaId: row.media_id || '',
    templateName: row.template_name || '',
    messageMode: row.message_mode || 'template',
    messageStatus: row.message_status || 'Pending',
    errorCode: row.error_code || '',
    errorDetails: row.error_details || '',
    sentAt: row.sent_at || '',
    deliveredAt: row.delivered_at || '',
    readAt: row.read_at || '',
    failedAt: row.failed_at || '',
    createdBy: row.created_by || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

function safePublicTenantConfig(tenantRow, credentials) {
  return {
    tenantId: tenantRow.id,
    tenantKey: tenantRow.tenant_key,
    businessName: tenantRow.business_name,
    phoneNumberIdConfigured: Boolean(credentials.phoneNumberId),
    phoneNumberIdPreview: credentials.phoneNumberId
      ? `***${String(credentials.phoneNumberId).slice(-4)}`
      : '',
    businessAccountId: credentials.businessAccountId || '',
    accessTokenConfigured: Boolean(credentials.accessToken),
    appSecretConfigured: Boolean(credentials.appSecret),
    verifyTokenConfigured: Boolean(credentials.verifyToken),
    apiVersion: credentials.apiVersion,
    poTemplateName: credentials.poTemplateName,
    poTemplateLanguage: credentials.poTemplateLanguage,
    docTemplateName: credentials.docTemplateName || '',
    docTemplateLanguage: credentials.docTemplateLanguage || 'en',
    useEnvCredentials: Boolean(tenantRow.use_env_credentials),
    embeddedSignupStatus: tenantRow.embedded_signup_status || 'Not Connected',
    configured: Boolean(credentials.accessToken && credentials.phoneNumberId)
  };
}

function createWhatsappService({ pool, metaCloud = createMetaCloudService(), writeAudit } = {}) {
  let activeMetaCloud = metaCloud;

  function setMetaCloudForTest(mockClient) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('Test override is strictly restricted to NODE_ENV=test');
    }
    activeMetaCloud = mockClient;
  }

  async function resolveTenantAndCredentials(db, tenantId) {
    const cleanTenantId = String(tenantId || DEFAULT_TENANT_ID).trim();
    const { rows } = await db.query(
      'SELECT * FROM whatsapp_tenants WHERE id = $1 LIMIT 1',
      [cleanTenantId]
    );
    const tenant = rows[0];
    if (!tenant) {
      throw Object.assign(new Error(`Tenant (${cleanTenantId}) is not registered for WhatsApp Cloud API.`), {
        statusCode: 403,
        code: 'TENANT_NOT_FOUND'
      });
    }
    if (!tenant.is_active) {
      throw Object.assign(new Error('WhatsApp integration is disabled for this tenant.'), {
        statusCode: 403,
        code: 'TENANT_INACTIVE'
      });
    }

    const dbAccessToken = decryptSecret(tenant.access_token_enc);
    const dbAppSecret = decryptSecret(tenant.app_secret_enc);
    // Strict multi-tenant isolation: only explicitly marked default tenant falls back to env vars.
    const allowEnvFallback = Boolean(tenant.use_env_credentials);

    const credentials = {
      accessToken: dbAccessToken || (allowEnvFallback ? String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim() : ''),
      phoneNumberId:
        String(tenant.phone_number_id || '').trim() ||
        (allowEnvFallback ? String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim() : ''),
      businessAccountId:
        String(tenant.business_account_id || '').trim() ||
        (allowEnvFallback ? String(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim() : ''),
      appSecret: dbAppSecret || (allowEnvFallback ? String(process.env.META_APP_SECRET || '').trim() : ''),
      verifyToken:
        String(tenant.verify_token || '').trim() ||
        (allowEnvFallback ? String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim() : ''),
      apiVersion:
        String(tenant.api_version || '').trim() ||
        String(process.env.WHATSAPP_API_VERSION || 'v22.0').trim(),
      poTemplateName:
        String(tenant.po_template_name || '').trim() ||
        String(process.env.WHATSAPP_PO_TEMPLATE_NAME || 'purchase_order_dispatch').trim(),
      poTemplateLanguage:
        String(tenant.po_template_language || '').trim() ||
        String(process.env.WHATSAPP_PO_TEMPLATE_LANGUAGE || 'en').trim(),
      docTemplateName: String(tenant.doc_template_name || process.env.WHATSAPP_DOC_TEMPLATE_NAME || '').trim(),
      docTemplateLanguage: String(tenant.doc_template_language || 'en').trim()
    };

    return { tenant, credentials };
  }

  async function getPublicConfig(auth) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const { tenant, credentials } = await resolveTenantAndCredentials(pool, tenantId);
    return safePublicTenantConfig(tenant, credentials);
  }

  async function updateTenantConfig(auth, payload = {}) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const { tenant } = await resolveTenantAndCredentials(pool, tenantId);
    const now = nowIso();

    const phoneNumberId =
      payload.phoneNumberId !== undefined ? String(payload.phoneNumberId || '').trim() : tenant.phone_number_id;
    const businessAccountId =
      payload.businessAccountId !== undefined
        ? String(payload.businessAccountId || '').trim()
        : tenant.business_account_id;
    const verifyToken =
      payload.verifyToken !== undefined ? String(payload.verifyToken || '').trim() : tenant.verify_token;
    const apiVersion =
      payload.apiVersion !== undefined ? String(payload.apiVersion || 'v22.0').trim() : tenant.api_version;
    const poTemplateName =
      payload.poTemplateName !== undefined
        ? String(payload.poTemplateName || '').trim()
        : tenant.po_template_name;
    const poTemplateLanguage =
      payload.poTemplateLanguage !== undefined
        ? String(payload.poTemplateLanguage || 'en').trim()
        : tenant.po_template_language;
    const docTemplateName =
      payload.docTemplateName !== undefined
        ? String(payload.docTemplateName || '').trim()
        : tenant.doc_template_name;

    const accessTokenEnc =
      payload.accessToken !== undefined && String(payload.accessToken).trim()
        ? encryptSecret(payload.accessToken)
        : tenant.access_token_enc;
    const appSecretEnc =
      payload.appSecret !== undefined && String(payload.appSecret).trim()
        ? encryptSecret(payload.appSecret)
        : tenant.app_secret_enc;

    const updatedRes = await pool.query(
      `UPDATE whatsapp_tenants
       SET phone_number_id = $1,
           business_account_id = $2,
           access_token_enc = $3,
           app_secret_enc = $4,
           verify_token = $5,
           api_version = $6,
           po_template_name = $7,
           po_template_language = $8,
           doc_template_name = $9,
           updated_at = $10
       WHERE id = $11
       RETURNING *`,
      [
        phoneNumberId,
        businessAccountId,
        accessTokenEnc,
        appSecretEnc,
        verifyToken,
        apiVersion || 'v22.0',
        poTemplateName || 'purchase_order_dispatch',
        poTemplateLanguage || 'en',
        docTemplateName || '',
        now,
        tenantId
      ]
    );

    const refreshed = await resolveTenantAndCredentials(pool, tenantId);
    return safePublicTenantConfig(updatedRes.rows[0], refreshed.credentials);
  }

  async function getPoPdf(poId, poType = 'auto') {
    return generatePoPdfFromDb(pool, poId, poType);
  }

  async function sendPoViaWhatsApp({ auth, body }) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const validated = validateSendPoPayload(body);

    const { credentials } = await resolveTenantAndCredentials(pool, tenantId);
    if (!credentials.accessToken || !credentials.phoneNumberId) {
      throw new MetaApiError(
        'WhatsApp Cloud API credentials are not configured for this tenant. Configure WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in backend environment.',
        { statusCode: 503, code: 'WHATSAPP_NOT_CONFIGURED' }
      );
    }

    const poPdf = await generatePoPdfFromDb(pool, validated.poId, validated.poType);

    // Permission check matched strictly against resolved PO type
    const perms = new Set(auth?.permissions || []);
    const isOwner = auth?.roleId === 'role-owner';
    if (poPdf.poType === 'procurement' && !isOwner && !perms.has('procurement')) {
      throw Object.assign(new Error('Admin procurement permission is required to send Purchase Orders.'), {
        statusCode: 403,
        code: 'FORBIDDEN'
      });
    }
    if (poPdf.poType === 'supplier' && !isOwner && !perms.has('suppliers') && !perms.has('procurement')) {
      throw Object.assign(new Error('Purchase Order permission is required to send Purchase Orders.'), {
        statusCode: 403,
        code: 'FORBIDDEN'
      });
    }

    // Duplicate send / double-click prevention
    if (validated.idempotencyKey) {
      const existingRes = await pool.query(
        'SELECT * FROM whatsapp_messages WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1',
        [tenantId, validated.idempotencyKey]
      );
      if (existingRes.rows[0]) {
        const existing = mapWhatsappMessage(existingRes.rows[0]);
        if (existing.messageStatus === 'Pending') {
          throw Object.assign(
            new Error(`A WhatsApp dispatch for ${poPdf.poNumber} is already in progress.`),
            { statusCode: 409, code: 'DUPLICATE_SEND_IN_PROGRESS' }
          );
        }
        return {
          success: existing.messageStatus !== 'Failed',
          duplicatePrevented: true,
          message: existing
        };
      }
    }

    const inflightRes = await pool.query(
      `SELECT id, created_at FROM whatsapp_messages
       WHERE tenant_id = $1 AND po_id = $2 AND message_status = 'Pending'
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, poPdf.poId]
    );
    if (inflightRes.rows[0]) {
      const ageMs = Date.now() - Date.parse(inflightRes.rows[0].created_at || '');
      if (!Number.isNaN(ageMs) && ageMs < 60 * 1000) {
        throw Object.assign(
          new Error(`Purchase Order ${poPdf.poNumber} is currently being sent via WhatsApp. Please wait.`),
          { statusCode: 409, code: 'DUPLICATE_SEND_IN_PROGRESS' }
        );
      }
    }

    const templateName = validated.templateName || credentials.poTemplateName;
    const templateLanguage = validated.templateLanguage || credentials.poTemplateLanguage;

    const msgId = `WA-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = nowIso();

    try {
      await pool.query(
        `INSERT INTO whatsapp_messages (
          id, tenant_id, po_id, po_type, po_number, document_type, document_filename, document_sha256,
          vendor_id, vendor_name, recipient_phone, template_name, message_mode, message_status,
          idempotency_key, created_by, created_by_id, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Pending',$14,$15,$16,$17,$17)`,
        [
          msgId,
          tenantId,
          poPdf.poId,
          poPdf.poType,
          poPdf.poNumber,
          'Purchase Order',
          poPdf.filename,
          poPdf.sha256,
          poPdf.vendorId,
          poPdf.vendorName,
          validated.vendorPhone,
          validated.sendMode === 'template' ? templateName : '',
          validated.sendMode,
          validated.idempotencyKey,
          auth?.user?.name || 'Admin',
          auth?.user?.id || '',
          createdAt
        ]
      );
    } catch (dbErr) {
      if (dbErr?.code === '23505' && validated.idempotencyKey) {
        const dup = await pool.query(
          'SELECT * FROM whatsapp_messages WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1',
          [tenantId, validated.idempotencyKey]
        );
        if (dup.rows[0]) {
          return {
            success: true,
            duplicatePrevented: true,
            message: mapWhatsappMessage(dup.rows[0])
          };
        }
      }
      throw dbErr;
    }

    try {
      const uploaded = await activeMetaCloud.uploadMedia({
        credentials,
        buffer: poPdf.buffer,
        filename: poPdf.filename,
        mimeType: 'application/pdf'
      });

      await pool.query('UPDATE whatsapp_messages SET media_id = $1, updated_at = $2 WHERE id = $3', [
        uploaded.mediaId,
        nowIso(),
        msgId
      ]);

      let sendResult;
      if (validated.sendMode === 'document') {
        sendResult = await activeMetaCloud.sendDocumentMessage({
          credentials,
          to: validated.vendorPhone,
          mediaId: uploaded.mediaId,
          filename: poPdf.filename,
          caption:
            validated.customCaption ||
            `Purchase Order ${poPdf.poNumber} from AB ENTERPRISE (${poPdf.projectName})`
        });
      } else {
        sendResult = await activeMetaCloud.sendTemplateMessage({
          credentials,
          to: validated.vendorPhone,
          templateName,
          templateLanguage,
          mediaId: uploaded.mediaId,
          filename: poPdf.filename,
          bodyParameters: [poPdf.vendorName || 'Vendor', poPdf.poNumber]
        });
      }

      const submittedAt = nowIso();
      const updatedRes = await pool.query(
        `UPDATE whatsapp_messages
         SET meta_message_id = $1,
             message_status = 'Submitted',
             sent_at = $2,
             meta_response = $3,
             updated_at = $2
         WHERE id = $4
         RETURNING *`,
        [sendResult.messageId, submittedAt, JSON.stringify(sendResult.raw || {}), msgId]
      );

      // Update Draft Procurement PO -> Sent to Vendor only after Meta API accepted request
      if (poPdf.poType === 'procurement' && poPdf.status === 'Draft') {
        const ts = nowTimestamp();
        await pool.query(
          `UPDATE procurement_purchase_orders
           SET status = 'Sent to Vendor',
               sent_at = $1,
               sent_recipient = $2,
               updated_at = $1
           WHERE id = $3 AND status = 'Draft'`,
          [ts, `WhatsApp +${validated.vendorPhone}`, poPdf.poId]
        );
        await pool.query(
          `INSERT INTO purchase_order_history
             (id, purchase_order_id, from_status, to_status, action, remarks, actor_name, actor_role, created_at)
           VALUES ($1, $2, 'Draft', 'Sent to Vendor', 'Sent PO via WhatsApp', $3, $4, $5, $6)`,
          [
            `POH-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            poPdf.poId,
            `Meta Cloud API Msg ID: ${sendResult.messageId} (+${validated.vendorPhone})`,
            auth?.user?.name || 'Admin',
            auth?.roleName || 'Owner / Admin',
            ts
          ]
        );
      }

      if (writeAudit) {
        const client = await pool.connect();
        try {
          await writeAudit(
            client,
            'WhatsApp Cloud API',
            'PO Sent via WhatsApp',
            `${poPdf.poNumber} -> +${validated.vendorPhone} (Meta ID: ${sendResult.messageId})`,
            { user: auth?.user?.name || 'Admin', role: auth?.roleName || 'Owner / Admin' }
          );
        } finally {
          client.release();
        }
      }

      return {
        success: true,
        duplicatePrevented: false,
        message: mapWhatsappMessage(updatedRes.rows[0])
      };
    } catch (err) {
      const failedAt = nowIso();
      await pool.query(
        `UPDATE whatsapp_messages
         SET message_status = 'Failed',
             error_code = $1,
             error_details = $2,
             failed_at = $3,
             meta_response = $4,
             updated_at = $3
         WHERE id = $5`,
        [
          String(err.code || 'WHATSAPP_SEND_FAILED'),
          String(err.message || 'Meta WhatsApp API send failed'),
          failedAt,
          JSON.stringify(err.raw || {}),
          msgId
        ]
      );
      throw err;
    }
  }

  async function sendDocumentViaWhatsApp({ auth, body }) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const validated = validateSendDocumentPayload(body);
    const { credentials } = await resolveTenantAndCredentials(pool, tenantId);

    if (!credentials.accessToken || !credentials.phoneNumberId) {
      throw new MetaApiError(
        'WhatsApp Cloud API credentials are not configured for this tenant. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.',
        { statusCode: 503, code: 'WHATSAPP_NOT_CONFIGURED' }
      );
    }

    if (validated.idempotencyKey) {
      const existingRes = await pool.query(
        'SELECT * FROM whatsapp_messages WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1',
        [tenantId, validated.idempotencyKey]
      );
      if (existingRes.rows[0]) {
        return {
          success: existingRes.rows[0].message_status !== 'Failed',
          duplicatePrevented: true,
          message: mapWhatsappMessage(existingRes.rows[0])
        };
      }
    }

    const sha256 = crypto.createHash('sha256').update(validated.pdfBuffer).digest('hex');
    const msgId = `WA-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = nowIso();

    const useTemplate =
      validated.sendMode === 'template' && Boolean(validated.templateName || credentials.docTemplateName);
    const templateName = useTemplate ? validated.templateName || credentials.docTemplateName : '';

    await pool.query(
      `INSERT INTO whatsapp_messages (
        id, tenant_id, po_id, po_type, po_number, document_type, document_filename, document_sha256,
        vendor_id, vendor_name, recipient_phone, template_name, message_mode, message_status,
        idempotency_key, created_by, created_by_id, created_at, updated_at
      ) VALUES ($1,$2,$3,'document',$4,$5,$6,$7,'',$8,$9,$10,$11,'Pending',$12,$13,$14,$15,$15)`,
      [
        msgId,
        tenantId,
        validated.documentId,
        validated.documentNumber,
        validated.documentType,
        validated.filename,
        sha256,
        validated.recipientName,
        validated.recipientPhone,
        templateName,
        useTemplate ? 'template' : 'document',
        validated.idempotencyKey,
        auth?.user?.name || 'Admin',
        auth?.user?.id || '',
        createdAt
      ]
    );

    try {
      const uploaded = await activeMetaCloud.uploadMedia({
        credentials,
        buffer: validated.pdfBuffer,
        filename: validated.filename,
        mimeType: 'application/pdf'
      });

      const sendResult = useTemplate
        ? await activeMetaCloud.sendTemplateMessage({
            credentials,
            to: validated.recipientPhone,
            templateName,
            templateLanguage: validated.templateLanguage || credentials.docTemplateLanguage || 'en',
            mediaId: uploaded.mediaId,
            filename: validated.filename,
            bodyParameters: [validated.recipientName, validated.documentNumber || validated.documentType]
          })
        : await activeMetaCloud.sendDocumentMessage({
            credentials,
            to: validated.recipientPhone,
            mediaId: uploaded.mediaId,
            filename: validated.filename,
            caption:
              validated.caption ||
              `${validated.documentType}${validated.documentNumber ? ` ${validated.documentNumber}` : ''} — AB ENTERPRISE`
          });

      const sentAt = nowIso();
      const updatedRes = await pool.query(
        `UPDATE whatsapp_messages
         SET media_id = $1,
             meta_message_id = $2,
             message_status = 'Submitted',
             sent_at = $3,
             meta_response = $4,
             updated_at = $3
         WHERE id = $5
         RETURNING *`,
        [uploaded.mediaId, sendResult.messageId, sentAt, JSON.stringify(sendResult.raw || {}), msgId]
      );

      return {
        success: true,
        duplicatePrevented: false,
        message: mapWhatsappMessage(updatedRes.rows[0])
      };
    } catch (err) {
      const failedAt = nowIso();
      await pool.query(
        `UPDATE whatsapp_messages
         SET message_status = 'Failed',
             error_code = $1,
             error_details = $2,
             failed_at = $3,
             meta_response = $4,
             updated_at = $3
         WHERE id = $5`,
        [
          String(err.code || 'WHATSAPP_SEND_FAILED'),
          String(err.message || 'Meta WhatsApp API send failed'),
          failedAt,
          JSON.stringify(err.raw || {}),
          msgId
        ]
      );
      throw err;
    }
  }

  async function getMessageStatus({ auth, messageId }) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const cleanId = String(messageId || '').trim();
    if (!cleanId) {
      throw Object.assign(new Error('messageId is required.'), { statusCode: 400 });
    }
    const { rows } = await pool.query(
      `SELECT * FROM whatsapp_messages
       WHERE tenant_id = $1 AND (meta_message_id = $2 OR id = $2)
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, cleanId]
    );
    if (!rows[0]) {
      throw Object.assign(new Error('WhatsApp message record not found for this tenant.'), { statusCode: 404 });
    }
    return mapWhatsappMessage(rows[0]);
  }

  async function getPoHistory({ auth, poId }) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const cleanPoId = String(poId || '').trim();
    if (!cleanPoId) {
      throw Object.assign(new Error('poId is required.'), { statusCode: 400 });
    }
    const { rows } = await pool.query(
      `SELECT * FROM whatsapp_messages
       WHERE tenant_id = $1 AND po_id = $2
       ORDER BY created_at DESC LIMIT 100`,
      [tenantId, cleanPoId]
    );
    return rows.map(mapWhatsappMessage);
  }

  async function listRecentMessages(db, auth) {
    const tenantId = auth?.user?.tenantId || DEFAULT_TENANT_ID;
    const { rows } = await db.query(
      `SELECT * FROM whatsapp_messages
       WHERE tenant_id = $1
       ORDER BY created_at DESC LIMIT 200`,
      [tenantId]
    );
    return rows.map(mapWhatsappMessage);
  }

  async function verifyWebhookChallenge(query = {}) {
    const mode = String(query['hub.mode'] || '').trim();
    const token = String(query['hub.verify_token'] || '').trim();
    const challenge = String(query['hub.challenge'] || '');

    if (mode !== 'subscribe' || !token) {
      return { ok: false, statusCode: 403, body: 'Forbidden' };
    }

    const candidates = new Set();
    if (process.env.WHATSAPP_VERIFY_TOKEN) {
      candidates.add(String(process.env.WHATSAPP_VERIFY_TOKEN).trim());
    }
    const { rows } = await pool.query(
      `SELECT verify_token FROM whatsapp_tenants WHERE is_active = true AND verify_token <> ''`
    );
    for (const r of rows) {
      if (r.verify_token) candidates.add(String(r.verify_token).trim());
    }

    const tokenDigest = crypto.createHash('sha256').update(token).digest();
    for (const expected of candidates) {
      const expectedDigest = crypto.createHash('sha256').update(expected).digest();
      if (crypto.timingSafeEqual(tokenDigest, expectedDigest)) {
        return { ok: true, statusCode: 200, body: challenge };
      }
    }

    return { ok: false, statusCode: 403, body: 'Invalid verify token' };
  }

  async function resolveWebhookAppSecrets(phoneNumberId) {
    const secrets = [];
    if (phoneNumberId) {
      const { rows } = await pool.query(
        'SELECT app_secret_enc, use_env_credentials FROM whatsapp_tenants WHERE phone_number_id = $1 AND is_active = true LIMIT 1',
        [String(phoneNumberId).trim()]
      );
      const t = rows[0];
      if (t?.app_secret_enc) {
        const decrypted = decryptSecret(t.app_secret_enc);
        if (decrypted) secrets.push(decrypted);
      }
      if (t?.use_env_credentials && process.env.META_APP_SECRET) {
        secrets.push(String(process.env.META_APP_SECRET).trim());
      }
    }
    if (secrets.length === 0 && process.env.META_APP_SECRET) {
      secrets.push(String(process.env.META_APP_SECRET).trim());
    }
    return Array.from(new Set(secrets.filter(Boolean)));
  }

  async function processWebhookPayload({ rawBody, body, signatureHeader }) {
    const firstPhoneId =
      body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id || '';
    const secrets = await resolveWebhookAppSecrets(firstPhoneId);
    if (secrets.length === 0) {
      throw Object.assign(
        new Error('META_APP_SECRET is not configured. Rejecting unverified webhook.'),
        { statusCode: 401, code: 'WEBHOOK_SECRET_MISSING' }
      );
    }

    let sigVerified = false;
    for (const secret of secrets) {
      const check = verifyWebhookSignature(rawBody, signatureHeader, secret);
      if (check.valid) {
        sigVerified = true;
        break;
      }
    }
    if (!sigVerified) {
      throw Object.assign(new Error('Invalid X-Hub-Signature-256 webhook signature.'), {
        statusCode: 401,
        code: 'INVALID_WEBHOOK_SIGNATURE'
      });
    }

    const entries = Array.isArray(body?.entry) ? body.entry : [];
    let processedCount = 0;
    let duplicateCount = 0;

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        if (change?.field && change.field !== 'messages') continue;
        const val = change?.value || {};
        const phoneNumberId = String(val?.metadata?.phone_number_id || '').trim();
        const statuses = Array.isArray(val?.statuses) ? val.statuses : [];

        for (const st of statuses) {
          const metaMessageId = String(st?.id || '').trim();
          const rawStatus = String(st?.status || '').trim().toLowerCase();
          if (!metaMessageId || !rawStatus) continue;

          const statusMap = {
            sent: 'Sent',
            delivered: 'Delivered',
            read: 'Read',
            failed: 'Failed'
          };
          const mappedStatus = statusMap[rawStatus];
          if (!mappedStatus) continue;

          const eventIso = unixSecondsToIso(st.timestamp);
          const eventHash = crypto
            .createHash('sha256')
            .update(`${phoneNumberId}:${metaMessageId}:${mappedStatus}:${st.timestamp || ''}`)
            .digest('hex');

          const evtRes = await pool.query(
            `INSERT INTO whatsapp_webhook_events
               (id, event_hash, phone_number_id, meta_message_id, event_status, event_timestamp, payload, received_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (event_hash) DO NOTHING
             RETURNING id`,
            [
              `WHE-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
              eventHash,
              phoneNumberId,
              metaMessageId,
              mappedStatus,
              String(st.timestamp || ''),
              JSON.stringify(st),
              nowIso()
            ]
          );

          if (!evtRes.rows[0]) {
            duplicateCount += 1;
            continue;
          }

          const msgRes = await pool.query(
            'SELECT * FROM whatsapp_messages WHERE meta_message_id = $1 LIMIT 1',
            [metaMessageId]
          );
          const existing = msgRes.rows[0];
          if (!existing) continue;

          const currentRank = STATUS_RANK[existing.message_status] ?? 0;
          const nextRank = STATUS_RANK[mappedStatus] ?? 0;
          const nextStatus =
            mappedStatus === 'Failed' && existing.message_status !== 'Delivered' && existing.message_status !== 'Read'
              ? 'Failed'
              : nextRank >= currentRank
                ? mappedStatus
                : existing.message_status;

          const errObj = Array.isArray(st.errors) && st.errors[0] ? st.errors[0] : null;
          const errCode = errObj?.code ? String(errObj.code) : existing.error_code || '';
          const errDetails =
            errObj?.error_data?.details || errObj?.message || errObj?.title || existing.error_details || '';

          await pool.query(
            `UPDATE whatsapp_messages
             SET message_status = $1,
                 sent_at = CASE WHEN $2 = 'Sent' AND sent_at = '' THEN $3 ELSE sent_at END,
                 delivered_at = CASE WHEN $2 = 'Delivered' AND delivered_at = '' THEN $3 ELSE delivered_at END,
                 read_at = CASE WHEN $2 = 'Read' AND read_at = '' THEN $3 ELSE read_at END,
                 failed_at = CASE WHEN $2 = 'Failed' AND failed_at = '' THEN $3 ELSE failed_at END,
                 error_code = $4,
                 error_details = $5,
                 updated_at = $6
             WHERE id = $7`,
            [nextStatus, mappedStatus, eventIso, errCode, errDetails, nowIso(), existing.id]
          );

          await pool.query(
            'UPDATE whatsapp_webhook_events SET tenant_id = $1 WHERE id = $2',
            [existing.tenant_id, evtRes.rows[0].id]
          );
          processedCount += 1;
        }
      }
    }

    return { ok: true, processed: processedCount, duplicatesIgnored: duplicateCount };
  }

  return {
    setMetaCloudForTest,
    resolveTenantAndCredentials,
    getPublicConfig,
    updateTenantConfig,
    getPoPdf,
    sendPoViaWhatsApp,
    sendDocumentViaWhatsApp,
    getMessageStatus,
    getPoHistory,
    listRecentMessages,
    verifyWebhookChallenge,
    processWebhookPayload
  };
}

module.exports = { createWhatsappService, encryptSecret, decryptSecret };
