/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as clips from "../clips.js";
import type * as crons from "../crons.js";
import type * as debates from "../debates.js";
import type * as example from "../example.js";
import type * as lib_clips_hedra from "../lib/clips/hedra.js";
import type * as lib_clips_index from "../lib/clips/index.js";
import type * as lib_clips_types from "../lib/clips/types.js";
import type * as lib_clips_veed from "../lib/clips/veed.js";
import type * as lib_filming from "../lib/filming.js";
import type * as lib_flow from "../lib/flow.js";
import type * as lib_identity from "../lib/identity.js";
import type * as lib_providers from "../lib/providers.js";
import type * as lib_sentry from "../lib/sentry.js";
import type * as lib_writer from "../lib/writer.js";
import type * as llm from "../llm.js";
import type * as pipeline from "../pipeline.js";
import type * as presenters from "../presenters.js";
import type * as presetImages from "../presetImages.js";
import type * as render from "../render.js";
import type * as scrape from "../scrape.js";
import type * as status from "../status.js";
import type * as transcribe from "../transcribe.js";
import type * as votes from "../votes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  clips: typeof clips;
  crons: typeof crons;
  debates: typeof debates;
  example: typeof example;
  "lib/clips/hedra": typeof lib_clips_hedra;
  "lib/clips/index": typeof lib_clips_index;
  "lib/clips/types": typeof lib_clips_types;
  "lib/clips/veed": typeof lib_clips_veed;
  "lib/filming": typeof lib_filming;
  "lib/flow": typeof lib_flow;
  "lib/identity": typeof lib_identity;
  "lib/providers": typeof lib_providers;
  "lib/sentry": typeof lib_sentry;
  "lib/writer": typeof lib_writer;
  llm: typeof llm;
  pipeline: typeof pipeline;
  presenters: typeof presenters;
  presetImages: typeof presetImages;
  render: typeof render;
  scrape: typeof scrape;
  status: typeof status;
  transcribe: typeof transcribe;
  votes: typeof votes;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
