/**
 * RETAILQ - Shared Demo Catalog
 * The single, canonical source for RETAILQ's demo/sample retail data:
 * category taxonomy, suppliers, named products (grouped by
 * subcategory), and customer names.
 *
 * Consumed by TWO places that both need to agree on the same
 * "clean RETAILQ demo dataset" (rather than drifting into two
 * different, inconsistent-looking demo datasets):
 *   1. prisma/seeders/retail-data.seed.js - seeds this catalog
 *      directly into MySQL via `npm run prisma:seed`.
 *   2. src/modules/imports/imports.config.js - the Sales Import
 *      Center's "download a sample CSV" / "generate demo dataset"
 *      features, so a CSV a user downloads and imports produces the
 *      same realistic product/customer names as the seeded data.
 *
 * The taxonomy (category -> subcategory shape) mirrors a genuinely
 * common retail structure (Beverages/Snacks/Dairy/Bakery/Household/
 * Personal Care), the same shape validated against real-world retail
 * sales data while building this project.
 */

const CATEGORY_TREE = [
  { name: 'Beverages', children: ['Soft Drinks', 'Juices', 'Coffee & Tea'] },
  { name: 'Snacks', children: ['Chips & Crisps', 'Biscuits', 'Nuts & Seeds'] },
  { name: 'Dairy', children: ['Milk', 'Cheese', 'Yogurt'] },
  { name: 'Bakery', children: ['Bread', 'Pastries'] },
  { name: 'Household', children: ['Cleaning Supplies', 'Paper Products'] },
  { name: 'Personal Care', children: ['Skincare', 'Oral Care'] },
];

const SUPPLIERS = [
  { name: 'NorthStar Distributors', contactPerson: 'Bilal Ahmed', domain: 'northstar-dist.com' },
  { name: 'Prime Foods Wholesale', contactPerson: 'Ayesha Khan', domain: 'primefoods.com' },
  { name: 'Metro Beverage Co.', contactPerson: 'Usman Raza', domain: 'metrobeverage.com' },
  { name: 'GreenLeaf Organics', contactPerson: 'Sana Malik', domain: 'greenleaforganics.com' },
  { name: 'Everyday Essentials Ltd.', contactPerson: 'Hamza Tariq', domain: 'everydayessentials.com' },
  { name: 'CleanCo Supplies', contactPerson: 'Zainab Farooq', domain: 'cleanco-supplies.com' },
];

// subcategory name -> plausible product names, unit cost/price
// derived from category-appropriate ranges (PKR) rather than a flat
// one-size-fits-all range.
const PRODUCT_NAMES = {
  'Soft Drinks': ['Cola Classic 500ml', 'Lemon Fizz 500ml', 'Orange Soda 1.5L', 'Ginger Ale 330ml'],
  Juices: ['Apple Juice 1L', 'Mixed Fruit Juice 1L', 'Mango Nectar 1L', 'Orange Juice 500ml'],
  'Coffee & Tea': ['Instant Coffee 200g', 'Green Tea Box (25 bags)', 'Black Tea Box (100 bags)', 'Cold Brew Can 250ml'],
  'Chips & Crisps': ['Salted Potato Chips 150g', 'BBQ Corn Chips 150g', 'Cheese Puffs 100g', 'Tortilla Chips 200g'],
  Biscuits: ['Digestive Biscuits 250g', 'Chocolate Cookies 200g', 'Cream Wafers 150g', 'Oat Biscuits 300g'],
  'Nuts & Seeds': ['Roasted Almonds 200g', 'Mixed Nuts 250g', 'Sunflower Seeds 150g', 'Cashews 200g'],
  Milk: ['Full Cream Milk 1L', 'Low Fat Milk 1L', 'Lactose Free Milk 1L'],
  Cheese: ['Cheddar Block 200g', 'Mozzarella Shredded 250g', 'Cream Cheese 200g'],
  Yogurt: ['Plain Yogurt 500g', 'Greek Yogurt 400g', 'Fruit Yogurt Cup 125g'],
  Bread: ['White Sandwich Bread', 'Whole Wheat Bread', 'Multigrain Loaf'],
  Pastries: ['Butter Croissant', 'Chocolate Muffin', 'Cinnamon Roll'],
  'Cleaning Supplies': ['Dish Soap 500ml', 'All-Purpose Cleaner 1L', 'Laundry Detergent 2kg', 'Glass Cleaner 500ml'],
  'Paper Products': ['Paper Towels (2 rolls)', 'Facial Tissues Box', 'Toilet Paper (6 rolls)'],
  Skincare: ['Moisturizing Lotion 200ml', 'Facial Cleanser 150ml', 'Sunscreen SPF50 100ml'],
  'Oral Care': ['Toothpaste 100g', 'Toothbrush (Soft)', 'Mouthwash 250ml'],
};

// Which top-level category each subcategory belongs to - lets a
// consumer flatten PRODUCT_NAMES without re-deriving CATEGORY_TREE's
// parent/child shape.
const SUBCATEGORY_TO_CATEGORY = CATEGORY_TREE.reduce((map, parent) => {
  for (const child of parent.children) map[child] = parent.name;
  return map;
}, {});

const CUSTOMER_NAMES = [
  'Ahmed Raza', 'Fatima Sheikh', 'Ali Hassan', 'Sara Iqbal', 'Bilal Chaudhry',
  'Hina Aslam', 'Omar Farooq', 'Mahnoor Yousaf', 'Kashif Butt', 'Amina Siddiqui',
  'Tariq Javed', 'Rabia Nawaz', 'Faisal Mehmood', 'Nida Rashid', 'Adeel Anwar',
];

const CAMERA_LOCATIONS = ['Main Entrance', 'Checkout Lane 1', 'Checkout Lane 2', 'Aisle 3 - Snacks', 'Store Exit'];

/** Flattens PRODUCT_NAMES into [{ name, subcategoryName, categoryName }], one entry per product. */
function flattenProducts() {
  const rows = [];
  for (const [subcategoryName, names] of Object.entries(PRODUCT_NAMES)) {
    const categoryName = SUBCATEGORY_TO_CATEGORY[subcategoryName];
    for (const name of names) {
      rows.push({ name, subcategoryName, categoryName });
    }
  }
  return rows;
}

module.exports = {
  CATEGORY_TREE,
  SUPPLIERS,
  PRODUCT_NAMES,
  SUBCATEGORY_TO_CATEGORY,
  CUSTOMER_NAMES,
  CAMERA_LOCATIONS,
  flattenProducts,
};
