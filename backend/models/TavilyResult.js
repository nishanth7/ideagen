import mongoose from 'mongoose';

const tavilyResultSchema = new mongoose.Schema({
  niche: {
    type: String,
    required: true,
    trim: true,
  },
  title: {
    type: String,
    trim: true,
    default: 'Untitled Discussion',
  },
  url: {
    type: String,
    required: true,
    trim: true,
  },
  content: {
    type: String,
    required: true,
    trim: true,
  },
  query: {
    type: String,
    trim: true,
    default: '',
  },
  sourceEngine: {
    type: String,
    enum: ['free', 'tavily', 'hybrid', 'vc'],
    default: 'tavily',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

tavilyResultSchema.index({ createdAt: -1 });
tavilyResultSchema.index({ niche: 1, url: 1 }, { unique: true });

export const TavilyResult = mongoose.model('TavilyResult', tavilyResultSchema);
