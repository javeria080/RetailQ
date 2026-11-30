-- AlterTable: append INVENTORY_OVERSTOCK to BusinessInsightType enum (lossless additive)
ALTER TABLE `business_insights`
  MODIFY COLUMN `type` ENUM(
    'SALES_TREND',
    'INVENTORY_ALERT',
    'INVENTORY_OVERSTOCK',
    'CUSTOMER_BEHAVIOR',
    'REVENUE_ANALYSIS',
    'PRODUCT_PERFORMANCE'
  ) NOT NULL;
