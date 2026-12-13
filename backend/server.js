require("dotenv").config();

const app = require("./app");
const connectDB = require("./config/db");

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

if (process.env.MONGODB_URI) {
  connectDB().catch((error) => {
    console.error(`MongoDB connection failed: ${error.message}`);
  });
} else {
  console.warn("MONGODB_URI is not set. Starting without a database connection.");
}

module.exports = server;
