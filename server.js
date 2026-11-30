require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || '';
const DB_NAME = process.env.DB_NAME || 'afterschool';

let db = null;
let localLessons = JSON.parse(fs.readFileSync(path.join(__dirname, 'lessons.json'), 'utf-8'));
let localOrders = fs.existsSync(path.join(__dirname, 'orders.json'))
  ? JSON.parse(fs.readFileSync(path.join(__dirname, 'orders.json'), 'utf-8'))
  : [];

/**
 * Connects to MongoDB Atlas using the native Node.js driver.
 * Falls back to local lessons.json data if the connection string is a placeholder or unreachable.
 * @returns {Promise<void>}
 */
async function connectToDatabase() {
  if (!MONGODB_URI || MONGODB_URI.includes('<username>')) {
    console.log('Using local lessons.json data (MongoDB URI is a placeholder).');
    return;
  }
  try {
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    db = client.db(DB_NAME);
    console.log(`Connected to MongoDB Atlas database: ${DB_NAME}`);
  } catch (error) {
    console.error('MongoDB connection failed, falling back to local lessons.json:', error.message);
  }
}

app.use(cors());
app.use(express.json());

/**
 * Logger middleware that outputs every incoming request method and URL to the console.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
function loggerMiddleware(req, res, next) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.url}`);
  next();
}

app.use(loggerMiddleware);

/**
 * Static image middleware that serves lesson images from the /images directory
 * or returns a 404 error message if the requested image file does not exist.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
function imageMiddleware(req, res) {
  const imagePath = path.join(__dirname, 'images', req.path);
  if (fs.existsSync(imagePath) && fs.statSync(imagePath).isFile()) {
    res.sendFile(imagePath);
  } else {
    res.status(404).json({ error: 'Image file does not exist' });
  }
}

app.use('/images', imageMiddleware);

/**
 * Root health-check route to verify the server is running.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'After School Classes API is running' });
});

/**
 * GET /lessons
 * Returns the full list of lessons as JSON from MongoDB Atlas or local fallback.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.get('/lessons', async (req, res) => {
  try {
    if (db) {
      const lessons = await db.collection('lesson').find({}).toArray();
      return res.json(lessons);
    }
    res.json(localLessons);
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve lessons' });
  }
});

/**
 * POST /orders
 * Saves a new order into the 'order' collection with customer details and ordered lessons.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.post('/orders', async (req, res) => {
  try {
    const { name, phone, lessonIDs, space, items } = req.body;
    if (!name || !phone || !Array.isArray(lessonIDs) || lessonIDs.length === 0) {
      return res.status(400).json({ error: 'Invalid order payload' });
    }

    const newOrder = {
      name,
      phone,
      lessonIDs,
      space: Number(space) || lessonIDs.length,
      items: Array.isArray(items) ? items : [],
      createdAt: new Date().toISOString()
    };

    if (db) {
      const result = await db.collection('order').insertOne(newOrder);
      return res.status(201).json({ message: 'Order created', orderId: result.insertedId });
    }

    const localId = new ObjectId().toString();
    const savedOrder = { _id: localId, ...newOrder };
    localOrders.push(savedOrder);
    res.status(201).json({ message: 'Order created', orderId: localId });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save order' });
  }
});

/**
 * PUT /lessons/:id
 * Updates any attribute (such as available spaces) on a lesson in the 'lesson' collection.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.put('/lessons/:id', async (req, res) => {
  try {
    const lessonId = req.params.id;
    const updates = { ...req.body };
    delete updates._id;

    if (db) {
      const result = await db.collection('lesson').updateOne(
        { _id: new ObjectId(lessonId) },
        { $set: updates }
      );
      if (result.matchedCount === 0) {
        return res.status(404).json({ error: 'Lesson not found' });
      }
      return res.json({ message: 'Lesson updated', modifiedCount: result.modifiedCount });
    }

    const index = localLessons.findIndex((l) => String(l._id) === String(lessonId));
    if (index === -1) {
      return res.status(404).json({ error: 'Lesson not found' });
    }
    localLessons[index] = { ...localLessons[index], ...updates };
    res.json({ message: 'Lesson updated', lesson: localLessons[index] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update lesson' });
  }
});

/**
 * GET /search
 * Searches lessons across topic, location, price, and space based on query parameter 'q'.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.get('/search', async (req, res) => {
  try {
    const query = String(req.query.q || '').trim().toLowerCase();
    const lessons = db
      ? await db.collection('lesson').find({}).toArray()
      : localLessons;

    if (!query) {
      return res.json(lessons);
    }

    const filtered = lessons.filter((lesson) => {
      const topicMatch = String(lesson.topic).toLowerCase().includes(query);
      const locationMatch = String(lesson.location).toLowerCase().includes(query);
      const priceMatch = String(lesson.price).toLowerCase().includes(query);
      const spaceMatch = String(lesson.space).toLowerCase().includes(query);
      return topicMatch || locationMatch || priceMatch || spaceMatch;
    });

    res.json(filtered);
  } catch (error) {
    res.status(500).json({ error: 'Search failed' });
  }
});

/**
 * GET /teachers
 * Returns a list of unique teachers with their first name, last name, and associated lessons.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.get('/teachers', async (req, res) => {
  try {
    const lessons = db
      ? await db.collection('lesson').find({}).toArray()
      : localLessons;

    const teacherMap = {};
    for (const lesson of lessons) {
      const fullName = `${lesson.teacherFirstName} ${lesson.teacherLastName}`;
      if (!teacherMap[fullName]) {
        teacherMap[fullName] = {
          firstName: lesson.teacherFirstName,
          lastName: lesson.teacherLastName,
          fullName,
          lessons: []
        };
      }
      teacherMap[fullName].lessons.push(lesson);
    }

    res.json(Object.values(teacherMap));
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve teachers' });
  }
});

/**
 * GET /enrolment/:lessonid
 * Returns the total number of slots already purchased for a given lesson ID.
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 */
app.get('/enrolment/:lessonid', async (req, res) => {
  try {
    const lessonId = String(req.params.lessonid);
    const orders = db
      ? await db.collection('order').find({}).toArray()
      : localOrders;

    let enrolledCount = 0;
    for (const order of orders) {
      if (Array.isArray(order.items) && order.items.length > 0) {
        for (const item of order.items) {
          if (String(item.lessonId) === lessonId) {
            enrolledCount += Number(item.spaces) || 1;
          }
        }
      } else if (Array.isArray(order.lessonIDs)) {
        for (const id of order.lessonIDs) {
          if (String(id) === lessonId) {
            enrolledCount += 1;
          }
        }
      }
    }

    res.json({ lessonId, enrolled: enrolledCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to calculate enrolment' });
  }
});

connectToDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
});
