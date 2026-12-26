const mongoose = require('mongoose');
const Staff = require('../../Staff/Model/index');
const StockHistory = require('../Model/stockHistory');
const Product = require('../Model/index');
const ProductCategory = require('../../ProductCategory/Model/index');
const Cart = require('../../Cart/Model');
const { calculateCustomerSellingPrice } = require('../../Cart/Service');
const EcommerceOrder = require('../../EcommerceOrder/Model/index');
const SBAccount = require('../../SBAccount/Model/index');
const Branch = require('../../Branch/Model/index');
const ProductBranchStock = require('../../ProductBranchStock/Model/index');

const parseBoolean = (value) => value === true || value === 'true';

const parseJsonField = (value, fallback) => {
  if (Array.isArray(value) || (value && typeof value === 'object')) {
    return value;
  }

  if (typeof value !== 'string' || value.trim() === '') {
    return fallback;
  }

  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error('Invalid variation data');
  }
};

const normalizeNumber = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

const normalizeLimit = (value, fallback = 0) => {
  const limit = Number.parseInt(value, 10);
  if (!Number.isFinite(limit) || limit <= 0) return fallback;
  return Math.min(limit, 100);
};

const normalizePage = (value) => {
  const page = Number.parseInt(value, 10);
  if (!Number.isFinite(page) || page <= 0) return 1;
  return page;
};

const escapeRegex = (value = '') => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const assertCostNotAbovePrice = (costPrice, price, label = 'Product') => {
  const nextCostPrice = normalizeNumber(costPrice);
  const nextPrice = normalizeNumber(price);

  if (nextCostPrice < 0) {
    throw new Error(`${label} cost price cannot be negative`);
  }

  if (nextPrice < 0) {
    throw new Error(`${label} selling price cannot be negative`);
  }

  if (nextCostPrice > nextPrice) {
    throw new Error(`${label} cost price cannot be greater than selling price`);
  }
};

const validateProductPricing = (productData, existingProduct = null) => {
  if (productData.hasVariations && Array.isArray(productData.variations) && productData.variations.length > 0) {
    productData.variations.forEach((variation) => {
      assertCostNotAbovePrice(
        variation.costPrice,
        variation.price,
        `Variation "${variation.name || 'Unnamed'}"`
      );
      variation.profit = normalizeNumber(variation.price) - normalizeNumber(variation.costPrice);
    });
    return productData;
  }

  const hasPrice = Object.prototype.hasOwnProperty.call(productData, 'price');
  const hasCostPrice = Object.prototype.hasOwnProperty.call(productData, 'costPrice');
  const effectivePrice = hasPrice ? productData.price : existingProduct?.price;
  const effectiveCostPrice = hasCostPrice ? productData.costPrice : existingProduct?.costPrice;

  if (effectivePrice !== undefined || effectiveCostPrice !== undefined) {
    assertCostNotAbovePrice(effectiveCostPrice || 0, effectivePrice || 0);
  }

  if (hasPrice || hasCostPrice || Object.prototype.hasOwnProperty.call(productData, 'profit')) {
    productData.profit = normalizeNumber(effectivePrice) - normalizeNumber(effectiveCostPrice);
  }

  return productData;
};

