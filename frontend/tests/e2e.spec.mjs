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

    // Escape closes modal
    await page.click('button:has-text("Manual Quotation")');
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

    // Inline status toggle
    await page.locator(`tr:has-text("${uniqueSup}") select`).selectOption('Paid');
    await expect(page.locator(`tr:has-text("${uniqueSup}") select`)).toHaveValue('Paid');

    // Printable PDF modal check
    await page.locator(`tr:has-text("${uniqueSup}") button:has-text("PDF")`).click();
    await expect(page.locator('.print-doc')).toContainText('PURCHASE / SUPPLIER INVOICE');
    await expect(page.locator('.print-doc')).toContainText('EXT-PO-7788');
    await expect(page.locator('.print-doc')).toContainText('Scroll Compressor 5TR');
    await expect(page.locator('.print-doc')).toContainText('Thermal Expansion Valve');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-doc')).toBeVisible();
    const printBox = await page.locator('.print-doc').boundingBox();
    expect(printBox && printBox.height > 200 && printBox.width > 200).toBeTruthy();
    await page.emulateMedia({ media: 'screen' });
    await page.click('.modal-header button[aria-label="Close"]');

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
    await page.locator(`tr:has-text("${uniqueSup}") button:has-text("Delete")`).click();
    await page.click('button:has-text("Delete Invoice")');
    await expect(page.locator(`tr:has-text("${uniqueSup}")`)).toHaveCount(0);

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

    // PDF modal opens automatically matching the contract + annexure template
    await expect(page.locator('.print-doc')).toContainText(`TO : ${uniqueClient}`);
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
    await page.locator(`tr:has-text("${uniqueClient}") button:has-text("Delete")`).click();
    await page.click('button:has-text("Delete Invoice")');
    await expect(page.locator(`tr:has-text("${uniqueClient}")`)).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });
});
