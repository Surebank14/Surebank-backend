const Product = require('../Model');

const pending = item => !['delivered', 'completed'].includes(item.fulfillmentStatus);

const getOutOfMarketProductIds = async (items = []) => {
  const ids = [...new Set(items.map(item => String(item.productId || '')).filter(Boolean))];
  if (!ids.length) return new Set();
  const products = await Product.find({ _id: { $in: ids } }).select('_id isActive').lean();
  const active = new Set(products.filter(p => p.isActive !== false).map(p => String(p._id)));
  return new Set(ids.filter(id => !active.has(id)));
};

const assertProductsAvailable = async items => {
  const unavailable = await getOutOfMarketProductIds(items.filter(pending));
  if (unavailable.size) throw new Error('Product is out of market. Select a replacement before requesting or delivering it.');
};

// Compute on read so reactivation clears the warning without rewriting historical orders.
const withProductAvailability = async records => {
  const unavailable = await getOutOfMarketProductIds(records.flatMap(record => record.items || []));
  return records.map(record => {
    const plain = record.toObject ? record.toObject({ flattenMaps: true }) : record;
    const closed = ['cancelled', 'delivered', 'completed', 'sold'].includes(plain.status);
    return {
      ...plain,
      items: (plain.items || []).map(item => {
        const isOutOfMarket = unavailable.has(String(item.productId));
        return { ...item, isOutOfMarket, requiresReplacement: isOutOfMarket && !closed && pending(item) };
      })
    };
  });
};

module.exports = { getOutOfMarketProductIds, assertProductsAvailable, withProductAvailability };