const normalizeProductData = (productData) => {
  const normalized = { ...productData };
  const hasVariationPayload =
    Object.prototype.hasOwnProperty.call(normalized, 'hasVariations') ||
    Object.prototype.hasOwnProperty.call(normalized, 'variationOptions') ||
    Object.prototype.hasOwnProperty.call(normalized, 'variations');

  if (Object.prototype.hasOwnProperty.call(normalized, 'hasVariations')) {
    normalized.hasVariations = parseBoolean(normalized.hasVariations);
  }
  normalized.allowInstallment = normalized.allowInstallment === undefined
    ? normalized.allowInstallment
    : parseBoolean(normalized.allowInstallment);
  normalized.isActive = normalized.isActive === undefined
    ? normalized.isActive
    : parseBoolean(normalized.isActive);

  if (normalized.price !== undefined) normalized.price = normalizeNumber(normalized.price);
  if (normalized.costPrice !== undefined) normalized.costPrice = normalizeNumber(normalized.costPrice);
  if (normalized.profit !== undefined) normalized.profit = normalizeNumber(normalized.profit);
  if (normalized.stock !== undefined) normalized.stock = normalizeNumber(normalized.stock);
  if (normalized.minInstallmentAmount !== undefined) normalized.minInstallmentAmount = normalizeNumber(normalized.minInstallmentAmount);

  if (!hasVariationPayload) {
    return normalized;
  }

  normalized.variationOptions = parseJsonField(normalized.variationOptions, []);
  normalized.variations = parseJsonField(normalized.variations, []);

  if (!normalized.hasVariations) {
    normalized.variationOptions = [];
    normalized.variations = [];
    return normalized;
  }

  normalized.variationOptions = (normalized.variationOptions || [])
    .map((option) => ({
      name: String(option.name || '').trim(),
      values: Array.isArray(option.values)
        ? option.values.map((value) => String(value || '').trim()).filter(Boolean)
        : []
    }))
    .filter((option) => option.name && option.values.length > 0);

  normalized.variations = (normalized.variations || [])
    .map((variation) => {
      const optionValues = variation.optionValues && typeof variation.optionValues === 'object'
        ? variation.optionValues
        : {};
      const price = normalizeNumber(variation.price);
      const costPrice = normalizeNumber(variation.costPrice);

      return {
        _id: variation._id || variation.id,
        name: String(variation.name || '').trim(),
        optionValues,
        price,
        costPrice,
        profit: price - costPrice,
        stock: normalizeNumber(variation.stock),
        sku: String(variation.sku || '').trim(),
        image: String(variation.image || '').trim(),
        isActive: variation.isActive === undefined ? true : parseBoolean(variation.isActive)
      };
    })
    .filter((variation) => variation.name && variation.price >= 0);

  if (normalized.variationOptions.length === 0) {
    throw new Error('Add at least one variation option');
  }

  if (normalized.variations.length === 0) {
    throw new Error('Add at least one product variation');
  }

  const activeVariations = normalized.variations.filter((variation) => variation.isActive !== false);
  const displayVariation = activeVariations.length > 0
    ? activeVariations.reduce((lowest, variation) => (
      variation.price < lowest.price ? variation : lowest
    ), activeVariations[0])
    : normalized.variations[0];

  normalized.price = displayVariation.price;
  normalized.costPrice = displayVariation.costPrice;
  normalized.profit = displayVariation.profit;
  normalized.stock = normalized.variations.reduce((sum, variation) => sum + variation.stock, 0);

  return normalized;
};

const mapToPlainObject = (value) => {
  if (!value) return {};
  if (value instanceof Map) return Object.fromEntries(value);
  if (typeof value.toObject === 'function') return value.toObject();
  return value;
};

const getVariationNameById = (product, variationId = '') => {
  if (!variationId || !product.hasVariations || !Array.isArray(product.variations)) {
    return '';
  }
  const variation = product.variations.id
    ? product.variations.id(variationId)
    : product.variations.find((item) => String(item._id || '') === String(variationId));
  return variation?.name || '';
};

