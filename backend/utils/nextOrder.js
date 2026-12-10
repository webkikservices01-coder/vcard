// The "order" for a new item at the end of a card's list: one past the highest order in use.
// (Counting the items instead gave a new item the same number as an existing one once anything
// had been deleted, so two items tied and the list order became unpredictable.)
module.exports = async function nextOrder(Model, vcardId) {
  const last = await Model.findOne({ vcardId }).sort({ order: -1 }).select('order').lean();
  return last && Number.isFinite(last.order) ? last.order + 1 : 0;
};
