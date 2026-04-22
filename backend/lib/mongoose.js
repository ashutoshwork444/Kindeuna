const mongoose = require('mongoose');
const { env } = require('./env');

mongoose.set('strictQuery', true);

let connectionPromise;

async function connectToMongo() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(env.MONGODB_URI, {
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 10000
    });
  }

  await connectionPromise;
  return mongoose.connection;
}

async function disconnectFromMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  connectionPromise = null;
}

module.exports = {
  mongoose,
  connectToMongo,
  disconnectFromMongo
};
