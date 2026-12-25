/** Four original, illustrated characters drawn for this project. They depict no real person. */
export interface Preset {
  id: string;
  name: string;
  tagline: string;
  voiceId: string;
}
export const PRESETS: Preset[] = [
  { id: "juno", name: "Juno", tagline: "Night-shift radio host", voiceId: "voice_7e2868a2-2269-44dd-98a4-07c3496abf09" },
  { id: "rafferty", name: "Prof. Rafferty", tagline: "Sceptical don, tweed jacket", voiceId: "voice_32a6ec4a-f085-4818-9b4b-32db06587561" },
  { id: "bex", name: "Bex", tagline: "Workshop tinkerer", voiceId: "voice_84ebb574-9bc8-4f10-8a40-daed8a009931" },
  { id: "malachi", name: "Malachi", tagline: "Late-night columnist", voiceId: "voice_17f198a7-d1f4-48e6-be72-c3c6312b6f8d" },
];
export const presetById = (id: string) => PRESETS.find((p) => p.id === id);

/**
 * Eight voices, each cast once per service. `id` is what we store: Hedra's id from its shared
 * library (GET /v3/models/elevenlabs-flash-v2/voices). With VEED, AssemblyAI does the talking
 * (https://www.assemblyai.com/docs/tts/voices).
 */
export const VOICES = [
  {
    id: "voice_7e2868a2-2269-44dd-98a4-07c3496abf09",
    hedra: { name: "Alice", note: "British, confident" },
    assemblyai: { id: "aai-selena", name: "Selena", note: "American, warm" },
  },
  {
    id: "voice_1e56590f-a173-4776-8459-ee3e78552a34",
    hedra: { name: "Lily", note: "British, warm" },
    assemblyai: { id: "aai-nancy", name: "Nancy", note: "British, crisp" },
  },
  {
    id: "voice_84ebb574-9bc8-4f10-8a40-daed8a009931",
    hedra: { name: "Jessica", note: "American, expressive" },
    assemblyai: { id: "aai-lawanda", name: "Lawanda", note: "Expressive, bright" },
  },
  {
    id: "voice_0aeefdb4-5e6f-472e-96c1-6bc84486ea9a",
    hedra: { name: "Matilda", note: "American, friendly" },
    assemblyai: { id: "aai-charlotte", name: "Charlotte", note: "American, storyteller" },
  },
  {
    id: "voice_32a6ec4a-f085-4818-9b4b-32db06587561",
    hedra: { name: "George", note: "British, warm" },
    assemblyai: { id: "aai-hoyt", name: "Hoyt", note: "British, theatrical" },
  },
  {
    id: "voice_92bed08e-9273-466a-a418-4df13ad6e7a7",
    hedra: { name: "Daniel", note: "British, authoritative" },
    assemblyai: { id: "aai-peter", name: "Peter", note: "American, clear" },
  },
  {
    id: "voice_17f198a7-d1f4-48e6-be72-c3c6312b6f8d",
    hedra: { name: "Brian", note: "American, deep" },
    assemblyai: { id: "aai-gregorio", name: "Gregorio", note: "American, deep" },
  },
  {
    id: "voice_ffc51d7c-afef-4c9b-95ff-822617d8ff0e",
    hedra: { name: "Charlie", note: "Australian, natural" },
    assemblyai: { id: "aai-brayden", name: "Brayden", note: "Irish, energetic" },
  },
];
export const voiceById = (id: string) => VOICES.find((v) => v.id === id) ?? VOICES[0];
/** Two presenters should never share a voice. */
export function distinctVoice(wanted: string, taken: string): string {
  return wanted !== taken ? wanted : VOICES.find((v) => v.id !== taken)!.id;
}
