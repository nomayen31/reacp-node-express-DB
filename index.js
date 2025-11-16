// index.js
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// MongoDB URI
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.8k7klrr.mongodb.net/?appName=Cluster0`;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// JWT helper
function createToken(payload) {
  const secret = process.env.JWT_SECRET;
  const expiresIn = process.env.JWT_EXPIRES || "1d";
  return jwt.sign(payload, secret, { expiresIn });
}

// Middleware to verify JWT
function verifyJWT(req, res, next) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized: token missing" });
  }
  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // e.g. { userId, email, iat, exp }
    next();
  } catch (err) {
    return res.status(403).json({ error: "Forbidden: invalid/expired token" });
  }
}

async function run() {
  try {
    await client.connect();
    const database = client.db("practiceDB");
    const userCollection = database.collection("users");

    // REGISTER
    // Body: { name, email, password }
    app.post("/register", async (req, res) => {
      try {
        const { name, email, password } = req.body;
        if (!name || !email || !password) {
          return res.status(400).json({ error: "name, email and password required" });
        }

        const existing = await userCollection.findOne({ email });
        if (existing) return res.status(400).json({ error: "User already exists" });

        const salt = await bcrypt.genSalt(10);
        const hashed = await bcrypt.hash(password, salt);

        const newUser = {
          name,
          email,
          password: hashed,
          createdAt: new Date()
        };

        const result = await userCollection.insertOne(newUser);

        const token = createToken({ userId: result.insertedId.toString(), email });

        res.status(201).json({
          message: "User created",
          userId: result.insertedId,
          token
        });
      } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Server error" });
      }
    });

    // LOGIN
    // Body: { email, password }
    app.post("/login", async (req, res) => {
      try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: "email and password required" });

        const user = await userCollection.findOne({ email });
        if (!user) return res.status(401).json({ error: "Invalid credentials" });

        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(401).json({ error: "Invalid credentials" });

        const token = createToken({ userId: user._id.toString(), email: user.email });

        res.json({ message: "Login successful", token });
      } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Server error" });
      }
    });

    // GET all users (protected) - exclude password
    app.get("/users", verifyJWT, async (req, res) => {
      try {
        const cursor = userCollection.find().project({ password: 0 });
        const users = await cursor.toArray();
        res.json(users);
      } catch (error) {
        console.error(error);
        res.status(500).send({ error: "Failed to fetch users" });
      }
    });

    // Create single user (still allowed without auth if you want; optional)
    // If you'd prefer to protect creation, add verifyJWT as middleware.
    app.post("/users", async (req, res) => {
      try {
        const newUser = req.body;
        // If incoming body includes password in plain text, hash it:
        if (newUser.password) {
          const salt = await bcrypt.genSalt(10);
          newUser.password = await bcrypt.hash(newUser.password, salt);
        }
        const result = await userCollection.insertOne(newUser);
        res.json({
          message: "User received & inserted!",
          received: { ...newUser, password: undefined },
          inserted: result,
        });
      } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Error inserting user" });
      }
    });

    // Insert many (protected) - requires Authorization header
    app.post("/users/many", verifyJWT, async (req, res) => {
      try {
        const users = req.body; // must be an array
        if (!Array.isArray(users) || users.length === 0) {
          return res.status(400).json({ error: "Request body must be an array of users" });
        }

        // Hash passwords if provided in each user
        const usersToInsert = await Promise.all(users.map(async u => {
          const copy = { ...u };
          if (copy.password) {
            const salt = await bcrypt.genSalt(10);
            copy.password = await bcrypt.hash(copy.password, salt);
          }
          return copy;
        }));

        const result = await userCollection.insertMany(usersToInsert);
        res.json({
          message: "Users inserted successfully",
          count: result.insertedCount,
          result,
        });
      } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to insert users" });
      }
    });

    // DELETE user (protected) - only owner can delete (simple check)
    app.delete("/users/:id", verifyJWT, async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid id" });

      try {
        // simple ownership check: allow only if token userId === id
        if (req.user.userId !== id) {
          return res.status(403).json({ error: "Forbidden: cannot delete other users" });
        }

        const query = { _id: new ObjectId(id) };
        const result = await userCollection.deleteOne(query);

        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send({ message: "User deleted successfully", result });
      } catch (error) {
        console.error(error);
        res.status(500).send({ error: "Failed to delete user" });
      }
    });

    // PUT replace whole user (protected) - only owner
    app.put("/users/:id", verifyJWT, async (req, res) => {
  const id = req.params.id;
  if (!ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid id" });

  // ownership/admin check (pick your policy)
  if (req.user.userId !== id && req.user.role !== 'admin') {
    return res.status(403).json({ error: "Forbidden: cannot update other users" });
  }

  const updates = { ...req.body };
  if (updates.password) {
    const salt = await bcrypt.genSalt(10);
    updates.password = await bcrypt.hash(updates.password, salt);
  }

  const result = await userCollection.findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: updates },
    { returnDocument: "after", projection: { password: 0 } }
  );

  if (!result.value) return res.status(404).json({ error: "User not found" });
  res.json({ message: "User updated", user: result.value });
});

    // Ping to confirm connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // keep connection open for server lifetime
  }
}

run().catch(console.dir);

// health
app.get("/", (req, res) => {
  res.send("Hello World!");
});

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
