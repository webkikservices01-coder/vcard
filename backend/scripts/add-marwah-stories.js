// One-off: adds Dr. Ravineet Singh Marwah's client stories (from his own website, marwahlous
// mediaData.js STORIES, written by him) to his Aicardly card as "Client story" testimonials.
//
//   MONGO_URI=<prod uri> node scripts/add-marwah-stories.js            → dry run (shows the card + what it would add)
//   MONGO_URI=<prod uri> node scripts/add-marwah-stories.js --write    → adds them (skips any already there)
//   add --username=<slug> if more than one card matches "marwah".
require('dotenv').config();
const mongoose = require('mongoose');
const vCard = require('../models/vCard');
const Testimonial = require('../models/Testimonial');
const STORIES = require('./marwah-stories.json');

const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];

(async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI);
  const username = arg('username');
  const cards = await vCard
    .find(username ? { username } : { $or: [{ username: /marwah/i }, { 'personalInfo.name': /marwah/i }] })
    .select('_id username personalInfo.name')
    .lean();
  cards.forEach((c) => console.log(`card: ${c.username}  (${c.personalInfo?.name || ''})  ${c._id}`));
  if (cards.length !== 1) throw new Error(cards.length ? 'More than one card matches; pass --username=<slug>' : 'No card found');
  const vcardId = cards[0]._id;

  const have = new Set((await Testimonial.find({ vcardId }).select('name kind').lean()).filter((t) => t.kind === 'story').map((t) => t.name));
  const fresh = STORIES.filter((s) => !have.has(s.name));
  console.log(`${fresh.length} to add, ${STORIES.length - fresh.length} already there`);
  if (process.argv.includes('--write') && fresh.length) {
    await Testimonial.insertMany(fresh.map((s) => ({ vcardId, kind: 'story', rating: 5, photo: '', ...s })));
    console.log('added');
  }
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error(e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