const applyBranchStockRowsToProduct = (product, stockRows = [], branchNameById = new Map()) => {
  const productObject = typeof product.toObject === 'function' ? product.toObject() : { ...product };
  const hasBranchStockRows = stockRows.length > 0;
  const totalStock = stockRows.reduce((total, row) => total + Number(row.quantity || 0), 0);

  productObject.branchStocks = stockRows
    .map((row) => ({
      _id: row._id,
      productId: row.productId,
      branchId: row.branchId,
      branchName: branchNameById.get(String(row.branchId || '')) || 'Unknown Branch',
      variationId: row.variationId || '',
      variationName: getVariationNameById(product, row.variationId || ''),
      quantity: Number(row.quantity || 0),
      updatedAt: row.updatedAt
    }))
    .sort((a, b) => a.branchName.localeCompare(b.branchName));

  productObject.totalStock = hasBranchStockRows ? totalStock : Number(productObject.stock || 0);
  productObject.stock = productObject.totalStock;

  if (productObject.hasVariations && Array.isArray(productObject.variations)) {
    productObject.variations = productObject.variations.map((variation) => {
      const variationId = String(variation._id || '');
      const variationStockRows = stockRows.filter((row) => String(row.variationId || '') === variationId);
      return {
        ...variation,
        stock: variationStockRows.length > 0
          ? variationStockRows.reduce((total, row) => total + Number(row.quantity || 0), 0)
          : Number(variation.stock || 0)
      };
    });
  }

  return productObject;
};

const applyBranchStockToProduct = async (product) => {
  if (!product) return product;

  const productId = String(product._id || '');
  const [stockRows, branches] = await Promise.all([
    ProductBranchStock.find({ productId }).lean(),
    Branch.find({ isActive: { $ne: false } }).select('_id name').lean()
  ]);
  const branchNameById = new Map(branches.map((branch) => [branch._id.toString(), branch.name]));

  return applyBranchStockRowsToProduct(product, stockRows, branchNameById);
};

const applyBranchStockToProducts = async (products) => {
  if (!Array.isArray(products) || products.length === 0) {
    return [];
  }

  const productIds = products.map((product) => String(product._id || '')).filter(Boolean);
  const [stockRows, branches] = await Promise.all([
    ProductBranchStock.find({ productId: { $in: productIds } }).lean(),
    Branch.find({ isActive: { $ne: false } }).select('_id name').lean()
  ]);
  const stockRowsByProductId = stockRows.reduce((groups, row) => {
    const productId = String(row.productId || '');
    if (!groups.has(productId)) {
      groups.set(productId, []);
    }
    groups.get(productId).push(row);
    return groups;
  }, new Map());
  const branchNameById = new Map(branches.map((branch) => [branch._id.toString(), branch.name]));

  return products.map((product) => (
    applyBranchStockRowsToProduct(
      product,
      stockRowsByProductId.get(String(product._id || '')) || [],
      branchNameById
    )
  ));
};

const recalculateProductStock = async (productId, session = null) => {
  const product = await Product.findById(productId).session(session);
  if (!product) {
    throw new Error('Product not found');
  }

  const stockRows = await ProductBranchStock.find({ productId: productId.toString() }).session(session).lean();
  product.stock = stockRows.reduce((total, row) => total + Number(row.quantity || 0), 0);

  if (product.hasVariations && Array.isArray(product.variations)) {
    product.variations.forEach((variation) => {
      const variationId = variation._id.toString();
      variation.stock = stockRows
        .filter((row) => String(row.variationId || '') === variationId)
        .reduce((total, row) => total + Number(row.quantity || 0), 0);
    });
  }

  await product.save({ session });
  return product;
};

const removeStockFields = (productData) => {
  const nextData = { ...productData };
  delete nextData.stock;

  if (Array.isArray(nextData.variations)) {
    nextData.variations = nextData.variations.map((variation) => ({
      ...variation,
      stock: 0
    }));
  }

  return nextData;
};

const hasSameSelectedOptions = (variation, orderItem) => {
  const variationOptions = mapToPlainObject(variation.optionValues);
  const orderOptions = mapToPlainObject(orderItem.selectedOptions);
  const variationKeys = Object.keys(variationOptions || {});
  const orderKeys = Object.keys(orderOptions || {});

  if (variationKeys.length === 0 || variationKeys.length !== orderKeys.length) {
    return false;
  }

  return variationKeys.every((key) => String(variationOptions[key] || '') === String(orderOptions[key] || ''));
};

