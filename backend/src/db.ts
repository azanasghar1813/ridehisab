import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

let connected = false;

export async function connectDb(): Promise<void> {
  if (connected || mongoose.connection.readyState === 1) {
    connected = true;
    return;
  }
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/ridehisab";
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
  });
  connected = true;
  console.log("Connected to MongoDB");
}
