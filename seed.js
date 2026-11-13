require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || '';
const DB_NAME = process.env.DB_NAME || 'afterschool';

/**
 * Seeds the MongoDB Atlas database with initial lessons from lessons.json
 * and clears existing orders so the database is ready for demonstration.
 * @returns {Promise<void>}
 */
async function seedDatabase() {
  if (!MONGODB_URI || MONGODB_URI.includes('<username>')) {
    console.error('Please set a valid MONGODB_URI in .env before running seed.js');
    process.exit(1);
  }

  const client = new MongoClient(MONGODB_URI);
  try {
    await client.connect();
    const db = client.db(DB_NAME);

    const rawLessons = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'lessons.json'), 'utf-8')
    );

    const formattedLessons = rawLessons.map((lesson) => ({
      ...lesson,
      _id: new ObjectId(lesson._id)
    }));

    await db.collection('lesson').deleteMany({});
    await db.collection('lesson').insertMany(formattedLessons);
    await db.collection('order').deleteMany({});

    console.log(`Successfully seeded ${formattedLessons.length} lessons into '${DB_NAME}.lesson'.`);
  } catch (error) {
    console.error('Error seeding database:', error.message);
  } finally {
    await client.close();
  }
}

seedDatabase();