const findMatchingVariation = (product, orderItem) => {
  if (!product.hasVariations || !Array.isArray(product.variations)) {
    return null;
  }

  if (orderItem.variationId) {
    const variationById = product.variations.id(orderItem.variationId);
    if (variationById) return variationById;
  }

  return product.variations.find((variation) =>
    hasSameSelectedOptions(variation, orderItem) ||
    (orderItem.variationName && variation.name === orderItem.variationName)
  ) || null;
};

const getCurrentPriceForOrderItem = (product, orderItem) => {
  if (!product.hasVariations) {
    return Number(product.price || 0);
  }

  const variation = findMatchingVariation(product, orderItem);
  return variation ? Number(variation.price || 0) : null;
};

const isProtectedItem = (item) => item && (
  Number(item.paidAmount || 0) > 0 ||
  ['partial', 'paid'].includes(item.paymentStatus) ||
  ['delivered', 'completed', 'cancelled'].includes(item.fulfillmentStatus)
);

const isClosed = (record) => record && (
  ['sold', 'cancelled', 'shipped', 'completed', 'delivered'].includes(record.status)
);

const sumItems = (items, field) => Math.round(
  items.reduce((sum, item) => sum + Number(item[field] || 0), 0) * 100
) / 100;

const linkedItem = (record, item, index) => {
  if (!record) return null;
  const byId = item._id && record.items.find(other => String(other._id) === String(item._id));
  if (byId) return byId;
  const matches = other => other && String(other.productId) === String(item.productId) &&
    String(other.variationId || '') === String(item.variationId || '');
  // Staff can append another unit of the same product before the order is refreshed.
  if (matches(record.items[index])) return record.items[index];
  return null;
};

const repriceItems = (record, counterpart, previous, product, cart = false) => {
  let changed = false;
  record.items.forEach((item, index) => {
    if (String(item.productId) !== String(product._id) || isProtectedItem(item)) return;
    const linked = linkedItem(counterpart, item, index);
    if (isProtectedItem(linked) || (linked && counterpart.paymentStatus === 'paid')) return;

    const base = getCurrentPriceForOrderItem(product, item);
    if (base === null || base === getCurrentPriceForOrderItem(previous, item)) return;
    const price = calculateCustomerSellingPrice(base);
    const subtotal = Math.round(price * Number(item.quantity || 1) * 100) / 100;
    if (item.price === price && item.subtotal === subtotal) return;
    item.price = price;
    item.subtotal = subtotal;
    if (!cart) {
      const cost = Number(item.costSubtotal || 0);
      item.profitAmount = cost > 0 ? Math.max(0, Math.round((subtotal - cost) * 100) / 100) : 0;
    }
    changed = true;
  });
  return changed;
};

