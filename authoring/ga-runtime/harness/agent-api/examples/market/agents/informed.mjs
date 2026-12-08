// Approximate the next till settlement with the public weather and footfall signals.
const prices = { discount: 8, open: 11, premium: 14 };
const value = (stock, aged, price, forecast) => {
  const sales = Math.min(stock, forecast + 11 - price);
  const carry = Math.max(0, stock - Math.max(aged, sales));
  return sales * price + carry * 3;
};

export function act({ observation: o, legal }) {
  if (legal.some(({ id }) => id.startsWith('crate-'))) {
    return legal.map(({ id }) => {
      const units = id === 'crate-full' ? 12 : id === 'crate-half' ? 6 : 0;
      const options = units ? [8, 11, 14] : [11];
      return { id, score: Math.max(...options.map((p) => value(o.aged + units, o.aged, p, o.forecast))) - units * 5 };
    }).sort((a, b) => b.score - a.score)[0].id;
  }
  if (legal.length === 1) return legal[0].id;
  return [...legal].sort((a, b) => value(o.aged + o.fresh, o.aged, prices[b.id], o.forecast)
    - value(o.aged + o.fresh, o.aged, prices[a.id], o.forecast))[0].id;
}
