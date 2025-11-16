const express = require("express");
const app = express();
const port = process.env.PORT || 5000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

require("dotenv").config();
const cors = require("cors");

// middleware
app.use(express.json());
app.use(cors());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.8k7klrr.mongodb.net/?appName=Cluster0`;
// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});
async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();

    const database = client.db("practiceDB");
    const userCollection = database.collection("users");

    app.get("/users", async (req, res) => {
      try {
        const cursor = userCollection.find();
        const users = await cursor.toArray();
        res.send(users);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch users" });
      }
    });

    app.post("/users", async (req, res) => {
      try {
        const newUser = req.body;
        const result = await userCollection.insertOne(newUser);

        res.json({
          message: "User received & inserted!",
          received: newUser,
          inserted: result,
        });
      } catch (error) {
        res.status(500).json({ error: "Error inserting user" });
      }
    });
    app.post("/users/many", async (req, res) => {
      try {
        const users = req.body; // must be an array
        const result = await userCollection.insertMany(users);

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

    app.delete("/users/:id", async (req, res) => {
      const id = req.params.id;
      console.log("Delete ID:", id);

      try {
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

    // Replace whole document
    app.put("/users/:id", async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id))
        return res.status(400).json({ error: "Invalid id" });

      const updatedUser = req.body; 

      try {
        const filter = { _id: new ObjectId(id) };
        // replaceOne could be used, but updateOne with $set also works as replace-behavior if you include full doc
        const result = await userCollection.replaceOne(filter, updatedUser, {
          upsert: false,
        });

        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "User not found" });
        }

        res.json({ message: "User replaced successfully", result });
      } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to replace user" });
      }
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Hello World!");
});

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});