const syncUnpaidOrderPricesForProduct = async (previous, product, session) => {
  // Avoid touching manually priced items when only the product description or stock changed.
  const priceChanged = product.hasVariations
    ? product.variations.some(v => getCurrentPriceForOrderItem(previous, {
        variationId: v._id, variationName: v.name, selectedOptions: v.optionValues
      }) !== Number(v.price))
    : previous.hasVariations || Number(previous.price) !== Number(product.price);
  if (!priceChanged) return;

  const filter = { 'items.productId': String(product._id) };
  const accounts = await SBAccount.find(filter).session(session);
  const accountByNumber = new Map(accounts.map(account => [account.SBAccountNumber, account]));
  const orders = await EcommerceOrder.find({
    $or: [filter, { SBAccountNumber: { $in: [...accountByNumber.keys()] } }]
  }).session(session);
  const orderByNumber = new Map(orders.filter(o => o.SBAccountNumber).map(o => [o.SBAccountNumber, o]));

  for (const account of accounts) {
    const order = orderByNumber.get(account.SBAccountNumber);
    if (isClosed(account) || isClosed(order)) continue;
    if (!repriceItems(account, order, previous, product)) continue;
    account.sellingPrice = sumItems(account.items, 'subtotal');
    account.profit = sumItems(account.items, 'profitAmount');
    await account.save({ session });
  }

  for (const order of orders) {
    const account = accountByNumber.get(order.SBAccountNumber);
    if (isClosed(order) || isClosed(account) || order.paymentStatus === 'paid') continue;
    if (!repriceItems(order, account, previous, product)) continue;
    order.totalAmount = sumItems(order.items, 'subtotal');
    if (order.installmentPlan) {
      const paid = Number(order.installmentPlan.totalPaid || 0);
      order.installmentPlan.remainingBalance = Math.max(0, order.totalAmount - paid);
    }
    await order.save({ session });
  }

  const carts = await Cart.find(filter).session(session);
  for (const cart of carts) {
    if (!repriceItems(cart, null, previous, product, true)) continue;
    cart.totalAmount = sumItems(cart.items, 'subtotal');
    await cart.save({ session });
  }
};

const validateCategoryAndSubcategory = async (productData, existingProduct = null) => {
  const categoryId = productData.categoryId || existingProduct?.categoryId;
  const subCategoryId =
    Object.prototype.hasOwnProperty.call(productData, 'subCategoryId')
      ? productData.subCategoryId
      : existingProduct?.subCategoryId;

  const category = await ProductCategory.findById(categoryId);
  if (!category) {
    throw new Error('Category not found');
  }

  if (subCategoryId) {
    const matchingSubCategory = (category.subcategories || []).find(
      (subCategory) =>
        subCategory._id.toString() === String(subCategoryId) &&
        subCategory.isActive !== false
    );

    if (!matchingSubCategory) {
      throw new Error('Subcategory not found for selected category');
    }
  }

  return category;
};

const createProduct = async (productData) => {
  productData = normalizeProductData(productData);
  productData = validateProductPricing(productData);
  productData = removeStockFields(productData);
  productData.stock = 0;
  await validateCategoryAndSubcategory(productData);

  // Generate SKU if not provided
  if (!productData.sku) {
    productData.sku = 'SKU-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  }

  const product = new Product(productData);
  return await product.save();
};

const getAllProducts = async (filters = {}) => {
  const query = { isActive: true };

  if (filters.categoryId) {
    query.categoryId = filters.categoryId;
  }

  if (filters.subCategoryId) {
    query.subCategoryId = filters.subCategoryId;
  }

  if (filters.minPrice) {
    query.price = { ...query.price, $gte: filters.minPrice };
  }

  if (filters.maxPrice) {
    query.price = { ...query.price, $lte: filters.maxPrice };
  }

  const searchText = String(filters.search || '').trim();
  if (searchText) {
    const searchWords = searchText.split(/\s+/).filter(Boolean);
    query.$and = searchWords.map((word) => ({
      name: { $regex: escapeRegex(word), $options: 'i' }
    }));
  }

  const page = filters.page ? normalizePage(filters.page) : null;
  const limit = normalizeLimit(filters.limit, page ? 20 : 0);
  const productQuery = Product.find(query).sort({ createdAt: -1 }).lean();

  if (page && limit) {
    productQuery.skip((page - 1) * limit);
  }

  if (limit) {
    productQuery.limit(limit);
  }

  const [products, total] = await Promise.all([
    productQuery,
    page ? Product.countDocuments(query) : Promise.resolve(null)
  ]);
  const hydratedProducts = await applyBranchStockToProducts(products);

  if (!page) {
    return hydratedProducts;
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    products: hydratedProducts,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1
    }
  };
};

const getAllProductsAdmin = async () => {
  const products = await Product.find({}).sort({ createdAt: -1 }).lean();
  return await applyBranchStockToProducts(products);
};

