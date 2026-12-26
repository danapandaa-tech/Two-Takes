"use node";
import { CLIP_SERVICES, type ClipService, type VideoModelId } from "../../../shared/formats";
import { clipService, videoModel } from "../providers";
import { hedra } from "./hedra";
import type { ClipMaker } from "./types";
import { veed } from "./veed";

const MAKERS: Record<ClipService, (key: string, model: VideoModelId) => ClipMaker> = { hedra, veed };
/** Films on the app's key unless it is given someone else's. */
export const clipMaker = (service: ClipService = clipService(), key?: string): ClipMaker =>
  MAKERS[service](key ?? process.env[CLIP_SERVICES[service].keys[0]] ?? "", videoModel(service));
