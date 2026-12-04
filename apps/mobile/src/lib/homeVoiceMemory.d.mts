export type HomeVoiceStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export const HOME_VOICE_KEY_PREFIX: string;
export function homeVoiceKey(ownerId: unknown): string | null;
export function hasSpokenToday(storage: HomeVoiceStorage, ownerId: string, today: string): Promise<boolean>;
export function rememberSpokeToday(storage: HomeVoiceStorage, ownerId: string, today: string): Promise<boolean>;
export function resetHomeVoiceMemoryForTest(): void;