const getProductById = async (productId) => {
  const product = await Product.findById(productId).lean();
  if (!product) {
    throw new Error('Product not found');
  }
  return await applyBranchStockToProduct(product);
};

const getProductsByCategory = async (categoryId) => {
  const products = await Product.find({ categoryId, isActive: true }).sort({ createdAt: -1 }).lean();
  return await applyBranchStockToProducts(products);
};

const setProductAvailability = async (productId, isActive) => {
  const product = await Product.findByIdAndUpdate(productId, { $set: { isActive } }, { new: true });
  if (!product) throw new Error('Product not found');
  return product;
};

const updateProduct = async (productId, updateData) => {
  if (Object.keys(updateData).length === 1 && updateData.isActive !== undefined) {
    return applyBranchStockToProduct(await setProductAvailability(productId, parseBoolean(updateData.isActive)));
  }
  updateData = normalizeProductData(updateData);
  const syncedProduct = await mongoose.connection.transaction(async (session) => {
    const existingProduct = await Product.findById(productId).session(session);
    if (!existingProduct) throw new Error('Product not found');

    const changes = removeStockFields(validateProductPricing(updateData, existingProduct));
    if (changes.categoryId || Object.prototype.hasOwnProperty.call(changes, 'subCategoryId')) {
      await validateCategoryAndSubcategory(changes, existingProduct);
    }

    await Product.findByIdAndUpdate(productId, { $set: changes }, { session });
    const product = await recalculateProductStock(productId, session);
    await syncUnpaidOrderPricesForProduct(existingProduct, product, session);
    return product;
  });
  return await applyBranchStockToProduct(syncedProduct);
};

const getDeactivationImpact = async productId => {
  const filter = { 'items.productId': productId };
  const fields = 'customerId SBAccountNumber status items.productId items.fulfillmentStatus items.subtotal items.paidAmount';
  const accounts = await SBAccount.find(filter).select(fields).lean();
  const numbers = new Set(accounts.map(a => a.SBAccountNumber));
  const orders = await EcommerceOrder.find(filter).select(fields).lean();
  const customers = new Set();
  const paidCustomers = new Set();
  let paidAmount = 0;
  let requests = 0;
  // Linked orders mirror SB items. Count each customer selection once.
  for (const record of [...accounts, ...orders.filter(o => !numbers.has(o.SBAccountNumber))]) {
    if (['cancelled', 'sold', 'completed', 'delivered'].includes(record.status)) continue;
    for (const item of record.items) {
      if (String(item.productId) !== productId || ['delivered', 'completed'].includes(item.fulfillmentStatus)) continue;
      customers.add(record.customerId);
      if (item.paidAmount > 0) {
        paidCustomers.add(record.customerId);
        paidAmount += item.paidAmount;
        if (item.paidAmount >= item.subtotal) requests++;
      }
    }
  }
  return { customers: customers.size, paidCustomers: paidCustomers.size, requests, paidAmount };
};

const deleteProduct = async (productId) => {
  await setProductAvailability(productId, false);
  return { message: 'Product marked out of market' };
};

