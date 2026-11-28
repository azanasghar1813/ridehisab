import mongoose, { Schema } from "mongoose";

const rideSchema = new Schema({
  rideDate: { type: String, required: true, index: true },
  fare: { type: Number, required: true },
  tripKm: { type: Number, required: true },
  pickupKm: { type: Number, required: true, default: 0 },
  durationMin: { type: Number, required: true, default: 0 },
  note: { type: String, required: true, default: "" },
  createdAt: { type: Number, required: true, default: () => Date.now() },
});

const expenseSchema = new Schema({
  expenseDate: { type: String, required: true, index: true },
  category: { type: String, required: true },
  amount: { type: Number, required: true },
  litres: { type: Number, required: true, default: 0 },
  note: { type: String, required: true, default: "" },
  createdAt: { type: Number, required: true, default: () => Date.now() },
});

const shiftSchema = new Schema({
  shiftDate: { type: String, required: true, index: true },
  startAt: { type: Number, required: true },
  endAt: { type: Number, required: true },
  createdAt: { type: Number, required: true, default: () => Date.now() },
});

const settingsSchema = new Schema({
  key: { type: String, required: true, unique: true, default: "default" },
  petrolPrice: { type: Number, required: true, default: 314 },
  bikeAvg: { type: Number, required: true, default: 50 },
  commissionPct: { type: Number, required: true, default: 12 },
  monthlyTarget: { type: Number, required: true, default: 45000 },
  oilChangeKm: { type: Number, required: true, default: 1000 },
  lastOilChangeKm: { type: Number, required: true, default: 0 },
  walletBalance: { type: Number, required: true, default: 0 },
  walletUpdatedAt: { type: Number, required: true, default: 0 },
});

export const RideModel = mongoose.model("Ride", rideSchema);
export const ExpenseModel = mongoose.model("Expense", expenseSchema);
export const ShiftModel = mongoose.model("Shift", shiftSchema);
export const SettingsModel = mongoose.model("Settings", settingsSchema);
