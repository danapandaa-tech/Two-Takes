"use node";
import type { ClipService } from "../../../shared/formats";
import { clipService } from "../providers";
import { hedra } from "./hedra";
import type { ClipMaker } from "./types";
import { veed } from "./veed";

const MAKERS: Record<ClipService, ClipMaker> = { hedra, veed };
export const clipMaker = (service: ClipService = clipService()): ClipMaker => MAKERS[service];
