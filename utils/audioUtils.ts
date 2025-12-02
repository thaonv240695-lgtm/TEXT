import { Blob } from '@google/genai';

/**
 * Encodes a Float32Array of PCM audio data into a base64 string.
 * Converts float32 (-1.0 to 1.0) to int16.
 */
export function encodePCM(data: Float32Array): string {
  let binary = '';
  const l = data.length;
  // Use a DataView to ensure correct endianness if needed, but for simple PCM streaming
  // converting directly to char codes from a Uint8 view of Int16s is standard for this API usage.
  const buffer = new ArrayBuffer(l * 2);
  const view = new DataView(buffer);
  
  for (let i = 0; i < l; i++) {
    // Clamp values
    let s = Math.max(-1, Math.min(1, data[i]));
    // Scale to Int16
    s = s < 0 ? s * 0x8000 : s * 0x7FFF;
    view.setInt16(i * 2, s, true); // Little endian
  }

  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Creates a Gemini-compatible Blob object from raw PCM data.
 * Target sample rate is 16000Hz.
 */
export function createAudioBlob(data: Float32Array): Blob {
  return {
    data: encodePCM(data),
    mimeType: 'audio/pcm;rate=16000',
  };
}

/**
 * Resamples audio data from source rate to target rate (16kHz).
 * Simple linear interpolation.
 */
export function resampleAudio(audioData: Float32Array, oldSampleRate: number, newSampleRate: number): Float32Array {
  if (oldSampleRate === newSampleRate) return audioData;
  
  const ratio = oldSampleRate / newSampleRate;
  const newLength = Math.round(audioData.length / ratio);
  const result = new Float32Array(newLength);
  
  for (let i = 0; i < newLength; i++) {
    const originalIndex = i * ratio;
    const index1 = Math.floor(originalIndex);
    const index2 = Math.min(index1 + 1, audioData.length - 1);
    const fraction = originalIndex - index1;
    
    // Linear interpolation
    result[i] = audioData[index1] * (1 - fraction) + audioData[index2] * fraction;
  }
  
  return result;
}

/**
 * Converts a File object to a Base64 string for Gemini API.
 */
export async function fileToGenerativePart(file: File): Promise<{ inlineData: { data: string; mimeType: string } }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = (reader.result as string).split(',')[1];
      resolve({
        inlineData: {
          data: base64String,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}