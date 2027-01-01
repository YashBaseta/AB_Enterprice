import { test, expect } from '@playwright/test';
import { jsPDF } from 'jspdf';

const ADMIN_USER = process.env.QA_ADMIN_USER || 'AB_Enterprise';
const ADMIN_PASS = process.env.QA_ADMIN_PASS || 'Ab@enterprise#123';

test.describe('AB ENTERPRISE HVAC ERP End-to-End Suite', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__qaOpenedUrls = [];
      window.open = (url) => {
        window.__qaOpenedUrls.push(String(url));
        return { close() {} };
      };
      window.print = () => {};
    });
  });

  test('Login UI, SEO metadata, theme enforcement, and URL hash navigation', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('[title*="Theme"]')).toHaveCount(0);
    await expect(page.locator('h1')).toHaveCount(1);

    const metaDesc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(Boolean(metaDesc && metaDesc.length > 20)).toBeTruthy();

    const robotsRes = await page.request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain('User-agent');

    // Invalid login stays unauthenticated cleanly
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', 'wrongpassword');
    await page.click('button[type="submit"]');
    await expect(page.locator('[role="alert"]')).toContainText('Invalid');
    await expect(page.locator('#login-user-id')).toBeVisible();

    // Valid login
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    // Hash routing persistence across reload + Back/Forward
    await page.click('button.nav-item:has-text("Customers & Sites")');
    await expect(page).toHaveURL(/#customers$/);
    await expect(page.locator('h1.page-title')).toContainText('Customers');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('h1.page-title')).toContainText('Customers');

    await page.click('button.nav-item:has-text("Quotations & BOQ")');
    await expect(page).toHaveURL(/#quotations$/);
    await page.goBack();
    await expect(page).toHaveURL(/#customers$/);
    await expect(page.locator('h1.page-title')).toContainText('Customers');
    await page.goForward();
    await expect(page).toHaveURL(/#quotations$/);

    // Clicking outside modal backdrop does NOT close modal; Close button or Escape does
    await page.click('button:has-text("Manual Quotation")');
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await page.locator('.modal-backdrop').click({ position: { x: 8, y: 8 } });
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    // Global Search empty state + Escape dismissal
    const searchInput = page.locator('.search-box input');
    await searchInput.fill('ZZZZ_NO_MATCH_9999');
    await expect(page.locator('.search-dropdown')).toContainText('No matching records found.');
    await searchInput.press('Escape');
    await expect(page.locator('.search-dropdown')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('Responsive viewports (320px to 1920px) have zero horizontal page overflow', async ({ page }) => {
    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    const widths = [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920];
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.waitForTimeout(80);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    }
  });

  test('Delivery Challan supports multi-item entry plus Excel/CSV and PDF upload', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    await page.click('button.nav-item:has-text("Material Dispatch & DC")');
    await expect(page.locator('h1.page-title')).toContainText('Material Dispatch');
    await page.click('button:has-text("Create Site Delivery Challan")');
    await expect(page.locator('#dc-form')).toBeVisible();

    // 1. Upload real XLSX items -> adds all extracted rows automatically
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
    const crc32 = (buf) => {
      let crc = 0xffffffff;
      for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      return (crc ^ 0xffffffff) >>> 0;
    };
    const buildSimpleXlsx = (rows) => {
      const files = new Map();
      files.set('[Content_Types].xml', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'));
      files.set('_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'));
      files.set('xl/workbook.xml', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Items" sheetId="1" r:id="rId1"/></sheets></workbook>'));
      files.set('xl/_rels/workbook.xml.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'));
      const xmlRows = rows.map((r, rIdx) => {
        const cells = r.map((v, cIdx) => {
          const ref = `${String.fromCharCode(65 + cIdx)}${rIdx + 1}`;
          if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t>${String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></is></c>`;
        }).join('');
        return `<row r="${rIdx + 1}">${cells}</row>`;
      }).join('');
      files.set('xl/worksheets/sheet1.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`));
      const locals = [];
      const cds = [];
      let offset = 0;
      for (const [name, data] of files.entries()) {
        const nb = Buffer.from(name);
        const c = crc32(data);
        const lh = Buffer.alloc(30 + nb.length);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt32LE(c, 14);
        lh.writeUInt32LE(data.length, 18);
        lh.writeUInt32LE(data.length, 22);
        lh.writeUInt16LE(nb.length, 26);
        nb.copy(lh, 30);
        const cd = Buffer.alloc(46 + nb.length);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt32LE(c, 16);
        cd.writeUInt32LE(data.length, 20);
        cd.writeUInt32LE(data.length, 24);
        cd.writeUInt16LE(nb.length, 28);
        cd.writeUInt32LE(offset, 42);
        nb.copy(cd, 46);
        locals.push(lh, data);
        cds.push(cd);
        offset += lh.length + data.length;
      }
      const cdBuf = Buffer.concat(cds);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(files.size, 8);
      eocd.writeUInt16LE(files.size, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...locals, cdBuf, eocd]);
    };

    const xlsxBuffer = buildSimpleXlsx([
      ['Sr', 'Description', 'Size', 'Qty', 'Unit', 'Rate'],
      [1, 'VRV Outdoor Unit', '16 HP', 2, 'NOS', 240000],
      [2, 'Hard Copper Pipe', '1-1/8 in', 30, 'RMT', 650]
    ]);
    await page.setInputFiles('#dc-form input[type="file"]', {
      name: 'site-dispatch.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuffer
    });
    await expect(page.locator('#dc-form')).toContainText('Added 2 item(s) from site-dispatch.xlsx');
    await expect(page.locator('#dc-form .dc-line-grid:not(.line-grid-header)')).toHaveCount(2);

    // 2. Upload a real multi-item PDF -> appends extracted items too
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    pdf.text('DISPATCH LIST', 40, 40);
    pdf.text('Item', 40, 70);
    pdf.text('Size', 220, 70);
    pdf.text('Qty', 310, 70);
    pdf.text('Unit', 370, 70);
    pdf.text('Rate', 430, 70);
    pdf.text('Y-Branch Copper Kit', 40, 95);
    pdf.text('Y-20', 220, 95);
    pdf.text('5', 310, 95);
    pdf.text('SET', 370, 95);
    pdf.text('3200', 430, 95);
    pdf.text('Canvas Duct Connector', 40, 115);
    pdf.text('600mm', 220, 115);
    pdf.text('4', 310, 115);
    pdf.text('NOS', 370, 115);
    pdf.text('850', 430, 115);
    const pdfBuf = Buffer.from(pdf.output('arraybuffer'));

    await page.setInputFiles('#dc-form input[type="file"]', {
      name: 'extra-dispatch.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });
    await expect(page.locator('#dc-form')).toContainText('Added 2 item(s) from extra-dispatch.pdf');
    await expect(page.locator('#dc-form .dc-line-grid:not(.line-grid-header)')).toHaveCount(4);

    // 3. Also test + Add Item manually -> 5 items total
    await page.click('#dc-form button:has-text("+ Add Item")');
    await expect(page.locator('#dc-form .dc-line-grid:not(.line-grid-header)')).toHaveCount(5);
    const lastRow = page.locator('#dc-form .dc-line-grid:not(.line-grid-header)').nth(4);
    await lastRow.locator('input[placeholder*="Item / material"]').fill('GI Anchor Fasteners');
    await lastRow.locator('input[placeholder="Qty"]').fill('50');

    // Fill Job Ref & Transporter, save, check mobile fit
    const uniqueRef = `DC-MULTI-${Date.now().toString().slice(-5)}`;
    await page.locator('#dc-form .form-group:has(label:has-text("Select or Enter Job")) input').fill(uniqueRef);
    await page.locator('#dc-form .form-group:has(label:has-text("Transporter")) input').fill('TCI Express');
    await page.click('button[form="dc-form"]');
    await expect(page.locator(`td:has-text("${uniqueRef}")`)).toBeVisible();
    await expect(page.locator(`tr:has-text("${uniqueRef}")`)).toContainText('5 items');
    await expect(page.locator(`tr:has-text("${uniqueRef}")`)).toContainText('91');

    // 4. Open Challan PDF modal and verify all 5 items appear
    await page.locator(`tr:has-text("${uniqueRef}") button:has-text("Challan PDF")`).click();
    await expect(page.locator('.print-doc')).toContainText('VRV Outdoor Unit');
    await expect(page.locator('.print-doc')).toContainText('Y-Branch Copper Kit');
    await expect(page.locator('.print-doc')).toContainText('GI Anchor Fasteners');
    await expect(page.locator('.print-doc')).toContainText('TOTAL (5 items)');

    // 5. Verify mobile 375px modal overflow = 0 even with 5 items!
    await page.click('.modal-header button[aria-label="Close"]');
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator(`tr:has-text("${uniqueRef}") button:has-text("Edit")`).click();
    await page.waitForSelector('#dc-form');
    const mobOv = await page.evaluate(() => {
      const m = document.querySelector('.modal-body');
      return { docW: document.documentElement.scrollWidth, winW: window.innerWidth, mW: m.scrollWidth, cW: m.clientWidth };
    });
    expect(mobOv.docW).toBeLessThanOrEqual(mobOv.winW);
    expect(mobOv.mW).toBeLessThanOrEqual(mobOv.cW);

    await page.click('.modal-header button[aria-label="Close"]');
    await page.setViewportSize({ width: 1366, height: 768 });

    // 6. Reopen Create Challan and verify previously dispatched items appear in Description dropdown
    await page.click('button:has-text("Create Site Delivery Challan")');
    await expect(page.locator('#dc-form')).toBeVisible();
    const dcReuseRow = page.locator('#dc-form .dc-line-grid:not(.line-grid-header)').first();
    await dcReuseRow.locator('button[aria-label="Toggle Dispatch Item options"]').click();
    await expect(dcReuseRow.locator('.status-dropdown-menu')).toContainText('VRV Outdoor Unit');
    await dcReuseRow.locator('.status-dropdown-menu button:has-text("VRV Outdoor Unit")').first().click();
    await expect(dcReuseRow.locator('input[placeholder*="Item / material"]')).toHaveValue('VRV Outdoor Unit');
    await expect(dcReuseRow.locator('input[placeholder="Size / Spec"]')).toHaveValue('16 HP');
    await expect(dcReuseRow.locator('input[placeholder="Rate ₹"]')).toHaveValue('240000');
    await page.click('.modal-header button[aria-label="Close"]');

    expect(pageErrors).toEqual([]);
  });

  test('Suppliers & POs includes Invoice Creator tab with PO auto-fill, multi-item GST PDF, and status controls', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    await page.click('button.nav-item:has-text("Suppliers & POs")');
    await expect(page.locator('h1.page-title')).toContainText('HVAC Suppliers');

    // Verify 3rd tab "Invoice Creator" right next to "Purchase Orders"
    await page.click('button.tab-btn:has-text("Invoice Creator")');
    await page.click('button:has-text("New Supplier Invoice")');
    await expect(page.locator('#sup-inv-form')).toBeVisible();

    // Verify PO ComboInput supports both dropdown options and manual text entry
    await expect(page.locator('#sup-inv-form button[aria-label="Purchase Order Reference"]')).toBeVisible();
    await page.locator('#sup-inv-form button[aria-label="Purchase Order Reference"]').click();
    await expect(page.locator('#sup-inv-form .status-dropdown-menu')).toBeVisible();
    await page.locator('#sup-inv-form input[placeholder="Select PO or enter PO # manually..."]').fill('EXT-PO-7788');

    const uniqueSup = `VendorInv_${Date.now().toString().slice(-4)}`;
    const manualSupBtn = page.locator('#sup-inv-form button:has-text("+ Enter Supplier Manually")');
    if (await manualSupBtn.isVisible()) await manualSupBtn.click();
    await page.locator('#sup-inv-form input[placeholder*="supplier / vendor name"]').fill(uniqueSup);
    await page.locator('#sup-inv-form input[placeholder*="SUP-BILL"]').fill('BILL-909');
    const row1 = page.locator('#sup-inv-form .sup-inv-line-grid:not(.line-grid-header)').first();
    await row1.locator('input[placeholder*="description"]').fill('Scroll Compressor 5TR');
    await row1.locator('input[placeholder="Qty"]').fill('2');
    await row1.locator('input[placeholder="Rate ₹"]').fill('25000');

    await page.click('#sup-inv-form button:has-text("+ Add Item")');
    const row2 = page.locator('#sup-inv-form .sup-inv-line-grid:not(.line-grid-header)').nth(1);
    await row2.locator('input[placeholder*="description"]').fill('Thermal Expansion Valve');
    await row2.locator('input[placeholder="Qty"]').fill('2');
    await row2.locator('input[placeholder="Rate ₹"]').fill('1500');

    await page.click('button[form="sup-inv-form"]');
    await expect(page.locator(`tr:has-text("${uniqueSup}")`)).toBeVisible();
    await expect(page.locator(`tr:has-text("${uniqueSup}")`)).toContainText('2 items');
    await expect(page.locator(`tr:has-text("${uniqueSup}")`)).toContainText('EXT-PO-7788');

    // Row-click opens full details popup with line items, while buttons/selects still work independently
    await page.locator(`tr:has-text("${uniqueSup}") td`).first().click();
    await expect(page.locator('.row-detail-root')).toBeVisible();
    await expect(page.locator('.row-detail-root')).toContainText('EXT-PO-7788');
    await expect(page.locator('.row-detail-root')).toContainText('Scroll Compressor 5TR');
    await page.click('.modal-footer button:has-text("Close")');
    await expect(page.locator('.row-detail-root')).toHaveCount(0);

    // Inline status toggle does NOT open row detail popup
    await page.locator(`tr:has-text("${uniqueSup}") select`).selectOption('Paid');
    await expect(page.locator(`tr:has-text("${uniqueSup}") select`)).toHaveValue('Paid');
    await expect(page.locator('.row-detail-root')).toHaveCount(0);

    // Printable PDF modal check & document.title prefill for Save as PDF
    await page.locator(`tr:has-text("${uniqueSup}") button:has-text("PDF")`).click();
    await expect(page.locator('.print-doc')).toContainText('PURCHASE / SUPPLIER INVOICE');
    await expect(page).toHaveTitle(/^SINV-2026-\d+/);
    await expect(page.locator('.print-doc')).toContainText('EXT-PO-7788');
    await expect(page.locator('.print-doc')).toContainText('Scroll Compressor 5TR');
    await expect(page.locator('.print-doc')).toContainText('Thermal Expansion Valve');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-doc')).toBeVisible();
    const printBox = await page.locator('.print-doc').boundingBox();
    expect(printBox && printBox.height > 200 && printBox.width > 200).toBeTruthy();
    await page.emulateMedia({ media: 'screen' });
    await page.click('.modal-header button[aria-label="Close"]');
    await expect(page).toHaveTitle(/AB ENTERPRISE/);

    // Mobile 375px modal overflow check
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator(`tr:has-text("${uniqueSup}") button:has-text("Edit")`).click();
    await page.waitForSelector('#sup-inv-form');
    const mobOv = await page.evaluate(() => {
      const m = document.querySelector('.modal-body');
      return { docW: document.documentElement.scrollWidth, winW: window.innerWidth, mW: m.scrollWidth, cW: m.clientWidth };
    });
    expect(mobOv.docW).toBeLessThanOrEqual(mobOv.winW);
    expect(mobOv.mW).toBeLessThanOrEqual(mobOv.cW);

    await page.click('.modal-header button[aria-label="Close"]');
    await page.setViewportSize({ width: 1366, height: 768 });

    // Verify previously billed items appear in Supplier Invoice Description dropdown
    await page.click('button:has-text("New Supplier Invoice")');
    await expect(page.locator('#sup-inv-form')).toBeVisible();
    const supInvReuse = page.locator('#sup-inv-form .sup-inv-line-grid:not(.line-grid-header)').first();
    await supInvReuse.locator('button[aria-label="Toggle Supplier Invoice Item options"]').click();
    await expect(supInvReuse.locator('.status-dropdown-menu')).toContainText('Scroll Compressor 5TR');
    await supInvReuse.locator('.status-dropdown-menu button:has-text("Scroll Compressor 5TR")').first().click();
    await expect(supInvReuse.locator('input[placeholder*="description"]')).toHaveValue('Scroll Compressor 5TR');
    await expect(supInvReuse.locator('input[placeholder="Rate ₹"]')).toHaveValue('25000');
    await page.click('.modal-header button[aria-label="Close"]');

    await page.locator(`tr:has-text("${uniqueSup}") button:has-text("Delete")`).click();
    await page.click('button:has-text("Delete Invoice")');
    await expect(page.locator(`tr:has-text("${uniqueSup}")`)).toHaveCount(0);

    // Verify Purchase Orders creation AND saved PO / Material items dropdown reuse
    await page.click('button.tab-btn:has-text("Purchase Orders")');
    await page.click('button:has-text("Create Purchase Order")');
    await expect(page.locator('#po-form')).toBeVisible();
    const poVendor = `VendorPO_${Date.now().toString().slice(-4)}`;
    const poManualSupBtn = page.locator('#po-form button:has-text("+ Enter Supplier Manually")');
    if (await poManualSupBtn.isVisible()) await poManualSupBtn.click();
    await page.locator('#po-form input[placeholder*="supplier / vendor name"]').fill(poVendor);
    const poRow1 = page.locator('#po-form .po-line-grid:not(.line-grid-header)').first();
    await poRow1.locator('input[placeholder*="material / item name"]').fill('Copper Insulation Sleeve 1/2');
    await poRow1.locator('input[placeholder="Qty"]').fill('5');
    await poRow1.locator('input[placeholder="Rate ₹"]').fill('350');
    await page.click('button[form="po-form"]:has-text("Issue Purchase Order")');
    await expect(page.locator(`tr:has-text("${poVendor}")`)).toBeVisible();

    await page.click('button:has-text("Create Purchase Order")');
    await expect(page.locator('#po-form')).toBeVisible();
    const poReuse = page.locator('#po-form .po-line-grid:not(.line-grid-header)').first();
    await poReuse.locator('button[aria-label="Toggle PO Material options"]').click();
    await expect(poReuse.locator('.status-dropdown-menu')).toContainText('Copper Insulation Sleeve 1/2');
    await poReuse.locator('.status-dropdown-menu button:has-text("Copper Insulation Sleeve 1/2")').first().click();
    await expect(poReuse.locator('input[placeholder="Rate ₹"]')).toHaveValue('350');
    await page.click('.modal-header button[aria-label="Close"]');

    expect(pageErrors).toEqual([]);
  });

  test('AMC & Service Contracts includes Service Invoice with contract letter + annexure PDF UI', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    await page.click('button.nav-item:has-text("AMC & Service Contracts")');
    await expect(page.locator('h1.page-title')).toContainText('AMC & Service Contracts');

    // Switch to separated Service Invoices tab
    await page.click('button.tab-btn:has-text("Service Invoices")');
    await page.click('button:has-text("New Service Invoice")');
    await expect(page.locator('#srv-inv-form')).toBeVisible();

    const uniqueClient = `KPMG_TEST_${Date.now().toString().slice(-4)}`;
    await page.locator('#srv-inv-form input[placeholder*="company name"]').fill(uniqueClient);
    await page.locator('#srv-inv-form input[placeholder="e.g. BRIGADE"]').fill('BRIGADE');

    const row1 = page.locator('#srv-inv-form .srv-inv-line-grid:not(.line-grid-header)').first();
    await row1.locator('input[placeholder*="CASSETTE"]').fill('1.0TR 4 WAY CASSETTE');
    await row1.locator('input[placeholder*="MIDEA"]').fill('MIDEA');
    await row1.locator('input[placeholder="Qty"]').fill('2');
    await row1.locator('input[placeholder="Rate ₹"]').fill('4400');

    await page.click('#srv-inv-form button:has-text("+ Add Item")');
    const row2 = page.locator('#srv-inv-form .srv-inv-line-grid:not(.line-grid-header)').nth(1);
    await row2.locator('input[placeholder*="CASSETTE"]').fill('AHU 1900 CFM');
    await row2.locator('input[placeholder="Qty"]').fill('1');
    await row2.locator('input[placeholder="Rate ₹"]').fill('14500');

    await page.click('button[form="srv-inv-form"]');

    // PDF modal opens automatically matching the contract + annexure template & pre-fills PDF title
    await expect(page.locator('.print-doc')).toContainText(`TO : ${uniqueClient}`);
    await expect(page).toHaveTitle(/^SRV-INV-2026-\d+/);
    await expect(page.locator('.print-doc')).toContainText('24CBCPB8424N1ZN');
    await expect(page.locator('.print-doc')).toContainText('THE CONTRACT COVERS:');
    await expect(page.locator('.print-doc')).toContainText('1.0TR 4 WAY CASSETTE');
    await expect(page.locator('.print-doc')).toContainText('AHU 1900 CFM');
    await expect(page.locator('.print-doc')).toContainText('Net Amt:');
    await expect(page.locator('.print-doc')).toContainText('23,300.00');
    await expect(page.locator('.print-doc')).toContainText('Akshay Barot');

    // Verify Print / Save PDF CSS renders visible non-blank document in print media
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-doc')).toBeVisible();
    const printBox = await page.locator('.print-doc').boundingBox();
    expect(printBox && printBox.height > 200 && printBox.width > 200).toBeTruthy();
    await page.emulateMedia({ media: 'screen' });

    await page.click('.modal-header button[aria-label="Close"]');

    await expect(page.locator(`tr:has-text("${uniqueClient}")`)).toBeVisible();
    await expect(page.locator(`tr:has-text("${uniqueClient}")`)).toContainText('2 items');

    // Mobile 375px modal overflow check on Edit
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator(`tr:has-text("${uniqueClient}") button:has-text("Edit")`).click();
    await page.waitForSelector('#srv-inv-form');
    const mobOv = await page.evaluate(() => {
      const m = document.querySelector('.modal-body');
      return { docW: document.documentElement.scrollWidth, winW: window.innerWidth, mW: m.scrollWidth, cW: m.clientWidth };
    });
    expect(mobOv.docW).toBeLessThanOrEqual(mobOv.winW);
    expect(mobOv.mW).toBeLessThanOrEqual(mobOv.cW);

    await page.click('.modal-header button[aria-label="Close"]');
    await page.setViewportSize({ width: 1366, height: 768 });

    // Verify Service Invoice M/C Detail dropdown reuses previously entered items & auto-fills Make/Rate
    await page.click('button:has-text("New Service Invoice")');
    await expect(page.locator('#srv-inv-form')).toBeVisible();
    const srvReuse = page.locator('#srv-inv-form .srv-inv-line-grid:not(.line-grid-header)').first();
    await srvReuse.locator('button[aria-label="Toggle Service Item options"]').click();
    await expect(srvReuse.locator('.status-dropdown-menu')).toContainText('1.0TR 4 WAY CASSETTE');
    await srvReuse.locator('.status-dropdown-menu button:has-text("1.0TR 4 WAY CASSETTE")').first().click();
    await expect(srvReuse.locator('input[placeholder*="CASSETTE"]')).toHaveValue('1.0TR 4 WAY CASSETTE');
    await expect(srvReuse.locator('input[placeholder*="MIDEA"]')).toHaveValue('MIDEA');
    await expect(srvReuse.locator('input[placeholder="Rate ₹"]')).toHaveValue('4400');
    await page.click('.modal-header button[aria-label="Close"]');

    await page.locator(`tr:has-text("${uniqueClient}") button:has-text("Delete")`).click();
    await page.click('button:has-text("Delete Invoice")');
    await expect(page.locator(`tr:has-text("${uniqueClient}")`)).toHaveCount(0);

    // Verify Users & Audit row-click popup
    await page.click('button.nav-item:has-text("Users, Roles & Audit")');
    await page.locator('tr:has-text("AB_Enterprise") td').first().click();
    await expect(page.locator('.row-detail-root')).toBeVisible();
    await expect(page.locator('.row-detail-root')).toContainText('AB_Enterprise');
    await page.click('.modal-footer button:has-text("Close")');

    expect(pageErrors).toEqual([]);
  });

  test('Proforma & Tax Invoices expand converted Quotation line items and accept manual GST Rate input', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    // Create a multi-item Quotation and convert it into a Job
    await page.click('button.nav-item:has-text("Quotations & BOQ")');
    await page.click('button:has-text("Manual Quotation")');
    await expect(page.locator('#qtn-form')).toBeVisible();

    const suffix = Date.now().toString().slice(-4);
    const clientName = `BILL_CLIENT_${suffix}`;
    const quoteTitle = `MULTI_BOQ_${suffix}`;

    const quickBtn = page.locator('#qtn-form button:has-text("+ Quick New Customer")');
    if (await quickBtn.isVisible()) await quickBtn.click();
    await page.locator('#qtn-form input[placeholder="Company Name *"]').fill(clientName);
    await page.locator('#qtn-form input[placeholder="Mobile (10 digits)"]').fill('9876501234');

    await page.locator('#qtn-form input[placeholder*="4-Way CHW"]').fill(quoteTitle);
    await page.locator('#qtn-form input[placeholder*="Nakshatra Building"]').fill('Ahmedabad Site');

    const qRow1 = page.locator('#qtn-form .boq-line-grid:not(.line-grid-header)').first();
    await qRow1.locator('input[placeholder*="SITC of"]').fill('VRV Outdoor Unit');
    await qRow1.locator('input[placeholder="Size"]').fill('10 HP');
    await qRow1.locator('input[placeholder="Qty"]').fill('2');
    await qRow1.locator('input').nth(5).fill('100000');

    await page.click('#qtn-form button:has-text("+ Add Line Item")');
    const qRow2 = page.locator('#qtn-form .boq-line-grid:not(.line-grid-header)').nth(1);
    await qRow2.locator('input[placeholder*="SITC of"]').fill('Copper Piping 1/2');
    await qRow2.locator('input[placeholder="Qty"]').fill('10');
    await qRow2.locator('input').nth(5).fill('500');

    await page.click('button[form="qtn-form"]');
    await expect(page.locator(`tr:has-text("${quoteTitle}")`)).toBeVisible();

    // Verify saved Quotation items appear in new Quotation Description dropdown & auto-fill specs/rates
    await page.click('button:has-text("Manual Quotation")');
    await expect(page.locator('#qtn-form')).toBeVisible();
    const qReuseRow = page.locator('#qtn-form .boq-line-grid:not(.line-grid-header)').first();
    await qReuseRow.locator('button[aria-label="Toggle BOQ item options"]').click();
    await expect(qReuseRow.locator('.status-dropdown-menu')).toContainText('VRV Outdoor Unit');
    await qReuseRow.locator('.status-dropdown-menu button:has-text("VRV Outdoor Unit")').first().click();
    await expect(qReuseRow.locator('input[placeholder*="SITC of"]')).toHaveValue('VRV Outdoor Unit');
    await expect(qReuseRow.locator('input[placeholder="Size"]')).toHaveValue('10 HP');
    await expect(qReuseRow.locator('input[placeholder="Supply ₹"]')).toHaveValue('100000');
    await page.click('.modal-header button[aria-label="Close"]');

    // Approve -> Convert -> Project (Create Quotation saves directly as 'Sent')
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("Approve")`).click();
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("Convert → Project")`).click();
    await expect(page.locator('h1.page-title')).toContainText('Projects');
    await expect(page.locator(`tr:has-text("${quoteTitle}")`)).toBeVisible();

    // Assign Technician from Projects & verify under Site Work & Service Log -> Technician Assignments
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("Assign Tech")`).click();
    await expect(page.locator('#assign-tech-form')).toBeVisible();
    await page.locator('#assign-tech-form input[placeholder*="technician"]').fill(`Ramesh_${suffix}`);
    await page.click('button[form="assign-tech-form"]');
    await expect(page.locator(`tr:has-text("${quoteTitle}")`)).toContainText(`Technician: Ramesh_${suffix}`);

    await page.click('button.nav-item:has-text("Site Work & Service Log")');
    await page.click('button.tab-btn:has-text("Technician Assignments")');
    await expect(page.locator(`tr:has-text("${quoteTitle}")`)).toContainText(`Ramesh_${suffix}`);
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("+ Log Work")`).click();
    await expect(page.locator('#prod-form')).toBeVisible();
    await expect(page.locator('#prod-form input[placeholder*="technician"]')).toHaveValue(`Ramesh_${suffix}`);
    await page.click('.modal-header button[aria-label="Close"]');

    // Navigate to Proforma & Tax Invoices (combined tab removed; separate Proforma & Tax Invoice tabs)
    await page.click('button.nav-item:has-text("Proforma & Tax Invoices")');
    await expect(page.locator('h1.page-title')).toContainText('Proforma & GST Tax Invoices');
    await expect(page.locator('button.tab-btn:has-text("Invoices & Proforma")')).toHaveCount(0);

    // 1. Proforma Invoice: select Project / Job Reference and verify all items expand + manual GST Rate input
    await page.click('button:has-text("New Proforma Invoice")');
    await expect(page.locator('#inv-form')).toBeVisible();

    const jobSelect = page.locator('#inv-form .form-group:has-text("Project / Job Reference") select');
    const targetOption = await jobSelect.locator(`option:has-text("${quoteTitle}")`).getAttribute('value');
    expect(targetOption).toBeTruthy();
    await jobSelect.selectOption(targetOption);

    const proformaLines = page.locator('#inv-form .inv-line-grid:not(.line-grid-header)');
    await expect(proformaLines).toHaveCount(2);
    await expect(proformaLines.nth(0).locator('input').first()).toHaveValue(/VRV Outdoor Unit/);
    await expect(proformaLines.nth(1).locator('input').first()).toHaveValue(/Copper Piping 1\/2/);

    const gstInput = page.locator('#inv-form .form-group:has-text("GST Rate (%)") input');
    await expect(gstInput).toBeVisible();
    await gstInput.fill('5');
    await expect(page.locator('#inv-form')).toContainText('CGST (2.5%) + SGST (2.5%)');
    await page.click('button[form="inv-form"]');

    await expect(page.locator('button.tab-btn.active')).toContainText('Proforma Invoices');
    await expect(page.locator(`tr:has-text("${clientName}")`)).toHaveCount(1);

    // 2. Tax Invoice: same Project expands both items + accepts custom GST Rate input (12%) & renders in Tax Invoices tab
    await page.click('button:has-text("Generate Tax Invoice")');
    await expect(page.locator('#inv-form')).toBeVisible();
    await page.locator('#inv-form .form-group:has-text("Project / Job Reference") select').selectOption(targetOption);
    await expect(page.locator('#inv-form .inv-line-grid:not(.line-grid-header)')).toHaveCount(2);
    await page.locator('#inv-form .form-group:has-text("GST Rate (%)") input').fill('12');
    await expect(page.locator('#inv-form')).toContainText('CGST (6%) + SGST (6%)');
    await page.click('button[form="inv-form"]');

    await expect(page.locator('button.tab-btn.active')).toContainText('Tax Invoices');
    await page.locator(`tr:has-text("${clientName}") button:has-text("PDF")`).first().waitFor({ state: 'visible' });
    await expect(page.locator(`tr:has-text("${clientName}")`)).toHaveCount(1);

    // 3. Direct Quotation -> Convert -> Proforma button lands in Proforma Invoices tab with items
    await page.click('button.nav-item:has-text("Quotations & BOQ")');
    await expect(page.locator(`tr:has-text("${quoteTitle}") button:has-text("Convert → Proforma")`)).toBeVisible();
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("Convert → Proforma")`).click();
    await expect(page.locator('h1.page-title')).toContainText('Proforma & GST Tax Invoices');
    await expect(page.locator('button.tab-btn.active')).toContainText('Proforma Invoices');
    const proformaRows = page.locator(`tr:has-text("${clientName}")`);
    await expect(proformaRows).toHaveCount(2);
    await proformaRows.first().locator('button:has-text("Edit")').click();
    await expect(page.locator('#inv-form .inv-line-grid:not(.line-grid-header)')).toHaveCount(2);
    await page.click('.modal-header button[aria-label="Close"]');

    // 4. Verify Proforma / Tax Invoice Description dropdown reuses previously billed & quoted items
    await page.click('button:has-text("Generate Tax Invoice")');
    await expect(page.locator('#inv-form')).toBeVisible();
    const invReuse = page.locator('#inv-form .inv-line-grid:not(.line-grid-header)').first();
    await invReuse.locator('button[aria-label="Toggle Invoice Item options"]').click();
    await expect(invReuse.locator('.status-dropdown-menu')).toContainText('VRV Outdoor Unit');
    await invReuse.locator('.status-dropdown-menu button:has-text("VRV Outdoor Unit")').first().click();
    await expect(invReuse.locator('input[placeholder*="Description of Goods"]')).toHaveValue(/VRV Outdoor Unit/);
    await expect(invReuse.locator('input[placeholder="Rate ₹"]')).toHaveValue('105500');
    await page.click('.modal-header button[aria-label="Close"]');

    // 5. E-Way Bills Tab (5th tab in Billing): create linked from Tax Invoice, reuse item dropdown, PDF, status toggle, mobile check & delete
    await page.click('button.tab-btn:has-text("E-Way Bills")');
    await expect(page.locator('button.tab-btn.active')).toContainText('E-Way Bills');
    await page.click('button:has-text("Create E-Way Bill")');
    await expect(page.locator('#ewb-form')).toBeVisible();

    const ewbSourceSelect = page.locator('#ewb-form .form-group:has-text("Auto-Fill from Existing") select');
    const taxSourceVal = await ewbSourceSelect.locator(`option:has-text("${clientName}")`).first().getAttribute('value');
    expect(taxSourceVal).toBeTruthy();
    await ewbSourceSelect.selectOption(taxSourceVal);
    await expect(page.locator('#ewb-form .inv-line-grid:not(.line-grid-header)')).toHaveCount(2);

    await page.locator('#ewb-form input[placeholder="e.g. 6722 4606 0520"]').fill(`6722 4606 ${suffix}`);
    await page.locator('#ewb-form input[placeholder="e.g. 24AABCJ1295N1ZC"]').fill('24AABCJ1295N1ZC');
    await page.locator('#ewb-form input[placeholder="e.g. JAMNAGAR TRANSPORTCOMPANY"]').fill('JAMNAGAR TRANSPORTCOMPANY');
    await page.locator('#ewb-form .form-group:has-text("Distance (Kms)") input').fill('349');
    await page.locator('#ewb-form button:has-text("+ Add Item")').click();
    const ewbRow3 = page.locator('#ewb-form .inv-line-grid:not(.line-grid-header)').nth(2);
    await ewbRow3.locator('button[aria-label="Toggle E-Way Bill Item options"]').click();
    await expect(ewbRow3.locator('.status-dropdown-menu')).toContainText('VRV Outdoor Unit');
    await ewbRow3.locator('input[placeholder*="Goods / HVAC Equipment"]').fill('Vibration Isolator Pad');
    await ewbRow3.locator('input[placeholder="HSN"]').fill('73181500');
    await ewbRow3.locator('input[placeholder="Qty"]').fill('4');
    await ewbRow3.locator('input[placeholder="Rate ₹"]').fill('750');
    await page.click('button[form="ewb-form"]');

    // Verify Part - A Slip PDF modal opens automatically matching the exact GST Part-A Slip layout & title
    await expect(page.locator('.print-doc')).toContainText('Part - A Slip');
    await expect(page.locator('.print-doc')).toContainText(`6722 4606 ${suffix}`);
    await expect(page.locator('.print-doc')).toContainText('Entered By');
    await expect(page.locator('.print-doc')).toContainText('Not Valid for Movement as Part B is not entered [349Kms]');
    await expect(page.locator('.print-doc')).toContainText('Bill To - Ship To');
    await expect(page.locator('.print-doc')).toContainText('Outward - Supply');
    await expect(page.locator('.print-doc')).toContainText('24AABCJ1295N1ZC & JAMNAGAR TRANSPORTCOMPANY');
    await expect(page).toHaveTitle(`6722 4606 ${suffix}`);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-doc')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    await page.click('.modal-header button[aria-label="Close"]');

    await expect(page.locator(`tr:has-text("6722 4606 ${suffix}")`)).toBeVisible();
    await page.locator(`tr:has-text("6722 4606 ${suffix}") select`).selectOption('Delivered');
    await expect(page.locator(`tr:has-text("6722 4606 ${suffix}") select`)).toHaveValue('Delivered');

    // Row click opens E-Way Bill Part-A Slip detail modal
    await page.locator(`tr:has-text("6722 4606 ${suffix}") td`).first().click();
    await expect(page.locator('.row-detail-root')).toBeVisible();
    await expect(page.locator('.row-detail-root')).toContainText('Vibration Isolator Pad');
    await page.click('.modal-footer button:has-text("Close")');

    // Mobile 375px modal overflow check on Edit EWB
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator(`tr:has-text("6722 4606 ${suffix}") button:has-text("Edit")`).click();
    await page.waitForSelector('#ewb-form');
    const ewbMobOv = await page.evaluate(() => {
      const m = document.querySelector('.modal-body');
      return { docW: document.documentElement.scrollWidth, winW: window.innerWidth, mW: m.scrollWidth, cW: m.clientWidth };
    });
    expect(ewbMobOv.docW).toBeLessThanOrEqual(ewbMobOv.winW);
    expect(ewbMobOv.mW).toBeLessThanOrEqual(ewbMobOv.cW);
    await page.click('.modal-header button[aria-label="Close"]');
    await page.setViewportSize({ width: 1366, height: 768 });

    await page.locator(`tr:has-text("6722 4606 ${suffix}") button:has-text("Delete")`).click();
    await page.click('button:has-text("Delete E-Way Bill")');
    await expect(page.locator(`tr:has-text("6722 4606 ${suffix}")`)).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('Material Request & Non-Priced PO workflow enforces zero pricing across Technician, Notification, Review, Split PO, PDF, and Delivery', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    const suffix = Date.now().toString().slice(-4);
    const techUsername = `tech_e2e_${suffix}`;
    const techPass = 'TechPass#123';
    const techName = `Technician ${suffix}`;
    const projTitle = `VRF Site Procurement ${suffix}`;
    const siteLoc = `Tower B, Prahladnagar, Ahmedabad`;

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    // 1. Admin creates Technician user
    await page.click('button.nav-item:has-text("Users, Roles & Audit")');
    await page.click('button:has-text("Add Staff User")');
    await expect(page.locator('#user-form')).toBeVisible();
    await page.locator('#user-form input[placeholder*="ramesh_site"]').fill(techUsername);
    await page.locator('#user-form input[type="password"]').fill(techPass);
    await page.locator('#user-form .form-group:has-text("Full Name") input').fill(techName);
    await page.locator('#user-form input[type="email"]').fill(`tech.${suffix}@abenterprise.local`);
    await page.locator('#user-form select').first().selectOption('role-operator');
    await page.locator('#user-form input[type="tel"]').fill('9876500112');
    await page.click('button[form="user-form"]');
    await expect(page.locator(`tr:has-text("${techName}")`)).toBeVisible();

    // 2. Admin creates Project assigned to Technician
    await page.click('button.nav-item:has-text("Projects & Service Jobs")');
    await page.click('button:has-text("Create Project / Job")');
    await expect(page.locator('#create-job-form')).toBeVisible();
    const qCustCompany = page.locator('.modal-body input[placeholder="Company Name *"]');
    if (await qCustCompany.isVisible()) {
      await qCustCompany.fill(`MR Client ${suffix}`);
      await page.locator('.modal-body input[placeholder="Mobile (10 digits)"]').fill('9898981122');
      await page.click('button:has-text("Save & Select Customer")');
    }
    await page.locator('#create-job-form .form-group:has-text("Customer PO") input').fill(`WO-${suffix}`);
    await page.locator('#create-job-form .form-group:has-text("Site Location") input').fill(siteLoc);
    await page.locator('#create-job-form .form-group:has-text("Project / HVAC Work Title") input').fill(projTitle);
    await page.locator('#create-job-form .form-group:has-text("Layout / BOQ Ref") input').fill(`DRG-${suffix}`);
    await page.locator('#create-job-form .form-group:has-text("Assign Technician") input').fill(techName);
    await page.click('button[form="create-job-form"]');
    await expect(page.locator(`tr:has-text("${projTitle}")`)).toContainText(`Technician: ${techName}`);

    // 3. Switch to Technician login -> verify auto-fetched project & zero pricing in Material Requests
    await page.click('button[title="Sign Out"]');
    await page.fill('#login-user-id', techUsername);
    await page.fill('#login-password', techPass);
    await page.click('button[type="submit"]');

    await page.click('button.nav-item:has-text("Material Requests")');
    await expect(page.locator('h1.page-title')).toContainText('Material Requests');
    await page.click('button:has-text("New Material Request")');
    await expect(page.locator('#mr-create-form')).toBeVisible();

    // Auto-fetched read-only Project Name & Location
    await expect(page.locator('#mr-create-form .form-group:has-text("Project Name") input')).toHaveAttribute('readonly', '');
    await expect(page.locator('#mr-create-form .form-group:has-text("Project Name") input')).toHaveValue(projTitle);
    await expect(page.locator('#mr-create-form .form-group:has-text("Project Location") input')).toHaveValue(siteLoc);
    await expect(page.locator('#mr-create-form .form-group:has-text("Assigned Technician") input')).toHaveValue(techName);

    // Fill 2 materials (Copper Pipe + Communication Cable), verify NO pricing inputs exist
    expect(await page.locator('#mr-create-form').innerText()).not.toMatch(/Unit Price|Subtotal|Grand Total|Tax Amount/i);
    const mrCard1 = page.locator('#mr-create-form .mr-line-card').nth(0);
    await mrCard1.locator('input[placeholder*="Copper Pipe"]').fill(`Copper Pipe ${suffix}`);
    await mrCard1.locator('.form-group:has-text("Specifications") input').fill('22G Hard Drawn');
    await mrCard1.locator('.form-group:has-text("Requested Qty") input').fill('100');
    await mrCard1.locator('.form-group:has-text("Unit of Measurement") input').fill('Meters');

    await page.click('#mr-create-form button:has-text("+ Add Another Material")');
    const mrCard2 = page.locator('#mr-create-form .mr-line-card').nth(1);
    await mrCard2.locator('input[placeholder*="Copper Pipe"]').fill(`Control Cable ${suffix}`);
    await mrCard2.locator('.form-group:has-text("Requested Qty") input').fill('20');
    await mrCard2.locator('.form-group:has-text("Unit of Measurement") input').fill('Meters');

    await page.click('button[form="mr-create-form"]');
    await expect(page.locator(`tr:has-text("${projTitle}")`)).toContainText('Pending Admin Review');

    // Verify previous Material Request items appear in Material Name dropdown & auto-fill specs/unit (without pricing)
    await page.click('button:has-text("New Material Request")');
    await expect(page.locator('#mr-create-form')).toBeVisible();
    const mrReuseCard = page.locator('#mr-create-form .mr-line-card').first();
    await mrReuseCard.locator('button[aria-label="Material Name row 1"]').click();
    await expect(mrReuseCard.locator('.status-dropdown-menu')).toContainText(`Copper Pipe ${suffix}`);
    expect(await mrReuseCard.locator('.status-dropdown-menu').innerText()).not.toMatch(/₹|Price|Rate/i);
    await mrReuseCard.locator(`.status-dropdown-menu button:has-text("Copper Pipe ${suffix}")`).first().click();
    await expect(mrReuseCard.locator('input[placeholder*="Copper Pipe"]')).toHaveValue(`Copper Pipe ${suffix}`);
    await expect(mrReuseCard.locator('.form-group:has-text("Specifications") input')).toHaveValue('22G Hard Drawn');
    await expect(mrReuseCard.locator('.form-group:has-text("Unit of Measurement") input')).toHaveValue('Meters');
    await page.click('.modal-header button[aria-label="Close"]');

    // Verify Technician cannot see Admin Material Management & PO menu
    await expect(page.locator('button.nav-item:has-text("Material Requests & PO")')).toHaveCount(0);

    // 4. Switch back to Owner / Admin -> check Bell Notification -> Review & Partially Approve
    await page.click('button[title="Sign Out"]');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    await page.click('button[title="HVAC Alerts & Notifications"]');
    await expect(page.locator('.popover-panel')).toContainText(projTitle);
    await page.locator(`.popover-panel button:has-text("${projTitle}")`).first().click();

    await expect(page.locator('#mr-review-form')).toBeVisible();
    // Adjust Copper Pipe Approved Qty to 80 (from 100 Requested) -> Partially Approved
    await page.locator(`#mr-review-form tbody tr:has-text("Copper Pipe ${suffix}") input[type="number"]`).fill('80');
    await page.locator('#mr-review-form .form-group:has-text("Overall Admin Review Notes") input').fill('80m approved from vendor, 20m available in store');
    await page.click('button[form="mr-review-form"]');
    await expect(page.locator('#mr-review-form')).toContainText('Partially Approved');
    await page.click('.modal-footer button:has-text("Close")');

    // 5. Add Vendor & Generate Split PO #1 (Non-Priced)
    await page.click('button:has-text("Add Vendor")');
    await expect(page.locator('#vendor-form')).toBeVisible();
    await page.locator('#vendor-form .form-group:has-text("Vendor Name") input').fill(`Apex HVAC Vendor ${suffix}`);
    await page.locator('#vendor-form .form-group:has-text("Company Name") input').fill(`Apex Supplies Pvt Ltd ${suffix}`);
    await page.locator('#vendor-form input[type="email"]').fill(`orders.${suffix}@apexvendor.local`);
    await page.locator('#vendor-form input[type="tel"]').fill('9876540001');
    await page.click('button[form="vendor-form"]');

    await page.click('button.tab-btn:has-text("Material Requests")');
    await page.locator(`tr:has-text("${projTitle}") button:has-text("Generate PO")`).click();
    await expect(page.locator('#proc-po-form')).toBeVisible();
    // Strict Zero-Pricing check on PO creation form
    expect(await page.locator('#proc-po-form').innerText()).not.toMatch(/Unit Price|Rate|Subtotal|Grand Total|Tax|₹/i);

    await page.locator('#proc-po-form input[type="date"]').fill('2026-12-30');
    await page.locator('#proc-po-form button[aria-label="Toggle Vendor options"]').click();
    await expect(page.locator('#proc-po-form .status-dropdown-menu')).toBeVisible();
    await page.locator('#proc-po-form input[placeholder*="vendor name manually"]').fill(`Apex HVAC Vendor ${suffix}`);
    // Uncheck 2nd line item (order only 50m of Copper Pipe on PO #1 for split PO test)
    await page.locator(`#proc-po-form tbody tr:has-text("Control Cable ${suffix}") input[type="checkbox"]`).uncheck();
    await page.locator(`#proc-po-form tbody tr:has-text("Copper Pipe ${suffix}") input[type="number"]`).fill('50');
    await page.click('button[form="proc-po-form"]');

    // Verify PO PDF contains zero pricing and exact 5-column Non-Priced Material Table
    await expect(page.locator('button.tab-btn.active')).toContainText('Purchase Orders');
    await page.locator(`tr:has-text("Apex HVAC Vendor ${suffix}") button:has-text("PO PDF")`).click();
    await expect(page.locator('.print-doc')).toBeVisible();
    const poPdfText = await page.locator('.print-doc').innerText();
    expect(poPdfText).toContain('PURCHASE ORDER');
    expect(poPdfText).toContain('Sr. No.');
    expect(poPdfText).toContain('Material Description');
    expect(poPdfText).toContain('Company Stamp Placeholder');
    expect(poPdfText).not.toMatch(/Unit Price|Subtotal|Grand Total|CGST|SGST|IGST|₹/i);

    // Send PO -> Sent to Vendor -> Partial Delivery (30m) -> Final Delivery (20m) -> Fully Received
    await page.click('button:has-text("Send PO to Vendor")');
    await expect(page.locator('#send-po-form')).toBeVisible();
    await page.click('button[form="send-po-form"]');
    await expect(page.locator(`tr:has-text("Apex HVAC Vendor ${suffix}")`)).toContainText('Sent to Vendor');

    await page.locator(`tr:has-text("Apex HVAC Vendor ${suffix}") button:has-text("+ Receive")`).click();
    await expect(page.locator('#mrn-form')).toBeVisible();
    await page.locator('#mrn-form input[placeholder*="DC-"]').fill(`CHLN-P1-${suffix}`);
    await page.locator('#mrn-form tbody tr').first().locator('input[type="number"]').first().fill('30');
    await page.click('button[form="mrn-form"]');
    await expect(page.locator('button.tab-btn.active')).toContainText('Material Receiving');
    await expect(page.locator(`tr:has-text("CHLN-P1-${suffix}")`)).toContainText('30');

    await page.locator(`tr:has-text("Apex HVAC Vendor ${suffix}") button:has-text("Record Delivery")`).click();
    await expect(page.locator('#mrn-form')).toBeVisible();
    await page.locator('#mrn-form input[placeholder*="DC-"]').fill(`CHLN-P2-${suffix}`);
    await page.click('button[form="mrn-form"]');
    await expect(page.locator(`tr:has-text("CHLN-P2-${suffix}")`)).toContainText('20');

    await page.click('button.tab-btn:has-text("Purchase Orders")');
    await expect(page.locator(`tr:has-text("Apex HVAC Vendor ${suffix}")`)).toContainText('Fully Received');

    // Generate 2nd split PO typing a brand-new Vendor Name manually + adding an extra custom item via + Add Item (Non-Priced)
    await page.click('button.tab-btn:has-text("Material Requests")');
    await page.locator(`tr:has-text("${projTitle}") button:has-text("Generate PO")`).click();
    await expect(page.locator('#proc-po-form')).toBeVisible();
    await page.locator('#proc-po-form input[placeholder*="vendor name manually"]').fill(`Manual Vendor ${suffix}`);
    await page.locator(`#proc-po-form tbody tr:has-text("Copper Pipe ${suffix}") input[type="checkbox"]`).uncheck();
    await page.click('#proc-po-form button:has-text("+ Add Item")');
    const procCustomRow = page.locator('#proc-po-form .proc-po-line-grid:not(.line-grid-header)').first();
    await procCustomRow.locator('button[aria-label="Toggle PO Material Name options"]').click();
    await expect(procCustomRow.locator('.status-dropdown-menu')).toContainText(`Copper Pipe ${suffix}`);
    await procCustomRow.locator('input[placeholder*="Select saved item"]').fill(`Flare Nut Extra ${suffix}`);
    await procCustomRow.locator('input[placeholder="Specifications / Make"]').fill('1/2 inch Brass');
    await procCustomRow.locator('input[placeholder="Qty"]').fill('12');
    await page.click('button[form="proc-po-form"]');
    await expect(page.locator(`tr:has-text("Manual Vendor ${suffix}")`)).toContainText('Draft');

    await page.locator(`tr:has-text("Manual Vendor ${suffix}") button:has-text("PO PDF")`).click();
    await expect(page.locator('.print-doc')).toContainText(`Flare Nut Extra ${suffix}`);
    expect(await page.locator('.print-doc').innerText()).not.toMatch(/Unit Price|Subtotal|Grand Total|₹/i);

    // Official Cloud API "Send PO via WhatsApp" flow (intercepted in E2E; ZERO wa.me redirects)
    await page.evaluate(() => {
      window.__qaOpenedUrls = [];
    });
    await page.route('**/api/whatsapp/send-po', async (route) => {
      const reqBody = JSON.parse(route.request().postData() || '{}');
      expect(reqBody.vendorPhone).toBe('919876543210');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          duplicatePrevented: false,
          message: {
            id: 'WA-E2E-1',
            poId: reqBody.poId,
            poType: 'procurement',
            poNumber: 'PO-E2E',
            documentFilename: 'PO-E2E.pdf',
            recipientPhone: reqBody.vendorPhone,
            templateName: 'purchase_order_dispatch',
            metaMessageId: 'wamid.E2E_CLOUD_TEST_001',
            messageStatus: 'Submitted',
            sentAt: new Date().toISOString()
          }
        })
      });
    });
    await page.click('.modal-footer button:has-text("Send PO via WhatsApp")');
    await expect(page.locator('#send-po-whatsapp-form')).toBeVisible();
    await page.fill('#send-po-whatsapp-form input[type="tel"]', '9876543210');
    await page.click('button[form="send-po-whatsapp-form"]');
    await expect(page.locator('#send-po-whatsapp-form')).toContainText('wamid.E2E_CLOUD_TEST_001');
    await expect(page.locator('#send-po-whatsapp-form')).toContainText('Submitted');
    const waOpenedUrls = await page.evaluate(() => window.__qaOpenedUrls || []);
    expect(waOpenedUrls.some((u) => String(u).includes('wa.me'))).toBe(false);
    await page.unroute('**/api/whatsapp/send-po');
    await page.click('.modal:has(#send-po-whatsapp-form) .modal-header button[aria-label="Close"]');
    await page.click('.modal-header button[aria-label="Close"]');

    expect(pageErrors).toEqual([]);
  });

  test('Quotation and Billing rate & quantity inputs accept decimal float values without step validation errors', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    const quoteTitle = `Float Rate Quote ${Date.now()}`;
    await page.click('button.nav-item:has-text("Quotations & BOQ")');
    await page.click('button:has-text("Manual Quotation")');
    await expect(page.locator('.modal')).toBeVisible();

    const qtnCustSelect = page.locator('.modal-body select').first();
    if ((await qtnCustSelect.count()) > 0 && !(await qtnCustSelect.inputValue())) {
      await qtnCustSelect.selectOption({ index: 1 });
    }
    await page.fill('input[placeholder*="SITC of 4-Way"]', quoteTitle);
    await page.fill('input[placeholder*="16th Floor"]', 'Micron Sanand Site');

    const boqRow = page.locator('.boq-line-grid:not(.line-grid-header)').first();
    await boqRow.locator('input[required]').fill('22 G GI CORNER');
    await boqRow.locator('input[placeholder="Qty"]').fill('500.5');
    await boqRow.locator('input[placeholder="Supply ₹"]').fill('9.5');
    await boqRow.locator('input[placeholder="Insta ₹"]').fill('2.25');

    const isQuoteValid = await page.locator('#qtn-form').evaluate((form) => form.checkValidity());
    expect(isQuoteValid).toBe(true);

    await page.click('button:has-text("Create Quotation")');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator(`tr:has-text("${quoteTitle}")`)).toBeVisible();

    // Edit quotation and update Supply rate to another float value
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("Edit")`).click();
    await expect(page.locator('.modal')).toBeVisible();
    await expect(boqRow.locator('input[placeholder="Supply ₹"]')).toHaveValue('9.5');
    await boqRow.locator('input[placeholder="Supply ₹"]').fill('14.75');
    expect(await page.locator('#qtn-form').evaluate((form) => form.checkValidity())).toBe(true);
    await page.click('button:has-text("Save Changes")');
    await expect(page.locator('.modal')).toHaveCount(0);

    // Reload and confirm decimal values persisted end-to-end
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator(`tr:has-text("${quoteTitle}") button:has-text("Edit")`).click();
    await expect(page.locator('.modal')).toBeVisible();
    await expect(boqRow.locator('input[placeholder="Qty"]')).toHaveValue('500.5');
    await expect(boqRow.locator('input[placeholder="Supply ₹"]')).toHaveValue('14.75');
    await expect(boqRow.locator('input[placeholder="Insta ₹"]')).toHaveValue('2.25');
    await page.click('.modal-footer button:has-text("Cancel")');
    await expect(page.locator('.modal')).toHaveCount(0);

    // Billing Tax Invoice line item Qty & Rate accept floats
    await page.click('button.nav-item:has-text("Proforma & Tax Invoices")');
    await page.click('button:has-text("Generate Tax Invoice")');
    await expect(page.locator('.modal')).toBeVisible();

    const invRow = page.locator('.inv-line-grid:not(.line-grid-header)').first();
    await invRow.locator('input[placeholder="Description of Goods / HVAC Service"]').fill('Float Rate Corner Bracket');
    await invRow.locator('input[type="number"]').nth(0).fill('10.5');
    await invRow.locator('input[placeholder="Rate ₹"]').fill('9.5');

    const isInvValid = await page.locator('.modal-body form').evaluate((form) => form.checkValidity());
    expect(isInvValid).toBe(true);
    await page.click('.modal-footer button[type="submit"]');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('button.tab-btn:has-text("Tax Invoices")')).toContainText('Tax Invoices');
    expect(pageErrors).toEqual([]);
  });

  test('Expenses & P&L supports editing and deleting expense entries with persistence and detail actions', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    const desc1 = `QA Office Expense ${Date.now()}`;
    const desc2 = `Updated ${desc1}`;

    await page.click('button.nav-item:has-text("Expenses & P&L")');
    await page.click('button:has-text("Record Expense")');
    await expect(page.locator('.modal')).toBeVisible();

    await page.fill('#exp-form input[placeholder="Select or enter category..."]', 'Office Rent');
    await page.fill('#exp-form input[type="number"]', '1250.5');
    await page.fill('#exp-form .form-group:has-text("Description") input', desc1);
    await page.fill('#exp-form .form-group:has-text("Vendor / Payee") input', 'Akshay');
    await page.click('button[form="exp-form"]:has-text("Save Expense")');
    await expect(page.locator('.modal')).toHaveCount(0);

    const row1 = page.locator(`tr:has-text("${desc1}")`);
    await expect(row1).toBeVisible();
    await expect(row1.locator('button:has-text("Edit")')).toBeVisible();
    await expect(row1.locator('button:has-text("Delete")')).toBeVisible();
    await expect(row1).toContainText('1,250.50');

    // Clicking the row opens RowDetailModal with Edit Expense & Delete Expense actions
    await row1.locator('td').first().click();
    await expect(page.locator('.modal-title')).toContainText('Expense Voucher');
    await expect(page.locator('.modal-footer button:has-text("Edit Expense")')).toBeVisible();
    await expect(page.locator('.modal-footer button:has-text("Delete Expense")')).toBeVisible();
    await page.click('.modal-footer button:has-text("Edit Expense")');

    // Edit form prefilled and saves updated float amount, category, and description
    await expect(page.locator('.modal-title')).toContainText('Edit Expense');
    await expect(page.locator('#exp-form input[type="number"]')).toHaveValue('1250.5');
    await page.fill('#exp-form input[placeholder="Select or enter category..."]', 'Petrol');
    await page.fill('#exp-form input[type="number"]', '2400.75');
    await page.fill('#exp-form .form-group:has-text("Description") input', desc2);
    await page.click('button[form="exp-form"]:has-text("Save Changes")');
    await expect(page.locator('.modal')).toHaveCount(0);

    // Reload and confirm edits persisted
    await page.reload({ waitUntil: 'networkidle' });
    const row2 = page.locator(`tr:has-text("${desc2}")`);
    await expect(row2).toBeVisible();
    await expect(row2).toContainText('Petrol');
    await expect(row2).toContainText('2,400.75');

    // Delete cancel preserves row; confirming Delete Expense removes row permanently
    await row2.locator('button:has-text("Delete")').click();
    await expect(page.locator('.modal-title')).toContainText('Delete Expense');
    await page.click('.modal-footer button:has-text("Cancel")');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(row2).toBeVisible();

    await row2.locator('button:has-text("Delete")').click();
    await page.click('.modal-footer button:has-text("Delete Expense")');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator(`tr:has-text("${desc2}")`)).toHaveCount(0);

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator(`tr:has-text("${desc2}")`)).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('Cash Expense Management tab tracks separate Incoming/Outgoing Cash, Cheque, and GPay entries with Add, Edit, and Delete', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    const siteSrc = `QA Cash Site ${Date.now()}`;
    const outReason = `QA Cash Petrol ${Date.now()}`;

    await page.click('button.nav-item:has-text("Expenses & P&L")');
    const regularTabTextBefore = await page.locator('button.tab-btn:has-text("Expense Ledger")').innerText();

    await page.click('button.tab-btn:has-text("Cash Expense Management")');
    // Regular EXP-* entries must not leak into Cash Expense Management
    await expect(page.locator('tbody tr:has-text("EXP-")')).toHaveCount(0);

    // 1) Add Incoming entry (Site/Project/Company, Total Amount, Type, Person taking amount)
    await page.click('button:has-text("Add Cash Entry")');
    await expect(page.locator('.modal')).toBeVisible();
    await page.fill('#cash-exp-form .form-group:has-text("Site / Project / Company") input', siteSrc);
    await page.fill('#cash-exp-form input[type="number"]', '15000.5');
    await page.selectOption('#cash-exp-form select', 'GPay');
    await page.fill('#cash-exp-form .form-group:has-text("Person Who Took Amount") input', 'Akshay');
    await page.click('button[form="cash-exp-form"]:has-text("Save Cash Entry")');
    await expect(page.locator('.modal')).toHaveCount(0);

    const inRow = page.locator(`tr:has-text("${siteSrc}")`);
    await expect(inRow).toBeVisible();
    await expect(inRow).toContainText('Incoming');
    await expect(inRow).toContainText('GPay');
    await expect(inRow).toContainText('Akshay');
    await expect(inRow).toContainText('15,000.50');

    // 2) Add Outgoing entry (Person Name, Reason, Amount, Type)
    await page.click('button:has-text("Add Cash Entry")');
    await page.click('#cash-exp-form button:has-text("Outgoing (Expense)")');
    await page.fill('#cash-exp-form .form-group:has-text("Person Name") input', 'Ramesh');
    await page.fill('#cash-exp-form input[type="number"]', '450.25');
    await page.selectOption('#cash-exp-form select', 'Cash');
    await page.fill('#cash-exp-form .form-group:has-text("Reason") input', outReason);
    await page.click('button[form="cash-exp-form"]:has-text("Save Cash Entry")');
    await expect(page.locator('.modal')).toHaveCount(0);

    const outRow = page.locator(`tr:has-text("${outReason}")`);
    await expect(outRow).toBeVisible();
    await expect(outRow).toContainText('Outgoing');
    await expect(outRow).toContainText('Cash');
    await expect(outRow).toContainText('Ramesh');
    await expect(outRow).toContainText('450.25');

    // Regular Expense Ledger count remains untouched (completely separate!)
    await expect(page.locator('button.tab-btn:has-text("Expense Ledger")')).toHaveText(regularTabTextBefore);

    // Filter by Type: Cash hides GPay incoming row and shows only Cash row
    await page.locator('.toolbar select').nth(1).selectOption('Cash');
    await expect(page.locator(`tr:has-text("${siteSrc}")`)).toHaveCount(0);
    await expect(outRow).toBeVisible();
    await page.locator('.toolbar select').nth(1).selectOption('All');

    // 3) Edit Outgoing entry via Edit button -> update to Cheque & 550.75
    await outRow.locator('button:has-text("Edit")').click();
    await expect(page.locator('.modal-title')).toContainText('Edit Cash Entry');
    await expect(page.locator('#cash-exp-form input[type="number"]')).toHaveValue('450.25');
    await page.selectOption('#cash-exp-form select', 'Cheque');
    await page.fill('#cash-exp-form input[type="number"]', '550.75');
    await page.click('button[form="cash-exp-form"]:has-text("Save Changes")');
    await expect(page.locator('.modal')).toHaveCount(0);

    // Reload and confirm persisted updates
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('button.tab-btn:has-text("Cash Expense Management")');
    const updatedOutRow = page.locator(`tr:has-text("${outReason}")`);
    await expect(updatedOutRow).toBeVisible();
    await expect(updatedOutRow).toContainText('Cheque');
    await expect(updatedOutRow).toContainText('550.75');

    // Clicking row opens RowDetailModal with Edit Cash Entry & Delete Cash Entry
    await updatedOutRow.locator('td').first().click();
    await expect(page.locator('.modal-title')).toContainText('Cash Entry');
    await expect(page.locator('.modal-footer button:has-text("Edit Cash Entry")')).toBeVisible();
    await page.click('.modal-footer button:has-text("Delete Cash Entry")');
    await expect(page.locator('.modal-title')).toContainText('Delete Cash Entry');
    await page.click('.modal-footer button:has-text("Delete Entry")');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator(`tr:has-text("${outReason}")`)).toHaveCount(0);

    // Clean up incoming entry via Delete button too
    await page.locator(`tr:has-text("${siteSrc}") button:has-text("Delete")`).click();
    await page.click('.modal-footer button:has-text("Delete Entry")');
    await expect(page.locator(`tr:has-text("${siteSrc}")`)).toHaveCount(0);

    await page.reload({ waitUntil: 'networkidle' });
    await page.click('button.tab-btn:has-text("Cash Expense Management")');
    await expect(page.locator(`tr:has-text("${siteSrc}")`)).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('E-Way Bill Part-A Slip supports fractional qty, PDF download share, edit, status change, and delete', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    const consignee = `QA EWB Recipient ${Date.now()}`;
    await page.click('button.nav-item:has-text("Proforma & Tax Invoices")');
    await page.click('button.tab-btn:has-text("E-Way Bills")');
    await page.click('button:has-text("New E-Way Bill")');
    await expect(page.locator('.modal')).toBeVisible();

    await page.fill('#ewb-form input[placeholder*="6722"]', '6722 9900 1122');
    await page.fill('#ewb-form input[placeholder*="Select or enter Recipient Name"]', consignee);
    await page.fill('#ewb-form input[placeholder*="Goods / HVAC Equipment"]', 'Copper Coil Fractional Lot');
    await page.fill('#ewb-form input[placeholder="Qty"]', '0.5');
    await page.fill('#ewb-form input[placeholder="Rate ₹"]', '12000');
    await page.fill('#ewb-form input[placeholder*="91 or INV"]', '99');

    expect(await page.locator('#ewb-form').evaluate((f) => f.checkValidity())).toBe(true);
    await page.click('button[form="ewb-form"]:has-text("Save E-Way Bill")');

    // Automatically opens Part-A Slip printable modal -> test Send Email dynamic PDF download
    await expect(page.locator('.modal-title')).toContainText('Part - A Slip');
    await expect(page.locator('.print-doc')).toContainText(consignee);

    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.modal-footer button:has-text("Send Email")')
    ]);
    expect(dl.suggestedFilename()).toContain('.pdf');

    await page.click('.modal-header button[aria-label="Close"]');
    await expect(page.locator('.modal')).toHaveCount(0);

    const row = page.locator(`tr:has-text("${consignee}")`);
    await expect(row).toBeVisible();
    await row.locator('select').selectOption('Extended');
    await expect(row.locator('select')).toHaveValue('Extended');

    // Edit & Delete
    await row.locator('button:has-text("Edit")').click();
    await expect(page.locator('#ewb-form input[placeholder="Qty"]')).toHaveValue('0.5');
    await page.click('.modal-footer button:has-text("Cancel")');

    await row.locator('button:has-text("Delete")').click();
    await expect(page.locator('.modal-title')).toContainText('Delete E-Way Bill');
    await page.click('.modal-footer button:has-text("Delete")');
    await expect(page.locator(`tr:has-text("${consignee}")`)).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('Customers GST search prompt, Billing fractional receipt, Users lifecycle CRUD, and network failure handling', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await page.fill('#login-user-id', ADMIN_USER);
    await page.fill('#login-password', ADMIN_PASS);
    await page.click('button[type="submit"]');
    await expect(page.locator('h1.page-title')).toContainText('Welcome back');

    // 1) Customers & Sites: 15-char GSTIN not found -> Add Manually with this GSTIN -> Create & Edit
    const rand4 = String(Math.floor(1000 + Math.random() * 8999));
    const custName = `QA Tower HVAC ${rand4}`;
    const testGstin = `24AAACB${rand4}A1Z5`;
    await page.click('button.nav-item:has-text("Customers & Sites")');
    await page.fill('input[placeholder*="Search company"]', testGstin);
    await expect(page.locator('td:has-text("is not present in the database")')).toBeVisible();
    await page.click('button:has-text("Add Manually with this GSTIN")');
    await expect(page.locator('#customer-form')).toBeVisible();
    await page.fill('#customer-form input[placeholder*="Virtus"]', custName);
    await page.locator('#customer-form input[placeholder="10-digit number"]').first().fill('9876543210');
    await page.click('button[form="customer-form"]:has-text("Create Customer")');
    await page.fill('input[placeholder*="Search company"]', '');
    const custRow = page.locator(`tr:has-text("${custName}")`);
    await expect(custRow).toBeVisible();

    await custRow.locator('button:has-text("Edit")').click();
    await page.fill('#customer-form input[placeholder*="Virtus"]', `${custName} Updated`);
    await page.click('button[form="customer-form"]:has-text("Save Changes")');
    await expect(page.locator(`tr:has-text("${custName} Updated")`)).toBeVisible();

    // 2) Billing: Tax Invoice + Fractional Receipt (min=0.01) + Receipts & Outstanding tabs
    await page.click('button.nav-item:has-text("Proforma & Tax Invoices")');
    await page.click('button.tab-btn:has-text("Tax Invoices")');
    await page.click('button:has-text("Generate Tax Invoice")');
    const custSelect = page.locator('#inv-form .form-group:has-text("Customer") select');
    const matchingOptVal = await custSelect.locator(`option:has-text("${custName} Updated")`).first().getAttribute('value');
    if (matchingOptVal) await custSelect.selectOption(matchingOptVal);
    await page.locator('#inv-form .inv-line-grid:not(.line-grid-header) input[placeholder*="Description"]').first().fill('Chiller Commissioning Fee');
    await page.locator('#inv-form .inv-line-grid:not(.line-grid-header) input[placeholder="Rate ₹"]').first().fill('100');
    await page.click('button[form="inv-form"]');
    const invRow = page.locator(`tbody tr:has-text("${custName} Updated")`).first();
    await expect(invRow).toBeVisible();
    await invRow.locator('button:has-text("Receive")').first().click();
    await expect(page.locator('#pay-form')).toBeVisible();
    await page.fill('#pay-form input[type="number"]', '0.50');
    await page.fill('#pay-form input.mono', `UTR-QA-${rand4}`);
    await page.click('button[form="pay-form"]:has-text("Record Receipt")');
    await expect(page.locator('.modal')).toHaveCount(0);
    await page.click('button.tab-btn:has-text("Payment Receipts")');
    await expect(page.locator(`td:has-text("UTR-QA-${rand4}")`).first()).toBeVisible();
    await page.click('button.tab-btn:has-text("Customer Outstanding")');
    await expect(page.locator(`tr:has-text("${custName} Updated")`)).toBeVisible();

    // 3) Users, Roles & Audit: Create -> Edit Role -> Reset Password -> Toggle -> Audit Logs -> Delete
    const staffUid = `qa_staff_${Date.now().toString().slice(-4)}`;
    await page.click('button.nav-item:has-text("Users, Roles & Audit")');
    await page.click('button:has-text("Add Staff User")');
    await page.fill('#user-form input[placeholder*="ramesh_site"]', staffUid);
    await page.fill('#user-form input[type="password"]', 'Pass@1234');
    await page.locator('#user-form .form-group:has-text("Full Name") input').fill('QA Staff Engineer');
    await page.fill('#user-form input[type="email"]', `${staffUid}@ab.com`);
    await page.selectOption('#user-form select >> nth=0', 'role-operator');
    await page.fill('#user-form input[placeholder="10-digit number"]', '9876543210');
    await page.click('button[form="user-form"]:has-text("Create User")');
    const staffRow = page.locator(`tr:has-text("${staffUid}")`);
    await expect(staffRow).toBeVisible();

    await staffRow.locator('button:has-text("Edit")').click();
    await page.selectOption('#user-form select >> nth=0', 'role-supervisor');
    await page.click('button[form="user-form"]:has-text("Save Changes")');
    await expect(staffRow.locator('select')).toHaveValue('role-supervisor');

    await staffRow.locator('button:has-text("Reset Password")').click();
    await expect(page.locator('#reset-pw-form')).toBeVisible();
    const pwInputs = page.locator('#reset-pw-form input[type="password"]');
    await pwInputs.nth(0).fill('NewPass@999');
    await pwInputs.nth(1).fill('NewPass@999');
    await page.click('button[form="reset-pw-form"]:has-text("Update Password")');
    await expect(page.locator('.modal')).toHaveCount(0);

    await staffRow.locator('button:has-text("Delete")').click();
    await page.click('.modal-footer button:has-text("Delete User")');
    await expect(page.locator(`tr:has-text("${staffUid}")`)).toHaveCount(0);

    await page.click('button.tab-btn:has-text("Module Access Control Matrix")');
    await expect(page.locator('h3:has-text("Module Access Matrix")')).toBeVisible();
    await page.click('button.tab-btn:has-text("System Audit Logs")');
    await expect(page.locator('tbody tr').first()).toBeVisible();

    // 4) Network Failure Handling on Customers POST -> Clean error feedback without crash
    await page.click('button.nav-item:has-text("Customers & Sites")');
    await page.route('**/api/customers', (route) => {
      if (route.request().method() === 'POST') return route.abort('failed');
      return route.continue();
    });
    await page.click('button:has-text("Add New Customer")');
    await page.fill('#customer-form input[placeholder*="Virtus"]', 'Offline Fail Test');
    await page.click('button[form="customer-form"]:has-text("Create Customer")');
    await expect(page.locator('.toast').first()).toBeVisible();
    await page.unroute('**/api/customers');
    await page.click('.modal-header button[aria-label="Close"]');

    expect(pageErrors).toEqual([]);
  });
});
