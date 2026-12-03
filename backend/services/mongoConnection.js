// Shared MongoDB connection for the factory processes (factory-public, factory-worker).
import mongoose from 'mongoose';

export function getMongoUri() {
  return process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painpoint-radar';
}

export async function connectMongo(label) {
  await mongoose.connect(getMongoUri());
  console.log(`[${label}] Connected to MongoDB`);
}