const updateBranchStock = async (productId, branchId, staffId, items, reason = 'Manual adjustment') => {
  if (!branchId) throw new Error('Branch is required for product stock update');
  if (!Array.isArray(items) || !items.length) throw new Error('At least one stock quantity is required');

  return mongoose.connection.transaction(async (session) => {
    const product = await Product.findById(productId).session(session);
    if (!product) throw new Error('Product not found');

    for (const { quantity, operation = 'set', variationId = '' } of items) {
      const amount = Number(quantity);
      if (quantity == null || quantity === '' || !Number.isFinite(amount) || amount < 0) {
        throw new Error('Stock quantity must be a nonnegative number');
      }
      const variation = variationId ? product.variations.id(variationId) : null;
      if (variationId && !variation) throw new Error('Product variation not found');

      const query = { productId: String(productId), branchId: String(branchId), variationId };
      const stock = await ProductBranchStock.findOne(query).session(session);
      const previousQuantity = Number(stock?.quantity || 0);
      if (!['set', 'increase', 'decrease'].includes(operation)) throw new Error('Invalid stock operation');
      const quantities = {
        set: amount,
        increase: previousQuantity + amount,
        decrease: previousQuantity - amount
      };
      const nextQuantity = quantities[operation];
      if (nextQuantity < 0 || (!stock && operation === 'decrease')) {
        const label = variationId ? ' for the selected variation' : '';
        throw new Error(`Insufficient branch stock${label}. Available: ${previousQuantity}, Required: ${amount}`);
      }
      if (stock && nextQuantity === previousQuantity) continue;

      await ProductBranchStock.updateOne(query, {
        $set: { quantity: nextQuantity, updatedBy: staffId || '' }
      }, { upsert: true, session });
      if (nextQuantity !== previousQuantity) {
        await StockHistory.create([{
          ...query, variationName: variation?.name || '', previousQuantity,
          quantity: nextQuantity, reason, staffId
        }], { session });
      }
    }

    const updatedProduct = await recalculateProductStock(productId, session);
    if (reason !== 'Manual adjustment') return updatedProduct;
    const rows = await ProductBranchStock.find({ productId: String(productId) }).session(session).lean();
    const branches = await Branch.find({ isActive: { $ne: false } }).select('name').session(session).lean();
    const branchNames = new Map(branches.map(branch => [String(branch._id), branch.name]));
    return applyBranchStockRowsToProduct(updatedProduct, rows, branchNames);
  });
};

const updateProductStock = (productId, quantity, operation = 'decrease', variationId = '', branchId = '', staffId = '', reason) =>
  updateBranchStock(productId, branchId, staffId, [{ quantity, operation, variationId }], reason);

const getStockHistory = async (productId, branchId, requestedPage) => {
  const page = Math.max(1, Number.parseInt(requestedPage, 10) || 1);
  const limit = 25;
  const query = { productId };
  if (branchId) query.branchId = branchId;
  const [rows, total] = await Promise.all([
    StockHistory.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    StockHistory.countDocuments(query)
  ]);
  const branchIds = [...new Set(rows.map(row => row.branchId))].filter(id => mongoose.isValidObjectId(id));
  const staffIds = [...new Set(rows.map(row => row.staffId))].filter(id => mongoose.isValidObjectId(id));
  const [branches, staff] = await Promise.all([
    Branch.find({ _id: { $in: branchIds } }).select('name').lean(),
    Staff.find({ _id: { $in: staffIds } }).select('firstName lastName').lean()
  ]);
  const branchNames = new Map(branches.map(branch => [String(branch._id), branch.name]));
  const staffNames = new Map(staff.map(person => [String(person._id), `${person.firstName} ${person.lastName}`]));
  return {
    entries: rows.map(row => ({
      ...row,
      branchName: branchNames.get(row.branchId) || row.branchId,
      staffName: staffNames.get(row.staffId) || row.staffId
    })),
    page,
    totalPages: Math.max(1, Math.ceil(total / limit))
  };
};

const getFeaturedProducts = async (limit = 8) => {
  const products = await Product.find({
    isActive: true,
    images: {
      $elemMatch: {
        $type: 'string',
        $ne: '',
        $not: /^\/uploads\//i
      }
    }
  })
    .sort({ createdAt: -1 })
    .limit(normalizeLimit(limit, 8))
    .lean();
  return await applyBranchStockToProducts(products);
};

module.exports = {
  createProduct,
  getAllProducts,
  getAllProductsAdmin,
  getProductById,
  getProductsByCategory,
  updateProduct,
  getDeactivationImpact,
  deleteProduct,
  updateProductStock,
  updateBranchStock,
  getStockHistory,
  getFeaturedProducts
};
