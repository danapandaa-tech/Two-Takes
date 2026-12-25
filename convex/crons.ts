import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("rescue stuck debates", { minutes: 5 }, internal.pipeline.rescueStuck, {});
export default crons;
