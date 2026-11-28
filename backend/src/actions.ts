import { z } from "zod";
import { ExpenseModel, RideModel, SettingsModel } from "./models.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");

async function ensureSettings() {
  let doc = await SettingsModel.findOne({ key: "default" }).lean();
  if (!doc) {
    const created = await SettingsModel.create({
      key: "default",
      petrolPrice: 314,
      bikeAvg: 50,
      commissionPct: 12,
      monthlyTarget: 45000,
      oilChangeKm: 1000,
      lastOilChangeKm: 0,
    });
    doc = created.toObject();
  }
  return {
    petrol_price: doc.petrolPrice,
    bike_avg: doc.bikeAvg,
    commission_pct: doc.commissionPct,
    monthly_target: doc.monthlyTarget,
    oil_change_km: doc.oilChangeKm ?? 1000,
    last_oil_change_km: doc.lastOilChangeKm ?? 0,
  };
}

export const actionSchemas = {
  getAll: z.object({}),
  addRide: z.object({
    ride_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fare: z.number().int().min(10).max(100000),
    trip_km: z.number().min(0.1).max(500),
    pickup_km: z.number().min(0).max(200).default(0),
    duration_min: z.number().int().min(0).max(1440).default(0),
    note: z.string().max(120).default(""),
  }),
  updateRide: z.object({
    id: objectIdSchema,
    ride_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fare: z.number().int().min(10).max(100000),
    trip_km: z.number().min(0.1).max(500),
    pickup_km: z.number().min(0).max(200),
    duration_min: z.number().int().min(0).max(1440),
    note: z.string().max(120),
  }),
  deleteRide: z.object({
    id: objectIdSchema,
  }),
  addExpense: z.object({
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    category: z.string().min(1).max(40),
    amount: z.number().int().min(1).max(500000),
    note: z.string().max(120).default(""),
  }),
  updateExpense: z.object({
    id: objectIdSchema,
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    category: z.string().min(1).max(40),
    amount: z.number().int().min(1).max(500000),
    note: z.string().max(120),
  }),
  deleteExpense: z.object({
    id: objectIdSchema,
  }),
  updateSettings: z.object({
    petrol_price: z.number().int().min(50).max(2000),
    bike_avg: z.number().min(5).max(150),
    commission_pct: z.number().min(0).max(50),
    monthly_target: z.number().int().min(0).max(10000000),
    oil_change_km: z.number().int().min(200).max(20000).default(1000),
    last_oil_change_km: z.number().min(0).max(1000000).default(0),
  }),
} as const;

export type ActionName = keyof typeof actionSchemas;

export const actionHandlers: {
  [K in ActionName]: (args: z.infer<(typeof actionSchemas)[K]>) => Promise<unknown>;
} = {
  async getAll() {
    const [s, rideRows, expRows] = await Promise.all([
      ensureSettings(),
      RideModel.find().sort({ rideDate: -1, _id: -1 }).lean(),
      ExpenseModel.find().sort({ expenseDate: -1, _id: -1 }).lean(),
    ]);

    return {
      settings: s,
      rides: rideRows.map((r) => ({
        id: String(r._id),
        ride_date: r.rideDate,
        fare: r.fare,
        trip_km: r.tripKm,
        pickup_km: r.pickupKm,
        duration_min: r.durationMin,
        note: r.note,
      })),
      expenses: expRows.map((e) => ({
        id: String(e._id),
        expense_date: e.expenseDate,
        category: e.category,
        amount: e.amount,
        note: e.note,
      })),
    };
  },

  async addRide(args) {
    const doc = await RideModel.create({
      rideDate: args.ride_date,
      fare: args.fare,
      tripKm: args.trip_km,
      pickupKm: args.pickup_km,
      durationMin: args.duration_min,
      note: args.note,
      createdAt: Date.now(),
    });
    return { id: String(doc._id) };
  },

  async updateRide(args) {
    await RideModel.findByIdAndUpdate(args.id, {
      rideDate: args.ride_date,
      fare: args.fare,
      tripKm: args.trip_km,
      pickupKm: args.pickup_km,
      durationMin: args.duration_min,
      note: args.note,
    });
    return { ok: true as const };
  },

  async deleteRide(args) {
    await RideModel.findByIdAndDelete(args.id);
    return { ok: true as const };
  },

  async addExpense(args) {
    const doc = await ExpenseModel.create({
      expenseDate: args.expense_date,
      category: args.category,
      amount: args.amount,
      note: args.note,
      createdAt: Date.now(),
    });
    return { id: String(doc._id) };
  },

  async updateExpense(args) {
    await ExpenseModel.findByIdAndUpdate(args.id, {
      expenseDate: args.expense_date,
      category: args.category,
      amount: args.amount,
      note: args.note,
    });
    return { ok: true as const };
  },

  async deleteExpense(args) {
    await ExpenseModel.findByIdAndDelete(args.id);
    return { ok: true as const };
  },

  async updateSettings(args) {
    await SettingsModel.findOneAndUpdate(
      { key: "default" },
      {
        $set: {
          key: "default",
          petrolPrice: args.petrol_price,
          bikeAvg: args.bike_avg,
          commissionPct: args.commission_pct,
          monthlyTarget: args.monthly_target,
          oilChangeKm: args.oil_change_km,
          lastOilChangeKm: args.last_oil_change_km,
        },
      },
      { upsert: true, new: true },
    );
    return { ok: true as const };
  },
};
