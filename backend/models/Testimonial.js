const mongoose = require('mongoose');

const testimonialSchema = new mongoose.Schema({
    vcardId: { type: mongoose.Schema.Types.ObjectId, ref: 'vCard', required: true },
    name:    { type: String, required: true },
    review:  { type: String, required: true },
    rating:  { type: Number, min: 1, max: 5, default: 5 },
    photo:   { type: String, default: '' },
    // Optional line under the name, e.g. "Couturier, Mumbai".
    role:    { type: String, default: '' },
    // 'review' = the client's own words (stars + quote). 'story' = a case story the owner wrote
    // about the work with that client (headline + story, no stars or quote marks).
    kind:    { type: String, enum: ['review', 'story'], default: 'review' },
    headline: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('Testimonial', testimonialSchema);
