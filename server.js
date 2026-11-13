require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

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

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
