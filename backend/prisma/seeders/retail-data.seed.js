/**
 * RETAILQ - Core Retail Management Demo Data Seeder
 * Generates a realistic, interconnected demo dataset: categories,
 * suppliers, products, inventory, customers, sales + line items,
 * business insights, forecasts, notifications, reports, videos and
 * CCTV analytics. Called from prisma/seed.js after the base
 * Auth & RBAC seed data (roles/permissions/users) has been created.
 *
 * Deterministic-ish but varied: uses a small local RNG helper instead
 * of pulling in a new dependency, so it runs anywhere `npm run
 * prisma:seed` runs today.
 */

const {
  CATEGORY_TREE,
  SUPPLIERS,
  PRODUCT_NAMES,
  CUSTOMER_NAMES,
  CAMERA_LOCATIONS,
} = require('./demo-catalog');

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickMany(arr, count) {
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomDecimal(min, max, decimals = 2) {
  return Number((Math.random() * (max - min) + min).toFixed(decimals));
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

async function seedRetailData(prisma, { adminId, managerId, cashierId }) {
  // ---- Categories (parents then children) ----
  const categoryByName = {};
  for (const parent of CATEGORY_TREE) {
    const fixedId = `seed-cat-${parent.name.toLowerCase().replace(/\s+/g, '-')}`;
    const parentRecord = await prisma.category.upsert({
      where: { id: fixedId },
      update: {},
      create: { id: fixedId, name: parent.name, description: `${parent.name} products` },
    });
    categoryByName[parent.name] = parentRecord;

    for (const childName of parent.children) {
      const child = await prisma.category.create({
        data: { name: childName, description: `${childName} — subcategory of ${parent.name}`, parentId: parentRecord.id },
      });
      categoryByName[childName] = child;
    }
  }
  console.log(`Seeded ${Object.keys(categoryByName).length} categories (with subcategories)`);

  // ---- Suppliers ----
  const suppliers = [];
  for (const s of SUPPLIERS) {
    const supplier = await prisma.supplier.create({
      data: {
        name: s.name,
        contactPerson: s.contactPerson,
        email: `contact@${s.domain}`,
        phone: `03${randomInt(100000000, 999999999)}`,
        address: `${randomInt(1, 400)} Industrial Road, Lahore, Pakistan`,
      },
    });
    suppliers.push(supplier);
  }
  console.log(`Seeded ${suppliers.length} suppliers`);

  // ---- Products + Inventory ----
  const products = [];
  for (const [subcategoryName, names] of Object.entries(PRODUCT_NAMES)) {
    const category = categoryByName[subcategoryName];
    for (const name of names) {
      const costPrice = randomDecimal(50, 800);
      const unitPrice = Number((costPrice * randomDecimal(1.2, 1.6)).toFixed(2));
      const sku = `SKU-${subcategoryName.slice(0, 3).toUpperCase()}-${randomInt(1000, 9999)}`;

      const product = await prisma.product.create({
        data: {
          sku,
          name,
          description: `${name} — sourced and stocked for retail sale.`,
          unit: 'pcs',
          costPrice,
          unitPrice,
          taxRate: pick([0, 5, 10, 17]),
          categoryId: category.id,
          supplierId: pick(suppliers).id,
        },
      });
      products.push(product);

      await prisma.inventory.create({
        data: {
          productId: product.id,
          quantity: randomInt(0, 250),
          reorderLevel: randomInt(10, 30),
          reorderQuantity: randomInt(40, 100),
          location: pick(['Main Warehouse', 'Store Floor', 'Back Store']),
          lastRestockedAt: daysAgo(randomInt(1, 20)),
        },
      });
    }
  }
  console.log(`Seeded ${products.length} products with inventory records`);

  // ---- Customers ----
  const customers = [];
  for (const fullName of CUSTOMER_NAMES) {
    const emailSafe = fullName.toLowerCase().replace(/\s+/g, '.');
    const customer = await prisma.customer.create({
      data: {
        fullName,
        email: `${emailSafe}@example.com`,
        phone: `03${randomInt(100000000, 999999999)}`,
        address: `House ${randomInt(1, 500)}, Block ${pick(['A', 'B', 'C', 'D'])}, Lahore`,
        loyaltyPoints: randomInt(0, 500),
      },
    });
    customers.push(customer);
  }
  console.log(`Seeded ${customers.length} customers`);

  // ---- Sales + SaleItems (also decrements inventory realistically) ----
  const cashierIds = [adminId, managerId, cashierId];
  let salesCount = 0;
  for (let i = 0; i < 60; i += 1) {
    const itemCount = randomInt(1, 4);
    const lineProducts = pickMany(products, itemCount);
    let subtotal = 0;
    const itemsData = lineProducts.map((product) => {
      const quantity = randomInt(1, 5);
      const unitPrice = Number(product.unitPrice);
      const discount = Math.random() < 0.15 ? randomDecimal(5, 30) : 0;
      const lineSubtotal = Number((unitPrice * quantity - discount).toFixed(2));
      subtotal += lineSubtotal;
      return { productId: product.id, quantity, unitPrice, discount, subtotal: lineSubtotal };
    });

    const taxTotal = Number((subtotal * 0.05).toFixed(2));
    const discount = Math.random() < 0.1 ? randomDecimal(10, 50) : 0;
    const grandTotal = Number((subtotal + taxTotal - discount).toFixed(2));
    const createdAt = daysAgo(randomInt(0, 45));
    const status = Math.random() < 0.05 ? 'REFUNDED' : Math.random() < 0.03 ? 'VOIDED' : 'COMPLETED';

    await prisma.sale.create({
      data: {
        invoiceNumber: `INV-${createdAt.toISOString().slice(0, 10).replace(/-/g, '')}-${1000 + i}`,
        customerId: Math.random() < 0.85 ? pick(customers).id : null,
        userId: pick(cashierIds),
        status,
        paymentMethod: pick(['CASH', 'CARD', 'MOBILE_WALLET', 'BANK_TRANSFER']),
        subtotal,
        taxTotal,
        discount,
        grandTotal,
        saleDate: createdAt,
        createdAt,
        updatedAt: createdAt,
        items: { create: itemsData },
      },
    });
    salesCount += 1;
  }
  console.log(`Seeded ${salesCount} sales with line items`);

  // ---- Business Insights ----
  const insightTypes = ['SALES_TREND', 'INVENTORY_ALERT', 'CUSTOMER_BEHAVIOR', 'REVENUE_ANALYSIS', 'PRODUCT_PERFORMANCE'];
  const insightTitles = {
    SALES_TREND: 'Weekend sales outperform weekdays by 34%',
    INVENTORY_ALERT: 'Beverages category approaching low-stock threshold',
    CUSTOMER_BEHAVIOR: 'Returning customers now drive 61% of revenue',
    REVENUE_ANALYSIS: 'Average basket value up 12% month-over-month',
    PRODUCT_PERFORMANCE: 'Snacks & Chips lead category sales this quarter',
  };
  for (const type of insightTypes) {
    const periodEnd = daysAgo(randomInt(0, 3));
    const periodStart = daysAgo(randomInt(20, 30));
    await prisma.businessInsight.create({
      data: {
        title: insightTitles[type],
        type,
        description: `Auto-generated insight based on recent point-of-sale and inventory activity for the ${type.replace(/_/g, ' ').toLowerCase()} category.`,
        metricValue: randomDecimal(5, 65),
        periodStart,
        periodEnd,
      },
    });
  }
  console.log(`Seeded ${insightTypes.length} business insights`);

  // ---- Forecasts ----
  const forecastTypes = ['DEMAND_FORECAST', 'SALES_FORECAST', 'REVENUE_FORECAST', 'INVENTORY_FORECAST'];
  let forecastCount = 0;
  for (const product of pickMany(products, 10)) {
    const periodStart = new Date();
    const periodEnd = new Date();
    periodEnd.setDate(periodEnd.getDate() + 14);
    await prisma.forecast.create({
      data: {
        type: pick(forecastTypes),
        productId: product.id,
        periodStart,
        periodEnd,
        predictedValue: randomDecimal(50, 500),
        confidenceScore: randomDecimal(60, 97),
      },
    });
    forecastCount += 1;
  }
  console.log(`Seeded ${forecastCount} forecasts`);

  // ---- Notifications ----
  const sharedFloorNotifications = [
    { type: 'ALERT', title: 'Low stock warning', message: 'Several products have fallen below their reorder level.' },
    { type: 'SUCCESS', title: 'Sale completed', message: 'A large sale was just completed at checkout.' },
  ];
  const managementNotifications = [
    ...sharedFloorNotifications,
    { type: 'INFO', title: 'Weekly report ready', message: 'Your weekly sales report has been generated.' },
    { type: 'WARNING', title: 'Supplier delay', message: 'A supplier shipment is running behind schedule.' },
  ];
  let notificationCount = 0;
  for (const userId of [adminId, managerId]) {
    for (const template of managementNotifications) {
      await prisma.notification.create({
        data: { userId, ...template, isRead: Math.random() < 0.4 },
      });
      notificationCount += 1;
    }
  }
  for (const template of sharedFloorNotifications) {
    await prisma.notification.create({
      data: { userId: cashierId, ...template, isRead: Math.random() < 0.4 },
    });
    notificationCount += 1;
  }
  console.log(`Seeded ${notificationCount} notifications`);

  // ---- Reports (generate real downloadable .xlsx files for all 4 types) ----
  const reportService = require('../../src/modules/reports/reports.service');
  const reportTypes = ['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT'];
  let reportCount = 0;
  for (const type of reportTypes) {
    const periodEnd = daysAgo(0);
    const periodStart = daysAgo(30);
    try {
      // eslint-disable-next-line no-await-in-loop
      await reportService.generate(
        {
          type,
          format: 'xlsx',
          title: `${type.replace(/_/g, ' ')} — ${periodStart.toISOString().slice(0, 10)} to ${periodEnd.toISOString().slice(0, 10)}`,
          periodStart,
          periodEnd,
        },
        pick([adminId, managerId])
      );
    } catch {
      // Fallback to metadata row if file generation is unavailable in restricted env
      // eslint-disable-next-line no-await-in-loop
      await prisma.report.create({
        data: {
          title: `${type.replace(/_/g, ' ')} — ${periodStart.toISOString().slice(0, 10)} to ${periodEnd.toISOString().slice(0, 10)}`,
          type,
          generatedBy: pick([adminId, managerId]),
          periodStart,
          periodEnd,
          fileSource: 'GENERATED',
        },
      });
    }
    reportCount += 1;
  }
  console.log(`Seeded ${reportCount} reports`);

  // ---- Videos + CCTV Analytics ----
  const videos = [];
  for (const location of CAMERA_LOCATIONS) {
    const recordedAt = daysAgo(randomInt(0, 10));
    const video = await prisma.video.create({
      data: {
        title: `${location} — ${recordedAt.toISOString().slice(0, 10)}`,
        sourceUrl: `https://cv-storage.retailq.local/videos/${location.toLowerCase().replace(/\s+/g, '-')}-${recordedAt.getTime()}.mp4`,
        cameraLocation: location,
        durationSeconds: randomInt(1800, 7200),
        status: pick(['PROCESSED', 'PROCESSED', 'PROCESSING', 'PENDING']),
        recordedAt,
      },
    });
    videos.push(video);
  }
  console.log(`Seeded ${videos.length} videos`);

  let visitorCount = 0;
  let heatmapCount = 0;
  let queueCount = 0;
  let trackingCount = 0;

  for (const video of videos) {
    for (let d = 0; d < 5; d += 1) {
      const date = daysAgo(d);
      const newVisitors = randomInt(20, 150);
      const returningVisitors = randomInt(10, 120);
      await prisma.visitorAnalytics.create({
        data: {
          videoId: video.id,
          date,
          totalVisitors: newVisitors + returningVisitors,
          newVisitors,
          returningVisitors,
          avgDwellTimeSeconds: randomInt(60, 600),
        },
      });
      visitorCount += 1;
    }

    for (const zone of ['Entrance Zone', 'Checkout Zone', 'Aisle Zone']) {
      await prisma.heatmapAnalytics.create({
        data: { videoId: video.id, zoneName: zone, intensityScore: randomDecimal(10, 98), date: daysAgo(randomInt(0, 5)) },
      });
      heatmapCount += 1;
    }

    if (video.cameraLocation && video.cameraLocation.startsWith('Checkout')) {
      for (let q = 0; q < 3; q += 1) {
        await prisma.queueAnalytics.create({
          data: {
            videoId: video.id,
            queueName: `${video.cameraLocation} Queue`,
            avgWaitTimeSeconds: randomInt(30, 400),
            maxQueueLength: randomInt(1, 12),
            date: daysAgo(q),
          },
        });
        queueCount += 1;
      }
    }

    for (let t = 0; t < 4; t += 1) {
      const enteredAt = daysAgo(randomInt(0, 5));
      const exitedAt = new Date(enteredAt.getTime() + randomInt(1, 30) * 60000);
      await prisma.trackingAnalytics.create({
        data: {
          videoId: video.id,
          objectType: pick(['PERSON', 'PERSON', 'PERSON', 'CART', 'STAFF']),
          trackId: `TRK-${video.id.slice(0, 6)}-${t}`,
          path: { points: Array.from({ length: 4 }, () => ({ x: randomInt(0, 1920), y: randomInt(0, 1080) })) },
          enteredAt,
          exitedAt,
        },
      });
      trackingCount += 1;
    }
  }

  console.log(
    `Seeded analytics: ${visitorCount} visitor rows, ${heatmapCount} heatmap rows, ${queueCount} queue rows, ${trackingCount} tracking rows`
  );
}

module.exports = { seedRetailData };
